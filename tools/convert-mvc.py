"""One-time migration of the preserved frontend into compiled Razor views.

Run only in the independent MVC checkout, never against the backend source.
The frozen HTML copies are test fixtures, not published content.
"""
import json
import re
import shutil
import uuid
from html.parser import HTMLParser
from pathlib import Path

repo = Path(__file__).resolve().parents[1]
web = repo / 'src/SafePermit.Web'
root = web / 'wwwroot'
views = web / 'Views'
if views.exists():
    raise SystemExit('Views already exists; refusing to repeat the migration.')

def write(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding='utf-8', newline='\n')

def pascal(value):
    return ''.join(x.capitalize() for x in value.split('-'))

def cs(value):
    return 'null' if value is None else json.dumps(value, ensure_ascii=False)

class Attrs(HTMLParser):
    def handle_starttag(self, tag, attrs):
        self.attrs = dict(attrs)

def attrs(tag):
    parser = Attrs()
    parser.feed(tag)
    return parser.attrs

pages = []
partials = []
groups = {}
fixture = repo / 'tests/fixtures/legacy-pages'
for file in sorted(root.rglob('*.html')):
    relative = file.relative_to(root).as_posix()
    html = file.read_text(encoding='utf-8-sig')
    target = fixture / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(file, target)
    if relative.startswith('shared/components/'):
        name = '_' + pascal(file.stem)
        view = f'~/Views/Shared/{name}.cshtml'
        write(views / 'Shared' / (name + '.cshtml'), html.replace('@', '@@'))
        partials.append((relative, view))
        file.unlink()
        continue
    match = re.fullmatch(r'(?:\s*<!doctype[^>]*>)+\s*(<html\b[^>]*>)\s*<head\b[^>]*>(.*?)</head>\s*(<body\b[^>]*>)(.*?)</body>\s*</html>\s*', html, re.I | re.S)
    if not match:
        raise ValueError('Unrecognized document: ' + relative)
    html_attrs, head, body_attrs, body = match.groups()
    ha, ba = attrs(html_attrs), attrs(body_attrs)
    if set(ha) - {'lang', 'dir', 'data-theme'} or set(ba) - {'class', 'data-owner-view', 'data-reports-scope'}:
        raise ValueError('Unmapped attributes: ' + relative)
    parts = Path(relative).parts
    if parts[0] in ('worker', 'supervisor', 'safety', 'admin', 'platform-owner', 'auth'):
        group = pascal(parts[0])
        middle = [pascal(p) for p in parts[1:-1]]
    else:
        group = 'Public'
        middle = [pascal(p) for p in parts[:-1]]
    if file.stem == 'index':
        view_parts = middle or ['Index']
    else:
        view_parts = middle + [pascal(file.stem)]
    view_file = Path(group, *view_parts).with_suffix('.cshtml')
    action = ''.join(view_parts)
    route = '/' + relative[:-10] if relative.endswith('index.html') else '/' + relative
    alias = '/' + relative
    key = relative[:-5]
    # Preserve the order and exact script contents (the CSP hashes depend on them).
    scripts = []
    while True:
        matches = list(re.finditer(r'<script\b[^>]*>.*?</script\s*>', body, re.I | re.S))
        if not matches or body[matches[-1].end():].strip():
            break
        last = matches[-1]
        scripts.insert(0, body[last.start():])
        body = body[:last.start()]
    content = '@section Head {\n' + head.replace('@', '@@') + '\n}\n' + body.replace('@', '@@')
    if scripts:
        content += '\n@section Scripts {\n' + ''.join(scripts).replace('@', '@@') + '\n}\n'
    write(views / view_file, content)
    page = dict(key=key, route=route, alias=alias, view='~/Views/' + view_file.as_posix(), group=group, action=action,
                language=ha.get('lang', 'en'), direction=ha.get('dir'), theme=ha.get('data-theme'),
                bodyClass=ba.get('class'), ownerView=ba.get('data-owner-view'), reportsScope=ba.get('data-reports-scope'))
    pages.append(page)
    groups.setdefault(group, []).append(page)
    file.unlink()

write(views / '_ViewImports.cshtml', '@using SafePermit.Web.Models\n@using SafePermit.Web.Security\n@model PageViewModel\n')
write(views / '_ViewStart.cshtml', '@{ Layout = "_Layout"; }\n')
write(views / 'Shared/_Layout.cshtml', '''@inject IConfiguration Configuration
@{
    var disclosure = DemoDisclosureSettings.From(Configuration);
}
<!DOCTYPE html>
<html lang="@Model.Page.Language" dir="@Model.Page.Direction" data-theme="@Model.Page.Theme">
<head>
@await RenderSectionAsync("Head", required: true)
@if (disclosure.Enabled)
{
    <link rel="stylesheet" href="/shared/css/demo-disclosure.css">
}
</head>
<body class="@Model.Page.BodyClass" data-owner-view="@Model.Page.OwnerView" data-reports-scope="@Model.Page.ReportsScope">
@if (disclosure.Enabled)
{
    @Html.Raw(DemoDisclosure.Fragment(Model.Page.Route.StartsWith("/permit-verify/", StringComparison.Ordinal)))
}
@RenderBody()
@await RenderSectionAsync("Scripts", required: false)
</body>
</html>
''')
write(web / 'Models/PageViewModel.cs', '''namespace SafePermit.Web.Models;

/// <summary>Presentation metadata only. Business records still come from the existing authenticated APIs.</summary>
public sealed record PageViewModel(PageDefinition Page);

public sealed record PageDefinition(
    string Key, string Route, string Alias, string ViewPath,
    string Language, string? Direction, string? Theme,
    string? BodyClass, string? OwnerView, string? ReportsScope);
''')
records = []
for p in pages:
    args = [p[x] for x in ('key', 'route', 'alias', 'view', 'language', 'direction', 'theme', 'bodyClass', 'ownerView', 'reportsScope')]
    records.append('        new(' + ', '.join(map(cs, args)) + '),')
write(web / 'Models/PageCatalog.cs', '''namespace SafePermit.Web.Models;

/// <summary>Explicit allowlist of pages; request input is never used as a view filename.</summary>
public static class PageCatalog
{
    public static IReadOnlyList<PageDefinition> All { get; } = Array.AsReadOnly<PageDefinition>([
''' + '\n'.join(records) + '''
    ]);
    private static readonly IReadOnlyDictionary<string, PageDefinition> ByKey = All.ToDictionary(p => p.Key, StringComparer.Ordinal);
    public static PageDefinition Get(string key) => ByKey[key];

    /// <summary>Retains the directory URL needed by existing relative script, stylesheet and navigation links.</summary>
    public static IApplicationBuilder UseMvcPageCanonicalUrls(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        var path = context.Request.Path.Value ?? "/";
        if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)) &&
            !path.EndsWith('/') && All.Any(p => p.Route.EndsWith('/') && p.Route.TrimEnd('/') == path))
        {
            context.Response.Redirect(context.Request.PathBase + path + "/" + context.Request.QueryString, permanent: true);
            return;
        }
        await next();
    });
}
''')
write(web / 'Controllers/Pages/PageControllerBase.cs', '''using Microsoft.AspNetCore.Mvc;
using SafePermit.Web.Models;

namespace SafePermit.Web.Controllers.Pages;

public abstract class PageControllerBase : Controller
{
    protected IActionResult Page(string key)
    {
        var page = PageCatalog.Get(key);
        Response.Headers.CacheControl = "no-store";
        return View(page.ViewPath, new PageViewModel(page));
    }
}
''')
for group, items in groups.items():
    actions = []
    for p in items:
        attributes = '\n'.join('    [AcceptVerbs("GET", "HEAD", Route = ' + cs(r) + ')]' for r in dict.fromkeys([p['route'], p['alias']]))
        actions.append(attributes + '\n    public IActionResult ' + p['action'] + '() => Page(' + cs(p['key']) + ');')
    write(web / f'Controllers/Pages/{group}PagesController.cs', 'using Microsoft.AspNetCore.Mvc;\n\nnamespace SafePermit.Web.Controllers.Pages;\n\npublic sealed class ' + group + 'PagesController : PageControllerBase\n{\n' + '\n\n'.join(actions) + '\n}\n')
actions = []
for relative, view in partials:
    actions.append('    [HttpGet(' + cs('/' + relative) + ')]\n    public IActionResult ' + pascal(Path(relative).stem) + '() => PartialView(' + cs(view) + ');')
write(web / 'Controllers/Pages/ComponentsController.cs', 'using Microsoft.AspNetCore.Mvc;\n\nnamespace SafePermit.Web.Controllers.Pages;\n\n/// <summary>Existing fetch URLs now render server-owned partial views.</summary>\npublic sealed class ComponentsController : Controller\n{\n' + '\n\n'.join(actions) + '\n}\n')

program = (web / 'Program.cs').read_text(encoding='utf-8-sig')
program = program.replace('// The static site is served from wwwroot. /api/auth/* provides server-side sign-in and workspace access (phase 3); the permit and\n// commercial data APIs arrive in later phases (see docs/MVC-MIGRATION-PLAN.ar.md).', '// MVC controllers render compiled Razor views. wwwroot contains static assets only; the existing APIs and workspace guard remain authoritative.')
program = 'using SafePermit.Web.Models;\n' + program
program = program.replace('    app.UseDemoDisclosure(app.Environment);', '    // The shared Razor layout renders the approved disclosure after the workspace guard.')
program = program.replace('// /admin/active-permits -> redirects to /admin/active-permits/ and serves index.html (the site uses relative links).\napp.UseDefaultFiles();', '// Canonical directory URLs preserve the existing relative asset and navigation links.\napp.UseMvcPageCanonicalUrls();')
write(web / 'Program.cs', program)
project = web / 'SafePermit.Web.csproj'
text = project.read_text(encoding='utf-8-sig')
text = re.sub(r'<UserSecretsId>.*?</UserSecretsId>', '<UserSecretsId>SafePermit-MVC-' + str(uuid.uuid4()) + '</UserSecretsId>', text)
write(project, text)
write(repo / 'docs/mvc/pages.json', json.dumps(pages, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(dict(pages=len(pages), partials=len(partials), groups=list(groups), source='f80be38', destination=str(repo))))
