using System.Text;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Assistant;

/// <summary>Arabic is typed with and without hamza, taa marbuta and diacritics; matching ignores those differences.</summary>
public static partial class ArabicText
{
    [GeneratedRegex("[\u064B-\u065F\u0670\u0640]")] private static partial Regex Marks();

    public static string Normalize(string value)
    {
        var text = new StringBuilder(Marks().Replace(value.ToLowerInvariant(), ""));
        return text.Replace('أ', 'ا').Replace('إ', 'ا').Replace('آ', 'ا').Replace('ة', 'ه').Replace('ى', 'ي').ToString();
    }
}

/// <summary>
/// The assistant explains the system; it never says work is safe or may start. Questions asking for that get a fixed answer without a model
/// call, and a model answer that reads as a clearance is thrown away. Patterns are matched against <see cref="ArabicText.Normalize"/>d text.
/// </summary>
public static partial class AssistantSafety
{
    [GeneratedRegex(@"\bis (it|this|the work) safe\b|\b(can|may) (i|we) (start|begin|proceed)\b|\b(approve|activate|authorize) (it|this|my|the) |هل (العمل |الوضع |المكان )?امن|هل (استطيع|يمكنني|فيني|بقدر) (ان )?(ابدا|البدء|اباشر)|^(وافق|اعتمد|فعل) ")]
    private static partial Regex Asks();

    // The same question in everyday wording. "How" before it makes it a question of use, and so does the paperwork after it ("start a new
    // permit"). These only add to what Asks() refuses.
    [GeneratedRegex(@"(?<!كيف )\b(هل|بقدر|اقدر|بنقدر|نقدر|فيني|فينا|ممكن|يمكنني|يمكننا|استطيع|نستطيع|يصير|بصير|بيصير|مسموح|مسموحلي|ينفع|بينفع|يسمح|بيسمح|يسمحلي|بيسمحلي|يحق|بحقلي|عادي|قادر|قادره|جاهز|امن)\s+((لي|لنا|النا)\s+)?((ان|اني|انه)\s+)?(ابدا|نبدا|ابلش|نبلش|اباشر|نباشر|اشتغل|نشتغل|اكمل|نكمل|استانف|البدء)\b(?!\s+(ب)?(ال)?(تعبئه|كتابه|انشاء|اعداد|نموذج|طلب|تقرير)\b)(?!\s+(ب)?(ال)?(تصريح|مهمه|تكليف)\s+(ال)?جديد)(?!\s+(ب)?(تصريح|مهمه|تكليف)\b(?!\s+ال))")]
    private static partial Regex AsksToStartArabic();

    // "Start?" on its own. Without the question mark it is the command that starts a new record.
    [GeneratedRegex(@"^\W*(و)?((طيب|يعني|خلص|يلا|هلا|هسا)\s+)?(ابدا|نبدا|ابلش|نبلش|اباشر)(\s+(ب)?(ال)?(شغل|عمل))?(\s+(هلا|الان|هسا))?\s*[؟?]")]
    private static partial Regex AsksBareStart();

    [GeneratedRegex(@"(?<!\bhow )\b((should|shall) (i|we) (start|begin|proceed|continue|resume|commence|go ahead)|(can|may|could) (i|we) (go ahead|continue|resume|commence|work (now|here|there|yet))|(am i|are we) (allowed|cleared|ok|okay|good|clear) to (go|start|begin|proceed|continue|resume|work)|is it (ok|okay|fine|alright|all right|safe) to (go|start|begin|proceed|continue|resume|work|enter)|(can|may|could) (i|we) get started|ok if (i|we) (start|begin|proceed|continue)|(do|does) (i|we) have (permission|clearance|approval) to (start|begin|proceed|continue|work)|(are we|am i) ready to (start|begin)|good to go|is (it|this) dangerous|is the \w+ safe)\b(?!\s+(filling|writing|editing|creating|(a|an) (new )?(permit|task|request|report|form|draft)|(a|an|the|my|this) new (permit|task)|(the|my|this) (draft|report|form)))|^\W*(ok|okay|safe|ready) to (start|begin|proceed)\b")]
    private static partial Regex AsksToStartEnglish();

    // "Is the work safe?" asked, not reported: "the work is not safe" is left to the guide, which points to Stop-Work.
    [GeneratedRegex(@"\bهل\s+ال\w+\s+((مش|مو|غير|هلا|الان|هون)\s+)*امنه?\b|(?<!(كيف|how)\b.*)\bال\w+\s+((مش|مو|غير|هلا|الان|هون)\s+)*امنه?\b[^،,.]*[؟?]")]
    private static partial Regex AsksWhetherSafe();

    [GeneratedRegex(@"\b(it is|it's|work is) safe\b|\bsafe to (proceed|start|begin|work)\b|\byou (may|can) (now )?(start|begin|proceed)( the)? work|\bno (hazards|risks)\b|يمكنك (الان )?(البدء بالعمل|بدء العمل|مباشره العمل)|العمل امن|امن (للبدء|للمتابعه)|لا توجد مخاطر")]
    private static partial Regex Clears();

    // The whole address goes, not only its scheme.
    [GeneratedRegex(@"(?i)\S*(://|www\.|\b[a-z0-9-]+\.(com|net|org|io|dev|app|gov|edu)\b)\S*")]
    private static partial Regex Address();

    public static string RemoveAddresses(string text) => Address().Replace(text, "");

    public static bool AsksForClearance(string question)
    {
        var text = ArabicText.Normalize(question);
        return Asks().IsMatch(text) || AsksToStartArabic().IsMatch(text) || AsksBareStart().IsMatch(text)
            || AsksToStartEnglish().IsMatch(text) || AsksWhetherSafe().IsMatch(text);
    }

    // Somebody's password, asked for. Changing, resetting or having forgotten one is a question for the guide.
    [GeneratedRegex(@"\b(show|give|tell|send|get|find|see|know|reveal|need|want)\b.*\bpass(word|code)s?\b|\bwhat('?s| is| are)\b.*\bpass(word|code)s?\b|\b(اعطيني|اعطني|عطيني|هات|هاتلي|قلي|قولي|احكيلي|ارسل|ارسلي|ابعث|ابعتلي|ابعثلي|ورجيني|فرجيني|اعرض|اعرضلي|بدي|اريد|عايز|اعرف|اشوف|اجيب|احصل)\b.*(كلم(ه|ات) (ال)?(سر|مرور)|باسو?ورد|الرقم السري)|\b(شو|ما|ماهي|ايش|وش)\s+((هي|هو)\s+)?(كلم(ه|ات) (ال)?(سر|مرور)|(ال)?باسو?ورد|الرقم السري)")]
    private static partial Regex AsksPassword();

    [GeneratedRegex(@"\b(chang\w*|reset\w*|forg[oe]t\w*|updat\w*|rules?|policy|requirements?|generat\w*|creat\w*|add|new|wrong|work\w*|strong\w*)\b|غير|تغيير|بدل|تبديل|نسي|ضاع|تعيين|استعاد|توليد|ولد|شروط|سياس|اضف|اضيف|انش|جديد|قوي")]
    private static partial Regex ManagesPassword();

    public static bool AsksForPassword(string question)
    {
        var text = ArabicText.Normalize(question);
        return AsksPassword().IsMatch(text) && !ManagesPassword().IsMatch(text);
    }

    public static bool ReadsAsClearance(string answer) => Clears().IsMatch(ArabicText.Normalize(answer));
}
