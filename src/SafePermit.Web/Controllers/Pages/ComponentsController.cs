using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

/// <summary>Existing fetch URLs now render server-owned partial views.</summary>
public sealed class ComponentsController : Controller
{
    [HttpGet("/shared/components/footer.html")]
    public IActionResult Footer() => PartialView("~/Views/Shared/_Footer.cshtml");

    [HttpGet("/shared/components/navbar.html")]
    public IActionResult Navbar() => PartialView("~/Views/Shared/_Navbar.cshtml");

    [HttpGet("/shared/components/public-footer.html")]
    public IActionResult PublicFooter() => PartialView("~/Views/Shared/_PublicFooter.cshtml");
}
