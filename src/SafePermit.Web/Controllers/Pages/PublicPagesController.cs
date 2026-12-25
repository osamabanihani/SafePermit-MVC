using Microsoft.AspNetCore.Mvc;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers.Pages;

public sealed class PublicPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/about/")]
    [AcceptVerbs("GET", "HEAD", Route = "/about/index.html")]
    public IActionResult About() => Page("about/index");

    [AcceptVerbs("GET", "HEAD", Route = "/archive/classic-home/")]
    [AcceptVerbs("GET", "HEAD", Route = "/archive/classic-home/index.html")]
    public IActionResult ArchiveClassicHome() => Page("archive/classic-home/index");

    [AcceptVerbs("GET", "HEAD", Route = "/contact/")]
    [AcceptVerbs("GET", "HEAD", Route = "/contact/index.html")]
    public IActionResult Contact() => Page("contact/index");

    [AcceptVerbs("GET", "HEAD", Route = "/errors/403/")]
    [AcceptVerbs("GET", "HEAD", Route = "/errors/403/index.html")]
    public IActionResult Errors403() => Page("errors/403/index");

    [AcceptVerbs("GET", "HEAD", Route = "/errors/404/")]
    [AcceptVerbs("GET", "HEAD", Route = "/errors/404/index.html")]
    public IActionResult Errors404() => Page("errors/404/index");

    /// <summary>
    /// Any other page address: the site's own "not found" page instead of the browser's. It runs only when nothing else matches; the API,
    /// the health checks and missing files keep their plain answers.
    /// </summary>
    [AcceptVerbs("GET", "HEAD", Route = "/{**path:nonfile:regex(^(?!(api|healthz)(/|$)).*$)}", Order = int.MaxValue)]
    public IActionResult UnknownAddress()
    {
        Response.StatusCode = StatusCodes.Status404NotFound;
        return Page("errors/404/index");
    }

    [AcceptVerbs("GET", "HEAD", Route = "/home-preview.html")]
    public IActionResult HomePreview() => Page("home-preview");

    [AcceptVerbs("GET", "HEAD", Route = "/")]
    [AcceptVerbs("GET", "HEAD", Route = "/index.html")]
    public IActionResult Index() => Page("index");

    [AcceptVerbs("GET", "HEAD", Route = "/permit-verify/")]
    [AcceptVerbs("GET", "HEAD", Route = "/permit-verify/index.html")]
    public IActionResult PermitVerify() => Page("permit-verify/index");

    [AcceptVerbs("GET", "HEAD", Route = "/pricing/")]
    [AcceptVerbs("GET", "HEAD", Route = "/pricing/index.html")]
    [PlansPage]
    public IActionResult Pricing() => Page("pricing/index");

    [AcceptVerbs("GET", "HEAD", Route = "/request-demo/")]
    [AcceptVerbs("GET", "HEAD", Route = "/request-demo/index.html")]
    [PlansPage]
    public IActionResult RequestDemo() => Page("request-demo/index");

    [AcceptVerbs("GET", "HEAD", Route = "/resources/approval-tracking/")]
    [AcceptVerbs("GET", "HEAD", Route = "/resources/approval-tracking/index.html")]
    public IActionResult ResourcesApprovalTracking() => Page("resources/approval-tracking/index");

    [AcceptVerbs("GET", "HEAD", Route = "/resources/risk-assessment/")]
    [AcceptVerbs("GET", "HEAD", Route = "/resources/risk-assessment/index.html")]
    public IActionResult ResourcesRiskAssessment() => Page("resources/risk-assessment/index");

    [AcceptVerbs("GET", "HEAD", Route = "/resources/safety-review/")]
    [AcceptVerbs("GET", "HEAD", Route = "/resources/safety-review/index.html")]
    public IActionResult ResourcesSafetyReview() => Page("resources/safety-review/index");

    [AcceptVerbs("GET", "HEAD", Route = "/roles/")]
    [AcceptVerbs("GET", "HEAD", Route = "/roles/index.html")]
    public IActionResult Roles() => Page("roles/index");
}
