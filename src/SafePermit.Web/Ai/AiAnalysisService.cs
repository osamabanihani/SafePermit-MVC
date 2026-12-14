using System.Collections.Concurrent;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace SafePermit.Web.Ai;

public sealed record AiAnalysisResult(string Status, AiOutput? Output, string? Provider, string? Model, string PromptVersion, long LatencyMs, int? InputTokens, int? OutputTokens,
    IReadOnlyList<string> Errors, string InputHash, decimal? EstimatedCostUsd = null)
{
    public const string Disclaimer = "Suggestions only. Not verified and not a safety assessment. A qualified person decides what goes into the permit.";
}

/// <summary>
/// Runs one analysis: checks the switches, minimises and delimits the input, asks the provider, and validates what comes back. It holds no database context and no
/// reference to permits, users or approvals, so it has no way to change any of them; its only product is a validated list of proposals.
/// </summary>
public sealed class AiAnalysisService(IAiProvider provider, IHazardLibrary library, IOptions<AiOptions> options, AiActivationGate activation, Microsoft.Extensions.Logging.ILogger<AiAnalysisService> log, AiUsageMeter? meter = null)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private AiOptions Options => options.Value;

    /// <summary>
    /// Enabled needs the switch, a provider that can answer, a recorded evaluation reference AND the activation policy: an approved library, approved gates, an approved hold-out set, a passed final
    /// benchmark of this provider, model and prompt, and a signed decision record. Missing or inconsistent evidence keeps AI off (fail closed); the manual workflow is unaffected.
    /// </summary>
    public bool IsEnabled => Options.Enabled && provider.IsOperational && !string.IsNullOrWhiteSpace(Options.EvaluationReference) && activation.IsAllowed;
    /// <summary>True when the switch is on but the evidence does not allow use (shown to administrators; details are in the log and `--ai-activation-check`).</summary>
    public bool ActivationBlocked => Options.Enabled && !activation.IsAllowed;
    public HazardLibraryState LibraryState => library.State;
    public int ApprovedLibraryEntries => library.ApprovedCount;

    public static IReadOnlyList<string> CheckInput(AiAnalysisInput input)
    {
        var e = new List<string>();
        if (string.IsNullOrWhiteSpace(input.WorkTitle) || input.WorkTitle.Trim().Length < 3) e.Add("WORK_TITLE_REQUIRED");
        else if (input.WorkTitle.Length > 120) e.Add("WORK_TITLE_TOO_LONG");
        if (input.Description is { Length: > 2000 }) e.Add("DESCRIPTION_TOO_LONG");
        if (input.PermitType is { } t && !System.Text.RegularExpressions.Regex.IsMatch(t, "^[a-z0-9-]{2,40}$")) e.Add("PERMIT_TYPE_INVALID");
        if (input.Language is not ("en" or "ar")) e.Add("LANGUAGE_INVALID");
        if (input.ExistingHazards.Count > 20) e.Add("TOO_MANY_HAZARDS");
        if (input.ExistingHazards.Any(h => h.Length > 200)) e.Add("HAZARD_TOO_LONG");
        return e;
    }

    public async Task<AiAnalysisResult> AnalyseAsync(AiAnalysisInput input, CancellationToken cancel)
    {
        if (!IsEnabled) return Result("DISABLED", hash: "");
        var problems = CheckInput(input);
        if (problems.Count > 0) return Result("INVALID_INPUT", errors: problems, hash: "");

        var request = AiRequestBuilder.Build(input, library);
        var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(request.UntrustedInputJson)))[..16];

        if (meter is not null && !meter.TryReserve()) return Result("BUDGET_EXCEEDED", hash: hash);

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        timeout.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(Options.TimeoutSeconds, 1, 120)));
        var clock = Stopwatch.StartNew();
        AiProviderResponse response;
        try { response = await provider.CompleteAsync(request, timeout.Token); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { return Result("TIMEOUT", ms: clock.ElapsedMilliseconds, hash: hash); }
        catch (AiProviderException ex) { log.LogWarning("AI provider {Provider} failed: {Kind}", provider.Name, ex.Kind); return Result(ex.Kind == AiFailureKind.Timeout ? "TIMEOUT" : "NOT_AVAILABLE", ms: clock.ElapsedMilliseconds, hash: hash); }
        catch (Exception ex) when (ex is not OperationCanceledException) { log.LogWarning("AI provider {Provider} failed: {Type}", provider.Name, ex.GetType().Name); return Result("PROVIDER_ERROR", ms: clock.ElapsedMilliseconds, hash: hash); }
        clock.Stop();

        var cost = meter?.Record(response.Provider, response.InputTokens, response.OutputTokens);
        var validation = new AiOutputValidator(library, Options.MaxSuggestions).Validate(response.RawJson, input.Language);
        if (!validation.Ok)
        {
            log.LogWarning("AI output rejected ({Errors}) from {Provider}", string.Join(",", validation.Errors.Take(5)), response.Provider); // codes only: never the model's text
            return Result("OUTPUT_REJECTED", errors: validation.Errors, ms: clock.ElapsedMilliseconds, hash: hash, response: response, cost: cost);
        }
        return Result(validation.Output!.Outcome == "ABSTAIN" ? "ABSTAINED" : "OK", output: validation.Output, ms: clock.ElapsedMilliseconds, hash: hash, response: response, cost: cost);
    }

    private AiAnalysisResult Result(string status, AiOutput? output = null, IReadOnlyList<string>? errors = null, long ms = 0, string hash = "", AiProviderResponse? response = null, decimal? cost = null) =>
        new(status, output, response?.Provider ?? provider.Name, response?.Model, AiPrompt.Version, ms, response?.InputTokens, response?.OutputTokens, errors ?? [], hash, cost);
}

/// <summary>
/// Builds the provider request from the work being planned. Used by the service, the benchmark and the smoke command so that all three send exactly the same thing. Data minimisation: only the
/// title, description, permit type and existing hazard names, with e-mail addresses, phone numbers and links removed; no names, ids or company data; only approved library entries.
/// </summary>
public static class AiRequestBuilder
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static AiProviderRequest Build(AiAnalysisInput input, IHazardLibrary library)
    {
        var untrusted = JsonSerializer.Serialize(new
        {
            workTitle = AiText.Redact(input.WorkTitle),
            description = input.Description is null ? null : AiText.Redact(input.Description),
            permitType = input.PermitType,
            existingHazards = input.ExistingHazards.Select(AiText.Redact).ToArray(),
        }, Json);
        var libraryJson = JsonSerializer.Serialize(library.ApprovedFor(input.PermitType).Select(h => new
        {
            id = h.Id,
            name = h.Name.For(input.Language),
            controls = h.Controls.Select(c => new { id = h.Id + "/" + c.Id, text = c.Text.For(input.Language) }),
        }), Json);
        return new AiProviderRequest(AiPrompt.Version, AiPrompt.System, untrusted, libraryJson, AiPrompt.ResponseSchema, input.Language);
    }
}

/// <summary>Per-user request throttle for the AI endpoint (in memory; one company per installation).</summary>
public sealed class AiRateLimiter(TimeProvider? clock = null)
{
    private readonly ConcurrentDictionary<string, Queue<DateTimeOffset>> _hits = new();
    private readonly TimeProvider _clock = clock ?? TimeProvider.System;

    public bool TryAcquire(string userId, int perMinute)
    {
        var now = _clock.GetUtcNow();
        var q = _hits.GetOrAdd(userId, _ => new Queue<DateTimeOffset>());
        lock (q)
        {
            while (q.Count > 0 && now - q.Peek() > TimeSpan.FromMinutes(1)) q.Dequeue();
            if (q.Count >= Math.Max(1, perMinute)) return false;
            q.Enqueue(now);
            return true;
        }
    }
}
