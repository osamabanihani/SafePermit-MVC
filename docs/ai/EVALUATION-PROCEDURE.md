# Evaluation procedure: four separate kinds of evidence

> The step-by-step real-provider procedure (credentials, candidate models, smoke request, recorded fixtures, prompt freeze, hold-out, decision record) is in [REAL-PROVIDER-TEST-PROCEDURE.md](REAL-PROVIDER-TEST-PROCEDURE.md); the proposed pass thresholds are in [EVALUATION-GATES.md](EVALUATION-GATES.md) and are **proposals until qualified safety reviewers approve them**. This page keeps the four evidence levels and the report fields.

Nothing below has been run against a real provider or against expert-approved data. The procedure exists so that, when those exist, results are comparable and honest. The tool never selects a provider.

## The four levels (never mix them)

| Level | What it uses | What it can show | What it can never show | Where it runs | Status |
|---|---|---|---|---|---|
| 1. Mock tests | scripted fixtures, no HTTP | code paths, validation, safety restrictions, arithmetic | anything about a model | xUnit, server-mode tests | done |
| 2. Recorded/synthetic API fixture tests | real adapters replaying stored vendor-shaped responses through a fake HTTP handler | request shape, headers, retries, error mapping, secrecy, parsing of each vendor's envelope | model quality; with *synthetic* fixtures, not even that the vendor format is exactly right | xUnit (`AiAdapterTests`) | done with **synthetic** fixtures; real recordings come from level 3 |
| 3. Real-provider benchmark | `--ai-benchmark … --live` against the vendors, on expert-approved scenarios | critical recall and omissions, unsupported items, source accuracy, Arabic/English consistency, schema validity, latency, cost | safety adequacy on its own | an evaluation machine, test keys | **not started** |
| 4. Human safety evaluation | qualified experts reviewing real outputs | whether an output is safe, misleading or falsely reassuring; adjudication of unmatched items and every critical omission | statistics on their own | experts + a review sheet | **not started** |

The benchmark enforces the separation: metrics are withheld (null) unless the provider's evidence level is `LIVE` and expert-approved ground truth was scored; mock and fixture runs report only schema validity, latency and their own labels.

## Datasets

- `scenarios.illustrative.json` — DEVELOPMENT, illustrative, no ground truth (for exercising the tooling and for prompt development once experts add ground truth to a copy).
- `scenarios.holdout.json` — HOLDOUT, reserved and **empty**; receives only expert-approved scenarios never used for tuning. Needs `--final-run`; `--holdout-check <development.json>` fails on shared ids or identical work text. A change to it changes its version and voids earlier hold-out results.
- Ground truth and approval rules: [EVALUATION-DATASET.md](EVALUATION-DATASET.md).

## Procedure (when prerequisites exist)

1. **Prerequisites** (all must exist): expert-approved development scenarios with ground truth, a separate expert-approved hold-out set, an approved hazard library (so library-grounded behaviour is measured), written pass thresholds from the safety expert (critical omissions, schema validity, latency, cost) fixed *before* running, test-only keys with spend limits, a legal/security read of each vendor's terms, and the vendors' real model names and prices in configuration.
2. **Smoke check** (one cheap request per vendor): confirms authentication, the request forms listed as unverified in [PROVIDERS.md](PROVIDERS.md), and gives the first real recordings (strip keys and any user text) to store as `*.recorded.json` fixtures.
3. **Tune** only on the DEVELOPMENT set (prompt version increments each time). Freeze the prompt, schema and library version.
4. **Run the comparison** on the HOLDOUT set, same prompt and scenarios for every provider, several repetitions to see variance:
   ```bash
   dotnet run --project src/SafePermit.Web -c Release -- --ai-benchmark C:\full\path\scenarios.holdout.json --providers openai,anthropic,gemini --live --final-run --holdout-check C:\full\path\scenarios.illustrative.json --out C:\full\path\comparison.json --markdown C:\full\path\comparison.md
   ```
   The command states how many real requests it will make before making them; a real provider without `--live`, or without its key and model, is refused.
5. **Adjudicate**: experts review every critical omission and every unmatched suggestion (the unmatched count is only an upper bound on unsupported recommendations) and record verdicts next to the report.
6. **Decide**: a human decision record (who, when, evidence, thresholds met or not, residual risks, which model/version) is written. Only then may the owner set `Ai:EvaluationReference`; enabling in the UI is a separate, later decision.
7. **Repeat** when a model version, the prompt, the library or a permit type changes, or after any critical-omission incident.

## Report fields (per provider)

provider, model, evidence level, dataset id/version/purpose/SHA-256, prompt version, scenario and scored counts, schema-valid rate, p50/p95 latency, cost per analysis (from reported tokens and configured prices), and — only when reportable — critical recall, critical omissions, unmatched suggestions, source-reference accuracy, Arabic/English consistency. The comparison adds `finalComparison` (true only for a complete HOLDOUT scored for at least two live providers), the verdict `NO PROVIDER SELECTED`, and notes.
