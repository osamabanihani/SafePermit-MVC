using Microsoft.AspNetCore.Mvc;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers.Pages;

/// <summary>Existing fetch URLs now render server-owned partial views.</summary>
public sealed class ComponentsController : Controller
{
    [HttpGet("/shared/components/footer.html")]
    public Task<IActionResult> Footer() => WithPlansAsync("~/Views/Shared/_Footer.cshtml");

    [HttpGet("/shared/components/navbar.html")]
    public Task<IActionResult> Navbar() => WithPlansAsync("~/Views/Shared/_Navbar.cshtml");

    [HttpGet("/shared/components/public-footer.html")]
    public IActionResult PublicFooter() => PartialView("~/Views/Shared/_PublicFooter.cshtml");

    // The Plans link depends on who is signed in, so no copy of these two may be kept.
    private async Task<IActionResult> WithPlansAsync(string view)
    {
        Response.Headers.CacheControl = "no-store";
        return PartialView(view, await PlansAccess.RedirectAsync(HttpContext) is null);
    }
}
