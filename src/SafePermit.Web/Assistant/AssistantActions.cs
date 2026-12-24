using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

public sealed record AssistantOption(string Value, string Label);

/// <summary>One value of a prepared operation. <c>Shown</c> is how it reads to the person when that differs from what is sent.</summary>
public sealed record AssistantField(string Name, string Label, string Value, string? Shown = null, string Input = "text", IReadOnlyList<AssistantOption>? Options = null);

/// <summary><c>confirm</c>: the panel posts to <c>Url</c> when the person presses. <c>prefill</c>: the page at <c>Url</c> fills <c>Form</c> and the person saves there. <c>link</c>: it only opens <c>Url</c>, when pressed. <c>open</c>: the page that was asked for by name; the panel goes there. <c>choose</c>: one of the pages that may have been meant.</summary>
public sealed record AssistantAction(string Kind, string Title, string Button, string Url, string? Form = null, IReadOnlyList<AssistantField>? Fields = null);

/// <summary>Which administrative endpoints would accept this account, decided by their own policies.</summary>
public sealed record ActionAccess(bool Sites, bool PermitTypes, bool Users)
{
    public static readonly ActionAccess None = new(false, false, false);
}

/// <summary>
/// Prepares an operation for the person to carry out. It writes nothing and has no endpoint or permission of its own: every card ends in the
/// ordinary page or request, which checks the account again.
/// </summary>
public sealed class AssistantActions(SafePermitDbContext db, AccessContext access, OrganizationProvider organizations)
{
    public async Task<AssistantAnswer> PrepareAsync(AssistantCommand command, string question, string language, string userId,
        IReadOnlySet<string> roles, ActionAccess allowed, AssistantFound found, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        AssistantAnswer Say(string text, params AssistantAction[] actions) => new("OK", text, [], [], null, actions);
        AssistantAnswer Denied() => Say(T("That operation is not one your account may carry out.", "هذه العملية ليست من صلاحيات حسابك."));
        AssistantField Field(string name, string en, string arabic, string value, string? shown = null) => new(name, T(en, arabic), value, shown);
        AssistantAction Prefill(string form, string url, string title, IReadOnlyList<AssistantField> fields) =>
            new("prefill", title, T("Open the filled form", "افتح النموذج معبّأً"), url, form, fields);
        string Check(string extra) => T("I open the form filled with what you said. Check it, complete it and save it yourself. ",
            "أفتح لك النموذج معبّأً بما ذكرته. راجعه وأكمله ثم احفظه بنفسك. ") + extra;

        // Lists are the installation company's only, as the sites and permit-type endpoints give them.
        var company = (await organizations.FindAsync(cancel))?.Id;

        switch (command.Op)
        {
            case AssistantOp.Stop or AssistantOp.Decision:
                var text = command.Op == AssistantOp.Stop
                    ? T("I cannot stop work for you. If there is danger now, stop on the spot and tell the supervisor at once, then record Stop-Work on the permit's page.",
                        "لا أوقف العمل بنفسي. إن كان هناك خطر الآن فأوقف العمل في مكانه وأبلغ المشرف فورًا، ثم سجّل «إيقاف العمل» من صفحة التصريح.")
                    : roles.Overlaps([RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.SystemAdmin])
                        ? T("I do not approve, activate, close or resume. If the permit is at your step, you take the decision yourself on its page.",
                            "أنا لا أعتمد ولا أفعّل ولا أغلق ولا أستأنف. إذا كان التصريح في مرحلتك فالقرار لك، وتتخذه بنفسك من صفحته.")
                        : T("Your account does not take this decision, and neither do I. The Supervisor, Safety Officer and Admin decide on permits; you can follow the status on the permit's page.",
                            "هذا القرار ليس من صلاحيات حسابك ولا من صلاحياتي. المشرف ومسؤول السلامة والمسؤول الإداري هم من يقررون في التصاريح، ويمكنك متابعة الحالة من صفحة التصريح.");
                var page = found.Records.FirstOrDefault(r => r.Kind == "permit" && r.Url is not null && r.Number == AssistantRecords.NumberIn(question))?.Url
                    ?? (roles.Contains(RoleKeys.Worker) ? "/worker/permits/" : roles.Contains(RoleKeys.Supervisor) ? "/supervisor/review-queue/"
                        : roles.Contains(RoleKeys.SafetyOfficer) ? "/safety/review-queue/"
                        : roles.Contains(RoleKeys.Admin) || roles.Contains(RoleKeys.SystemAdmin) ? "/admin/pending-permits/" : null);
                // The stop form is on the worker's own active permit; the reason and the press stay with the worker.
                var stoppable = command.Op == AssistantOp.Stop && roles.Contains(RoleKeys.Worker)
                    ? await db.Permits.AsNoTracking().Where(p => p.RequestedById == userId && p.Status == PermitStatus.Active)
                        .OrderByDescending(p => p.CreatedAt).Take(5).Select(p => new { p.Id, p.PermitNumber, p.Title }).ToListAsync(cancel)
                    : [];
                return new("OK", text, page is null ? [] : [new(T("Open the permits", "افتح صفحة التصاريح"), page)], found.Records, null,
                    [.. stoppable.Select(p => new AssistantAction("link", p.PermitNumber + " — " + p.Title, T("Open the stop form", "افتح نموذج الإيقاف"),
                        "/worker/permit-details/?id=" + Uri.EscapeDataString(p.Id)))]);

            case AssistantOp.Site:
                if (!allowed.Sites) return Denied();
                return Say(T("I prepared a new site. Check it, complete what is empty and press the button. Nothing is added before you do.",
                        "جهّزت بطاقة موقع جديد. راجعها وأكمل الفارغ ثم اضغط الزر. لا يُضاف شيء قبل ضغطك."),
                    new AssistantAction("confirm", T("New site", "موقع جديد"), T("Confirm and add", "تأكيد وإضافة"), "/api/sites", null,
                        [Field("name", "Name", "الاسم", command.Name(160)), Field("code", "Code", "الرمز", command.Code)]));

            case AssistantOp.Area:
                if (!allowed.Sites) return Denied();
                var sites = await db.Sites.AsNoTracking().Where(s => s.OrganizationId == company && s.Status == "ACTIVE").OrderBy(s => s.Name).Select(s => new { s.Id, s.Name, s.Code }).ToListAsync(cancel);
                var under = command.Named(sites, s => s.Name, s => s.Code);
                return Say(T("I prepared a new work area. Check it, complete what is empty and press the button. Nothing is added before you do.",
                        "جهّزت بطاقة منطقة عمل جديدة. راجعها وأكمل الفارغ ثم اضغط الزر. لا يُضاف شيء قبل ضغطك."),
                    new AssistantAction("confirm", T("New work area", "منطقة عمل جديدة"), T("Confirm and add", "تأكيد وإضافة"), "/api/sites/{siteId}/areas", null,
                    [
                        new("siteId", T("Site", "الموقع"), under?.Id ?? "", under?.Name, "select", [.. sites.Select(s => new AssistantOption(s.Id, s.Name))]),
                        Field("name", "Name", "الاسم", command.Name(160)), Field("code", "Code", "الرمز", command.Code),
                    ]));

            case AssistantOp.PermitType:
                if (!allowed.PermitTypes) return Denied();
                return Say(Check(T("Control level and validity are yours to choose.", "مستوى التحكم ومدة الصلاحية تختارها أنت.")),
                    Prefill("permitType", "/admin/permit-types/", T("New permit type", "نوع تصريح جديد"),
                    [
                        Field("permitTypeName", "Name", "الاسم", command.Name(70)), Field("permitTypeCode", "Code", "الرمز", command.Code),
                        Field("permitTypeDescription", "Description", "الوصف", command.Description(1000)),
                    ]));

            case AssistantOp.User:
                if (!allowed.Users) return Denied();
                return Say(Check(T("The role, status and password are yours to choose.", "الدور والحالة وكلمة المرور تختارها أنت.")),
                    Prefill("user", "/admin/users/", T("New user", "مستخدم جديد"),
                    [
                        Field("fullName", "Full name", "الاسم الكامل", command.Name(80)), Field("employeeId", "Employee ID", "الرقم الوظيفي", command.EmployeeId),
                        Field("userEmail", "Email", "البريد", command.Email), Field("userPhone", "Phone", "الهاتف", command.Phone),
                        Field("userDepartment", "Department", "القسم", command.Department),
                    ]));

            case AssistantOp.Task:
                // The same scope POST /api/tasks checks: null is every site, empty is none.
                var scope = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel);
                if (scope is { Count: 0 }) return Denied();
                return Say(Check(T("The hazards and their controls are yours to write.", "المخاطر وإجراءات التحكم تكتبها أنت.")),
                    Prefill("task", "/supervisor/assignments/#taskEditorTitle", T("New task", "مهمة جديدة"), await TaskFieldsAsync(command, question, ar, company, scope, cancel)));

            case AssistantOp.Permit:
                if (!roles.Contains(RoleKeys.Worker)) return Denied();
                var own = await RecordScope.OwnTasksAsync(db, access, userId, cancel);
                var now = DateTime.UtcNow;
                var ready = own is null || !await access.HasPermissionAsync(userId, PermissionKeys.PermitCreate, false, cancel) ? []
                    : await own.Where(t => t.Stage == "RELEASED" && t.PlannedEndAt > now && db.TaskWorkers.Any(w => w.TaskId == t.Id && w.WorkerId == userId)
                            && db.PermitTypes.Any(type => type.Id == t.PermitTypeId && type.OrganizationId == t.OrganizationId && type.IsActive)
                            && !db.Permits.Any(p => p.TaskId == t.Id && p.RequestedById == userId && !PermitStatus.Finished.Contains(p.Status)))
                        .OrderByDescending(t => t.CreatedAt).Take(5).Select(t => new { t.Id, t.Title }).ToListAsync(cancel);
                if (ready.Count == 0)
                    return Say(T("You have no released task without a permit. A task appears here after your supervisor releases it.",
                        "لا توجد لديك مهمة محررة بلا تصريح. تظهر المهمة هنا بعد أن يحررها المشرف."));
                var chosen = ready.Where(t => command.Contains(t.Title)).ToList();
                return Say(T("Start the permit from the task. The risk scores and checklist answers are yours.", "ابدأ التصريح من المهمة. درجات الخطر وإجابات القائمة تملؤها أنت."),
                    [.. (chosen.Count > 0 ? chosen : ready).Select(t => new AssistantAction("link", t.Title, T("Prepare my permit", "تجهيز تصريحي"),
                        "/worker/create-permit/basic-info/?task=" + Uri.EscapeDataString(t.Id)))]);

            default:
                return Denied();
        }
    }

    private async Task<List<AssistantField>> TaskFieldsAsync(AssistantCommand command, string question, bool ar, string? company, IReadOnlySet<string>? scope,
        CancellationToken cancel)
    {
        string T(string en, string arabic) => ar ? arabic : en;
        var sites = (await db.Sites.AsNoTracking().Where(s => s.OrganizationId == company && s.Status == "ACTIVE").Select(s => new { s.Id, s.Name, s.Code }).ToListAsync(cancel))
            .Where(s => scope is null || scope.Contains(s.Id)).ToList();
        var site = command.Named(sites, s => s.Name, s => s.Code);
        var siteIds = sites.Select(s => s.Id).ToList();
        var areas = await db.WorkAreas.AsNoTracking().Where(a => a.Status == "ACTIVE" && siteIds.Contains(a.SiteId)).Select(a => new { a.Id, a.SiteId, a.Name, a.Code }).ToListAsync(cancel);
        var area = command.Named(areas.Where(a => site is null || a.SiteId == site.Id), a => a.Name, a => a.Code);
        if (area is not null) site ??= sites.First(s => s.Id == area.SiteId);
        var types = await db.PermitTypes.AsNoTracking().Where(t => t.OrganizationId == company && t.IsActive).Select(t => new { t.Id, t.Name, t.Code }).ToListAsync(cancel);
        var type = command.WorkType(types, t => t.Name, t => t.Code);
        var (offset, date) = command.Day();
        var day = offset?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "";
        var dayShown = offset switch { 0 => T("Today", "اليوم"), 1 => T("Tomorrow", "غدًا"), 2 => T("The day after tomorrow", "بعد غد"), _ => null };
        var (from, to) = command.Times();
        var title = command.Name(80);
        return
        [
            new("title", T("Task", "المهمة"), title), new("permitType", T("Work type", "نوع العمل"), type?.Id ?? "", type?.Name),
            new("siteId", T("Site", "الموقع"), site?.Id ?? "", site?.Name), new("areaId", T("Work area", "منطقة العمل"), area?.Id ?? "", area?.Name),
            new("startDay", T("Day", "اليوم"), day, dayShown), new("startDate", T("Date", "التاريخ"), date),
            new("startTime", T("From", "من"), from), new("endTime", T("To", "إلى"), to),
            new("description", T("Scope", "نطاق العمل"), command.Description(500)),
            // For the page to tick a worker it finds named here in full; never shown.
            new("mentioned", "", question),
        ];
    }
}
