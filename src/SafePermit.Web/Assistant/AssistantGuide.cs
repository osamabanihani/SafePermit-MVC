using System.Text.Json;

namespace SafePermit.Web.Assistant;

public sealed record GuideText(string En, string Ar)
{
    public string For(string language) => language == "ar" ? Ar : En;
}

/// <summary>One short explanation of how to do something. <c>Roles</c> holds role keys, or "*" for everyone signed in.</summary>
public sealed record GuideEntry(string Id, IReadOnlyList<string> Roles, string? Url, GuideText Title, GuideText Text, IReadOnlyList<string> Keywords);

public sealed record GuideSuggestion(IReadOnlyList<string> Roles, GuideText Question);

public sealed record GuideFile(IReadOnlyList<GuideEntry> Entries, IReadOnlyList<GuideSuggestion> Suggestions);

/// <summary>
/// The assistant's knowledge: <c>content/assistant-guide.json</c>. A few entries are chosen for each question, so the prompt always fits the
/// model's context window (Ollama silently drops the start of a prompt that is too long, which is where the rules are).
/// </summary>
public sealed class AssistantGuide
{
    private const int MaxEntries = 6;
    private const int MaxCharacters = 5000;
    private readonly GuideFile _file;

    public AssistantGuide(string path) =>
        _file = JsonSerializer.Deserialize<GuideFile>(File.ReadAllText(path), new JsonSerializerOptions(JsonSerializerDefaults.Web))
                ?? throw new InvalidDataException("The assistant guide is empty.");

    public IReadOnlyList<GuideEntry> Entries => _file.Entries;

    private static bool Applies(IReadOnlyList<string> roles, IReadOnlySet<string> mine) => roles.Any(r => r == "*" || mine.Contains(r));

    public IReadOnlyList<string> Suggestions(IReadOnlySet<string> roles, string language) =>
        [.. _file.Suggestions.Where(s => Applies(s.Roles, roles)).OrderBy(s => s.Roles.Contains("*")).Select(s => s.Question.For(language)).Take(4)];

    /// <summary>The entries this account may be told about that best match the question; the current page breaks ties.</summary>
    public IReadOnlyList<GuideEntry> Select(string question, string language, IReadOnlySet<string> roles, string? page)
    {
        var asked = ArabicText.Normalize(question);
        var scored = _file.Entries.Where(e => Applies(e.Roles, roles))
            .Select(e => (Entry: e, Score: e.Keywords.Count(k => asked.Contains(ArabicText.Normalize(k), StringComparison.Ordinal)) * 10
                                           + (e.Url is not null && page is not null && page.StartsWith(e.Url, StringComparison.OrdinalIgnoreCase) ? 1 : 0)))
            .OrderByDescending(x => x.Score).ToList();
        var chosen = new List<GuideEntry>();
        var length = 0;
        foreach (var (entry, _) in scored)
        {
            var size = entry.Text.For(language).Length + entry.Title.For(language).Length;
            if (chosen.Count == MaxEntries || length + size > MaxCharacters) break;
            chosen.Add(entry);
            length += size;
        }
        return chosen;
    }
}
