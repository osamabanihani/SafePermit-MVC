using System.Net;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SafePermit.Web.Models;
using SafePermit.Web.Security;

namespace SafePermit.Web.Tests;

/// <summary>Exercises the real MVC pipeline without a database, real accounts or external providers.</summary>
public sealed class MvcRenderingFactory(bool serverMode = false, bool demo = false) : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        // Reserved invalid DNS name: no database is created or contacted by these tests.
        builder.UseSetting("ConnectionStrings:SafePermit", "Server=database.invalid;Database=SafePermit_Test_Mvc_NoConnection;Integrated Security=True;Connect Timeout=1");
        builder.UseSetting("Auth:Mode", serverMode ? "server" : "local");
        builder.UseSetting("Demo:Enabled", demo ? "true" : "false");
        builder.UseSetting("Demo:ReleaseReference", "MVC-routing-test");
        builder.UseSetting("Ai:Enabled", "false");
        builder.ConfigureTestServices(services =>
        {
            foreach (var service in services.Where(d => d.ServiceType == typeof(IHostedService) &&
                         d.ImplementationType?.Namespace?.StartsWith("SafePermit.", StringComparison.Ordinal) == true).ToArray())
                services.Remove(service);
            services.AddDataProtection().UseEphemeralDataProtectionProvider();
        });
    }
}

public sealed class MvcRenderingTests
{
    private static string Root()
    {
        var directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "SafePermit.slnx"))) directory = directory.Parent;
        return directory?.FullName ?? throw new InvalidOperationException("MVC repository not found");
    }

    private static HttpClient Client(MvcRenderingFactory app) => app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
    private static string[] Scripts(string html) => Regex.Matches(html, "<script\\b(?<attributes>[^>]*)>(?<body>.*?)</script\\s*>", RegexOptions.Singleline | RegexOptions.IgnoreCase)
        .Select(m => m.Groups["attributes"].Value.Trim() + "\n" + m.Groups["body"].Value).ToArray();
    private static string Section(string html, string tag) => Regex.Match(html, "<" + tag + "\\b[^>]*>(.*?)</" + tag + ">", RegexOptions.Singleline | RegexOptions.IgnoreCase).Groups[1].Value;
    private static string Markup(string html) => Regex.Replace(html, @">\s+<", "><").Trim();

    [Fact]
    public async Task Real_browser_renders_the_MVC_home_and_login_in_both_languages_and_screen_sizes()
    {
        using var app = new MvcRenderingFactory();
        app.UseKestrel(0);
        using var client = Client(app);
        var start = new ProcessStartInfo("node") { WorkingDirectory = Root(), RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, CreateNoWindow = true };
        start.ArgumentList.Add("tools/mvc-browser-smoke.cjs");
        var address = app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.Single();
        start.ArgumentList.Add(address.TrimEnd('/') + "/");
        using var process = Process.Start(start) ?? throw new InvalidOperationException("Cannot start browser smoke test");
        var output = process.StandardOutput.ReadToEndAsync();
        var error = process.StandardError.ReadToEndAsync();
        using var timeout = new CancellationTokenSource(TimeSpan.FromMinutes(3));
        try { await process.WaitForExitAsync(timeout.Token); }
        catch { if (!process.HasExited) process.Kill(entireProcessTree: true); throw; }
        Assert.True(process.ExitCode == 0, await output + "\n" + await error);
    }

    [Fact]
    public async Task Every_page_and_legacy_alias_renders_through_Razor_with_unchanged_markup_and_scripts()
    {
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        Assert.Equal(77, PageCatalog.All.Count); // the 74 converted pages, the assistant page of the four company roles, less the removed admin resume redirect (gap N1)
        // Approved MVC copy/layout changes have their own expectations. Keep the
        // original prototype frozen, and continue comparing every head and script.
        var refreshedPages = new HashSet<string> { "/", "/platform-owner/audit/", "/platform-owner/companies/", "/platform-owner/dashboard/", "/platform-owner/invoices/", "/platform-owner/quotes/", "/platform-owner/reports/", "/platform-owner/requests/", "/platform-owner/subscriptions/", "/auth/login/", "/worker/dashboard/", "/supervisor/dashboard/", "/safety/dashboard/", "/admin/dashboard/", "/admin/settings/", "/admin/permit-types/", "/pricing/", "/request-demo/", "/admin/subscription/", "/worker/assistant/", "/worker/permits/", "/supervisor/assistant/", "/safety/assistant/", "/admin/assistant/", "/supervisor/permit-details/", "/safety/permit-details/", "/safety/review-queue/", "/errors/404/" };
        foreach (var page in PageCatalog.All)
        {
            var refreshed = Path.Combine(Root(), "tests/fixtures/mvc-pages", page.Alias.TrimStart('/'));
            Assert.Equal(refreshedPages.Contains(page.Route), File.Exists(refreshed));
            var source = await File.ReadAllTextAsync(File.Exists(refreshed) ? refreshed : Path.Combine(Root(), "tests/fixtures/legacy-pages", page.Alias.TrimStart('/')));
            foreach (var route in new[] { page.Route, page.Alias }.Distinct())
            {
                var response = await client.GetAsync(route);
                Assert.True(response.StatusCode == HttpStatusCode.OK, route + ": " + response.StatusCode);
                Assert.Equal("text/html", response.Content.Headers.ContentType?.MediaType);
                var rendered = await response.Content.ReadAsStringAsync();
                Assert.Equal(Scripts(source), Scripts(rendered));
                Assert.Equal(Markup(Section(source, "head")), Markup(Section(rendered, "head")));
                Assert.Equal(Markup(Section(source, "body")), Markup(Section(rendered, "body")));
                Assert.DoesNotContain("@section", rendered);
                Assert.DoesNotContain("@RenderBody", rendered);
                Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
            }
        }
    }

    [Fact]
    public async Task All_page_script_and_stylesheet_urls_still_resolve_at_the_original_locations()
    {
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        var checkedUrls = new HashSet<string>();
        foreach (var page in PageCatalog.All)
        {
            var html = await client.GetStringAsync(page.Route);
            foreach (Match tag in Regex.Matches(html, "<(?:script|link)\\b[^>]*>", RegexOptions.IgnoreCase))
            {
                var match = Regex.Match(tag.Value, "(?:src|href)\\s*=\\s*[\"']([^\"']+)[\"']", RegexOptions.IgnoreCase);
                if (!match.Success) continue;
                var uri = new Uri(new Uri("http://localhost" + page.Route), WebUtility.HtmlDecode(match.Groups[1].Value));
                if (uri.Host != "localhost" || !checkedUrls.Add(uri.PathAndQuery)) continue;
                var response = await client.GetAsync(uri.PathAndQuery);
                Assert.True(response.IsSuccessStatusCode, page.Route + " -> " + uri.PathAndQuery + ": " + response.StatusCode);
            }
        }
        Assert.True(checkedUrls.Count > 100);
    }

    [Fact]
    public async Task Shared_fragments_are_partial_views_and_are_not_wrapped_in_the_page_layout()
    {
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        foreach (var name in new[] { "navbar", "footer", "public-footer" })
        {
            var route = "/shared/components/" + name + ".html";
            var html = await client.GetStringAsync(route);
            Assert.Equal((await File.ReadAllTextAsync(Path.Combine(Root(), "tests/fixtures/legacy-pages", route.TrimStart('/')))).Replace("\r\n", "\n").Trim(), html.Replace("\r\n", "\n").Trim());
            Assert.DoesNotContain("<!DOCTYPE", html, StringComparison.OrdinalIgnoreCase);
        }
    }

    [Fact]
    public async Task Canonical_directory_redirect_preserves_the_query_and_unknown_paths_cannot_select_views()
    {
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        var redirect = await client.GetAsync("/worker/dashboard?lang=ar&id=PTW-123");
        Assert.Equal(HttpStatusCode.MovedPermanently, redirect.StatusCode);
        Assert.Equal("/worker/dashboard/?lang=ar&id=PTW-123", redirect.Headers.Location?.OriginalString);
        foreach (var path in new[] { "/unknown-page/", "/Views/Worker/Dashboard.cshtml", "/shared/components/missing.html", "/Models/PageCatalog.cs" })
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        // An unknown page address shows the site's own page at any depth; the API, the health checks and missing files keep their plain answers.
        foreach (var path in new[] { "/unknown-page/", "/a/b/c/" })
            Assert.Contains("Page not found", await (await client.GetAsync(path)).Content.ReadAsStringAsync());
        foreach (var path in new[] { "/api/unknown", "/healthz/unknown", "/shared/js/missing.js" })
            Assert.DoesNotContain("Page not found", await (await client.GetAsync(path)).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/shared/js/paths.js")).StatusCode);
        Assert.Empty(Directory.EnumerateFiles(Path.Combine(Root(), "src/SafePermit.Web/wwwroot"), "*.html", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task The_removed_admin_resume_redirect_is_no_longer_published()
    {
        // Gap N1: the old admin address only redirected to Controlled Resume, which an admin may not open, and nothing linked to it.
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        Assert.DoesNotContain(PageCatalog.All, p => p.Route.StartsWith("/admin/resume-permit", StringComparison.Ordinal));
        foreach (var path in new[] { "/admin/resume-permit/", "/admin/resume-permit/index.html" })
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        Assert.Contains("Page not found", await (await client.GetAsync("/admin/resume-permit/")).Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/safety/controlled-resume/")).StatusCode);
    }

    [Fact]
    public async Task Server_mode_still_guards_every_private_page_and_html_alias_before_rendering()
    {
        using var app = new MvcRenderingFactory(serverMode: true);
        using var client = Client(app);
        foreach (var page in PageCatalog.All.Where(p => WorkspacePages.WorkspaceOf(p.Route) is not null))
        foreach (var route in new[] { page.Route, page.Alias }.Distinct())
        {
            var response = await client.GetAsync(route);
            Assert.Equal(HttpStatusCode.Found, response.StatusCode);
            Assert.Contains("/login/", response.Headers.Location!.OriginalString);
            Assert.DoesNotContain("<html", await response.Content.ReadAsStringAsync(), StringComparison.OrdinalIgnoreCase);
        }
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/platform-owner/login/")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/permits")).StatusCode);
    }

    [Fact]
    public async Task Layout_renders_the_approved_disclosure_only_when_server_configuration_enables_it()
    {
        using var app = new MvcRenderingFactory(demo: true);
        using var client = Client(app);
        foreach (var page in PageCatalog.All)
        {
            var html = await client.GetStringAsync(page.Route);
            Assert.Single(Regex.Matches(html, "data-sp-demo-disclosure"));
            Assert.Contains(DemoDisclosure.BodyAr, html);
            Assert.Contains(DemoDisclosure.BodyEn, html);
            Assert.Contains("/shared/css/demo-disclosure.css", html);
            Assert.Equal(page.Route.StartsWith("/permit-verify/"), html.Contains(DemoDisclosure.VerifyEn, StringComparison.Ordinal));
        }
    }

    [Fact]
    public async Task Rendered_inline_scripts_still_match_the_unchanged_content_security_policy()
    {
        using var app = new MvcRenderingFactory();
        using var client = Client(app);
        var count = 0;
        foreach (var page in PageCatalog.All)
        {
            var response = await client.GetAsync(page.Route);
            var html = await response.Content.ReadAsStringAsync();
            var csp = string.Join(" ", response.Headers.GetValues("Content-Security-Policy"));
            foreach (Match script in Regex.Matches(html, "<script\\b(?<attributes>[^>]*)>(?<body>.*?)</script\\s*>", RegexOptions.Singleline | RegexOptions.IgnoreCase))
            {
                if (Regex.IsMatch(script.Groups["attributes"].Value, @"\bsrc\s*=", RegexOptions.IgnoreCase) || string.IsNullOrWhiteSpace(script.Groups["body"].Value)) continue;
                var hash = "sha256-" + Convert.ToBase64String(SHA256.HashData(Encoding.UTF8.GetBytes(script.Groups["body"].Value)));
                Assert.True(Hardening.InlineScriptHashes.Contains(hash), page.Route + ": " + hash);
                Assert.Contains(hash, csp);
                count++;
            }
        }
        Assert.True(count >= 2); // the removed admin resume redirect (gap N1) carried the third inline script
    }
}
