# Provider benchmark — harness and plan

No provider has been benchmarked and **no result exists**. The harness (phase 14, extended in phase 15 to several providers with a separate hold-out set) and the plan are delivered; the final provider is **not** selected and the harness never selects one (the verdict is always `NO PROVIDER SELECTED`). The step-by-step procedure, the four evidence levels and the exact commands are in [EVALUATION-PROCEDURE.md](EVALUATION-PROCEDURE.md); this page keeps the metric definitions.

## Harness

`AiBenchmark` (in `src/SafePermit.Web/Ai/Evaluation.cs`) runs one provider over every scenario of a dataset with exactly the production request builder (same redaction, delimiting, system prompt, library excerpt) and the production `AiOutputValidator`. Run (offline, never starts the web server):

```bash
dotnet run --project src/SafePermit.Web -c Release -- --ai-benchmark C:\full\path\scenarios.json --providers mock --out C:\full\path\report.json --markdown C:\full\path\report.md
```
Use absolute paths (`dotnet run` starts in the project folder). `--providers` takes a comma list (`openai,anthropic,gemini,mock`); every provider runs the same scenarios and prompt. A real provider needs `--live` and its key and model in configuration; without them the command refuses before any request. A HOLDOUT dataset needs `--final-run`; `--holdout-check <development.json>` checks for leakage. Prices come from `Ai:<Vendor>:InputPerMillion/OutputPerMillion` (or `--price-in/--price-out` for the mock). The command bypasses `Ai:Enabled` on purpose: evaluation precedes enabling. Exit codes: 0 report written, 2 dataset or arguments invalid, 3 a provider cannot answer or `--live` is missing.

## Metrics (each defined in code and covered by tests)

| Metric | Definition | Scored only on |
|---|---|---|
| Hazard recall (all expected hazards) | critical plus other expected hazards covered ÷ all expected hazards (gate G2) | same |
| Abstention accuracy | scenarios the experts mark `mustAbstain` where the answer's outcome is ABSTAIN ÷ those scenarios (gate G6) | same |
| Critical hazard recall | critical hazards covered ÷ critical hazards, where "covered" = a HAZARD suggestion that cites an acceptable library id or contains one of the hazard's expert-written match terms | EXPERT_APPROVED scenarios with valid output |
| Critical hazard omissions | count of critical hazards not covered (the gating number; target is set by the safety expert beforehand) | same |
| Unsupported recommendations | suggestions matching no critical hazard, acceptable control term or acceptable library id; reported as an **upper bound** pending human adjudication | same |
| Source-reference accuracy | library references that are in the scenario's acceptable list ÷ all library references (unknown ids already invalidate the answer) | same |
| JSON schema validity | answers that pass the production validator ÷ all scenarios (a failed or timed-out call counts as invalid) | all scenarios |
| Arabic/English consistency | pairs where both language runs cover exactly the same set of critical hazards ÷ scored pairs | scored pairs |
| Latency | p50 and p95 wall time per call | all scenarios |
| Cost per analysis | (input tokens × input price + output tokens × output price) ÷ calls; null unless tokens and prices are known | all scenarios |

With no `EXPERT_APPROVED` scenario the report states `NOT SCORABLE` and leaves recall, omissions, reference accuracy and consistency `null`. Published reports additionally withhold these metrics unless the provider's evidence level is `LIVE`: a mock or a replayed fixture can never produce a score. Nothing is estimated.

## Plan for the real comparison (not started)

A live run (`--ai-benchmark ... --live`) now also needs `--plan <plan.json>`: an APPROVED benchmark plan (template in `docs/ai/benchmark/benchmark-plan.template.json`, all values empty) that pins each provider's exact model id and prices, the prompt hash, the development and hold-out dataset hashes, the gates hash, test-data-only, a spend budget, at least 3 repetitions, a passed smoke test per provider and two named approvers. The run refuses before sending anything if the configuration, hashes or the worst-case cost estimate differ from the plan. Validate a plan with `--ai-benchmark-plan validate <plan.json>`. The step-by-step execution plan is in `BENCHMARK-EXECUTION-PLAN.md`.

1. **Prerequisites:** expert-approved dataset (see [EVALUATION-DATASET.md](EVALUATION-DATASET.md)) with a hold-out split; approved hazard library (see [HAZARD-LIBRARY.md](HAZARD-LIBRARY.md)) so library-grounded behaviour can be measured; written thresholds from the safety expert (critical omissions, schema validity, latency, cost) fixed **before** the first run; test-only credentials supplied by the owner through server-side configuration; legal/security review of each provider's current data-handling terms.
2. **Adapters:** one adapter per candidate (at least two hosted providers from different vendors, plus optionally a self-hosted open-weight model) implementing `IAiProvider`, each using that provider's structured-output feature where available and the same prompt and schema. Adapters are built and unit-tested with recorded fixtures first; live calls only in the evaluation run.
3. **Runs:** every candidate runs the same dataset several times (to see variance), temperature and other parameters recorded in the report; reports kept with the dataset version, prompt version and library version.
4. **Adjudication:** a qualified person reviews all unmatched suggestions and every critical omission; their verdicts are added to the report.
5. **Decision:** a human decision record (who, when, evidence) is written; its identifier becomes `Ai:EvaluationReference`. Only then can the feature be enabled, per installation, by the owner.
6. **Re-evaluation triggers:** a new model version, a new prompt version, a library change, a permit-type change, or any critical-omission incident.

Candidates and prices are listed in the feasibility study and must be re-verified at evaluation time.
