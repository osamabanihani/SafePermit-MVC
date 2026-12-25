using System.Security.Claims;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Security;

/// <summary>
/// The plans and the request for a quotation are for visitors, the company Admin, who buys for the company, and the platform owner, who
/// sells them. Every other signed-in account gets neither the link nor the pages. Roles are read from the database on each request, as everywhere else.
/// </summary>
public static class PlansAccess
{
    /// <summary>Null when the plans may be shown; otherwise the address this account is sent to instead.</summary>
    public static async Task<string?> RedirectAsync(HttpContext context)
    {
        // A visitor needs no database. Without server sign-in (the legacy harness) everyone is a visitor.
        if (context.User.Identity?.IsAuthenticated != true) return null;
        var access = context.RequestServices.GetRequiredService<AccessContext>();
        var problem = await access.CheckAsync(context.User, [RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner], companyWideOnly: true, allowPasswordChangePending: true, cancel: context.RequestAborted);
        if (problem != AccessProblem.MissingRole) return null;
        var own = (await access.GrantsAsync(context.User.FindFirstValue(ClaimTypes.NameIdentifier)!, context.RequestAborted))
            .Where(g => g.RoleKey is not (RoleKeys.Admin or RoleKeys.SystemAdmin)) // only a site-limited one can be left here, and it opens no admin page
            .Select(g => RoleKeys.Workspace(g.RoleKey)).FirstOrDefault(w => w is not null);
        return own is null ? "/" : $"/{own}/dashboard/";
    }
}

/// <summary>Sends an account that is not shown the plans to its own dashboard.</summary>
[AttributeUsage(AttributeTargets.Method)]
public sealed class PlansPageAttribute : ActionFilterAttribute
{
    public override async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        if (await PlansAccess.RedirectAsync(context.HttpContext) is not { } address) { await next(); return; }
        context.HttpContext.Response.Headers.CacheControl = "no-store";
        context.Result = new RedirectResult(address);
    }
}
