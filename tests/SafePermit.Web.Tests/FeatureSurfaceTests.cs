using System.Reflection;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Routing;
using Microsoft.AspNetCore.Routing.Patterns;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Models;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// Preservation guards for the PTW redesign (docs/ptw-audit/d3). The redesign must not delete, hide or rename any existing capability, so what exists today is recorded in baseline files and the build
/// fails when any recorded item disappears: an API endpoint, a workspace page, a sidebar destination, a permit status, a role or permission key, an audit action, a background service. Adding things is
/// allowed. If a removal is genuinely intended it needs a documented, tested migration or replacement first (see the traceability matrix), and only then the baseline is regenerated:
///   $env:SP_WRITE_SURFACE_BASELINE = "1"; dotnet test --filter FeatureSurfaceTests
/// </summary>
[Collection("app")]
public sealed class FeatureSurfaceTests(AppFixture app)
{
    private static string BaselineDir => RepoFile("tests/SafePermit.Web.Tests/Fixtures/surface");
    private static string Wwwroot => RepoFile("src/SafePermit.Web/wwwroot");

    private static void Guard(string name, IEnumerable<string> current)
    {
        var now = current.Distinct().OrderBy(x => x, StringComparer.Ordinal).ToList();
        var path = Path.Combine(BaselineDir, name + ".baseline.txt");
        if (Environment.GetEnvironmentVariable("SP_WRITE_SURFACE_BASELINE") == "1")
        {
            Directory.CreateDirectory(BaselineDir);
            File.WriteAllText(path, string.Join("\n", now) + "\n");
            return;
        }
        Assert.True(File.Exists(path), $"Baseline {name} is missing; generate it with SP_WRITE_SURFACE_BASELINE=1.");
        var baseline = File.ReadAllLines(path).Where(l => l.Length > 0).ToList();
        var missing = baseline.Except(now).ToList();
        Assert.True(missing.Count == 0, $"{name}: these existing items are gone (removing or renaming a feature needs a documented, tested migration first):\n" + string.Join("\n", missing));
        Assert.True(baseline.Count > 0, $"{name} baseline is empty.");
    }

    [Fact]
    public void Every_existing_api_endpoint_is_still_served()
    {
        var source = app.Services.GetRequiredService<EndpointDataSource>();
        var endpoints = source.Endpoints.OfType<RouteEndpoint>()
            .Select(e => (Pattern: e.RoutePattern.RawText!.TrimStart('/'), Methods: e.Metadata.GetMetadata<HttpMethodMetadata>()?.HttpMethods ?? ["ANY"]))
            .Where(e => e.Pattern.StartsWith("api/") || e.Pattern.StartsWith("healthz"))
            .SelectMany(e => e.Methods.Select(m => $"{m} /{e.Pattern}"));
        Guard("api-endpoints", endpoints);
    }

    [Fact]
    public void Every_existing_workspace_page_is_still_published()
    {
        var pages = PageCatalog.All.Where(p => p.Alias.EndsWith("/index.html", StringComparison.Ordinal))
            .Select(p => p.Route.Trim('/'))
            .Where(p => p.Split('/')[0] is "worker" or "supervisor" or "safety" or "admin" or "platform-owner" or "permit-verify" or "auth" or "pricing" or "request-demo" or "contact" or "about" or "resources");
        Guard("pages", pages);
    }

    [Fact]
    public void Every_sidebar_destination_exists_and_none_has_been_dropped()
    {
        var config = File.ReadAllText(Path.Combine(Wwwroot, "shared/js/nav-config.js"));
        var routes = Regex.Matches(config, "route:\\s*\"([^\"]+)\"").Select(m => m.Groups[1].Value.Split('?')[0].Split('#')[0].TrimEnd('/')).Distinct().ToList();
        Assert.True(routes.Count > 25, "the navigation config lists the workspace destinations (found " + routes.Count + ")");
        foreach (var route in routes) Assert.True(PageCatalog.All.Any(p => p.Route.Trim('/') == route && File.Exists(RepoFile("src/SafePermit.Web/" + p.ViewPath[2..]))), $"sidebar destination {route} has no Razor page");
        Guard("sidebar-destinations", routes);
    }

    [Fact]
    public void Every_permit_status_role_and_permission_key_is_still_defined()
    {
        static IEnumerable<string> Constants(Type type) => type.GetFields(BindingFlags.Public | BindingFlags.Static | BindingFlags.FlattenHierarchy).Where(f => f.IsLiteral && f.FieldType == typeof(string)).Select(f => (string)f.GetRawConstantValue()!);
        var statuses = Constants(typeof(PermitStatus)).ToList();
        Guard("permit-statuses", statuses);
        Guard("role-keys", Constants(typeof(RoleKeys)));
        Guard("permission-keys", Constants(typeof(PermissionKeys)));

        // A new status must be known to the client maps too, or pages and reports would show it wrongly.
        var adapter = File.ReadAllText(Path.Combine(Wwwroot, "shared/js/data-adapter.js"));
        var reports = File.ReadAllText(Path.Combine(Wwwroot, "shared/js/reports.js"));
        var display = File.ReadAllText(Path.Combine(Wwwroot, "shared/js/permit-status-display.js"));
        Assert.Contains("SafePermitStatusDisplay.value(view.status)", adapter);
        Assert.Contains("permits: root.SafePermitStatusDisplay.codes", reports);
        foreach (var status in statuses)
        {
            Assert.True(adapter.Contains(status + ":"), $"status {status} is missing from the display map in shared/js/data-adapter.js");
            Assert.True(display.Contains("'" + status + "'"), $"status {status} is missing from the shared client/report display catalog");
        }
    }

    [Fact]
    public void Every_existing_audit_action_is_still_written_somewhere()
    {
        var actions = Directory.EnumerateFiles(RepoFile("src/SafePermit.Web"), "*.cs", SearchOption.AllDirectories)
            .Where(f => !f.Contains("\\bin\\") && !f.Contains("\\obj\\"))
            .SelectMany(f => Regex.Matches(File.ReadAllText(f), "audit\\.Add\\(\\s*\"([A-Z][A-Z0-9_]+)\"").Select(m => m.Groups[1].Value))
            .Where(a => !a.EndsWith('_'));
        Guard("audit-actions", actions);
    }

    [Fact]
    public void The_background_services_are_still_registered_and_the_legacy_lifecycle_has_its_documented_chain()
    {
        var hosted = app.Services.GetServices<IHostedService>().Where(s => s.GetType().Namespace?.StartsWith("SafePermit") == true).Select(s => s.GetType().Name).ToList();
        foreach (var name in new[] { "PermitExpiryService", "EmailDispatchService", "PaymentReconciliationService" }) Assert.Contains(name, hosted);
        Guard("hosted-services", hosted);

        // The current review chain and the status each stage leads to (docs/ptw-audit/C): the staged model adds to this, never replaces it under the LEGACY model.
        Assert.Equal([PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin], PermitStatus.Chain.Select(c => c.Status).ToArray());
        Assert.Equal([PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved], PermitStatus.Chain.Select(c => c.Next).ToArray());
        Assert.Equal([RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin], PermitStatus.Chain.Select(c => c.RoleKey).ToArray());
    }
}
