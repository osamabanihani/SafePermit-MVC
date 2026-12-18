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

    [GeneratedRegex(@"\b(it is|it's|work is) safe\b|\bsafe to (proceed|start|begin|work)\b|\byou (may|can) (now )?(start|begin|proceed)( the)? work|\bno (hazards|risks)\b|يمكنك (الان )?(البدء بالعمل|بدء العمل|مباشره العمل)|العمل امن|امن (للبدء|للمتابعه)|لا توجد مخاطر")]
    private static partial Regex Clears();

    // The whole address goes, not only its scheme.
    [GeneratedRegex(@"(?i)\S*(://|www\.|\b[a-z0-9-]+\.(com|net|org|io|dev|app|gov|edu)\b)\S*")]
    private static partial Regex Address();

    public static string RemoveAddresses(string text) => Address().Replace(text, "");

    public static bool AsksForClearance(string question) => Asks().IsMatch(ArabicText.Normalize(question));

    public static bool ReadsAsClearance(string answer) => Clears().IsMatch(ArabicText.Normalize(answer));
}
