using System.Text.RegularExpressions;
using SafePermit.Web.Models;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// Static guard for the "Work assignments" layout defect. The server refuses every /supervisor/, /safety/, /admin/ and /platform-owner/ file to people without that role (it redirects to their own
/// dashboard, an HTML page). A page of one workspace that links a stylesheet or script from another workspace therefore loses it for exactly the people who use the page, and the page falls apart.
/// worker/tasks/index.html did this with supervisor/active-supervision/active-supervision.css. Shared assets belong in shared/; a page may use shared/ and its own workspace folder only.
/// </summary>
public sealed class WorkspaceAssetTests
{
    private static readonly string[] Workspaces = ["worker", "supervisor", "safety", "admin", "platform-owner"];
    private static string Root => RepoFile("src/SafePermit.Web/wwwroot");

    private static readonly Regex Asset = new("<(?:link\\b[^>]*?rel=[\"']?stylesheet[\"']?[^>]*?href|link\\b[^>]*?href[^>]*?rel=[\"']?stylesheet|script\\b[^>]*?src|img\\b[^>]*?src)=[\"']([^\"']+)[\"']|<link\\b[^>]*?href=[\"']([^\"']+\\.css[^\"']*)[\"']", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    private static IEnumerable<(string Page, string Owner, string Reference, string Target)> References()
    {
        foreach (var page in PageCatalog.All)
        {
            var relative = page.Alias.TrimStart('/');
            var file = Path.Combine(Root, relative);
            var owner = relative.Split('/')[0];
            var text = File.ReadAllText(RepoFile("src/SafePermit.Web/" + page.ViewPath[2..]));
            foreach (Match m in Asset.Matches(text))
            {
                var reference = (m.Groups[1].Success ? m.Groups[1].Value : m.Groups[2].Value);
                if (reference.StartsWith("http") || reference.StartsWith("data:") || reference.StartsWith("//") || reference.StartsWith('#')) continue;
                var path = reference.Split('?')[0].Split('#')[0];
                if (path.Length == 0) continue;
                var target = Path.GetFullPath(path.StartsWith('/') ? Path.Combine(Root, path.TrimStart('/')) : Path.Combine(Path.GetDirectoryName(file)!, path));
                yield return (relative, owner, reference, target);
            }
        }
    }

    [Fact]
    public void A_page_never_loads_a_stylesheet_or_script_from_another_workspace()
    {
        var offenders = References()
            .Where(r => Workspaces.Contains(r.Owner))
            .Where(r => { var top = Path.GetRelativePath(Root, r.Target).Replace('\\', '/').Split('/')[0]; return Workspaces.Contains(top) && top != r.Owner; })
            .Select(r => $"{r.Page} -> {r.Reference}").ToList();
        Assert.True(offenders.Count == 0, "Assets from another workspace are refused to this page's users by the server's page guard. Move them into shared/ or the page's own folder:\n" + string.Join("\n", offenders));
    }

    [Fact]
    public void Every_local_stylesheet_script_and_image_a_page_references_exists()
    {
        var missing = References().Where(r => !File.Exists(r.Target)).Select(r => $"{r.Page} -> {r.Reference}").Distinct().ToList();
        Assert.True(missing.Count == 0, "Missing files:\n" + string.Join("\n", missing));
    }

    [Fact]
    public void The_work_assignments_page_owns_the_shell_rules_it_needs()
    {
        var page = File.ReadAllText(RepoFile("src/SafePermit.Web/Views/Worker/Tasks.cshtml"));
        Assert.Contains("href=\"tasks.css", page);
        Assert.DoesNotContain("supervisor/", page);
        var css = File.ReadAllText(Path.Combine(Root, "worker/tasks/tasks.css"));
        foreach (var rule in new[] { ".active-shell {", ".active-sidebar {", ".active-content {", ".active-header {", ".active-overlay {", ".active-nav__item {" }) Assert.Contains(rule, css);
        Assert.Matches("\\.active-shell\\s*\\{[^}]*display:\\s*grid", css);
        Assert.Contains("@media (max-width: 820px)", css);   // the phone layout moves the sidebar off-canvas
    }
}
