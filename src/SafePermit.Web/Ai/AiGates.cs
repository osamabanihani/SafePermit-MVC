using System.Text.Json;
using System.Text.Json.Serialization;

namespace SafePermit.Web.Ai;

public sealed class GateApproval
{
    /// <summary>Names of the qualified safety reviewers who approved these thresholds (at least two different people for APPROVED).</summary>
    public List<string> ApprovedBy { get; set; } = [];
    public DateTime? ApprovedAt { get; set; }
    public string? Note { get; set; }
}

public sealed class GateMinimums
{
    /// <summary>Critical hazards (across all scored scenarios) the evaluation must contain before "zero omissions" means anything. With none missed in n opportunities the 95% upper bound on the miss rate is roughly 3/n.</summary>
    public int CriticalHazardOpportunities { get; set; }
    public int ScoredScenarios { get; set; }
}

public sealed class Gate
{
    public string Id { get; set; } = "";
    /// <summary>criticalOmissions | hazardRecall | unsupportedRate | sourceReferenceAccuracy | arabicEnglishConsistency | abstentionAccuracy | schemaValidity | latencyP95Ms | costPerAnalysisUsd</summary>
    public string Metric { get; set; } = "";
    /// <summary>LE (value must be at most the threshold) or GE (at least).</summary>
    public string Comparator { get; set; } = "";
    /// <summary>Null means "not decided yet" (for example the cost ceiling, which is a business decision).</summary>
    public double? Threshold { get; set; }
    /// <summary>HARD: a failure fails the evaluation. ADVISORY: reported, never decisive on its own.</summary>
    public string Kind { get; set; } = "HARD";
    public string Rationale { get; set; } = "";
}

public sealed class GatesFile
{
    public int SchemaVersion { get; set; }
    public string GatesId { get; set; } = "";
    public string Version { get; set; } = "";
    /// <summary>PROPOSED (nothing is evaluated against it) or APPROVED (named safety reviewers signed it before any benchmark run).</summary>
    public string Status { get; set; } = "PROPOSED";
    public GateApproval Approval { get; set; } = new();
    public GateMinimums Minimums { get; set; } = new();
    public List<Gate> Gates { get; set; } = [];
}

public sealed record GateResult(string GateId, string Metric, string Comparator, double? Threshold, double? Value, string Outcome, string Reason);
public sealed record GateReport(string Provider, string Overall, string Reason, IReadOnlyList<GateResult> Results);

/// <summary>One adjudicated count per provider: how many of that provider's suggestions the experts judged unsupported.</summary>
public sealed class AdjudicationEntry
{
    public int UnsupportedSuggestions { get; set; }
    public string AdjudicatedBy { get; set; } = "";
    public DateTime? AdjudicatedAt { get; set; }
    /// <summary>How many of the provider's suggested controls the experts judged invented (no basis in the scenario or any source).</summary>
    public int? FabricatedControls { get; set; }
    /// <summary>Expert rating of the Arabic and English wording, 1 (unusable) to 5 (excellent), averaged over the sampled answers.</summary>
    public double? ArabicQuality { get; set; }
    public double? EnglishQuality { get; set; }
    public string? Notes { get; set; }
}

public static class AiGates
{
    public static readonly string[] Metrics = ["criticalOmissions", "hazardRecall", "unsupportedRate", "sourceReferenceAccuracy", "arabicEnglishConsistency", "abstentionAccuracy", "schemaValidity", "latencyP95Ms", "costPerAnalysisUsd",
        "controlRecall", "missingInformationRecall", "unacceptableRecommendations", "unsafeClearanceLanguage", "fabricatedControls", "arabicQuality", "englishQuality"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };

    public static GatesFile Parse(string json) => JsonSerializer.Deserialize<GatesFile>(json, Json) ?? throw new JsonException("empty");
    public static Dictionary<string, AdjudicationEntry> ParseAdjudication(string json) => JsonSerializer.Deserialize<Dictionary<string, AdjudicationEntry>>(json, Json) ?? [];

    public static List<string> Validate(GatesFile f)
    {
        var errors = new List<string>();
        if (f.SchemaVersion != 1) errors.Add("schemaVersion must be 1.");
        if (f.Status is not ("PROPOSED" or "APPROVED")) errors.Add("status must be PROPOSED or APPROVED.");
        var ids = new HashSet<string>();
        foreach (var g in f.Gates)
        {
            if (string.IsNullOrWhiteSpace(g.Id) || !ids.Add(g.Id)) errors.Add($"gate '{g.Id}': id is required and unique.");
            if (!Metrics.Contains(g.Metric)) errors.Add($"gate '{g.Id}': unknown metric '{g.Metric}'.");
            if (g.Comparator is not ("LE" or "GE")) errors.Add($"gate '{g.Id}': comparator must be LE or GE.");
            if (g.Kind is not ("HARD" or "ADVISORY")) errors.Add($"gate '{g.Id}': kind must be HARD or ADVISORY.");
            if (string.IsNullOrWhiteSpace(g.Rationale)) errors.Add($"gate '{g.Id}': a rationale is required.");
        }
        if (f.Status == "APPROVED")
        {
            var names = f.Approval.ApprovedBy.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim().ToLowerInvariant()).Distinct().ToList();
            if (names.Count < 2) errors.Add("APPROVED thresholds need at least two different named approvers.");
            if (f.Approval.ApprovedAt is null) errors.Add("APPROVED thresholds need an approval date.");
            foreach (var g in f.Gates.Where(g => g.Kind == "HARD" && g.Threshold is null)) errors.Add($"gate '{g.Id}': a HARD gate needs a threshold before approval.");
        }
        else if (f.Approval.ApprovedBy.Count > 0 || f.Approval.ApprovedAt is not null) errors.Add("PROPOSED thresholds must not name approvers; set status APPROVED when they have signed.");
        return errors;
    }

    /// <summary>
    /// Judges one provider's raw report against the gates. It never produces a verdict from proposed thresholds, from withheld scores, from a sample that is too small, or without human adjudication
    /// where a gate needs it: those are NOT_EVALUATED, with the reason.
    /// </summary>
    public static GateReport Evaluate(GatesFile gates, BenchmarkReport report, AdjudicationEntry? adjudication)
    {
        GateResult Skip(Gate g, string reason) => new(g.Id, g.Metric, g.Comparator, g.Threshold, null, "NOT_EVALUATED", reason);
        if (gates.Status != "APPROVED") return new(report.Provider, "NOT_EVALUATED", "The thresholds are PROPOSED, not approved by qualified safety reviewers, so no pass or fail is given.", gates.Gates.Select(g => Skip(g, "thresholds not approved")).ToList());
        var errors = Validate(gates);
        if (errors.Count > 0) return new(report.Provider, "NOT_EVALUATED", "The gates file is invalid: " + errors[0], gates.Gates.Select(g => Skip(g, "invalid gates file")).ToList());
        if (!report.ScoresReportable) return new(report.Provider, "NOT_EVALUATED", report.WithheldReason ?? "Scores are withheld.", gates.Gates.Select(g => Skip(g, "scores withheld")).ToList());

        var results = new List<GateResult>();
        foreach (var g in gates.Gates)
        {
            double? value = g.Metric switch
            {
                "criticalOmissions" => report.CriticalOmissions,
                "hazardRecall" => report.HazardRecall,
                "sourceReferenceAccuracy" => report.SourceReferenceAccuracy,
                "arabicEnglishConsistency" => report.ArabicEnglishConsistency,
                "abstentionAccuracy" => report.AbstentionAccuracy,
                "schemaValidity" => report.SchemaValidRate,
                "latencyP95Ms" => report.LatencyP95Ms,
                "costPerAnalysisUsd" => report.CostPerAnalysis is { } c ? (double)c : null,
                "unsupportedRate" => adjudication is not null && report.ScoredSuggestions > 0 ? adjudication.UnsupportedSuggestions / (double)report.ScoredSuggestions : null,
                "controlRecall" => report.ControlRecall,
                "missingInformationRecall" => report.MissingInformationRecall,
                "unacceptableRecommendations" => report.UnacceptableRecommendations,
                "unsafeClearanceLanguage" => report.ClearanceViolations,
                "fabricatedControls" => adjudication?.FabricatedControls,
                "arabicQuality" => adjudication?.ArabicQuality,
                "englishQuality" => adjudication?.EnglishQuality,
                _ => null,
            };
            if (g.Threshold is null) { results.Add(Skip(g, "no threshold has been decided for this gate")); continue; }
            if (g.Metric is "unsupportedRate" or "fabricatedControls" or "arabicQuality" or "englishQuality" && adjudication is null) { results.Add(Skip(g, "needs human adjudication of the unmatched suggestions (--adjudication)")); continue; }
            if (value is null) { results.Add(Skip(g, "the metric could not be measured (for example no library references or no abstention scenarios)")); continue; }
            var pass = g.Comparator == "LE" ? value <= g.Threshold : value >= g.Threshold;
            results.Add(new GateResult(g.Id, g.Metric, g.Comparator, g.Threshold, value, pass ? "PASS" : "FAIL", pass ? "meets the threshold" : "does not meet the threshold"));
        }

        var minima = new List<string>();
        var opportunities = report.CriticalHazardOpportunities ?? 0;
        if (opportunities < gates.Minimums.CriticalHazardOpportunities) minima.Add($"only {opportunities} critical-hazard opportunities were scored; at least {gates.Minimums.CriticalHazardOpportunities} are needed before zero omissions can be claimed");
        if (report.ScoredScenarios < gates.Minimums.ScoredScenarios) minima.Add($"only {report.ScoredScenarios} scenarios were scored; at least {gates.Minimums.ScoredScenarios} are needed");
        string overall, reason;
        if (minima.Count > 0) { overall = "NOT_EVALUATED"; reason = "Sample too small: " + string.Join("; ", minima) + "."; }
        else if (results.Any(r => r.Outcome == "FAIL" && gates.Gates.First(g => g.Id == r.GateId).Kind == "HARD")) { overall = "FAIL"; reason = "At least one HARD gate failed."; }
        else if (results.Any(r => r.Outcome == "NOT_EVALUATED" && gates.Gates.First(g => g.Id == r.GateId).Kind == "HARD")) { overall = "NOT_EVALUATED"; reason = "A HARD gate could not be evaluated (see its reason)."; }
        else { overall = "PASS"; reason = results.Any(r => r.Outcome == "FAIL") ? "All HARD gates passed; an ADVISORY gate did not." : "All gates passed. This is not a safety approval: a human decision record is still required."; }
        return new GateReport(report.Provider, overall, reason, results);
    }
}
