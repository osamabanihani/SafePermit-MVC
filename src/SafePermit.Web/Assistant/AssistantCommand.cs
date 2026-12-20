using System.Globalization;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Assistant;

public enum AssistantOp { None, Site, Area, PermitType, User, Task, Permit, Stop, Decision }

/// <summary>
/// Reads a command out of the person's own question, and nothing else: no history, record title or model output reaches this class. Every
/// value it returns is text the person typed; what it cannot find stays empty.
/// </summary>
public sealed class AssistantCommand
{
    private const RegexOptions Options = RegexOptions.CultureInvariant;
    private static readonly TimeSpan Limit = TimeSpan.FromSeconds(1);

    /// <summary>The question without vowel marks, with 0-9 digits.</summary>
    private readonly string _raw;
    /// <summary>The same, letter for letter, lower-cased and with Arabic spelling variants folded, so positions match <see cref="_raw"/>.</summary>
    private readonly string _plain;
    private readonly int _objectEnd;

    public AssistantOp Op { get; }

    public AssistantCommand(string question)
    {
        _raw = string.Concat(Regex.Replace(question, "[\\u064B-\\u065F\\u0670\\u0640]", "", Options, Limit)
            .Select(c => c is >= '\u0660' and <= '\u0669' ? (char)('0' + c - '\u0660') : c));
        _plain = string.Concat(_raw.Select(c => c switch { 'أ' or 'إ' or 'آ' => 'ا', 'ة' => 'ه', 'ى' => 'ي', _ => char.ToLowerInvariant(c) }));
        (Op, _objectEnd) = Detect();
    }

    private Match Find(string pattern) => Regex.Match(_plain, pattern, Options, Limit);
    private bool Says(string pattern) => Find(pattern).Success;

    private (AssistantOp, int) Detect()
    {
        // How, why, where, who and whether are questions, and the guide answers them.
        if (Says(@"(^|[\s،؟?])(و)?(كيف|ليش|لماذا|متي|وين|اين|هل|شو|ماذا|مين|how|why|where|when|what|who)([\s،؟?]|$)")) return (AssistantOp.None, 0);
        if (Says(@"(^|\s)(و)?(اوقف|وقف|وقفوا|اوقفوا|ايقاف)\s+(ال)?(عمل|شغل|تصريح)|\b(stop|halt)\s+(the\s+|this\s+)?(work|permit|job)\b")) return (AssistantOp.Stop, 0);
        if (Says(@"(^|\s)(و)?(وافق( علي)?|اعتمد|فعل|ارفض|ارجع|اغلق|سكر|استانف|الغ|الغي)\s+(علي\s+)?(ال)?(تصريح|تصاريح|عمل|شغل)|\b(approve|activate|reject|return|close|resume|cancel)\b.{0,20}\b(permit|work)\b")) return (AssistantOp.Decision, 0);

        const string things = @"(?<type>نوعا? (ال)?(تصاريح|تصريح)|permit type)|(?<area>منطقه( عمل)?|(work )?area)|(?<site>موقعا?|(work )?site)|(?<task>مهمه|task)"
            + @"|(?<user>موظف(ه|ا)?|مستخدم(ه|ا)?|عامل(ه|ا)?|مشرفا?|حسابا?|employee|user|worker|supervisor|account)|(?<permit>تصريح(ي|ا)?|permit)";
        const string filler = @"(\s+(لي|لنا|a|an|the|me|my|new))*\s+(ال)?";
        const string make = @"(^|\s)(و)?((اضف|اضيف|تضيف|نضيف|ضيف|ضيفي|انشئ|انشي|تنشئ|اعمل|تعمل|اعملي|سجل|تسجل|جهز|تجهز|ابدا|ابدي)(لي|لنا)?|add|create|register|make|start|prepare)";
        var found = Find(make + filler + "(" + things + @")(?=$|[\s،,.:؟?])");
        if (!found.Success) found = Find(@"(^|\s)(بدي|اريد|ابغي)" + filler + "(" + things + @")\s+(جديد(ه|ا)?)(?=$|[\s،,.:؟?])");
        if (!found.Success) return (AssistantOp.None, 0);
        var op = found.Groups["type"].Success ? AssistantOp.PermitType : found.Groups["area"].Success ? AssistantOp.Area
            : found.Groups["site"].Success ? AssistantOp.Site : found.Groups["task"].Success ? AssistantOp.Task
            : found.Groups["user"].Success ? AssistantOp.User : AssistantOp.Permit;
        var thing = new[] { "type", "area", "site", "task", "user", "permit" }.Select(n => found.Groups[n]).First(g => g.Success);
        return (op, thing.Index + thing.Length);
    }

    private string Slice(int start, int end, int max)
    {
        var text = _raw[start..end].Trim(' ', '"', '\'', '«', '»', '-', ':', '،', ',', '.');
        return text.Length <= max ? text : text[..max];
    }

    private string Group(string pattern, int max)
    {
        var m = Find(pattern);
        return m.Success ? Slice(m.Groups["v"].Index, m.Groups["v"].Index + m.Groups["v"].Length, max) : "";
    }

    // Where a name ends: at the next thing the sentence goes on to say.
    private const string Stops = @"\s+(ب?(ال)?كود|ب?(ال)?رمز|و?رقمه|رقم|ب?(ال)?موقع|ب?(ال)?منطقه|في|من|بكرا|بكره|غدا|اليوم|بعد|يوم|تاريخ|الساعه|للعامل|للعمال|لعامل|مع"
        + @"|و?ايميله?|و?(ال)?بريده?|و?هاتفه?|و?تلفونه?|جوال|ب?(ال)?قسم|و?(ال)?وصفه?ا?|نوع|ب?دور|with|code|in|at|on|from|tomorrow|today|email|phone|department|description|employee id)(?=$|[\s:،,.])"
        + @"|[،,.;:؟?]|\s+\d{1,2}:\d{2}";

    /// <summary>The name or title: what follows "called" or "اسمه", otherwise what follows the thing being created.</summary>
    public string Name(int max)
    {
        var marker = Find(@"(^|\s)(اسمها|اسمه|باسم|بعنوان|عنوانها|عنوانه|called|named|titled)\s*:?\s*");
        var start = marker.Success ? marker.Index + marker.Length : _objectEnd;
        var lead = Regex.Match(_plain[start..], @"^(\s|:|-|جديد(ه|ا)?(?=$|\s)|new\s|for\s|to\s|ل(?=(فحص|تنظيف|صيانه|تركيب|اصلاح|تبديل|تغيير|دهان|حفر|رفع|عزل|قص|تمديد)))*", Options, Limit);
        start += lead.Length;
        var stop = Regex.Match(_plain[start..], "(" + Stops + ")", Options, Limit);
        if (stop.Success && stop.Index == 0) return "";
        // A name that is only the next keyword ("... جديد بكرا") is no name.
        var text = Slice(start, stop.Success ? start + stop.Index : _raw.Length, max);
        return Regex.IsMatch(" " + _plain[start..], "^(" + Stops + ")", Options, Limit) || text.Length < 2 ? "" : text;
    }

    public string Code => Group(@"(كود|رمزه?|code)\s*[:=]?\s*(?<v>[a-z0-9][a-z0-9_-]{0,29})", 30);
    public string Description(int max) => Group(@"(وصفه|وصفها|الوصف|وصف|description)\s*[:=]?\s*(?<v>.+)$", max);
    public string Email => Group(@"(?<v>[a-z0-9._+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+)", 100);
    public string Phone => Group(@"(?<v>(\+|00)\d[\d ]{6,14}\d|\b07\d{8}\b)", 20).Replace(" ", "");
    public string EmployeeId => Group(@"(?<v>\b[a-z]{2,6}-\d{2,8}\b)", 20);
    public string Department => Group(@"(قسم|department)\s+(?<v>[^\s،,.]+)", 60);

    /// <summary>Days from today, or a date as typed. The page turns it into its own local date.</summary>
    public (int? Offset, string Date) Day()
    {
        if (Group(@"(?<v>\b20\d\d-\d\d-\d\d\b)", 10) is { Length: 10 } date) return (null, date);
        if (Says(@"بعد (بكرا|بكره|غدا)|day after tomorrow")) return (2, "");
        if (Says(@"(^|\s)(بكرا|بكره|غدا)($|\s)|\btomorrow\b")) return (1, "");
        return Says(@"(^|\s)اليوم($|\s)|\btoday\b") ? (0, "") : (null, "");
    }

    /// <summary>"من 8 الى 4" is eight to sixteen hundred, as it is read on a shift; an end that still is not after the start is left empty.</summary>
    public (string From, string To) Times()
    {
        const string part = @"(صباحا|الصبح|مساء|المسا|am|pm)?";
        var m = Find(@"(من|from)\s+(الساعه\s+)?(?<h1>\d{1,2})(:(?<m1>\d\d))?\s*(?<p1>" + part + @")\s*(الي|لحد|حتي|ل(?=\s*\d)|-|to|until)\s*(الساعه\s+)?(?<h2>\d{1,2})(:(?<m2>\d\d))?\s*(?<p2>" + part + ")");
        if (!m.Success) return ("", "");
        int Number(string g) => m.Groups[g].Success && m.Groups[g].Value.Length > 0 ? int.Parse(m.Groups[g].Value, CultureInfo.InvariantCulture) : 0;
        int Hour(string g, string p) => Number(g) is var h && h < 12 && m.Groups[p].Value is "مساء" or "المسا" or "pm" ? h + 12 : h;
        var (from, to, fromMinute, toMinute) = (Hour("h1", "p1"), Hour("h2", "p2"), Number("m1"), Number("m2"));
        if (from > 23 || to > 23 || fromMinute > 59 || toMinute > 59) return ("", "");
        if (to <= from && m.Groups["p2"].Value.Length == 0 && to + 12 <= 23 && to + 12 > from) to += 12;
        static string Clock(int h, int min) => string.Create(CultureInfo.InvariantCulture, $"{h:00}:{min:00}");
        return (Clock(from, fromMinute), to * 60 + toMinute > from * 60 + fromMinute ? Clock(to, toMinute) : "");
    }

    /// <summary>The one row the person named by its name or code; none when nothing or more than one matches.</summary>
    public T? Named<T>(IEnumerable<T> rows, Func<T, string> name, Func<T, string> code) where T : class
    {
        var hits = rows.Where(r => Contains(name(r)) || (code(r).Length > 1 && Says(@"(^|\s)" + Regex.Escape(code(r).ToLowerInvariant()) + @"($|[\s،,.])"))).Take(2).ToList();
        return hits.Count == 1 ? hits[0] : null;
    }

    public bool Contains(string name) => name.Length > 1 && _plain.Contains(new AssistantCommand(name)._plain, StringComparison.Ordinal);

    // A work type decides the checklist, so only a type said by its own name counts, never one guessed from the job.
    private static readonly (string Said, string InName)[] Types =
    [
        (@"(عمل|اعمال) (ال)?ساخن", "hot"), (@"(عمل|اعمال) (ال)?كهربا", "electric"), (@"(اماكن|فراغات|مكان) (ال)?(مغلق|محصور)", "confined"),
        (@"(العمل|عمل|اعمال) (علي|في) (ال)?(ارتفاع|مرتفعات)", "height"), (@"(اعمال |عمل )(ال)?حفر", "excavat"), (@"(عمليات|اعمال) (ال)?رفع", "lift"),
    ];

    public T? WorkType<T>(IReadOnlyList<T> types, Func<T, string> name, Func<T, string> code) where T : class
    {
        if (Named(types, name, code) is { } named) return named;
        var said = Types.Where(t => Says(t.Said)).Select(t => t.InName).ToList();
        var hits = types.Where(t => said.Any(s => name(t).Contains(s, StringComparison.OrdinalIgnoreCase))).Take(2).ToList();
        return hits.Count == 1 ? hits[0] : null;
    }
}
