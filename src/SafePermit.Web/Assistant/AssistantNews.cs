using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// "What's new?": what was recorded lately in the permits, tasks and safety records this account may read, newest first, without the model.
/// The last day is told; when nothing happened in it, the last seven days are, and the answer says so. Only kinds and counts go in the
/// sentence; the permits and titles are on cards. Who did it and written reasons are not read here.
/// </summary>
public sealed partial class AssistantNews(SafePermitDbContext db, AccessContext access)
{
    private const int Days = 7;
    private const int Max = 10;

    // In the order they are told: what stopped or went wrong comes first.
    private enum Kind
    {
        Stopped, Incident, Returned, Rejected, ResumeRequested, Expired, Cancelled, Action, TaskReturned, Submitted, Reviewed, Approved, Activated, Resumed,
        Report, Closed, Created, TaskWaiting, TaskReleased, TaskCreated, Message,
    }

    private sealed record Item(Kind Kind, DateTime At, string Key);

    public static string Marker(string language) => language == "ar" ? "آخر الأخبار" : "Latest news";

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"^((و)?(ال)?(اخبار|تحديثات|مستجدات)|news|updates)$")]
    private static partial Regex NewsWord();

    // "Jadeed" and "update" alone also belong to adding and editing, so they count only in these forms.
    [GeneratedRegex(@"(^| )(شو|ايش|ماذا|ما|هل|في|فيه|عندك|كل|اي|اخر) (.* )?(ال)?جديد( |$)|(^| )(في|اي|اخر) (ال)?تحديث( |$)|(^| )(شو|ايش|ماذا) (اللي |الذي )?(صار|حدث|جري)( |$)|(^| )شو فاتني( |$)" +
        @"|\bwhat( s| is|s) new\b|\b(anything|everything) new\b|\bwhat (has )?happened\b|\bwhat did i miss\b|\bcatch me up\b|\bthe latest$|\b(any|latest|last) update\b")]
    private static partial Regex NewsPhrase();

    [GeneratedRegex(@"اسبوع|\bweek(ly)?\b|\b7\b")]
    private static partial Regex Week();

    // Everything the question may say beside the news itself (normalized spelling).
    private static readonly HashSet<string> Filler = [.. ("اعطني اعطيني عطني هات بدي اريد ابغي ممكن لو سمحت طلع طلعلي جيب جيبلي ورجيني وريني فرجيني اعرض اعرضلي احكيلي خبرني قلي قولي " +
        "لي لنا شو ايش ماذا ما هو هي هل في فيه عندك عندنا كل كلشي اشي شي شيء اي او و اخر اللي الذي صار حدث جري فاتني جديد الجديد جديده الجديده تحديث التحديث عن علي معنا هلا هسا الان " +
        "اليوم من امبارح هذا هاد هالاسبوع الاسبوع اسبوع خلال 7 ايام 24 ساعه الموقع بالموقع النظام بالنظام الشغل بالشغل " +
        "التصاريح تصاريح المهام give show tell bring get me i want need a an the my our of for on in is there any anything everything all what s whats has have " +
        "happened did miss catch up new latest last recent update today now since yesterday this week 24 hours days or and please can could you with about permits tasks").Split(' ')];

    /// <summary>The whole question has to be about this: a word for news or one of the phrases, and nothing but filler beside it.</summary>
    public static bool Asks(string question)
    {
        var words = Word().Matches(ArabicText.Normalize(question)).Select(m => m.Value).ToList();
        return words.Count is > 0 and <= 12 && words.All(w => Filler.Contains(w) || NewsWord().IsMatch(w))
            && (words.Any(NewsWord().IsMatch) || NewsPhrase().IsMatch(string.Join(' ', words)));
    }

    private static string Utc(DateTime at) => DateTime.SpecifyKind(at, DateTimeKind.Utc).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);

    public async Task<AssistantAnswer> AnswerAsync(string question, string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } permits)
            return new("OK", T("The news covers company permits, tasks and safety records, and your account does not read them.",
                "الأخبار تغطي تصاريح الشركة ومهامها وسجلات السلامة، وهي ليست من صلاحيات حسابك."), [], []);

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var now = DateTime.UtcNow;
        var week = now.AddDays(-Days);
        var items = new List<Item>();
        var cards = new Dictionary<string, AssistantRecord>();

        // Permits: every dated step inside the week.
        var stops = await db.PermitSuspensions.AsNoTracking().Where(s => (s.SuspendedAt >= week || s.ResumedAt >= week) && permits.Any(p => p.Id == s.PermitId))
            .Select(s => new { s.PermitId, s.SuspendedAt, s.ResumedAt }).ToListAsync(cancel);
        var requests = await db.PermitResumeRequests.AsNoTracking().Where(r => r.RequestedAt >= week && permits.Any(p => p.Id == r.PermitId))
            .Select(r => new { r.PermitId, r.RequestedAt }).ToListAsync(cancel);
        var decisions = await db.PermitApprovals.AsNoTracking().Where(a => a.DecidedAt >= week && permits.Any(p => p.Id == a.PermitId))
            .Select(a => new { a.PermitId, a.Decision, a.StepOrder, At = a.DecidedAt!.Value }).ToListAsync(cancel);
        var reports = await db.PermitCompletionReports.AsNoTracking().Where(r => r.SubmittedAt >= week && permits.Any(p => p.Id == r.PermitId))
            .Select(r => new { r.PermitId, r.SubmittedAt }).ToListAsync(cancel);
        var rows = await permits.Where(p => p.CreatedAt >= week || p.SubmittedAt >= week || p.ApprovedAt >= week || p.ActualStartAt >= week || p.ClosedAt >= week
                || p.ExpiredAt >= week || (p.Status == PermitStatus.Cancelled && p.UpdatedAt >= week)
                || db.PermitSuspensions.Any(s => s.PermitId == p.Id && (s.SuspendedAt >= week || s.ResumedAt >= week))
                || db.PermitResumeRequests.Any(r => r.PermitId == p.Id && r.RequestedAt >= week)
                || db.PermitApprovals.Any(a => a.PermitId == p.Id && a.DecidedAt >= week)
                || db.PermitCompletionReports.Any(r => r.PermitId == p.Id && r.SubmittedAt >= week))
            .Select(p => new { p.Id, p.PermitNumber, p.Title, p.Status, p.RequestedById, p.SupervisorId, p.CreatedAt, p.SubmittedAt, p.ApprovedAt, p.ActualStartAt, p.ClosedAt, p.ExpiredAt, p.UpdatedAt })
            .ToListAsync(cancel);
        var isYours = AssistantRecords.Yours(userId, supervisor, admin, safety).Compile();

        void Add(Kind kind, DateTime? at, string key) { if (at >= week) items.Add(new(kind, at.Value, key)); }
        foreach (var p in rows)
        {
            Add(Kind.Created, p.CreatedAt, p.Id);
            Add(Kind.Submitted, p.SubmittedAt, p.Id);
            Add(Kind.Approved, p.ApprovedAt, p.Id);
            Add(Kind.Activated, p.ActualStartAt, p.Id);
            Add(Kind.Closed, p.ClosedAt, p.Id);
            Add(Kind.Expired, p.ExpiredAt, p.Id);
            // A cancelled permit is not changed again, so its last change is the cancellation.
            if (p.Status == PermitStatus.Cancelled) Add(Kind.Cancelled, p.UpdatedAt, p.Id);
            var mine = isYours(new Permit { Status = p.Status, RequestedById = p.RequestedById, SupervisorId = p.SupervisorId });
            cards[p.Id] = new("permit", p.PermitNumber, p.Title, AssistantRecords.Status(p.Status, ar), AssistantRecords.Next(p.Status, ar),
                AssistantRecords.PermitUrl(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, userId, supervisor, admin, safety), mine);
        }
        foreach (var s in stops) { Add(Kind.Stopped, s.SuspendedAt, s.PermitId); Add(Kind.Resumed, s.ResumedAt, s.PermitId); }
        foreach (var r in requests) Add(Kind.ResumeRequested, r.RequestedAt, r.PermitId);
        foreach (var r in reports) Add(Kind.Report, r.SubmittedAt, r.PermitId);
        foreach (var a in decisions)
        {
            if (a.Decision == "RETURNED") Add(Kind.Returned, a.At, a.PermitId);
            else if (a.Decision == "REJECTED") Add(Kind.Rejected, a.At, a.PermitId);
            // The last step is the final approval, which the permit itself dates.
            else if (a.Decision == "APPROVED" && a.StepOrder < 3) Add(Kind.Reviewed, a.At, a.PermitId);
        }

        // Tasks: a supervisor's own, those released to a worker, and those waiting for a safety officer.
        if (await RecordScope.OwnTasksAsync(db, access, userId, cancel) is { } own)
        {
            var tasks = await own.Where(t => t.CreatedAt >= week || t.ReleasedAt >= week || (t.Stage == "RETURNED" && t.UpdatedAt >= week))
                .Select(t => new { t.Id, t.Title, t.Stage, t.SupervisorId, t.CreatedAt, t.ReleasedAt, t.UpdatedAt }).ToListAsync(cancel);
            foreach (var t in tasks)
            {
                var supervised = supervisor && t.SupervisorId == userId;
                if (supervised) Add(Kind.TaskCreated, t.CreatedAt, t.Id);
                if (supervised && t.Stage == "RETURNED") Add(Kind.TaskReturned, t.UpdatedAt, t.Id);
                Add(Kind.TaskReleased, t.ReleasedAt, t.Id);
                cards[t.Id] = TaskCard(t.Title, t.Stage, supervised, supervised ? "/supervisor/assignments/" : "/worker/tasks/");
            }
        }
        if (await RecordScope.SafetyQueueAsync(db, access, userId, cancel) is { } queue)
            foreach (var t in await queue.Where(t => t.UpdatedAt >= week).Select(t => new { t.Id, t.Title, t.Stage, t.UpdatedAt }).ToListAsync(cancel))
            {
                Add(Kind.TaskWaiting, t.UpdatedAt, t.Id);
                cards[t.Id] = TaskCard(t.Title, t.Stage, false, "/safety/review-queue/");
            }

        // Incidents and corrective actions: by the same rule as the early warnings.
        if (await AssistantOversight.ForAsync(db, access, userId, cancel) is { } oversight)
        {
            var all = oversight.Sites is null;
            var overseen = oversight.Sites?.ToList() ?? [];
            var incidents = await (from i in db.Incidents.AsNoTracking()
                                   join site in db.Sites on i.SiteId equals site.Id
                                   where i.CreatedAt >= week && (all || overseen.Contains(i.SiteId)
                                       || (supervisor && permits.Any(p => p.Id == i.PermitId && p.SupervisorId == userId)))
                                   select new { i.Id, i.Title, i.CreatedAt, i.ClosedAt, Site = site.Name }).ToListAsync(cancel);
            foreach (var i in incidents)
            {
                Add(Kind.Incident, i.CreatedAt, i.Id);
                cards[i.Id] = new("incident", T("Incident", "حادث"), i.Title, i.Site, i.ClosedAt is null ? T("Open", "مفتوح") : T("Closed", "مغلق"),
                    admin ? "/admin/reports/" : safety ? "/safety/risk-command-center/#incidents" : "/supervisor/history/");
            }
            if (oversight.Officer)
                foreach (var a in await db.CorrectiveActions.AsNoTracking().Where(a => a.CreatedAt >= week && (all || overseen.Contains(a.SiteId!)))
                    .Select(a => new { a.Id, Title = a.Title ?? a.Description, a.CreatedAt, a.DueDate }).ToListAsync(cancel))
                {
                    Add(Kind.Action, a.CreatedAt, a.Id);
                    cards[a.Id] = new("action", T("Corrective action", "إجراء تصحيحي"), a.Title, T("New", "جديد"),
                        T("due ", "الموعد ") + AssistantReports.Isolated(a.DueDate).Replace("-", "-\u2060"), admin ? "/admin/reports/" : "/safety/risk-command-center/#actions");
                }
        }

        // The messages page is a company administrator's. What a message says stays there.
        if (admin)
            foreach (var m in await db.ContactMessages.AsNoTracking().Where(m => m.CreatedAt >= week && m.ReadAt == null).Select(m => new { m.Id, m.CreatedAt }).ToListAsync(cancel))
            {
                Add(Kind.Message, m.CreatedAt, m.Id);
                cards[m.Id] = new("message", T("Message", "رسالة"), T("Unread message", "رسالة غير مقروءة"), T("Unread", "غير مقروءة"), T("Read it", "اقرأها"), "/admin/messages/");
            }

        AssistantRecord TaskCard(string title, string stage, bool supervised, string url) =>
            new("task", T("Task", "مهمة"), title, AssistantRecords.Stage(stage, ar), AssistantRecords.StageNext(stage, supervised, ar), url);

        var waiting = await permits.CountAsync(AssistantRecords.Yours(userId, supervisor, admin, safety), cancel);
        var tail = "\n\n" + AssistantGreeting.Waiting(waiting, ar);
        var day = items.Where(i => i.At >= now.AddDays(-1)).ToList();
        var whole = Week().IsMatch(ArabicText.Normalize(question));
        var told = whole || day.Count == 0 ? items : day;
        if (told.Count == 0)
            return new("OK", T($"{Marker("en")}: nothing new is recorded in the last {Days} days, of what you can see.", $"{Marker("ar")}: لم يُسجَّل جديد في آخر {Days} أيام، ضمن ما يظهر لك.") + tail, [], []);

        var text = whole ? T($"{Marker("en")} of the last {Days} days, of what you can see:", $"{Marker("ar")} في آخر {Days} أيام، ضمن ما يظهر لك:")
            : day.Count > 0 ? T($"{Marker("en")} of the last 24 hours, of what you can see:", $"{Marker("ar")} في آخر 24 ساعة، ضمن ما يظهر لك:")
            : T($"{Marker("en")}: nothing new in the last 24 hours. In the last {Days} days, of what you can see:", $"{Marker("ar")}: لا جديد في آخر 24 ساعة. في آخر {Days} أيام، ضمن ما يظهر لك:");
        text += string.Concat(told.GroupBy(i => i.Kind).OrderBy(g => g.Key).Select(g => "\n• " + Name(g.Key) + ": " + g.Count().ToString(CultureInfo.InvariantCulture)));

        var newest = told.GroupBy(i => i.Key).OrderByDescending(g => g.Max(i => i.At)).ToList();
        if (newest.Count > Max) text += "\n\n" + T($"The cards show the newest {Max} of {newest.Count}.", $"البطاقات تعرض أحدث {Max} من {newest.Count}.");
        return new("OK", text + tail, [], [.. newest.Take(Max).Select(g => cards[g.Key] with
        {
            Events = [.. g.OrderByDescending(i => i.At).Select(i => new RecordEvent(Name(i.Kind), null, Utc(i.At)))],
        })]);

        string Name(Kind kind) => kind switch
        {
            Kind.Stopped => T("Work stopped", "إيقاف عمل"),
            Kind.Incident => T("Incident or near miss", "حادث أو شبه حادث"),
            Kind.Returned => T("Returned for correction", "إرجاع للتصحيح"),
            Kind.Rejected => T("Rejected", "رفض"),
            Kind.ResumeRequested => T("Resume requested", "طلب استئناف"),
            Kind.Expired => T("Time ran out", "انتهاء وقت التصريح"),
            Kind.Cancelled => T("Cancelled", "إلغاء"),
            Kind.Action => T("New corrective action", "إجراء تصحيحي جديد"),
            Kind.TaskReturned => T("Task returned", "إرجاع مهمة"),
            Kind.Submitted => T("Sent for review", "إرسال للمراجعة"),
            Kind.Reviewed => T("Passed a review step", "موافقة في مرحلة مراجعة"),
            Kind.Approved => T("Final approval", "اعتماد نهائي"),
            Kind.Activated => T("Activated", "تفعيل"),
            Kind.Resumed => T("Resume approved", "موافقة على الاستئناف"),
            Kind.Report => T("Final report sent", "إرسال تقرير نهائي"),
            Kind.Closed => T("Closed", "إغلاق"),
            Kind.Created => T("New permit", "تصريح جديد"),
            Kind.TaskWaiting => T("Task waiting for a recommendation", "مهمة تنتظر توصية السلامة"),
            Kind.TaskReleased => T("Task released", "تحرير مهمة للعمال"),
            Kind.TaskCreated => T("New task", "مهمة جديدة"),
            _ => T("Unread message", "رسالة غير مقروءة"),
        };
    }
}
