using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Web.Cli;
using SafePermit.Web.Security;
using SafePermit.Web.Models;

namespace SafePermit.Web.Tests;

/// <summary>Phase 9: security headers and the policy that fits the pages, configuration validation, log redaction, exception handling, health endpoints and the deployment checks.</summary>
[Collection("app")]
public sealed class HardeningTests(AppFixture app)
{
    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value))).Build();

    private static readonly (string, string?)[] Good =
    [
        ("ConnectionStrings:SafePermit", "Server=db.internal;Database=SafePermit;User Id=safepermit_app;Password=x;Encrypt=True"),
        ("PublicBaseUrl", "https://permits.example.com"), ("AllowedHosts", "permits.example.com"),
        ("Qr:SigningKey", new string('k', 48)), ("Security:TrustedProxies", "10.0.0.5"),
    ];

    private static IConfiguration With(params (string, string?)[] changes)
    {
        var map = Good.ToDictionary(g => g.Item1, g => g.Item2);
        foreach (var (k, v) in changes) { if (v is null) map.Remove(k); else map[k] = v; }
        return Config(map.Select(m => (m.Key, (string?)m.Value)).ToArray());
    }

    private static string RepoRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !Directory.Exists(Path.Combine(dir.FullName, "src", "SafePermit.Web", "wwwroot"))) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("Repository root not found.");
    }

    // ---------------------------------------------------------------- headers

    [Fact]
    public async Task Pages_and_API_answers_carry_the_security_headers()
    {
        var client = app.NewClient();
        foreach (var path in new[] { "/", "/auth/login/", "/api/auth/csrf", "/healthz" })
        {
            var response = await client.GetAsync(path);
            var h = response.Headers.Concat(response.Content.Headers).ToDictionary(x => x.Key, x => string.Join(",", x.Value), StringComparer.OrdinalIgnoreCase);
            Assert.Equal("nosniff", h["X-Content-Type-Options"]);
            Assert.Equal("DENY", h["X-Frame-Options"]);
            Assert.Equal("strict-origin-when-cross-origin", h["Referrer-Policy"]);
            Assert.Contains("camera=()", h["Permissions-Policy"]);
            var csp = h["Content-Security-Policy"];
            Assert.Contains("default-src 'self'", csp); Assert.Contains("frame-ancestors 'none'", csp); Assert.Contains("object-src 'none'", csp); Assert.Contains("base-uri 'self'", csp);
            Assert.DoesNotContain("'unsafe-eval'", csp);
            Assert.DoesNotMatch(@"script-src[^;]*'unsafe-inline'", csp);
        }
        Assert.Contains("no-store", (await client.GetAsync("/api/auth/csrf")).Headers.CacheControl!.ToString());
    }

    [Fact]
    public async Task Every_inline_script_in_the_site_is_covered_by_the_policy_and_nothing_loads_from_elsewhere()
    {
        using var renderedApp = new MvcRenderingFactory();
        using var renderedClient = renderedApp.CreateClient();
        var found = new List<string>();
        foreach (var page in PageCatalog.All)
        {
            var html = await renderedClient.GetStringAsync(page.Route);
            foreach (Match m in Regex.Matches(html, @"<script(?![^>]*\ssrc)[^>]*>([\s\S]*?)</script>"))
            {
                var hash = "sha256-" + Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(m.Groups[1].Value.Replace("\r\n", "\n").Replace("\r", "\n"))));
                found.Add(hash);
                Assert.True(Hardening.InlineScriptHashes.Contains(hash), $"Inline script in {page.Route} is not allowed by the policy ({hash}). Move it to a .js file or add its hash to Hardening.InlineScriptHashes.");
            }
            Assert.DoesNotMatch(@"\son(click|load|error|change|submit|input|mouseover|focus)\s*=", html);
            Assert.DoesNotMatch(@"<(script|link|iframe|img)[^>]*\s(src|href)=""https?://", html);
        }
        Assert.All(Hardening.InlineScriptHashes, h => Assert.Contains(h, found)); // no stale hash either
    }

    [Fact]
    public async Task Another_origin_gets_no_CORS_permission_and_an_unknown_host_is_not_trusted_by_configuration()
    {
        var request = new HttpRequestMessage(HttpMethod.Options, "/api/permits");
        request.Headers.Add("Origin", "https://evil.example"); request.Headers.Add("Access-Control-Request-Method", "POST");
        var response = await app.NewClient().SendAsync(request);
        Assert.False(response.Headers.Contains("Access-Control-Allow-Origin"));
        var get = new HttpRequestMessage(HttpMethod.Get, "/api/auth/csrf"); get.Headers.Add("Origin", "https://evil.example");
        Assert.False((await app.NewClient().SendAsync(get)).Headers.Contains("Access-Control-Allow-Origin"));
    }

    [Fact]
    public async Task Cookies_are_http_only_and_state_changes_need_the_antiforgery_token()
    {
        var email = $"h-{Guid.NewGuid():N}@t.test";
        await app.CreateUserAsync(email, SafePermit.Data.ReferenceData.RoleKeys.Worker);
        var client = app.NewClient();
        var login = await client.LoginAsync(email);
        var cookies = login.Headers.GetValues("Set-Cookie").ToList();
        Assert.Contains(cookies, c => c.StartsWith("safepermit.auth=") && c.Contains("httponly", StringComparison.OrdinalIgnoreCase) && c.Contains("samesite=lax", StringComparison.OrdinalIgnoreCase));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostAsJsonAsyncNoToken("/api/auth/logout")).StatusCode);
    }

    // ---------------------------------------------------------------- health

    [Fact]
    public async Task Public_health_endpoints_reveal_only_a_status_word()
    {
        var client = app.NewClient();
        foreach (var path in new[] { "/healthz", "/healthz/db" })
        {
            var body = await client.GetStringAsync(path);
            var json = JsonDocument.Parse(body).RootElement;
            Assert.Equal(["status"], json.EnumerateObject().Select(p => p.Name).ToArray());
            Assert.Equal("ok", json.GetProperty("status").GetString());
            Assert.DoesNotContain("Server=", body); Assert.DoesNotContain("SafePermit_Test", body);
        }
    }

    // ---------------------------------------------------------------- configuration validation

    [Fact]
    public void A_complete_production_configuration_has_no_errors()
    {
        var issues = ConfigurationCheck.Run(With(), "Production");
        Assert.DoesNotContain(issues, i => i.Level == CheckLevel.Error);
    }

    [Theory]
    [InlineData("ConnectionStrings:SafePermit", null)]
    [InlineData("ConnectionStrings:SafePermit", "Server=db;Database=x;User Id=sa;Password=p")]
    [InlineData("PublicBaseUrl", null)]
    [InlineData("PublicBaseUrl", "http://permits.example.com")]
    [InlineData("PublicBaseUrl", "https://permits.example.com/app")]
    [InlineData("AllowedHosts", "*")]
    [InlineData("AllowedHosts", "a.example.com;*")]
    [InlineData("Auth:Mode", "local")]
    [InlineData("Qr:SigningKey", "too-short")]
    [InlineData("Payments:Stripe:SecretKey", "sk_test_abc")]            // without the webhook secret
    [InlineData("Payments:Stripe:WebhookSecret", "whsec_abc")]          // without the secret key
    [InlineData("Zoom:ClientId", "id")]                                 // partial Zoom
    public void Production_configuration_errors_are_reported_by_setting_name(string key, string? value)
    {
        var issues = ConfigurationCheck.Run(With((key, value)), "Production");
        Assert.Contains(issues, i => i.Level == CheckLevel.Error && i.Key.StartsWith(key.Split(':')[0]));
    }

    [Fact]
    public void Email_configuration_is_validated_and_a_missing_provider_is_a_warning_not_an_error()
    {
        Assert.DoesNotContain(ConfigurationCheck.Run(With(), "Production"), i => i.Level == CheckLevel.Error);                                       // email off: allowed
        Assert.Contains(ConfigurationCheck.Run(With(), "Production"), i => i.Level == CheckLevel.Warning && i.Key == "Email");
        var ok = With(("Email:Smtp:Host", "smtp.example.com"), ("Email:FromAddress", "no-reply@example.com"), ("Email:Smtp:Username", "u"), ("Email:Smtp:Password", "p"), ("DataProtection:KeysPath", "/var/safepermit/keys"));
        Assert.DoesNotContain(ConfigurationCheck.Run(ok, "Production"), i => i.Level != CheckLevel.Warning);
        foreach (var (key, value, expected) in new[]
        {
            ("Email:FromAddress", (string?)null, "Email:FromAddress"),            // host without sender
            ("Email:Smtp:Host", null, "Email:Smtp:Host"),                         // sender without host
            ("Email:Smtp:Security", "none", "Email:Smtp:Security"),               // no TLS in production
            ("Email:Smtp:Security", "ssl", "Email:Smtp:Security"),
            ("Email:Smtp:Port", "99999", "Email:Smtp:Port"),
            ("Email:Smtp:Password", null, "Email:Smtp:Password"),                 // username without password
            ("PublicBaseUrl", null, "PublicBaseUrl"),
        })
        {
            var changed = With(("Email:Smtp:Host", "smtp.example.com"), ("Email:FromAddress", "no-reply@example.com"), ("Email:Smtp:Username", "u"), ("Email:Smtp:Password", "p"));
            var map = new Dictionary<string, string?>();
            foreach (var k in new[] { "ConnectionStrings:SafePermit", "PublicBaseUrl", "AllowedHosts", "Qr:SigningKey", "Security:TrustedProxies", "Email:Smtp:Host", "Email:FromAddress", "Email:Smtp:Username", "Email:Smtp:Password", "Email:Smtp:Port", "Email:Smtp:Security" }) map[k] = changed[k];
            if (value is null) map.Remove(key); else map[key] = value;
            var issues = ConfigurationCheck.Run(Config(map.Select(m => (m.Key, m.Value)).ToArray()), "Production");
            Assert.Contains(issues, i => i.Level == CheckLevel.Error && i.Key == expected);
        }
        Assert.Contains(ConfigurationCheck.Run(With(("Email:Smtp:Host", "smtp.example.com"), ("Email:FromAddress", "no-reply@example.com")), "Production"), i => i.Key == "DataProtection:KeysPath");
        Assert.DoesNotContain("p@ss", string.Join(" ", ConfigurationCheck.Run(With(("Email:Smtp:Host", "h"), ("Email:FromAddress", "bad"), ("Email:Smtp:Password", "p@ssw0rd-secret")), "Production").Select(i => i.Message)));
    }

    [Fact]
    public void A_live_Stripe_key_is_refused_unless_live_payments_are_switched_on_deliberately()
    {
        var live = With(("Payments:Stripe:SecretKey", "sk_live_abc123"), ("Payments:Stripe:WebhookSecret", "whsec_abc"));
        Assert.Contains(ConfigurationCheck.Run(live, "Production"), i => i.Level == CheckLevel.Error && i.Key == "Payments:Stripe:SecretKey");
        var allowed = With(("Payments:Stripe:SecretKey", "sk_live_abc123"), ("Payments:Stripe:WebhookSecret", "whsec_abc"), ("Payments:AllowLiveKeys", "true"));
        Assert.DoesNotContain(ConfigurationCheck.Run(allowed, "Production"), i => i.Level == CheckLevel.Error);
        var test = With(("Payments:Stripe:SecretKey", "sk_test_abc123"), ("Payments:Stripe:WebhookSecret", "whsec_abc"));
        Assert.DoesNotContain(ConfigurationCheck.Run(test, "Production"), i => i.Level == CheckLevel.Error);
    }

    [Fact]
    public void Development_is_not_blocked_and_messages_never_contain_the_secret_values()
    {
        Assert.DoesNotContain(ConfigurationCheck.Run(Config(("ConnectionStrings:SafePermit", "Server=localhost;Database=d;Integrated Security=True")), "Development"), i => i.Level == CheckLevel.Error);
        var bad = With(("Qr:SigningKey", "SECRETVALUE"), ("Payments:Stripe:SecretKey", "sk_live_TOPSECRET"), ("ConnectionStrings:SafePermit", "Server=db;Database=x;User Id=sa;Password=HUNTER2"));
        var all = string.Join("\n", ConfigurationCheck.Run(bad, "Production").Select(i => i.Message));
        Assert.DoesNotContain("SECRETVALUE", all); Assert.DoesNotContain("TOPSECRET", all); Assert.DoesNotContain("HUNTER2", all);
    }

    // ---------------------------------------------------------------- redaction

    [Theory]
    [InlineData("Server=db;Database=x;User Id=app;Password=HUNTER2;Encrypt=True", "HUNTER2")]
    [InlineData("calling with sk_live_51ABCdef123", "sk_live_51ABCdef123")]
    [InlineData("webhook secret whsec_AbC123xyz", "whsec_AbC123xyz")]
    [InlineData("Authorization: Bearer abc.def-ghi_123", "abc.def-ghi_123")]
    [InlineData("GET /permit-verify/?t=11111111-1111-1111-1111-111111111111.SIGNATURE", "SIGNATURE")]
    [InlineData("Cookie: safepermit.auth=CfDJ8SECRETCOOKIE; other=1", "CfDJ8SECRETCOOKIE")]
    [InlineData("login failed for worker.person@company.com", "worker.person@company.com")]
    public void Log_text_is_redacted(string input, string secret)
    {
        var output = RedactingJsonFormatter.Redact(input);
        Assert.DoesNotContain(secret, output);
        Assert.Contains("[", output);
    }

    [Fact]
    public void Redaction_leaves_ordinary_messages_alone()
    {
        foreach (var text in new[] { "Expired 3 overdue permit(s). Permit PTW-0042 moved to EXPIRED.", "Configuration Qr:SigningKey: Not set: permit QR codes are switched off.", "Configuration Payments:Stripe: Not configured." })
            Assert.Equal(text, RedactingJsonFormatter.Redact(text));
    }

    [Fact]
    public void Redaction_masks_secrets_in_json_bodies()
    {
        var output = RedactingJsonFormatter.Redact("{\"currentPassword\":\"Old-Pass-1\",\"newPassword\":\"New-Pass-2\",\"name\":\"keep\"}");
        Assert.DoesNotContain("Old-Pass-1", output); Assert.DoesNotContain("New-Pass-2", output); Assert.Contains("\"name\":\"keep\"", output);
    }

    // ---------------------------------------------------------------- exception handling and proxies

    [Fact]
    public async Task The_production_exception_handler_returns_a_code_and_trace_id_but_no_details()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        await using var host = builder.Build();
        host.UseSafeExceptionHandler();
        host.MapGet("/api/boom", () => { throw new InvalidOperationException("secret detail Password=HUNTER2"); });
        host.MapGet("/page", () => { throw new InvalidOperationException("secret detail Password=HUNTER2"); });
        await host.StartAsync();
        var client = host.GetTestClient();
        var api = await client.GetAsync("/api/boom");
        Assert.Equal(HttpStatusCode.InternalServerError, api.StatusCode);
        var body = await api.Content.ReadAsStringAsync();
        Assert.Contains("SERVER_ERROR", body); Assert.Contains("traceId", body);
        Assert.DoesNotContain("secret detail", body); Assert.DoesNotContain("HUNTER2", body); Assert.DoesNotContain("InvalidOperation", body);
        var page = await (await client.GetAsync("/page")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("secret detail", page); Assert.DoesNotContain("   at ", page);
    }

    [Fact]
    public void Forwarded_headers_are_trusted_only_for_named_proxies()
    {
        Assert.False(new ServiceCollection().ConfigureForwardedHeaders(Config()));
        var services = new ServiceCollection();
        Assert.True(services.ConfigureForwardedHeaders(Config(("Security:TrustedProxies", "10.0.0.5, 10.0.0.6"), ("Security:TrustedNetworks", "172.16.0.0/12"))));
        var options = services.BuildServiceProvider().GetRequiredService<Microsoft.Extensions.Options.IOptions<Microsoft.AspNetCore.Builder.ForwardedHeadersOptions>>().Value;
        Assert.Equal(2, options.KnownProxies.Count); Assert.Single(options.KnownIPNetworks);
        Assert.Equal(Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedFor | Microsoft.AspNetCore.HttpOverrides.ForwardedHeaders.XForwardedProto, options.ForwardedHeaders);
    }

    // ---------------------------------------------------------------- deployment check

    [Fact]
    public async Task The_deployment_check_reads_the_database_without_printing_secrets()
    {
        var configuration = app.Services.GetRequiredService<IConfiguration>();
        var output = new StringWriter();
        await app.CreateUserAsync($"leftover-{Guid.NewGuid():N}@t.test"); // a test-address account must be flagged
        var code = await DeploymentChecks.RunAsync(app.Services, configuration, "Development", ["--verify-deployment"], output);
        var text = output.ToString();
        Assert.Equal(1, code);
        Assert.Contains("[FAIL] Accounts with demo/test addresses exist", text);
        Assert.Contains("[PASS] Database is reachable.", text); Assert.Contains("[PASS] All migrations are applied.", text); Assert.Contains("[PASS] Reference data", text);
        Assert.DoesNotContain("sk_test_fixture", text); Assert.DoesNotContain("whsec_fixture", text); Assert.DoesNotContain("fixture-qr-signing", text); Assert.DoesNotContain("Integrated Security", text);
        // The same fixture is not a production configuration (no public https address, wide-open hosts), and the check says so.
        var production = new StringWriter();
        Assert.Equal(1, await DeploymentChecks.RunAsync(app.Services, configuration, "Production", ["--check-config"], production));
        Assert.Contains("[FAIL] AllowedHosts", production.ToString());
    }
}

internal static class HardeningClientExtensions
{
    public static Task<HttpResponseMessage> PostAsJsonAsyncNoToken(this HttpClient client, string path) => client.PostAsync(path, new StringContent("{}", Encoding.UTF8, "application/json"));
}
