using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// Early warnings, from the records without the model: what has repeated in the last 30 days, and corrective actions past their date, for
/// those who oversee the work. They describe what was recorded; they predict nothing, change nothing, and their absence is not "safe".
/// Only kinds and counts go in the sentence; places, permits and titles are on cards, and written reasons are not read at all.
/// </summary>
public sealed partial class AssistantWarnings(SafePermitDbContext db, AccessContext access)
{
    // Proposed thresholds, not reviewed by a safety specialist (docs/superpowers/specs/2026-12-21-early-warnings-design.md).
    private const int Days = 30;
    private const int RepeatedStops = 2;
    private const int RepeatedIncidents = 2;
    private const int RepeatedReturns = 3;
    private const int Max = 10;
    private const int Items = 5;
    // The safety page's own rule: an action with any other status is overdue once its date has passed, one reopened after verification included.
    private static readonly string[] Settled = ["VERIFIED", "CLOSED", "RESOLVED"];

    private enum Kind { Stops, Incidents, Returns, Actions }
    private sealed record Warning(Kind Kind, string Place, int Count, string Url, List<RecordEvent> Events);

    public static string Marker(string language) => language == "ar" ? "تنبيهات مبكرة" : "Early warnings";

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"^((و)?(ال)?(تنبيهات|تحذيرات|انذارات|تنبيه|تحذير|انذار)|warnings?|alerts?)$")]
    private static partial Regex WarningWord();

    // Everything the question may say beside the warnings themselves (normalized spelling).
    private static readonly HashSet<string> Filler = [.. ("في هل شو ايش ما هي هو اي عندي عندنا لي من المبكره مبكره الحاليه هلا اليوم ممكن لو سمحت " +
        "اعرض اعرضلي ورجيني وريني فرجيني اعطني اعطيني عطني هات بدي اريد طلع طلعلي جيب جيبلي " +
        "any show me do i have get give the my our are there is early current please can could you list what a of").Split(' ')];

    /// <summary>The whole question has to be about the warnings: one of their names, and nothing but filler beside it.</summary>
    public static bool Asks(string question)
    {
        var words = Word().Matches(ArabicText.Normalize(question)).Select(m => m.Value).ToList();
        return words.Count is > 0 and <= 8 && words.Any(WarningWord().IsMatch) && words.All(w => Filler.Contains(w) || WarningWord().IsMatch(w));
    }

    /// <summary>How many warnings this account has, or null when it does not oversee any work.</summary>
    public async Task<int?> CountAsync(string userId, CancellationToken cancel) => (await FindAsync("en", userId, cancel))?.Count;

    public async Task<AssistantAnswer> AnswerAsync(string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        if (await FindAsync(language, userId, cancel) is not { } found)
        {
            // The pages also call their notifications "alerts", so a worker is told where those are.
            var works = await access.SiteScopeAsync(userId, RoleKeys.Worker, cancel) is not { Count: 0 };
            var refusal = T("Early warnings are for those who oversee the work (supervisor, safety officer, administrator), and your account does not.",
                "التنبيهات المبكرة لمن يشرف على العمل (المشرف ومسؤول السلامة والإدارة)، وليست من صلاحيات حسابك.");
            return works
                ? new("OK", refusal + " " + T("Your own alerts are on the notifications page.", "تنبيهاتك الخاصة على صفحة الإشعارات."),
                    [new(T("Open notifications", "افتح الإشعارات"), "/worker/notifications/")], [])
                : new("OK", refusal, [], []);
        }
        if (found.Count == 0)
            return new("OK", T($"{Marker("en")}: nothing in the records of the last {Days} days that you can see raises one. That does not mean the work is safe.",
                $"{Marker("ar")}: لا يوجد في سجلات آخر {Days} يومًا الظاهرة لك ما يطلق تنبيهًا. هذا لا يعني أن العمل آمن."), [], []);

        (string Name, string Rule) Words(Kind kind) => kind switch
        {
            Kind.Stops => (T("Repeated stops", "إيقافات متكررة"), T($"Raised from {RepeatedStops} stops at one site", $"يظهر من {RepeatedStops} إيقافات فأكثر في الموقع")),
            Kind.Incidents => (T("Repeated incidents", "حوادث متكررة"), T($"Raised from {RepeatedIncidents} incidents or near misses at one site", $"يظهر من {RepeatedIncidents} حوادث أو «كادت تقع» فأكثر")),
            Kind.Returns => (T("Often returned", "تصاريح ترجع كثيرًا"), T($"Raised from {RepeatedReturns} returns or rejections for one work type", $"يظهر من {RepeatedReturns} قرارات إرجاع أو رفض فأكثر")),
            _ => (T("Overdue corrective actions", "إجراءات تصحيحية متأخرة"), T("Raised by any action past its date", "يظهر عند أي إجراء مضى موعده")),
        };

        var cards = found.Take(Max).Select(w =>
        {
            var (name, rule) = Words(w.Kind);
            var count = w.Count.ToString(CultureInfo.InvariantCulture);
            var status = w.Kind == Kind.Actions ? T($"Not done: {count}", $"غير المنجزة: {count}") : T($"{count} in {Days} days", $"{count} خلال {Days} يومًا");
            return new AssistantRecord("warning", name, w.Place, status, rule, w.Url, false, null, w.Events);
        }).ToList();

        var text = T($"{Marker("en")} from the records of the last {Days} days that you can see: {found.Count}.",
            $"{Marker("ar")} من سجلات آخر {Days} يومًا الظاهرة لك: {found.Count}.")
            + string.Concat(found.GroupBy(w => w.Kind).Select(g => "\n• " + Words(g.Key).Name + ": " + g.Count().ToString(CultureInfo.InvariantCulture)))
            + "\n\n" + T("The details are on the cards. They describe what was recorded and predict nothing.", "التفاصيل على البطاقات. التنبيهات تصف ما سُجّل ولا تتنبأ بحادث.")
            + (found.Count > Max ? "\n" + T($"The cards show the first {Max}.", $"البطاقات تعرض أول {Max}.") : "");
        return new("OK", text, [], cards);
    }

    private async Task<List<Warning>?> FindAsync(string language, string userId, CancellationToken cancel)
    {
        var sites = await RecordScope.OversightSitesAsync(access, userId, cancel);
        var officer = sites is null || sites.Count > 0;
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        if (!officer && !supervisor) return null;
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } readable) return null;
        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };

        var all = sites is null;
        var overseen = sites?.ToList() ?? [];
        // Narrowed from what the account reads, so nothing is counted that its own lists would not show.
        var permits = readable.Where(p => all || overseen.Contains(p.SiteId) || (supervisor && p.SupervisorId == userId));
        var since = DateTime.UtcNow.AddDays(-Days);
        var warnings = new List<Warning>();

        string Page(string administration, string safetyPage, string supervision) => admin ? administration : safety ? safetyPage : supervision;
        string PermitPage(string number, string status, string requestedBy, string? supervisedBy) =>
            AssistantRecords.PermitUrl(number, status, requestedBy, supervisedBy, userId, supervisor, admin, safety);

        var stops = await (from s in db.PermitSuspensions.AsNoTracking()
                           join p in permits on s.PermitId equals p.Id
                           join site in db.Sites on p.SiteId equals site.Id
                           where s.SuspendedAt >= since
                           orderby s.SuspendedAt descending
                           select new { PlaceId = site.Id, Place = site.Name, p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, At = s.SuspendedAt }).ToListAsync(cancel);
        warnings.AddRange(stops.GroupBy(s => s.PlaceId).Where(g => g.Count() >= RepeatedStops).OrderByDescending(g => g.Count())
            .Select(g => new Warning(Kind.Stops, g.First().Place, g.Count(),
                Page("/admin/active-permits/?status=stopped", "/safety/controlled-resume/", "/supervisor/active-supervision/?status=stopped"),
                [.. g.Take(Items).Select(s => new RecordEvent(s.PermitNumber, null, Utc(s.At), Url: PermitPage(s.PermitNumber, s.Status, s.RequestedById, s.SupervisorId)))])));

        var incidents = await (from i in db.Incidents.AsNoTracking()
                               join site in db.Sites on i.SiteId equals site.Id
                               where i.OccurredAt >= since && (all || overseen.Contains(i.SiteId)
                                   || (supervisor && permits.Any(p => p.Id == i.PermitId && p.SupervisorId == userId)))
                               orderby i.OccurredAt descending
                               select new { PlaceId = site.Id, Place = site.Name, i.Title, At = i.OccurredAt }).ToListAsync(cancel);
        warnings.AddRange(incidents.GroupBy(i => i.PlaceId).Where(g => g.Count() >= RepeatedIncidents).OrderByDescending(g => g.Count())
            .Select(g => new Warning(Kind.Incidents, g.First().Place, g.Count(),
                Page("/admin/reports/", "/safety/risk-command-center/#incidents", "/supervisor/history/"),
                [.. g.Take(Items).Select(i => new RecordEvent(i.Title, null, Utc(i.At)))])));

        var returns = await (from a in db.PermitApprovals.AsNoTracking()
                             join p in permits on a.PermitId equals p.Id
                             join type in db.PermitTypes on p.PermitTypeId equals type.Id
                             where a.DecidedAt >= since && (a.Decision == "RETURNED" || a.Decision == "REJECTED")
                             orderby a.DecidedAt descending
                             select new { PlaceId = type.Id, Place = type.Name, p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, At = a.DecidedAt }).ToListAsync(cancel);
        warnings.AddRange(returns.GroupBy(r => r.PlaceId).Where(g => g.Count() >= RepeatedReturns).OrderByDescending(g => g.Count())
            .Select(g => new Warning(Kind.Returns, g.First().Place, g.Count(),
                // No page lists other reviewers' returns to a Safety Officer: the permits on the card are the way in.
                Page("/admin/reports/", "", "/supervisor/history/?status=returned"),
                [.. g.Take(Items).Select(r => new RecordEvent(r.PermitNumber, null, Utc(r.At!.Value), Url: PermitPage(r.PermitNumber, r.Status, r.RequestedById, r.SupervisorId)))])));

        // Corrective actions are the safety records of a site, which a supervisor does not read.
        if (officer)
        {
            var today = DateOnly.FromDateTime(DateTime.UtcNow);
            var late = db.CorrectiveActions.AsNoTracking()
                .Where(a => !Settled.Contains(a.Status) && a.DueDate < today && (all || overseen.Contains(a.SiteId!)));
            var total = await late.CountAsync(cancel);
            if (total > 0)
            {
                var first = await late.OrderBy(a => a.DueDate).Take(Items).Select(a => new { Title = a.Title ?? a.Description, a.DueDate }).ToListAsync(cancel);
                var due = language == "ar" ? "الموعد" : "due";
                warnings.Add(new(Kind.Actions, language == "ar" ? "لم تُنجز في موعدها" : "Past their date", total,
                    // Only officers and administrators reach here, so there is no page for a supervisor alone.
                    Page("/admin/reports/", "/safety/risk-command-center/#actions", ""),
                    // A word joiner after each hyphen, or a narrow panel breaks a date in two.
                    [.. first.Select(a => new RecordEvent($"{a.Title} — {due} {AssistantReports.Isolated(a.DueDate).Replace("-", "-\u2060")}", null, null))]));
            }
        }
        return warnings;
    }

    private static string Utc(DateTime at) => DateTime.SpecifyKind(at, DateTimeKind.Utc).ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture);
}
