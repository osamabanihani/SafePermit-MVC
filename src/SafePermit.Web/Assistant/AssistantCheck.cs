using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// "Check this permit": what the server would refuse to approve now (the decision endpoint's own checks, in its order) and plain notes on the
/// content, read from the records without the model. It decides and changes nothing and never says work is safe. The reviewer whose step it
/// is also gets a draft reason for returning it, to edit and send from the review page.
/// The notes' thresholds are the developer's and have not been reviewed by a safety specialist. How "NA" counts and work-type controls (D2)
/// are open decisions and are deliberately not judged here.
/// </summary>
public sealed class AssistantCheck(SafePermitDbContext db, AccessContext access, PermitService permits, SafetyService safety)
{
    private const int Max = 5;
    private const int ReasonLimit = 500;
    private const RegexOptions Options = RegexOptions.CultureInvariant;
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(1);

    private static bool Says(string text, string pattern) => Regex.IsMatch(text, pattern, Options, Limit);

    /// <summary>A word every answer of the check carries, so a test can tell it from any other answer.</summary>
    public static string Marker(string language) => language == "ar" ? "الفحص" : "Check";

    public static bool Asks(string question)
    {
        var text = ArabicText.Normalize(question).Trim();
        // How it works, where to look, who did it, and the gas or activation records are other questions.
        if (Says(text, @"كيف|وين|اين|(^|\s)(مين|من قام)(\s|$)|معني|يعني|فحوص|(^|\s)(ال)?(غاز|تفعيل)|\b(how|where|who|what|gas|qr)\b")) return false;
        var thing = AssistantRecords.NumberIn(question) is not null || Says(text, @"تصريح|تصاريح|\bpermits?\b");
        if (!thing) return false;
        return Says(text, @"(^|\s)(و)?(ال)?(ا|ت|ن)?(فحص|دقق|تحقق|تاكد|شيك)(ي|لي)?(\s|$)|^(راجع|راجعلي)\s|(^|\s)(تراجع|تراجعلي) (تصريح|تصاريح|ال)")
            || Says(text, @"^هل .*(تصريح|تصاريح|[a-z]{2,6}-\d).*(كامل|صحيح|سليم|ناقص)")
            || Says(text, @"\b(check|verify|inspect)\b.*\bpermits?\b|\b(check|verify|inspect) [a-z]{2,6}-[0-9a-z-]*\d\b|^is .*permit.*\b(complete|correct|missing)\b");
    }

    private sealed record Finding(string Text, bool RequesterCanFix);

    public async Task<AssistantAnswer> AnswerAsync(string question, string? permitId, string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        string T(string en, string arabic) => ar ? arabic : en;
        AssistantAnswer Say(string text, IReadOnlyList<AssistantRecord>? cards = null, IReadOnlyList<AssistantAction>? actions = null) =>
            new("OK", text, [], cards ?? [], null, actions);

        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } visible)
            return Say(T("Check: company permits are not something your account reads.", "الفحص: تصاريح الشركة ليست من صلاحيات حسابك."));

        var number = AssistantRecords.NumberIn(question);
        var plain = ArabicText.Normalize(question);
        var reviewable = new[] { PermitStatus.Draft, PermitStatus.Returned, PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin };
        var all = Says(plain, @"تصاريح|\bpermits\b");

        List<Permit> found;
        var decides = false;
        if (number is not null) found = await visible.Where(p => p.PermitNumber == number).ToListAsync(cancel);
        else if (permitId is not null && !all) found = await visible.Where(p => p.Id == permitId || p.PermitNumber == permitId).ToListAsync(cancel);
        else
        {
            var open = await visible.Where(p => reviewable.Contains(p.Status)).OrderByDescending(p => p.UpdatedAt).Take(50).ToListAsync(cancel);
            var mine = Says(plain, @"تصريحي|تصاريحي|\bmy permits?\b");
            var waiting = new List<Permit>();
            if (!mine) foreach (var p in open) if (await MayDecideAsync(p, userId, cancel)) waiting.Add(p);
            // "My permit", or nothing waits for a decision here: one's own, still being prepared or reviewed.
            decides = waiting.Count > 0;
            found = decides ? waiting : [.. open.Where(p => p.RequestedById == userId)];
        }

        if (found.Count == 0)
            return Say(number is not null || permitId is not null
                ? T("Check: I find no such permit among those you may see.", "الفحص: لا أجد هذا التصريح ضمن ما يحق لك رؤيته.")
                : T("Check: no permit of yours is being prepared or reviewed, and none waits for your decision.", "الفحص: لا يوجد لك تصريح قيد الإعداد أو المراجعة، ولا تصريح ينتظر قرارك."));
        if (found.Count == 1 && !reviewable.Contains(found[0].Status))
            return Say(T($"Check: permit {found[0].PermitNumber} is not being prepared or reviewed, so there is nothing to check before a decision.",
                $"الفحص: التصريح {found[0].PermitNumber} ليس قيد الإعداد أو المراجعة، فلا يوجد ما يُفحص قبل القرار."));

        var cards = new List<AssistantRecord>();
        var actions = new List<AssistantAction>();
        var total = 0;
        foreach (var permit in found.Take(Max))
        {
            var (blocking, notes) = await FindingsAsync(permit, visible, ar, cancel);
            total += blocking.Count + notes.Count;
            var events = new List<RecordEvent>();
            // A permit still with its requester cannot be approved yet; the same faults would stop it being sent.
            var heading = permit.Status is PermitStatus.Draft or PermitStatus.Returned
                ? T("To fix before it can be approved (server checks)", "يلزم إصلاحه قبل الموافقة (فحوص الخادم)")
                : T("Blocks approval now (server checks)", "يمنع الموافقة الآن (فحوص الخادم)");
            if (blocking.Count > 0) events.Add(new(heading, null, null, Lines(blocking)));
            if (notes.Count > 0) events.Add(new(T("Notes on the content (they block nothing)", "ملاحظات على المحتوى (لا تمنع شيئًا)"), null, null, Lines(notes)));
            cards.Add(new("permit", permit.PermitNumber, permit.Title, AssistantRecords.Status(permit.Status, ar), AssistantRecords.Next(permit.Status, ar),
                await UrlAsync(permit, userId, cancel), false, null, events));
            var fix = blocking.Concat(notes).Where(f => f.RequesterCanFix).ToList();
            if (found.Count == 1 && fix.Count > 0 && await MayDecideAsync(permit, userId, cancel)) actions.Add(ReturnCard(permit, fix, ar));
        }

        var one = found.Count == 1 ? found[0].PermitNumber : null;
        var said = one is null
            ? T($"Check of {cards.Count} permits: {total} findings, on the cards. ", $"نتيجة الفحص لـ {cards.Count} تصاريح: {total} ملاحظة على البطاقات. ")
                + (decides ? T("The decisions are yours.", "القرارات لك.") : T("The decisions stay with the reviewers.", "القرار للمراجعين."))
            : total == 0
                ? T($"Check of {one}: I found nothing missing in what I check. This does not confirm the safety of the work; the decision stays with the reviewer.",
                    $"نتيجة الفحص للتصريح {one}: لم أجد نقصًا فيما أفحصه. هذا ليس تأكيدًا على سلامة العمل، والقرار للمراجع.")
                : T($"Check of {one}: the findings are on the card. The decision stays with the reviewer.", $"نتيجة الفحص للتصريح {one}: الملاحظات على البطاقة. القرار للمراجع.");
        if (found.Count > Max) said += T($" Only the first {Max} were checked.", $" فُحصت أول {Max} فقط.");
        return Say(said, cards, actions);
    }

    private static string Lines(IEnumerable<Finding> findings) => string.Join("\n", findings.Select(f => "• " + f.Text));

    private async Task<(List<Finding> Blocking, List<Finding> Notes)> FindingsAsync(Permit p, IQueryable<Permit> visible, bool ar, CancellationToken cancel)
    {
        string T(string en, string arabic) => ar ? arabic : en;
        var blocking = new List<Finding>();
        var notes = new List<Finding>();
        var underReview = p.Status is PermitStatus.PendingSupervisor or PermitStatus.PendingSafety or PermitStatus.PendingAdmin;

        // The decision endpoint's checks before approval, in its order; a draft gets the ones that submitting applies.
        if (p.PlannedEndAt <= DateTime.UtcNow) blocking.Add(new(T("The planned end time has passed", "انتهى وقت العمل المخطط"), true));
        if (!underReview && p.PlannedWorkerCount is < 1 or > 50) blocking.Add(new(T("The number of workers must be between 1 and 50", "عدد العمال يجب أن يكون بين 1 و50"), true));
        if (!await permits.RiskAcceptableAsync(p.Id, cancel))
            blocking.Add(new(T("Risk is not assessed, or the residual risk is not acceptable", "تقييم المخاطر ناقص، أو الخطر المتبقي غير مقبول"), true));
        if (!await permits.ChecklistCompleteAsync(p.Id, cancel)) blocking.Add(new(T("The safety checklist is not complete", "قائمة فحص السلامة غير مكتملة"), true));
        var conflictBlocks = false;
        if (underReview)
            foreach (var blocker in (await safety.ReviewAsync(p, cancel)).Blockers)
            {
                if (blocker.StartsWith("SIMOPS", StringComparison.Ordinal)) { conflictBlocks = true; continue; }
                blocking.Add(new(ar ? Arabic(blocker) : blocker, false));
            }

        void Short(string? value, int least, string en, string arabic)
        {
            var length = value?.Trim().Length ?? 0;
            if (length < least) notes.Add(new(length == 0 ? T(en + ": empty", arabic + ": فارغة") : T(en + ": very short", arabic + ": قصيرة جدًا"), true));
        }
        Short(p.WorkConditions, 10, "Work details", "تفاصيل العمل");
        Short(p.ToolsAndEquipment, 3, "Tools and equipment", "الأدوات والمعدات");
        Short(p.RequiredPpe, 3, "Required PPE", "معدات الوقاية المطلوبة");
        Short(p.EmergencyInstructions, 10, "Emergency instructions", "تعليمات الطوارئ");

        var hazards = await db.RiskAssessments.AsNoTracking().Where(r => r.PermitId == p.Id).Select(r => new { r.HazardDescription, r.ControlMeasures }).ToListAsync(cancel);
        static string Plain(string text) => Regex.Replace(ArabicText.Normalize(text), @"[\s\p{P}]+", " ", Options, Limit).Trim();
        var repeated = hazards.GroupBy(h => Plain(h.ControlMeasures)).Count(g => g.Select(h => Plain(h.HazardDescription)).Distinct().Count() > 1);
        if (repeated > 0) notes.Add(new(T("The same control text is written for different hazards", "نفس نص إجراء التحكم مكتوب لأكثر من خطر"), true));

        var others = await db.Permits.AsNoTracking().Where(o => o.Id != p.Id && o.WorkAreaId == p.WorkAreaId && SafetyService.LiveStatuses.Contains(o.Status)).ToListAsync(cancel);
        var overlapping = SafetyService.OverlappingPairs([p, .. others]).Where(x => x.A.Id == p.Id || x.B.Id == p.Id).Select(x => x.A.Id == p.Id ? x.B.Id : x.A.Id).ToList();
        if (overlapping.Count > 0 || conflictBlocks)
        {
            // Another job is named only if this account can already see it.
            var named = await visible.Where(o => overlapping.Contains(o.Id)).Select(o => o.PermitNumber).OrderBy(n => n).Take(3).ToListAsync(cancel);
            var with = named.Count > 0 ? " (" + string.Join("، ", named) + ")" : "";
            var overlap = new Finding(conflictBlocks
                ? T("A conflict with other work needs a safety review", "تعارض مع عمل آخر يحتاج مراجعة السلامة") + with
                : T("Overlaps other work in the same area and time", "يتعارض زمنيًا مع عمل آخر في نفس المنطقة") + with, false);
            (conflictBlocks ? blocking : notes).Add(overlap);
        }
        return (blocking, notes);
    }

    private static string Arabic(string blocker) => blocker switch
    {
        SafetyService.ResumePendingBlocker => "طلب استئناف بانتظار القرار",
        "Active stop-work case" => "توجد حالة إيقاف عمل مفتوحة",
        "Unverified safety gates" => "بوابات سلامة لم يتم التحقق منها",
        "Gas test record required" => "مطلوب سجل فحص غاز",
        "LOTO isolation verification required" => "مطلوب التحقق من العزل (LOTO)",
        "Safety Passport competency verification required" => "مطلوب التحقق من كفاءة جواز السلامة",
        "High residual risk requires HSE review" => "خطر متبقٍ عالٍ يحتاج مراجعة السلامة",
        _ => blocker,
    };

    /// <summary>The decision endpoint's own rule for who may decide the step the permit is at. It decides again when the person submits.</summary>
    private async Task<bool> MayDecideAsync(Permit p, string userId, CancellationToken cancel)
    {
        var stage = PermitStatus.Chain.FirstOrDefault(c => c.Status == p.Status);
        if (stage.Status is null || p.RequestedById == userId) return false;
        if (stage.RoleKey == RoleKeys.Admin)
        {
            var company = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
            if (!company || !await access.HasPermissionAsync(userId, PermissionKeys.PermitApproveAdmin, true, cancel)) return false;
        }
        else
        {
            var scope = await access.SiteScopeAsync(userId, stage.RoleKey, cancel);
            if (scope is { Count: 0 } || (scope is not null && !scope.Contains(p.SiteId))) return false;
            var permission = stage.RoleKey == RoleKeys.Supervisor ? PermissionKeys.PermitReviewSupervisor : PermissionKeys.PermitReviewSafety;
            if (!await access.HasPermissionAsync(userId, permission, false, cancel)) return false;
            if (stage.RoleKey == RoleKeys.Supervisor && p.SupervisorId != userId) return false;
        }
        var approvals = await db.PermitApprovals.AsNoTracking().Where(a => a.PermitId == p.Id && a.ReviewCycle == p.ReviewCycle)
            .Select(a => new { a.StepOrder, a.Decision, a.DecidedById }).ToListAsync(cancel);
        return approvals.Count(a => a.StepOrder == stage.Step && a.Decision == "PENDING") == 1
            && !approvals.Any(a => a.StepOrder < stage.Step && a.Decision != "APPROVED") && !approvals.Any(a => a.DecidedById == userId);
    }

    private static string ReviewPage(string status) => status == PermitStatus.PendingSupervisor ? "/supervisor/review-permit/?id="
        : status == PermitStatus.PendingSafety ? "/safety/review-permit/?id=" : "/admin/review-permit/?id=";

    private async Task<string?> UrlAsync(Permit p, string userId, CancellationToken cancel)
    {
        if (await MayDecideAsync(p, userId, cancel)) return ReviewPage(p.Status) + p.PermitNumber;
        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safetyOfficer = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        return AssistantRecords.PermitUrl(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId, userId, supervisor, admin, safetyOfficer);
    }

    private static AssistantAction ReturnCard(Permit p, IReadOnlyList<Finding> fix, bool ar)
    {
        var reason = (ar ? "يرجى استكمال ما يلي ثم إعادة الإرسال:\n" : "Please complete the following and resubmit:\n") + Lines(fix);
        if (reason.Length > ReasonLimit) reason = reason[..(ReasonLimit - 1)] + "…";
        return new("prefill", ar ? "مسودة سبب الإرجاع " + p.PermitNumber : "Draft reason for returning " + p.PermitNumber,
            ar ? "افتح المراجعة مع سبب الإرجاع" : "Open the review with this reason", ReviewPage(p.Status) + p.PermitNumber, "return",
            [new("comment", ar ? "المسودة" : "Draft", reason, null, "hidden", null), new("number", "", p.PermitNumber, null, "hidden", null)]);
    }
}
