using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// "My records" for the assistant: read through <see cref="RecordScope"/>, so it shows nothing the account's own lists would not. Only the
/// number (permits), title, status and next step are read; descriptions, people and safety evidence are not. The server words status and
/// next step, and the page shows them as they are beside whatever the model writes.
/// </summary>
public sealed partial class AssistantRecords(SafePermitDbContext db, AccessContext access)
{
    private const int MaxPermits = 6;
    private const int MaxTasks = 4;

    [GeneratedRegex(@"تصاريحي|تصريحي|مهامي|مهمتي|ينتظر|تنتظر|بانتظار|عندي|(وين|اين) (صار|وصل)|حاله (ال)?(تصريح|مهمه)|\bmy (permits?|tasks?)\b|\bwaiting\b|\bpending\b|\bstatus of\b")]
    private static partial Regex Personal();

    [GeneratedRegex(@"\b[A-Za-z]{2,6}-[0-9A-Za-z-]*\d\b")]
    private static partial Regex Number();

    [GeneratedRegex(@"(ينتظر|تنتظر)(ني| مني| (مراجعتي|موافقتي|قراري|اعتمادي|توصيتي))|بانتظار(ي| (مراجعتي|موافقتي|قراري|اعتمادي|توصيتي))|مطلوب مني|\bwaiting (for|on) (me\b|my )|\bpending (for me\b|my )|\bneeds? my\b")]
    private static partial Regex WaitingForMe();

    [GeneratedRegex(@"مهم|مهام|\btasks?\b")]
    private static partial Regex AboutTasks();

    public static bool AsksWhatIsWaiting(string question) => WaitingForMe().IsMatch(ArabicText.Normalize(question));

    public async Task<IReadOnlyList<AssistantRecord>> ForAsync(string userId, string question, string language, CancellationToken cancel)
    {
        var number = Number().Match(question) is { Success: true } m ? m.Value.ToUpperInvariant() : null;
        var asked = ArabicText.Normalize(question);
        var waiting = WaitingForMe().IsMatch(asked);
        if (number is null && !waiting && !Personal().IsMatch(asked)) return [];
        var ar = language == "ar";
        var found = new List<AssistantRecord>();

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };

        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is { } permits)
        {
            string[] finished = [PermitStatus.Closed, PermitStatus.Cancelled, PermitStatus.Expired, PermitStatus.Rejected];
            // What this account has to act on comes first, then the other live permits, newest first. A permit asked for by number is shown whatever its state.
            var rows = await permits
                .Where(p => p.PermitNumber == number || !finished.Contains(p.Status))
                .OrderByDescending(p => p.PermitNumber == number)
                .ThenByDescending(p => (p.RequestedById == userId && (p.Status == PermitStatus.Draft || p.Status == PermitStatus.Returned))
                                       || (supervisor && p.SupervisorId == userId && p.Status == PermitStatus.PendingSupervisor)
                                       || (safety && p.Status == PermitStatus.PendingSafety)
                                       || (admin && (p.Status == PermitStatus.PendingAdmin || p.Status == PermitStatus.Approved)))
                .ThenByDescending(p => p.CreatedAt)
                .Take(MaxPermits)
                .Select(p => new { p.Id, p.PermitNumber, p.Title, p.Status, p.SupervisorId, p.RequestedById })
                .ToListAsync(cancel);
            foreach (var p in rows)
            {
                var url = p.RequestedById == userId ? "/worker/permit-details/?id=" + p.Id
                    : supervisor && p.SupervisorId == userId ? (p.Status == PermitStatus.PendingSupervisor ? "/supervisor/review-permit/?id=" : "/supervisor/permit-details/?id=") + p.Id
                    : admin ? "/admin/review-permit/?id=" + p.Id
                    : safety ? (p.Status == PermitStatus.PendingSafety ? "/safety/review-permit/?id=" : "/safety/permit-details/?id=") + p.Id
                    : null;
                var yours = (p.RequestedById == userId && (p.Status == PermitStatus.Draft || p.Status == PermitStatus.Returned))
                            || (supervisor && p.SupervisorId == userId && p.Status == PermitStatus.PendingSupervisor)
                            || (safety && p.Status == PermitStatus.PendingSafety)
                            || (admin && (p.Status == PermitStatus.PendingAdmin || p.Status == PermitStatus.Approved));
                found.Add(new("permit", p.PermitNumber, p.Title, Status(p.Status, ar), Next(p.Status, ar), url, yours));
            }
        }

        if (waiting || AboutTasks().IsMatch(asked))
        {
            if (await RecordScope.OwnTasksAsync(db, access, userId, cancel) is { } own)
            {
                // A released task waits for a named worker only until they have their own permit for it.
                await AddTasksAsync(own, supervisor ? "/supervisor/assignments/" : "/worker/tasks/", supervisor, own.Where(t =>
                    (supervisor && t.SupervisorId == userId && (t.Stage == "RECOMMENDED" || t.Stage == "RETURNED"))
                    || (t.Stage == "RELEASED" && db.TaskWorkers.Any(w => w.TaskId == t.Id && w.WorkerId == userId)
                        && !db.Permits.Any(p => p.TaskId == t.Id && p.RequestedById == userId && p.Status != PermitStatus.Cancelled && p.Status != PermitStatus.Rejected))));
            }
            if (await RecordScope.SafetyQueueAsync(db, access, userId, cancel) is { } queue)
                await AddTasksAsync(queue, "/safety/review-queue/", false, queue);
        }
        return found;

        async Task AddTasksAsync(IQueryable<WorkTask> tasks, string url, bool asSupervisor, IQueryable<WorkTask> yours)
        {
            var mine = await yours.OrderByDescending(t => t.CreatedAt).Take(MaxTasks).Select(t => t.Id).ToListAsync(cancel);
            var shown = waiting ? tasks.Where(t => mine.Contains(t.Id)) : tasks;
            var rows = await shown.OrderByDescending(t => t.CreatedAt).Take(MaxTasks).Select(t => new { t.Id, t.Title, t.Stage }).ToListAsync(cancel);
            found.AddRange(rows.Select(t => new AssistantRecord("task", ar ? "مهمة" : "Task", t.Title, Stage(t.Stage, ar), StageNext(t.Stage, asSupervisor, ar), url, mine.Contains(t.Id))));
        }
    }

    private static string Status(string status, bool ar) => status switch
    {
        PermitStatus.Draft => ar ? "مسودة" : "Draft",
        PermitStatus.PendingSupervisor => ar ? "بانتظار مراجعة المشرف" : "Pending supervisor review",
        PermitStatus.PendingSafety => ar ? "بانتظار مراجعة السلامة" : "Pending safety review",
        PermitStatus.PendingAdmin => ar ? "بانتظار اعتماد الإداري" : "Pending admin approval",
        PermitStatus.Approved => ar ? "معتمد وغير مفعّل" : "Approved, not active",
        PermitStatus.Active => ar ? "نشط" : "Active",
        PermitStatus.Returned => ar ? "معاد للتصحيح" : "Returned for correction",
        PermitStatus.Rejected => ar ? "مرفوض" : "Rejected",
        PermitStatus.Stopped => ar ? "متوقف" : "Stopped",
        PermitStatus.Expired => ar ? "منتهي" : "Expired",
        PermitStatus.Closed => ar ? "مغلق" : "Closed",
        PermitStatus.Cancelled => ar ? "ملغى" : "Cancelled",
        _ => ar ? "حالة غير معروفة" : "Unknown",
    };

    private static string Next(string status, bool ar) => status switch
    {
        PermitStatus.Draft => ar ? "يكمله العامل ويرسله" : "The worker completes and submits it",
        PermitStatus.PendingSupervisor => ar ? "قرار المشرف" : "Supervisor's decision",
        PermitStatus.PendingSafety => ar ? "قرار مسؤول السلامة" : "Safety officer's decision",
        PermitStatus.PendingAdmin => ar ? "قرار الإداري" : "Administrator's decision",
        PermitStatus.Approved => ar ? "تفعيل الإداري، ولا عمل قبله" : "Activation by an administrator; no work before it",
        PermitStatus.Active => ar ? "العمل ضمن الوقت المحدد ثم التقرير النهائي" : "Work within the time window, then the final report",
        PermitStatus.Returned => ar ? "يصححه العامل ويعيد إرساله" : "The worker corrects and resubmits it",
        PermitStatus.Stopped => ar ? "إغلاق الحالة ثم طلب استئناف وقرار السلامة" : "Close the case, then a resume request and a safety decision",
        _ => ar ? "لا يوجد عمل على هذا التصريح" : "No further work on this permit",
    };

    private static string Stage(string stage, bool ar) => stage switch
    {
        "AWAITING_SAFETY" => ar ? "بانتظار توصية السلامة" : "Awaiting safety recommendation",
        "RECOMMENDED" => ar ? "موصى بها" : "Recommended",
        "RETURNED" => ar ? "معادة للمشرف" : "Returned to the supervisor",
        "RELEASED" => ar ? "محررة للعمال" : "Released to workers",
        _ => stage,
    };

    private static string StageNext(string stage, bool supervisor, bool ar) => stage switch
    {
        "AWAITING_SAFETY" => ar ? "توصية مسؤول السلامة" : "The safety officer's recommendation",
        "RECOMMENDED" => ar ? "يحررها المشرف" : "The supervisor releases it",
        "RETURNED" => ar ? "يصححها المشرف ويعيد إرسالها" : "The supervisor corrects and resends it",
        "RELEASED" => supervisor ? (ar ? "يعدّ العمال تصاريحهم" : "Workers prepare their permits") : (ar ? "أعدّ تصريحك إن لم تكن أعددته" : "Prepare your permit if you have not yet"),
        _ => "",
    };
}
