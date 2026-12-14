using Microsoft.AspNetCore.Mvc;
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
