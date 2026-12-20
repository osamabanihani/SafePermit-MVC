using System.Net;
using Microsoft.AspNetCore.HttpOverrides;

namespace SafePermit.Web.Security;

/// <summary>
/// Production hardening that does not change what the site does: response security headers with a Content Security Policy that fits the existing pages,
/// forwarded headers honoured only from proxies the operator names, and an exception handler that never returns details.
/// </summary>
public static class Hardening
{
    /// <summary>
    /// SHA-256 hashes of the only inline scripts the site has (two redirect pages and the theme bootstrap in index.html). tests/SafePermit.Web.Tests/HardeningTests
    /// scans wwwroot (hashing the text with line endings normalised to LF, as browsers do) and fails if a page gains an inline script that is not listed here, so the policy cannot silently drift from the pages.
    /// </summary>
    public static readonly string[] InlineScriptHashes =
    [
        "sha256-Hs5PV/HhNBOCdVT7ngxTDqw6j0n2pn2csNYOSt3lA5E=",
        "sha256-JBnkdF6EjPB3qhPgLCTZSA/oLyxzPgGRmp2fld8avy0=",
        "sha256-HLEOgmKaeN7DbnZFjrr7olxslMORc9xnsPcXyZ1v+V4=",
    ];

    /// <summary>stripeEmbedded adds the payment provider's hosts, only for the page that shows the embedded card form (the card fields are the provider's own iframe; card data never reaches this site).</summary>
    public static string ContentSecurityPolicy(bool https, bool stripeEmbedded = false)
    {
        var scripts = string.Join(' ', InlineScriptHashes.Select(h => $"'{h}'"));
        var parts = new List<string>
        {
            "default-src 'self'",
            $"script-src 'self' {scripts}{(stripeEmbedded ? " https://js.stripe.com" : "")}",
            "style-src 'self' 'unsafe-inline'", // the pages set inline style attributes; scripts and objects stay locked down
            stripeEmbedded ? "img-src 'self' data: https://*.stripe.com" : "img-src 'self' data:", // data: carries the generated QR image
            "font-src 'self' data:",
            stripeEmbedded ? "connect-src 'self' https://api.stripe.com https://checkout.stripe.com" : "connect-src 'self'",
            "media-src 'self'",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'none'",
        };
        if (stripeEmbedded) parts.Add("frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com");
        if (https) parts.Add("upgrade-insecure-requests");
        return string.Join("; ", parts);
    }

    /// <summary>Adds the security headers to every response. Security:CspReportOnly=true reports violations without blocking (useful on a first staging run).</summary>
    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app, IConfiguration configuration) => app.Use(async (context, next) =>
    {
        var reportOnly = configuration.GetValue("Security:CspReportOnly", false);
        var embeddedPayment = context.Request.Path.StartsWithSegments("/admin/subscription") && !string.IsNullOrEmpty(configuration["Payments:Stripe:PublishableKey"]) && !string.IsNullOrEmpty(configuration["Payments:Stripe:SecretKey"]);
        // The microphone stays closed unless the assistant's voice input is switched on, and then only the signed-in pages may ask for it.
        var voice = configuration.GetValue("Assistant:Enabled", false) && configuration.GetValue("Assistant:VoiceInput", false)
                    && WorkspacePages.WorkspaceOf(context.Request.Path) is not null;
        context.Response.OnStarting(() =>
        {
            var headers = context.Response.Headers;
            headers["X-Content-Type-Options"] = "nosniff";
            headers["X-Frame-Options"] = "DENY";
            headers["Referrer-Policy"] = "strict-origin-when-cross-origin";
            headers["Permissions-Policy"] = $"camera=(), microphone={(voice ? "(self)" : "()")}, geolocation=(), payment=(), usb=()";
            headers["Cross-Origin-Opener-Policy"] = "same-origin";
            headers[reportOnly ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy"] = ContentSecurityPolicy(context.Request.IsHttps, embeddedPayment);
            // Data behind the API (and the QR check) must never be cached by a browser or a shared proxy.
            if (context.Request.Path.StartsWithSegments("/api") && !headers.ContainsKey("Cache-Control")) headers["Cache-Control"] = "no-store";
            return Task.CompletedTask;
        });
        await next();
    });

    /// <summary>
    /// Trusts X-Forwarded-For/-Proto only from the listed proxies (Security:TrustedProxies, comma separated IPs, and Security:TrustedNetworks, CIDR ranges). With
    /// neither set the headers are ignored, so a client cannot spoof its address (rate limits, audit IPs) or the scheme.
    /// </summary>
    public static bool ConfigureForwardedHeaders(this IServiceCollection services, IConfiguration configuration)
    {
        var proxies = Split(configuration["Security:TrustedProxies"]);
        var networks = Split(configuration["Security:TrustedNetworks"]);
        if (proxies.Length == 0 && networks.Length == 0) return false;
        services.Configure<ForwardedHeadersOptions>(options =>
        {
            options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
            options.ForwardLimit = Math.Max(1, configuration.GetValue("Security:ForwardLimit", 1));
            options.KnownProxies.Clear(); options.KnownIPNetworks.Clear();
            foreach (var p in proxies) options.KnownProxies.Add(IPAddress.Parse(p));
            foreach (var n in networks)
            {
                var cidr = n.Split('/');
                options.KnownIPNetworks.Add(new System.Net.IPNetwork(IPAddress.Parse(cidr[0]), int.Parse(cidr[1])));
            }
        });
        return true;
    }

    public static string[] Split(string? value) => (value ?? "").Split([',', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);

    /// <summary>Production exception handler: a stable code and the trace id, never a message, stack or type name.</summary>
    public static IApplicationBuilder UseSafeExceptionHandler(this IApplicationBuilder app) => app.UseExceptionHandler(branch => branch.Run(async context =>
    {
        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        if (context.Request.Path.StartsWithSegments("/api"))
        {
            context.Response.ContentType = "application/json";
            await context.Response.WriteAsJsonAsync(new { code = "SERVER_ERROR", message = "Something went wrong. Nothing was changed unless you were told it was saved.", traceId = context.TraceIdentifier });
        }
        else
        {
            context.Response.ContentType = "text/plain; charset=utf-8";
            await context.Response.WriteAsync("Something went wrong. Reference: " + context.TraceIdentifier);
        }
    }));
}
