using System.Globalization;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;

namespace SafePermit.Web.Commercial;

/// <summary>What the CliQ gateway answered when a payment request was created. Creating a request is NOT settlement.</summary>
public sealed record CliqRequestResult(string MessageId, string Status, string? InstructionId);

public sealed record CliqRequest(string Reference, long AmountMinor, string Currency, string Description);

/// <summary>
/// CliQ payment initiation through JoPACC (sandbox only). The gateway can create a payment request and read its status. No answer it gives is treated as proof that
/// money arrived: the invoice stays ISSUED until the platform owner records the transfer, exactly like a bank transfer.
/// </summary>
public interface ICliqGateway
{
    bool Configured { get; }
    Task<CliqRequestResult> InitiateAsync(CliqRequest request, CancellationToken cancel);
    Task<string> GetStatusAsync(string messageId, CancellationToken cancel);
}

public sealed class JoPaccGateway(HttpClient http, IConfiguration configuration) : ICliqGateway
{
    private string BaseUrl => (configuration["JoPacc:BaseUrl"] ?? "").TrimEnd('/');
    private string InitiationPath => configuration["JoPacc:InitiationPath"] ?? "";
    /// <summary>Only the sandbox is supported. A production setting disables the gateway rather than being trusted.</summary>
    public bool Configured => SafeAddress(BaseUrl) && InitiationPath.StartsWith('/') && string.Equals(configuration["JoPacc:Environment"], "Sandbox", StringComparison.OrdinalIgnoreCase);

    /// <summary>https only; plain http is accepted for a loopback address so a local stand-in can be used in tests.</summary>
    public static bool SafeAddress(string url) => Uri.TryCreate(url, UriKind.Absolute, out var u) && (u.Scheme == Uri.UriSchemeHttps || (u.Scheme == Uri.UriSchemeHttp && u.IsLoopback));

    private async Task<JsonDocument> SendAsync(HttpRequestMessage message, CancellationToken cancel)
    {
        message.Headers.Add("x-interactions-id", Guid.NewGuid().ToString());
        try
        {
            using var response = await http.SendAsync(message, cancel);
            if (!response.IsSuccessStatusCode) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancel));
        }
        catch (TaskCanceledException) when (!cancel.IsCancellationRequested) { throw new CommercialException("PAYMENT_PROVIDER_TIMEOUT", StatusCodes.Status504GatewayTimeout); }
        catch (HttpRequestException) { throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway); }
        catch (JsonException) { throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway); }
    }

    public async Task<CliqRequestResult> InitiateAsync(CliqRequest r, CancellationToken cancel)
    {
        var amount = (r.AmountMinor / 1000m).ToString("0.000", CultureInfo.InvariantCulture);
        var body = new
        {
            groupHeader = new { batchBooking = "true", numberOfTrx = "1", paymentMethod = "DOMESTIC.CLIQ", totalTrxAmount = new { amount, currency = r.Currency }, batchPurpose = "PIS.IPS.Initiation.ecom" },
            instructionsInfo = new[] { new { trxAmount = new { amount, currency = r.Currency }, identifications = new { endToEnd = r.Reference }, remittanceInformation = new { unstructured = new[] { r.Description } } } },
        };
        using var message = new HttpRequestMessage(HttpMethod.Post, BaseUrl + InitiationPath) { Content = JsonContent.Create(body) };
        message.Headers.Add("x-idempotency-key", Guid.NewGuid().ToString());
        using var json = await SendAsync(message, cancel);
        var root = json.RootElement;
        var messageId = Str(root, "messageId"); var status = Str(root, "totalResult");
        if (string.IsNullOrEmpty(messageId) || messageId.Length > 100 || string.IsNullOrEmpty(status)) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        string? instruction = null;
        if (root.TryGetProperty("instructionsInfo", out var list) && list.ValueKind == JsonValueKind.Array && list.GetArrayLength() > 0) instruction = Str(list[0], "instructionId");
        return new CliqRequestResult(messageId, status, instruction);
    }

    public async Task<string> GetStatusAsync(string messageId, CancellationToken cancel)
    {
        using var message = new HttpRequestMessage(HttpMethod.Get, BaseUrl + InitiationPath.TrimEnd('/') + "/" + Uri.EscapeDataString(messageId));
        using var json = await SendAsync(message, cancel);
        return Str(json.RootElement, "totalResult") ?? throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
    }

    private static string? Str(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

public sealed record CliqStarted(string MessageId, string? InstructionId, string Status, string Reference, string Amount, string Currency, bool SettlementVerified);

public sealed class CliqService(SafePermitDbContext db, ICliqGateway gateway, CommercialService commercial)
{
    public bool Enabled => gateway.Configured;
    public bool CanPay(string currency) => Enabled && currency == "JOD";
    private static readonly Regex MessageIdShape = new("^[A-Za-z0-9._-]{1,100}$", RegexOptions.Compiled);

    private async Task<(string Id, string Number, long TotalMinor, string Currency, string Status)> InvoiceOfAsync(string ownerKey, string invoiceId, CancellationToken cancel)
    {
        var row = await (from i in db.Invoices.AsNoTracking() join a in db.Agreements on i.AgreementId equals a.Id join c in db.CommercialCustomers on a.CustomerId equals c.Id
                         where i.Id == invoiceId && c.BillingKey == ownerKey select new { i.Id, i.Number, i.TotalMinor, i.Currency, i.Status }).SingleOrDefaultAsync(cancel) ?? throw CommercialException.NotFound();
        return (row.Id, row.Number, row.TotalMinor, row.Currency, row.Status);
    }

    /// <summary>Sends a CliQ payment request for an issued JOD invoice of the signed-in company Admin. The invoice is not changed.</summary>
    public async Task<CliqStarted> StartAsync(string ownerKey, string invoiceId, string requestedBy, CancellationToken cancel)
    {
        if (!Enabled) throw new CommercialException("PAYMENTS_NOT_CONFIGURED", StatusCodes.Status503ServiceUnavailable);
        var invoice = await InvoiceOfAsync(ownerKey, invoiceId, cancel);
        if (invoice.Status != "ISSUED") throw new CommercialException("INVOICE_NOT_PAYABLE");
        if (!CanPay(invoice.Currency)) throw new CommercialException("CURRENCY_NOT_SUPPORTED_ONLINE");
        var reference = ("SP" + invoice.Id.Replace("-", "")).Length > 35 ? ("SP" + invoice.Id.Replace("-", ""))[..35] : "SP" + invoice.Id.Replace("-", "");
        var result = await gateway.InitiateAsync(new CliqRequest(reference, invoice.TotalMinor, invoice.Currency, "SafePermit invoice " + invoice.Number), cancel);
        commercial.Audit("CLIQ_REQUEST_SENT", invoice.Id, $"CliQ payment request sent (sandbox). Reference {reference}, message {result.MessageId}, status {result.Status}. This is not settlement; the owner records the transfer when it arrives.", requestedBy);
        await db.SaveChangesAsync(cancel);
        return new CliqStarted(result.MessageId, result.InstructionId, result.Status, reference, (invoice.TotalMinor / 1000m).ToString("0.000", CultureInfo.InvariantCulture), invoice.Currency, false);
    }

    /// <summary>Reads what the gateway says about one request. The answer is information for the customer, never a payment.</summary>
    public async Task<object> StatusAsync(string ownerKey, string invoiceId, string messageId, CancellationToken cancel)
    {
        if (!Enabled) throw new CommercialException("PAYMENTS_NOT_CONFIGURED", StatusCodes.Status503ServiceUnavailable);
        if (!MessageIdShape.IsMatch(messageId ?? "")) throw CommercialException.Invalid();
        await InvoiceOfAsync(ownerKey, invoiceId, cancel);
        return new { status = await gateway.GetStatusAsync(messageId!, cancel), settlementVerified = false };
    }
}
