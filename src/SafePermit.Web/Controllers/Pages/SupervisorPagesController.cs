using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class SupervisorPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/active-supervision/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/active-supervision/index.html")]
    public IActionResult ActiveSupervision() => Page("supervisor/active-supervision/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/assignments/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/assignments/index.html")]
    public IActionResult Assignments() => Page("supervisor/assignments/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/assistant/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/assistant/index.html")]
    public IActionResult Assistant() => Page("supervisor/assistant/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/dashboard/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/dashboard/index.html")]
    public IActionResult Dashboard() => Page("supervisor/dashboard/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/history/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/history/index.html")]
    public IActionResult History() => Page("supervisor/history/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/notifications/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/notifications/index.html")]
    public IActionResult Notifications() => Page("supervisor/notifications/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/permit-details/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/permit-details/index.html")]
    public IActionResult PermitDetails() => Page("supervisor/permit-details/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/profile/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/profile/index.html")]
    public IActionResult Profile() => Page("supervisor/profile/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/review-permit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/review-permit/index.html")]
    public IActionResult ReviewPermit() => Page("supervisor/review-permit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/review-queue/")]
    [AcceptVerbs("GET", "HEAD", Route = "/supervisor/review-queue/index.html")]
    public IActionResult ReviewQueue() => Page("supervisor/review-queue/index");
}
