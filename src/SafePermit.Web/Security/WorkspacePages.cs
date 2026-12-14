using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Security;

/// <summary>
/// Server-side protection of the four role workspaces when Auth:Mode is "server": /worker/, /supervisor/, /safety/ and /admin/ are only
/// served to a signed-in, active account whose live role grant matches. Everything else (public pages, /shared, /assets, /auth) stays public.
/// The browser still hides links, but it no longer decides access.
/// </summary>
public static class WorkspacePages
{
    public const string ModeCookie = "safepermit_mode";

    private static readonly string[] Roots = ["worker", "supervisor", "safety", "admin", "platform-owner"];

    public static bool ServerMode(IConfiguration configuration) =>
        !string.Equals(configuration["Auth:Mode"], "local", StringComparison.OrdinalIgnoreCase); // server is the default; "local" only serves the legacy browser-test harness

    public static string? WorkspaceOf(PathString path)
    {
        // MVC matches routes without regard to case. Use the same canonical workspace
        // for both the guard predicate and its role-policy switch.
        var segments = path.Value?.Split('/', StringSplitOptions.RemoveEmptyEntries);
        var first = segments?.FirstOrDefault()?.ToLowerInvariant();
        if (first is null || !Roots.Contains(first, StringComparer.Ordinal)) return null;
        // The owner sign-in page itself stays public (it has to be reachable to sign in).
        // The owner pages share their scripts and styles with the sign-in page, so only the pages are guarded; the data behind them is guarded by the API.
        if (first == "platform-owner" && Path.HasExtension(path.Value!) && !path.Value!.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) return null;
        if (first == "platform-owner" && string.Equals(segments?.ElementAtOrDefault(1), "login", StringComparison.OrdinalIgnoreCase)) return null;
        return first;
    }

    /// <summary>Tells the pages (through a non-secret cookie they can read synchronously) that the server is the authority.</summary>
    public static IApplicationBuilder UseAuthModeCookie(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        if (!context.Request.Cookies.ContainsKey(ModeCookie))
            context.Response.Cookies.Append(ModeCookie, "server", new CookieOptions { Path = "/", SameSite = SameSiteMode.Lax, HttpOnly = false, Secure = context.Request.IsHttps });
        await next();
    });

    public static IApplicationBuilder UseWorkspacePageGuard(this IApplicationBuilder app) =>
        app.UseWhen(context => WorkspaceOf(context.Request.Path) is not null, branch => branch.Use(async (context, next) =>
        {
            var workspace = WorkspaceOf(context.Request.Path)!;
            var authenticated = await context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
            if (authenticated.Succeeded) context.User = authenticated.Principal!;
            var access = context.RequestServices.GetRequiredService<AccessContext>();
            var policyRoles = workspace switch
            {
                "worker" => new[] { RoleKeys.Worker },
                "supervisor" => new[] { RoleKeys.Supervisor },
                "safety" => new[] { RoleKeys.SafetyOfficer },
                "platform-owner" => new[] { RoleKeys.PlatformOwner },
                _ => new[] { RoleKeys.Admin, RoleKeys.SystemAdmin },
            };
            var problem = await access.CheckAsync(context.User, policyRoles, companyWideOnly: workspace is "admin" or "platform-owner", allowPasswordChangePending: false, cancel: context.RequestAborted);
            if (problem == AccessProblem.None && workspace == "admin" && context.Request.Path.StartsWithSegments("/admin/ptw-readiness"))
            {
                var companyAccess = context.RequestServices.GetRequiredService<SafePermit.Web.PolicyRecords.PtwCompanyAccess>();
                if (!await companyAccess.MayReadAsync(context.User, context.RequestAborted)) problem = AccessProblem.MissingRole;
            }
            switch (problem)
            {
                case AccessProblem.None:
                    context.Response.Headers.CacheControl = "no-store";
                    await next();
                    return;
                case AccessProblem.NotSignedIn:
                    context.Response.Redirect(workspace == "platform-owner" ? "/platform-owner/login/" : "/auth/login/?reason=sign-in-required&next=" + Uri.EscapeDataString(context.Request.Path.Value ?? "/"));
                    return;
                case AccessProblem.AccountInactive:
                    await context.SignOutAsync(IdentityConstants.ApplicationScheme);
                    context.Response.Redirect("/auth/login/?reason=account-inactive");
                    return;
                case AccessProblem.PasswordChangeRequired:
                    context.Response.Redirect("/auth/reset-password/?mode=first-login");
                    return;
                default:
                    var own = (await access.GrantsAsync(context.User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value, context.RequestAborted))
                        .Where(g => g.RoleKey is not (RoleKeys.Admin or RoleKeys.SystemAdmin) || g.SiteId is null)
                        .Select(g => RoleKeys.Workspace(g.RoleKey)).FirstOrDefault(w => w is not null);
                    if (own is not null) context.Response.Redirect($"/{own}/dashboard/");
                    else { context.Response.StatusCode = StatusCodes.Status403Forbidden; await context.Response.WriteAsync("Forbidden"); }
                    return;
            }
        }));
}
