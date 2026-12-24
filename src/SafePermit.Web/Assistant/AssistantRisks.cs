using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// Risk analysis of the current permits, from the records without the model: high risk before controls, work planned over other work in
/// the same area, hazards written on more than one job, and permits with no assessment. It describes what was written on permits; it
/// assesses no site, changes nothing, and an empty section is not "safe". Only counts go in the sentence.
/// </summary>
public sealed partial class AssistantRisks(SafePermitDbContext db, AccessContext access)
{
    // Proposed thresholds, not reviewed by a safety specialist (docs/superpowers/specs/2026-12-21-risk-analysis-design.md).
    private const int High = 10;
    private const int Critical = 17;
    private const int RepeatedJobs = 2;
    private const int Items = 5;

    public static string Marker(string language) => language == "ar" ? "تحليل المخاطر" : "Risk analysis";

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Word();

    [GeneratedRegex(@"^(حلل|حللي|تحلل|تحللي|تحليل|analy[sz]e|analysis)$")]
    private static partial Regex AnalysisWord();

    [GeneratedRegex(@"^((و)?(لل|ال)?(مخاطر|اخطار|خطر)|risks?|hazards?)$")]
    private static partial Regex RiskWord();

    // Everything the question may say beside those two (normalized spelling). "Report", "download" and "how" are not here on purpose.
    private static readonly HashSet<string> Filler = [.. ("في هل شو ايش ما هي هو لي عندي عندنا من الحاليه الجاريه الحالي الجاري هلا اليوم هسا ممكن " +
        "لو سمحت التصاريح تصاريح للتصاريح الشغل العمل الموقع المواقع اعمل اعملي اعمللي سوي سويلي اعطني اعطيني عطني هات بدي اريد طلع طلعلي " +
        "جيب ورجيني وريني فرجيني اعرض اعرضلي اعرضي اظهر اظهرلي تقدر بتقدر فيك " +
        "any show me do i get give the my our a an of on for in current now today permits permit work please can could you run").Split(' ')];

    /// <summary>The whole question has to ask for the analysis: an analysis word, a risk word, and nothing but filler beside them.</summary>
    public static bool Asks(string question)
    {
        var words = Words(question);
        return words.Count <= 8 && words.Any(AnalysisWord().IsMatch) && words.Any(RiskWord().IsMatch)
            && words.All(w => Filler.Contains(w) || AnalysisWord().IsMatch(w) || RiskWord().IsMatch(w));
    }

    private static List<string> Words(string text) => [.. Word().Matches(ArabicText.Normalize(text)).Select(m => m.Value)];

    public async Task<AssistantAnswer> AnswerAsync(string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        static string N(int value) => value.ToString(CultureInfo.InvariantCulture);
        if (await AssistantOversight.ForAsync(db, access, userId, cancel) is not { } oversight)
            return new("OK", T("Risk analysis is for those who oversee the work (supervisor, safety officer, administrator), and your account does not.",
                "تحليل المخاطر لمن يشرف على العمل (المشرف ومسؤول السلامة والإدارة)، وليس من صلاحيات حسابك."), [], []);

        var now = DateTime.UtcNow;
        var current = await oversight.Permits.Where(p => SafetyService.LiveStatuses.Contains(p.Status) && p.PlannedEndAt > now).ToListAsync(cancel);
        if (current.Count == 0)
            return new("OK", T($"{Marker("en")}: there are no current permits that you can see. That does not mean the work is safe.",
                $"{Marker("ar")}: لا توجد تصاريح جارية ظاهرة لك. هذا لا يعني أن العمل آمن."), [], []);

        var ids = current.Select(p => p.Id).ToList();
        var risks = (await db.RiskAssessments.AsNoTracking().Where(r => ids.Contains(r.PermitId))
            .Select(r => new { r.PermitId, r.HazardDescription, r.RiskScore, r.ResidualRiskScore }).ToListAsync(cancel)).ToLookup(r => r.PermitId);

        var high = current
            .Select(p => (Permit: p, Top: risks[p.Id].OrderByDescending(r => r.RiskScore).ThenByDescending(r => r.ResidualRiskScore).FirstOrDefault()))
            .Where(x => x.Top is { RiskScore: >= High })
            .OrderByDescending(x => x.Top!.RiskScore).ThenBy(x => x.Permit.PermitNumber, StringComparer.Ordinal)
            .Select(x =>
            {
                var score = x.Top!.RiskScore;
                var level = score >= Critical ? T("Critical", "حرج") : T("High", "عالٍ");
                var note = T($"Before controls {N(score)} ({level}), {N(x.Top.ResidualRiskScore)} after",
                    $"قبل الضوابط {N(score)} ({level})، بعدها {N(x.Top.ResidualRiskScore)}");
                return new RecordEvent(x.Permit.PermitNumber, null, null, note + " · " + AssistantRecords.Status(x.Permit.Status, ar), oversight.PermitPage(x.Permit));
            }).ToList();

        // A supervisor's account has no page that lists other work, so what it cannot read stays unnamed.
        var overlaps = await OverlapsAsync(current, oversight, now, ar, cancel);

        // Hazards are free text on permits (nothing links them to the hazard library), so the same wording is what repeats. The workers
        // of one task carry copies of its hazards and are one job.
        var repeated = current
            .SelectMany(p => risks[p.Id].Select(r => (Key: string.Join(' ', Words(r.HazardDescription)), Text: r.HazardDescription.Trim(), Job: p.TaskId ?? p.Id)))
            .Where(x => x.Key.Length > 0).GroupBy(x => x.Key)
            .Select(g => (g.First().Text, Jobs: g.Select(x => x.Job).Distinct().Count()))
            .Where(x => x.Jobs >= RepeatedJobs).OrderByDescending(x => x.Jobs).ThenBy(x => x.Text, StringComparer.Ordinal)
            .Select(x => new RecordEvent(x.Text, null, null,
                T($"On {N(x.Jobs)} jobs", x.Jobs == 2 ? "في عملين" : x.Jobs <= 10 ? $"في {N(x.Jobs)} أعمال" : $"في {N(x.Jobs)} عملًا")))
            .ToList();

        var unassessed = current.Where(p => !risks[p.Id].Any()).OrderBy(p => p.PermitNumber, StringComparer.Ordinal)
            .Select(p => new RecordEvent(p.PermitNumber, null, null, AssistantRecords.Status(p.Status, ar), oversight.PermitPage(p))).ToList();

        var cards = new List<AssistantRecord>();
        void Card(string name, string about, string rule, string url, List<RecordEvent> events)
        {
            if (events.Count > 0)
                cards.Add(new("risk", name, about, T($"Count: {N(events.Count)}", $"العدد: {N(events.Count)}"), rule, url, false, null, [.. events.Take(Items)]));
        }
        var currently = T("Current permits", "التصاريح الجارية");
        // The high-risk page of the site goes by the score after controls, so this card does not send anyone there.
        Card(T("High-risk permits", "تصاريح عالية الخطر"), currently, T($"A score of {High} or more before controls", $"درجة {High} فأكثر قبل الضوابط"), "", high);
        Card(T("Overlapping work", "أعمال متزامنة"), T("In one area", "في المنطقة نفسها"), T("Two jobs planned at the same time", "عملان في وقت متداخل"),
            oversight.Safety ? "/safety/risk-command-center/#conflicts" : "", overlaps);
        Card(T("Repeated hazards", "أكثر الأخطار تكرارًا"), currently, T("The same wording on two jobs or more", "النص نفسه في عملين فأكثر"), "", repeated);
        Card(T("No risk assessment", "بلا تقييم مخاطر"), currently, T("Not counted as low risk", "لا تُعدّ منخفضة الخطر"), "", unassessed);

        var text = T($"{Marker("en")} of the current permits you can see ({N(current.Count)}).", $"{Marker("ar")} للتصاريح الجارية الظاهرة لك ({N(current.Count)}).")
            + "\n• " + T($"High risk before controls ({High} or more)", $"عالية الخطر قبل الضوابط ({High} فأكثر)") + ": " + N(high.Count)
            + "\n• " + T("Overlapping work", "أعمال متزامنة") + ": " + N(overlaps.Count)
            + "\n• " + T("Repeated hazards", "أخطار متكررة") + ": " + N(repeated.Count)
            + (unassessed.Count > 0 ? "\n• " + T("No risk assessment", "بلا تقييم مخاطر") + ": " + N(unassessed.Count) : "")
            + "\n\n" + (cards.Count > 0 ? T("The details are on the cards. ", "التفاصيل على البطاقات. ") : "")
            + T("This describes what was written on permits and does not assess the site; an empty section does not mean the work is safe.",
                "التحليل يصف ما كُتب في التصاريح ولا يقيّم الموقع، وغياب بند لا يعني أن العمل آمن.")
            + (new[] { high.Count, overlaps.Count, repeated.Count, unassessed.Count }.Max() > Items
                ? "\n" + T($"Each card shows the first {Items}.", $"كل بطاقة تعرض أول {Items}.") : "");
        return new("OK", text, [], cards);
    }

    /// <summary>One line for each two jobs that share an area and a time, where the account reads at least one of the two.</summary>
    private async Task<List<RecordEvent>> OverlapsAsync(List<Permit> current, AssistantOversight oversight, DateTime now, bool ar, CancellationToken cancel)
    {
        string T(string en, string arabic) => ar ? arabic : en;
        var areaIds = current.Select(p => p.WorkAreaId).Distinct().ToList();
        var inAreas = await db.Permits.AsNoTracking()
            .Where(p => areaIds.Contains(p.WorkAreaId) && SafetyService.LiveStatuses.Contains(p.Status) && p.PlannedEndAt > now).ToListAsync(cancel);
        var read = current.ToDictionary(p => p.Id);
        var pairs = SafetyService.OverlappingPairs(inAreas).Where(x => read.ContainsKey(x.A.Id) || read.ContainsKey(x.B.Id))
            // The readable one is named first; of two readable ones, the lower number.
            .Select(x => !read.ContainsKey(x.A.Id) || (read.ContainsKey(x.B.Id) && string.CompareOrdinal(x.B.PermitNumber, x.A.PermitNumber) < 0)
                ? (Shown: x.B, Other: x.A, x.A, x.B) : (Shown: x.A, Other: x.B, x.A, x.B))
            .OrderBy(x => x.Shown.PermitNumber, StringComparer.Ordinal).ThenBy(x => x.Other.PermitNumber, StringComparer.Ordinal).ToList();
        if (pairs.Count == 0) return [];

        var firstIds = pairs.Select(x => x.A.Id).Distinct().ToList();
        var records = await db.SimopsConflicts.AsNoTracking().Where(c => firstIds.Contains(c.PermitAId))
            .Select(c => new { c.PermitAId, c.PermitBId, c.SiteId, c.Status }).ToListAsync(cancel);
        var areas = await db.WorkAreas.AsNoTracking().Where(a => areaIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, cancel);
        bool Mine(Permit p) => p.RequestedById == oversight.UserId || p.SupervisorId == oversight.UserId;

        static string Job(Permit p) => p.TaskId ?? p.Id;
        // Several workers on two tasks are still two jobs. Work the account cannot read is one neighbour, however many jobs it is.
        var jobPairs = pairs.GroupBy(x => !read.ContainsKey(x.Other.Id) ? (Job(x.Shown), "")
            : string.CompareOrdinal(Job(x.Shown), Job(x.Other)) < 0 ? (Job(x.Shown), Job(x.Other)) : (Job(x.Other), Job(x.Shown)));

        return [.. jobPairs.Select(group =>
        {
            var x = group.First();
            var found = group.Select(pair => (pair.A, pair.B, Record: records.FirstOrDefault(c => c.PermitAId == pair.A.Id && c.PermitBId == pair.B.Id))).ToList();
            // The same read rule as the site's conflict records: an officer's own sites, otherwise whoever asked for or supervises either permit.
            var mayRead = oversight.Sites is null || found.All(f => oversight.Officer ? oversight.Sites.Contains(f.Record?.SiteId ?? f.A.SiteId) : Mine(f.A) || Mine(f.B));
            // Settled only when every pair of permits between the two has a finished record.
            var clause = !mayRead ? ""
                : " · " + (found.Any(f => f.Record is not null && !SafetyService.FinishedConflict.Contains(f.Record.Status)) ? T("conflict record not settled", "سجل التعارض لم يُعالج")
                    : found.All(f => f.Record is null) ? T("no conflict record", "لا يوجد سجل تعارض")
                    : found.Any(f => f.Record is null) ? T("no conflict record for some of the permits", "لا يوجد سجل تعارض لبعض التصاريح")
                    : T("conflict record settled", "سجل التعارض عولج"));
            var other = read.ContainsKey(x.Other.Id) ? T("With ", "مع ") + x.Other.PermitNumber : T("With other work you cannot see", "مع عمل آخر لا يظهر لك");
            return new RecordEvent(x.Shown.PermitNumber, null, null, other + T(" in ", " في ") + areas.GetValueOrDefault(x.Shown.WorkAreaId) + clause,
                oversight.PermitPage(x.Shown));
        })];
    }
}
