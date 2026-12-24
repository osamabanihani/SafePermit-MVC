using System.Text.RegularExpressions;

namespace SafePermit.Web.Assistant;

/// <summary>
/// "Switch to English", "dark mode": the display language and theme of the person's own browser, the same as the two buttons in the header.
/// The server only reads the words; the page makes the change. Nothing is stored in the records and no permission is involved.
/// </summary>
public static partial class AssistantPreferences
{
    /// <summary><c>Language</c>: ar, en or null. <c>Theme</c>: dark, light, toggle or null.</summary>
    public sealed record Change(string? Language, string? Theme);

    private enum Word { Switch, On, Off, Want, Language, Arabic, English, Theme, Dark, Light, From, Filler }

    // Every word such a request may be made of (normalized spelling). One word outside the list and it is another question.
    private static readonly Dictionary<string, Word> Words = new[]
    {
        (Word.Switch, "حول حولي حوللي حولها حوله تحول تحولي غير غيرلي غيري غيرها غيره تغير تغيرلي بدل بدلي بدللي بدلها تبدل تبدلي اقلب اقلبلي اقلبها change switch toggle flip"),
        (Word.On, "خلي خليلي خليها خليه تخلي حط حطلي حطه حطها ارجع نرجع ترجم ترجملي احكي تكلم اعمل اعملي رجع رجعلي رجعها رجعه ترجع شغل شغلي شغللي تشغل فعل فعلي استخدم افتح افتحلي set turn make use put go on enable activate speak translate"),
        (Word.Want, "بدي اريد ابغي want like please"),
        (Word.Off, "وقف اوقف طفي اطفي طفيلي اطفيلي تطفي الغي عطل off disable"),
        (Word.Language, "لغه language"),
        (Word.Arabic, "عربي عربيه arabic"),
        (Word.English, "انجليزي انجليزيه انكليزي انكليزيه انقليزي english"),
        // "لثيم", "تيم" and "سيم": how "theme" is often typed or heard.
        (Word.Theme, "ثيم لثيم تيم سيم ثيمه تيمه لون الوان مظهر وضع ستايل نمط theme themes mode appearance color colour colors colours"),
        (Word.Dark, "داكن داكنه غامق غامقه ليلي معتم مظلم مظلمه اسود سوداء dark black night"),
        (Word.Light, "فاتح فاتحه نهاري مضيء مضيئه ابيض بيضاء light white day"),
        (Word.From, "من from"),
        (Word.Filler, "موقع صفحه نظام تطبيق واجهه عرض شاشه كل كله هل ممكن لو سمحت فضلك بدك فيك بتقدر تقدر معي اياه اياها لي الي علي و او هلا هسا الان مره تانيه ثانيه " +
            "the to into in it site website page app system screen display can could you i would my a and back now again me"),
    }.SelectMany(g => g.Item2.Split(' ').Select(w => (Key: w, Kind: g.Item1))).ToDictionary(x => x.Key, x => x.Kind);

    private static readonly string[] Prefixes = ["", "و", "ال", "وال", "لل", "ولل", "بال", "وبال", "عال", "ل", "ب", "ع"];

    [GeneratedRegex(@"[\p{L}\p{N}]+")]
    private static partial Regex Said();

    private static Word? Read(string word)
    {
        foreach (var prefix in Prefixes)
            if (word.StartsWith(prefix, StringComparison.Ordinal) && Words.TryGetValue(word[prefix.Length..], out var kind)) return kind;
        return null;
    }

    /// <summary>What was asked to be changed, or null when the whole sentence is not such a request.</summary>
    public static Change? Asked(string question)
    {
        var said = Said().Matches(ArabicText.Normalize(question)).Select(m => m.Value).ToList();
        var words = said.Select(Read).ToList();
        // "Change the theme" with one letter of the theme heard or typed wrong.
        if (words is [Word.Switch, null] && AssistantPages.Alike(said[1], "الثيم")) words[1] = Word.Theme;
        if (words.Count is 0 or > 14 || words.Contains(null)) return null;
        bool Has(Word kind) => words.Contains(kind);
        // "From Arabic to English": the one it is changed from is not the one that is wanted.
        Word? Wanted(Word one, Word other)
        {
            var named = words.Where((w, i) => (w == one || w == other) && !(i > 0 && words[i - 1] == Word.From)).ToList();
            return named.Count == 0 ? null : named[^1];
        }

        var asks = Has(Word.Switch) || Has(Word.On);
        var tongue = Wanted(Word.Arabic, Word.English);
        var language = tongue is { } named && (asks || Has(Word.Want) || Has(Word.Language)) && !Has(Word.Off) ? named == Word.Arabic ? "ar" : "en"
            : Has(Word.Language) && Has(Word.Switch) && tongue is null ? "toggle" : null;
        var shade = Wanted(Word.Dark, Word.Light);
        string? theme = null;
        // Off comes with "turn" in English, so it is looked at first; it needs the word for the theme beside it.
        if (Has(Word.Off)) theme = Has(Word.Theme) && shade is { } off ? off == Word.Dark ? "light" : "dark" : null;
        else if (shade is { } on && (asks || Has(Word.Theme))) theme = on == Word.Dark ? "dark" : "light";
        else if (Has(Word.Theme) && Has(Word.Switch)) theme = "toggle";
        return language is null && theme is null ? null : new(language, theme);
    }

    // Orders to the browser that he does not carry out. The model must not answer these: it could say that they were done.
    [GeneratedRegex(@"^(?:(?:ممكن|لو سمحت|please)\s+)?(?:ارجع(?: لورا| للخلف)?|رجعني|سجل(?:ي|لي)? (?:ال)?خروج|(?:سكر|اغلق) (?:ال)?(?:صفحه|موقع|نافذه)|(?:حدث|اعد تحميل) (?:ال)?(?:صفحه|موقع)|(?:كبر|صغر) (?:ال)?(?:خط|شاشه|صفحه)|go back|(?:log|sign) ?(?:me )?out|close (?:the |this )?(?:page|site|window)|(?:refresh|reload)(?: (?:the |this )?page)?|zoom (?:in|out))(?:\s+(?:لو سمحت|please))?\W*$")]
    private static partial Regex Beyond();

    /// <summary>Told in the language that is then on the screen.</summary>
    public static AssistantAnswer? Answer(string question, string language)
    {
        if (Beyond().IsMatch(ArabicText.Normalize(question).Trim()))
            return new("OK", language == "ar" ? "لا أنفّذ هذا الأمر، فلم يتغير شيء. أقدر أن أفتح لك صفحة، أو أبدّل اللغة أو المظهر."
                : "I do not carry out that order, so nothing was changed. I can open a page, or change the language or the theme.", [], []);
        if (Asked(question) is not { } change) return null;
        var next = change.Language switch { null => null, "toggle" => language == "ar" ? "en" : "ar", var named => named };
        var ar = (next ?? language) == "ar";
        var told = new List<string>();
        var fields = new List<AssistantField>();
        if (next is not null)
        {
            told.Add(ar ? "صار الموقع بالعربية." : "The site is now in English. To go back, say or type \"switch to Arabic\".");
            fields.Add(new("language", "", next));
        }
        if (change.Theme is { } theme)
        {
            told.Add(theme switch
            {
                "dark" => ar ? "شغّلت المظهر الداكن." : "The dark theme is on.",
                "light" => ar ? "شغّلت المظهر الفاتح." : "The light theme is on.",
                _ => ar ? "بدّلت المظهر." : "I changed the theme.",
            });
            fields.Add(new("theme", "", theme));
        }
        return new("OK", string.Join(" ", told), [], [], null, [new AssistantAction("setting", "", "", "", null, fields)]);
    }
}
