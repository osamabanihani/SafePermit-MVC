using System.Globalization;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Commercial;

public sealed record CheckoutRequest(string InvoiceId, string InvoiceNumber, long AmountMinor, string Currency, string CustomerEmail, string SuccessUrl, string CancelUrl, string IdempotencyKey);
/// <summary>Url is the provider's hosted page; ClientSecret is set instead when the checkout is embedded in our own page (Payments:Stripe:PublishableKey is configured).</summary>
public sealed record CheckoutSessionResult(string SessionId, string Url, string? ClientSecret = null);

/// <summary>What the provider says about one checkout session right now (the answer of "retrieve session"; used to reconcile when a webhook was missed).</summary>
public sealed record ProviderSession(string SessionId, string Status, string PaymentStatus, long? AmountTotal, string? Currency, string? ClientReferenceId, string? PaymentIntent);

/// <summary>The payment provider's hosted checkout. The site never sees card data: it creates the session, verifies the signed webhook, and can ask the provider for a session's state.</summary>
public interface IPaymentGateway
{
    bool Configured { get; }
    /// <summary>The provider this gateway talks to; stored on every checkout session so a later check asks the same provider that opened it.</summary>
    string Provider => "STRIPE";
    /// <summary>Only for a provider whose approved order must still be captured by the server (PayPal). Stripe takes the payment itself.</summary>
    Task<ProviderSession> CaptureAsync(string sessionId, CancellationToken cancel) => throw new NotSupportedException();
    Task<CheckoutSessionResult> CreateCheckoutAsync(CheckoutRequest request, CancellationToken cancel);
    Task<ProviderSession> GetCheckoutAsync(string sessionId, CancellationToken cancel);
}

/// <summary>
/// Stripe Checkout over its HTTPS API. The secret key comes from server configuration only (Payments:Stripe:SecretKey), never from a page.
/// Failures become stable codes (502 PAYMENT_PROVIDER_ERROR, 504 PAYMENT_PROVIDER_TIMEOUT); the provider's response body and the key are never copied into an exception or a log.
/// </summary>
public sealed class StripeGateway(HttpClient http, IConfiguration configuration) : IPaymentGateway
{
    private string SecretKey => configuration["Payments:Stripe:SecretKey"] ?? "";
    private string Api => (configuration["Payments:Stripe:ApiBase"] ?? "https://api.stripe.com").TrimEnd('/');
    /// <summary>With a publishable key the checkout is embedded in our page (the card fields are the provider's own iframe); without one the customer is sent to the hosted page.</summary>
    private bool Embedded => !string.IsNullOrEmpty(configuration["Payments:Stripe:PublishableKey"]);
    public bool Configured => SecretKey.Length > 0 && !string.IsNullOrEmpty(configuration["Payments:Stripe:WebhookSecret"]);

    private async Task<JsonDocument> SendAsync(HttpRequestMessage message, CancellationToken cancel)
    {
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", SecretKey);
        try
        {
            using var response = await http.SendAsync(message, cancel);
            var body = await response.Content.ReadAsStringAsync(cancel);
            if (!response.IsSuccessStatusCode) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
            return JsonDocument.Parse(body);
        }
        catch (TaskCanceledException) when (!cancel.IsCancellationRequested) { throw new CommercialException("PAYMENT_PROVIDER_TIMEOUT", StatusCodes.Status504GatewayTimeout); }
        catch (HttpRequestException) { throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway); }
        catch (JsonException) { throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway); }
    }

    public async Task<CheckoutSessionResult> CreateCheckoutAsync(CheckoutRequest r, CancellationToken cancel)
    {
        var form = new Dictionary<string, string>
        {
            ["mode"] = "payment",
            ["client_reference_id"] = r.InvoiceId,
            ["customer_email"] = r.CustomerEmail,
            ["line_items[0][quantity]"] = "1",
            ["line_items[0][price_data][currency]"] = r.Currency.ToLowerInvariant(),
            ["line_items[0][price_data][unit_amount]"] = r.AmountMinor.ToString(CultureInfo.InvariantCulture),
            ["line_items[0][price_data][product_data][name]"] = "SafePermit invoice " + r.InvoiceNumber,
            ["metadata[invoice_id]"] = r.InvoiceId,
            ["payment_intent_data[metadata][invoice_id]"] = r.InvoiceId,
        };
        if (Embedded)
        {
            form["ui_mode"] = "embedded";
            form["return_url"] = r.SuccessUrl + (r.SuccessUrl.Contains('?') ? "&" : "?") + "session_id={CHECKOUT_SESSION_ID}";
        }
        else
        {
            form["success_url"] = r.SuccessUrl;
            form["cancel_url"] = r.CancelUrl;
        }
        using var message = new HttpRequestMessage(HttpMethod.Post, Api + "/v1/checkout/sessions") { Content = new FormUrlEncodedContent(form) };
        message.Headers.Add("Idempotency-Key", r.IdempotencyKey);
        using var json = await SendAsync(message, cancel);
        var id = Str(json.RootElement, "id"); var url = Str(json.RootElement, "url");
        if (Embedded)
        {
            var secret = Str(json.RootElement, "client_secret");
            if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(secret) || secret.Length > 1000) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
            return new CheckoutSessionResult(id, "", secret);
        }
        if (string.IsNullOrEmpty(id) || string.IsNullOrEmpty(url) || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || !IsPaymentPage(uri))
            throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        return new CheckoutSessionResult(id, url);
    }

    /// <summary>A payment page must be https. The one exception is a local stand-in: when the configured API itself is on this machine (tests and the trial tool), a loopback page is accepted.</summary>
    private bool IsPaymentPage(Uri page) => page.Scheme == Uri.UriSchemeHttps
        || (page.Scheme == Uri.UriSchemeHttp && page.IsLoopback && Uri.TryCreate(Api, UriKind.Absolute, out var api) && api.IsLoopback);

    public async Task<ProviderSession> GetCheckoutAsync(string sessionId, CancellationToken cancel)
    {
        using var message = new HttpRequestMessage(HttpMethod.Get, Api + "/v1/checkout/sessions/" + Uri.EscapeDataString(sessionId));
        using var json = await SendAsync(message, cancel);
        var root = json.RootElement;
        var id = Str(root, "id");
        if (id is null || id != sessionId) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        long? amount = root.TryGetProperty("amount_total", out var a) && a.ValueKind == JsonValueKind.Number && a.TryGetInt64(out var n) ? n : null;
        return new ProviderSession(id, Str(root, "status") ?? "", Str(root, "payment_status") ?? "", amount, Str(root, "currency"), Str(root, "client_reference_id"), Str(root, "payment_intent"));
    }

    private static string? Str(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

/// <summary>Stripe's webhook signature: header "t=timestamp,v1=hex(HMAC-SHA256(secret, timestamp + '.' + rawBody))".</summary>
public static class StripeSignature
{
    public static string Sign(string secret, string body, long timestamp) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(secret), Encoding.UTF8.GetBytes(timestamp.ToString(CultureInfo.InvariantCulture) + "." + body))).ToLowerInvariant();

    public static string Header(string secret, string body, long timestamp) => $"t={timestamp},v1={Sign(secret, body, timestamp)}";

    public static bool Verify(string secret, string body, string? header, long nowUnix, int toleranceSeconds)
    {
        if (string.IsNullOrEmpty(secret) || string.IsNullOrEmpty(header)) return false;
        long? timestamp = null; var signatures = new List<string>();
        foreach (var part in header.Split(','))
        {
            var pair = part.Split('=', 2);
            if (pair.Length != 2) continue;
            if (pair[0].Trim() == "t" && long.TryParse(pair[1], NumberStyles.None, CultureInfo.InvariantCulture, out var t)) timestamp = t;
            else if (pair[0].Trim() == "v1") signatures.Add(pair[1].Trim());
        }
        if (timestamp is null || signatures.Count == 0 || Math.Abs(nowUnix - timestamp.Value) > toleranceSeconds) return false;
        var expected = Encoding.UTF8.GetBytes(Sign(secret, body, timestamp.Value));
        return signatures.Any(s => CryptographicOperations.FixedTimeEquals(expected, Encoding.UTF8.GetBytes(s)));
    }
}

/// <summary>What the page needs to open the payment: a hosted page address, or a client secret plus the publishable key for the embedded form. Neither is a secret key.</summary>
public sealed record CheckoutStarted(
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? Url,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? ClientSecret = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? PublishableKey = null);
public sealed record ReconcileSummary(int Checked, int Applied, int Expired, int Unchanged, int Rejected, int Errors);

/// <summary>What one source (a webhook event or a reconciliation) says about a checkout session. Both go through the same checks.</summary>
public sealed record PaymentFacts(string SessionId, string PaymentStatus, long? Amount, string? Currency, string? InvoiceReference, string? PaymentIntent);

/// <summary>
/// Online payment of an issued invoice. The browser's return page proves nothing: an invoice becomes paid only when the provider confirms it, either by a webhook with a
/// valid signature or by the server asking the provider (reconciliation), and in both cases the session, invoice reference, amount and currency must match what the server stored.
/// Settlement is idempotent three ways: a webhook event id is stored once, a session settles once (OPEN becomes COMPLETED), and the database allows one payment per invoice
/// and one provider reference per payment, so concurrent webhooks, reconciliations and bank-transfer records can never pay an invoice twice.
/// </summary>
public sealed class PaymentService(SafePermitDbContext db, IEnumerable<IPaymentGateway> gateways, CommercialService commercial, IConfiguration configuration, ILogger<PaymentService> logger, SafePermit.Web.Email.EmailNotifier notifier)
{
    public const string Actor = "payment-provider:stripe";
    public const string PayPalActor = "payment-provider:paypal";
    public const string ReconcileActor = "payment-reconciliation";

    private string[] OnlineCurrencies => (configuration["Payments:OnlineCurrencies"] ?? "USD").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    private string[] PayPalCurrencies => (configuration["Payments:PayPal:Currencies"] ?? "USD").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    private IPaymentGateway? Gateway(string provider) => gateways.FirstOrDefault(g => g.Provider == provider);
    /// <summary>
    /// The provider that opens NEW checkouts: Payments:ActiveProvider (STRIPE or PAYPAL) when set, otherwise Stripe if it is configured, otherwise whichever is. One provider is active at a time;
    /// sessions already opened with the other one are still checked and settled through that provider.
    /// </summary>
    private IPaymentGateway? Active
    {
        get
        {
            var wanted = (configuration["Payments:ActiveProvider"] ?? "").Trim().ToUpperInvariant();
            if (wanted.Length > 0) return Gateway(wanted) is { Configured: true } chosen ? chosen : null;
            return gateways.FirstOrDefault(g => g.Provider == "STRIPE" && g.Configured) ?? gateways.FirstOrDefault(g => g.Configured);
        }
    }
    public bool Enabled => Active is not null;
    /// <summary>STRIPE or PAYPAL while online payment is available, otherwise null; the billing page words its notes by it.</summary>
    public string? ActiveProviderName => Active?.Provider;
    /// <summary>Whether any provider can be asked about open sessions (the timer and the manual check use this, so a switch of the active provider never strands an open session).</summary>
    public bool ReconcileEnabled => gateways.Any(g => g.Configured);
    public bool CanPayOnline(string currency) => Active is { } active && OnlineCurrencies.Contains(currency) && (active.Provider != "PAYPAL" || PayPalCurrencies.Contains(currency));

    // ------------------------------------------------------------------ start

    /// <summary>Opens a hosted checkout for an issued invoice that belongs to the signed-in company Admin's linked customer.</summary>
    public async Task<CheckoutStarted> StartCheckoutAsync(string ownerKey, string invoiceId, string baseUrl, string requestedBy, CancellationToken cancel)
    {
        var gateway = Active ?? throw new CommercialException("PAYMENTS_NOT_CONFIGURED", StatusCodes.Status503ServiceUnavailable);
        var invoice = await (from i in db.Invoices.AsNoTracking() join a in db.Agreements on i.AgreementId equals a.Id join c in db.CommercialCustomers on a.CustomerId equals c.Id
                             where i.Id == invoiceId && c.BillingKey == ownerKey select new { Invoice = i, c.Email }).SingleOrDefaultAsync(cancel) ?? throw CommercialException.NotFound();
        if (invoice.Invoice.Status != "ISSUED") throw new CommercialException("INVOICE_NOT_PAYABLE");
        if (!CanPayOnline(invoice.Invoice.Currency)) throw new CommercialException("CURRENCY_NOT_SUPPORTED_ONLINE");
        // Fail closed before PayPal is called at all: an order opened at PayPal could not be stored if the database still refuses the PAYPAL provider.
        if (gateway.Provider == "PAYPAL" && !(await db.Database.GetAppliedMigrationsAsync(cancel)).Contains(SafePermit.Data.Migrations.AddPayPalPayments.Id))
            throw new CommercialException("PAYMENT_PROVIDER_NOT_READY", StatusCodes.Status503ServiceUnavailable);
        var attempt = await db.PaymentCheckoutSessions.CountAsync(s => s.InvoiceId == invoiceId, cancel) + 1;
        // The provider call carries an idempotency key built from the invoice and the attempt number: two clicks that race for the same attempt get the same session back.
        var result = await gateway.CreateCheckoutAsync(new CheckoutRequest(invoice.Invoice.Id, invoice.Invoice.Number, invoice.Invoice.TotalMinor, invoice.Invoice.Currency, invoice.Email,
            baseUrl + "/admin/subscription/?payment=return", baseUrl + "/admin/subscription/?payment=cancelled", $"checkout-{invoice.Invoice.Id}-{attempt}"), cancel);
        db.PaymentCheckoutSessions.Add(new PaymentCheckoutSession
        {
            InvoiceId = invoice.Invoice.Id, Provider = gateway.Provider, ProviderSessionId = result.SessionId, AmountMinor = invoice.Invoice.TotalMinor, Currency = invoice.Invoice.Currency, RequestedBy = requestedBy,
        });
        commercial.Audit("CHECKOUT_STARTED", invoice.Invoice.Id, gateway.Provider == "PAYPAL" ? "PayPal checkout opened; nothing is paid until PayPal confirms a completed capture." : "Hosted checkout opened at the payment provider; nothing is paid until the provider confirms it.", requestedBy);
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            if (!await db.PaymentCheckoutSessions.AnyAsync(s => s.ProviderSessionId == result.SessionId, cancel)) throw;
            // The racing request stored the same session first; the user still gets the (same) page.
        }
        return result.ClientSecret is null ? new CheckoutStarted(result.Url) : new CheckoutStarted(null, result.ClientSecret, configuration["Payments:Stripe:PublishableKey"]);
    }

    // ------------------------------------------------------------------ webhook

    public enum WebhookResult { Applied, Duplicate, Ignored, Rejected, BadSignature, NotConfigured, BadPayload, TryLater }

    public async Task<WebhookResult> HandleWebhookAsync(string rawBody, string? signatureHeader, CancellationToken cancel)
    {
        var secret = configuration["Payments:Stripe:WebhookSecret"];
        if (string.IsNullOrEmpty(secret)) return WebhookResult.NotConfigured;
        var tolerance = Math.Max(1, configuration.GetValue("Payments:Stripe:ToleranceSeconds", 300));
        if (!StripeSignature.Verify(secret, rawBody, signatureHeader, DateTimeOffset.UtcNow.ToUnixTimeSeconds(), tolerance)) return WebhookResult.BadSignature;

        JsonElement root;
        try { root = JsonDocument.Parse(rawBody).RootElement; }
        catch (JsonException) { return WebhookResult.BadPayload; }
        var eventId = Str(root, "id"); var type = Str(root, "type");
        if (eventId is null || eventId.Length > 100 || type is null || type.Length > 100 || !root.TryGetProperty("data", out var data) || !data.TryGetProperty("object", out var obj)) return WebhookResult.BadPayload;

        if (await db.PaymentWebhookEvents.AsNoTracking().AnyAsync(e => e.Id == eventId, cancel)) return WebhookResult.Duplicate;
        var facts = new PaymentFacts(Str(obj, "id") ?? "", Str(obj, "payment_status") ?? "", obj.TryGetProperty("amount_total", out var total) && total.ValueKind == JsonValueKind.Number && total.TryGetInt64(out var a) ? a : null,
            Str(obj, "currency"), Str(obj, "client_reference_id"), Str(obj, "payment_intent"));
        try
        {
            var (outcome, _) = await InTransactionAsync(async () =>
            {
                var result = type switch
                {
                    "checkout.session.completed" or "checkout.session.async_payment_succeeded" => await ApplyPaidAsync(facts, Actor, cancel),
                    "checkout.session.expired" or "checkout.session.async_payment_failed" => await ApplyExpiredAsync(facts.SessionId, cancel),
                    _ => ("IGNORED", (string?)"Event type is not used."),
                };
                db.PaymentWebhookEvents.Add(new PaymentWebhookEvent { Id = eventId, EventType = type, Outcome = result.Item1, Detail = result.Item2 });
                return result;
            }, cancel);
            return outcome switch { "APPLIED" => WebhookResult.Applied, "REJECTED" => WebhookResult.Rejected, _ => WebhookResult.Ignored };
        }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear();
            // Same event twice at once, or another settlement (a reconciliation, a second event of the same session, a bank-transfer record) won the race.
            if (await db.PaymentWebhookEvents.AsNoTracking().AnyAsync(e => e.Id == eventId, cancel)) return WebhookResult.Duplicate;
            if (await db.PaymentCheckoutSessions.AsNoTracking().AnyAsync(s => s.ProviderSessionId == facts.SessionId && s.Status == "COMPLETED", cancel)) return WebhookResult.Duplicate;
            if (await db.Payments.AsNoTracking().AnyAsync(p => db.PaymentCheckoutSessions.Any(s => s.ProviderSessionId == facts.SessionId && s.InvoiceId == p.InvoiceId), cancel)) return WebhookResult.Rejected;
            throw;
        }
    }

    /// <summary>
    /// PayPal calls this. The delivery is verified by PayPal itself (verify-webhook-signature), the event id is stored so a redelivery changes nothing, and the event is only a prompt:
    /// what it says is never trusted. The server asks PayPal for the order and settles from that answer through the same rules as every other path.
    /// </summary>
    public async Task<WebhookResult> HandlePayPalWebhookAsync(string rawBody, Func<string, string?> header, CancellationToken cancel)
    {
        if (Gateway("PAYPAL") is not IPayPalWebhookVerifier { Configured: true } verifier || Gateway("PAYPAL") is not { } gateway) return WebhookResult.NotConfigured;
        JsonElement root;
        try { root = JsonDocument.Parse(rawBody).RootElement; }
        catch (JsonException) { return WebhookResult.BadPayload; }
        var eventId = Str(root, "id"); var type = Str(root, "event_type");
        if (eventId is null || eventId.Length > 100 || type is null || type.Length > 100 || !root.TryGetProperty("resource", out var resource) || resource.ValueKind != JsonValueKind.Object) return WebhookResult.BadPayload;
        try { if (!await verifier.VerifyWebhookAsync(rawBody, header, cancel)) return WebhookResult.BadSignature; }
        catch (CommercialException) { return WebhookResult.TryLater; }
        if (await db.PaymentWebhookEvents.AsNoTracking().AnyAsync(e => e.Id == eventId, cancel)) return WebhookResult.Duplicate;
        var orderId = type switch
        {
            "CHECKOUT.ORDER.APPROVED" => Str(resource, "id"),
            "PAYMENT.CAPTURE.COMPLETED" or "PAYMENT.CAPTURE.PENDING" or "PAYMENT.CAPTURE.DENIED" => PayPalOrderOf(resource),
            _ => null,
        };
        string outcome = "IGNORED"; string? detail = "Event type is not used or names no order.";
        if (orderId is not null && orderId.Length <= 100)
        {
            if (!await db.PaymentCheckoutSessions.AsNoTracking().AnyAsync(s => s.ProviderSessionId == orderId && s.Provider == "PAYPAL", cancel)) detail = "Unknown checkout session.";
            else
            {
                try
                {
                    (outcome, detail) = await ReconcileSessionAsync(gateway, orderId, PayPalActor, cancel);
                    if (outcome == "EXPIRED") outcome = "APPLIED";
                }
                catch (CommercialException) { return WebhookResult.TryLater; }
                catch (DbUpdateException) { db.ChangeTracker.Clear(); outcome = "IGNORED"; detail = "Another settlement won the race."; }
            }
        }
        db.PaymentWebhookEvents.Add(new PaymentWebhookEvent { Id = eventId, Provider = "PAYPAL", EventType = type, Outcome = outcome, Detail = detail });
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); return WebhookResult.Duplicate; }
        return outcome switch { "APPLIED" => WebhookResult.Applied, "REJECTED" => WebhookResult.Rejected, _ => WebhookResult.Ignored };
    }
    /// <summary>The order a capture belongs to: the "up" link of the capture, else supplementary_data.related_ids.order_id.</summary>
    private static string? PayPalOrderOf(JsonElement capture)
    {
        if (capture.TryGetProperty("links", out var links) && links.ValueKind == JsonValueKind.Array)
            foreach (var link in links.EnumerateArray())
                if (Str(link, "rel") == "up" && Str(link, "href") is { } href && href.Contains("/v2/checkout/orders/", StringComparison.Ordinal))
                    return Uri.UnescapeDataString(href[(href.LastIndexOf('/') + 1)..]);
        return capture.TryGetProperty("supplementary_data", out var s) && s.TryGetProperty("related_ids", out var ids) ? Str(ids, "order_id") : null;
    }
    // ------------------------------------------------------------------ reconciliation

    /// <summary>
    /// Asks the provider about open checkout sessions (older than the given age, at most a week old, at most 50 per run) and applies what it says through the same checks as a webhook:
    /// a paid session settles its invoice once, an expired one is closed, an unpaid open one is left alone. A provider error on one session is counted and does not stop the others.
    /// </summary>
    public async Task<ReconcileSummary> ReconcileAsync(string? invoiceId, TimeSpan olderThan, CancellationToken cancel)
    {
        if (!ReconcileEnabled) throw new CommercialException("PAYMENTS_NOT_CONFIGURED", StatusCodes.Status503ServiceUnavailable);
        var now = DateTime.UtcNow; var before = now - olderThan; var after = now.AddDays(-7);
        var sessions = await db.PaymentCheckoutSessions.AsNoTracking()
            .Where(s => s.Status == "OPEN" && s.CreatedAt <= before && s.CreatedAt > after && (invoiceId == null || s.InvoiceId == invoiceId))
            .OrderBy(s => s.CreatedAt).Take(50).Select(s => new { s.ProviderSessionId, s.Provider }).ToListAsync(cancel);
        int applied = 0, expired = 0, unchanged = 0, rejected = 0, errors = 0;
        foreach (var session in sessions)
        {
            try
            {
                var gateway = Gateway(session.Provider);
                if (gateway is null || !gateway.Configured) { errors++; continue; }
                var (outcome, _) = await ReconcileSessionAsync(gateway, session.ProviderSessionId, ReconcileActor, cancel);
                switch (outcome) { case "APPLIED": applied++; break; case "EXPIRED": expired++; break; case "REJECTED": rejected++; break; default: unchanged++; break; }
            }
            catch (CommercialException) { errors++; }
            catch (DbUpdateException)
            {
                // A webhook settled the same session between our read and our write: that is the desired end state.
                db.ChangeTracker.Clear(); unchanged++;
            }
        }
        if (sessions.Count > 0) logger.LogInformation("Payment reconciliation checked {Checked} session(s): {Applied} settled, {Expired} expired, {Rejected} rejected, {Errors} error(s).", sessions.Count, applied, expired, rejected, errors);
        return new ReconcileSummary(sessions.Count, applied, expired, unchanged, rejected, errors);
    }
    /// <summary>
    /// Asks the session's own provider what it says now and applies it through the shared rules. A PayPal order the customer has approved is captured here, by the server, but only while
    /// the invoice is still payable and the order matches what was stored; otherwise it is left uncaptured, so no money moves for an invoice that cannot take it.
    /// </summary>
    private async Task<(string Outcome, string? Detail)> ReconcileSessionAsync(IPaymentGateway gateway, string sessionId, string actor, CancellationToken cancel)
    {
        var provider = await gateway.GetCheckoutAsync(sessionId, cancel);
        if (provider.Status == "approved" && gateway.Provider == "PAYPAL" && await CaptureAllowedAsync(provider, cancel)) provider = await gateway.CaptureAsync(sessionId, cancel);
        var facts = new PaymentFacts(provider.SessionId, provider.PaymentStatus, provider.AmountTotal, provider.Currency, provider.ClientReferenceId, provider.PaymentIntent);
        return await InTransactionAsync(async () =>
        {
            if (provider.Status == "complete" && provider.PaymentStatus == "paid") return await ApplyPaidAsync(facts, actor, cancel);
            if (provider.Status == "expired") { var r = await ApplyExpiredAsync(sessionId, cancel); return (r.Item1 == "APPLIED" ? "EXPIRED" : r.Item1, r.Item2); }
            return ("IGNORED", (string?)"Still open or not paid at the provider.");
        }, cancel);
    }
    private async Task<bool> CaptureAllowedAsync(ProviderSession order, CancellationToken cancel)
    {
        var session = await db.PaymentCheckoutSessions.AsNoTracking().SingleOrDefaultAsync(s => s.ProviderSessionId == order.SessionId, cancel);
        if (session is null || session.Status != "OPEN" || session.Provider != "PAYPAL") return false;
        var invoice = await db.Invoices.AsNoTracking().SingleOrDefaultAsync(i => i.Id == session.InvoiceId, cancel);
        if (invoice is null || invoice.Status != "ISSUED" || await db.Payments.AnyAsync(p => p.InvoiceId == invoice.Id, cancel)) return false;
        return order.ClientReferenceId == invoice.Id && order.AmountTotal == invoice.TotalMinor && order.AmountTotal == session.AmountMinor
            && string.Equals(order.Currency, invoice.Currency, StringComparison.OrdinalIgnoreCase) && string.Equals(order.Currency, session.Currency, StringComparison.OrdinalIgnoreCase);
    }
    /// <summary>The company Admin's "check my payment now": reconciles the open sessions of one invoice they own, regardless of age.</summary>
    public async Task<object> RefreshInvoiceAsync(string ownerKey, string invoiceId, CancellationToken cancel)
    {
        var owns = await (from i in db.Invoices.AsNoTracking() join a in db.Agreements on i.AgreementId equals a.Id join c in db.CommercialCustomers on a.CustomerId equals c.Id
                          where i.Id == invoiceId && c.BillingKey == ownerKey select i.Id).AnyAsync(cancel);
        if (!owns) throw CommercialException.NotFound();
        if (ReconcileEnabled) await ReconcileAsync(invoiceId, TimeSpan.Zero, cancel);
        var status = await db.Invoices.AsNoTracking().Where(i => i.Id == invoiceId).Select(i => i.Status).SingleAsync(cancel);
        return new { status = status.ToLowerInvariant() };
    }

    // ------------------------------------------------------------------ shared settlement rules

    private static string? Str(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    private async Task<(string Outcome, string? Detail)> InTransactionAsync(Func<Task<(string, string?)>> work, CancellationToken cancel)
    {
        var strategy = db.Database.CreateExecutionStrategy();
        return await strategy.ExecuteAsync(async () =>
        {
            db.ChangeTracker.Clear();
            await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancel);
            var result = await work();
            await db.SaveChangesAsync(cancel);
            await transaction.CommitAsync(cancel);
            if (result.Item1 == "REJECTED") logger.LogWarning("Online payment rejected: {Detail}", result.Item2);
            return result;
        });
    }

    /// <summary>Settles the invoice of a paid session. Only ISSUED invoices settle, only once, and only when every fact matches what the server stored.</summary>
    private async Task<(string, string?)> ApplyPaidAsync(PaymentFacts f, string actor, CancellationToken cancel)
    {
        var session = f.SessionId.Length == 0 ? null : await db.PaymentCheckoutSessions.SingleOrDefaultAsync(s => s.ProviderSessionId == f.SessionId, cancel);
        if (session is null) return await RejectAsync("Unknown checkout session.", f.SessionId, actor);
        if (session.Status == "COMPLETED") return ("IGNORED", "This session was already settled.");
        var invoice = await db.Invoices.Include(i => i.Agreement).SingleAsync(i => i.Id == session.InvoiceId, cancel);
        if (f.PaymentStatus != "paid") return ("IGNORED", "The checkout is not paid yet.");
        if (f.InvoiceReference != invoice.Id) return await RejectAsync("The reference does not match the invoice.", invoice.Id, actor);
        var currency = f.Currency?.ToUpperInvariant();
        if (currency != invoice.Currency || currency != session.Currency) return await RejectAsync("The currency does not match the invoice.", invoice.Id, actor);
        if (f.Amount != invoice.TotalMinor || f.Amount != session.AmountMinor) return await RejectAsync("The amount does not match the invoice.", invoice.Id, actor);
        if (invoice.Status != "ISSUED" || await db.Payments.AnyAsync(p => p.InvoiceId == invoice.Id, cancel))
            return await RejectAsync("The invoice was already paid; this payment needs a manual refund review.", invoice.Id, actor);
        var reference = f.PaymentIntent ?? f.SessionId;
        if (await db.Payments.AnyAsync(p => p.Reference == reference || p.ProviderRef == reference, cancel)) return await RejectAsync("This provider payment was already recorded.", invoice.Id, actor);

        var payment = new Payment
        {
            InvoiceId = invoice.Id, TotalMinor = invoice.TotalMinor, Currency = invoice.Currency, Method = session.Provider == "PAYPAL" ? "ONLINE_PAYPAL" : "ONLINE_CARD", ProviderRef = reference, Reference = reference,
            Note = session.Provider == "PAYPAL" ? "Paid online through PayPal; PayPal reported the capture completed." : "Paid online through the hosted checkout; confirmed by the payment provider.", PaidDate = DateOnly.FromDateTime(DateTime.UtcNow),
        };
        db.Payments.Add(payment);
        invoice.Status = "PAID";
        if (invoice.Agreement.Status == "PENDING_PAYMENT") invoice.Agreement.Status = "PAID_AWAITING_SETUP";
        session.Status = "COMPLETED"; session.CompletedAt = DateTime.UtcNow;
        commercial.Audit("ONLINE_PAYMENT_CONFIRMED", payment.Id, actor == ReconcileActor ? payment.Note + " (found by reconciliation, no webhook had arrived)" : payment.Note, actor);
        var contact = await db.CommercialCustomers.Where(c => c.Id == invoice.Agreement.CustomerId).Select(c => c.Email).SingleAsync(cancel);
        await notifier.PaymentConfirmedAsync(contact, invoice.Id, invoice.Number, SafePermit.Web.Email.EmailText.Money(invoice.TotalMinor, invoice.Currency));
        return ("APPLIED", null);
    }

    /// <summary>An expired session is closed only while it is still OPEN; a settled one is never reopened or expired.</summary>
    private async Task<(string, string?)> ApplyExpiredAsync(string sessionId, CancellationToken cancel)
    {
        var session = sessionId.Length == 0 ? null : await db.PaymentCheckoutSessions.SingleOrDefaultAsync(s => s.ProviderSessionId == sessionId, cancel);
        if (session is null) return ("IGNORED", "Unknown checkout session.");
        if (session.Status != "OPEN") return ("IGNORED", "The session is not open.");
        session.Status = "EXPIRED";
        return ("APPLIED", null);
    }

    /// <summary>Records a rejection once per entity and reason, so a timer that meets the same bad session every few minutes does not fill the audit trail.</summary>
    private async Task<(string, string?)> RejectAsync(string detail, string? entity, string actor)
    {
        var id = entity ?? "unknown";
        if (!await db.CommercialAuditEvents.AnyAsync(e => e.EventType == "ONLINE_PAYMENT_REJECTED" && e.EntityId == id && e.Note == detail))
            commercial.Audit("ONLINE_PAYMENT_REJECTED", id, detail, actor);
        return ("REJECTED", detail);
    }
}

/// <summary>Runs reconciliation on a timer (Payments:ReconcileIntervalSeconds, default 300, 0 = off) so a missed or delayed webhook heals without anyone noticing.</summary>
public sealed class PaymentReconciliationService(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<PaymentReconciliationService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        var seconds = configuration.GetValue("Payments:ReconcileIntervalSeconds", 300);
        if (seconds <= 0 || string.IsNullOrWhiteSpace(configuration.GetConnectionString("SafePermit"))) return;
        var olderThan = TimeSpan.FromMinutes(Math.Max(0, configuration.GetValue("Payments:ReconcileAfterMinutes", 10)));
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(5, seconds)));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var payments = scope.ServiceProvider.GetRequiredService<PaymentService>();
                if (payments.ReconcileEnabled) await payments.ReconcileAsync(null, olderThan, stopping);
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested) { }
            catch (Exception error) { logger.LogWarning("Payment reconciliation failed and will run again: {Error}", error.GetType().Name); }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }
}
