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
/// The week in one answer, from the records without the model: what happened in the last seven days to the permits this account may read,
/// which are past their planned start or stopped, and what waits for this account. Only counts go in the sentence; the permits are on cards.
/// Zero is said as "nothing is recorded", never as all clear.
/// </summary>
public sealed partial class AssistantSummary(SafePermitDbContext db, AccessContext access, AssistantRecords records)
{
    private const int Days = 7;
    private const int Max = 5;
    private static readonly string[] NotStarted =
        [PermitStatus.Draft, PermitStatus.Returned, PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved];

    public static string Marker(string language) => language == "ar" ? "ملخص آخر 7 أيام" : "Summary of the last 7 days";

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"^((و)?(ال)?(ملخص|موجز|خلاصه|حصيله)|لخص|لخصلي|summary|summarise|summarize|digest|recap|briefing)$")]
    private static partial Regex SummaryWord();

    [GeneratedRegex(@"(^| )(ال)?تقرير (ال)?اسبوعي( |$)|\bweekly report\b")]
    private static partial Regex WeeklyReport();

    [GeneratedRegex(@"(^| )(شو|ايش|ماذا) (اللي |الذي )?(صار|حدث|جري) .*اسبوع|\bwhat (has )?happened\b.*\bweek\b")]
    private static partial Regex HappenedThisWeek();

    // Everything the question may say beside the summary itself (normalized spelling).
    private static readonly HashSet<string> Filler = [.. ("اعطني اعطيني عطني هات بدي اريد ابغي ممكن لو سمحت طلع طلعلي جيب جيبلي ورجيني وريني فرجيني اعرض " +
        "لي لنا اعمل اعملي اعمللي سوي سويلي شو ايش ماذا ما هو هي كان اللي الذي صار حدث جري و عن في علي خلال تاع تبع هذا هاد اخر " +
        "اسبوع الاسبوع هالاسبوع للاسبوع الاسبوعي اسبوعي الماضي الفايت 7 سبعه ايام تقرير التقرير " +
        "تصاريحي تصاريح التصاريح مهامي المهام شغلي الشغل العمل الاعمال " +
        "give show get me i want need a an the my our of for on in during this past last week weekly s please can could you would " +
        "what has happened permits tasks work report days").Split(' ')];

    /// <summary>
    /// The whole question has to be about this: a summary word, a weekly report or what happened this week, and nothing but filler beside it.
    /// A summary of one permit, a completion summary and a report to download keep their own paths.
    /// </summary>
    public static bool Asks(string question)
    {
        var words = Word().Matches(ArabicText.Normalize(question)).Select(m => m.Value).ToList();
        if (words.Count is 0 or > 10 || !words.All(w => Filler.Contains(w) || SummaryWord().IsMatch(w))) return false;
        var text = string.Join(' ', words);
        return words.Any(SummaryWord().IsMatch) || WeeklyReport().IsMatch(text) || HappenedThisWeek().IsMatch(text);
    }

    private sealed record Row(string Id, string PermitNumber, string Title, string Status, string RequestedById, string? SupervisorId,
        DateTime PlannedStartAt, DateTime? ActualStartAt);

    private static IQueryable<Row> Rows(IQueryable<Permit> permits) => permits.Take(Max)
        .Select(p => new Row(p.Id, p.PermitNumber, p.Title, p.Status, p.RequestedById, p.SupervisorId, p.PlannedStartAt, p.ActualStartAt));

    private static string Utc(DateTime at) => DateTime.SpecifyKind(at, DateTimeKind.Utc).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);

    public async Task<AssistantAnswer> AnswerAsync(string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } permits)
            return new("OK", T("The summary covers company permits and tasks, and your account does not read them.",
                "الملخص يغطي تصاريح الشركة ومهامها، وهي ليست من صلاحيات حسابك."), [], []);

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var now = DateTime.UtcNow;
        var since = now.AddDays(-Days);

        var approvals = db.PermitApprovals.AsNoTracking().Where(a => a.DecidedAt >= since && permits.Any(p => p.Id == a.PermitId));
        Task<int> Decided(string decision) => approvals.Where(a => a.Decision == decision).Select(a => a.PermitId).Distinct().CountAsync(cancel);
        var done = new List<(string Label, int Count)>
        {
            (T("Created", "أُنشئت"), await permits.CountAsync(p => p.CreatedAt >= since, cancel)),
            (T("Sent for review", "أُرسلت"), await permits.CountAsync(p => p.SubmittedAt >= since, cancel)),
            (T("Approved", "اعتُمدت"), await permits.CountAsync(p => p.ApprovedAt >= since, cancel)),
            (T("Activated", "فُعّلت"), await permits.CountAsync(p => p.ActualStartAt >= since, cancel)),
            (T("Closed", "أُغلقت"), await permits.CountAsync(p => p.ClosedAt >= since, cancel)),
            (T("Expired", "انتهى وقتها"), await permits.CountAsync(p => p.ExpiredAt >= since, cancel)),
            (T("Returned for correction", "أُعيدت للتصحيح"), await Decided("RETURNED")),
            (T("Rejected", "رُفضت"), await Decided("REJECTED")),
            (T("Stopped", "أُوقفت"), await db.PermitSuspensions.AsNoTracking().Where(s => s.SuspendedAt >= since && permits.Any(p => p.Id == s.PermitId))
                .Select(s => s.PermitId).Distinct().CountAsync(cancel)),
        };

        var yours = AssistantRecords.Yours(userId, supervisor, admin, safety);
        var waiting = permits.Where(yours);
        var late = permits.Where(p => p.ActualStartAt == null && p.PlannedStartAt < now && NotStarted.Contains(p.Status));
        var stopped = permits.Where(p => p.Status == PermitStatus.Stopped);
        var waitingCount = await waiting.CountAsync(cancel);
        var lateCount = await late.CountAsync(cancel);
        var stoppedCount = await stopped.CountAsync(cancel);
        var tasks = (await records.ForAsync(userId, "what is waiting for me", language, cancel)).Records.Where(r => r.Kind == "task" && r.WaitingForYou).ToList();

        var shown = (await Rows(waiting.OrderBy(p => p.PlannedStartAt)).ToListAsync(cancel))
            .Concat(await Rows(late.OrderBy(p => p.PlannedStartAt)).ToListAsync(cancel))
            .Concat(await Rows(stopped.OrderByDescending(p => p.UpdatedAt)).ToListAsync(cancel))
            .DistinctBy(p => p.Id).ToList();
        var ids = shown.Where(p => p.Status == PermitStatus.Stopped).Select(p => p.Id).ToList();
        var stops = await db.PermitSuspensions.AsNoTracking().Where(s => ids.Contains(s.PermitId) && s.ResumedAt == null)
            .Select(s => new { s.PermitId, s.SuspendedAt }).ToListAsync(cancel);
        var isYours = yours.Compile();

        var cards = shown.Select(p =>
        {
            var mine = isYours(new Permit { Status = p.Status, RequestedById = p.RequestedById, SupervisorId = p.SupervisorId });
            var events = new List<RecordEvent>();
            if (mine) events.Add(new(T("Waiting for you", "ينتظرك"), null, null));
            if (p.ActualStartAt == null && p.PlannedStartAt < now && NotStarted.Contains(p.Status))
                events.Add(new(T("Planned start passed", "مضى موعد البدء"), null, Utc(p.PlannedStartAt)));
            if (p.Status == PermitStatus.Stopped)
                events.Add(new(T("Stopped", "موقوف"), null, stops.Where(s => s.PermitId == p.Id).Select(s => Utc(s.SuspendedAt)).LastOrDefault()));
            return new AssistantRecord("permit", p.PermitNumber, p.Title, AssistantRecords.Status(p.Status, ar), AssistantRecords.Next(p.Status, ar),
                AssistantRecords.PermitUrl(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, userId, supervisor, admin, safety), mine, null, events);
        }).Concat(tasks.Select(t => t with { Events = [new(T("Waiting for you", "ينتظرك"), null, null)] })).ToList();

        var from = DateOnly.FromDateTime(since);
        var to = DateOnly.FromDateTime(now);
        var text = T(string.Create(CultureInfo.InvariantCulture, $"{Marker("en")} ({from:yyyy-MM-dd} to {to:yyyy-MM-dd}), of what you can see."),
            $"{Marker("ar")} (من {Whole(from)} إلى {Whole(to)})، ضمن ما يظهر لك.");

        text += done.Any(d => d.Count > 0)
            ? "\n\n" + T("In those days:", "ما تم خلالها:") + Lines(done)
            : "\n\n" + T("No permit activity is recorded in those days.", "لم يُسجَّل أي نشاط على التصاريح خلالها.");
        text += lateCount + stoppedCount > 0
            ? "\n\n" + T("Behind now:", "المتأخر الآن:") + Lines([
                (T("Past the planned start and not activated", "مضى موعد بدئها ولم تُفعَّل"), lateCount), (T("Stopped now", "موقوفة الآن"), stoppedCount)])
            : "\n\n" + T("No permit is recorded as past its planned start or stopped.", "لم يُسجَّل تصريح مضى موعد بدئه أو موقوف.");
        // The task cards are capped, so a full list is said as "or more".
        var taskCount = tasks.Count.ToString(CultureInfo.InvariantCulture) + (tasks.Count >= AssistantRecords.MaxTasks ? T(" or more", " أو أكثر") : "");
        text += waitingCount + tasks.Count > 0
            ? "\n\n" + T("Waiting for you:", "ينتظرك:")
                + (waitingCount > 0 ? "\n• " + T("Permits waiting for you", "تصاريح تنتظرك") + ": " + waitingCount.ToString(CultureInfo.InvariantCulture) : "")
                + (tasks.Count > 0 ? "\n• " + T("Tasks waiting for you", "مهام تنتظرك") + ": " + taskCount : "")
            : "\n\n" + T("Nothing in the records is waiting for you.", "لا يوجد في السجلات ما ينتظرك.");
        if (waitingCount > Max || lateCount > Max || stoppedCount > Max)
            text += "\n\n" + T($"The cards show up to {Max} of each.", $"البطاقات تعرض حتى {Max} من كل نوع.");
        return new("OK", text, [], cards);

        // A word joiner after each hyphen, or a narrow panel breaks a date in two.
        static string Whole(DateOnly day) => AssistantReports.Isolated(day).Replace("-", "-\u2060");

        static string Lines(IEnumerable<(string Label, int Count)> counts) =>
            string.Concat(counts.Where(c => c.Count > 0).Select(c => "\n• " + c.Label + ": " + c.Count.ToString(CultureInfo.InvariantCulture)));
    }
}
