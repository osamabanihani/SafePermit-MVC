using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class SafetyPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/safety/controlled-resume/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/controlled-resume/index.html")]
    public IActionResult ControlledResume() => Page("safety/controlled-resume/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/assistant/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/assistant/index.html")]
    public IActionResult Assistant() => Page("safety/assistant/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/dashboard/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/dashboard/index.html")]
    public IActionResult Dashboard() => Page("safety/dashboard/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/history/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/history/index.html")]
    public IActionResult History() => Page("safety/history/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/notifications/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/notifications/index.html")]
    public IActionResult Notifications() => Page("safety/notifications/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/permit-details/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/permit-details/index.html")]
    public IActionResult PermitDetails() => Page("safety/permit-details/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/profile/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/profile/index.html")]
    public IActionResult Profile() => Page("safety/profile/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/review-permit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/review-permit/index.html")]
    public IActionResult ReviewPermit() => Page("safety/review-permit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/review-queue/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/review-queue/index.html")]
    public IActionResult ReviewQueue() => Page("safety/review-queue/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/risk-command-center/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/risk-command-center/index.html")]
    public IActionResult RiskCommandCenter() => Page("safety/risk-command-center/index");

    [AcceptVerbs("GET", "HEAD", Route = "/safety/risk-overview/")]
    [AcceptVerbs("GET", "HEAD", Route = "/safety/risk-overview/index.html")]
    public IActionResult RiskOverview() => Page("safety/risk-overview/index");
}
