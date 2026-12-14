using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Ai;

public sealed class LocalizedText
{
    public string En { get; set; } = "";
    public string Ar { get; set; } = "";
    public string For(string language) => language == "ar" && Ar.Length > 0 ? Ar : En;
}

public sealed class HazardCategoryEntry { public string Key { get; set; } = ""; public LocalizedText Name { get; set; } = new(); }

public sealed class LibrarySource
{
    /// <summary>Entry-local identifier (S1, S2...) that citations refer to.</summary>
    public string? Id { get; set; }
    public string Title { get; set; } = "";
    /// <summary>Section, clause or page that supports the entry.</summary>
    public string? Reference { get; set; }
    public string? Url { get; set; }
    /// <summary>Optional evidence fields for reviewers: who issued the document, which edition, when it was accessed, whether it still applies, and what the reviewer checked.</summary>
    public string? Issuer { get; set; }
    public string? Edition { get; set; }
    public DateTime? AccessedAt { get; set; }
    public string? Applicability { get; set; }
    public string? VerificationNote { get; set; }
}
/// <summary>Where a claim comes from: one of the entry's own sources, the section that says it, and how the source frames it.</summary>
public sealed class Citation
{
    public string SourceId { get; set; } = "";
    public string? Section { get; set; }
    /// <summary>requirement | guidance | not stated: whether the source presents the point as a legal or mandatory requirement or as guidance.</summary>
    public string? StatedAs { get; set; }
}

public sealed class ControlEntry
{
    public string Id { get; set; } = "";
    public LocalizedText Text { get; set; } = new();
    /// <summary>Optional place in the hierarchy of controls: ELIMINATE, SUBSTITUTE, ENGINEERING, ADMINISTRATIVE, PPE, EMERGENCY.</summary>
    public string? Kind { get; set; }
    public List<Citation> Citations { get; set; } = [];
}

public sealed class ConsequenceEntry
{
    public LocalizedText Text { get; set; } = new();
    public List<Citation> Citations { get; set; } = [];
}

/// <summary>One hazard of the library with its recommended controls, applicability, sources and review trail.</summary>
public sealed class HazardEntry
{
    public string Id { get; set; } = "";
    public string CategoryKey { get; set; } = "";
    public LocalizedText Name { get; set; } = new();
    public LocalizedText Description { get; set; } = new();
    /// <summary>What can happen to people if the hazard is not controlled.</summary>
    public List<ConsequenceEntry> Consequences { get; set; } = [];
    public List<ControlEntry> Controls { get; set; } = [];
    /// <summary>Sources for the hazard itself and its description.</summary>
    public List<Citation> Citations { get; set; } = [];
    /// <summary>EXPERT_AUTHORED (default) or ENGINEERING_CANDIDATE: a draft written by the engineering team from public sources. A candidate is never authoritative; it becomes usable only when qualified reviewers verify every source and approve it.</summary>
    public string Origin { get; set; } = "EXPERT_AUTHORED";
    /// <summary>Keys of the terminology glossary this entry's wording relies on.</summary>
    public List<string> TermKeys { get; set; } = [];
    /// <summary>Permit type keys this hazard applies to; empty means every type.</summary>
    public List<string> PermitTypes { get; set; } = [];
    /// <summary>Optional lower-case keywords for the kind of work (for example welding, scaffold) to help authors and reviewers; they do not change what a model is offered.</summary>
    public List<string> WorkTags { get; set; } = [];
    public List<LibrarySource> Sources { get; set; } = [];
    public int Version { get; set; } = 1;
    /// <summary>DRAFT | IN_REVIEW | APPROVED | RETIRED</summary>
    public string ReviewStatus { get; set; } = "DRAFT";
    public string? ReviewedBy { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public bool Active { get; set; } = true;
    /// <summary>True for placeholder content that no qualified person has verified. Such an entry is never offered to a model or shown as library content.</summary>
    public bool Unverified { get; set; }
}

public sealed class HazardLibraryFile
{
    public int SchemaVersion { get; set; }
    public string LibraryId { get; set; } = "";
    public string LibraryVersion { get; set; } = "";
    /// <summary>UNVERIFIED_PLACEHOLDER (format example, nothing usable) | EXPERT_REVIEWED (content approved by named, qualified reviewers)</summary>
    public string Status { get; set; } = "UNVERIFIED_PLACEHOLDER";
    public string? Notes { get; set; }
    /// <summary>Hazard categories with bilingual names. When present, every entry's categoryKey must be one of them.</summary>
    public List<HazardCategoryEntry> Categories { get; set; } = [];
    public List<HazardEntry> Entries { get; set; } = [];
}

/// <summary>
/// Structural and governance rules of the library, checked before any entry is used. The validator cannot judge whether a control is technically right; it makes
/// sure nothing reaches a model or a user as "approved" unless the file records who reviewed and approved it, from which sources, and that they are different people.
/// </summary>
public static partial class HazardLibraryValidator
{
    public static readonly string[] ReviewStatuses = ["DRAFT", "IN_REVIEW", "APPROVED", "RETIRED"];
    [GeneratedRegex("^HZ-[A-Z0-9-]{2,30}$")] private static partial Regex EntryId();
    [GeneratedRegex("^C[0-9]{1,3}$")] private static partial Regex ControlId();
    [GeneratedRegex("^[a-z0-9-]{2,40}$")] private static partial Regex Key();
    [GeneratedRegex("^S[0-9]{1,2}$")] private static partial Regex SourceId();
    public static readonly string[] ControlKinds = ["ELIMINATE", "SUBSTITUTE", "ENGINEERING", "ADMINISTRATIVE", "PPE", "EMERGENCY"];
    public static readonly string[] Origins = ["EXPERT_AUTHORED", "ENGINEERING_CANDIDATE"];

    public static List<string> Validate(HazardLibraryFile f)
    {
        var errors = new List<string>();
        if (f.SchemaVersion != 1) errors.Add("schemaVersion must be 1.");
        if (string.IsNullOrWhiteSpace(f.LibraryId)) errors.Add("libraryId is required.");
        if (string.IsNullOrWhiteSpace(f.LibraryVersion)) errors.Add("libraryVersion is required.");
        if (f.Status is not ("UNVERIFIED_PLACEHOLDER" or "EXPERT_REVIEWED")) errors.Add("status must be UNVERIFIED_PLACEHOLDER or EXPERT_REVIEWED.");
        var placeholder = f.Status == "UNVERIFIED_PLACEHOLDER";
        var ids = new HashSet<string>();
        var categories = new HashSet<string>();
        foreach (var c in f.Categories)
        {
            if (!Key().IsMatch(c.Key)) errors.Add($"category '{c.Key}': key must be lower-case letters, digits and dashes.");
            else if (!categories.Add(c.Key)) errors.Add($"category '{c.Key}': duplicate key.");
            if (string.IsNullOrWhiteSpace(c.Name.En)) errors.Add($"category '{c.Key}': English name is required.");
        }
        foreach (var e in f.Entries)
        {
            var at = $"entry '{e.Id}'";
            if (!EntryId().IsMatch(e.Id)) errors.Add($"{at}: id must look like HZ-HOT-001.");
            else if (!ids.Add(e.Id)) errors.Add($"{at}: duplicate id.");
            if (!Key().IsMatch(e.CategoryKey)) errors.Add($"{at}: categoryKey must be lower-case letters, digits and dashes.");
            else if (categories.Count > 0 && !categories.Contains(e.CategoryKey)) errors.Add($"{at}: category '{e.CategoryKey}' is not declared in categories.");
            foreach (var tag in e.WorkTags) if (!Key().IsMatch(tag)) errors.Add($"{at}: work tag '{tag}' is not valid.");
            if (string.IsNullOrWhiteSpace(e.Name.En)) errors.Add($"{at}: English name is required.");
            if (e.Version < 1) errors.Add($"{at}: version must be 1 or more.");
            if (!ReviewStatuses.Contains(e.ReviewStatus)) errors.Add($"{at}: reviewStatus must be one of {string.Join(", ", ReviewStatuses)}.");
            foreach (var key in e.PermitTypes) if (!Key().IsMatch(key)) errors.Add($"{at}: permit type key '{key}' is not valid.");
            if (!Origins.Contains(e.Origin)) errors.Add($"{at}: origin must be one of {string.Join(", ", Origins)}.");
            var sourceIds = new HashSet<string>();
            foreach (var src in e.Sources.Where(x => !string.IsNullOrWhiteSpace(x.Id)))
            {
                if (!SourceId().IsMatch(src.Id!)) errors.Add($"{at}: source id '{src.Id}' must look like S1.");
                else if (!sourceIds.Add(src.Id!)) errors.Add($"{at}: duplicate source id '{src.Id}'.");
            }
            void Cites(string what, List<Citation> citations)
            {
                foreach (var c in citations)
                {
                    if (!sourceIds.Contains(c.SourceId)) errors.Add($"{at}: {what} cites unknown source '{c.SourceId}'.");
                    if (c.StatedAs is not null && c.StatedAs is not ("requirement" or "guidance" or "not stated")) errors.Add($"{at}: {what}: statedAs must be requirement, guidance or not stated.");
                }
            }
            Cites("the hazard", e.Citations);
            for (var i = 0; i < e.Consequences.Count; i++) { Cites($"consequence {i + 1}", e.Consequences[i].Citations); if (string.IsNullOrWhiteSpace(e.Consequences[i].Text.En)) errors.Add($"{at}: consequence {i + 1} needs English text."); }
            var controlIds = new HashSet<string>();
            foreach (var c in e.Controls)
            {
                Cites($"control {c.Id}", c.Citations);
                if (c.Kind is not null && !ControlKinds.Contains(c.Kind)) errors.Add($"{at}: control {c.Id}: kind must be one of {string.Join(", ", ControlKinds)}.");
                if (!ControlId().IsMatch(c.Id)) errors.Add($"{at}: control id '{c.Id}' must look like C1.");
                else if (!controlIds.Add(c.Id)) errors.Add($"{at}: duplicate control id '{c.Id}'.");
                if (string.IsNullOrWhiteSpace(c.Text.En)) errors.Add($"{at}: control {c.Id} needs English text.");
            }
            foreach (var text in new[] { e.Name.En, e.Name.Ar, e.Description.En, e.Description.Ar }.Concat(e.Controls.SelectMany(c => new[] { c.Text.En, c.Text.Ar })).Concat(e.Consequences.SelectMany(c => new[] { c.Text.En, c.Text.Ar })))
                if (text.Contains('<') || text.Contains('>') || AiText.Url().IsMatch(text)) { errors.Add($"{at}: text must not contain markup or links."); break; }
            if (e.ReviewStatus == "RETIRED" && e.Active) errors.Add($"{at}: a RETIRED entry must be inactive.");
            if (placeholder && !e.Unverified) errors.Add($"{at}: entries of a placeholder library must be marked unverified.");
            if (placeholder && e.ReviewStatus == "APPROVED") errors.Add($"{at}: a placeholder library cannot contain APPROVED entries.");
            if (e.ReviewStatus == "APPROVED")
            {
                if (e.Unverified) errors.Add($"{at}: an APPROVED entry cannot be unverified.");
                if (e.Controls.Count == 0) errors.Add($"{at}: an APPROVED entry needs at least one control.");
                if (string.IsNullOrWhiteSpace(e.Name.Ar)) errors.Add($"{at}: an APPROVED entry needs an Arabic name.");
                if (e.Sources.Count == 0 || e.Sources.Any(s => string.IsNullOrWhiteSpace(s.Title))) errors.Add($"{at}: an APPROVED entry needs titled reference sources.");
                if (e.Consequences.Count == 0) errors.Add($"{at}: an APPROVED entry needs at least one potential consequence.");
                if (e.Citations.Count == 0 || e.Controls.Any(c => c.Citations.Count == 0) || e.Consequences.Any(c => c.Citations.Count == 0))
                    errors.Add($"{at}: every claim of an APPROVED entry (the hazard, each consequence, each control) must cite one of its sources.");
                foreach (var src in e.Sources)
                    if (string.IsNullOrWhiteSpace(src.Id) || string.IsNullOrWhiteSpace(src.Reference) || string.IsNullOrWhiteSpace(src.Issuer) || (string.IsNullOrWhiteSpace(src.Edition) && src.AccessedAt is null) || string.IsNullOrWhiteSpace(src.VerificationNote))
                        errors.Add($"{at}: source '{src.Id ?? src.Title}': an APPROVED entry's sources need an id, the section that supports it, the issuer, an edition or access date, and the reviewer's verification note.");
                if (string.IsNullOrWhiteSpace(e.ReviewedBy) || string.IsNullOrWhiteSpace(e.ApprovedBy)) errors.Add($"{at}: an APPROVED entry names its reviewer and approver.");
                else if (string.Equals(e.ReviewedBy.Trim(), e.ApprovedBy.Trim(), StringComparison.OrdinalIgnoreCase)) errors.Add($"{at}: reviewer and approver must be different people.");
                if (e.ReviewedAt is null || e.ApprovedAt is null || e.ApprovedAt < e.ReviewedAt) errors.Add($"{at}: review and approval dates are required and in order.");
            }
        }
        return errors;
    }
}

public enum HazardLibraryState { Missing, Invalid, PlaceholderOnly, Ready }

/// <summary>What the AI layer may use: only APPROVED, active entries of an EXPERT_REVIEWED library. Everything else is invisible to it.</summary>
public interface IHazardLibrary
{
    HazardLibraryState State { get; }
    IReadOnlyList<string> Errors { get; }
    int ApprovedCount { get; }
    IReadOnlyList<HazardEntry> ApprovedFor(string? permitType);
    /// <summary>The canonical text of "HZ-001" (hazard name) or "HZ-001/C1" (control) in the language, or null when it is not an approved reference.</summary>
    string? Resolve(string libraryId, string language);
}

public sealed class FileHazardLibrary : IHazardLibrary
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    private readonly List<HazardEntry> _approved = [];
    public HazardLibraryState State { get; private set; } = HazardLibraryState.Missing;
    public IReadOnlyList<string> Errors { get; private set; } = [];
    public int ApprovedCount => _approved.Count;

    public FileHazardLibrary(string? path) { if (!string.IsNullOrWhiteSpace(path) && File.Exists(path)) Load(File.ReadAllText(path)); }
    public FileHazardLibrary(HazardLibraryFile file) => Accept(file);

    private void Load(string text)
    {
        try { Accept(JsonSerializer.Deserialize<HazardLibraryFile>(text, Json) ?? throw new JsonException("empty")); }
        catch (JsonException ex) { State = HazardLibraryState.Invalid; Errors = [$"The library file is not valid JSON for this schema: {ex.Message}"]; }
    }

    private void Accept(HazardLibraryFile file)
    {
        var errors = HazardLibraryValidator.Validate(file);
        Errors = errors;
        if (errors.Count > 0) { State = HazardLibraryState.Invalid; return; }
        if (file.Status != "EXPERT_REVIEWED") { State = HazardLibraryState.PlaceholderOnly; return; }
        _approved.AddRange(file.Entries.Where(e => e.ReviewStatus == "APPROVED" && e.Active && !e.Unverified));
        State = HazardLibraryState.Ready;
    }

    public IReadOnlyList<HazardEntry> ApprovedFor(string? permitType) =>
        _approved.Where(e => e.PermitTypes.Count == 0 || (permitType is not null && e.PermitTypes.Contains(permitType, StringComparer.OrdinalIgnoreCase))).ToList();

    public string? Resolve(string libraryId, string language)
    {
        var parts = libraryId.Split('/', 2);
        var entry = _approved.FirstOrDefault(e => e.Id == parts[0]);
        if (entry is null) return null;
        if (parts.Length == 1) return entry.Name.For(language);
        return entry.Controls.FirstOrDefault(c => c.Id == parts[1])?.Text.For(language);
    }
}
