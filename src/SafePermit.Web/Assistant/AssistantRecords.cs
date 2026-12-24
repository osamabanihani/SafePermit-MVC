using System.Linq.Expressions;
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
/// number (permits), title, status and next step are read, and for a returned or rejected permit the reviewer's reason, which the page shows
/// and the model is never given. Descriptions, people and safety evidence are not read here (who decided what is <see cref="AssistantMonitor"/>'s,
/// and never reaches the model either). The server words status and next step, and the page shows them as they are beside whatever the model writes.
/// </summary>
public enum RecordIntent { None, Status, Count, Reason }

/// <summary>See the type above.</summary>
public sealed partial class AssistantRecords(SafePermitDbContext db, AccessContext access)
{
    private const int MaxPermits = 6;
    internal const int MaxTasks = 4;

    [GeneratedRegex(@"تصاريحي|تصريحي|مهامي|مهمتي|ينتظر|تنتظر|بانتظار|عندي|(وين|اين) (صار|وصل)|حاله (ال)?(تصريح|مهمه)|\bmy (permits?|tasks?)\b|\bwaiting\b|\bpending\b|\bstatus of\b")]
    private static partial Regex Personal();

    [GeneratedRegex(@"\b[A-Za-z]{2,6}-[0-9A-Za-z-]*\d\b")]
    private static partial Regex Number();

    [GeneratedRegex(@"(ينتظر|تنتظر)(ني| مني| (مراجعتي|موافقتي|قراري|اعتمادي|توصيتي))|بانتظار(ي| (مراجعتي|موافقتي|قراري|اعتمادي|توصيتي))|مطلوب مني|\bwaiting (for|on) (me\b|my )|\bpending (for me\b|my )|\bneeds? my\b")]
    private static partial Regex WaitingForMe();

    [GeneratedRegex(@"مهم|مهام|\btasks?\b")]
    private static partial Regex AboutTasks();

    [GeneratedRegex(@"(ليش|لماذا|سبب|\bwhy\b).{0,40}(رجع|ارجع|اعيد|اعاد|معاد|رفض|انرفض|return|reject|sent back)")]
    private static partial Regex WhySentBack();

    [GeneratedRegex(@"(كم|عدد) (عندي |لي )?(تصريح|تصاريح)|\bhow many( of my)? permits\b")]
    private static partial Regex HowMany();

    [GeneratedRegex(@"(وين|اين) (صار |وصل |اصبح )?(تصريحي|تصاريحي)|(تصريحي|تصاريحي) (وين|اين)|حاله (تصريحي|تصاريحي)|شو صار (ب|في |مع |ع )?(تصريحي|تصاريحي)|\bwhere (is|are) my permits?\b|\bstatus of my permits?\b|^(اعرض |ورجيني |show )?(تصاريحي|my permits)\W*$")]
    private static partial Regex WhereAreThey();

    [GeneratedRegex(@"حاله|وين|اين|وصل|\bstatus\b|\bwhere\b")]
    private static partial Regex StatusWord();

    public static string? NumberIn(string question) => Number().Match(question) is { Success: true } m ? m.Value.ToUpperInvariant() : null;

    /// <summary>A question the records answer by themselves.</summary>
    public static RecordIntent Intent(string question)
    {
        var asked = ArabicText.Normalize(question);
        var aboutPermit = NumberIn(question) is not null || asked.Contains("تصريح", StringComparison.Ordinal) || asked.Contains("تصاريح", StringComparison.Ordinal) || asked.Contains("permit", StringComparison.Ordinal);
        if (aboutPermit && WhySentBack().IsMatch(asked)) return RecordIntent.Reason;
        if (HowMany().IsMatch(asked)) return RecordIntent.Count;
        if (WhereAreThey().IsMatch(asked) || (NumberIn(question) is not null && StatusWord().IsMatch(asked))) return RecordIntent.Status;
        return RecordIntent.None;
    }

    /// <summary>The permits this account has to act on: one rule for "what is waiting for me", the order of the cards and the weekly summary.</summary>
    internal static Expression<Func<Permit, bool>> Yours(string userId, bool supervisor, bool admin, bool safety) => p =>
        (p.RequestedById == userId && (p.Status == PermitStatus.Draft || p.Status == PermitStatus.Returned))
        || (supervisor && p.SupervisorId == userId && p.Status == PermitStatus.PendingSupervisor)
        || (safety && p.Status == PermitStatus.PendingSafety)
        || (admin && (p.Status == PermitStatus.PendingAdmin || p.Status == PermitStatus.Approved));

    public static bool AsksWhatIsWaiting(string question) => WaitingForMe().IsMatch(ArabicText.Normalize(question));

    public async Task<AssistantFound> ForAsync(string userId, string question, string language, CancellationToken cancel)
    {
        var number = NumberIn(question);
        var intent = Intent(question);
        var asked = ArabicText.Normalize(question);
        var waiting = WaitingForMe().IsMatch(asked);
        if (number is null && !waiting && intent == RecordIntent.None && !Personal().IsMatch(asked)) return new([], null);
        var ar = language == "ar";
        var found = new List<AssistantRecord>();
        List<(string Status, int Count)>? totals = null;
        var whySentBack = intent == RecordIntent.Reason;

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };

        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is { } permits)
        {
            string[] finished = [PermitStatus.Closed, PermitStatus.Cancelled, PermitStatus.Expired, PermitStatus.Rejected];
            var isYours = Yours(userId, supervisor, admin, safety).Compile();
            // What this account has to act on comes first, then the other live permits, newest first. A permit asked for by number is shown whatever its state.
            var rows = await permits
                .Where(p => p.PermitNumber == number || !finished.Contains(p.Status) || (whySentBack && p.Status == PermitStatus.Rejected))
                .OrderByDescending(p => p.PermitNumber == number)
                .ThenByDescending(Yours(userId, supervisor, admin, safety))
                .ThenByDescending(p => p.CreatedAt)
                .Take(MaxPermits)
                .Select(p => new { p.Id, p.PermitNumber, p.Title, p.Status, p.SupervisorId, p.RequestedById })
                .ToListAsync(cancel);
            var byStatus = await permits.Where(p => !finished.Contains(p.Status)).GroupBy(p => p.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(cancel);
            totals = [.. byStatus.OrderBy(g => g.Key).Select(g => (Status(g.Key, ar), g.Count))];
            var sentBack = rows.Where(p => p.Status == PermitStatus.Returned || p.Status == PermitStatus.Rejected).Select(p => p.Id).ToList();
            var decisions = sentBack.Count == 0 ? [] : await db.PermitApprovals.AsNoTracking()
                .Where(a => sentBack.Contains(a.PermitId) && (a.Decision == "RETURNED" || a.Decision == "REJECTED"))
                .OrderByDescending(a => a.DecidedAt).Select(a => new { a.PermitId, a.Comments, a.RejectionReason }).ToListAsync(cancel);
            foreach (var p in rows)
            {
                string? reason = null;
                if (sentBack.Contains(p.Id))
                {
                    var last = decisions.FirstOrDefault(d => d.PermitId == p.Id);
                    var written = string.IsNullOrWhiteSpace(last?.RejectionReason) ? last?.Comments : last.RejectionReason;
                    reason = string.IsNullOrWhiteSpace(written) ? (ar ? "لم يُكتب سبب" : "No reason was written") : written.Length > 500 ? written[..500] + "…" : written;
                }
                var url = PermitUrl(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, userId, supervisor, admin, safety);
                var yours = isYours(new Permit { Status = p.Status, RequestedById = p.RequestedById, SupervisorId = p.SupervisorId });
                found.Add(new("permit", p.PermitNumber, p.Title, Status(p.Status, ar), Next(p.Status, ar), url, yours, reason));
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
        return new(found, totals);

        async Task AddTasksAsync(IQueryable<WorkTask> tasks, string url, bool asSupervisor, IQueryable<WorkTask> yours)
        {
            var mine = await yours.OrderByDescending(t => t.CreatedAt).Take(MaxTasks).Select(t => t.Id).ToListAsync(cancel);
            var shown = waiting ? tasks.Where(t => mine.Contains(t.Id)) : tasks;
            var rows = await shown.OrderByDescending(t => t.CreatedAt).Take(MaxTasks).Select(t => new { t.Id, t.Title, t.Stage }).ToListAsync(cancel);
            found.AddRange(rows.Select(t => new AssistantRecord("task", ar ? "مهمة" : "Task", t.Title, Stage(t.Stage, ar), StageNext(t.Stage, asSupervisor, ar), url, mine.Contains(t.Id))));
        }
    }

    /// <summary>The page where this account reads that permit. Pages know a permit by its number, not its database id.</summary>
    internal static string? PermitUrl(string number, string status, string requestedById, string? supervisorId, string userId, bool supervisor, bool admin, bool safety) =>
        requestedById == userId ? "/worker/permit-details/?id=" + number
        : supervisor && supervisorId == userId ? (status == PermitStatus.PendingSupervisor ? "/supervisor/review-permit/?id=" : "/supervisor/permit-details/?id=") + number
        : admin ? "/admin/review-permit/?id=" + number
        : safety ? (status == PermitStatus.PendingSafety ? "/safety/review-permit/?id=" : "/safety/permit-details/?id=") + number
        : null;

    internal static string Status(string status, bool ar) => status switch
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

    internal static string Next(string status, bool ar) => status switch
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

    internal static string Stage(string stage, bool ar) => stage switch
    {
        "AWAITING_SAFETY" => ar ? "بانتظار توصية السلامة" : "Awaiting safety recommendation",
        "RECOMMENDED" => ar ? "موصى بها" : "Recommended",
        "RETURNED" => ar ? "معادة للمشرف" : "Returned to the supervisor",
        "RELEASED" => ar ? "محررة للعمال" : "Released to workers",
        _ => stage,
    };

    internal static string StageNext(string stage, bool supervisor, bool ar) => stage switch
    {
        "AWAITING_SAFETY" => ar ? "توصية مسؤول السلامة" : "The safety officer's recommendation",
        "RECOMMENDED" => ar ? "يحررها المشرف" : "The supervisor releases it",
        "RETURNED" => ar ? "يصححها المشرف ويعيد إرسالها" : "The supervisor corrects and resends it",
        "RELEASED" => supervisor ? (ar ? "يعدّ العمال تصاريحهم" : "Workers prepare their permits") : (ar ? "أعدّ تصريحك إن لم تكن أعددته" : "Prepare your permit if you have not yet"),
        _ => "",
    };
}
