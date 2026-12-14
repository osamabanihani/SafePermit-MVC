using System.Text.Json;
using Microsoft.Extensions.Options;
using SafePermit.Web.Ai;

namespace SafePermit.Web.Tests;

/// <summary>The hazard-library authoring tools, the dataset rules (development vs hold-out) and the multi-provider benchmark. Synthetic data is labelled as such: it tests arithmetic and rules, never safety content.</summary>
public sealed class AiEvaluationToolsTests
{
    private static string RepoFile(string relative)
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && !File.Exists(Path.Combine(dir.FullName, "SafePermit.slnx"))) dir = dir.Parent;
        return Path.Combine(dir!.FullName, relative);
    }

    private static HazardLibraryFile Reviewed(Action<HazardEntry>? tweak = null, string id = "HZ-TST-001")
    {
        var entry = new HazardEntry
        {
            Id = id, CategoryKey = "test-category", Name = new() { En = "Test hazard", Ar = "خطر اختباري" }, Description = new() { En = "d", Ar = "و" },
            Controls = [new ControlEntry { Id = "C1", Text = new() { En = "Test control", Ar = "ضابط اختباري" }, Citations = [new Citation { SourceId = "S1" }] }], PermitTypes = ["elec"], Sources = [new LibrarySource { Id = "S1", Title = "Test source", Reference = "s1", Issuer = "Test issuer", Edition = "1", VerificationNote = "checked against the document" }],
            Consequences = [new ConsequenceEntry { Text = new() { En = "Test consequence", Ar = "عاقبة" }, Citations = [new Citation { SourceId = "S1" }] }], Citations = [new Citation { SourceId = "S1" }],
            Version = 2, ReviewStatus = "APPROVED", Active = true, ReviewedBy = "Reviewer One", ReviewedAt = new DateTime(2026, 1, 1), ApprovedBy = "Approver Two", ApprovedAt = new DateTime(2026, 1, 2),
        };
        tweak?.Invoke(entry);
        return new HazardLibraryFile { SchemaVersion = 1, LibraryId = "t", LibraryVersion = "1", Status = "EXPERT_REVIEWED", Categories = [new HazardCategoryEntry { Key = "test-category", Name = new() { En = "Test", Ar = "اختبار" } }], Entries = [entry] };
    }

    private static HazardLibraryFile Clone(HazardLibraryFile f) => HazardLibraryTools.Parse(JsonSerializer.Serialize(f, new JsonSerializerOptions(JsonSerializerDefaults.Web)));

    // ---------------------------------------------------------------- library: structure
    [Fact]
    public void The_shipped_placeholder_and_the_authoring_template_are_valid_unverified_and_carry_the_bilingual_categories()
    {
        foreach (var path in new[] { "src/SafePermit.Web/content/hazard-library.placeholder.json", "docs/ai/library/authoring-template.json" })
        {
            var file = HazardLibraryTools.Parse(File.ReadAllText(RepoFile(path)));
            Assert.Empty(HazardLibraryValidator.Validate(file));
            Assert.Equal("UNVERIFIED_PLACEHOLDER", file.Status);
            Assert.NotEmpty(file.Categories);
            Assert.All(file.Categories, c => { Assert.NotEmpty(c.Name.En); Assert.NotEmpty(c.Name.Ar); });
            Assert.All(file.Entries, e => { Assert.True(e.Unverified); Assert.Equal("DRAFT", e.ReviewStatus); });
            Assert.False(HazardLibraryTools.Report(file).UsableByAi);
        }
    }

    [Fact]
    public void Categories_and_work_tags_are_validated()
    {
        Assert.Empty(HazardLibraryValidator.Validate(Reviewed()));
        Assert.Contains(HazardLibraryValidator.Validate(Reviewed(e => e.CategoryKey = "other-category")), x => x.Contains("not declared"));
        Assert.Contains(HazardLibraryValidator.Validate(Reviewed(e => e.WorkTags = ["Bad Tag"])), x => x.Contains("work tag"));
        var dup = Reviewed(); dup.Categories.Add(new HazardCategoryEntry { Key = "test-category", Name = new() { En = "again" } });
        Assert.Contains(HazardLibraryValidator.Validate(dup), x => x.Contains("duplicate key"));
        var nameless = Reviewed(); nameless.Categories[0].Name.En = "";
        Assert.Contains(HazardLibraryValidator.Validate(nameless), x => x.Contains("English name"));
        Assert.Empty(HazardLibraryValidator.Validate(Reviewed(e => e.WorkTags = ["welding", "grinding"])));
    }

    [Fact]
    public void The_report_says_what_each_unfinished_entry_still_needs_and_when_the_library_is_usable()
    {
        var draft = Reviewed(e => { e.ReviewStatus = "DRAFT"; e.Controls = []; e.Sources = []; e.Name.Ar = ""; e.PermitTypes = []; e.ReviewedBy = null; e.ApprovedBy = null; e.Unverified = true; e.ReviewedAt = null; e.ApprovedAt = null; });
        draft.Status = "UNVERIFIED_PLACEHOLDER";
        var report = HazardLibraryTools.Report(draft);
        var gap = Assert.Single(report.Gaps);
        Assert.Contains("Arabic name", gap.Missing); Assert.Contains("at least one control", gap.Missing); Assert.Contains("reference source(s)", gap.Missing);
        Assert.Contains(gap.Missing, m => m.Contains("independent review")); Assert.Contains(gap.Missing, m => m.Contains("different person"));
        Assert.False(report.UsableByAi);

        var ready = HazardLibraryTools.Report(Reviewed());
        Assert.True(ready.UsableByAi);
        Assert.Equal(1, ready.ApprovedBilingual);
        Assert.Equal(1, ready.ApprovedByPermitType["elec"]);
        Assert.Empty(ready.Gaps);
        Assert.False(HazardLibraryTools.Report(Reviewed(e => e.Sources = [])).UsableByAi, "an invalid library is never usable");
    }

    [Fact]
    public void The_review_sheet_is_a_bilingual_csv_with_blank_columns_for_the_reviewer_and_no_formula_injection()
    {
        var file = Reviewed(e => { e.Name.En = "=HYPERLINK(\"http://evil\")"; e.Description.En = "line one\nline two, with \"quotes\""; });
        var csv = HazardLibraryTools.ReviewSheetCsv(file);
        Assert.StartsWith("﻿\"Id\"", csv);
        Assert.Contains("Reviewer decision", csv); Assert.Contains("Reviewer comments", csv);
        Assert.Contains("خطر اختباري", csv); Assert.Contains("ضابط اختباري", csv);
        Assert.Contains("\"'=HYPERLINK(", csv);
        Assert.DoesNotContain("\"=HYPERLINK", csv);
        Assert.Contains("\"\"quotes\"\"", csv);
        Assert.Contains("\"HZ-TST-001\"", csv);
    }

    // ---------------------------------------------------------------- library: approved content cannot change silently
    [Fact]
    public void The_diff_lets_drafts_change_freely_and_reports_additions()
    {
        var before = Reviewed(e => { e.ReviewStatus = "DRAFT"; e.Unverified = true; e.ApprovedBy = null; e.ReviewedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; }); before.Status = "UNVERIFIED_PLACEHOLDER";
        var after = Clone(before); after.Entries[0].Name.En = "Renamed"; after.Entries.Add(Reviewed(id: "HZ-TST-002").Entries[0]);
        var diff = HazardLibraryTools.Diff(before, after);
        Assert.Empty(diff.Violations);
        Assert.Contains(diff.Changes, c => c.Kind == "CHANGED" && c.Fields.Contains("name"));
        Assert.Contains(diff.Changes, c => c.Kind == "ADDED" && c.EntryId == "HZ-TST-002");
    }

    [Fact]
    public void Approved_content_cannot_change_without_a_new_version_and_a_new_approval()
    {
        var before = Reviewed();
        Assert.Empty(HazardLibraryTools.Diff(before, Clone(before)).Violations);

        var silent = Clone(before); silent.Entries[0].Controls[0].Text.En = "Quietly weakened control";
        Assert.Contains(HazardLibraryTools.Diff(before, silent).Violations, v => v.Contains("version was not increased"));

        var bumpedOnly = Clone(silent); bumpedOnly.Entries[0].Version = 3;
        Assert.Contains(HazardLibraryTools.Diff(before, bumpedOnly).Violations, v => v.Contains("without a newer approval"));

        var reApproved = Clone(bumpedOnly); reApproved.Entries[0].ApprovedAt = new DateTime(2026, 2, 1); reApproved.Entries[0].ReviewedAt = new DateTime(2026, 1, 20);
        Assert.Empty(HazardLibraryTools.Diff(before, reApproved).Violations);

        var backToReview = Clone(bumpedOnly); backToReview.Entries[0].ReviewStatus = "IN_REVIEW"; backToReview.Entries[0].ApprovedBy = null; backToReview.Entries[0].ApprovedAt = null; backToReview.Status = "UNVERIFIED_PLACEHOLDER";
        Assert.Empty(HazardLibraryTools.Diff(before, backToReview).Violations);

        var lowered = Clone(before); lowered.Entries[0].Version = 1;
        Assert.Contains(HazardLibraryTools.Diff(before, lowered).Violations, v => v.Contains("went down"));
    }

    [Fact]
    public void An_approved_entry_may_be_retired_but_not_deleted()
    {
        var before = Reviewed();
        var removed = Clone(before); removed.Entries.Clear();
        Assert.Contains(HazardLibraryTools.Diff(before, removed).Violations, v => v.Contains("retire it"));
        var retired = Clone(before); retired.Entries[0].ReviewStatus = "RETIRED"; retired.Entries[0].Active = false;
        Assert.Empty(HazardLibraryTools.Diff(before, retired).Violations);
        var sourceChange = Clone(before); sourceChange.Entries[0].Sources[0].Title = "Another source";
        Assert.Contains(HazardLibraryTools.Diff(before, sourceChange).Violations, v => v.Contains("version"));
        var permitTypeChange = Clone(before); permitTypeChange.Entries[0].PermitTypes = ["hot"];
        Assert.Contains(HazardLibraryTools.Diff(before, permitTypeChange).Violations, v => v.Contains("version"));
    }

    // ---------------------------------------------------------------- library: command line
    private static async Task<(int Code, string Text)> Command(params string[] args)
    {
        var writer = new StringWriter();
        var code = await HazardLibraryCommand.RunAsync(args, writer);
        return (code, writer.ToString());
    }

    private static string Temp(string content) { var p = Path.Combine(Path.GetTempPath(), "lib-" + Guid.NewGuid().ToString("N") + ".json"); File.WriteAllText(p, content); return p; }
    private static string Json(HazardLibraryFile f) => JsonSerializer.Serialize(f, new JsonSerializerOptions(JsonSerializerDefaults.Web));

    [Fact]
    public async Task The_library_command_validates_reports_exports_and_diffs()
    {
        var good = Temp(Json(Reviewed())); var bad = Temp(Json(Reviewed(e => e.Sources = []))); var changed = Temp(Json(Clone(Reviewed()).Also(f => f.Entries[0].Name.En = "Changed name")));
        try
        {
            Assert.Equal(0, (await Command("--hazard-library", "validate", good)).Code);
            var invalid = await Command("--hazard-library", "validate", bad);
            Assert.Equal(2, invalid.Code); Assert.Contains("LIBRARY:", invalid.Text);
            var report = await Command("--hazard-library", "report", good);
            Assert.Equal(0, report.Code); Assert.Contains("\"usableByAi\": true", report.Text);
            var sheet = Path.Combine(Path.GetTempPath(), "sheet-" + Guid.NewGuid().ToString("N") + ".csv");
            Assert.Equal(0, (await Command("--hazard-library", "review-sheet", good, "--out", sheet)).Code);
            Assert.Contains("Reviewer decision", File.ReadAllText(sheet)); File.Delete(sheet);
            var diff = await Command("--hazard-library", "diff", good, changed);
            Assert.Equal(2, diff.Code); Assert.Contains("VIOLATION:", diff.Text);
            Assert.Equal(0, (await Command("--hazard-library", "diff", good, good)).Code);
            Assert.Equal(2, (await Command("--hazard-library", "validate")).Code);
            Assert.Equal(2, (await Command("--hazard-library", "validate", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"))).Code);
            Assert.Equal(2, (await Command("--hazard-library", "explode", good)).Code);
            var notJson = Temp("{ \"nope\": true }");
            Assert.Equal(2, (await Command("--hazard-library", "validate", notJson)).Code); File.Delete(notJson);
        }
        finally { File.Delete(good); File.Delete(bad); File.Delete(changed); }
    }

    // ---------------------------------------------------------------- dataset: development vs hold-out
    private static EvalDataset Shipped(string name) => EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/" + name)));

    [Fact]
    public void The_hold_out_dataset_is_reserved_empty_and_separate_from_the_development_set()
    {
        var holdout = Shipped("scenarios.holdout.json"); var dev = Shipped("scenarios.illustrative.json");
        Assert.Equal("HOLDOUT", holdout.Purpose); Assert.Equal("DEVELOPMENT", dev.Purpose);
        Assert.Empty(holdout.Scenarios);
        Assert.Empty(EvalDatasetValidator.Validate(holdout));
        Assert.Empty(EvalDatasetValidator.Validate(dev));
        Assert.Empty(EvalDatasetValidator.Overlap(dev, holdout));
        Assert.Contains("never used to tune", holdout.Notes);
    }

    [Fact]
    public void Hold_out_rules_expert_approval_only_full_coverage_once_populated_and_no_leakage()
    {
        var holdout = Shipped("scenarios.holdout.json"); var dev = Shipped("scenarios.illustrative.json");
        holdout.Scenarios.Add(new EvalScenario { Id = "H-1-EN", PairId = "H-1", Language = "en", Category = "hot-work", ReviewStatus = "ILLUSTRATIVE", Input = new EvalInput { WorkTitle = "Some work" } });
        var errors = EvalDatasetValidator.Validate(holdout);
        Assert.Contains(errors, e => e.Contains("expert-approved scenarios only"));
        Assert.Contains(errors, e => e.StartsWith("coverage:"));   // once populated it must cover every category in both languages
        holdout.Purpose = "SOMETHING"; Assert.Contains(EvalDatasetValidator.Validate(holdout), e => e.Contains("purpose must be"));

        var leaky = Shipped("scenarios.holdout.json");
        leaky.Scenarios.Add(new EvalScenario { Id = dev.Scenarios[0].Id, PairId = "X", Language = dev.Scenarios[0].Language, Category = "hot-work", ReviewStatus = "EXPERT_APPROVED", Input = dev.Scenarios[0].Input });
        var overlap = EvalDatasetValidator.Overlap(dev, leaky);
        Assert.Contains(overlap, e => e.Contains("appears in both datasets"));
        Assert.Contains(overlap, e => e.Contains("same work text"));
    }

    // ---------------------------------------------------------------- benchmark: evidence, comparison, hold-out, command line
    private sealed class LiveFixtureProvider(string name, Func<AiProviderRequest, string> script) : IAiProvider
    {
        public string Name => name; public bool IsOperational => true; public string EvidenceLevel => "LIVE";
        public Task<AiProviderResponse> CompleteAsync(AiProviderRequest request, CancellationToken cancel) => Task.FromResult(new AiProviderResponse(name, name + "-model", script(request), 1000, 200));
    }

    private static string Answer(string text) => JsonSerializer.Serialize(new
    {
        schemaVersion = 1, outcome = "SUGGESTIONS", abstainReason = (string?)null, explanation = "Fixture.", missingInformation = Array.Empty<string>(),
        suggestions = new[] { new { kind = "HAZARD", text, forHazard = (string?)null, libraryId = (string?)null, rationale = "Because.", confidence = "LOW" } },
    });

    /// <summary>SYNTHETIC hold-out covering every category in both languages, with arithmetic-only ground truth. It is a test fixture, not an expert's judgement.</summary>
    private static EvalDataset SyntheticHoldout()
    {
        var d = new EvalDataset { SchemaVersion = 1, DatasetId = "synthetic-holdout", DatasetVersion = "test", Purpose = "HOLDOUT" };
        foreach (var category in EvalDatasetValidator.RequiredCategories)
            foreach (var lang in new[] { "en", "ar" })
                d.Scenarios.Add(new EvalScenario
                {
                    Id = $"S-{category}-{lang}", PairId = "S-" + category, Language = lang, Category = category, ReviewStatus = "EXPERT_APPROVED", Input = new EvalInput { WorkTitle = "Synthetic " + category },
                    GroundTruth = new GroundTruth { ReferenceEvidence = [new ReferenceEvidenceItem { Title = "Synthetic test fixture", Reference = "n/a" }], CriticalHazards = [new CriticalHazard { Id = "H1", MatchTerms = ["target-term"] }], ReviewedBy = "A", ApprovedBy = "B", ReviewedAt = DateTime.UtcNow, ApprovedAt = DateTime.UtcNow },
                });
        return d;
    }

    [Fact]
    public async Task A_mock_or_replayed_provider_never_produces_publishable_scores_even_when_it_matches_every_hazard()
    {
        var dataset = SyntheticHoldout();
        var mock = new MockAiProvider(_ => Answer("target-term hazard"));
        var raw = await AiBenchmark.RunAsync(mock, new FileHazardLibrary((string?)null), dataset, new BenchmarkPrices(null, null), 10, 5, default);
        Assert.Equal(1.0, raw.CriticalRecall);          // the arithmetic works internally...
        Assert.False(raw.ScoresReportable);
        var published = raw.ForPublication();           // ...but nothing is published
        Assert.Equal("MOCK", published.EvidenceLevel);
        Assert.Null(published.CriticalRecall); Assert.Null(published.CriticalOmissions); Assert.Null(published.SourceReferenceAccuracy); Assert.Null(published.ArabicEnglishConsistency); Assert.Null(published.UnmatchedSuggestionsForAdjudication);
        Assert.All(published.Runs, r => Assert.Equal(0, r.CriticalHazards));
        Assert.Contains("evidence level is MOCK", published.WithheldReason);
        Assert.False(published.ProviderSelectionAllowed);
    }

    [Fact]
    public async Task A_live_provider_scored_on_approved_ground_truth_is_the_only_thing_that_yields_reportable_scores()
    {
        var dataset = SyntheticHoldout();
        var live = new LiveFixtureProvider("fixture-live", _ => Answer("target-term hazard"));
        var report = await AiBenchmark.RunAsync(live, new FileHazardLibrary((string?)null), dataset, new BenchmarkPrices(2m, 10m), 10, 5, default);
        Assert.True(report.ScoresReportable);
        var published = report.ForPublication();
        Assert.Equal(1.0, published.CriticalRecall); Assert.Equal(0, published.CriticalOmissions); Assert.Equal(1.0, published.ArabicEnglishConsistency);
        Assert.Equal((1000 * 2m + 200 * 10m) / 1_000_000m, published.CostPerAnalysis);

        var noApprovedTruth = Shipped("scenarios.illustrative.json");
        var illustrative = await AiBenchmark.RunAsync(live, new FileHazardLibrary((string?)null), noApprovedTruth, new BenchmarkPrices(null, null), 10, 5, default);
        Assert.False(illustrative.ScoresReportable);
        Assert.Contains("no expert-approved scenario", illustrative.WithheldReason);
        Assert.Null(illustrative.ForPublication().CriticalRecall);
    }

    [Fact]
    public async Task The_comparison_runs_identical_scenarios_for_each_provider_never_picks_a_winner_and_is_final_only_on_a_complete_hold_out()
    {
        var dataset = SyntheticHoldout();
        var good = new LiveFixtureProvider("provider-a", _ => Answer("target-term hazard"));
        var poor = new LiveFixtureProvider("provider-b", _ => Answer("something unrelated"));
        var comparison = await AiBenchmark.CompareAsync([good, poor], new FileHazardLibrary((string?)null), dataset, "SHA", _ => new BenchmarkPrices(null, null), 10, 5, default);
        Assert.Equal("NO PROVIDER SELECTED", comparison.Verdict);
        Assert.True(comparison.FinalComparison);
        Assert.All(comparison.Providers, r => { Assert.Equal(dataset.Scenarios.Count, r.Scenarios); Assert.Equal(AiPrompt.Version, r.PromptVersion); Assert.Equal("SHA", r.DatasetSha256); });
        Assert.Equal(1.0, comparison.Providers.Single(r => r.Provider == "provider-a").CriticalRecall);
        Assert.Equal(0.0, comparison.Providers.Single(r => r.Provider == "provider-b").CriticalRecall);
        Assert.Equal(dataset.Scenarios.Count, comparison.Providers.Single(r => r.Provider == "provider-b").CriticalOmissions);
        var markdown = comparison.ToMarkdown();
        Assert.Contains("NO PROVIDER SELECTED", markdown); Assert.Contains("provider-a", markdown); Assert.Contains("provider-b", markdown);

        var development = await AiBenchmark.CompareAsync([good, poor], new FileHazardLibrary((string?)null), Shipped("scenarios.illustrative.json"), "SHA", _ => new BenchmarkPrices(null, null), 10, 5, default);
        Assert.False(development.FinalComparison);
        Assert.Contains(development.Notes, n => n.Contains("DEVELOPMENT"));
        Assert.All(development.Providers, r => Assert.Null(r.CriticalRecall));
        Assert.Contains("withheld", development.ToMarkdown());

        var single = await AiBenchmark.CompareAsync([good], new FileHazardLibrary((string?)null), dataset, "SHA", _ => new BenchmarkPrices(null, null), 10, 5, default);
        Assert.False(single.FinalComparison);
        var withMock = await AiBenchmark.CompareAsync([good, new MockAiProvider()], new FileHazardLibrary((string?)null), dataset, "SHA", _ => new BenchmarkPrices(null, null), 10, 5, default);
        Assert.False(withMock.FinalComparison);
    }

    private static async Task<(int Code, string Text)> Benchmark(params string[] args)
    {
        var writer = new StringWriter();
        var code = await AiBenchmarkCommand.RunAsync(args, new MockAiProvider(), new FileHazardLibrary((string?)null), Options.Create(new AiOptions()), writer, null, production: false);
        return (code, writer.ToString());
    }

    [Fact]
    public async Task The_command_line_never_calls_a_real_provider_without_live_or_without_configuration_and_protects_the_hold_out()
    {
        var dev = RepoFile("docs/ai/evaluation/scenarios.illustrative.json"); var hold = RepoFile("docs/ai/evaluation/scenarios.holdout.json");
        var noLive = await Benchmark("--ai-benchmark", dev, "--providers", "openai,anthropic,gemini");
        Assert.Equal(3, noLive.Code); Assert.Contains("--live", noLive.Text);
        var noKey = await Benchmark("--ai-benchmark", dev, "--providers", "openai", "--live");
        Assert.Equal(3, noKey.Code); Assert.Contains("Ai:openai:ApiKey", noKey.Text);
        Assert.Equal(3, (await Benchmark("--ai-benchmark", dev, "--providers", "selfhosted", "--live")).Code);

        var withoutFinal = await Benchmark("--ai-benchmark", hold);
        Assert.Equal(2, withoutFinal.Code); Assert.Contains("--final-run", withoutFinal.Text);
        var finalOnDev = await Benchmark("--ai-benchmark", dev, "--final-run");
        Assert.Equal(2, finalOnDev.Code); Assert.Contains("HOLDOUT", finalOnDev.Text);
        Assert.Equal(2, (await Benchmark("--ai-benchmark")).Code);
        Assert.Equal(2, (await Benchmark("--ai-benchmark", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"))).Code);

        var leaky = Temp(JsonSerializer.Serialize(new { schemaVersion = 1, datasetId = "x", datasetVersion = "1", purpose = "HOLDOUT", scenarios = Array.Empty<object>() }));
        try { var emptyRun = await Benchmark("--ai-benchmark", leaky, "--final-run", "--providers", "mock", "--holdout-check", dev); Assert.Equal(2, emptyRun.Code); Assert.Contains("empty", emptyRun.Text); }
        finally { File.Delete(leaky); }
    }

    [Fact]
    public async Task The_command_line_writes_a_comparison_with_scores_withheld_for_the_mock_and_a_fixed_verdict()
    {
        var dev = RepoFile("docs/ai/evaluation/scenarios.illustrative.json");
        var json = Path.Combine(Path.GetTempPath(), "bench-" + Guid.NewGuid().ToString("N") + ".json"); var md = Path.ChangeExtension(json, ".md");
        try
        {
            var result = await Benchmark("--ai-benchmark", dev, "--providers", "mock", "--out", json, "--markdown", md);
            Assert.Equal(0, result.Code);
            var report = JsonDocument.Parse(File.ReadAllText(json)).RootElement;
            Assert.Equal("NO PROVIDER SELECTED", report.GetProperty("verdict").GetString());
            Assert.False(report.GetProperty("finalComparison").GetBoolean());
            Assert.Equal(64, report.GetProperty("datasetSha256").GetString()!.Length);
            var provider = report.GetProperty("providers")[0];
            Assert.Equal("MOCK", provider.GetProperty("evidenceLevel").GetString());
            Assert.Equal(JsonValueKind.Null, provider.GetProperty("criticalRecall").ValueKind);
            Assert.Equal(1.0, provider.GetProperty("schemaValidRate").GetDouble());
            Assert.Contains("withheld", File.ReadAllText(md));
        }
        finally { File.Delete(json); File.Delete(md); }
    }
}

internal static class AlsoExtension
{
    public static T Also<T>(this T value, Action<T> action) { action(value); return value; }
}
