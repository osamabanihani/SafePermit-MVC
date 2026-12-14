using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.Extensions.Options;

namespace SafePermit.Web.Ai;

public sealed class EvidenceFile
{
    public string? Path { get; set; }
    /// <summary>SHA-256 (upper-case hex) of the file's text with line endings normalised to LF.</summary>
    public string? Sha256 { get; set; }
}

public sealed class ActivationEvidence
{
    /// <summary>Informational only: the hash is checked against the library file the application actually loads.</summary>
    public EvidenceFile? Library { get; set; }
    public EvidenceFile? Gates { get; set; }
    public EvidenceFile? HoldoutDataset { get; set; }
    public EvidenceFile? BenchmarkReport { get; set; }
}

/// <summary>
/// The human decision record that allows one provider and model to be used by real users. It is a file written by the people who made the decision (nothing in the repository creates or signs one).
/// It does not replace the evidence it points at; it ties the decision to that exact evidence by hash, so changing the library, the gates, the hold-out set, the benchmark report, the prompt,
/// the provider or the model invalidates it.
/// </summary>
public sealed class ActivationRecord
{
    public int SchemaVersion { get; set; }
    public string? RecordId { get; set; }
    /// <summary>Must be APPROVED_FOR_USE.</summary>
    public string? Decision { get; set; }
    public string? Provider { get; set; }
    public string? Model { get; set; }
    public string? PromptSha256 { get; set; }
    public List<string> ApprovedBy { get; set; } = [];
    public DateTime? ApprovedAt { get; set; }
    public string? Scope { get; set; }
    public ActivationEvidence Evidence { get; set; } = new();
    /// <summary>Signatures of the approvers over every other field (see AiActivationSignatures). Without valid signatures from two configured approvers the record authenticates nothing.</summary>
    public List<ActivationSignature> Signatures { get; set; } = [];
}

public sealed record ActivationDecision(bool Allowed, IReadOnlyList<string> Problems)
{
    public static ActivationDecision Allow() => new(true, []);
    public static ActivationDecision Deny(params string[] problems) => new(false, problems);
}

/// <summary>
/// Fail-closed policy for switching AI on for real users. Operational AI needs, all at once: an approved and valid hazard library that is the file in use, expert-approved gates, an
/// expert-approved non-empty hold-out set, a final LIVE benchmark of exactly this provider, model and prompt on that hold-out set that passed every approved gate, and a signed decision record
/// that names two different approvers and ties them together by hash. Anything missing, unreadable, mismatched or inconsistent denies. The check reads files only; it never contacts a provider
/// or a database, and the offline commands (benchmark, smoke test) do not use it. The deterministic mock provider is allowed outside production only, for tests and demonstrations.
/// </summary>
public static class AiActivationPolicy
{
    private static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    private static readonly JsonSerializerOptions Lenient = new(JsonSerializerDefaults.Web);

    public static string ResolvePath(string contentRoot, string path) => Path.IsPathRooted(path) ? path : Path.Combine(contentRoot, path);

    public static string HashText(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text.Replace("\r\n", "\n"))));

    private static string? Hash(string path) { try { return File.Exists(path) ? HashText(File.ReadAllText(path)) : null; } catch (IOException) { return null; } catch (UnauthorizedAccessException) { return null; } }

    public static ActivationDecision Evaluate(AiOptions options, IHazardLibrary library, string contentRoot, bool production, DateTime utcNow)
    {
        var provider = (options.Provider ?? "disabled").Trim().ToLowerInvariant();
        if (provider == "mock") return production ? ActivationDecision.Deny("MOCK_NOT_ALLOWED_IN_PRODUCTION") : ActivationDecision.Allow();
        if (provider is not ("openai" or "anthropic" or "gemini")) return ActivationDecision.Deny("NO_OPERATIONAL_PROVIDER: the configured provider cannot serve users.");

        var problems = new List<string>();
        if (string.IsNullOrWhiteSpace(options.EvaluationReference)) problems.Add("EVALUATION_REFERENCE_MISSING: Ai:EvaluationReference is empty.");

        // 1. The decision record
        var recordPath = ResolvePath(contentRoot, options.ActivationRecordPath);
        if (!File.Exists(recordPath)) { problems.Add("ACTIVATION_RECORD_MISSING: no signed decision record exists at the configured path."); return new(false, problems); }
        ActivationRecord? record;
        try { record = JsonSerializer.Deserialize<ActivationRecord>(File.ReadAllText(recordPath), Strict); }
        catch (Exception ex) when (ex is JsonException or IOException or UnauthorizedAccessException) { problems.Add("ACTIVATION_RECORD_INVALID: the decision record cannot be read or has unknown fields."); return new(false, problems); }
        if (record is null) { problems.Add("ACTIVATION_RECORD_INVALID: the decision record is empty."); return new(false, problems); }

        if (record.SchemaVersion != 1) problems.Add("ACTIVATION_RECORD_INVALID: schemaVersion must be 1.");
        if (string.IsNullOrWhiteSpace(record.RecordId) || !string.Equals(record.RecordId, options.EvaluationReference, StringComparison.Ordinal)) problems.Add("ACTIVATION_RECORD_MISMATCH: the record id is not the configured Ai:EvaluationReference.");
        if (record.Decision != "APPROVED_FOR_USE") problems.Add("ACTIVATION_NOT_APPROVED: the record's decision is not APPROVED_FOR_USE.");
        if (record.ApprovedBy.Where(n => !string.IsNullOrWhiteSpace(n)).Select(n => n.Trim().ToLowerInvariant()).Distinct().Count() < 2) problems.Add("ACTIVATION_APPROVERS: the record needs at least two different named approvers.");
        if (record.ApprovedAt is not { } at || at.ToUniversalTime() > utcNow) problems.Add("ACTIVATION_DATE: the record needs an approval date that is not in the future.");
        if (!string.Equals(record.Provider, provider, StringComparison.OrdinalIgnoreCase)) problems.Add("ACTIVATION_PROVIDER: the record approves a different provider from the one configured.");
        var settings = provider switch { "openai" => options.OpenAI, "anthropic" => options.Anthropic, _ => options.Gemini };
        if (string.IsNullOrWhiteSpace(settings.Model) || !string.Equals(record.Model, settings.Model, StringComparison.Ordinal)) problems.Add("ACTIVATION_MODEL: the record approves a different model from the one configured.");
        if (!string.Equals(record.PromptSha256, AiPrompt.Sha256, StringComparison.OrdinalIgnoreCase)) problems.Add("ACTIVATION_PROMPT: the prompt has changed since the decision was recorded.");
        // The record is a file anyone with write access could edit and re-hash; it counts only if two configured approvers signed exactly this content.
        AiActivationSignatures.Verify(record, options, problems);

        // 2. The hazard library in use
        if (library.State != HazardLibraryState.Ready || library.ApprovedCount < 1) problems.Add("LIBRARY_NOT_APPROVED: the hazard library is not an expert-reviewed library with approved entries.");
        var libraryHash = Hash(ResolvePath(contentRoot, options.LibraryPath));
        if (libraryHash is null || !string.Equals(record.Evidence.Library?.Sha256, libraryHash, StringComparison.OrdinalIgnoreCase)) problems.Add("LIBRARY_EVIDENCE_MISMATCH: the library in use is not the one the decision record covers.");

        // 3. The evidence files named by the record
        var baseDir = Path.GetDirectoryName(Path.GetFullPath(recordPath))!;
        string? Evidence(EvidenceFile? file, string label)
        {
            if (file is null || string.IsNullOrWhiteSpace(file.Path) || string.IsNullOrWhiteSpace(file.Sha256)) { problems.Add($"{label}_EVIDENCE_MISSING: the record does not name the file and its hash."); return null; }
            if (Path.IsPathRooted(file.Path)) { problems.Add($"{label}_EVIDENCE_PATH: evidence paths must be relative to the record."); return null; }
            var full = Path.GetFullPath(Path.Combine(baseDir, file.Path));
            if (!full.StartsWith(baseDir + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) { problems.Add($"{label}_EVIDENCE_PATH: evidence must be inside the record's folder."); return null; }
            if (!File.Exists(full)) { problems.Add($"{label}_EVIDENCE_MISSING: the named file does not exist."); return null; }
            var text = File.ReadAllText(full);
            if (!string.Equals(HashText(text), file.Sha256, StringComparison.OrdinalIgnoreCase)) { problems.Add($"{label}_EVIDENCE_MISMATCH: the file has changed since the decision was recorded."); return null; }
            return text;
        }

        var gatesText = Evidence(record.Evidence.Gates, "GATES");
        if (gatesText is not null)
        {
            try
            {
                var gates = AiGates.Parse(gatesText);
                if (gates.Status != "APPROVED" || AiGates.Validate(gates).Count > 0) problems.Add("GATES_NOT_APPROVED: the acceptance gates are not approved by two named reviewers.");
            }
            catch (JsonException) { problems.Add("GATES_INVALID: the gates file cannot be read."); }
        }

        var holdoutText = Evidence(record.Evidence.HoldoutDataset, "HOLDOUT");
        string? holdoutHash = null;
        if (holdoutText is not null)
        {
            holdoutHash = HashText(holdoutText);
            try
            {
                var dataset = EvalDatasetValidator.Parse(holdoutText);
                if (dataset.Purpose != "HOLDOUT") problems.Add("HOLDOUT_WRONG_PURPOSE: the evaluation data is not marked as the hold-out set.");
                else if (!EvalDatasetTools.Report(dataset).ReadyForBenchmark) problems.Add("HOLDOUT_NOT_APPROVED: the hold-out set is empty, invalid or not fully expert-approved.");
            }
            catch (JsonException) { problems.Add("HOLDOUT_INVALID: the hold-out set cannot be read."); }
        }

        var reportText = Evidence(record.Evidence.BenchmarkReport, "BENCHMARK");
        if (reportText is not null)
        {
            try
            {
                var report = JsonSerializer.Deserialize<ComparisonReport>(reportText, Lenient);
                var entry = report?.Providers.FirstOrDefault(p => string.Equals(p.Provider, provider, StringComparison.OrdinalIgnoreCase));
                var gate = report?.Gates?.FirstOrDefault(g => string.Equals(g.Provider, provider, StringComparison.OrdinalIgnoreCase));
                if (report is null || !report.FinalComparison || report.DatasetPurpose != "HOLDOUT") problems.Add("BENCHMARK_NOT_FINAL: the report is not a final comparison on the hold-out set.");
                else if (holdoutHash is not null && !string.Equals(report.DatasetSha256, holdoutHash, StringComparison.OrdinalIgnoreCase)) problems.Add("BENCHMARK_DATASET_MISMATCH: the report was made on a different hold-out set.");
                if (entry is null) problems.Add("BENCHMARK_PROVIDER: the report has no result for the configured provider.");
                else
                {
                    if (entry.EvidenceLevel != "LIVE" || !entry.ScoresReportable) problems.Add("BENCHMARK_NOT_LIVE: the result is not a live, scored run.");
                    if (!string.Equals(entry.Model, settings.Model, StringComparison.Ordinal)) problems.Add("BENCHMARK_MODEL: the benchmarked model is not the configured model.");
                    if (!string.Equals(entry.PromptSha256, AiPrompt.Sha256, StringComparison.OrdinalIgnoreCase)) problems.Add("BENCHMARK_PROMPT: the benchmark used a different prompt.");
                }
                if (gate is null || gate.Overall != "PASS") problems.Add("BENCHMARK_GATES_NOT_PASSED: the provider did not pass every approved gate.");
            }
            catch (JsonException) { problems.Add("BENCHMARK_INVALID: the report cannot be read."); }
        }

        return new(problems.Count == 0, problems);
    }
}

/// <summary>Holds the activation decision for the running application. It is re-evaluated at most once a minute so that evidence changes take effect without a restart; any failure denies.</summary>
public sealed class AiActivationGate(Func<ActivationDecision> evaluate, TimeProvider? clock = null, TimeSpan? lifetime = null)
{
    private readonly TimeProvider _clock = clock ?? TimeProvider.System;
    private readonly TimeSpan _lifetime = lifetime ?? TimeSpan.FromMinutes(1);
    private readonly object _lock = new();
    private ActivationDecision? _cached;
    private DateTimeOffset _at;

    public ActivationDecision Current
    {
        get
        {
            lock (_lock)
            {
                var now = _clock.GetUtcNow();
                if (_cached is null || now - _at >= _lifetime)
                {
                    try { _cached = evaluate(); }
                    catch (Exception) { _cached = ActivationDecision.Deny("ACTIVATION_CHECK_FAILED: the evidence could not be evaluated."); }
                    _at = now;
                }
                return _cached;
            }
        }
    }

    public bool IsAllowed => Current.Allowed;

    public static AiActivationGate ForApplication(IOptions<AiOptions> options, IHazardLibrary library, string contentRoot, bool production) =>
        new(() => AiActivationPolicy.Evaluate(options.Value, library, contentRoot, production, DateTime.UtcNow));
}

/// <summary>`--ai-activation-check`: prints whether the current configuration and evidence would allow operational AI, and why not. Reads files only; exit 0 when allowed, 2 when denied.</summary>
public static class AiActivationCommand
{
    public static bool IsRun(string[] args) => args.Contains("--ai-activation-check");

    public static async Task<int> RunAsync(IOptions<AiOptions> options, IHazardLibrary library, string contentRoot, bool production, TextWriter output)
    {
        var decision = AiActivationPolicy.Evaluate(options.Value, library, contentRoot, production, DateTime.UtcNow);
        foreach (var problem in decision.Problems) await output.WriteLineAsync("ACTIVATION: " + problem);
        await output.WriteLineAsync(decision.Allowed
            ? "The evidence is complete: operational AI is allowed for the configured provider (it is still off unless Ai:Enabled is true)."
            : $"{decision.Problems.Count} problem(s): operational AI is refused until they are resolved by the people responsible. Nothing was changed.");
        return decision.Allowed ? 0 : 2;
    }
}
