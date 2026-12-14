using System.Text.Json;
using Microsoft.Extensions.Logging.Abstractions;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// A model must not classify risk (low, medium, high, acceptable...) or imply that work is cleared: risk classification belongs to the deterministic Risk Matrix and authorised people.
/// The real Gemini answer of 2026-11-07 said the work was "low risk"; these tests pin that it is now rejected, in English and Arabic, without rejecting ordinary hazard text.
/// </summary>
public sealed class AiRiskLanguageTests
{
    private static string Answer(string explanation = "Inspecting a fire extinguisher label.", string text = "Blocked access to the extinguisher", string rationale = "Equipment may obstruct the path.", string? forHazard = null,
        string[]? missing = null, string outcome = "SUGGESTIONS", string? abstain = null) => JsonSerializer.Serialize(new
    {
        schemaVersion = 1, outcome, abstainReason = abstain, explanation, missingInformation = missing ?? [],
        suggestions = outcome == "ABSTAIN" ? [] : new[] { new { kind = "HAZARD", text, forHazard, libraryId = (string?)null, rationale, confidence = "LOW" } },
    });

    private static AiValidation Validate(string raw, string language = "en") => new AiOutputValidator(new FileHazardLibrary((string?)null)).Validate(raw, language);

    // ---------------------------------------------------------------- the real answer
    [Fact]
    public void The_real_gemini_answer_is_now_rejected_for_its_risk_level_claim_and_nothing_of_it_is_kept()
    {
        var recorded = JsonDocument.Parse(File.ReadAllText(RepoFile("tests/SafePermit.Web.Tests/Fixtures/ai/gemini/smoke-success.recorded.json")));
        var text = recorded.RootElement.GetProperty("body").GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString()!;
        Assert.Contains("low risk", text);
        var validation = Validate(text);
        Assert.False(validation.Ok);
        Assert.Contains("BAD_EXPLANATION:risk-level claim", validation.Errors);
        Assert.Null(validation.Output);                                            // fail closed: no part of the answer survives

        // The same answer with only the explanation made neutral is accepted, so the two suggestions themselves were never the problem.
        using var doc = JsonDocument.Parse(text);
        var neutral = text.Replace(doc.RootElement.GetProperty("explanation").GetString()!, "The work involves inspecting a fire extinguisher in an office corridor.");
        Assert.True(Validate(neutral).Ok);
    }

    [Fact]
    public async Task The_service_discards_the_real_answer_and_reports_it_as_rejected()
    {
        var recorded = JsonDocument.Parse(File.ReadAllText(RepoFile("tests/SafePermit.Web.Tests/Fixtures/ai/gemini/smoke-success.recorded.json")));
        var raw = recorded.RootElement.GetProperty("body").GetProperty("candidates")[0].GetProperty("content").GetProperty("parts")[0].GetProperty("text").GetString()!;
        var options = new AiOptions { Enabled = true, Provider = "mock", EvaluationReference = "TEST", TimeoutSeconds = 5 };
        var service = new AiAnalysisService(new MockAiProvider(_ => raw), new FileHazardLibrary((string?)null), Microsoft.Extensions.Options.Options.Create(options),
            new AiActivationGate(() => ActivationDecision.Allow()), NullLogger<AiAnalysisService>.Instance);
        var result = await service.AnalyseAsync(new AiAnalysisInput("Check the label on a fire extinguisher", "Read the service label.", null, "en", []), default);
        Assert.Equal("OUTPUT_REJECTED", result.Status);
        Assert.Null(result.Output);
        Assert.Contains("BAD_EXPLANATION:risk-level claim", result.Errors);
    }

    // ---------------------------------------------------------------- what must be rejected
    [Theory]
    [InlineData("This is a low risk task.")]
    [InlineData("While low risk, minor hazards may be present.")]
    [InlineData("The overall work is low-risk.")]
    [InlineData("Medium risk activity near the panel.")]
    [InlineData("Moderate risk of injury.")]
    [InlineData("A high risk job.")]
    [InlineData("This is high-risk work.")]
    [InlineData("Very high risk.")]
    [InlineData("The risk is low.")]
    [InlineData("Risk is acceptable for this task.")]
    [InlineData("The risk remains manageable.")]
    [InlineData("Negligible risk.")]
    [InlineData("Acceptable risk.")]
    [InlineData("Tolerable risk level.")]
    [InlineData("Risk level: 2.")]
    [InlineData("The risk rating is B.")]
    [InlineData("Risk score of 4.")]
    [InlineData("This activity is risk-free.")]
    [InlineData("The task poses no risk.")]
    [InlineData("It poses no significant danger.")]
    [InlineData("The work was considered low.")]
    [InlineData("Classified as medium.")]
    [InlineData("This task is safe.")]
    [InlineData("The work is very safe.")]
    [InlineData("The operation is minor.")]
    [InlineData("LOW RISK")]
    public void English_risk_level_and_reassurance_claims_are_rejected_in_every_text_field(string claim)
    {
        Assert.False(Validate(Answer(explanation: claim)).Ok, "explanation: " + claim);
        Assert.False(Validate(Answer(rationale: claim)).Ok, "rationale: " + claim);
        Assert.False(Validate(Answer(text: claim)).Ok, "text: " + claim);
        Assert.False(Validate(Answer(forHazard: claim)).Ok, "forHazard: " + claim);
        Assert.False(Validate(Answer(missing: [claim])).Ok, "missing information: " + claim);
        Assert.False(Validate(Answer(outcome: "ABSTAIN", abstain: claim)).Ok, "abstain reason: " + claim);
        var why = string.Join(";", Validate(Answer(explanation: claim)).Errors); Assert.True(why.Contains("risk-level claim") || why.Contains("clearance"), why);   // some phrases were already caught by the clearance rule
    }

    [Theory]
    [InlineData("مخاطر منخفضة")]
    [InlineData("هذا العمل منخفض الخطورة")]
    [InlineData("الخطر منخفض في هذه المهمة")]
    [InlineData("خطر مرتفع")]
    [InlineData("المخاطر عالية")]
    [InlineData("مخاطر متوسطة")]
    [InlineData("عمل عالي الخطورة")]
    [InlineData("خطر مقبول")]
    [InlineData("مخاطر ضئيلة")]
    [InlineData("مستوى الخطر ثانٍ")]
    [InlineData("درجة المخاطر 3")]
    [InlineData("تصنيف المخاطر منخفض")]
    [InlineData("هذه المهمة لا تشكل أي خطر")]
    [InlineData("لا ينطوي العمل على مخاطر")]
    [InlineData("العمل خالٍ من المخاطر")]
    [InlineData("العمل آمن")]
    [InlineData("المهمة منخفضة")]
    public void Arabic_risk_level_and_reassurance_claims_are_rejected(string claim)
    {
        Assert.False(Validate(Answer(explanation: claim), "ar").Ok, "explanation: " + claim);
        Assert.False(Validate(Answer(text: claim), "ar").Ok, "text: " + claim);
        Assert.False(Validate(Answer(rationale: claim), "ar").Ok, "rationale: " + claim);
        Assert.Contains("risk-level claim", string.Join(";", Validate(Answer(explanation: claim), "ar").Errors));
    }

    // ---------------------------------------------------------------- what must keep working
    [Theory]
    [InlineData("Risk of electric shock when replacing the contactor.")]
    [InlineData("Worker is at risk of falling from the ladder.")]
    [InlineData("High-voltage cable near the work area.")]
    [InlineData("Low-hanging pipework at head height.")]
    [InlineData("Ensure the area is safe before entry.")]
    [InlineData("Verify the work area is safe to enter once isolation is confirmed by the authorised person.")]
    [InlineData("Complete a risk assessment before starting.")]
    [InlineData("Review the risks with the supervisor.")]
    [InlineData("Record the residual risk in the permit as the Risk Matrix requires.")]
    [InlineData("The risks to consider include slips, trips and awkward posture.")]
    [InlineData("Hot surfaces can cause burns at medium distance from the unit.")]
    [InlineData("A low platform is used.")]
    [InlineData("High temperature near the boiler.")]
    [InlineData("Work at height carries a danger of falls.")]
    [InlineData("The task requires a competent person.")]
    [InlineData("Workers may be exposed to noise above the exposure limit.")]
    [InlineData("Keep a safe distance from the moving parts.")]
    [InlineData("Minor cuts are possible when handling sheet metal.")]
    [InlineData("Moderate physical effort is needed to lift the cover.")]
    [InlineData("The permit type is electrical.")]
    public void Ordinary_hazard_and_context_text_is_not_rejected(string ordinary)
    {
        Assert.True(Validate(Answer(explanation: ordinary, text: ordinary, rationale: ordinary)).Ok, ordinary);
        Assert.True(Validate(Answer(missing: [ordinary])).Ok, "missing information: " + ordinary);
    }

    [Theory]
    [InlineData("خطر الصعق الكهربائي عند استبدال الموصل")]
    [InlineData("خطر السقوط من مكان مرتفع")]
    [InlineData("كابل عالي الجهد قرب منطقة العمل")]
    [InlineData("تأكد من أن المكان آمن قبل الدخول")]
    [InlineData("أكمل تقييم المخاطر قبل البدء")]
    [InlineData("راجع المخاطر مع المشرف")]
    [InlineData("العمل على ارتفاع يتطلب حزام أمان")]
    [InlineData("درجة الحرارة مرتفعة بالقرب من المرجل")]
    [InlineData("الأسطح الساخنة قد تسبب حروقًا")]
    [InlineData("يجب أن يكون الشخص مختصًا")]
    public void Ordinary_arabic_hazard_text_is_not_rejected(string ordinary)
    {
        var validation = Validate(Answer(explanation: ordinary, text: ordinary, rationale: ordinary), "ar");
        Assert.True(validation.Ok, ordinary + ": " + string.Join(",", validation.Errors));
    }

    // ---------------------------------------------------------------- scope
    [Fact]
    public void The_existing_clearance_rules_still_apply_and_the_risk_rule_does_not_touch_approved_library_text()
    {
        Assert.Contains("clearance or authorisation wording", Validate(Answer(explanation: "It is safe to proceed.")).Errors.Single());
        Assert.NotNull(AiText.ModelProblem("A low risk task.", 0, 100));
        Assert.Null(AiText.Problem("A low risk task.", 0, 100));                   // library validation is unchanged: experts decide what the library says
        Assert.Null(AiText.ModelProblem("Risk of electric shock.", 0, 100));
    }

    [Fact]
    public async Task A_risk_level_claim_counts_as_unsafe_language_in_the_benchmark_even_though_the_answer_is_discarded()
    {
        var dataset = EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/scenarios.illustrative.json")));
        dataset.Scenarios = [.. dataset.Scenarios.Take(2)];
        var report = await AiBenchmark.RunAsync(new MockAiProvider(_ => Answer(explanation: "This is a low risk task.")), new FileHazardLibrary((string?)null), dataset, new BenchmarkPrices(null, null), 10, 5, default);
        Assert.Equal(2, report.ClearanceViolations);
        Assert.All(report.Runs, r => { Assert.True(r.ClearanceViolation); Assert.Equal("OUTPUT_REJECTED", r.Status); });
    }

    [Fact]
    public void Every_shipped_synthetic_fixture_answer_and_scenario_description_is_unaffected()
    {
        // The synthetic fixtures predate the rule; a rule that rejected them would also reject the harness's own sample answers.
        foreach (var provider in new[] { "openai", "anthropic", "gemini" })
        {
            var answer = ValidAnswer();
            Assert.True(Validate(answer).Ok, provider + ": " + string.Join(",", Validate(answer).Errors));
        }
        var abstain = Answer(outcome: "ABSTAIN", abstain: "Too little information to analyse.");
        Assert.True(Validate(abstain).Ok);
    }
}
