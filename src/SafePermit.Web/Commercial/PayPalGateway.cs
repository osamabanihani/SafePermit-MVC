using System.Globalization;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
namespace SafePermit.Web.Commercial;

/// <summary>What the PayPal webhook endpoint needs from the gateway: whether PayPal is configured and whether a delivery really came from PayPal.</summary>
public interface IPayPalWebhookVerifier
{
    bool Configured { get; }
    /// <summary>Asks PayPal to verify the delivery. <paramref name="header"/> reads a request header by name. Only an exact SUCCESS answer is a yes; anything else, including an error, is a no.</summary>
    Task<bool> VerifyWebhookAsync(string rawBody, Func<string, string?> header, CancellationToken cancel);
}

/// <summary>
/// PayPal Checkout (Orders v2) over its HTTPS API, by redirect: the customer is sent to PayPal's own page and never types anything here, and no PayPal script runs in our pages.
/// The credentials come from server configuration only (Payments:PayPal:ClientId, ClientSecret, WebhookId). Approval is not payment: the order is paid only when the server
/// captures it and PayPal reports the capture COMPLETED. Failures become stable codes (502 PAYMENT_PROVIDER_ERROR, 504 PAYMENT_PROVIDER_TIMEOUT); PayPal's response body and the
/// credentials are never copied into an exception or a log.
/// </summary>
public sealed class PayPalGateway(HttpClient http, IConfiguration configuration) : IPaymentGateway, IPayPalWebhookVerifier
{
    public string Provider => "PAYPAL";
    private string ClientId => configuration["Payments:PayPal:ClientId"] ?? "";
    private string ClientSecret => configuration["Payments:PayPal:ClientSecret"] ?? "";
    private string WebhookId => configuration["Payments:PayPal:WebhookId"] ?? "";
    /// <summary>Sandbox unless Payments:PayPal:Environment says Live (and Payments:AllowLiveKeys allows it, checked at start-up). Payments:PayPal:ApiBase overrides the address for a local stand-in.</summary>
    private string Api => (configuration["Payments:PayPal:ApiBase"] ?? (IsLive ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com")).TrimEnd('/');
    private bool IsLive => string.Equals(configuration["Payments:PayPal:Environment"], "Live", StringComparison.OrdinalIgnoreCase);
    public bool Configured => configuration.GetValue("Payments:PayPal:Enabled", false) && ClientId.Length > 0 && ClientSecret.Length > 0 && WebhookId.Length > 0;

    // One access token per credential pair, reused until a minute before it expires.
    private static readonly object TokenLock = new();
    private static (string Key, string Token, DateTime Expires)? cachedToken;

    private async Task<string> TokenAsync(CancellationToken cancel)
    {
        var key = Api + "|" + ClientId;
        lock (TokenLock) { if (cachedToken is { } c && c.Key == key && c.Expires > DateTime.UtcNow) return c.Token; }
        using var message = new HttpRequestMessage(HttpMethod.Post, Api + "/v1/oauth2/token") { Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["grant_type"] = "client_credentials" }) };
        message.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(ClientId + ":" + ClientSecret)));
        using var json = await SendCoreAsync(message, cancel);
        var token = Str(json.RootElement, "access_token");
        if (string.IsNullOrEmpty(token) || token.Length > 4000) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        var seconds = json.RootElement.TryGetProperty("expires_in", out var e) && e.ValueKind == JsonValueKind.Number && e.TryGetInt32(out var n) ? n : 300;
        lock (TokenLock) cachedToken = (key, token, DateTime.UtcNow.AddSeconds(Math.Clamp(seconds - 60, 30, 3600)));
        return token;
    }

    private async Task<JsonDocument> SendCoreAsync(HttpRequestMessage message, CancellationToken cancel)
    {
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

    private async Task<JsonDocument> SendAsync(HttpRequestMessage message, CancellationToken cancel)
    {
        message.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync(cancel));
        return await SendCoreAsync(message, cancel);
    }

    public async Task<CheckoutSessionResult> CreateCheckoutAsync(CheckoutRequest r, CancellationToken cancel)
    {
        var body = new
        {
            intent = "CAPTURE",
            purchase_units = new[]
            {
                new
                {
                    reference_id = r.InvoiceId, custom_id = r.InvoiceId, description = "SafePermit invoice " + r.InvoiceNumber,
                    amount = new { currency_code = r.Currency.ToUpperInvariant(), value = PayPalAmount.ToDecimalString(r.AmountMinor, r.Currency) },
                },
            },
            payment_source = new
            {
                paypal = new { experience_context = new { brand_name = "SafePermit", shipping_preference = "NO_SHIPPING", user_action = "PAY_NOW", return_url = r.SuccessUrl, cancel_url = r.CancelUrl } },
            },
        };
        using var message = new HttpRequestMessage(HttpMethod.Post, Api + "/v2/checkout/orders") { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };
        message.Headers.Add("PayPal-Request-Id", r.IdempotencyKey);
        using var json = await SendAsync(message, cancel);
        var id = Str(json.RootElement, "id");
        string? url = null;
        if (json.RootElement.TryGetProperty("links", out var links) && links.ValueKind == JsonValueKind.Array)
            foreach (var rel in new[] { "payer-action", "approve" })
            {
                url = links.EnumerateArray().Where(l => Str(l, "rel") == rel).Select(l => Str(l, "href")).FirstOrDefault(h => !string.IsNullOrEmpty(h));
                if (url is not null) break;
            }
        if (string.IsNullOrEmpty(id) || id.Length > 100 || string.IsNullOrEmpty(url) || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || !IsPaymentPage(uri))
            throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        return new CheckoutSessionResult(id, url);
    }

    /// <summary>A payment page must be https. The one exception is a local stand-in: when the configured API itself is on this machine (tests and the trial tool), a loopback page is accepted.</summary>
    private bool IsPaymentPage(Uri page) => page.Scheme == Uri.UriSchemeHttps
        || (page.Scheme == Uri.UriSchemeHttp && page.IsLoopback && Uri.TryCreate(Api, UriKind.Absolute, out var api) && api.IsLoopback);

    public async Task<ProviderSession> GetCheckoutAsync(string sessionId, CancellationToken cancel)
    {
        using var message = new HttpRequestMessage(HttpMethod.Get, Api + "/v2/checkout/orders/" + Uri.EscapeDataString(sessionId));
        using var json = await SendAsync(message, cancel);
        return ToSession(json.RootElement, sessionId);
    }

    /// <summary>
    /// Captures an approved order. The request id is stable per order, so a repeat is answered with the same result. If PayPal refuses (for example because the order was already
    /// captured by an earlier call), the order is read again and whatever state it is in is returned; only a capture it reports COMPLETED will ever settle an invoice.
    /// </summary>
    public async Task<ProviderSession> CaptureAsync(string sessionId, CancellationToken cancel)
    {
        using var message = new HttpRequestMessage(HttpMethod.Post, Api + "/v2/checkout/orders/" + Uri.EscapeDataString(sessionId) + "/capture") { Content = new StringContent("{}", Encoding.UTF8, "application/json") };
        message.Headers.Add("PayPal-Request-Id", "capture-" + sessionId);
        try
        {
            using var json = await SendAsync(message, cancel);
            return ToSession(json.RootElement, sessionId);
        }
        catch (CommercialException) when (!cancel.IsCancellationRequested)
        {
            return await GetCheckoutAsync(sessionId, cancel);
        }
    }

    /// <summary>
    /// Reads an order (the answer of "show order" or "capture") into the provider-neutral shape the settlement rules use:
    /// "complete"/"paid" only for an order COMPLETED with a capture COMPLETED; VOIDED is "expired"; APPROVED is "approved" (it still has to be captured); anything else is "open".
    /// </summary>
    public static ProviderSession ToSession(JsonElement order, string requestedId)
    {
        var id = Str(order, "id");
        if (id is null || id != requestedId) throw new CommercialException("PAYMENT_PROVIDER_ERROR", StatusCodes.Status502BadGateway);
        var status = Str(order, "status") ?? "";
        JsonElement unit = default; var hasUnit = order.TryGetProperty("purchase_units", out var units) && units.ValueKind == JsonValueKind.Array && units.GetArrayLength() > 0 && (unit = units[0]).ValueKind == JsonValueKind.Object;
        JsonElement capture = default; var hasCapture = hasUnit && unit.TryGetProperty("payments", out var payments) && payments.ValueKind == JsonValueKind.Object
            && payments.TryGetProperty("captures", out var captures) && captures.ValueKind == JsonValueKind.Array && captures.GetArrayLength() > 0 && (capture = captures[0]).ValueKind == JsonValueKind.Object;
        var amountSource = hasCapture && capture.TryGetProperty("amount", out var captured) ? captured : hasUnit && unit.TryGetProperty("amount", out var ordered) ? ordered : default;
        var currency = Str(amountSource, "currency_code")?.ToLowerInvariant();
        long? minor = currency is null ? null : PayPalAmount.ToMinor(Str(amountSource, "value"), currency);
        var reference = (hasCapture ? Str(capture, "custom_id") : null) ?? (hasUnit ? Str(unit, "custom_id") : null);
        string sessionStatus, paymentStatus;
        if (status == "COMPLETED" && hasCapture) { sessionStatus = "complete"; paymentStatus = Str(capture, "status") == "COMPLETED" ? "paid" : "unpaid"; }
        else if (status == "VOIDED") { sessionStatus = "expired"; paymentStatus = "unpaid"; }
        else if (status == "APPROVED") { sessionStatus = "approved"; paymentStatus = "unpaid"; }
        else { sessionStatus = "open"; paymentStatus = "unpaid"; }
        return new ProviderSession(id, sessionStatus, paymentStatus, minor, currency, reference, hasCapture ? Str(capture, "id") : null);
    }

    public async Task<bool> VerifyWebhookAsync(string rawBody, Func<string, string?> header, CancellationToken cancel)
    {
        if (!Configured) return false;
        string? Get(string name, int max) { var v = header(name); return string.IsNullOrWhiteSpace(v) || v.Length > max ? null : v; }
        var id = Get("PAYPAL-TRANSMISSION-ID", 100); var time = Get("PAYPAL-TRANSMISSION-TIME", 40); var signature = Get("PAYPAL-TRANSMISSION-SIG", 1000);
        var certUrl = Get("PAYPAL-CERT-URL", 400); var algorithm = Get("PAYPAL-AUTH-ALGO", 40);
        if (id is null || time is null || signature is null || certUrl is null || algorithm is null) return false;
        // Without a local stand-in, the certificate must be on a PayPal host, so a forged header cannot send PayPal off to read someone else's certificate.
        if (!Uri.TryCreate(certUrl, UriKind.Absolute, out var cert) || (!cert.Host.EndsWith(".paypal.com", StringComparison.OrdinalIgnoreCase) && !(cert.IsLoopback && Uri.TryCreate(Api, UriKind.Absolute, out var api) && api.IsLoopback))) return false;
        // The event goes back to PayPal exactly as it was received: re-serialising it can change the bytes the signature covers.
        var request = "{\"auth_algo\":" + JsonSerializer.Serialize(algorithm) + ",\"cert_url\":" + JsonSerializer.Serialize(certUrl) + ",\"transmission_id\":" + JsonSerializer.Serialize(id)
            + ",\"transmission_sig\":" + JsonSerializer.Serialize(signature) + ",\"transmission_time\":" + JsonSerializer.Serialize(time) + ",\"webhook_id\":" + JsonSerializer.Serialize(WebhookId)
            + ",\"webhook_event\":" + rawBody + "}";
        try
        {
            using var message = new HttpRequestMessage(HttpMethod.Post, Api + "/v1/notifications/verify-webhook-signature") { Content = new StringContent(request, Encoding.UTF8, "application/json") };
            using var json = await SendAsync(message, cancel);
            return Str(json.RootElement, "verification_status") == "SUCCESS";
        }
        catch (CommercialException) { return false; }
    }

    private static string? Str(JsonElement e, string name) => e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}

/// <summary>PayPal states money as a decimal string ("100.00"); the system keeps exact minor units. The conversion is exact or it is refused, never rounded.</summary>
public static class PayPalAmount
{
    private static decimal Scale(int digits) => digits == 3 ? 1000m : 100m;
    private static int Digits(string currency) => string.Equals(currency, "JOD", StringComparison.OrdinalIgnoreCase) ? 3 : 2;
    public static string ToDecimalString(long minor, string currency)
    {
        var digits = Digits(currency);
        return (minor / Scale(digits)).ToString("F" + digits, CultureInfo.InvariantCulture);
    }
    public static long? ToMinor(string? value, string currency)
    {
        if (string.IsNullOrEmpty(value) || !decimal.TryParse(value, NumberStyles.AllowDecimalPoint, CultureInfo.InvariantCulture, out var amount)) return null;
        var scaled = amount * Scale(Digits(currency));
        return scaled == decimal.Truncate(scaled) && scaled is >= 0 and <= 1_000_000_000_000m ? (long)scaled : null;
    }
}
