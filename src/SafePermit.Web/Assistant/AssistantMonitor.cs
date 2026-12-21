using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

public enum MonitorIntent { None, Stopped, Ending, Decisions }

/// <summary><c>Hours</c> is the window of "ending soon"; <c>When</c> asks for the end time itself, however far off.</summary>
public sealed record MonitorQuestion(MonitorIntent Intent, int Hours = 4, bool When = false);

/// <summary>One dated step of a permit's record. <c>At</c> is UTC, and the page shows it in the reader's own time.</summary>
public sealed record RecordEvent(string Label, string? By, string? At, string? Note = null, string? Url = null);

/// <summary>
/// Monitoring and audit questions, answered from the records without the model. It reads through <see cref="RecordScope"/> and names only
/// people the permit's own pages name to the same account; who activated or closed is kept, stricter than the permit page on purpose, for a company administrator.
/// Names and written reasons go on the cards only, never into the assistant's sentence.
/// </summary>
public sealed partial class AssistantMonitor(SafePermitDbContext db, AccessContext access)
{
    private const int Max = 10;
    private const RegexOptions Options = RegexOptions.CultureInvariant;
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(1);
    private static readonly string[] Finished = [PermitStatus.Closed, PermitStatus.Cancelled, PermitStatus.Expired, PermitStatus.Rejected];

    private static bool Says(string text, string pattern) => Regex.IsMatch(text, pattern, Options, Limit);

    public static MonitorQuestion Read(string question)
    {
        var text = string.Concat(ArabicText.Normalize(question).Select(c => c is >= '\u0660' and <= '\u0669' ? (char)('0' + c - '\u0660') : c)).Trim();
        var none = new MonitorQuestion(MonitorIntent.None);
        // Questions about how the system works, and about tasks and reports, are not questions of record about permits.
        if (Says(text, @"كيف|معني|يعني|شو (بصير|يصير|اعمل|اسوي)|ماذا (يحدث|افعل)|ايش بصير|الفرق|what (happens|does|do|should)|how (do|can|to|is|are)\b|difference")) return none;
        if (Says(text, @"مهمه|مهمتي|مهام|تقرير|تقارير|\btasks?\b|\breports?\b")) return none;

        var numbered = AssistantRecords.NumberIn(question) is not null;
        var mine = Says(text, @"تصريحي|تصاريحي|\bmy permits?\b");
        var about = numbered || Says(text, @"تصريح|تصاريح|شغل|عمل|\bpermits?\b|\bwork\b");

        // Past tense only: "مين بيوافق" and "who approves" ask how the process works.
        const string did = @"(^|\s)(و)?(وافق|وافقوا|اعتمد|رفض|رجع|ارجع|فعل|وقف|اوقف|وقفوا|اوقفوا|سكر|اغلق|استانف|قرر|راجع|لغي|الغي)(\s|$|؟|\?)|\b(approved|rejected|returned|activated|stopped|closed|resumed|decided|reviewed|cancell?ed)\b";
        var who = Says(text, @"(^|\s)(و)?(مين|من (اللي|الذي|يلي|قام)|من (وافق|اعتمد|رفض|فعل|وقف|اوقف|اغلق|سكر))(\s|$)|\bwho\b");
        var when = Says(text, @"(^|\s)(و)?متي (تم |رح )?(اعتماد|تفعيل|ايقاف|اغلاق|رفض|انوافق|انعمد|تفعل|توقف|وقف|تسكر|اغلق|وافق|اعتمد|فعل)|\bwhen (was|did)\b");
        var trail = Says(text, @"(سجل|تاريخ) (قرارات )?(ال)?تصريح|\b(history|decisions) (of|on|for)\b.*\bpermit\b");
        var whyStopped = Says(text, @"(ليش|لماذا|سبب|\bwhy\b).*(موقوف|متوقف|وقف|stopped)");
        if ((who && Says(text, did) && about) || ((when || trail || whyStopped) && (numbered || mine))) return new(MonitorIntent.Decisions);

        var thing = numbered || Says(text, @"تصريح|تصاريح|\bpermits?\b|(شو|ايش) (اللي|الي|يلي)");
        var ends = Says(text, @"بينتهي|تنتهي|ينتهي|ينتهوا|بتخلص|بيخلص|تخلص|يخلص|قارب|علي وشك|\bexpir\w*|\bending\b|\bends?\b");
        var whenEnds = Says(text, @"(^|\s)متي (رح )?(بينتهي|ينتهي|تنتهي|بتنتهي|بيخلص|يخلص|بتخلص)|\bwhen (does|do|will|is)\b.*(expir|\bend)");
        var window = Says(text, @"قريب|اليوم|خلال|بعد (شوي|ساعه|ساعتين)|هلا|\b(soon|today|tonight|within|about to)\b|\bin the next\b");
        if (ends && thing && (window || whenEnds)) return new(MonitorIntent.Ending, Window(text), whenEnds);

        if (numbered || Says(text, @"ليش|لماذا|متي|\bwhy\b|\bwhen\b")) return none;
        const string noun = @"(ال)?(تصاريحي|تصريحي|تصاريح|تصريح|اعمال|عمل|شغل)|permits?|work";
        const string state = @"(ال)?(موقوف|متوقف)\S*|(ال)?موقفه|stopped|on hold";
        var stopped = Says(text, @"(^|\s)(كم|عدد|شو|ايش|ما هي|ما|اعرض|ورجيني|وريني|فرجيني|هات|في|هل في|عندي|اي|list|show|which|how many|any)\s+((هي|هم|في|عندي|كل|لي|عدد|هناك|me|the|all|my|of|are there|are)\s+)*(" + noun + @")\s+((هي|are|is)\s+)?(" + state + ")")
            || Says(text, @"\b(list|show( me)?|any|how many|which)\s+((the|all|my)\s+)?(stopped|on hold)\s+(permits?|work)\b")
            || Says(text, @"^(ال)?(تصاريحي|تصاريح|اعمال) (ال)?(موقوف|متوقف)\S*\s*[؟?]?$|^(stopped|on hold) (permits|work)\W*$")
            || Says(text, @"(^|\s)(شو|ايش) (ال)(موقوف|متوقف)");
        return stopped ? new(MonitorIntent.Stopped) : none;
    }

    private static int Window(string text)
    {
        var asked = Regex.Match(text, @"(خلال|\bwithin\b|\bnext\b)\s*(?<n>\d{1,3})\s*(ساعه|ساعات|hours?)", Options, Limit);
        if (asked.Success) return Math.Clamp(int.Parse(asked.Groups["n"].Value, CultureInfo.InvariantCulture), 1, 168);
        if (Says(text, @"ساعتين")) return 2;
        if (Says(text, @"(خلال|بعد) ساعه|\b(within an|in the next) hour\b")) return 1;
        if (Says(text, @"اليوم|\b(today|tonight)\b")) return 24;
        return Says(text, @"بكرا|بكره|غدا|\btomorrow\b") ? 48 : 4;
    }

    private sealed record Row(string Id, string PermitNumber, string Title, string Status, string RequestedById, string? SupervisorId, DateTime PlannedEndAt,
        int ReviewCycle, DateTime? ActualStartAt, string? IssuedById, DateTime? ClosedAt, string? ClosedById, DateTime? ExpiredAt, DateTime UpdatedAt);

    private static IQueryable<Row> Rows(IQueryable<Permit> permits) => permits.Select(p => new Row(p.Id, p.PermitNumber, p.Title, p.Status, p.RequestedById,
        p.SupervisorId, p.PlannedEndAt, p.ReviewCycle, p.ActualStartAt, p.IssuedById, p.ClosedAt, p.ClosedById, p.ExpiredAt, p.UpdatedAt));

    private static string Utc(DateTime at) => DateTime.SpecifyKind(at, DateTimeKind.Utc).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);

    public async Task<AssistantAnswer> AnswerAsync(MonitorQuestion asked, string question, string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } permits)
            return new("OK", T("Company permits are not something your account reads.", "تصاريح الشركة ليست من صلاحيات حسابك."), [], []);

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var worker = await access.SiteScopeAsync(userId, RoleKeys.Worker, cancel) is not { Count: 0 };

        AssistantRecord Card(Row p, IReadOnlyList<RecordEvent>? events = null) => new("permit", p.PermitNumber, p.Title, AssistantRecords.Status(p.Status, ar),
            AssistantRecords.Next(p.Status, ar), AssistantRecords.PermitUrl(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, userId, supervisor, admin, safety), false, null, events);
        AssistantAnswer Say(string text, IReadOnlyList<AssistantRecord> cards, string? page = null) =>
            new("OK", text, page is null ? [] : [new(T("Open the list", "افتح القائمة"), page)], cards);

        if (asked.Intent == MonitorIntent.Stopped)
        {
            var query = permits.Where(p => p.Status == PermitStatus.Stopped);
            var total = await query.CountAsync(cancel);
            var rows = await Rows(query.OrderByDescending(p => p.UpdatedAt).Take(Max)).ToListAsync(cancel);
            var open = await StopsAsync(rows.Select(r => r.Id).ToList(), cancel);
            var cards = rows.Select(p => Card(p, [.. open.Where(s => s.PermitId == p.Id && s.ResumedAt == null).Take(1)
                .Select(s => new RecordEvent(T("Work stopped", "أُوقف العمل"), s.By, Utc(s.At), Cut(s.Reason)))])).ToList();
            var page = admin ? "/admin/active-permits/?status=stopped" : supervisor ? "/supervisor/active-supervision/?status=stopped"
                : safety ? "/safety/controlled-resume/" : "/worker/permits/?status=stopped";
            return Say(total == 0 ? T("No stopped permits among those you may see.", "لا توجد تصاريح موقوفة ضمن ما يظهر لك.")
                : T($"Stopped permits you can see: {total}. Who stopped each one and when is on the cards.", $"التصاريح الموقوفة الظاهرة لك: {total}. من أوقف كل تصريح ومتى على البطاقات."), cards, page);
        }

        var number = AssistantRecords.NumberIn(question);
        var plain = ArabicText.Normalize(question);
        var mine = Says(plain, @"تصريحي|تصاريحي|\bmy permits?\b");

        if (asked.Intent == MonitorIntent.Ending && !asked.When && number is null)
        {
            // The same meaning as the pages' "ending soon": Active, not yet past its end, and ending inside the window.
            var now = DateTime.UtcNow;
            var until = now.AddHours(asked.Hours);
            var query = permits.Where(p => p.Status == PermitStatus.Active && p.PlannedEndAt > now && p.PlannedEndAt <= until);
            if (mine) query = query.Where(p => p.RequestedById == userId);
            var total = await query.CountAsync(cancel);
            var rows = await Rows(query.OrderBy(p => p.PlannedEndAt).Take(Max)).ToListAsync(cancel);
            var page = admin ? "/admin/active-permits/?status=active"
                : supervisor ? "/supervisor/active-supervision/" + (asked.Hours == 4 ? "?status=ending" : "")
                : worker ? "/worker/permits/?status=active" : null;
            return Say(total == 0 ? T($"No Active permit you can see ends in the next {asked.Hours} hours.", $"لا يوجد تصريح نشط ظاهر لك ينتهي خلال {asked.Hours} ساعة القادمة.")
                : T($"Active permits ending in the next {asked.Hours} hours: {total}. The end times are on the cards.", $"التصاريح النشطة التي ينتهي وقتها خلال {asked.Hours} ساعة القادمة: {total}. أوقات الانتهاء على البطاقات."),
                [.. rows.Select(p => Card(p, [Ends(p)]))], page);
        }

        // One permit, or one's own permits: by number, else "my", else whatever is live; several of the last are not guessed between.
        var stopAsked = Says(plain, @"وقف|اوقف|موقوف|متوقف|\bstop");
        var candidates = number is not null ? permits.Where(p => p.PermitNumber == number) : permits.Where(p => !Finished.Contains(p.Status));
        if (number is null && mine) candidates = candidates.Where(p => p.RequestedById == userId);
        if (number is null && asked.Intent == MonitorIntent.Decisions && stopAsked) candidates = candidates.Where(p => p.Status == PermitStatus.Stopped);
        var found = await Rows(candidates.OrderByDescending(p => p.UpdatedAt).Take(Max)).ToListAsync(cancel);
        if (found.Count == 0)
            return Say(number is not null ? T("I find no permit with that number among those you may see.", "لا أجد تصريحًا بهذا الرقم ضمن ما يحق لك رؤيته.")
                : T("No live permit among those you may see matches that.", "لا يوجد تصريح قائم ضمن ما يظهر لك يطابق سؤالك."), []);

        if (asked.Intent == MonitorIntent.Ending && (number is not null || mine || found.Count == 1))
            return Say(T("The end times are on the cards.", "أوقات الانتهاء على البطاقات."), [.. found.Select(p => Card(p, [Ends(p)]))]);
        if (found.Count > 1)
            return Say(T("Which permit do you mean? Write its number with your question.", "أي تصريح تقصد؟ اكتب رقمه مع سؤالك."), [.. found.Select(p => Card(p))]);

        var one = found[0];
        var events = await TrailAsync(one, admin, T, cancel);
        var resumed = await db.PermitSuspensions.AsNoTracking().AnyAsync(s => s.PermitId == one.Id && s.ResumedAt != null, cancel);
        var said = events.Count == 0
            ? T($"No decision is recorded on permit {one.PermitNumber} yet.", $"لم يُسجَّل أي قرار على التصريح {one.PermitNumber} بعد.")
            : T($"This is what is recorded on permit {one.PermitNumber}. Names and times are on the card.", $"هذا ما سُجّل على التصريح {one.PermitNumber}. الأسماء والأوقات على البطاقة.");
        if (resumed) said += T(" Work was resumed once: the review decisions before that are in the audit log, not here.",
            " استؤنف العمل عليه: قرارات المراجعة السابقة للاستئناف في سجل التدقيق، لا هنا.");
        return Say(said, [Card(one, events)]);

        RecordEvent Ends(Row p) => new(T("Ends", "ينتهي"), null, Utc(p.PlannedEndAt));
    }

    private static string Cut(string text) => text.Length > 500 ? text[..500] + "…" : text;

    private sealed record Stop(string PermitId, string? By, DateTime At, string Reason, DateTime? ResumedAt, string? ResumedBy);

    private async Task<List<Stop>> StopsAsync(List<string> permitIds, CancellationToken cancel) =>
        await (from s in db.PermitSuspensions.AsNoTracking()
               where permitIds.Contains(s.PermitId)
               join u in db.Users on s.SuspendedById equals u.Id into a from stopper in a.DefaultIfEmpty()
               join r in db.Users on s.ResumedById equals r.Id into b from resumer in b.DefaultIfEmpty()
               orderby s.SuspendedAt
               select new Stop(s.PermitId, stopper == null ? null : stopper.FullName, s.SuspendedAt, s.Reason, s.ResumedAt, resumer == null ? null : resumer.FullName)).ToListAsync(cancel);

    private async Task<List<RecordEvent>> TrailAsync(Row p, bool companyAdmin, Func<string, string, string> t, CancellationToken cancel)
    {
        var approvals = await (from a in db.PermitApprovals.AsNoTracking()
                               where a.PermitId == p.Id
                               orderby a.ReviewCycle, a.StepOrder
                               join u in db.Users on a.DecidedById equals u.Id into who from u in who.DefaultIfEmpty()
                               select new { a.ReviewCycle, a.StepOrder, a.Decision, a.DecidedAt, a.Comments, a.RejectionReason, By = u == null ? null : u.FullName }).ToListAsync(cancel);
        var cycles = approvals.Select(a => a.ReviewCycle).Distinct().Count();
        var events = approvals.Select(a =>
        {
            var step = a.StepOrder == 1 ? t("Supervisor", "المشرف") : a.StepOrder == 2 ? t("Safety Officer", "مسؤول السلامة") : t("Administrator", "الإداري");
            var decision = a.Decision switch
            {
                "APPROVED" => t("approved", "وافق"), "RETURNED" => t("returned for correction", "أعاده للتصحيح"), "REJECTED" => t("rejected", "رفض"),
                _ => t("no decision yet", "لم يقرر بعد"),
            };
            var label = step + ": " + decision + (cycles > 1 ? t($" (round {a.ReviewCycle})", $" (الجولة {a.ReviewCycle})") : "");
            var note = string.IsNullOrWhiteSpace(a.RejectionReason) ? a.Comments : a.RejectionReason;
            return new RecordEvent(label, a.By, a.DecidedAt is { } at ? Utc(at) : null, string.IsNullOrWhiteSpace(note) ? null : Cut(note));
        }).ToList();

        async Task<string?> Named(string? id) =>
            companyAdmin && id is not null ? await db.Users.AsNoTracking().Where(u => u.Id == id).Select(u => u.FullName).SingleOrDefaultAsync(cancel) : null;
        var later = new List<RecordEvent>();
        if (p.ActualStartAt is { } started) later.Add(new(t("Permit activated", "تفعيل التصريح"), await Named(p.IssuedById), Utc(started)));
        var stops = await StopsAsync([p.Id], cancel);
        foreach (var s in stops)
        {
            later.Add(new(t("Work stopped", "إيقاف العمل"), s.By, Utc(s.At), Cut(s.Reason)));
            // The permit page names who decided the latest resume only.
            if (s.ResumedAt is { } back) later.Add(new(t("Resume approved", "الموافقة على الاستئناف"), ReferenceEquals(s, stops.LastOrDefault(x => x.ResumedAt != null)) ? s.ResumedBy : null, Utc(back)));
        }
        if (p.ClosedAt is { } closed) later.Add(new(t("Permit closed", "إغلاق التصريح"), await Named(p.ClosedById), Utc(closed)));
        if (p.ExpiredAt is { } expired) later.Add(new(t("Time ran out (automatic)", "انتهى وقته (تلقائيًا)"), null, Utc(expired)));
        events.AddRange(later.OrderBy(e => e.At, StringComparer.Ordinal));
        return events;
    }
}
