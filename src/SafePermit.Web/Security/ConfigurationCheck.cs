using System.Text.RegularExpressions;

namespace SafePermit.Web.Security;

public enum CheckLevel { Error, Warning }
public sealed record CheckIssue(CheckLevel Level, string Key, string Message);

/// <summary>
/// Validates deployment configuration. Outside Development a bad value stops the host at startup (errors) or is logged (warnings); the same checks run from
/// the console with `--check-config`. Messages name the setting, never its value, so the report is safe to paste into a ticket.
/// </summary>
public static class ConfigurationCheck
{
    private static readonly Regex Sql = new("(?i)(server|data source)=", RegexOptions.Compiled);

    public static List<CheckIssue> Run(IConfiguration c, string environment)
    {
        var issues = new List<CheckIssue>();
        void Error(string key, string message) => issues.Add(new(CheckLevel.Error, key, message));
        void Warn(string key, string message) => issues.Add(new(CheckLevel.Warning, key, message));
        var production = !string.Equals(environment, "Development", StringComparison.OrdinalIgnoreCase);

        var connection = c.GetConnectionString("SafePermit");
        if (string.IsNullOrWhiteSpace(connection)) Error("ConnectionStrings:SafePermit", "No database connection string. The site would answer 503 for every API call.");
        else if (!Sql.IsMatch(connection)) Error("ConnectionStrings:SafePermit", "Does not look like a SQL Server connection string.");
        else if (production)
        {
            if (Regex.IsMatch(connection, "(?i)trustservercertificate=true")) Warn("ConnectionStrings:SafePermit", "TrustServerCertificate=True skips certificate validation; use a certificate the host trusts.");
            if (!Regex.IsMatch(connection, "(?i)encrypt=(true|strict|mandatory)") && !connection.Contains("localhost", StringComparison.OrdinalIgnoreCase)) Warn("ConnectionStrings:SafePermit", "Add Encrypt=True so database traffic is encrypted.");
            if (Regex.IsMatch(connection, "(?i)(user id|uid)=sa(;|$)")) Error("ConnectionStrings:SafePermit", "Do not connect as the sa account; use a least-privilege login.");
        }

        if (production)
        {
            var baseUrl = c["PublicBaseUrl"];
            if (string.IsNullOrWhiteSpace(baseUrl)) Error("PublicBaseUrl", "Required: QR links and payment return links are built from it.");
            else if (!Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !string.IsNullOrEmpty(uri.PathAndQuery.Trim('/'))) Error("PublicBaseUrl", "Must be an absolute https:// origin with no path (for example https://permits.example.com).");

            var hosts = c["AllowedHosts"];
            if (string.IsNullOrWhiteSpace(hosts) || hosts.Split(';').Any(h => h.Trim() == "*")) Error("AllowedHosts", "Must list the real host names (semicolon separated), not *.");

            if (string.Equals(c["Auth:Mode"], "local", StringComparison.OrdinalIgnoreCase)) Error("Auth:Mode", "The browser-local mode is for the legacy test harness only and must not run in production.");
            if (c.GetValue("Security:CspReportOnly", false)) Warn("Security:CspReportOnly", "The Content Security Policy is only reporting. Turn it off before production.");
        }

        // Demonstration disclosure: off by default; switching it on needs the identifier of the approved demonstration configuration.
        var demo = DemoDisclosureSettings.From(c);
        if (demo.Problem is not null) Error(demo.Problem.StartsWith("Demo:Enabled must", StringComparison.Ordinal) ? "Demo:Enabled" : "Demo:ReleaseReference", demo.Problem);
        else if (demo.Enabled && production) Warn("Demo:Enabled", "Demonstration mode is on: every page carries the demonstration notice. Do not use this host for real work authorization.");

        if (c.GetValue("Assistant:Enabled", false) && !SafePermit.Web.Assistant.AssistantOptions.IsLocal(c["Assistant:OllamaUrl"] ?? new SafePermit.Web.Assistant.AssistantOptions().OllamaUrl))
            Error("Assistant:OllamaUrl", "The assistant uses a local model only: give a loopback address such as http://127.0.0.1:11434.");

        // AI foundation: off by default; switching it on needs a recorded evaluation sign-off, a provider that exists, and never the mock in production.
        var aiProvider = (c["Ai:Provider"] ?? "disabled").Trim().ToLowerInvariant();
        if (aiProvider is not ("disabled" or "mock" or "openai" or "anthropic" or "gemini" or "selfhosted")) Error("Ai:Provider", "Unknown provider. Use disabled, mock, openai, anthropic, gemini or selfhosted.");
        if (production && aiProvider == "mock") Error("Ai:Provider", "The mock provider is for tests and development and must not run in production.");
        if (c.GetValue("Ai:Enabled", false))
        {
            if (string.IsNullOrWhiteSpace(c["Ai:EvaluationReference"])) Error("Ai:EvaluationReference", "AI cannot be enabled without the identifier of the signed-off provider evaluation (docs/ai/BENCHMARK-PLAN.md).");
            if (aiProvider is "disabled") Error("Ai:Provider", "Ai:Enabled is true but the provider is disabled.");
            if (aiProvider == "selfhosted") Error("Ai:Provider", "No adapter for 'selfhosted' exists yet; the feature cannot be enabled with it.");
            if (aiProvider is "openai" or "anthropic" or "gemini")
            {
                var section = aiProvider switch { "openai" => "OpenAI", "anthropic" => "Anthropic", _ => "Gemini" };
                if (string.IsNullOrWhiteSpace(c[$"Ai:{section}:ApiKey"])) Error($"Ai:{section}:ApiKey", "Required to use this provider. Set it as a server-side secret (environment variable or secret store), never in a file in the repository.");
                if (string.IsNullOrWhiteSpace(c[$"Ai:{section}:Model"])) Error($"Ai:{section}:Model", "Required: there is no default model; use the one chosen by the evaluation.");
                else if (c[$"Ai:{section}:Model"]!.Contains("latest", StringComparison.OrdinalIgnoreCase)) Warn($"Ai:{section}:Model", "A '-latest' alias changes without notice; pin an exact model so an evaluation stays valid.");
                if (c.GetValue("Ai:DailyBudgetUsd", 0m) > 0 && (c.GetValue<decimal?>($"Ai:{section}:InputPerMillion") is null || c.GetValue<decimal?>($"Ai:{section}:OutputPerMillion") is null))
                    Error($"Ai:{section}:InputPerMillion", "A daily budget needs the input and output prices (USD per million tokens) to estimate cost.");
            }
        }

        if (c["Ai:OpenAI:Api"] is { Length: > 0 } openAiApi && !openAiApi.Equals("responses", StringComparison.OrdinalIgnoreCase) && !openAiApi.Equals("chat", StringComparison.OrdinalIgnoreCase)) Error("Ai:OpenAI:Api", "Use responses (default) or chat.");
        if (c["Ai:Anthropic:StructuredMode"] is { Length: > 0 } mode && !mode.Equals("output_config", StringComparison.OrdinalIgnoreCase) && !mode.Equals("tool", StringComparison.OrdinalIgnoreCase)) Error("Ai:Anthropic:StructuredMode", "Use output_config (default) or tool.");

        var qr = c["Qr:SigningKey"];
        if (string.IsNullOrEmpty(qr)) Warn("Qr:SigningKey", "Not set: permit QR codes and their verification are switched off.");
        else if (qr.Length < 32) Error("Qr:SigningKey", "Must be at least 32 characters (use a random value, for example `openssl rand -base64 48`).");

        var smtpHost = c["Email:Smtp:Host"]; var from = c["Email:FromAddress"];
        if (string.IsNullOrWhiteSpace(smtpHost) && string.IsNullOrWhiteSpace(from)) Warn("Email", "Not configured: password recovery, notification emails and invoice emails are switched off (users must ask their administrator to reset a password).");
        else
        {
            if (string.IsNullOrWhiteSpace(smtpHost)) Error("Email:Smtp:Host", "Set the SMTP host, or clear Email:FromAddress to keep email off.");
            if (string.IsNullOrWhiteSpace(from) || !System.Net.Mail.MailAddress.TryCreate(from, out _)) Error("Email:FromAddress", "Must be a valid sender address on a domain you control.");
            if (c["Email:Smtp:Port"] is { Length: > 0 } port && !(int.TryParse(port, out var number) && number is > 0 and < 65536)) Error("Email:Smtp:Port", "Must be a port number (587 for STARTTLS).");
            var security = (c["Email:Smtp:Security"] ?? "starttls").ToLowerInvariant();
            if (security is not ("starttls" or "none")) Error("Email:Smtp:Security", "Use starttls (or none for a local test relay only).");
            else if (security == "none" && production) Error("Email:Smtp:Security", "Plain SMTP without TLS is not allowed in production: reset links would cross the network unencrypted.");
            if (!string.IsNullOrEmpty(c["Email:Smtp:Username"]) && string.IsNullOrEmpty(c["Email:Smtp:Password"])) Error("Email:Smtp:Password", "A username is set without a password.");
            if (production && string.IsNullOrWhiteSpace(c["PublicBaseUrl"])) Error("PublicBaseUrl", "Required for the links in emails.");
        }
        if (production && string.IsNullOrWhiteSpace(c["DataProtection:KeysPath"]) && !string.IsNullOrWhiteSpace(smtpHost))
            Warn("DataProtection:KeysPath", "Not set: password reset links are signed with keys kept in the service account's profile. Set a persistent, protected folder so links survive restarts and work on every instance.");

        var stripeKey = c["Payments:Stripe:SecretKey"]; var stripeHook = c["Payments:Stripe:WebhookSecret"];
        if (string.IsNullOrEmpty(stripeKey) != string.IsNullOrEmpty(stripeHook)) Error("Payments:Stripe", "SecretKey and WebhookSecret must be set together, or both left empty to keep online payment off.");
        if (!string.IsNullOrEmpty(stripeKey))
        {
            if (stripeKey.StartsWith("sk_live_", StringComparison.Ordinal) && !c.GetValue("Payments:AllowLiveKeys", false))
                Error("Payments:Stripe:SecretKey", "A live Stripe key is configured but Payments:AllowLiveKeys is not true. Live payments must be switched on deliberately.");
            if (!stripeKey.StartsWith("sk_", StringComparison.Ordinal) && !stripeKey.StartsWith("rk_", StringComparison.Ordinal)) Warn("Payments:Stripe:SecretKey", "Does not look like a Stripe secret or restricted key.");
            if (!string.IsNullOrEmpty(stripeHook) && !stripeHook.StartsWith("whsec_", StringComparison.Ordinal)) Warn("Payments:Stripe:WebhookSecret", "Stripe webhook secrets start with whsec_.");
        }
        else Warn("Payments:Stripe", "Not configured: online payment is switched off (bank-transfer records still work).");
        var paypalOn = c.GetValue("Payments:PayPal:Enabled", false);
        var paypalId = c["Payments:PayPal:ClientId"]; var paypalSecret = c["Payments:PayPal:ClientSecret"]; var paypalHook = c["Payments:PayPal:WebhookId"];
        var activeProvider = (c["Payments:ActiveProvider"] ?? "").Trim();
        if (activeProvider.Length > 0 && !activeProvider.Equals("STRIPE", StringComparison.OrdinalIgnoreCase) && !activeProvider.Equals("PAYPAL", StringComparison.OrdinalIgnoreCase))
            Error("Payments:ActiveProvider", "Must be STRIPE or PAYPAL, or left empty.");
        if (paypalOn)
        {
            if (string.IsNullOrEmpty(paypalId) || string.IsNullOrEmpty(paypalSecret) || string.IsNullOrEmpty(paypalHook))
                Error("Payments:PayPal", "ClientId, ClientSecret and WebhookId must all be set while Payments:PayPal:Enabled is true. Keep the secret in user secrets or the environment, never in a file in the repository.");
            var paypalEnvironment = c["Payments:PayPal:Environment"];
            if (!string.IsNullOrEmpty(paypalEnvironment) && !paypalEnvironment.Equals("Sandbox", StringComparison.OrdinalIgnoreCase) && !paypalEnvironment.Equals("Live", StringComparison.OrdinalIgnoreCase))
                Error("Payments:PayPal:Environment", "Must be Sandbox or Live. Sandbox is the default.");
            if (string.Equals(paypalEnvironment, "Live", StringComparison.OrdinalIgnoreCase) && !c.GetValue("Payments:AllowLiveKeys", false))
                Error("Payments:PayPal:Environment", "Live PayPal is configured but Payments:AllowLiveKeys is not true. Live payments must be switched on deliberately.");
            var paypalApi = c["Payments:PayPal:ApiBase"];
            if (!string.IsNullOrEmpty(paypalApi) && !(Uri.TryCreate(paypalApi, UriKind.Absolute, out var paypalUri) && paypalUri.IsLoopback))
                Error("Payments:PayPal:ApiBase", "Only for a local stand-in (a loopback address). Leave it empty to use PayPal's own address for the chosen environment.");
            if (!string.IsNullOrEmpty(stripeKey) && activeProvider.Length == 0) Warn("Payments:ActiveProvider", "Stripe and PayPal are both configured: new checkouts use Stripe. Set Payments:ActiveProvider to PAYPAL to use PayPal.");
        }
        else if (!string.IsNullOrEmpty(paypalId) || !string.IsNullOrEmpty(paypalSecret)) Warn("Payments:PayPal", "Credentials are set but Payments:PayPal:Enabled is not true: PayPal stays off.");
        if (activeProvider.Equals("PAYPAL", StringComparison.OrdinalIgnoreCase) && !paypalOn) Warn("Payments:ActiveProvider", "PAYPAL is chosen but Payments:PayPal:Enabled is not true: online payment is off.");
        if (!string.IsNullOrEmpty(c["JoPacc:BaseUrl"]))
        {
            if (!string.Equals(c["JoPacc:Environment"], "Sandbox", StringComparison.OrdinalIgnoreCase)) Error("JoPacc:Environment", "Only the JoPACC Sandbox is supported. CliQ payment stays off until settlement confirmation is built and approved.");
            if (!SafePermit.Web.Commercial.JoPaccGateway.SafeAddress(c["JoPacc:BaseUrl"]!)) Error("JoPacc:BaseUrl", "Must be an https:// address.");
            if (string.IsNullOrEmpty(c["JoPacc:InitiationPath"])) Error("JoPacc:InitiationPath", "Required when JoPacc:BaseUrl is set.");
        }

        var stripePublishable = c["Payments:Stripe:PublishableKey"];
        if (!string.IsNullOrEmpty(stripePublishable))
        {
            if (string.IsNullOrEmpty(stripeKey)) Error("Payments:Stripe:PublishableKey", "A publishable key only works with the SecretKey and WebhookSecret. Set all three, or leave all empty.");
            else
            {
                if (stripePublishable.StartsWith("pk_live_", StringComparison.Ordinal) && !c.GetValue("Payments:AllowLiveKeys", false))
                    Error("Payments:Stripe:PublishableKey", "A live publishable key is configured but Payments:AllowLiveKeys is not true. Live payments must be switched on deliberately.");
                if (!stripePublishable.StartsWith("pk_", StringComparison.Ordinal)) Warn("Payments:Stripe:PublishableKey", "Stripe publishable keys start with pk_.");
                if (stripePublishable.StartsWith("pk_live_", StringComparison.Ordinal) != stripeKey.StartsWith("sk_live_", StringComparison.Ordinal)) Warn("Payments:Stripe:PublishableKey", "The publishable key and the secret key are not from the same mode (test or live).");
            }
        }

        var zoom = new[] { "Zoom:AccountId", "Zoom:ClientId", "Zoom:ClientSecret" }.Select(k => string.IsNullOrEmpty(c[k])).ToArray();
        if (zoom.Any(x => x) && zoom.Any(x => !x)) Error("Zoom", "AccountId, ClientId and ClientSecret must all be set, or all left empty to keep video meetings off.");
        else if (zoom.All(x => x)) Warn("Zoom", "Not configured: video meetings are switched off.");

        if (string.IsNullOrWhiteSpace(c["Security:TrustedProxies"]) && string.IsNullOrWhiteSpace(c["Security:TrustedNetworks"]) && production)
            Warn("Security:TrustedProxies", "No trusted proxy is set. If a reverse proxy terminates HTTPS, set it (or TrustedNetworks) so client addresses and the https scheme are seen correctly.");
        return issues;
    }
}
