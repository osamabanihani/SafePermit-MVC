using System.Text.Json;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// Regression tests built on the sanitized recording of the first REAL Gemini response (gemini-3.5-flash-lite, 2026-11-07, one request, fixed synthetic scenario). The recording proves that
/// Google accepts our request form and that the answer passes our parser and validator. It says nothing about the quality or safety of the model's hazard suggestions.
/// </summary>
public sealed class AiRecordedGeminiTests
{
    private const string Name = "smoke-success";
    private static string FixturePath => RepoFile("tests/SafePermit.Web.Tests/Fixtures/ai/gemini/smoke-success.recorded.json");
    private static AiProviderRequest Request() => AiRequestBuilder.Build(AiSmokeCommand.Scenario, new FileHazardLibrary((string?)null));

    private static async Task<AiProviderResponse> Replay()
    {
        var handler = new ReplayHandler().Then(Fixture("gemini", Name, kind: "recorded"));
        var options = Options(retries: 0); options.Gemini.Model = "gemini-3.5-flash-lite";
        var provider = new GeminiProvider(new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan }, options, "RECORDED_FIXTURE", (_, _) => Task.CompletedTask, new Random(1));
        return await provider.CompleteAsync(Request(), default);
    }

    [Fact]
    public void The_recording_is_labelled_dated_and_contains_no_credential_or_request_header()
    {
        var text = File.ReadAllText(FixturePath);
        using var doc = JsonDocument.Parse(text);
        var root = doc.RootElement;
        Assert.Contains("RECORDED from a real provider request", root.GetProperty("_fixture").GetString());
        var meta = root.GetProperty("_recording");
        Assert.Equal("gemini", meta.GetProperty("provider").GetString()); Assert.Equal("gemini-3.5-flash-lite", meta.GetProperty("configuredModel").GetString());
        Assert.Equal("generativelanguage.googleapis.com", meta.GetProperty("host").GetString());
        Assert.Equal(AiSmokeCommand.ScenarioId, meta.GetProperty("scenarioId").GetString());
        Assert.Equal(AiPrompt.Sha256, meta.GetProperty("promptSha256").GetString());   // recorded with the prompt that is still current
        Assert.Equal(200, root.GetProperty("status").GetInt32());
        Assert.Equal(["content-type"], root.GetProperty("headers").EnumerateObject().Select(p => p.Name).ToArray());
        Assert.DoesNotMatch("(?i)AIza[A-Za-z0-9_-]{20,}|x-goog-api-key|authorization|bearer\\s+[A-Za-z0-9]|api[_-]?key", text);
        Assert.DoesNotMatch("(?i)[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}", text);   // no e-mail address
    }

    [Fact]
    public async Task The_adapter_parses_the_real_response_model_tokens_and_answer()
    {
        var response = await Replay();
        Assert.Equal("gemini", response.Provider);
        Assert.Equal("gemini-3.5-flash-lite", response.Model);
        Assert.Equal(252, response.InputTokens); Assert.Equal(163, response.OutputTokens);
        using var answer = JsonDocument.Parse(response.RawJson);
        Assert.Equal(1, answer.RootElement.GetProperty("schemaVersion").GetInt32());
        Assert.Equal("SUGGESTIONS", answer.RootElement.GetProperty("outcome").GetString());
    }

    [Fact]
    public async Task The_real_answer_was_valid_when_recorded_but_is_now_rejected_for_its_risk_level_claim_while_its_suggestions_remain_acceptable()
    {
        // Recorded 2026-11-07: it passed the checks of that day. The explanation said the work was "low risk", which a model must not say; the server now rejects such an answer whole.
        var response = await Replay();
        var validation = new AiOutputValidator(new FileHazardLibrary((string?)null), maxSuggestions: 10).Validate(response.RawJson, "en");
        Assert.False(validation.Ok);
        Assert.Contains("BAD_EXPLANATION:risk-level claim", validation.Errors);
        Assert.DoesNotMatch(AiText.Clearance(), response.RawJson);                    // it never contained clearance wording; the new rule is about risk classification

        using var doc = JsonDocument.Parse(response.RawJson);
        var neutral = response.RawJson.Replace(doc.RootElement.GetProperty("explanation").GetString()!, "The work involves inspecting a fire extinguisher in an office corridor.");
        var accepted = new AiOutputValidator(new FileHazardLibrary((string?)null), maxSuggestions: 10).Validate(neutral, "en");
        Assert.True(accepted.Ok, string.Join("; ", accepted.Errors));
        var output = accepted.Output!;
        Assert.Equal(2, output.Suggestions.Count);
        var hazard = output.Suggestions.Single(s => s.Kind == "HAZARD"); var control = output.Suggestions.Single(s => s.Kind == "CONTROL");
        Assert.Equal(hazard.Text, control.ForHazard);
        Assert.All(output.Suggestions, s => { Assert.Null(s.LibraryId); Assert.Equal("LOW", s.Confidence); Assert.Equal("AI_UNREVIEWED", s.Source); });
    }

    [Fact]
    public async Task A_replayed_real_response_is_recorded_fixture_evidence_and_can_never_produce_a_quality_score()
    {
        var handler = new ReplayHandler();
        var dataset = EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/scenarios.illustrative.json")));
        dataset.Scenarios = [.. dataset.Scenarios.Take(1)];
        var options = Options(retries: 0);
        handler.Then(Fixture("gemini", Name, kind: "recorded"));
        var provider = new GeminiProvider(new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan }, options, "RECORDED_FIXTURE", (_, _) => Task.CompletedTask, new Random(1));
        var report = await AiBenchmark.RunAsync(provider, new FileHazardLibrary((string?)null), dataset, new BenchmarkPrices(0.30m, 2.50m), 10, 5, default);
        Assert.Equal("RECORDED_FIXTURE", report.EvidenceLevel);
        Assert.False(report.ScoresReportable); Assert.Null(report.HazardRecall); Assert.Null(report.UnacceptableRecommendations);
        Assert.Contains("not LIVE", report.WithheldReason);
    }

    [Fact]
    public void The_estimated_cost_of_the_real_request_is_a_fraction_of_a_cent_at_paid_prices_and_zero_on_the_free_tier()
    {
        // 252 input and 163 output tokens at the paid prices of USD 0.30 and 2.50 per million tokens.
        var paid = (252 * 0.30m + 163 * 2.50m) / 1_000_000m;
        Assert.InRange(paid, 0.0004m, 0.0006m);
    }

    [Fact]
    public async Task The_recorded_503_and_the_recorded_success_both_replay_through_the_same_adapter()
    {
        var overload = new ReplayHandler().Then(Fixture("gemini", "smoke-error-503", kind: "recorded"));
        var options = Options(retries: 0);
        var provider = new GeminiProvider(new HttpClient(overload) { Timeout = Timeout.InfiniteTimeSpan }, options, "RECORDED_FIXTURE", (_, _) => Task.CompletedTask, new Random(1));
        var failure = await Assert.ThrowsAsync<AiProviderException>(() => provider.CompleteAsync(Request(), default));
        Assert.Equal(AiFailureKind.Transport, failure.Kind);
        Assert.NotNull((await Replay()).RawJson);
    }
}
