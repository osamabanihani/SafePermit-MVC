using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Ai;

public sealed class PlanProvider
{
    /// <summary>openai | anthropic | gemini</summary>
    public string Vendor { get; set; } = "";
    /// <summary>The exact, pinned model identifier (never a "latest" alias).</summary>
    public string? ModelId { get; set; }
    /// <summary>The API mode used (OpenAI responses|chat, Anthropic output_config|tool, Gemini responseJsonSchema|responseSchema).</summary>
    public string? ApiMode { get; set; }
    public decimal? InputPerMillion { get; set; }
    public decimal? OutputPerMillion { get; set; }
    /// <summary>The date the prices were read from the vendor's price list or contract.</summary>
    public DateTime? PricesCheckedOn { get; set; }
    /// <summary>The recorded smoke-test fixture that proved the request form works for this model, and the date it was recorded.</summary>
    public string? SmokeFixture { get; set; }
    public DateTime? SmokePassedOn { get; set; }
}

/// <summary>Everything that must be fixed before a real benchmark so that it can be repeated and audited. Filled in by people; the shipped file is an empty TEMPLATE.</summary>
public sealed class BenchmarkPlan
{
    public int SchemaVersion { get; set; }
    public string PlanId { get; set; } = "";
    public string Version { get; set; } = "";
    /// <summary>TEMPLATE (nothing decided) or APPROVED (the owner and the safety lead signed it).</summary>
    public string Status { get; set; } = "TEMPLATE";
    /// <summary>Must be true: the benchmark sends only invented scenarios, never real company data.</summary>
    public bool? TestDataOnly { get; set; }
    public string? GitCommit { get; set; }
    public List<PlanProvider> Providers { get; set; } = [];
    /// <summary>Total spend limit (USD) for the whole benchmark including repetitions; also set as a hard limit at each vendor.</summary>
    public decimal? BudgetUsd { get; set; }
    public int Repetitions { get; set; }
    public string? DevelopmentDatasetSha256 { get; set; }
    public string? HoldoutDatasetSha256 { get; set; }
    public string? PromptSha256 { get; set; }
    public string? GatesSha256 { get; set; }
    public List<string> ApprovedBy { get; set; } = [];
    public DateTime? ApprovedAt { get; set; }
    public string? Notes { get; set; }
}

public static partial class AiBenchmarkPlans
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    [GeneratedRegex("^[0-9a-fA-F]{40}$")] private static partial Regex Commit();
    [GeneratedRegex("^[0-9a-fA-F]{64}$")] private static partial Regex Sha();
    public static BenchmarkPlan Parse(string json) => JsonSerializer.Deserialize<BenchmarkPlan>(json, Json) ?? throw new JsonException("empty");

    /// <summary>What is still missing or wrong. A TEMPLATE always has problems; an APPROVED plan must have none.</summary>
    public static List<string> Problems(BenchmarkPlan p)
    {
        var e = new List<string>();
        if (p.SchemaVersion != 1) e.Add("schemaVersion must be 1.");
        if (string.IsNullOrWhiteSpace(p.PlanId) || string.IsNullOrWhiteSpace(p.Version)) e.Add("planId and version are required.");
        if (p.Status is not ("TEMPLATE" or "APPROVED")) e.Add("status must be TEMPLATE or APPROVED.");
        if (p.TestDataOnly != true) e.Add("testDataOnly must be true: the benchmark may send invented scenarios only.");
        if (p.GitCommit is null || !Commit().IsMatch(p.GitCommit)) e.Add("gitCommit must be the 40-character commit being evaluated (clean working tree).");
        if (p.Providers.Count < 2) e.Add("a comparison needs at least two providers.");
        if (p.Providers.Select(x => x.Vendor).Distinct().Count() != p.Providers.Count) e.Add("each vendor appears once.");
        foreach (var x in p.Providers)
        {
            var at = $"provider '{x.Vendor}'";
            if (x.Vendor is not ("openai" or "anthropic" or "gemini")) e.Add($"{at}: vendor must be openai, anthropic or gemini.");
            if (string.IsNullOrWhiteSpace(x.ModelId)) e.Add($"{at}: modelId must be the exact pinned model identifier.");
            else if (x.ModelId.Contains("latest", StringComparison.OrdinalIgnoreCase)) e.Add($"{at}: a 'latest' alias is not a pinned model.");
            if (string.IsNullOrWhiteSpace(x.ApiMode)) e.Add($"{at}: apiMode is required.");
            if (x.InputPerMillion is not > 0 || x.OutputPerMillion is not > 0) e.Add($"{at}: input and output prices (USD per million tokens) are required.");
            if (x.PricesCheckedOn is null) e.Add($"{at}: pricesCheckedOn is required.");
            if (string.IsNullOrWhiteSpace(x.SmokeFixture) || x.SmokePassedOn is null) e.Add($"{at}: a passed smoke test (recorded fixture and date) is required before a benchmark.");
        }
        if (p.BudgetUsd is not > 0) e.Add("budgetUsd must be a positive spend limit.");
        if (p.Repetitions < 3) e.Add("repetitions must be at least 3 (variance between runs must be seen).");
        foreach (var (name, value) in new[] { ("developmentDatasetSha256", p.DevelopmentDatasetSha256), ("holdoutDatasetSha256", p.HoldoutDatasetSha256), ("promptSha256", p.PromptSha256), ("gatesSha256", p.GatesSha256) })
            if (value is null || !Sha().IsMatch(value)) e.Add($"{name} must be a 64-character SHA-256 of the file being used.");
        if (p.Status == "APPROVED")
        {
            if (p.ApprovedBy.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim().ToLowerInvariant()).Distinct().Count() < 2) e.Add("an APPROVED plan needs at least two different named approvers (the owner and the safety lead).");
            if (p.ApprovedAt is null) e.Add("an APPROVED plan needs an approval date.");
        }
        else if (p.ApprovedBy.Count > 0 || p.ApprovedAt is not null) e.Add("a TEMPLATE plan must not name approvers.");
        return e;
    }

    /// <summary>
    /// An upper bound on one full pass of the dataset over the given vendors: every request is assumed to use its whole input (at 2 characters per token, a deliberately pessimistic ratio) and the whole output cap.
    /// Reasoning or thinking tokens bill as output and are inside the cap; the real spend is normally far lower.
    /// </summary>
    public static decimal EstimateMaxUsdPerPass(BenchmarkPlan plan, IEnumerable<string> vendors, EvalDataset dataset, IHazardLibrary library, int maxOutputTokens)
    {
        decimal total = 0;
        foreach (var vendor in vendors)
        {
            var provider = plan.Providers.First(x => x.Vendor == vendor);
            foreach (var s in dataset.Scenarios)
            {
                var request = AiRequestBuilder.Build(new AiAnalysisInput(s.Input.WorkTitle, s.Input.Description, s.Input.PermitType, s.Language, s.Input.ExistingHazards), library);
                var inputTokens = (request.SystemPrompt.Length + request.UntrustedInputJson.Length + request.LibraryJson.Length + AiPrompt.JsonSchema.Length) / 2 + 200;
                total += (inputTokens * (provider.InputPerMillion ?? 0) + maxOutputTokens * (provider.OutputPerMillion ?? 0)) / 1_000_000m;
            }
        }
        return total;
    }

    /// <summary>The checks a live benchmark run must pass against its plan.</summary>
    public static List<string> CheckRun(BenchmarkPlan plan, AiOptions options, IReadOnlyList<string> vendors, string datasetSha, string promptSha, string? gatesSha, EvalDataset dataset, IHazardLibrary library)
    {
        var e = new List<string>();
        if (plan.Status != "APPROVED") e.Add("The plan is not APPROVED.");
        e.AddRange(Problems(plan).Select(x => "Plan: " + x));
        foreach (var v in vendors.Where(v => plan.Providers.All(p => p.Vendor != v))) e.Add($"'{v}' is not in the plan.");
        foreach (var v in vendors.Where(v => plan.Providers.Any(p => p.Vendor == v)))
        {
            var planned = plan.Providers.First(p => p.Vendor == v);
            var cfg = v switch { "openai" => options.OpenAI, "anthropic" => options.Anthropic, _ => options.Gemini };
            if (!string.Equals(cfg.Model, planned.ModelId, StringComparison.Ordinal)) e.Add($"{v}: the configured model is not the plan's pinned model.");
            if (cfg.InputPerMillion != planned.InputPerMillion || cfg.OutputPerMillion != planned.OutputPerMillion) e.Add($"{v}: the configured prices differ from the plan's.");
        }
        if (promptSha != plan.PromptSha256?.ToLowerInvariant() && !string.Equals(promptSha, plan.PromptSha256, StringComparison.OrdinalIgnoreCase)) e.Add("The prompt hash differs from the plan's.");
        if (!string.Equals(datasetSha, plan.DevelopmentDatasetSha256, StringComparison.OrdinalIgnoreCase) && !string.Equals(datasetSha, plan.HoldoutDatasetSha256, StringComparison.OrdinalIgnoreCase)) e.Add("The dataset's hash is neither the plan's development nor its hold-out dataset.");
        if (gatesSha is not null && !string.Equals(gatesSha, plan.GatesSha256, StringComparison.OrdinalIgnoreCase)) e.Add("The gates file's hash differs from the plan's.");
        if (e.Count == 0)
        {
            var perPass = EstimateMaxUsdPerPass(plan, vendors, dataset, library, options.MaxOutputTokens);
            if (perPass * plan.Repetitions > plan.BudgetUsd) e.Add($"The worst-case cost of {plan.Repetitions} pass(es) over these vendors is about {perPass * plan.Repetitions:0.00} USD, above the plan's budget of {plan.BudgetUsd:0.00} USD.");
        }
        return e;
    }
}

/// <summary>`--ai-benchmark-plan validate &lt;plan.json&gt;`: lists what is still missing before a real benchmark may run. Exit 0 only for an APPROVED plan with no problem.</summary>
public static class AiBenchmarkPlanCommand
{
    public static bool IsRun(string[] args) => args.Contains("--ai-benchmark-plan");

    public static async Task<int> RunAsync(string[] args, TextWriter output)
    {
        var i = Array.IndexOf(args, "--ai-benchmark-plan");
        var rest = args.Skip(i + 1).TakeWhile(a => !a.StartsWith("--")).ToList();
        if (rest.Count < 2 || rest[0] != "validate") { await output.WriteLineAsync("Usage: --ai-benchmark-plan validate <plan.json>. Use an absolute path."); return 2; }
        if (!File.Exists(rest[1])) { await output.WriteLineAsync("File not found: " + Path.GetFullPath(rest[1])); return 2; }
        BenchmarkPlan plan;
        try { plan = AiBenchmarkPlans.Parse(await File.ReadAllTextAsync(rest[1])); }
        catch (JsonException ex) { await output.WriteLineAsync("Not valid for the plan schema: " + ex.Message); return 2; }
        var problems = AiBenchmarkPlans.Problems(plan);
        foreach (var p in problems) await output.WriteLineAsync("PLAN: " + p);
        await output.WriteLineAsync(problems.Count == 0 && plan.Status == "APPROVED" ? "The plan is complete and APPROVED." : problems.Count == 0 ? "The plan is complete but still marked TEMPLATE (nobody has approved it)." : $"{problems.Count} item(s) missing: a real benchmark may not run.");
        return problems.Count == 0 && plan.Status == "APPROVED" ? 0 : 2;
    }
}
