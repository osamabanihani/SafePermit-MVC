using System.Globalization;
using System.Text;
using System.Text.RegularExpressions;
using SafePermit.Web.Reports;

namespace SafePermit.Web.Assistant;

/// <summary>A report file the panel may fetch when the person presses its button. The export endpoint decides again who may have it.</summary>
public sealed record AssistantDownload(string Title, string Url, string? Note = null);

/// <summary>The reports one account may export, decided by the same policies as the export endpoints.</summary>
public sealed record ReportAccess(string? Api, string? Page, IReadOnlyList<ReportInfo> Reports)
{
    public static readonly ReportAccess None = new(null, null, []);
    public static readonly ReportAccess Company = new("/api/admin/reports", "/admin/reports/", ReportService.CompanyReports);
    public static readonly ReportAccess Owner = new("/api/owner/reports", "/platform-owner/reports/", ReportService.OwnerReports);
}

/// <summary>
/// "Download the incidents report" is answered by the server alone: it picks from the account's own catalogue and never asks the model. It
/// offers the existing CSV export and fetches nothing itself.
/// </summary>
public static partial class AssistantReports
{
    // The most specific name comes first and is taken out of the question, so "unpaid invoices" is not also "invoices".
    private static readonly (string Id, string Arabic, Regex Name)[] Names =
    [
        Name("outstanding", "الفواتير المستحقة", @"(ال)?(فواتير|فاتوره) (ال)?(مستحقه|غير المدفوعه)|\boutstanding( invoices)?\b|\bunpaid( invoices)?\b"),
        Name("activity", "النشاط التجاري", @"(ال)?نشاط (ال)?تجاري|\bcommercial (activity|audit( trail)?)\b"),
        Name("corrective-actions", "الإجراءات التصحيحية", @"(ال)?(اجراءات )?(ال)?تصحيحيه|\bcorrective( actions?)?\b"),
        Name("audit", "سجل التدقيق", @"تدقيق|\baudit\b"),
        Name("stop-work", "أحداث إيقاف العمل", @"ايقاف( العمل)?|\bstop[- ]?work\b|\bstoppages?\b"),
        Name("approvals", "اتجاهات الموافقة والرفض", @"موافق|اعتمادات|\bapprovals?\b|\brejections?\b"),
        Name("tasks", "إنجاز المهام والمهام المتأخرة", @"مهام|مهمه|\btasks?\b"),
        Name("incidents", "حوادث السلامة", @"حوادث|حادث|\bincidents?\b"),
        Name("risks", "تقييمات المخاطر والأخطار", @"مخاطر|اخطار|\brisks?\b|\bhazards?\b"),
        Name("sites", "إحصاءات المواقع", @"مواقع|\bsites?\b"),
        Name("permits", "حالة التصاريح ودورة حياتها", @"تصاريح|تصريح|\bpermits?\b"),
        Name("invoices", "الفواتير", @"فواتير|فاتوره|\binvoices?\b"),
        Name("payments", "سجلات الدفع", @"مدفوعات|دفعات|سجلات الدفع|\bpayments?\b"),
        Name("agreements", "اتفاقات العملاء", @"اتفاق(ات|يات|يه)?|عقود|\bagreements?\b"),
    ];

    private static (string, string, Regex) Name(string id, string arabic, string pattern) =>
        (id, arabic, new Regex(pattern, RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1)));

    // A question about how or why is left to the guide.
    [GeneratedRegex(@"كيف|ليش|لماذا|متى|متي|وين|اين|\bhow\b|\bwhy\b|\bwhere\b|^when\b")]
    private static partial Regex Explaining();

    [GeneratedRegex(@"(^|\s)(و)?(نزل|نزلي|تنزيل|انزل|حمل|حملي|تحميل|احمل|صدر|صدرلي|تصدير|اصدر|طلع|طلعلي|طلعي)(\s|$)|\b(download|export)\b")]
    private static partial Regex Fetch();

    [GeneratedRegex(@"(بدي|اريد|ابغي|عطني|اعطني|اعطيني|هات|ابعتلي|جيب|جيبلي) (ال)?(تقرير|تقارير)|\b(give me|get me|send me|show me|i want|i need|can i have) (the |a |an )?([a-z-]+ ){0,3}reports?\b")]
    private static partial Regex Want();

    [GeneratedRegex(@"تقرير|تقارير|سجل|كشف|احصا|فواتير|مدفوعات|اتفاق|\breports?\b|\bcsv\b|\bexcel\b|\baudit\b|\btrail\b|\bstatistics\b|\blog\b|\binvoices\b|\bpayments\b|\bagreements\b")]
    private static partial Regex Document();

    // A worker's final or completion report is a form to fill in, not an export. "Task completion" is the tasks report.
    [GeneratedRegex(@"(ال)?(تقرير|تقارير) ((ال)?(نهاي|نهائ)|(ال)?انجاز(?! (ال)?مهام))|\b(final|(?<!task )completion) reports?\b")]
    private static partial Regex FinalReport();

    public static bool Asks(string question)
    {
        var asked = Plain(question);
        // "The weekly report" with no file asked for is the summary of the week.
        return !AssistantSummary.Asks(question) && !AssistantRisks.Asks(question) && !Explaining().IsMatch(asked) && !FinalReport().IsMatch(asked) && (Want().IsMatch(asked) || (Fetch().IsMatch(asked) && Document().IsMatch(asked)));
    }

    public static AssistantAnswer Answer(string question, string language, ReportAccess access, DateOnly today)
    {
        var ar = language == "ar";
        if (access.Api is null)
            return new("OK", ar ? "تنزيل التقارير ليس من صلاحيات حسابك. تقارير الشركة لإداري الشركة، وتقارير المنصة لمالكها."
                : "Your account cannot download reports. Company reports need a company-wide administrator, and platform reports the platform owner.", [], []);

        var asked = Plain(question);
        var named = new List<string>();
        foreach (var (id, _, name) in Names)
            if (name.IsMatch(asked)) { named.Add(id); asked = name.Replace(asked, " "); }
        var chosen = access.Reports.Where(r => named.Contains(r.Id)).ToList();
        if (named.Count > 0 && chosen.Count == 0)
            return new("OK", ar ? "هذا التقرير ليس من تقارير حسابك. افتح صفحة التقارير لترى المتاح لك."
                : "That report is not one of your account's reports. The reports page lists the ones you have.", [PageSource(access, ar)], []);
        if (chosen.Count == 0) chosen = [.. access.Reports];

        var (from, to, unclear) = Period(asked, today);
        var downloads = chosen.Select(r =>
        {
            var dated = r.Filters.Contains("from");
            var url = $"{access.Api}/{r.Id}/export";
            var note = unclear ? (ar ? "لم أفهم الفترة، فالملف يشمل كل السجلات." : "The period was not understood, so the file has every record.") : null;
            if (from is { } start && to is { } end)
            {
                if (dated) url += string.Create(CultureInfo.InvariantCulture, $"?from={start:yyyy-MM-dd}&to={end:yyyy-MM-dd}");
                note = dated
                    ? (ar ? $"من {Isolated(start)} إلى {Isolated(end)}" : string.Create(CultureInfo.InvariantCulture, $"From {start:yyyy-MM-dd} to {end:yyyy-MM-dd}"))
                    : (ar ? "هذا التقرير لا يُصفّى بالتاريخ." : "This report is not filtered by date.");
            }
            return new AssistantDownload(ar ? Names.FirstOrDefault(n => n.Id == r.Id).Arabic ?? r.Title : r.Title, url, note);
        }).ToList();

        var text = ar
            ? "اضغط «تنزيل» ليصلك الملف بصيغة CSV. للتصفية حسب الموقع أو الحالة استخدم صفحة التقارير."
            : "Press Download to get the CSV file. To filter by site or status, use the reports page.";
        return new("OK", text, [PageSource(access, ar)], [], downloads);
    }

    // Kept left to right inside Arabic text, or the parts of the date are shown in reverse order.
    internal static string Isolated(DateOnly day) => "\u2066" + day.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) + "\u2069";

    private static AssistantSource PageSource(ReportAccess access, bool ar) => new(ar ? "صفحة التقارير" : "Reports page", access.Page!);

    /// <summary>Normalized, with Arabic-Indic digits written as 0-9.</summary>
    private static string Plain(string question)
    {
        var text = new StringBuilder(ArabicText.Normalize(question));
        for (var i = 0; i < text.Length; i++)
            if (text[i] is >= '\u0660' and <= '\u0669') text[i] = (char)('0' + text[i] - '\u0660');
        return text.ToString();
    }

    [GeneratedRegex(@"(اخر|\blast|\bpast) (\d{1,4}) (يوم|ايام|days?)")]
    private static partial Regex LastDays();

    [GeneratedRegex(@"(اخر|\blast|\bpast) (\d{1,3}) (شهر|اشهر|شهور|months?)")]
    private static partial Regex LastMonths();

    [GeneratedRegex(@"منذ|من تاريخ|خلال|بين|شهر|اسبوع|سنه|عام|\b(since|from|between|week|month|year|quarter)\b|\b20\d\d\b")]
    private static partial Regex SomePeriod();

    // The server's filters are whole UTC days, and it refuses a range longer than 3660 of them.
    private static (DateOnly? From, DateOnly? To, bool Unclear) Period(string asked, DateOnly today)
    {
        bool Says(string pattern) => Regex.IsMatch(asked, pattern, RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
        DateOnly Back(int days) => today.AddDays(-Math.Clamp(days - 1, 0, 3660));
        if (LastDays().Match(asked) is { Success: true } d) return (Back(int.Parse(d.Groups[2].Value, CultureInfo.InvariantCulture)), today, false);
        if (LastMonths().Match(asked) is { Success: true } m)
        {
            var since = today.AddMonths(-Math.Clamp(int.Parse(m.Groups[2].Value, CultureInfo.InvariantCulture), 1, 120)).AddDays(1);
            return (since < today.AddDays(-3660) ? today.AddDays(-3660) : since, today, false);
        }
        var month = new DateOnly(today.Year, today.Month, 1);
        if (Says(@"(ال)?شهر (الماضي|السابق|الفايت|اللي فات)|\blast month\b")) return (month.AddMonths(-1), month.AddDays(-1), false);
        if (Says(@"(هذا|هاذا|هاد|هذه) (ال)?شهر|هالشهر|الشهر الحالي|\bthis month\b")) return (month, today, false);
        if (Says(@"(اخر|الماضي) اسبوع|(ال)?اسبوع (الماضي|الفايت)|\b(last|past) week\b")) return (Back(7), today, false);
        if (Says(@"(هذا|هاد) (ال)?اسبوع|هالاسبوع|\bthis week\b")) return (today.AddDays(-(int)today.DayOfWeek), today, false);
        if (Says(@"(هذا|هذه|هاي|هاد) (ال)?(عام|سنه)|هالسنه|السنه الحاليه|\bthis year\b")) return (new DateOnly(today.Year, 1, 1), today, false);
        if (Says(@"امبارح|البارحه|(^|\s)امس(\s|$)|\byesterday\b")) return (today.AddDays(-1), today.AddDays(-1), false);
        if (Says(@"(^|\s)اليوم(\s|$)|\btoday\b")) return (today, today, false);
        return (null, null, SomePeriod().IsMatch(asked));
    }
}
