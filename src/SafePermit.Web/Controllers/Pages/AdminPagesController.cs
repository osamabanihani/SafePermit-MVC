using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class AdminPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/admin/active-permits/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/active-permits/index.html")]
    public IActionResult ActivePermits() => Page("admin/active-permits/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/assistant/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/assistant/index.html")]
    public IActionResult Assistant() => Page("admin/assistant/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/dashboard/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/dashboard/index.html")]
    public IActionResult Dashboard() => Page("admin/dashboard/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/messages/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/messages/index.html")]
    public IActionResult Messages() => Page("admin/messages/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/notifications/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/notifications/index.html")]
    public IActionResult Notifications() => Page("admin/notifications/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/pending-permits/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/pending-permits/index.html")]
    public IActionResult PendingPermits() => Page("admin/pending-permits/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/permit-types/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/permit-types/index.html")]
    public IActionResult PermitTypes() => Page("admin/permit-types/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/profile/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/profile/index.html")]
    public IActionResult Profile() => Page("admin/profile/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/ptw-readiness/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/ptw-readiness/index.html")]
    public IActionResult PtwReadiness() => Page("admin/ptw-readiness/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/reports/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/reports/index.html")]
    public IActionResult Reports() => Page("admin/reports/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/reports-audit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/reports-audit/index.html")]
    public IActionResult ReportsAudit() => Page("admin/reports-audit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/resume-permit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/resume-permit/index.html")]
    public IActionResult ResumePermit() => Page("admin/resume-permit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/review-permit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/review-permit/index.html")]
    public IActionResult ReviewPermit() => Page("admin/review-permit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/settings/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/settings/index.html")]
    public IActionResult Settings() => Page("admin/settings/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/sites-areas/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/sites-areas/index.html")]
    public IActionResult SitesAreas() => Page("admin/sites-areas/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/subscription/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/subscription/index.html")]
    public IActionResult Subscription() => Page("admin/subscription/index");

    [AcceptVerbs("GET", "HEAD", Route = "/admin/users/")]
    [AcceptVerbs("GET", "HEAD", Route = "/admin/users/index.html")]
    public IActionResult Users() => Page("admin/users/index");
}
