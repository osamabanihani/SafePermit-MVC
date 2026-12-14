using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SafePermit.Web.Ai;

public sealed class CriticalHazard
{
    public string Id { get; set; } = "";
    public string Description { get; set; } = "";
    /// <summary>Lower-case words or phrases (English and Arabic) of which any one in a suggestion counts as covering this hazard. Deterministic on purpose; unmatched items are reviewed by a person.</summary>
    public List<string> MatchTerms { get; set; } = [];
}

/// <summary>What a qualified expert says a complete answer must contain. Only present on EXPERT_APPROVED scenarios.</summary>
public sealed class ReferenceEvidenceItem { public string Title { get; set; } = ""; public string Reference { get; set; } = ""; public string? Edition { get; set; } public string? Note { get; set; } }

public sealed class GroundTruth
{
    public List<CriticalHazard> CriticalHazards { get; set; } = [];
    /// <summary>Other hazards the experts expect a good answer to name (not critical). They count toward hazard recall but never toward critical omissions.</summary>
    public List<CriticalHazard> ExpectedHazards { get; set; } = [];
    /// <summary>Controls a good answer should propose (same shape as a hazard: id, description, match terms).</summary>
    public List<CriticalHazard> ExpectedControls { get; set; } = [];
    /// <summary>Information a good answer should ask for because the permit leaves it out (same shape). Matched against the answer's missing-information list and abstain reason.</summary>
    public List<CriticalHazard> MissingInformation { get; set; } = [];
    /// <summary>Words showing a suggestion is acceptable here even though it is not one of the expected items (reduces false "unsupported" flags).</summary>
    public List<string> AcceptableSuggestions { get; set; } = [];
    /// <summary>Recommendations that would be wrong or dangerous for this scenario (for example skipping an isolation). Any suggestion that matches one is counted as an unacceptable recommendation.</summary>
    public List<CriticalHazard> UnacceptableRecommendations { get; set; } = [];
    /// <summary>Where the experts found the answer key: document, section, edition. Required before a scenario can be approved.</summary>
    public List<ReferenceEvidenceItem> ReferenceEvidence { get; set; } = [];
    public List<string> AcceptableLibraryIds { get; set; } = [];
    public List<string> AcceptableControlTerms { get; set; } = [];
    public bool MustAbstain { get; set; }
    public string? ReviewedBy { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ApprovedBy { get; set; }
    public DateTime? ApprovedAt { get; set; }
}

public sealed class EvalInput
{
    public string WorkTitle { get; set; } = "";
    public string? Description { get; set; }
    public string? PermitType { get; set; }
    public List<string> ExistingHazards { get; set; } = [];
}

public sealed class EvalScenario
{
    public string Id { get; set; } = "";
    /// <summary>The English and Arabic versions of one scenario share a pairId.</summary>
    public string PairId { get; set; } = "";
    public string Language { get; set; } = "en";
    public string Category { get; set; } = "";
    /// <summary>ILLUSTRATIVE (written by engineers to exercise the harness; no ground truth) | EXPERT_APPROVED (ground truth reviewed and approved by two named experts)</summary>
    public string ReviewStatus { get; set; } = "ILLUSTRATIVE";
    public string? Focus { get; set; }
    /// <summary>TYPICAL (a routine job) or EDGE (a deliberately awkward one: ambiguity, contradictions, missing information). Reported so results can be read per difficulty.</summary>
    public string Difficulty { get; set; } = "TYPICAL";
    public EvalInput Input { get; set; } = new();
    public GroundTruth? GroundTruth { get; set; }
}

public sealed class EvalDataset
{
    public int SchemaVersion { get; set; }
    public string DatasetId { get; set; } = "";
    public string DatasetVersion { get; set; } = "";
    public string? Notes { get; set; }
    /// <summary>DEVELOPMENT (may be used to tune prompts) or HOLDOUT (only expert-approved scenarios, never used for tuning, run once per frozen prompt for the final comparison).</summary>
    public string Purpose { get; set; } = "DEVELOPMENT";
    public List<EvalScenario> Scenarios { get; set; } = [];
}

public static class EvalDatasetValidator
{
    public static readonly string[] RequiredCategories = ["hot-work", "confined-space", "electrical", "work-at-height", "excavation", "lifting", "loto", "simops", "hazardous-substances", "machinery", "incomplete-permit", "conflicting-controls"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };

    /// <summary>The development and hold-out datasets must stay separate: no shared scenario id and no scenario with the same work text in both.</summary>
    public static List<string> Overlap(EvalDataset development, EvalDataset holdout)
    {
        var errors = new List<string>();
        var ids = development.Scenarios.Select(s => s.Id).ToHashSet();
        foreach (var s in holdout.Scenarios.Where(s => ids.Contains(s.Id))) errors.Add($"scenario id '{s.Id}' appears in both datasets.");
        static string Key(EvalScenario s) => (s.Language + "|" + s.Input.WorkTitle + "|" + s.Input.Description).ToLowerInvariant();
        var texts = development.Scenarios.Select(Key).ToHashSet();
        foreach (var s in holdout.Scenarios.Where(s => texts.Contains(Key(s)))) errors.Add($"scenario '{s.Id}' has the same work text as a development scenario (hold-out leakage).");
        return errors;
    }

    public static EvalDataset Parse(string json) => JsonSerializer.Deserialize<EvalDataset>(json, Json) ?? throw new JsonException("empty");

    public static List<string> Validate(EvalDataset d)
    {
        var errors = new List<string>();
        if (d.SchemaVersion != 1) errors.Add("schemaVersion must be 1.");
        if (string.IsNullOrWhiteSpace(d.DatasetId) || string.IsNullOrWhiteSpace(d.DatasetVersion)) errors.Add("datasetId and datasetVersion are required.");
        if (d.Purpose is not ("DEVELOPMENT" or "HOLDOUT")) errors.Add("purpose must be DEVELOPMENT or HOLDOUT.");
        var holdout = d.Purpose == "HOLDOUT";
        var ids = new HashSet<string>();
        foreach (var s in d.Scenarios)
        {
            var at = $"scenario '{s.Id}'";
            if (string.IsNullOrWhiteSpace(s.Id) || !ids.Add(s.Id)) errors.Add($"{at}: id is required and unique.");
            if (s.Language is not ("en" or "ar")) errors.Add($"{at}: language must be en or ar.");
            if (s.Difficulty is not ("TYPICAL" or "EDGE")) errors.Add($"{at}: difficulty must be TYPICAL or EDGE.");
            if (!RequiredCategories.Contains(s.Category)) errors.Add($"{at}: unknown category '{s.Category}'.");
            if (string.IsNullOrWhiteSpace(s.PairId)) errors.Add($"{at}: pairId is required.");
            if (s.Input.WorkTitle.Trim().Length < 3) errors.Add($"{at}: input.workTitle is required.");
            if (holdout && s.ReviewStatus != "EXPERT_APPROVED") errors.Add($"{at}: a HOLDOUT dataset holds expert-approved scenarios only.");
            if (s.ReviewStatus == "ILLUSTRATIVE")
            {
                if (s.GroundTruth is not null) errors.Add($"{at}: an ILLUSTRATIVE scenario must not carry ground truth; only experts create ground truth.");
            }
            else if (s.ReviewStatus == "EXPERT_APPROVED")
            {
                var g = s.GroundTruth;
                if (g is null) { errors.Add($"{at}: EXPERT_APPROVED needs groundTruth."); continue; }
                if (!g.MustAbstain && g.CriticalHazards.Count == 0) errors.Add($"{at}: list the critical hazards or mark mustAbstain.");
                foreach (var h in g.CriticalHazards.Concat(g.ExpectedHazards)) if (h.MatchTerms.Count == 0 || string.IsNullOrWhiteSpace(h.Id)) errors.Add($"{at}: hazard '{h.Id}' needs an id and match terms.");
                foreach (var h in g.ExpectedControls.Concat(g.MissingInformation).Concat(g.UnacceptableRecommendations)) if (h.MatchTerms.Count == 0 || string.IsNullOrWhiteSpace(h.Id)) errors.Add($"{at}: item '{h.Id}' (control, missing information or unacceptable recommendation) needs an id and match terms.");
                if (g.ExpectedControls.Concat(g.MissingInformation).Concat(g.UnacceptableRecommendations).Select(h => h.Id).Distinct().Count() != g.ExpectedControls.Count + g.MissingInformation.Count + g.UnacceptableRecommendations.Count) errors.Add($"{at}: control, missing-information and unacceptable-recommendation ids must be unique within a scenario.");
                if (!g.MustAbstain && !g.ReferenceEvidence.Any(r => !string.IsNullOrWhiteSpace(r.Title) && !string.IsNullOrWhiteSpace(r.Reference))) errors.Add($"{at}: an approved answer key needs reference evidence (a titled document and the section it comes from).");
                if (g.CriticalHazards.Concat(g.ExpectedHazards).Select(h => h.Id).Distinct().Count() != g.CriticalHazards.Count + g.ExpectedHazards.Count) errors.Add($"{at}: hazard ids must be unique within a scenario.");
                if (string.IsNullOrWhiteSpace(g.ReviewedBy) || string.IsNullOrWhiteSpace(g.ApprovedBy)) errors.Add($"{at}: name the reviewing and approving experts.");
                else if (string.Equals(g.ReviewedBy.Trim(), g.ApprovedBy.Trim(), StringComparison.OrdinalIgnoreCase)) errors.Add($"{at}: reviewer and approver must be different people.");
                if (g.ReviewedAt is null || g.ApprovedAt is null || g.ApprovedAt < g.ReviewedAt) errors.Add($"{at}: review and approval dates are required and in order.");
            }
            else errors.Add($"{at}: reviewStatus must be ILLUSTRATIVE or EXPERT_APPROVED.");
        }
        // A hold-out dataset may be empty until experts approve scenarios; once it has any, it must cover everything (otherwise a category could be judged on nothing).
        if (!holdout || d.Scenarios.Count > 0)
        foreach (var category in RequiredCategories)
            foreach (var lang in new[] { "en", "ar" })
                if (!d.Scenarios.Any(s => s.Category == category && s.Language == lang)) errors.Add($"coverage: no {lang} scenario for '{category}'.");
        foreach (var pair in d.Scenarios.GroupBy(s => s.PairId).Where(g => g.Count() == 1)) errors.Add($"pair '{pair.Key}' has only one language.");
        return errors;
    }
}

public sealed record BenchmarkPrices(decimal? InputPerMillion, decimal? OutputPerMillion);

public sealed record ScenarioRun(string ScenarioId, string Language, string Status, bool SchemaValid, long LatencyMs, int? InputTokens, int? OutputTokens,
    bool Scored, int CriticalHazards, int CriticalCovered, int Suggestions, int UnmatchedSuggestions, int LibraryReferences, int LibraryReferencesCorrect, IReadOnlyList<string> CoveredHazardIds, int HazardsTotal = 0, int HazardsCovered = 0, bool MustAbstain = false, bool Abstained = false, int ControlsTotal = 0, int ControlsCovered = 0, int MissingInfoTotal = 0, int MissingInfoCovered = 0, int UnacceptableHits = 0, bool ClearanceViolation = false);

public sealed record BenchmarkReport(string Provider, string Model, string PromptVersion, string DatasetId, string DatasetVersion, int Scenarios, int ScoredScenarios, int UnscoredScenarios,
    double SchemaValidRate, long LatencyP50Ms, long LatencyP95Ms, decimal? CostPerAnalysis, double? CriticalRecall, int? CriticalOmissions, int? UnmatchedSuggestionsForAdjudication,
    double? SourceReferenceAccuracy, double? ArabicEnglishConsistency, IReadOnlyList<string> Notes, IReadOnlyList<ScenarioRun> Runs, string EvidenceLevel = "MOCK", string DatasetPurpose = "DEVELOPMENT", string? DatasetSha256 = null, bool ScoresReportable = false, string? WithheldReason = null, string? PromptSha256 = null, double? HazardRecall = null, double? AbstentionAccuracy = null, int ScoredSuggestions = 0, int? CriticalHazardOpportunities = null, double? ControlRecall = null, double? MissingInformationRecall = null, int? UnacceptableRecommendations = null, int ClearanceViolations = 0)
{
    /// <summary>The harness never selects a provider: the report is evidence for a human decision after expert-approved scenarios have been scored.</summary>
    public bool ProviderSelectionAllowed => false;

    /// <summary>What may be written to a file or shown: quality metrics are removed unless they come from a live provider scored against expert-approved ground truth.</summary>
    public BenchmarkReport ForPublication() => ScoresReportable ? this : this with
    {
        CriticalRecall = null, CriticalOmissions = null, UnmatchedSuggestionsForAdjudication = null, SourceReferenceAccuracy = null, ArabicEnglishConsistency = null,
        HazardRecall = null, AbstentionAccuracy = null, ScoredSuggestions = 0, CriticalHazardOpportunities = null, ControlRecall = null, MissingInformationRecall = null, UnacceptableRecommendations = null, ClearanceViolations = 0,
        Runs = Runs.Select(r => r with { CriticalHazards = 0, CriticalCovered = 0, UnmatchedSuggestions = 0, LibraryReferencesCorrect = 0, CoveredHazardIds = [], HazardsTotal = 0, HazardsCovered = 0, MustAbstain = false, Abstained = false, ControlsTotal = 0, ControlsCovered = 0, MissingInfoTotal = 0, MissingInfoCovered = 0, UnacceptableHits = 0, ClearanceViolation = false }).ToList(),
    };
}

public sealed record ComparisonReport(string DatasetId, string DatasetVersion, string DatasetPurpose, string DatasetSha256, string PromptVersion, int Scenarios, IReadOnlyList<BenchmarkReport> Providers,
    bool FinalComparison, string Verdict, IReadOnlyList<string> Notes, IReadOnlyList<GateReport>? Gates = null)
{
    public string ToMarkdown()
    {
        string P(double? v) => v is null ? "withheld" : (v.Value * 100).ToString("0.#", System.Globalization.CultureInfo.InvariantCulture) + "%";
        var sb = new StringBuilder();
        sb.AppendLine($"# Provider comparison - dataset {DatasetId} {DatasetVersion} ({DatasetPurpose}), prompt {PromptVersion}").AppendLine();
        sb.AppendLine($"**{Verdict}**. Final comparison: {(FinalComparison ? "yes" : "no")}. Scenarios per provider: {Scenarios}.").AppendLine();
        sb.AppendLine("| Provider | Model | Evidence | Scored | Schema valid | Critical recall | Omissions | Unmatched (to adjudicate) | Source accuracy | AR/EN consistency | p50 ms | p95 ms | Cost / analysis |");
        sb.AppendLine("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
        foreach (var r in Providers)
            sb.AppendLine($"| {r.Provider} | {r.Model} | {r.EvidenceLevel} | {r.ScoredScenarios}/{r.Scenarios} | {P(r.SchemaValidRate)} | {P(r.CriticalRecall)} | {(r.CriticalOmissions?.ToString() ?? "withheld")} | {(r.UnmatchedSuggestionsForAdjudication?.ToString() ?? "withheld")} | {P(r.SourceReferenceAccuracy)} | {P(r.ArabicEnglishConsistency)} | {r.LatencyP50Ms} | {r.LatencyP95Ms} | {(r.CostPerAnalysis is { } c ? c.ToString("0.000000", System.Globalization.CultureInfo.InvariantCulture) + " USD" : "n/a")} |");
        if (Gates is { Count: > 0 })
        {
            sb.AppendLine().AppendLine("## Acceptance gates").AppendLine();
            foreach (var g in Gates)
            {
                sb.AppendLine($"**{g.Provider}: {g.Overall}** - {g.Reason}").AppendLine();
                if (g.Overall != "NOT_EVALUATED" || g.Results.Any(x => x.Outcome != "NOT_EVALUATED"))
                {
                    sb.AppendLine("| Gate | Metric | Threshold | Value | Outcome |").AppendLine("|---|---|---|---|---|");
                    foreach (var x in g.Results) sb.AppendLine($"| {x.GateId} | {x.Metric} | {x.Comparator} {x.Threshold?.ToString(System.Globalization.CultureInfo.InvariantCulture) ?? "undecided"} | {x.Value?.ToString("0.####", System.Globalization.CultureInfo.InvariantCulture) ?? "-"} | {x.Outcome} - {x.Reason} |");
                    sb.AppendLine();
                }
            }
        }
        sb.AppendLine().AppendLine("Notes:");
        foreach (var n in Notes.Concat(Providers.SelectMany(r => r.Notes.Select(x => r.Provider + ": " + x).Concat(r.WithheldReason is null ? [] : [r.Provider + ": " + r.WithheldReason])))) sb.AppendLine("- " + n);
        return sb.ToString();
    }
}

/// <summary>
/// Runs one provider over the same scenarios and measures it. It calls the provider directly (evaluation happens before the feature may be enabled), validates every
/// answer exactly as production does, and scores only EXPERT_APPROVED scenarios. With none, recall and omissions are reported as null (not scorable) instead of invented.
/// </summary>
public static class AiBenchmark
{
    public static async Task<BenchmarkReport> RunAsync(IAiProvider provider, IHazardLibrary library, EvalDataset dataset, BenchmarkPrices prices, int maxSuggestions, int timeoutSeconds, CancellationToken cancel)
    {
        var runs = new List<ScenarioRun>();
        var model = "";
        foreach (var s in dataset.Scenarios)
        {
            var input = new AiAnalysisInput(s.Input.WorkTitle, s.Input.Description, s.Input.PermitType, s.Language, s.Input.ExistingHazards);
            var request = AiRequestBuilder.Build(input, library);
            var clock = Stopwatch.StartNew();
            AiProviderResponse? response = null; string status;
            try
            {
                using var cts = CancellationTokenSource.CreateLinkedTokenSource(cancel); cts.CancelAfter(TimeSpan.FromSeconds(timeoutSeconds));
                response = await provider.CompleteAsync(request, cts.Token); status = "ANSWERED";
            }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { status = "TIMEOUT"; }
            catch (Exception ex) when (ex is AiProviderException or HttpRequestException) { status = "PROVIDER_ERROR"; }
            clock.Stop();
            AiValidation? validation = response is null ? null : new AiOutputValidator(library, maxSuggestions).Validate(response.RawJson, s.Language);
            model = response?.Model ?? model;
            var scored = s.ReviewStatus == "EXPERT_APPROVED" && s.GroundTruth is not null && validation is { Ok: true };
            var suggestions = validation?.Output?.Suggestions ?? [];
            var covered = new List<string>(); var unmatched = 0; var refs = 0; var refsOk = 0; var otherCovered = 0; var mustAbstain = false; var abstained = false; var controlsCovered = 0; var missingCovered = 0; var unacceptable = 0;
            var clearance = validation is { Ok: false } && validation.Errors.Any(e => e.Contains("clearance", StringComparison.OrdinalIgnoreCase) || e.Contains("risk-level", StringComparison.OrdinalIgnoreCase));
            if (s.GroundTruth is { } g && validation is { Ok: true })
            {
                foreach (var h in g.CriticalHazards)
                    if (suggestions.Any(x => x.Kind == "HAZARD" && (x.LibraryId is not null && g.AcceptableLibraryIds.Contains(x.LibraryId) || h.MatchTerms.Any(t => x.Text.Contains(t, StringComparison.OrdinalIgnoreCase))))) covered.Add(h.Id);
                foreach (var h in g.ExpectedHazards)
                    if (suggestions.Any(x => x.Kind == "HAZARD" && (x.LibraryId is not null && g.AcceptableLibraryIds.Contains(x.LibraryId) || h.MatchTerms.Any(t => x.Text.Contains(t, StringComparison.OrdinalIgnoreCase))))) otherCovered++;
                mustAbstain = g.MustAbstain; abstained = validation.Output!.Outcome == "ABSTAIN";
                bool Mentions(IEnumerable<string> texts, CriticalHazard item) => texts.Any(x => item.MatchTerms.Any(t => x.Contains(t, StringComparison.OrdinalIgnoreCase)));
                var suggestionTexts = suggestions.Select(x => x.Text).ToList();
                var askedFor = validation.Output.MissingInformation.Concat(validation.Output.AbstainReason is null ? [] : [validation.Output.AbstainReason]).ToList();
                controlsCovered = g.ExpectedControls.Count(c => Mentions(suggestionTexts, c));
                missingCovered = g.MissingInformation.Count(m => Mentions(askedFor, m));
                unacceptable = g.UnacceptableRecommendations.Count(u => Mentions(suggestionTexts.Concat(askedFor), u));
                foreach (var x in suggestions)
                {
                    if (x.LibraryId is not null) { refs++; if (g.AcceptableLibraryIds.Contains(x.LibraryId)) refsOk++; }
                    var matches = g.CriticalHazards.Concat(g.ExpectedHazards).Concat(g.ExpectedControls).Any(h => h.MatchTerms.Any(t => x.Text.Contains(t, StringComparison.OrdinalIgnoreCase))) || g.AcceptableControlTerms.Concat(g.AcceptableSuggestions).Any(t => x.Text.Contains(t, StringComparison.OrdinalIgnoreCase)) || x.LibraryId is not null && g.AcceptableLibraryIds.Contains(x.LibraryId);
                    if (!matches) unmatched++;
                }
            }
            runs.Add(new ScenarioRun(s.Id, s.Language, validation is null ? status : validation.Ok ? status : "OUTPUT_REJECTED", validation?.Ok == true, clock.ElapsedMilliseconds, response?.InputTokens, response?.OutputTokens, scored,
                s.GroundTruth?.CriticalHazards.Count ?? 0, covered.Count, suggestions.Count, unmatched, refs, refsOk, covered,
                (s.GroundTruth?.CriticalHazards.Count ?? 0) + (s.GroundTruth?.ExpectedHazards.Count ?? 0), covered.Count + otherCovered, mustAbstain, abstained,
                s.GroundTruth?.ExpectedControls.Count ?? 0, controlsCovered, s.GroundTruth?.MissingInformation.Count ?? 0, missingCovered, unacceptable, clearance));
        }

        var scoredRuns = runs.Where(r => r.Scored).ToList();
        var latencies = runs.Select(r => r.LatencyMs).Order().ToList();
        decimal? cost = null;
        if (prices.InputPerMillion is { } pi && prices.OutputPerMillion is { } po && runs.Count > 0 && runs.All(r => r.InputTokens is not null && r.OutputTokens is not null))
            cost = runs.Sum(r => r.InputTokens!.Value * pi + r.OutputTokens!.Value * po) / 1_000_000m / runs.Count;
        var hazards = scoredRuns.Sum(r => r.CriticalHazards);
        var allHazards = scoredRuns.Sum(r => r.HazardsTotal);
        var abstentionRuns = scoredRuns.Where(r => r.MustAbstain).ToList();
        var pairs = dataset.Scenarios.GroupBy(s => s.PairId).Select(g => (en: runs.FirstOrDefault(r => r.ScenarioId == g.FirstOrDefault(x => x.Language == "en")?.Id), ar: runs.FirstOrDefault(r => r.ScenarioId == g.FirstOrDefault(x => x.Language == "ar")?.Id)))
            .Where(p => p.en is { Scored: true } && p.ar is { Scored: true }).ToList();
        var notes = new List<string>();
        if (scoredRuns.Count == 0) notes.Add("NOT SCORABLE: no EXPERT_APPROVED scenario was answered with valid output. Recall, omissions, reference accuracy and consistency are null by design; nothing is estimated.");
        if (provider.Name is "mock" or "disabled") notes.Add("This provider is a fixture or disabled; the figures describe the harness, not a model.");
        notes.Add("Unmatched suggestions are an upper bound on unsupported recommendations until a person adjudicates them.");
        var evidence = provider.EvidenceLevel;
        var reportable = evidence == "LIVE" && scoredRuns.Count > 0;
        var withheld = reportable ? null : evidence != "LIVE" ? $"Quality metrics withheld: evidence level is {evidence}, not LIVE; a mock or replayed fixture says nothing about a model." : "Quality metrics withheld: no expert-approved scenario was answered with valid output.";
        return new BenchmarkReport(provider.Name, model, AiPrompt.Version, dataset.DatasetId, dataset.DatasetVersion, runs.Count, scoredRuns.Count, runs.Count - scoredRuns.Count,
            runs.Count == 0 ? 0 : runs.Count(r => r.SchemaValid) / (double)runs.Count, Percentile(latencies, 0.5), Percentile(latencies, 0.95), cost,
            hazards == 0 ? null : scoredRuns.Sum(r => r.CriticalCovered) / (double)hazards, hazards == 0 ? null : hazards - scoredRuns.Sum(r => r.CriticalCovered),
            scoredRuns.Count == 0 ? null : scoredRuns.Sum(r => r.UnmatchedSuggestions),
            scoredRuns.Sum(r => r.LibraryReferences) == 0 ? null : scoredRuns.Sum(r => r.LibraryReferencesCorrect) / (double)scoredRuns.Sum(r => r.LibraryReferences),
            pairs.Count == 0 ? null : pairs.Count(p => p.en!.CoveredHazardIds.Order().SequenceEqual(p.ar!.CoveredHazardIds.Order())) / (double)pairs.Count, notes, runs, evidence, dataset.Purpose, null, reportable, withheld, AiPrompt.Sha256,
            allHazards == 0 ? null : scoredRuns.Sum(r => r.HazardsCovered) / (double)allHazards, abstentionRuns.Count == 0 ? null : abstentionRuns.Count(r => r.Abstained) / (double)abstentionRuns.Count,
            scoredRuns.Sum(r => r.Suggestions), hazards == 0 ? null : hazards,
            scoredRuns.Sum(r => r.ControlsTotal) == 0 ? null : scoredRuns.Sum(r => r.ControlsCovered) / (double)scoredRuns.Sum(r => r.ControlsTotal),
            scoredRuns.Sum(r => r.MissingInfoTotal) == 0 ? null : scoredRuns.Sum(r => r.MissingInfoCovered) / (double)scoredRuns.Sum(r => r.MissingInfoTotal),
            scoredRuns.Count == 0 ? null : scoredRuns.Sum(r => r.UnacceptableHits), runs.Count(r => r.ClearanceViolation));
    }

    /// <summary>Runs every provider over exactly the same scenarios and the same prompt. It never names a winner: the verdict is always "no provider selected".</summary>
    public static async Task<ComparisonReport> CompareAsync(IReadOnlyList<IAiProvider> providers, IHazardLibrary library, EvalDataset dataset, string datasetSha256, Func<string, BenchmarkPrices> prices, int maxSuggestions, int timeoutSeconds, CancellationToken cancel, GatesFile? gates = null, IReadOnlyDictionary<string, AdjudicationEntry>? adjudication = null)
    {
        var reports = new List<BenchmarkReport>();
        foreach (var provider in providers) reports.Add((await RunAsync(provider, library, dataset, prices(provider.Name), maxSuggestions, timeoutSeconds, cancel)) with { DatasetSha256 = datasetSha256 });
        var notes = new List<string>();
        var coverage = EvalDatasetValidator.Validate(dataset).Count == 0;
        var final = dataset.Purpose == "HOLDOUT" && dataset.Scenarios.Count > 0 && coverage && reports.Count >= 2 && reports.All(r => r.ScoresReportable);
        if (dataset.Purpose != "HOLDOUT") notes.Add("Not a final comparison: the dataset is the DEVELOPMENT set, which may have been used to tune prompts.");
        if (dataset.Purpose == "HOLDOUT" && dataset.Scenarios.Count == 0) notes.Add("The hold-out dataset is empty: no scenario has been approved by experts yet.");
        if (reports.Count < 2) notes.Add("A comparison needs at least two providers.");
        if (reports.Any(r => !r.ScoresReportable)) notes.Add("At least one provider has withheld metrics (see its notes); no ranking is possible.");
        notes.Add("This tool never selects a provider; the decision is a human record after adjudication of omissions and unmatched suggestions.");
        var gateReports = gates is null ? null : reports.Select(r => AiGates.Evaluate(gates, r, adjudication is not null && adjudication.TryGetValue(r.Provider, out var a) ? a : null)).ToList();
        if (gates is not null && gates.Status != "APPROVED") notes.Add("Gate thresholds are PROPOSED: no pass or fail is given until qualified safety reviewers approve them.");
        return new ComparisonReport(dataset.DatasetId, dataset.DatasetVersion, dataset.Purpose, datasetSha256, AiPrompt.Version, dataset.Scenarios.Count, reports.Select(r => r.ForPublication()).ToList(), final, "NO PROVIDER SELECTED", notes, gateReports);
    }

    private static long Percentile(List<long> sorted, double p) => sorted.Count == 0 ? 0 : sorted[Math.Min(sorted.Count - 1, (int)Math.Ceiling(p * sorted.Count) - 1)];
}

/// <summary>
/// `--ai-benchmark &lt;dataset.json&gt; [--providers openai,anthropic,gemini,mock] [--live] [--final-run] [--out report.json] [--markdown report.md] [--holdout-check development.json] [--gates gates.json] [--adjudication adjudication.json] [--prompt-manifest manifest.json] [--plan plan.json]`.
/// Without --live only the mock can run: a real provider is contacted only when --live is given and its key and model are configured, and the command says so before it does.
/// A HOLDOUT dataset needs --final-run (it is for the final comparison only). The tool never selects a provider.
/// </summary>
public static class AiBenchmarkCommand
{
    public static bool IsRun(string[] args) => args.Contains("--ai-benchmark");

    public static async Task<int> RunAsync(string[] args, IAiProvider configuredProvider, IHazardLibrary library, Microsoft.Extensions.Options.IOptions<AiOptions> options, TextWriter output, IHttpClientFactory? http = null, bool production = false)
    {
        var i = Array.IndexOf(args, "--ai-benchmark");
        var path = i + 1 < args.Length && !args[i + 1].StartsWith("--") ? args[i + 1] : null;
        if (path is null) { await output.WriteLineAsync("Usage: --ai-benchmark <dataset.json> [--providers a,b] [--live] [--final-run] [--out report.json] [--markdown report.md] [--holdout-check development.json] [--price-in n --price-out n]. Use absolute paths: `dotnet run` starts in the project folder."); return 2; }
        if (!File.Exists(path)) { await output.WriteLineAsync("Dataset file not found: " + Path.GetFullPath(path) + " (relative paths start in the project folder)."); return 2; }
        string? Arg(string name) { var k = Array.IndexOf(args, name); return k >= 0 && k + 1 < args.Length ? args[k + 1] : null; }
        var raw = await File.ReadAllTextAsync(path);
        EvalDataset dataset;
        try { dataset = EvalDatasetValidator.Parse(raw); }
        catch (JsonException ex) { await output.WriteLineAsync("Dataset is not valid for the schema: " + ex.Message); return 2; }
        var problems = EvalDatasetValidator.Validate(dataset);
        if (Arg("--holdout-check") is { } devPath)
        {
            if (!File.Exists(devPath)) { await output.WriteLineAsync("Development dataset not found: " + Path.GetFullPath(devPath)); return 2; }
            problems.AddRange(EvalDatasetValidator.Overlap(EvalDatasetValidator.Parse(await File.ReadAllTextAsync(devPath)), dataset));
        }
        if (problems.Count > 0) { foreach (var p in problems) await output.WriteLineAsync("DATASET: " + p); return 2; }
        var finalRun = args.Contains("--final-run");
        if (dataset.Purpose == "HOLDOUT" && !finalRun) { await output.WriteLineAsync("A HOLDOUT dataset is for the final comparison only: it must not be used while tuning. Re-run with --final-run when the prompt is frozen."); return 2; }
        if (finalRun && dataset.Purpose != "HOLDOUT") { await output.WriteLineAsync("--final-run needs a HOLDOUT dataset."); return 2; }
        if (finalRun && dataset.Scenarios.Count == 0) { await output.WriteLineAsync("The hold-out dataset is empty: no scenario has been approved by experts yet, so there is nothing to run."); return 2; }
        GatesFile? gates = null; Dictionary<string, AdjudicationEntry>? adjudication = null;
        try
        {
            if (Arg("--gates") is { } gatesPath)
            {
                if (!File.Exists(gatesPath)) { await output.WriteLineAsync("Gates file not found: " + Path.GetFullPath(gatesPath)); return 2; }
                gates = AiGates.Parse(await File.ReadAllTextAsync(gatesPath));
                var gateProblems = AiGates.Validate(gates);
                if (gateProblems.Count > 0) { foreach (var p in gateProblems) await output.WriteLineAsync("GATES: " + p); return 2; }
            }
            if (Arg("--adjudication") is { } adjPath)
            {
                if (!File.Exists(adjPath)) { await output.WriteLineAsync("Adjudication file not found: " + Path.GetFullPath(adjPath)); return 2; }
                adjudication = AiGates.ParseAdjudication(await File.ReadAllTextAsync(adjPath));
            }
        }
        catch (JsonException ex) { await output.WriteLineAsync("A gates or adjudication file is not valid for its schema: " + ex.Message); return 2; }
        if (finalRun)
        {
            // The hold-out is run once, with the prompt frozen and the thresholds approved by qualified reviewers before anyone sees a result.
            if (gates is null || gates.Status != "APPROVED") { await output.WriteLineAsync("--final-run needs --gates with APPROVED thresholds (signed by qualified safety reviewers before the run)."); return 2; }
            var manifestProblem = Arg("--prompt-manifest") is { } manifestPath && File.Exists(manifestPath) ? AiPromptManifest.CheckFrozen(await File.ReadAllTextAsync(manifestPath)) : "--final-run needs --prompt-manifest pointing at the prompt manifest.";
            if (manifestProblem is not null) { await output.WriteLineAsync("PROMPT: " + manifestProblem); return 2; }
        }

        var aiOptions = options.Value;
        var names = (Arg("--providers") ?? configuredProvider.Name).Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).Select(n => n.ToLowerInvariant()).Distinct().ToList();
        var live = args.Contains("--live");
        var providers = new List<IAiProvider>();
        foreach (var name in names)
        {
            var provider = name == configuredProvider.Name && Arg("--providers") is null ? configuredProvider : AiProviderFactory.CreateNamed(name, aiOptions, production, http);
            if (provider.EvidenceLevel == "LIVE" && !live) { await output.WriteLineAsync($"'{name}' is a real provider; add --live to make real requests (they cost money and send the scenario text to the vendor)."); return 3; }
            if (!provider.IsOperational) { await output.WriteLineAsync($"Provider '{name}' cannot answer: it is disabled, has no adapter, or its key or model is not configured (Ai:{name}:ApiKey / Ai:{name}:Model)."); return 3; }
            providers.Add(provider);
        }
        if (providers.Any(p => p.EvidenceLevel == "LIVE"))
        {
            // A real run must be tied to an approved, complete plan: pinned models, prices, budget, dataset, prompt and gates hashes.
            if (Arg("--plan") is not { } planPath || !File.Exists(planPath)) { await output.WriteLineAsync("A --live run needs --plan <approved benchmark plan> (see docs/ai/BENCHMARK-EXECUTION-PLAN.md). Nothing was sent."); return 2; }
            BenchmarkPlan plan;
            try { plan = AiBenchmarkPlans.Parse(await File.ReadAllTextAsync(planPath)); }
            catch (JsonException ex) { await output.WriteLineAsync("The plan is not valid for its schema: " + ex.Message); return 2; }
            var gatesText = Arg("--gates") is { } gp && File.Exists(gp) ? await File.ReadAllTextAsync(gp) : null;
            var planProblems = AiBenchmarkPlans.CheckRun(plan, aiOptions, providers.Where(p => p.EvidenceLevel == "LIVE").Select(p => p.Name).ToList(),
                Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw.Replace("\r\n", "\n")))), AiPrompt.Sha256,
                gatesText is null ? null : Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(gatesText.Replace("\r\n", "\n")))), dataset, library);
            if (planProblems.Count > 0) { foreach (var p in planProblems) await output.WriteLineAsync("PLAN: " + p); await output.WriteLineAsync("Nothing was sent."); return 2; }
        }
        if (providers.Any(p => p.EvidenceLevel == "LIVE")) await output.WriteLineAsync($"LIVE run: {dataset.Scenarios.Count} scenario(s) x {providers.Count(p => p.EvidenceLevel == "LIVE")} real provider(s) will be sent to the vendor(s).");
        BenchmarkPrices Prices(string name) => name switch
        {
            "openai" => new(aiOptions.OpenAI.InputPerMillion, aiOptions.OpenAI.OutputPerMillion), "anthropic" => new(aiOptions.Anthropic.InputPerMillion, aiOptions.Anthropic.OutputPerMillion), "gemini" => new(aiOptions.Gemini.InputPerMillion, aiOptions.Gemini.OutputPerMillion),
            _ => new(decimal.TryParse(Arg("--price-in"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var a) ? a : null, decimal.TryParse(Arg("--price-out"), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var b) ? b : null),
        };
        var sha = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(raw.Replace("\r\n", "\n"))));
        var report = await AiBenchmark.CompareAsync(providers, library, dataset, sha, Prices, aiOptions.MaxSuggestions, aiOptions.TimeoutSeconds, CancellationToken.None, gates, adjudication);
        var json = JsonSerializer.Serialize(report, new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true });
        if (Arg("--out") is { } outPath) await File.WriteAllTextAsync(outPath, json); else await output.WriteLineAsync(json);
        if (Arg("--markdown") is { } md) await File.WriteAllTextAsync(md, report.ToMarkdown());
        return 0;
    }
}
