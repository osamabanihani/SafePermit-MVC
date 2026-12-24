using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class WorkerPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/worker/approval-tracking/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/approval-tracking/index.html")]
    public IActionResult ApprovalTracking() => Page("worker/approval-tracking/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/basic-info/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/basic-info/index.html")]
    public IActionResult CreatePermitBasicInfo() => Page("worker/create-permit/basic-info/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/review-submit/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/review-submit/index.html")]
    public IActionResult CreatePermitReviewSubmit() => Page("worker/create-permit/review-submit/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/risk-assessment/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/risk-assessment/index.html")]
    public IActionResult CreatePermitRiskAssessment() => Page("worker/create-permit/risk-assessment/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/safety-checklist/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/create-permit/safety-checklist/index.html")]
    public IActionResult CreatePermitSafetyChecklist() => Page("worker/create-permit/safety-checklist/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/assistant/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/assistant/index.html")]
    public IActionResult Assistant() => Page("worker/assistant/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/dashboard/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/dashboard/index.html")]
    public IActionResult Dashboard() => Page("worker/dashboard/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/notifications/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/notifications/index.html")]
    public IActionResult Notifications() => Page("worker/notifications/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/permit-details/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/permit-details/index.html")]
    public IActionResult PermitDetails() => Page("worker/permit-details/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/permits/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/permits/index.html")]
    public IActionResult Permits() => Page("worker/permits/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/profile/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/profile/index.html")]
    public IActionResult Profile() => Page("worker/profile/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/safety-guidance/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/safety-guidance/index.html")]
    public IActionResult SafetyGuidance() => Page("worker/safety-guidance/index");

    [AcceptVerbs("GET", "HEAD", Route = "/worker/tasks/")]
    [AcceptVerbs("GET", "HEAD", Route = "/worker/tasks/index.html")]
    public IActionResult Tasks() => Page("worker/tasks/index");
}
