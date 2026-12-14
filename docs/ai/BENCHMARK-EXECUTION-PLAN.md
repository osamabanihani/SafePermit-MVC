# Real AI benchmark execution plan

**Not started. The only real requests so far were smoke tests (see `LIVE-SMOKE-RESULTS.md`); no benchmark request has been made, and none may be made without the owner's explicit approval.** This plan turns the existing tools into one reproducible sequence. Each step names who acts, what must already be true, and what the tools refuse otherwise. Fixture and mock runs never produce quality scores; only LIVE runs against approved ground truth do.

## Preconditions (owner and experts)

| # | Precondition | Owner | Tool check |
|---|---|---|---|
| P1 | Owner reads each vendor's data-handling terms and approves sending **invented test scenarios only** | owner | `testDataOnly` must be true in the plan |
| P2 | Test-only API keys with spend limits, stored in server-side configuration or secrets (never in the repository, never in chat) | owner | adapters read server-side options only |
| P3 | Candidate models chosen with exact pinned ids (no `latest` alias) and current prices recorded with the check date | owner | plan validator |
| P4 | Gates approved by named reviewers | experts | gates status APPROVED |
| P5 | Development scenarios annotated and approved; hold-out written and approved | experts | dataset validator; final run refuses an empty hold-out |
| P6 | Library content approved (needed to measure reference accuracy; without it, reference metrics are null) | experts | library state Ready |

## Sequence

1. **Smoke test, one provider at a time** (`--ai-smoke --live`): one fixed, non-sensitive request. It confirms the vendor accepts the request form and schema dialect, and records a sanitized fixture. Fix adapter faults found; commit the fixtures. Cost: a fraction of a cent per vendor.
2. **Write the plan** from `docs/ai/benchmark/benchmark-plan.template.json`: git commit of a clean tree, provider models and prices, apiMode, smoke fixture and date, budget, at least 3 repetitions, SHA-256 of the prompt, development dataset, hold-out dataset and gates. Two named approvers sign. Check with `--ai-benchmark-plan validate`.
3. **Development-set run** (`--ai-benchmark <development dataset> --providers a,b,c --live --plan <plan>`): all providers see identical scenarios and the same prompt. Each invocation is one pass; run it the planned number of times. The command refuses before sending anything if configured models, prices, hashes or the worst-case cost (per pass times repetitions) do not match the plan or exceed the budget.
4. **Tune** only on development results; then **freeze the prompt** (manifest status FROZEN, new hash, plan updated and re-approved). Nothing may change after the hold-out is seen.
5. **Hold-out run, once** (`--final-run`): needs a non-empty hold-out, APPROVED gates and the FROZEN prompt. Repeat the plan's repetitions; judge a provider on its worst run.
6. **Expert adjudication:** experts review every unmatched suggestion and every critical omission, and rate fabricated controls and Arabic and English quality; results go in the adjudication file.
7. **Comparison report:** `--gates` and the adjudication file produce per-provider gate results and a comparison. The report always says "NO PROVIDER SELECTED". A person decides, in the decision record.
8. **Clean up:** revoke test keys, archive fixtures and reports with the dataset, prompt, library and gates versions.

## Budget control

The plan states a USD limit. The run computes the worst-case cost from the configured prices, the maximum output tokens, the request sizes and the repetitions, and refuses if it exceeds the limit. The usage meter also enforces the configured budget during any call. A quota or billing error is never retried.

## Reporting rules

- Never report a score from a MOCK or RECORDED_FIXTURE run as a model result.
- Report the dataset purpose; a development-set comparison is never a final comparison.
- Report samples: a "zero omissions" statement needs the minimum number of critical-hazard opportunities (proposed: 100).
- Never select a provider automatically; never publish a ranking that skips adjudication.

## Safety during testing

Only invented scenarios are sent. AI output is advisory text in a report; it is never written to permits, risk scores or approvals. A provider failure at any step simply fails that scenario; the manual permit workflow does not depend on any of this.

## Recommended start

Begin with step 1 for **one** provider, with a small spend limit, after the owner confirms P1 to P3. The smoke test needs neither approved gates nor approved content; the benchmark does.
