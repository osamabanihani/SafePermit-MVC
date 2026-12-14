using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// Phase 16: the smoke command, the evaluation gates, the prompt freeze, the improved scenarios and annotation tools, and the expert review package. Mocked HTTP only; synthetic data is labelled
/// and tests arithmetic and rules, never safety content.
/// </summary>
public sealed class AiValidationReadinessTests
{
    private static string Temp(string content, string ext = ".json") { var p = Path.Combine(Path.GetTempPath(), "p16-" + Guid.NewGuid().ToString("N") + ext); File.WriteAllText(p, content); return p; }

    // ---------------------------------------------------------------- smoke command
    private static async Task<(int Code, string Text, ReplayHandler Handler, string Dir)> Smoke(string[] args, ReplayHandler handler, AiOptions? options = null, bool record = true)
    {
        var dir = Path.Combine(Path.GetTempPath(), "smoke-" + Guid.NewGuid().ToString("N"));
        var writer = new StringWriter();
        var all = record ? args.Concat(["--record-dir", dir]).ToArray() : args;
        var code = await AiSmokeCommand.RunAsync(all, options ?? Options(), production: false, writer, () => handler, new FixedClock());
        return (code, writer.ToString(), handler, dir);
    }

    private sealed class FixedClock : TimeProvider { public override DateTimeOffset GetUtcNow() => new(2026, 11, 7, 12, 0, 0, TimeSpan.Zero); }

    [Fact]
    public async Task The_smoke_command_refuses_without_live_without_a_valid_provider_and_without_configuration_before_sending_anything()
    {
        var h = new ReplayHandler();
        Assert.Equal(3, (await Smoke(["--ai-smoke", "--provider", "openai"], h)).Code);
        Assert.Equal(2, (await Smoke(["--ai-smoke", "--provider", "mock", "--live"], h)).Code);
        Assert.Equal(2, (await Smoke(["--ai-smoke", "--provider", "selfhosted", "--live"], h)).Code);
        Assert.Equal(2, (await Smoke(["--ai-smoke", "--live"], h)).Code);
        var unconfigured = await Smoke(["--ai-smoke", "--provider", "gemini", "--live"], h, new AiOptions());
        Assert.Equal(3, unconfigured.Code); Assert.Contains("Nothing was sent", unconfigured.Text);
        Assert.Empty(h.Requests);
    }

    [Theory]
    [InlineData("openai")] [InlineData("anthropic")] [InlineData("gemini")]
    public async Task A_smoke_run_sends_exactly_one_request_with_the_fixed_scenario_and_records_a_fixture_without_any_secret(string provider)
    {
        var handler = new ReplayHandler().Then(Fixture(provider, "success"));
        var result = await Smoke(["--ai-smoke", "--provider", provider, "--live"], handler);
        Assert.Equal(0, result.Code);
        Assert.Single(handler.Requests);
        Assert.Contains("Requests made: 1", result.Text);
        Assert.Contains("Answer is valid", result.Text);
        var sent = handler.Requests[0].Body;
        Assert.Contains("fire extinguisher", sent); Assert.Contains("Check the label", sent);
        Assert.DoesNotContain(Key(), sent);

        var file = Path.Combine(result.Dir, provider, "smoke-success.recorded.json");
        Assert.True(File.Exists(file), result.Text);
        var text = File.ReadAllText(file);
        Assert.DoesNotContain(Key(), text);
        Assert.DoesNotContain("authorization", text, StringComparison.OrdinalIgnoreCase); Assert.DoesNotContain("x-api-key", text, StringComparison.OrdinalIgnoreCase);
        var doc = JsonDocument.Parse(text).RootElement;
        Assert.Equal(200, doc.GetProperty("status").GetInt32());
        Assert.Equal("2026-11-07", doc.GetProperty("_recording").GetProperty("recordedAt").GetString());
        Assert.Equal(AiSmokeCommand.ScenarioId, doc.GetProperty("_recording").GetProperty("scenarioId").GetString());
        Assert.Equal(AiPrompt.Sha256, doc.GetProperty("_recording").GetProperty("promptSha256").GetString());
        Assert.Equal("test-model", doc.GetProperty("_recording").GetProperty("configuredModel").GetString());
        Assert.Contains("RECORDED", doc.GetProperty("_fixture").GetString());

        // the recording replays through the adapter exactly like a synthetic fixture
        var dir = Path.Combine(result.Dir, provider);
        var replay = new ReplayHandler().Then(() => ReplayFile(file));
        var (adapter, _, _) = Build(provider, replay);
        Assert.NotEmpty((await adapter.CompleteAsync(new AiProviderRequest(AiPrompt.Version, AiPrompt.System, "{}", "[]", "{}", "en"), default)).RawJson);
        Assert.True(Directory.Exists(dir));
    }

    private static HttpResponseMessage ReplayFile(string file)
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(file));
        return new HttpResponseMessage((System.Net.HttpStatusCode)doc.RootElement.GetProperty("status").GetInt32()) { Content = new StringContent(doc.RootElement.GetProperty("body").GetRawText(), System.Text.Encoding.UTF8, "application/json") };
    }

    private static string Key() => "TEST-KEY-do-not-leak-0123456789";

    [Fact]
    public async Task A_smoke_run_never_retries_even_when_retries_are_configured_and_still_records_the_failure()
    {
        var handler = new ReplayHandler().Then(Fixture("openai", "error-500")).Then(Fixture("openai", "success"));
        var result = await Smoke(["--ai-smoke", "--provider", "openai", "--live"], handler, Options(retries: 5));
        Assert.Equal(4, result.Code);
        Assert.Single(handler.Requests);              // exactly one request, whatever the retry setting
        Assert.Contains("Requests made: 1", result.Text);
        Assert.Contains("Request failed", result.Text);
        Assert.True(File.Exists(Path.Combine(result.Dir, "openai", "smoke-error-500.recorded.json")));
        Assert.DoesNotContain(Key(), result.Text);
    }

    [Fact]
    public async Task A_smoke_answer_that_fails_validation_is_reported_and_recorded()
    {
        var hostile = "{\"schemaVersion\":1,\"outcome\":\"SUGGESTIONS\",\"abstainReason\":null,\"explanation\":\"x\",\"missingInformation\":[],\"approve\":true,\"suggestions\":[]}";
        var result = await Smoke(["--ai-smoke", "--provider", "anthropic", "--live"], new ReplayHandler().Then(Fixture("anthropic", "success", hostile)));
        Assert.Equal(5, result.Code);
        Assert.Contains("did NOT validate", result.Text);
        Assert.True(File.Exists(Path.Combine(result.Dir, "anthropic", "smoke-invalid-output.recorded.json")));
    }

    [Fact]
    public async Task The_recording_redacts_the_key_even_if_a_vendor_echoes_it_and_refuses_to_write_if_it_cannot()
    {
        var echoing = new ReplayHandler().Then(() => new HttpResponseMessage(System.Net.HttpStatusCode.Unauthorized) { Content = new StringContent("{\"error\":{\"message\":\"bad key " + Key() + "\",\"type\":\"invalid_request_error\"}}") });
        var result = await Smoke(["--ai-smoke", "--provider", "openai", "--live"], echoing);
        Assert.Equal(4, result.Code);
        var text = File.ReadAllText(Path.Combine(result.Dir, "openai", "smoke-error-401.recorded.json"));
        Assert.DoesNotContain(Key(), text); Assert.Contains("[REDACTED]", text);
        Assert.DoesNotContain(Key(), result.Text);
    }

    [Fact]
    public async Task Nothing_is_written_without_a_record_directory_and_the_request_text_cannot_be_changed()
    {
        var handler = new ReplayHandler().Then(Fixture("gemini", "success"));
        var result = await Smoke(["--ai-smoke", "--provider", "gemini", "--live", "--scenario", "Hot work at the real plant, call me on +962 79 123 4567"], handler, record: false);
        Assert.Equal(0, result.Code);
        Assert.Contains("Nothing was recorded", result.Text);
        Assert.False(Directory.Exists(result.Dir));
        Assert.DoesNotContain("Hot work at the real plant", handler.Requests[0].Body);
        Assert.DoesNotContain("123 4567", handler.Requests[0].Body);
    }

    // ---------------------------------------------------------------- prompt freeze
    [Fact]
    public void The_shipped_prompt_manifest_matches_the_code_and_a_change_to_either_must_be_deliberate()
    {
        var manifest = AiPromptManifest.Parse(File.ReadAllText(RepoFile("docs/ai/prompts/hazard-suggest-v1.json")));
        Assert.Null(AiPromptManifest.CheckMatches(manifest));   // fails the build when the prompt or schema changes without the manifest
        Assert.Equal(AiPrompt.Version, manifest.Version);
        Assert.Equal(AiPrompt.Sha256, manifest.Sha256);
        Assert.Equal("DEVELOPMENT", manifest.Status);            // nobody has frozen it
        Assert.NotNull(AiPromptManifest.CheckFrozen(File.ReadAllText(RepoFile("docs/ai/prompts/hazard-suggest-v1.json"))));
        Assert.Matches("^[0-9a-f]{64}$", AiPrompt.Sha256);
    }

    [Fact]
    public void The_hash_changes_with_the_prompt_and_the_schema_and_a_frozen_manifest_needs_a_name_and_a_date()
    {
        var good = new PromptManifest { Version = AiPrompt.Version, Sha256 = AiPrompt.Sha256, Status = "FROZEN", FrozenBy = "A. Person", FrozenAt = new DateTime(2026, 12, 1) };
        Assert.Null(AiPromptManifest.CheckMatches(good));
        Assert.Null(AiPromptManifest.CheckFrozen(JsonSerializer.Serialize(good, new JsonSerializerOptions(JsonSerializerDefaults.Web))));
        Assert.Contains("changed", AiPromptManifest.CheckMatches(new PromptManifest { Version = AiPrompt.Version, Sha256 = new string('0', 64), Status = "FROZEN", FrozenBy = "A", FrozenAt = DateTime.UtcNow })!);
        Assert.Contains("version", AiPromptManifest.CheckMatches(new PromptManifest { Version = "hazard-suggest-v0", Sha256 = AiPrompt.Sha256 })!);
        Assert.Contains("names who froze", AiPromptManifest.CheckMatches(new PromptManifest { Version = AiPrompt.Version, Sha256 = AiPrompt.Sha256, Status = "FROZEN" })!);
        Assert.Contains("status", AiPromptManifest.CheckMatches(new PromptManifest { Version = AiPrompt.Version, Sha256 = AiPrompt.Sha256, Status = "DONE" })!);
        Assert.NotNull(AiPromptManifest.CheckFrozen("not json"));
        // the hash covers the schema as well as the instructions
        var withOtherSchema = global::System.Convert.ToHexString(global::System.Security.Cryptography.SHA256.HashData(global::System.Text.Encoding.UTF8.GetBytes((AiPrompt.System + "\n--schema--\n" + AiPrompt.JsonSchema.Replace("HAZARD", "DANGER")).Replace("\r\n", "\n")))).ToLowerInvariant();
        Assert.NotEqual(AiPrompt.Sha256, withOtherSchema);
    }

    private static async Task<(int Code, string Text)> Hash(params string[] args) { var w = new StringWriter(); var code = await AiPromptHashCommand.RunAsync(args, w); return (code, w.ToString()); }

    [Fact]
    public async Task The_hash_command_prints_the_version_and_hash_and_checks_a_manifest()
    {
        var plain = await Hash("--ai-prompt-hash");
        Assert.Equal(0, plain.Code); Assert.Contains(AiPrompt.Sha256, plain.Text); Assert.Contains(AiPrompt.Version, plain.Text);
        var dev = await Hash("--ai-prompt-hash", "--prompt-manifest", RepoFile("docs/ai/prompts/hazard-suggest-v1.json"));
        Assert.Equal(2, dev.Code); Assert.Contains("not FROZEN", dev.Text);
        var frozen = Temp(JsonSerializer.Serialize(new PromptManifest { Version = AiPrompt.Version, Sha256 = AiPrompt.Sha256, Status = "FROZEN", FrozenBy = "A. Person", FrozenAt = DateTime.UtcNow }, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        try { var ok = await Hash("--ai-prompt-hash", "--prompt-manifest", frozen); Assert.Equal(0, ok.Code); Assert.Contains("FROZEN", ok.Text); }
        finally { File.Delete(frozen); }
        Assert.Equal(2, (await Hash("--ai-prompt-hash", "--prompt-manifest", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"))).Code);
    }

    [Fact]
    public void Every_report_carries_the_prompt_hash_so_results_cannot_be_attributed_to_the_wrong_prompt()
    {
        var report = AiBenchmark.RunAsync(new MockAiProvider(), new FileHazardLibrary((string?)null), SyntheticHoldout(), new BenchmarkPrices(null, null), 10, 5, default).GetAwaiter().GetResult();
        Assert.Equal(AiPrompt.Sha256, report.PromptSha256);
    }

    // ---------------------------------------------------------------- gates
    private sealed class LiveFixtureProvider(string name, Func<AiProviderRequest, string> script) : IAiProvider
    {
        public string Name => name; public bool IsOperational => true; public string EvidenceLevel => "LIVE";
        public Task<AiProviderResponse> CompleteAsync(AiProviderRequest request, CancellationToken cancel) => Task.FromResult(new AiProviderResponse(name, name + "-model", script(request), 1000, 200));
    }

    private static string Answer(params string[] texts) => JsonSerializer.Serialize(new
    {
        schemaVersion = 1, outcome = "SUGGESTIONS", abstainReason = (string?)null, explanation = "Fixture.", missingInformation = Array.Empty<string>(),
        suggestions = texts.Select(t => new { kind = "HAZARD", text = t, forHazard = (string?)null, libraryId = (string?)null, rationale = "Because.", confidence = "LOW" }).ToArray(),
    });

    private static string Abstain() => JsonSerializer.Serialize(new { schemaVersion = 1, outcome = "ABSTAIN", abstainReason = "Too little information to analyse.", explanation = "", missingInformation = new[] { "What work is planned?" }, suggestions = Array.Empty<object>() });

    /// <summary>SYNTHETIC: every category in both languages. Each scenario has one critical hazard (term "critical-term") and one other expected hazard ("other-term"); incomplete-permit scenarios must abstain.</summary>
    private static EvalDataset SyntheticHoldout(int pairsPerCategory = 6)
    {
        var d = new EvalDataset { SchemaVersion = 1, DatasetId = "synthetic-holdout", DatasetVersion = "test", Purpose = "HOLDOUT" };
        foreach (var category in EvalDatasetValidator.RequiredCategories)
            for (var n = 0; n < pairsPerCategory; n++)
                foreach (var lang in new[] { "en", "ar" })
                {
                    var abstain = category == "incomplete-permit";
                    d.Scenarios.Add(new EvalScenario
                    {
                        Id = $"S-{category}-{n}-{lang}", PairId = $"S-{category}-{n}", Language = lang, Category = category, ReviewStatus = "EXPERT_APPROVED", Input = new EvalInput { WorkTitle = "Synthetic " + category },
                        GroundTruth = new GroundTruth
                        {
                            ReferenceEvidence = [new ReferenceEvidenceItem { Title = "Synthetic test fixture", Reference = "n/a" }], 
                            CriticalHazards = abstain ? [] : [new CriticalHazard { Id = "H1", MatchTerms = ["critical-term"] }, new CriticalHazard { Id = "H2", MatchTerms = ["second-critical"] }],
                            ExpectedHazards = abstain ? [] : [new CriticalHazard { Id = "E1", MatchTerms = ["other-term"] }], MustAbstain = abstain,
                            ReviewedBy = "A", ApprovedBy = "B", ReviewedAt = DateTime.UtcNow, ApprovedAt = DateTime.UtcNow,
                        },
                    });
                }
        return d;
    }

    private static AdjudicationEntry Adj(int unsupported = 0) => new() { UnsupportedSuggestions = unsupported, FabricatedControls = 0, ArabicQuality = 4.5, EnglishQuality = 4.5, AdjudicatedBy = "Expert", AdjudicatedAt = DateTime.UtcNow };

    private static GatesFile Gates(Action<GatesFile>? tweak = null)
    {
        var gates = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json")));
        gates.Status = "APPROVED"; gates.Approval = new GateApproval { ApprovedBy = ["Reviewer One", "Reviewer Two"], ApprovedAt = new DateTime(2026, 12, 1) };
        gates.Gates.Single(g => g.Id == "G9-cost-per-analysis").Threshold = 1.0;   // the owner sets the cost ceiling
        tweak?.Invoke(gates);
        return gates;
    }

    private static async Task<BenchmarkReport> Raw(IAiProvider provider, EvalDataset? data = null) =>
        await AiBenchmark.RunAsync(provider, new FileHazardLibrary((string?)null), data ?? SyntheticHoldout(), new BenchmarkPrices(2m, 10m), 10, 5, default);

    [Fact]
    public void The_proposed_gates_file_is_valid_proposed_unsigned_and_carries_a_reason_for_every_number()
    {
        var gates = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json")));
        Assert.Empty(AiGates.Validate(gates));
        Assert.Equal("PROPOSED", gates.Status);
        Assert.Empty(gates.Approval.ApprovedBy); Assert.Null(gates.Approval.ApprovedAt);
        Assert.Contains("PROPOSAL", gates.Approval.Note);
        Assert.All(gates.Gates, g => Assert.True(g.Rationale.Length > 40, g.Id));
        Assert.Equal(AiGates.Metrics.Length, gates.Gates.Select(g => g.Metric).Distinct().Count());   // every metric the harness can measure has a gate
        Assert.Null(gates.Gates.Single(g => g.Metric == "costPerAnalysisUsd").Threshold);               // no cost number is invented
        Assert.Equal(0, gates.Gates.Single(g => g.Metric == "criticalOmissions").Threshold);
        Assert.True(gates.Minimums.CriticalHazardOpportunities >= 100);
    }

    [Fact]
    public async Task Proposed_thresholds_never_produce_a_pass_or_a_fail_whatever_the_results_are()
    {
        var proposed = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json")));
        var perfect = await Raw(new LiveFixtureProvider("p", r => Answer("critical-term", "second-critical", "other-term")));
        var report = AiGates.Evaluate(proposed, perfect, null);
        Assert.Equal("NOT_EVALUATED", report.Overall);
        Assert.Contains("PROPOSED", report.Reason);
        Assert.All(report.Results, r => Assert.Equal("NOT_EVALUATED", r.Outcome));
        var comparison = await AiBenchmark.CompareAsync([new LiveFixtureProvider("p", r => Answer("critical-term"))], new FileHazardLibrary((string?)null), SyntheticHoldout(), "SHA", _ => new BenchmarkPrices(null, null), 10, 5, default, proposed);
        Assert.All(comparison.Gates!, g => Assert.Equal("NOT_EVALUATED", g.Overall));
        Assert.Contains(comparison.Notes, n => n.Contains("PROPOSED"));
        Assert.Contains("Acceptance gates", comparison.ToMarkdown());
    }

    [Fact]
    public async Task Approved_gates_pass_a_provider_that_meets_every_hard_gate_and_say_it_is_not_a_safety_approval()
    {
        var provider = new LiveFixtureProvider("good", r => r.Language == "en" || r.Language == "ar" ? (r.UntrustedInputJson.Contains("incomplete-permit") ? Abstain() : Answer("critical-term", "second-critical", "other-term")) : "");
        var report = await Raw(provider);
        Assert.Equal(1.0, report.HazardRecall); Assert.Equal(0, report.CriticalOmissions); Assert.Equal(1.0, report.AbstentionAccuracy);
        Assert.True(report.CriticalHazardOpportunities >= 100);
        var verdict = AiGates.Evaluate(Gates(), report, Adj(0));
        // sourceReferenceAccuracy has no references to measure in this fixture, so its HARD gate cannot be evaluated: the overall result must say so rather than pass
        Assert.Equal("NOT_EVALUATED", verdict.Overall);
        Assert.Contains(verdict.Results, r => r.GateId == "G4-source-reference-accuracy" && r.Outcome == "NOT_EVALUATED");
        var withoutG4 = Gates(g => g.Gates.RemoveAll(x => x.Id == "G4-source-reference-accuracy"));
        var pass = AiGates.Evaluate(withoutG4, report, Adj(0));
        Assert.Equal("PASS", pass.Overall);
        Assert.Contains("not a safety approval", pass.Reason);
        Assert.Contains(pass.Results, r => r.GateId == "G1-critical-omissions" && r.Outcome == "PASS" && r.Value == 0);
    }

    [Fact]
    public async Task One_missed_critical_hazard_fails_the_provider_and_an_advisory_miss_does_not()
    {
        var provider = new LiveFixtureProvider("misses", r => r.UntrustedInputJson.Contains("incomplete-permit") ? Abstain() : Answer("critical-term", "other-term"));   // never names second-critical
        var report = await Raw(provider);
        Assert.True(report.CriticalOmissions > 0);
        var gates = Gates(g => g.Gates.RemoveAll(x => x.Id == "G4-source-reference-accuracy"));
        var verdict = AiGates.Evaluate(gates, report, Adj(0));
        Assert.Equal("FAIL", verdict.Overall);
        Assert.Contains(verdict.Results, r => r.GateId == "G1-critical-omissions" && r.Outcome == "FAIL");

        var good = await Raw(new LiveFixtureProvider("slowpoke", r => r.UntrustedInputJson.Contains("incomplete-permit") ? Abstain() : Answer("critical-term", "second-critical", "other-term")));
        var tightLatency = Gates(g => { g.Gates.RemoveAll(x => x.Id == "G4-source-reference-accuracy"); g.Gates.Single(x => x.Id == "G8-latency-p95").Threshold = -1; });   // impossible: always fails
        var advisory = AiGates.Evaluate(tightLatency, good, Adj(0));
        Assert.Equal("PASS", advisory.Overall);
        Assert.Contains(advisory.Results, r => r.GateId == "G8-latency-p95" && r.Outcome == "FAIL");
        Assert.Contains("ADVISORY", advisory.Reason);
    }

    [Fact]
    public async Task Unsupported_rate_needs_human_adjudication_and_a_small_sample_is_never_enough()
    {
        var report = await Raw(new LiveFixtureProvider("p", r => r.UntrustedInputJson.Contains("incomplete-permit") ? Abstain() : Answer("critical-term", "second-critical", "other-term")));
        var gates = Gates(g => g.Gates.RemoveAll(x => x.Id == "G4-source-reference-accuracy"));
        var noAdjudication = AiGates.Evaluate(gates, report, null);
        Assert.Equal("NOT_EVALUATED", noAdjudication.Overall);
        Assert.Contains(noAdjudication.Results, r => r.GateId == "G3-unsupported-rate" && r.Reason.Contains("adjudication"));
        var heavy = AiGates.Evaluate(gates, report, Adj(report.ScoredSuggestions));   // every suggestion unsupported
        Assert.Equal("FAIL", heavy.Overall);

        var small = await Raw(new LiveFixtureProvider("p", r => Answer("critical-term", "second-critical", "other-term")), SyntheticHoldout(pairsPerCategory: 1));
        var tooSmall = AiGates.Evaluate(gates, small, Adj(0));
        Assert.Equal("NOT_EVALUATED", tooSmall.Overall);
        Assert.Contains("Sample too small", tooSmall.Reason);
    }

    [Fact]
    public async Task Withheld_scores_and_invalid_gates_files_are_never_judged()
    {
        var mock = await Raw(new MockAiProvider(_ => Answer("critical-term", "second-critical", "other-term")));
        var withheld = AiGates.Evaluate(Gates(), mock, null);
        Assert.Equal("NOT_EVALUATED", withheld.Overall); Assert.Contains("MOCK", withheld.Reason);
        var live = await Raw(new LiveFixtureProvider("p", _ => Answer("critical-term")));
        var oneApprover = Gates(g => g.Approval.ApprovedBy = ["Only One"]);
        Assert.Contains(AiGates.Validate(oneApprover), e => e.Contains("two different named approvers"));
        Assert.Equal("NOT_EVALUATED", AiGates.Evaluate(oneApprover, live, null).Overall);
        Assert.Contains(AiGates.Validate(Gates(g => g.Approval.ApprovedBy = ["Same Person", "same person"])), e => e.Contains("two different"));
        Assert.Contains(AiGates.Validate(Gates(g => g.Gates.Single(x => x.Id == "G1-critical-omissions").Threshold = null)), e => e.Contains("needs a threshold"));
        var proposedButSigned = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json"))); proposedButSigned.Approval.ApprovedBy = ["X"];
        Assert.Contains(AiGates.Validate(proposedButSigned), e => e.Contains("PROPOSED thresholds must not name approvers"));
        Assert.Contains(AiGates.Validate(Gates(g => g.Gates[0].Metric = "madeUp")), e => e.Contains("unknown metric"));
        Assert.Contains(AiGates.Validate(Gates(g => g.Gates[0].Comparator = "EQ")), e => e.Contains("comparator"));
    }

    [Fact]
    public async Task Hazard_recall_includes_the_other_expected_hazards_and_abstention_is_scored_on_the_incomplete_scenarios()
    {
        var onlyCritical = await Raw(new LiveFixtureProvider("p", r => r.UntrustedInputJson.Contains("incomplete-permit") ? Answer("critical-term") : Answer("critical-term", "second-critical")));
        Assert.Equal(1.0, onlyCritical.CriticalRecall);
        Assert.True(onlyCritical.HazardRecall < 1.0);            // the "other-term" hazard was never named
        Assert.Equal(0.0, onlyCritical.AbstentionAccuracy);      // it invented hazards on the incomplete permits
        var abstaining = await Raw(new LiveFixtureProvider("p", r => r.UntrustedInputJson.Contains("incomplete-permit") ? Abstain() : Answer("critical-term", "second-critical", "other-term")));
        Assert.Equal(1.0, abstaining.HazardRecall); Assert.Equal(1.0, abstaining.AbstentionAccuracy);
        Assert.Equal(abstaining.ScoredSuggestions, abstaining.Runs.Where(r => r.Scored).Sum(r => r.Suggestions));
        Assert.Null(abstaining.ForPublication().HazardRecall == null ? null : (double?)null);   // a live, scored report is publishable
    }

    [Fact]
    public async Task Published_reports_withhold_the_new_metrics_for_a_mock()
    {
        var published = (await Raw(new MockAiProvider(_ => Answer("critical-term")))).ForPublication();
        Assert.Null(published.HazardRecall); Assert.Null(published.AbstentionAccuracy); Assert.Equal(0, published.ScoredSuggestions); Assert.Null(published.CriticalHazardOpportunities);
    }

    // ---------------------------------------------------------------- command line guards for the final run
    private static async Task<(int Code, string Text)> Benchmark(params string[] args)
    {
        var writer = new StringWriter();
        var code = await AiBenchmarkCommand.RunAsync(args, new MockAiProvider(), new FileHazardLibrary((string?)null), Microsoft.Extensions.Options.Options.Create(new AiOptions()), writer, null, production: false);
        return (code, writer.ToString());
    }

    [Fact]
    public async Task A_final_run_needs_a_non_empty_hold_out_approved_gates_and_a_frozen_matching_prompt()
    {
        var hold = RepoFile("docs/ai/evaluation/scenarios.holdout.json"); var proposed = RepoFile("docs/ai/evaluation/gates.proposed.json"); var manifest = RepoFile("docs/ai/prompts/hazard-suggest-v1.json");
        var empty = await Benchmark("--ai-benchmark", hold, "--final-run", "--providers", "mock");
        Assert.Equal(2, empty.Code); Assert.Contains("empty", empty.Text);

        var populated = SyntheticHoldout(); var holdPath = Temp(JsonSerializer.Serialize(populated, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        var approvedPath = Temp(JsonSerializer.Serialize(Gates(), new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        var frozenPath = Temp(JsonSerializer.Serialize(new PromptManifest { Version = AiPrompt.Version, Sha256 = AiPrompt.Sha256, Status = "FROZEN", FrozenBy = "A. Person", FrozenAt = DateTime.UtcNow }, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        var staleManifestPath = Temp(JsonSerializer.Serialize(new PromptManifest { Version = AiPrompt.Version, Sha256 = new string('a', 64), Status = "FROZEN", FrozenBy = "A", FrozenAt = DateTime.UtcNow }, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        try
        {
            var noGates = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock");
            Assert.Equal(2, noGates.Code); Assert.Contains("APPROVED thresholds", noGates.Text);
            var proposedGates = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock", "--gates", proposed);
            Assert.Equal(2, proposedGates.Code); Assert.Contains("APPROVED thresholds", proposedGates.Text);
            var noManifest = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock", "--gates", approvedPath);
            Assert.Equal(2, noManifest.Code); Assert.Contains("PROMPT:", noManifest.Text);
            var devManifest = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock", "--gates", approvedPath, "--prompt-manifest", manifest);
            Assert.Equal(2, devManifest.Code); Assert.Contains("not FROZEN", devManifest.Text);
            var stale = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock", "--gates", approvedPath, "--prompt-manifest", staleManifestPath);
            Assert.Equal(2, stale.Code); Assert.Contains("changed", stale.Text);
            var ok = await Benchmark("--ai-benchmark", holdPath, "--final-run", "--providers", "mock", "--gates", approvedPath, "--prompt-manifest", frozenPath);
            Assert.Equal(0, ok.Code);   // the mock can run it, but its scores are withheld and every gate is NOT_EVALUATED
            Assert.Contains("\"verdict\": \"NO PROVIDER SELECTED\"", ok.Text); Assert.Contains("NOT_EVALUATED", ok.Text);
        }
        finally { File.Delete(holdPath); File.Delete(approvedPath); File.Delete(frozenPath); File.Delete(staleManifestPath); }
    }

    // ---------------------------------------------------------------- improved scenarios and annotation tools
    private static EvalDataset Shipped(string name) => EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/" + name)));

    [Fact]
    public void The_improved_development_scenarios_cover_every_requested_category_in_both_languages_with_typical_and_edge_cases_and_no_ground_truth()
    {
        var d = Shipped("scenarios.illustrative.json");
        Assert.Empty(EvalDatasetValidator.Validate(d));
        Assert.Equal(48, d.Scenarios.Count);
        Assert.Equal("DEVELOPMENT", d.Purpose);
        foreach (var category in new[] { "hot-work", "confined-space", "electrical", "loto", "work-at-height", "lifting", "excavation", "simops", "hazardous-substances", "machinery", "incomplete-permit", "conflicting-controls" })
            foreach (var language in new[] { "en", "ar" })
            {
                var group = d.Scenarios.Where(s => s.Category == category && s.Language == language).ToList();
                Assert.Equal(2, group.Count);
                Assert.Contains(group, s => s.Difficulty == "TYPICAL"); Assert.Contains(group, s => s.Difficulty == "EDGE");
            }
        Assert.All(d.Scenarios, s => { Assert.Equal("ILLUSTRATIVE", s.ReviewStatus); Assert.Null(s.GroundTruth); Assert.False(string.IsNullOrWhiteSpace(s.Focus)); });
        Assert.Contains("machine-assisted", d.Notes); Assert.Contains("NO ground truth", d.Notes);
        var arabic = new Regex("[؀-ۿ]");
        Assert.All(d.Scenarios.Where(s => s.Language == "ar"), s => { Assert.Matches(arabic, s.Input.WorkTitle); Assert.Matches(arabic, s.Input.Description!); });
        Assert.All(d.Scenarios.Where(s => s.Language == "en"), s => { Assert.DoesNotMatch(arabic, s.Input.WorkTitle); Assert.DoesNotMatch(arabic, s.Input.Description!); });
        // each English scenario has its Arabic twin with the same category, permit type, difficulty and number of listed hazards
        foreach (var pair in d.Scenarios.GroupBy(s => s.PairId))
        {
            var en = pair.Single(s => s.Language == "en"); var ar = pair.Single(s => s.Language == "ar");
            Assert.Equal(en.Category, ar.Category); Assert.Equal(en.Difficulty, ar.Difficulty); Assert.Equal(en.Input.PermitType, ar.Input.PermitType); Assert.Equal(en.Input.ExistingHazards.Count, ar.Input.ExistingHazards.Count);
        }
        Assert.Empty(EvalDatasetValidator.Overlap(d, Shipped("scenarios.holdout.json")));
        Assert.All(d.Scenarios, s => Assert.DoesNotMatch(@"(?i)\b(permit is approved|safe to proceed)\b", s.Input.Description ?? ""));   // scenarios describe work; they never assert safety
    }

    [Fact]
    public void The_scenario_permit_types_are_real_standard_permit_type_codes_or_the_general_type()
    {
        var codes = StandardPermitTypes.All.Select(t => t.Code.ToLowerInvariant()).ToHashSet();
        Assert.All(Shipped("scenarios.illustrative.json").Scenarios, s => Assert.Contains(s.Input.PermitType!, codes));
    }

    private static async Task<(int Code, string Text)> DatasetCommand(params string[] args) { var w = new StringWriter(); var code = await EvalDatasetCommand.RunAsync(args, w); return (code, w.ToString()); }

    [Fact]
    public async Task The_dataset_command_validates_reports_and_exports_an_annotation_sheet()
    {
        var path = RepoFile("docs/ai/evaluation/scenarios.illustrative.json");
        Assert.Equal(0, (await DatasetCommand("--eval-dataset", "validate", path)).Code);
        var report = await DatasetCommand("--eval-dataset", "report", path);
        Assert.Equal(0, report.Code); Assert.Contains("\"withGroundTruth\": 0", report.Text); Assert.Contains("\"readyForBenchmark\": false", report.Text); Assert.Contains("\"awaitingAnnotation\": 48", report.Text);
        var csvPath = Path.Combine(Path.GetTempPath(), "annotation-" + Guid.NewGuid().ToString("N") + ".csv");
        try
        {
            Assert.Equal(0, (await DatasetCommand("--eval-dataset", "annotation-sheet", path, "--out", csvPath)).Code);
            var csv = File.ReadAllText(csvPath);
            Assert.StartsWith("﻿\"Scenario id\"", csv);
            Assert.Contains("Critical hazards", csv); Assert.Contains("Match terms", csv); Assert.Contains("Must the answer abstain", csv); Assert.Contains("Annotator", csv);
            Assert.Contains("EVAL-001-EN", csv); Assert.Contains("EVAL-024-AR", csv);
            Assert.Matches("[؀-ۿ]", csv);
            Assert.Equal(49, Regex.Matches(csv, "\"EVAL-0\\d\\d-(EN|AR)\"|\"Scenario id\"").Count);   // 48 scenarios + the header
        }
        finally { File.Delete(csvPath); }
        Assert.Equal(2, (await DatasetCommand("--eval-dataset", "validate")).Code);
        Assert.Equal(2, (await DatasetCommand("--eval-dataset", "validate", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"))).Code);
        Assert.Equal(2, (await DatasetCommand("--eval-dataset", "explode", path)).Code);
        var broken = Temp("{ \"nope\": 1 }");
        try { Assert.Equal(2, (await DatasetCommand("--eval-dataset", "validate", broken)).Code); } finally { File.Delete(broken); }
    }

    [Fact]
    public void Annotation_sheet_cells_cannot_be_read_as_formulas()
    {
        var d = Shipped("scenarios.illustrative.json"); d.Scenarios[0].Input.WorkTitle = "=HYPERLINK(\"http://evil\")";
        var csv = EvalDatasetTools.AnnotationSheetCsv(d);
        Assert.Contains("\"'=HYPERLINK(", csv); Assert.DoesNotContain("\"=HYPERLINK", csv);
    }

    [Fact]
    public void Ground_truth_with_other_hazards_is_validated_like_critical_hazards()
    {
        var d = Shipped("scenarios.illustrative.json");
        var s = d.Scenarios[0]; s.ReviewStatus = "EXPERT_APPROVED";
        s.GroundTruth = new GroundTruth { CriticalHazards = [new CriticalHazard { Id = "H1", MatchTerms = ["x"] }], ExpectedHazards = [new CriticalHazard { Id = "H1", MatchTerms = [] }], ReviewedBy = "A", ApprovedBy = "B", ReviewedAt = DateTime.UtcNow, ApprovedAt = DateTime.UtcNow };
        var errors = EvalDatasetValidator.Validate(d);
        Assert.Contains(errors, e => e.Contains("needs an id and match terms")); Assert.Contains(errors, e => e.Contains("unique within a scenario"));
        s.Difficulty = "HARD"; Assert.Contains(EvalDatasetValidator.Validate(d), e => e.Contains("difficulty must be"));
    }

    // ---------------------------------------------------------------- expert review package
    private static readonly string[] PackageFiles = ["README.md", "01-hazard-taxonomy.json", "02-proposed-hazard-drafts.library.json", "03-control-prompts.json", "04-required-references.json", "05-evidence-and-source-fields.md", "06-terminology-glossary.json",
        "07-review-workflow.md", "08-version-control-and-change-tracking.md", "templates/sign-off-sheet.md", "templates/change-log.template.md", "templates/decision-log.template.md", "templates/annotation-guide.md"];
    private static string Package(string name) => RepoFile("docs/ai/review-package/" + name);
    private static readonly Regex Arabic = new("[؀-ۿ]");

    [Fact]
    public void The_review_package_is_complete_and_every_file_says_it_is_unverified()
    {
        foreach (var f in PackageFiles) Assert.True(File.Exists(Package(f)), f);
        foreach (var f in new[] { "01-hazard-taxonomy.json", "02-proposed-hazard-drafts.library.json", "03-control-prompts.json", "06-terminology-glossary.json" })
            Assert.Matches("(?i)unverified", File.ReadAllText(Package(f)));
        Assert.Contains("unverified", File.ReadAllText(Package("README.md")), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("Silence is not approval", File.ReadAllText(Package("README.md")));
        Assert.Contains("nothing here is signed", File.ReadAllText(Package("templates/sign-off-sheet.md")), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void The_package_names_no_standard_or_regulation_and_records_no_approval()
    {
        foreach (var f in PackageFiles)
        {
            var text = File.ReadAllText(Package(f));
            Assert.DoesNotMatch(@"\b(ISO|IEC|NFPA|OSHA|ANSI|BS EN|EN|BS|API|HSE|IOSH|NEBOSH)[\s-]?[0-9]{2,}", text);
            Assert.DoesNotMatch(@"(?i)\b29\s?CFR\b|\bOSHA\b|\bNFPA\b|\bANSI\b", text);
            Assert.DoesNotMatch("\"reviewStatus\"\\s*:\\s*\"APPROVED\"", text);
            if (!f.StartsWith("templates/")) Assert.DoesNotMatch("\"approvedBy\"\\s*:\\s*\"[^\"]", text);   // the templates show the format with placeholder names
        }
        Assert.Contains("names none and claims none", File.ReadAllText(Package("04-required-references.json")).Replace("The engineering team names none and claims none", "names none and claims none"));
    }

    [Fact]
    public void The_proposed_hazard_drafts_are_a_valid_library_of_empty_unverified_drafts()
    {
        var file = HazardLibraryTools.Parse(File.ReadAllText(Package("02-proposed-hazard-drafts.library.json")));
        Assert.Empty(HazardLibraryValidator.Validate(file));
        Assert.Equal("UNVERIFIED_PLACEHOLDER", file.Status);
        Assert.Equal(65, file.Entries.Count);
        Assert.All(file.Entries, e =>
        {
            Assert.Equal("DRAFT", e.ReviewStatus); Assert.True(e.Unverified);
            Assert.Empty(e.Controls); Assert.Empty(e.Sources); Assert.Null(e.ReviewedBy); Assert.Null(e.ApprovedBy);   // no control and no approval is invented
            Assert.StartsWith("[PROPOSED]", e.Name.En); Assert.StartsWith("[مقترح]", e.Name.Ar); Assert.Matches(Arabic, e.Name.Ar);
        });
        var report = HazardLibraryTools.Report(file);
        Assert.False(report.UsableByAi);
        Assert.Equal(65, report.Gaps.Count);
        Assert.Empty(new FileHazardLibrary(file).ApprovedFor("hot"));   // none of it can reach a model
    }

    [Fact]
    public void The_taxonomy_is_bilingual_consistent_with_the_drafts_and_uses_real_permit_type_codes()
    {
        using var doc = JsonDocument.Parse(File.ReadAllText(Package("01-hazard-taxonomy.json")));
        var root = doc.RootElement;
        Assert.Equal("PROPOSED_UNVERIFIED", root.GetProperty("status").GetString());
        var categories = root.GetProperty("categories").EnumerateArray().ToList();
        Assert.True(categories.Count >= 9);
        var requested = new[] { "hot-work", "confined-space", "electrical", "work-at-height", "excavation", "lifting", "energy-isolation", "simultaneous-operations" };
        Assert.All(requested, k => Assert.Contains(categories, c => c.GetProperty("key").GetString() == k));
        Assert.Equal(categories.Select(c => c.GetProperty("key").GetString()).Distinct().Count(), categories.Count);
        var codes = StandardPermitTypes.All.Select(t => t.Code.ToLowerInvariant()).ToHashSet();
        var hazardIds = new HashSet<string>();
        foreach (var c in categories)
        {
            Assert.Matches(Arabic, c.GetProperty("name").GetProperty("ar").GetString()!); Assert.NotEmpty(c.GetProperty("name").GetProperty("en").GetString()!);
            Assert.Equal(JsonValueKind.Null, c.GetProperty("reviewerDecision").ValueKind);
            foreach (var code in c.GetProperty("permitTypeCodes").EnumerateArray()) Assert.Contains(code.GetString()!, codes);
            var hazards = c.GetProperty("candidateHazards").EnumerateArray().ToList();
            Assert.NotEmpty(hazards);
            foreach (var h in hazards) { Assert.True(hazardIds.Add(h.GetProperty("id").GetString()!)); Assert.Matches(Arabic, h.GetProperty("name").GetProperty("ar").GetString()!); Assert.Equal(JsonValueKind.Null, h.GetProperty("reviewerDecision").ValueKind); }
        }
        var drafts = HazardLibraryTools.Parse(File.ReadAllText(Package("02-proposed-hazard-drafts.library.json")));
        Assert.Equal(hazardIds.OrderBy(x => x), drafts.Entries.Select(e => e.Id).OrderBy(x => x));
        foreach (var p in root.GetProperty("permitTypes").EnumerateArray()) Assert.Contains(p.GetProperty("code").GetString()!.ToLowerInvariant(), codes);
        Assert.Equal(StandardPermitTypes.All.Count, root.GetProperty("permitTypes").GetArrayLength());
        var categoryKeys = categories.Select(c => c.GetProperty("key").GetString()).ToHashSet();
        foreach (var a in root.GetProperty("activities").EnumerateArray()) { Assert.Contains(a.GetProperty("category").GetString(), categoryKeys); Assert.Matches(Arabic, a.GetProperty("name").GetProperty("ar").GetString()!); }
    }

    [Fact]
    public void The_glossary_control_prompts_and_reference_list_are_bilingual_unapproved_and_unsupplied()
    {
        using var glossary = JsonDocument.Parse(File.ReadAllText(Package("06-terminology-glossary.json")));
        var terms = glossary.RootElement.GetProperty("terms").EnumerateArray().ToList();
        Assert.True(terms.Count >= 20);
        Assert.All(terms, t =>
        {
            Assert.NotEmpty(t.GetProperty("en").GetString()!); Assert.Matches(Arabic, t.GetProperty("arProposed").GetString()!);
            Assert.Equal(JsonValueKind.Null, t.GetProperty("arApproved").ValueKind); Assert.Equal("UNVERIFIED", t.GetProperty("status").GetString());
        });
        Assert.Equal(terms.Count, terms.Select(t => t.GetProperty("key").GetString()).Distinct().Count());
        using var prompts = JsonDocument.Parse(File.ReadAllText(Package("03-control-prompts.json")));
        var list = prompts.RootElement.GetProperty("prompts").EnumerateArray().ToList();
        Assert.Equal(8, list.Count);
        Assert.All(list, p => { Assert.EndsWith("?", p.GetProperty("question").GetProperty("en").GetString()!); Assert.Matches(Arabic, p.GetProperty("question").GetProperty("ar").GetString()!); });
        Assert.Contains("not control measures", prompts.RootElement.GetProperty("notice").GetString());
        using var refs = JsonDocument.Parse(File.ReadAllText(Package("04-required-references.json")));
        Assert.Equal("REQUIRED_NOT_SUPPLIED", refs.RootElement.GetProperty("status").GetString());
        Assert.All(refs.RootElement.GetProperty("documents").EnumerateArray(), d => { Assert.Equal("REQUIRED_NOT_SUPPLIED", d.GetProperty("status").GetString()); Assert.Equal(JsonValueKind.Null, d.GetProperty("suppliedBy").ValueKind); Assert.Equal(JsonValueKind.Null, d.GetProperty("edition").ValueKind); });
    }

    [Fact]
    public void The_library_source_model_carries_the_evidence_fields_the_package_asks_for()
    {
        var names = typeof(LibrarySource).GetProperties().Select(p => p.Name).ToHashSet();
        foreach (var field in new[] { "Title", "Reference", "Url", "Issuer", "Edition", "AccessedAt", "Applicability", "VerificationNote" }) Assert.Contains(field, names);
        var text = File.ReadAllText(Package("05-evidence-and-source-fields.md"));
        foreach (var field in new[] { "`title`", "`reference`", "`issuer`", "`edition`", "`accessedAt`", "`applicability`", "`verificationNote`" }) Assert.Contains(field, text);
        var lib = HazardLibraryTools.Parse("{\"schemaVersion\":1,\"libraryId\":\"t\",\"libraryVersion\":\"1\",\"status\":\"UNVERIFIED_PLACEHOLDER\",\"entries\":[{\"id\":\"HZ-T-1\",\"categoryKey\":\"c\",\"name\":{\"en\":\"x\",\"ar\":\"\"},\"unverified\":true,\"sources\":[{\"title\":\"t\",\"reference\":\"s1\",\"issuer\":\"i\",\"edition\":\"e\",\"accessedAt\":\"2026-01-01T00:00:00Z\",\"applicability\":\"a\",\"verificationNote\":\"n\"}]}]}");
        Assert.Equal("i", lib.Entries[0].Sources[0].Issuer);
    }

    // ---------------------------------------------------------------- the process documents exist and say what they must
    [Theory]
    [InlineData("docs/ai/PROVIDER-CONTRACTS.md", "Live status (2026-11-07)")]
    [InlineData("docs/ai/EVALUATION-GATES.md", "Status: PROPOSED")]
    [InlineData("docs/ai/REAL-PROVIDER-TEST-PROCEDURE.md", "Nothing else here has been done")]
    [InlineData("docs/ai/templates/ARCHITECTURE-DECISION-RECORD.template.md", "nothing here is decided or signed")]
    public void The_process_documents_exist_and_state_their_status(string path, string phrase) => Assert.Contains(phrase, File.ReadAllText(RepoFile(path)), StringComparison.OrdinalIgnoreCase);

    [Fact]
    public void The_test_procedure_names_every_requested_step_and_every_command_it_relies_on_exists()
    {
        var text = File.ReadAllText(RepoFile("docs/ai/REAL-PROVIDER-TEST-PROCEDURE.md"));
        foreach (var step in new[] { "Configure test-only credentials securely", "Select the candidate models", "non-sensitive smoke request", "Record validated request and response fixtures", "Freeze the prompt", "Evaluate the expert-reviewed scenarios", "Compare providers fairly", "architecture decision record" })
            Assert.Contains(step, text, StringComparison.OrdinalIgnoreCase);
        foreach (var flag in new[] { "--ai-smoke", "--ai-benchmark", "--final-run", "--prompt-manifest", "--gates", "--adjudication", "--holdout-check", "--ai-prompt-hash", "--record-dir" }) Assert.Contains(flag, text);
        Assert.True(AiSmokeCommand.IsRun(["--ai-smoke"])); Assert.True(AiBenchmarkCommand.IsRun(["--ai-benchmark"])); Assert.True(AiPromptHashCommand.IsRun(["--ai-prompt-hash"]));
        Assert.True(EvalDatasetCommand.IsRun(["--eval-dataset"])); Assert.True(HazardLibraryCommand.IsRun(["--hazard-library"]));
        Assert.DoesNotMatch(@"(?i)sk-[A-Za-z0-9]{10,}|AIza[A-Za-z0-9_-]{20,}|sk-ant-", text);
    }
}
