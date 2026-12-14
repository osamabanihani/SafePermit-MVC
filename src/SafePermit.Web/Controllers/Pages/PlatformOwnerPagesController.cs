using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class PlatformOwnerPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/audit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/audit/index.html")]
    public IActionResult Audit() => Page("platform-owner/audit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/companies/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/companies/index.html")]
    public IActionResult Companies() => Page("platform-owner/companies/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/dashboard/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/dashboard/index.html")]
    public IActionResult Dashboard() => Page("platform-owner/dashboard/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/index.html")]
    public IActionResult Index() => Page("platform-owner/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/invoices/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/invoices/index.html")]
    public IActionResult Invoices() => Page("platform-owner/invoices/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/login/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/login/index.html")]
    public IActionResult Login() => Page("platform-owner/login/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/profile/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/profile/index.html")]
    public IActionResult Profile() => Page("platform-owner/profile/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/quotes/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/quotes/index.html")]
    public IActionResult Quotes() => Page("platform-owner/quotes/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/reports/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/reports/index.html")]
    public IActionResult Reports() => Page("platform-owner/reports/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/requests/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/requests/index.html")]
    public IActionResult Requests() => Page("platform-owner/requests/index");

    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/subscriptions/")]
    [AcceptVerbs("GET", "HEAD", Route = "/platform-owner/subscriptions/index.html")]
    public IActionResult Subscriptions() => Page("platform-owner/subscriptions/index");
}
