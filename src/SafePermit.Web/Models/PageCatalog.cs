namespace SafePermit.Web.Models;

/// <summary>Explicit allowlist of pages; request input is never used as a view filename.</summary>
public static class PageCatalog
{
    public static IReadOnlyList<PageDefinition> All { get; } = Array.AsReadOnly<PageDefinition>([
        new("about/index", "/about/", "/about/index.html", "~/Views/Public/About.cshtml", "en", "ltr", null, "public-page sp-refined", null, null),
        new("admin/active-permits/index", "/admin/active-permits/", "/admin/active-permits/index.html", "~/Views/Admin/ActivePermits.cshtml", "en", null, null, "admin-active-body sp-refined", null, null),
        new("admin/assistant/index", "/admin/assistant/", "/admin/assistant/index.html", "~/Views/Shared/AssistantPage.cshtml", "en", null, null, "admin-dashboard-body sp-refined", null, null),
        new("admin/dashboard/index", "/admin/dashboard/", "/admin/dashboard/index.html", "~/Views/Admin/Dashboard.cshtml", "en", null, null, "admin-dashboard-body sp-refined", null, null),
        new("admin/messages/index", "/admin/messages/", "/admin/messages/index.html", "~/Views/Admin/Messages.cshtml", "en", null, null, "sp-refined", null, null),
        new("admin/notifications/index", "/admin/notifications/", "/admin/notifications/index.html", "~/Views/Admin/Notifications.cshtml", "en", null, null, "admin-active-body sp-refined", null, null),
        new("admin/pending-permits/index", "/admin/pending-permits/", "/admin/pending-permits/index.html", "~/Views/Admin/PendingPermits.cshtml", "en", null, null, "admin-pending-body sp-refined", null, null),
        new("admin/permit-types/index", "/admin/permit-types/", "/admin/permit-types/index.html", "~/Views/Admin/PermitTypes.cshtml", "en", null, null, "admin-types-body sp-refined", null, null),
        new("admin/profile/index", "/admin/profile/", "/admin/profile/index.html", "~/Views/Admin/Profile.cshtml", "en", null, null, "admin-profile-body sp-refined", null, null),
        new("admin/ptw-readiness/index", "/admin/ptw-readiness/", "/admin/ptw-readiness/index.html", "~/Views/Admin/PtwReadiness.cshtml", "en", null, null, "admin-settings-body sp-refined sp-ptw-ready", null, null),
        new("admin/reports/index", "/admin/reports/", "/admin/reports/index.html", "~/Views/Admin/Reports.cshtml", "en", null, null, "admin-audit-body sp-refined", null, "admin"),
        new("admin/reports-audit/index", "/admin/reports-audit/", "/admin/reports-audit/index.html", "~/Views/Admin/ReportsAudit.cshtml", "en", null, null, "admin-audit-body sp-refined", null, null),
        new("admin/resume-permit/index", "/admin/resume-permit/", "/admin/resume-permit/index.html", "~/Views/Admin/ResumePermit.cshtml", "en", null, null, null, null, null),
        new("admin/review-permit/index", "/admin/review-permit/", "/admin/review-permit/index.html", "~/Views/Admin/ReviewPermit.cshtml", "en", null, null, "admin-review-body sp-refined", null, null),
        new("admin/settings/index", "/admin/settings/", "/admin/settings/index.html", "~/Views/Admin/Settings.cshtml", "en", null, null, "admin-settings-body sp-refined", null, null),
        new("admin/sites-areas/index", "/admin/sites-areas/", "/admin/sites-areas/index.html", "~/Views/Admin/SitesAreas.cshtml", "en", null, null, "admin-sites-body sp-refined", null, null),
        new("admin/subscription/index", "/admin/subscription/", "/admin/subscription/index.html", "~/Views/Admin/Subscription.cshtml", "en", "ltr", null, "admin-settings-body sp-commercial-workspace sp-refined", null, null),
        new("admin/users/index", "/admin/users/", "/admin/users/index.html", "~/Views/Admin/Users.cshtml", "en", null, null, "admin-users-body sp-refined", null, null),
        new("archive/classic-home/index", "/archive/classic-home/", "/archive/classic-home/index.html", "~/Views/Public/Archive/ClassicHome.cshtml", "en", null, null, null, null, null),
        new("auth/login/index", "/auth/login/", "/auth/login/index.html", "~/Views/Auth/Login.cshtml", "en", null, null, "auth-body spg-body spw-body sp-refined", null, null),
        new("auth/reset-password/index", "/auth/reset-password/", "/auth/reset-password/index.html", "~/Views/Auth/ResetPassword.cshtml", "en", null, null, "auth-body spg-body spw-body reset-body sp-refined", null, null),
        new("contact/index", "/contact/", "/contact/index.html", "~/Views/Public/Contact.cshtml", "en", "ltr", null, "public-page sp-refined", null, null),
        new("errors/403/index", "/errors/403/", "/errors/403/index.html", "~/Views/Public/Errors/403.cshtml", "en", null, null, "error-page sp-refined", null, null),
        new("errors/404/index", "/errors/404/", "/errors/404/index.html", "~/Views/Public/Errors/404.cshtml", "en", null, null, "error-page sp-refined", null, null),
        new("home-preview", "/home-preview.html", "/home-preview.html", "~/Views/Public/HomePreview.cshtml", "en", null, null, null, null, null),
        new("index", "/", "/index.html", "~/Views/Public/Index.cshtml", "en", "ltr", "light", "sc-page", null, null),
        new("permit-verify/index", "/permit-verify/", "/permit-verify/index.html", "~/Views/Public/PermitVerify.cshtml", "en", null, null, "sp-reference-page sp-refined", null, null),
        new("platform-owner/audit/index", "/platform-owner/audit/", "/platform-owner/audit/index.html", "~/Views/PlatformOwner/Audit.cshtml", "en", "ltr", null, "sp-owner sp-refined", "audit", null),
        new("platform-owner/companies/index", "/platform-owner/companies/", "/platform-owner/companies/index.html", "~/Views/PlatformOwner/Companies.cshtml", "en", "ltr", null, "sp-owner sp-refined", "companies", null),
        new("platform-owner/dashboard/index", "/platform-owner/dashboard/", "/platform-owner/dashboard/index.html", "~/Views/PlatformOwner/Dashboard.cshtml", "en", "ltr", null, "sp-owner sp-refined", "dashboard", null),
        new("platform-owner/index", "/platform-owner/", "/platform-owner/index.html", "~/Views/PlatformOwner/Index.cshtml", "en", null, null, null, null, null),
        new("platform-owner/invoices/index", "/platform-owner/invoices/", "/platform-owner/invoices/index.html", "~/Views/PlatformOwner/Invoices.cshtml", "en", "ltr", null, "sp-owner sp-refined", "invoices", null),
        new("platform-owner/login/index", "/platform-owner/login/", "/platform-owner/login/index.html", "~/Views/PlatformOwner/Login.cshtml", "en", "ltr", null, "auth-body spg-body spw-body sp-refined", "login", null),
        new("platform-owner/profile/index", "/platform-owner/profile/", "/platform-owner/profile/index.html", "~/Views/PlatformOwner/Profile.cshtml", "en", "ltr", null, "sp-owner sp-refined", "profile", null),
        new("platform-owner/quotes/index", "/platform-owner/quotes/", "/platform-owner/quotes/index.html", "~/Views/PlatformOwner/Quotes.cshtml", "en", "ltr", null, "sp-owner sp-refined", "quotes", null),
        new("platform-owner/reports/index", "/platform-owner/reports/", "/platform-owner/reports/index.html", "~/Views/PlatformOwner/Reports.cshtml", "en", "ltr", null, "sp-owner sp-refined", "reports", null),
        new("platform-owner/requests/index", "/platform-owner/requests/", "/platform-owner/requests/index.html", "~/Views/PlatformOwner/Requests.cshtml", "en", "ltr", null, "sp-owner sp-refined", "requests", null),
        new("platform-owner/subscriptions/index", "/platform-owner/subscriptions/", "/platform-owner/subscriptions/index.html", "~/Views/PlatformOwner/Subscriptions.cshtml", "en", "ltr", null, "sp-owner sp-refined", "subscriptions", null),
        new("pricing/index", "/pricing/", "/pricing/index.html", "~/Views/Public/Pricing.cshtml", "en", "ltr", null, "public-page sp-refined", null, null),
        new("request-demo/index", "/request-demo/", "/request-demo/index.html", "~/Views/Public/RequestDemo.cshtml", "en", "ltr", null, "public-page sp-refined", null, null),
        new("resources/approval-tracking/index", "/resources/approval-tracking/", "/resources/approval-tracking/index.html", "~/Views/Public/Resources/ApprovalTracking.cshtml", "en", null, null, "public-page sp-refined", null, null),
        new("resources/risk-assessment/index", "/resources/risk-assessment/", "/resources/risk-assessment/index.html", "~/Views/Public/Resources/RiskAssessment.cshtml", "en", null, null, "public-page sp-refined", null, null),
        new("resources/safety-review/index", "/resources/safety-review/", "/resources/safety-review/index.html", "~/Views/Public/Resources/SafetyReview.cshtml", "en", null, null, "public-page sp-refined", null, null),
        new("roles/index", "/roles/", "/roles/index.html", "~/Views/Public/Roles.cshtml", "en", "ltr", null, "public-page sp-refined", null, null),
        new("safety/controlled-resume/index", "/safety/controlled-resume/", "/safety/controlled-resume/index.html", "~/Views/Safety/ControlledResume.cshtml", "en", null, null, "sp-app-body sp-refined", null, null),
        new("safety/assistant/index", "/safety/assistant/", "/safety/assistant/index.html", "~/Views/Shared/AssistantPage.cshtml", "en", null, null, "safety-dashboard-body sp-refined", null, null),
        new("safety/dashboard/index", "/safety/dashboard/", "/safety/dashboard/index.html", "~/Views/Safety/Dashboard.cshtml", "en", null, null, "safety-dashboard-body sp-refined", null, null),
        new("safety/history/index", "/safety/history/", "/safety/history/index.html", "~/Views/Safety/History.cshtml", "en", null, null, "safety-history-body sp-refined", null, null),
        new("safety/notifications/index", "/safety/notifications/", "/safety/notifications/index.html", "~/Views/Safety/Notifications.cshtml", "en", null, null, "safety-notifications-body sp-refined", null, null),
        new("safety/permit-details/index", "/safety/permit-details/", "/safety/permit-details/index.html", "~/Views/Safety/PermitDetails.cshtml", "en", null, null, "permit-body sp-refined", null, null),
        new("safety/profile/index", "/safety/profile/", "/safety/profile/index.html", "~/Views/Safety/Profile.cshtml", "en", null, null, "profile-body sp-refined", null, null),
        new("safety/review-permit/index", "/safety/review-permit/", "/safety/review-permit/index.html", "~/Views/Safety/ReviewPermit.cshtml", "en", null, null, "safety-review-body sp-refined", null, null),
        new("safety/review-queue/index", "/safety/review-queue/", "/safety/review-queue/index.html", "~/Views/Safety/ReviewQueue.cshtml", "en", null, null, "safety-queue-body sp-refined", null, null),
        new("safety/risk-command-center/index", "/safety/risk-command-center/", "/safety/risk-command-center/index.html", "~/Views/Safety/RiskCommandCenter.cshtml", "en", null, null, "sp-app-body sp-refined", null, null),
        new("safety/risk-overview/index", "/safety/risk-overview/", "/safety/risk-overview/index.html", "~/Views/Safety/RiskOverview.cshtml", "en", null, null, "risk-body sp-refined", null, null),
        new("supervisor/active-supervision/index", "/supervisor/active-supervision/", "/supervisor/active-supervision/index.html", "~/Views/Supervisor/ActiveSupervision.cshtml", "en", null, null, "active-body sp-refined", null, null),
        new("supervisor/assignments/index", "/supervisor/assignments/", "/supervisor/assignments/index.html", "~/Views/Supervisor/Assignments.cshtml", "en", null, null, "active-body sp-refined", null, null),
        new("supervisor/assistant/index", "/supervisor/assistant/", "/supervisor/assistant/index.html", "~/Views/Shared/AssistantPage.cshtml", "en", null, null, "supervisor-body sp-refined", null, null),
        new("supervisor/dashboard/index", "/supervisor/dashboard/", "/supervisor/dashboard/index.html", "~/Views/Supervisor/Dashboard.cshtml", "en", null, null, "supervisor-body sp-refined", null, null),
        new("supervisor/history/index", "/supervisor/history/", "/supervisor/history/index.html", "~/Views/Supervisor/History.cshtml", "en", null, null, "history-body sp-refined", null, null),
        new("supervisor/notifications/index", "/supervisor/notifications/", "/supervisor/notifications/index.html", "~/Views/Supervisor/Notifications.cshtml", "en", null, null, "notifications-body sp-refined", null, null),
        new("supervisor/permit-details/index", "/supervisor/permit-details/", "/supervisor/permit-details/index.html", "~/Views/Supervisor/PermitDetails.cshtml", "en", null, null, "permit-body sp-refined", null, null),
        new("supervisor/profile/index", "/supervisor/profile/", "/supervisor/profile/index.html", "~/Views/Supervisor/Profile.cshtml", "en", null, null, "profile-body sp-refined", null, null),
        new("supervisor/review-permit/index", "/supervisor/review-permit/", "/supervisor/review-permit/index.html", "~/Views/Supervisor/ReviewPermit.cshtml", "en", null, null, "review-body sp-refined", null, null),
        new("supervisor/review-queue/index", "/supervisor/review-queue/", "/supervisor/review-queue/index.html", "~/Views/Supervisor/ReviewQueue.cshtml", "en", null, null, "queue-body sp-refined", null, null),
        new("worker/approval-tracking/index", "/worker/approval-tracking/", "/worker/approval-tracking/index.html", "~/Views/Worker/ApprovalTracking.cshtml", "en", null, null, "tracking-body sp-refined sp-worker-cycle", null, null),
        new("worker/create-permit/basic-info/index", "/worker/create-permit/basic-info/", "/worker/create-permit/basic-info/index.html", "~/Views/Worker/CreatePermit/BasicInfo.cshtml", "en", null, null, "wizard-body sp-refined sp-worker-cycle", null, null),
        new("worker/create-permit/review-submit/index", "/worker/create-permit/review-submit/", "/worker/create-permit/review-submit/index.html", "~/Views/Worker/CreatePermit/ReviewSubmit.cshtml", "en", null, null, "review-body sp-refined sp-worker-cycle", null, null),
        new("worker/create-permit/risk-assessment/index", "/worker/create-permit/risk-assessment/", "/worker/create-permit/risk-assessment/index.html", "~/Views/Worker/CreatePermit/RiskAssessment.cshtml", "en", null, null, "risk-body sp-refined sp-worker-cycle", null, null),
        new("worker/create-permit/safety-checklist/index", "/worker/create-permit/safety-checklist/", "/worker/create-permit/safety-checklist/index.html", "~/Views/Worker/CreatePermit/SafetyChecklist.cshtml", "en", null, null, "checklist-body sp-refined sp-worker-cycle", null, null),
        new("worker/assistant/index", "/worker/assistant/", "/worker/assistant/index.html", "~/Views/Shared/AssistantPage.cshtml", "en", null, null, "worker-body sp-refined sp-worker-cycle", null, null),
        new("worker/dashboard/index", "/worker/dashboard/", "/worker/dashboard/index.html", "~/Views/Worker/Dashboard.cshtml", "en", null, null, "worker-body sp-refined sp-worker-cycle", null, null),
        new("worker/notifications/index", "/worker/notifications/", "/worker/notifications/index.html", "~/Views/Worker/Notifications.cshtml", "en", null, null, "notifications-body sp-refined sp-worker-cycle", null, null),
        new("worker/permit-details/index", "/worker/permit-details/", "/worker/permit-details/index.html", "~/Views/Worker/PermitDetails.cshtml", "en", null, null, "details-body sp-refined sp-worker-cycle", null, null),
        new("worker/permits/index", "/worker/permits/", "/worker/permits/index.html", "~/Views/Worker/Permits.cshtml", "en", null, null, "permits-body sp-refined sp-worker-cycle", null, null),
        new("worker/profile/index", "/worker/profile/", "/worker/profile/index.html", "~/Views/Worker/Profile.cshtml", "en", null, null, "profile-body sp-refined sp-worker-cycle", null, null),
        new("worker/safety-guidance/index", "/worker/safety-guidance/", "/worker/safety-guidance/index.html", "~/Views/Worker/SafetyGuidance.cshtml", "en", null, null, "worker-body sp-refined guidance-page sp-worker-cycle", null, null),
        new("worker/tasks/index", "/worker/tasks/", "/worker/tasks/index.html", "~/Views/Worker/Tasks.cshtml", "en", null, null, "active-body sp-refined sp-worker-cycle", null, null),
    ]);
    private static readonly IReadOnlyDictionary<string, PageDefinition> ByKey = All.ToDictionary(p => p.Key, StringComparer.Ordinal);
    public static PageDefinition Get(string key) => ByKey[key];

    /// <summary>Retains the directory URL needed by existing relative script, stylesheet and navigation links.</summary>
    public static IApplicationBuilder UseMvcPageCanonicalUrls(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        var path = context.Request.Path.Value ?? "/";
        if ((HttpMethods.IsGet(context.Request.Method) || HttpMethods.IsHead(context.Request.Method)) &&
            !path.EndsWith('/') && All.Any(p => p.Route.EndsWith('/') && p.Route.TrimEnd('/') == path))
        {
            context.Response.Redirect(context.Request.PathBase + path + "/" + context.Request.QueryString, permanent: true);
            return;
        }
        await next();
    });
}
