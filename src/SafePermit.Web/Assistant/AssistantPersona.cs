using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// The assistant's name is Saif («سيف»). It may be called by name at the start of a question; the name is taken off before anything reads the
/// question. The English word "safe" is never taken for the name: "Safe to start?" has to reach the safety answer whole.
/// </summary>
public static partial class AssistantPersona
{
    [GeneratedRegex(@"^\W*(?:(?:يا|hey|ok|okay)\s+)?(?:سيف|saif)\b(?!\s+الدين\b)\W*", RegexOptions.IgnoreCase)]
    private static partial Regex Called();

    [GeneratedRegex(@"\s+(?:يا\s+)?(?:سيف|saif)$")]
    private static partial Regex CalledAfter();

    /// <summary>The question without the name it was called by. Empty when only the name was said.</summary>
    public static string WithoutName(string question)
    {
        var called = Called().Match(question);
        return called.Success ? question[called.Length..].Trim() : question.Trim();
    }

    private static readonly HashSet<string> Hello = [.. "مرحبا|اهلا|اهلا وسهلا|هلا|السلام عليكم|صباح الخير|مساء الخير|كيفك|كيف حالك|hello|hi|good morning|good evening|how are you".Split('|')];
    private static readonly HashSet<string> Thanks = [.. "شكرا|شكرا لك|يعطيك العافيه|thanks|thank you".Split('|')];
    private static readonly HashSet<string> Who = [.. "شو اسمك|ما اسمك|ايش اسمك|مين انت|من انت|عرف عن نفسك|who are you|what is your name|what's your name|whats your name".Split('|')];

    /// <summary>A greeting, a thank-you or the bare name, answered at once. Only when that is all that was said; anything else is null.</summary>
    public static AssistantAnswer? SmallTalk(string said, string language)
    {
        var ar = language == "ar";
        var plain = CalledAfter().Replace(ArabicText.Normalize(said).Trim(' ', '.', '،', ',', '!', '؟', '?'), "").TrimEnd(' ', '،', ',');
        var text = plain.Length == 0 ? ar ? "نعم، أنا معك. تفضّل." : "Yes, I'm here. Go ahead."
            : Hello.Contains(plain) ? ar ? "أهلًا بك! كيف أقدر أساعدك؟" : "Hello! How can I help?"
            : Thanks.Contains(plain) ? ar ? "على الرحب والسعة." : "You're welcome."
            : Who.Contains(plain) ? ar ? "أنا سيف، مساعد SafePermit. أفتح لك الصفحات، وأجيبك من سجلاتك، وأجهّز لك العمليات لتؤكدها أنت. لا أعتمد تصريحًا ولا أفعّله."
                    : "I'm Saif, the SafePermit assistant. I open pages, answer from your records and prepare operations for you to confirm. I do not approve or activate permits."
            : null;
        return text is null ? null : new("OK", text, [], []);
    }
}

/// <summary>The words said once after signing in: the person's name, and what waits for them by the same rule as every other answer. No model.</summary>
public sealed class AssistantGreeting(SafePermitDbContext db, AccessContext access, AssistantRecords records)
{
    public async Task<string> TextAsync(string language, string userId, CancellationToken cancel)
    {
        var ar = language == "ar";
        var full = (await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.FullName).SingleOrDefaultAsync(cancel) ?? "").Trim();
        var first = full.Split(' ', 2)[0];
        var name = first.Length > 1 ? first : full;
        var hello = name.Length == 0 ? ar ? "أهلًا بك! أنا سيف." : "Welcome! I'm Saif." : ar ? $"أهلًا {name}! أنا سيف." : $"Welcome, {name}! I'm Saif.";
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } permits)
            return hello + (ar ? " كيف أقدر أساعدك؟" : " How can I help?");

        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var count = await permits.CountAsync(AssistantRecords.Yours(userId, supervisor, admin, safety), cancel);
        // The list of tasks is cut short, so they are mentioned and not counted.
        var tasks = (await records.ForAsync(userId, "what is waiting for me", language, cancel)).Records.Any(r => r.Kind == "task" && r.WaitingForYou);
        return hello + " " + Waiting(count, ar) + (tasks ? ar ? " وعندك مهام تنتظر منك إجراءً." : " You also have tasks to act on." : "");
    }

    public static string Waiting(int count, bool ar) => (count, ar) switch
    {
        (0, true) => "لا يوجد الآن تصريح ينتظر إجراءً منك.",
        (1, true) => "عندك تصريح واحد ينتظرك.",
        (2, true) => "عندك تصريحان ينتظرانك.",
        ( <= 10, true) => $"عندك {count} تصاريح تنتظرك.",
        (_, true) => $"عندك {count} تصريحًا ينتظرك.",
        (0, false) => "No permit is waiting for you right now.",
        (1, false) => "One permit is waiting for you.",
        _ => $"{count} permits are waiting for you.",
    };
}

/// <summary>"Open the notifications": a page from this fixed list, by the person's own role. The words never become an address.</summary>
public static partial class AssistantPages
{
    /// <summary><c>Also</c>: other names people say for the page, separated by "|".</summary>
    public sealed record Entry(string Role, string Url, string En, string Ar, string Also = "");

    private const string Command = "/safety/risk-command-center/#";

    public static readonly IReadOnlyList<Entry> All =
    [
        new(RoleKeys.Worker, "/worker/dashboard/", "Dashboard", "لوحة التحكم", "الرئيسية|home"),
        new(RoleKeys.Worker, "/worker/tasks/", "Work assignments", "تكليفات العمل", "المهام|مهامي|tasks|my tasks"),
        new(RoleKeys.Worker, "/worker/permits/", "My permits", "تصاريحي", "التصاريح|كل تصاريحي|تتبع الموافقات|permits|all my permits|approval tracking"),
        new(RoleKeys.Worker, "/worker/permits/?status=draft", "Drafts", "المسودات", "مسوداتي|my drafts"),
        new(RoleKeys.Worker, "/worker/permits/?status=returned", "Needs correction", "مطلوب تصحيح", "المعادة|التصاريح المعادة|returned permits"),
        new(RoleKeys.Worker, "/worker/permits/?status=rejected", "Rejected", "المرفوضة", "التصاريح المرفوضة|rejected permits"),
        new(RoleKeys.Worker, "/worker/permits/?status=ready", "Awaiting activation", "بانتظار التفعيل"),
        new(RoleKeys.Worker, "/worker/permits/?status=active", "Active work", "العمل النشط", "التصاريح النشطة|active permits"),
        new(RoleKeys.Worker, "/worker/permits/?status=stopped", "Stopped work", "أعمال تم إيقافها", "التصاريح الموقوفة|الأعمال الموقوفة|stopped permits"),
        new(RoleKeys.Worker, "/worker/safety-guidance/", "Safety guidance", "إرشادات السلامة"),
        new(RoleKeys.Worker, "/worker/notifications/", "Notifications", "الإشعارات", "التنبيهات"),
        new(RoleKeys.Worker, "/worker/profile/", "Profile", "الملف الشخصي", "ملفي|حسابي|my profile"),
        new(RoleKeys.Worker, "/worker/assistant/", "Smart assistant", "المساعد الذكي", "المساعد|assistant"),

        new(RoleKeys.Supervisor, "/supervisor/dashboard/", "Dashboard", "لوحة التحكم", "الرئيسية|home"),
        new(RoleKeys.Supervisor, "/supervisor/review-queue/", "Pending reviews", "مراجعات معلّقة", "المراجعات|المراجعات المعلقة|reviews"),
        new(RoleKeys.Supervisor, "/supervisor/history/", "Reviewed permits", "تصاريح تمت مراجعتها", "سجل المراجعات|review history"),
        new(RoleKeys.Supervisor, "/supervisor/history/?status=returned", "Returned permits", "تصاريح مُعادة", "المعادة|التصاريح المعادة"),
        new(RoleKeys.Supervisor, "/supervisor/assignments/", "Work assignments", "تكليفات العمل", "المهام|tasks"),
        new(RoleKeys.Supervisor, "/supervisor/assignments/?view=reports", "Final report review", "مراجعة تقارير الإنجاز", "تقارير الإنجاز|final reports"),
        new(RoleKeys.Supervisor, "/supervisor/active-supervision/", "Active supervision", "الإشراف النشط"),
        new(RoleKeys.Supervisor, "/supervisor/notifications/", "Notifications", "الإشعارات", "التنبيهات"),
        new(RoleKeys.Supervisor, "/supervisor/profile/", "Profile", "الملف الشخصي", "ملفي|حسابي|my profile"),
        new(RoleKeys.Supervisor, "/supervisor/assistant/", "Smart assistant", "المساعد الذكي", "المساعد|assistant"),

        new(RoleKeys.SafetyOfficer, "/safety/dashboard/", "Safety dashboard", "لوحة السلامة", "لوحة التحكم|الرئيسية|dashboard|home"),
        new(RoleKeys.SafetyOfficer, "/safety/review-queue/", "Pending safety reviews", "مراجعات سلامة معلّقة", "المراجعات|المراجعات المعلقة|reviews|pending reviews"),
        new(RoleKeys.SafetyOfficer, Command + "indicators", "Risk indicators", "مؤشرات المخاطر", "تحليلات المخاطر|مركز المخاطر|risk intelligence|risk command center"),
        new(RoleKeys.SafetyOfficer, Command + "gates", "Permit safety gates", "بوابات سلامة التصاريح", "فحوص السلامة|البوابات|safety checks|safety gates"),
        new(RoleKeys.SafetyOfficer, "/safety/history/", "Review history", "سجل المراجعات"),
        new(RoleKeys.SafetyOfficer, Command + "risks", "Risk register", "سجل المخاطر"),
        new(RoleKeys.SafetyOfficer, Command + "zones", "Zone risks", "مخاطر المناطق", "خريطة المخاطر|live risk map|risk map"),
        new(RoleKeys.SafetyOfficer, Command + "conflicts", "SIMOPS conflicts", "تعارضات SIMOPS", "تعارض الأعمال|التعارضات|conflicts"),
        new(RoleKeys.SafetyOfficer, Command + "isolations", "Digital LOTO", "LOTO الرقمي", "عزل الطاقة|العزل|loto|isolations"),
        new(RoleKeys.SafetyOfficer, Command + "passports", "Safety passports", "جوازات السلامة", "الجوازات|passports"),
        new(RoleKeys.SafetyOfficer, Command + "stopworks", "Stop-Work center", "مركز إيقاف العمل", "الإيقاف والاستئناف|stop work center|stop and resume"),
        new(RoleKeys.SafetyOfficer, "/safety/controlled-resume/", "Controlled resume", "الاستئناف المنضبط"),
        new(RoleKeys.SafetyOfficer, Command + "incidents", "Incidents & near misses", "الحوادث وشبه الحوادث", "الحوادث|الحوادث والإجراءات|incidents|incidents and actions"),
        new(RoleKeys.SafetyOfficer, Command + "actions", "Compliance & actions", "الامتثال والإجراءات", "الإجراءات التصحيحية|corrective actions"),
        new(RoleKeys.SafetyOfficer, "/safety/notifications/", "Notifications", "الإشعارات", "التنبيهات"),
        new(RoleKeys.SafetyOfficer, "/safety/profile/", "Profile", "الملف الشخصي", "ملفي|حسابي|my profile"),
        new(RoleKeys.SafetyOfficer, "/safety/assistant/", "Smart assistant", "المساعد الذكي", "المساعد|assistant"),

        new(RoleKeys.Admin, "/admin/dashboard/", "Admin dashboard", "لوحة الإدارة", "لوحة التحكم|الرئيسية|dashboard|home"),
        new(RoleKeys.Admin, "/admin/pending-permits/", "Pending final approvals", "موافقات نهائية معلّقة", "الموافقات|الموافقات المعلقة|pending approvals|approvals"),
        new(RoleKeys.Admin, "/admin/active-permits/", "Permit control", "التحكم بالتصاريح", "التصاريح|permits"),
        new(RoleKeys.Admin, "/admin/active-permits/?status=approved", "Activation checks", "فحوص التفعيل", "بانتظار التفعيل|awaiting activation"),
        new(RoleKeys.Admin, "/admin/active-permits/?view=closure", "Final reports & closure", "التقارير النهائية والإغلاق", "التقارير النهائية|الإغلاق|تقارير وإغلاق|final reports|closure|reports & closure"),
        new(RoleKeys.Admin, "/admin/active-permits/?status=stopped", "Stopped / on hold", "موقوفة / معلّقة", "الموقوفة|التصاريح الموقوفة|stopped permits"),
        new(RoleKeys.Admin, "/admin/ptw-readiness/", "PTW readiness", "جاهزية دورة التصاريح", "جاهزية التصاريح"),
        new(RoleKeys.Admin, "/admin/messages/", "Messages", "الرسائل"),
        new(RoleKeys.Admin, "/admin/users/", "Users & roles", "المستخدمون والأدوار", "المستخدمين|المستخدمين والأدوار|الموظفين|users"),
        new(RoleKeys.Admin, "/admin/sites-areas/", "Sites & areas", "المواقع والمناطق", "المواقع|المناطق|sites|areas"),
        new(RoleKeys.Admin, "/admin/permit-types/", "Permit types", "أنواع التصاريح"),
        new(RoleKeys.Admin, "/admin/reports-audit/", "Reports & audit", "التقارير والتدقيق", "سجل التدقيق|audit|audit log"),
        new(RoleKeys.Admin, "/admin/reports/", "Operational reports", "التقارير التشغيلية", "التقارير|reports"),
        new(RoleKeys.Admin, "/admin/notifications/", "Notifications", "الإشعارات", "التنبيهات"),
        new(RoleKeys.Admin, "/admin/subscription/", "Subscription & invoices", "الاشتراك والفواتير", "الاشتراك|الفواتير|subscription|invoices"),
        new(RoleKeys.Admin, "/admin/settings/", "Settings", "الإعدادات"),
        new(RoleKeys.Admin, "/admin/profile/", "Profile", "الملف الشخصي", "ملفي|حسابي|my profile"),
        new(RoleKeys.Admin, "/admin/assistant/", "Smart assistant", "المساعد الذكي", "المساعد|assistant"),

        new(RoleKeys.PlatformOwner, "/platform-owner/dashboard/", "Overview", "المتابعة", "لوحة التحكم|الرئيسية|dashboard|home"),
        new(RoleKeys.PlatformOwner, "/platform-owner/requests/", "Requests", "الطلبات"),
        new(RoleKeys.PlatformOwner, "/platform-owner/companies/", "Customers", "العملاء", "الشركات|companies"),
        new(RoleKeys.PlatformOwner, "/platform-owner/quotes/", "Quotations", "العروض", "عروض الأسعار|quotes"),
        new(RoleKeys.PlatformOwner, "/platform-owner/subscriptions/", "Agreements", "الاتفاقات", "الاشتراكات|subscriptions"),
        new(RoleKeys.PlatformOwner, "/platform-owner/invoices/", "Invoices", "الفواتير"),
        new(RoleKeys.PlatformOwner, "/platform-owner/reports/", "Reports", "التقارير"),
        new(RoleKeys.PlatformOwner, "/platform-owner/audit/", "History", "السجل", "سجل التدقيق|audit|audit log"),
        new(RoleKeys.PlatformOwner, "/platform-owner/profile/", "Profile", "الملف الشخصي", "ملفي|حسابي|my profile"),
    ];

    private const string Asking = @"^(?:(?:هل|ممكن|بتقدر|تقدر|لو سمحت|من فضلك|بدي|بدي اياك|بدك|اريد|اريدك|فيك|بتقدر|please|can you|could you|i want to|i want you to|let s|let's)\s+)*";
    private const string Named_ = @"(?:لي\s+|لنا\s+)?(?:(?:علي|الي|ع|the|my)\s+)?(?<sheet>(?:ال|لل|ل|عال)?(?:صفحه|قائمه|شاشه)(?:\s+|$))?(?:(?:ال|the\s+|my\s+)(?=$))?(?<page>.*?)(?<sheet>\s+(?:page|screen))?(?:\s+(?:لو سمحت|من فضلك|بسرعه|please|now|هلا|هسا|الان))*$";

    [GeneratedRegex(Asking + @"(?:ا?فتح(?:لي|يلي|لنا)|افتح|افتحي|[تن]فتح(?:لي|لنا)?|خذني|خدني|تاخذني|تاخدني|وديني|ودني|توديني|انتقل|انقلني|روح|روحلي|اروح|نروح|رجعني|ادخلني|دخلني|(?:ادخل|فوت|خش|تعال|ارجع|نرجع)(?=\s+(?:(?:علي|الي|ع)\s|لل|لصفحه|عال))|حول(?:ني|لي)?(?=\s+(?:(?:علي|الي)\s+)?(?:ال|لل|ل)?صفحه\s)|open(?: up)?|go(?: back)? to|go(?=\s+home$)|take me(?: back)? to|bring up|navigate to)\s+" + Named_)]
    private static partial Regex Opens();

    // Words that also ask for other things ("show the warnings"), or no verb at all: only with the word "page" beside them.
    [GeneratedRegex(Asking + @"(?:(?:اعرض|اعرضلي|ورجيني|وريني|فرجيني|شوف|اشوف|جيب|جيبلي|هات|show(?: me)?|see|view)\s+)?" + Named_)]
    private static partial Regex Shows();

    // "الإشعارات", "إشعارات" and "للإشعارات" are one name; so are "&" and "and".
    private static string Key(string name) => string.Join(' ', ArabicText.Normalize(name).Replace("&", "and").Replace('-', ' ')
        .Split([' ', '.', '،', ',', '!', '؟', '?'], StringSplitOptions.RemoveEmptyEntries)
        .Select(w => w.StartsWith("لل", StringComparison.Ordinal) && w.Length > 4 ? w[2..] : w.StartsWith("عال", StringComparison.Ordinal) && w.Length > 6 ? w[3..] : w.StartsWith("وال", StringComparison.Ordinal) && w.Length > 5 ? "و" + w[3..]
            : w.StartsWith("ال", StringComparison.Ordinal) && w.Length > 4 ? w[2..] : w));

    /// <summary>The page named in "open …", as compared with the list. Null when nothing was asked to be opened.</summary>
    private static string? Named(string question)
    {
        var asked = Opens().Match(Plain(question));
        return asked.Success ? Key(asked.Groups["page"].Value) : null;
    }

    private static string Plain(string question) =>
        string.Join(' ', ArabicText.Normalize(question).Split([' ', '،', ','], StringSplitOptions.RemoveEmptyEntries)).Trim('.', '!', '؟', '?', ' ');

    // "The settings page", with or without "show me".
    private static string? Shown(string question) => Shows().Match(Plain(question)) is { Success: true } asked && asked.Groups["sheet"].Success ? Key(asked.Groups["page"].Value) : null;

    // An installation administrator uses the administrator's workspace.
    private static IEnumerable<Entry> Of(IReadOnlySet<string> roles) =>
        All.Where(p => roles.Contains(p.Role) || (p.Role == RoleKeys.Admin && roles.Contains(RoleKeys.SystemAdmin)));

    private static IEnumerable<string> Names(Entry page) => $"{page.En}|{page.Ar}|{page.Also}".Split('|', StringSplitOptions.RemoveEmptyEntries).Select(Key);

    public static Entry? Find(string question, IReadOnlySet<string> roles) =>
        (Named(question) ?? Shown(question)) is { Length: > 0 } said ? Of(roles).FirstOrDefault(p => Names(p).Contains(said)) : null;

    /// <summary>
    /// "Show me the notifications", or only "notifications": the page of exactly that name. Asked last, when nothing else answers the words.
    /// </summary>
    public static AssistantAnswer? Loosely(string question, string language, IReadOnlySet<string> roles) =>
        Shows().Match(Plain(question)) is { Success: true } asked && Key(asked.Groups["page"].Value) is { Length: > 0 } said
            && Of(roles).FirstOrDefault(p => Names(p).Contains(said)) is { } page ? Opening(page, language == "ar") : null;

    /// <summary>
    /// The pages that may have been meant when no name fits exactly: a part of a name, or a word written or heard slightly differently.
    /// At most three, nearest first. A number means a record and not a page.
    /// </summary>
    public static IReadOnlyList<Entry> Near(string question, IReadOnlySet<string> roles) => [.. Scored(question, roles).Take(3).Select(x => x.Page)];

    private static List<(Entry Page, double Score)> Scored(string question, IReadOnlySet<string> roles)
    {
        if (Named(question) is not { Length: > 0 } said || said.Any(char.IsDigit)) return [];
        var words = said.Split(' ');
        return [.. Of(roles).Select(p => (Page: p, Score: Names(p).Max(n => Likeness(words, n.Split(' ')))))
            .Where(x => x.Score >= .5).OrderByDescending(x => x.Score)];
    }

    // The share of words the two names have in common.
    private static double Likeness(string[] said, string[] name) =>
        2.0 * said.Count(w => name.Any(n => Alike(w, n))) / (said.Length + name.Length);

    // One letter apart in a word of four or more, two in a word of eight or more.
    internal static bool Alike(string a, string b)
    {
        var allowed = Math.Min(a.Length, b.Length) switch { >= 8 => 2, >= 4 => 1, _ => 0 };
        if (a == b) return true;
        if (Math.Abs(a.Length - b.Length) > allowed) return false;
        var row = Enumerable.Range(0, b.Length + 1).ToArray();
        for (var i = 1; i <= a.Length; i++)
        {
            var corner = row[0];
            row[0] = i;
            for (var j = 1; j <= b.Length; j++)
                (corner, row[j]) = (row[j], Math.Min(Math.Min(row[j], row[j - 1]) + 1, corner + (a[i - 1] == b[j - 1] ? 0 : 1)));
        }
        return row[b.Length] <= allowed;
    }

    /// <summary>
    /// A whole name with only a letter wrong is that page, and so is the only page most of the words fit. Anything less is asked back, "Did you mean …?", and nothing opens until one is chosen.
    /// A page that is not there, or not this account's, is said to be so.
    /// </summary>
    public static AssistantAnswer? DidYouMean(string question, string language, IReadOnlySet<string> roles)
    {
        var ar = language == "ar";
        if (Scored(question, roles).Where(x => x.Score >= 1).ToList() is [var only]) return Opening(only.Page, ar);
        if (Scored(question, roles) is [{ Score: >= .66 } alone]) return Opening(alone.Page, ar);
        var near = Near(question, roles);
        if (near.Count == 0) return Missing(question, ar, roles);
        var names = string.Join(ar ? " أو " : " or ", near.Select(p => ar ? $"«{p.Ar}»" : p.En));
        return new("OK", ar ? $"تقصد {names}؟" : $"Did you mean {names}?", [], [], null,
            [.. near.Select(p => new AssistantAction("choose", ar ? p.Ar : p.En, ar ? p.Ar : p.En, p.Url))]);
    }

    private static AssistantAnswer? Missing(string question, bool ar, IReadOnlySet<string> roles)
    {
        var shown = Shown(question);
        var said = Named(question) ?? shown;
        if (said is null || said.Any(char.IsDigit)) return null;
        // Without the word "page" it is refused only when it is a page of another role.
        var others = said.Length > 0 && All.Any(p => Names(p).Contains(said));
        var sheet = shown is not null || Opens().Match(Plain(question)).Groups["sheet"].Success;
        if (!others && !sheet) return null;
        var names = string.Join(ar ? "، " : ", ", Of(roles).Select(p => ar ? p.Ar : p.En));
        var first = said.Length == 0 ? ar ? "أي صفحة تريد؟" : "Which page would you like?"
            : others ? ar ? "هذه الصفحة ليست من صفحات حسابك." : "That page is not one of your account's pages."
            : ar ? "لا أجد صفحة بهذا الاسم." : "I cannot find a page with that name.";
        return new("OK", first + (ar ? " أستطيع أن أفتح لك: " : " I can open: ") + names + ".", [], []);
    }

    public static AssistantAnswer? Answer(string question, string language, IReadOnlySet<string> roles) =>
        Find(question, roles) is { } page ? Opening(page, language == "ar") : null;

    private static AssistantAnswer Opening(Entry page, bool ar)
    {
        return new("OK", ar ? $"أفتح لك «{page.Ar}»." : $"Opening {page.En}.", [], [], null,
            [new AssistantAction("open", ar ? page.Ar : page.En, ar ? "افتح الصفحة" : "Open the page", page.Url)]);
    }
}
