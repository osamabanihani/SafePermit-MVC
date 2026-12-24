using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Assistant;

public sealed record GuideText(string En, string Ar)
{
    public string For(string language) => language == "ar" ? Ar : En;
}

/// <summary>One short explanation of how to do something. <c>Roles</c> holds role keys, or "*" for everyone signed in.</summary>
public sealed record GuideEntry(string Id, IReadOnlyList<string> Roles, string? Url, GuideText Title, GuideText Text, IReadOnlyList<string> Keywords);

public sealed record GuideSuggestion(IReadOnlyList<string> Roles, GuideText Question);

/// <summary>A chosen entry; <c>Named</c> is true when the question uses one of its own words.</summary>
public sealed record GuideMatch(GuideEntry Entry, bool Named);

/// <summary>
/// A written Arabic answer to a question people ask often, given as it stands without the model. Each of <c>Asks</c> is one way of asking:
/// groups joined by "&", all of which must be in the question, each a list of word beginnings joined by "|". <c>Not</c> is a list that must
/// not be there. {how}, {do}, {why}, {cannot} and {what} stand for the everyday words of each kind (see <see cref="GuidePattern"/>).
/// </summary>
public sealed record GuideAnswer(string Id, IReadOnlyList<string> Roles, string? Url, string Title, IReadOnlyList<string> Asks, string? Not, string Text);

public sealed record GuideFile(IReadOnlyList<GuideEntry> Entries, IReadOnlyList<GuideSuggestion> Suggestions, IReadOnlyList<GuideAnswer>? Answers = null);

public static class GuidePattern
{
    private static readonly (string Name, string Words)[] Kinds =
    [
        ("{how}", "كيف|شلون|طريقه|خطوات|وين|اين"),
        ("{do}", "شو اعمل|شو بعمل|شو اسوي|شو لازم|شو نعمل|شو الحل|ايش اعمل|ايش اسوي|ماذا افعل|ماذا اعمل|وش اسوي"),
        ("{why}", "ليش|لماذا|ليه|شو السبب|ما سبب|ما السبب"),
        ("{cannot}", "ما بقدر|ما بقدرش|ما اقدر|ما قدرت|مش قادر|مو قادر|لا استطيع|لا يمكنني|ما عم|ما زبط|ما بيخليني|مش راضي|ما بزبط"),
        ("{what}", "شو|ايش|ما|ماذا|وش"),
    ];

    /// <summary>A word may carry "و", the article, a preposition or the letters of a verb's person before it, and anything after it.</summary>
    public static Regex Group(string words)
    {
        foreach (var (name, list) in Kinds) words = words.Replace(name, list);
        var any = words.Split('|', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries)
            .Select(w => ArabicText.Normalize(w)).Select(w => Regex.Escape(w) + (w.Length < 4 ? @"(?:وا|و|ت|نا|ي)?(?:ه|ها|هم|ك|ني|لي|لنا)?(?!\p{L})" : ""));
        return new Regex(@"(?<!\p{L})(?:و|ف)?(?:بال|ال|لل|[بلح]?[اتني]{0,2})(?:" + string.Join('|', any) + ")", RegexOptions.CultureInvariant, TimeSpan.FromSeconds(1));
    }
}

/// <summary>
/// The assistant's knowledge: <c>content/assistant-guide.json</c>. A few entries are chosen for each question, so the prompt always fits the
/// model's context window (Ollama silently drops the start of a prompt that is too long, which is where the rules are).
/// </summary>
public sealed class AssistantGuide
{
    private const int MaxEntries = 6;
    private const int MaxCharacters = 5000;
    private readonly GuideFile _file;
    private readonly ConcurrentDictionary<string, float[][]> _vectors = new();
    private readonly List<(GuideAnswer Answer, Regex[][] Asks, Regex? Not)> _answers;

    public AssistantGuide(string path)
    {
        _file = JsonSerializer.Deserialize<GuideFile>(File.ReadAllText(path), new JsonSerializerOptions(JsonSerializerDefaults.Web))
                ?? throw new InvalidDataException("The assistant guide is empty.");
        _answers = [.. (_file.Answers ?? []).Select(a => (a, a.Asks.Select(ask => ask.Split('&').Select(GuidePattern.Group).ToArray()).ToArray(),
            string.IsNullOrEmpty(a.Not) ? null : GuidePattern.Group(a.Not)))];
    }

    public IReadOnlyList<GuideEntry> Entries => _file.Entries;
    public IReadOnlyList<GuideAnswer> Answers => _file.Answers ?? [];

    // A long question says more than one thing: the written answer could miss half of it.
    private const int MostWords = 14;

    /// <summary>The written answer to this question for these roles, or null. The first that fits is taken, so the narrower ones stand first.</summary>
    public GuideAnswer? Answer(string question, IReadOnlySet<string> roles)
    {
        var asked = ArabicText.Normalize(question);
        if (asked.Split([' ', '\n', '\t'], StringSplitOptions.RemoveEmptyEntries).Length > MostWords) return null;
        foreach (var (answer, asks, not) in _answers)
            if (Applies(answer.Roles, roles) && not?.IsMatch(asked) != true && asks.Any(groups => groups.All(g => g.IsMatch(asked)))) return answer;
        return null;
    }

    private static bool Applies(IReadOnlyList<string> roles, IReadOnlySet<string> mine) => roles.Any(r => r == "*" || mine.Contains(r));

    public IReadOnlyList<string> Suggestions(IReadOnlySet<string> roles, string language) =>
        [.. _file.Suggestions.Where(s => Applies(s.Roles, roles)).OrderBy(s => s.Roles.Contains("*")).Select(s => s.Question.For(language)).Take(5)];

    /// <summary>
    /// The entries this account may be told about that best match the question. Keywords count first; meaning, when an embedding model is
    /// there, finds what other words ask for. An earlier question gives a follow-up its subject, and the current page breaks ties.
    /// </summary>
    public async Task<IReadOnlyList<GuideMatch>> SelectAsync(string question, string? previous, string language, IReadOnlySet<string> roles, string? page,
        OllamaClient model, string embeddingModel, CancellationToken cancel)
    {
        var asked = ArabicText.Normalize(question);
        var before = ArabicText.Normalize(previous ?? "");
        var meaning = await MeaningAsync(previous is null ? question : question + "\n" + previous, language, model, embeddingModel, cancel);
        var scored = _file.Entries.Select((e, i) => (Entry: e, Index: i)).Where(x => Applies(x.Entry.Roles, roles))
            .Select(x =>
            {
                var hits = x.Entry.Keywords.Count(k => asked.Contains(ArabicText.Normalize(k), StringComparison.Ordinal));
                var earlier = x.Entry.Keywords.Count(k => before.Contains(ArabicText.Normalize(k), StringComparison.Ordinal));
                var here = x.Entry.Url is not null && page is not null && page.StartsWith(x.Entry.Url, StringComparison.OrdinalIgnoreCase) ? 1 : 0;
                return (x.Entry, Named: hits > 0, Score: hits * 10 + earlier * 4 + here + (meaning is null ? 0 : meaning[x.Index] * 30));
            })
            .OrderByDescending(x => x.Score).ToList();
        var chosen = new List<GuideMatch>();
        var length = 0;
        foreach (var (entry, named, _) in scored)
        {
            var size = entry.Text.For(language).Length + entry.Title.For(language).Length;
            if (chosen.Count == MaxEntries || length + size > MaxCharacters) break;
            chosen.Add(new(entry, named));
            length += size;
        }
        return chosen;
    }

    /// <summary>Embeds the guide ahead of the first question. Never throws.</summary>
    public async Task WarmAsync(string language, OllamaClient model, string embeddingModel)
    {
        try { await MeaningAsync(language, language, model, embeddingModel, CancellationToken.None); }
        catch (Exception e) when (e is OperationCanceledException or ObjectDisposedException) { }
    }

    /// <summary>How close each entry's text is to the question (cosine), or null without an embedding model. The guide is embedded once.</summary>
    private async Task<double[]?> MeaningAsync(string question, string language, OllamaClient model, string embeddingModel, CancellationToken cancel)
    {
        if (embeddingModel.Length == 0) return null;
        var asked = await model.EmbedAsync([question], cancel);
        if (asked is null) return null;
        var key = embeddingModel + "|" + language;
        if (!_vectors.TryGetValue(key, out var known))
        {
            known = await model.EmbedAsync([.. _file.Entries.Select(e => e.Title.For(language) + ". " + e.Text.For(language))], cancel);
            if (known is null) return null;
            _vectors[key] = known;
        }
        return [.. known.Select(v => Cosine(asked[0], v))];
    }

    private static double Cosine(float[] a, float[] b)
    {
        double dot = 0, left = 0, right = 0;
        for (var i = 0; i < Math.Min(a.Length, b.Length); i++) { dot += a[i] * b[i]; left += a[i] * a[i]; right += b[i] * b[i]; }
        return left == 0 || right == 0 ? 0 : dot / Math.Sqrt(left * right);
    }
}
