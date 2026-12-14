# AI readiness: where things stand and what blocks a real benchmark

**SafePermit's AI is not validated and not operational.** It is disabled by default, only a single smoke request has ever succeeded (Gemini `gemini-3.5-flash-lite`, 2026-11-07, which proves the connection and nothing about safety), no safety content has been reviewed, and no evaluation result exists. This page is the checklist of what is ready, what is not, and who must act. Update it when something changes.

## Ready (engineering, verified by automated tests; nothing live)

| Item | Where |
|---|---|
| Provider adapters for OpenAI, Anthropic and Gemini checked against the vendors' documentation of 2026-11-07, with retries, quota handling, structured output, cost control | `PROVIDER-CONTRACTS.md`, `PROVIDERS.md` |
| One-request smoke command that records a real response as a fixture (refuses without `--live`) | `REAL-PROVIDER-TEST-PROCEDURE.md` section 3 |
| Prompt freeze: hash manifest, test that fails on silent change, hold-out run refuses unless FROZEN | `prompts/hazard-suggest-v1.json` |
| Server-side safety: output validator, no write path to permits, fail closed, audit, rate and budget limits | `AI-FOUNDATION.md` |
| 48 development scenarios (12 categories, English and Arabic, typical and edge), annotation sheets (English, Arabic, both) and a blank ground-truth template, reserved empty hold-out set, leakage check | `evaluation/`, `EVALUATION-DATASET.md` |
| Benchmark: identical scenarios per provider, metrics, evidence levels, scores withheld unless LIVE, gate evaluator, never selects a provider | `BENCHMARK-PLAN.md`, `EVALUATION-GATES.md` |
| Expert review package: taxonomy, 65 candidate hazards (engineering-drafted, cited, **unverified and unapproved**), reviewer sheets in English and Arabic, source checklist, approval/rejection and import procedures, terminology, workflow, change tracking, templates | `review-package/` |
| Proposed acceptance gates (16, unsigned) and a benchmark-plan template that a live run must match (models, prices, prompt, dataset, gates, budget) | `evaluation/gates.proposed.json`, `benchmark/benchmark-plan.template.json`, `BENCHMARK-PLAN.md` |

## Not ready (needs people; cannot be done by engineers)

| Blocker | Owner | Why it blocks |
|---|---|---|
| The hazard library has no approved content | qualified safety professionals (author, reviewer, language reviewer, approver) | an AI suggestion can only cite approved library entries; with none, every suggestion is "not verified" |
| No expert-approved ground truth; the hold-out set is empty | qualified safety professionals | without it no model can be scored; every metric is withheld |
| Gate thresholds are proposals | qualified safety reviewers | the tool gives no pass or fail until two named reviewers approve them, before any run |
| Arabic wording is a machine-assisted draft | native-speaking safety professional | scenarios and terminology must be corrected before they are used as an answer key |
| No credentials | the owner | the first live request needs a test-only key per vendor with a spend limit |
| Vendor data-handling terms unread | the owner / security | a legal decision before any scenario text (even invented) is sent |
| Model names and prices not chosen | the owner | the adapters have no default model; cost cannot be estimated without the price paid |
| No human architecture decision record | safety lead and owner | the record's id is the only thing that can allow the feature to be enabled |

Phase 17 added the review materials and the plan guard; **nothing in it is approved**. See `PHASE-17-REVIEW.md` for the review of phases 14 to 16 and `EXPERT-APPROVAL-REQUIREMENTS.md` for exactly what experts must sign.

## Known technical risks to confirm in the smoke run

Listed in `PROVIDER-CONTRACTS.md` ("Still unconfirmed"): in short, whether each vendor accepts the schema dialect and request form used, token and error field names, Gemini's possible move from generateContent to the Interactions API, thinking tokens consuming the output cap, and Anthropic's version-header ambiguity.

## Order of work

1. Experts: terminology and taxonomy decisions, then draft/review/approve library entries (`review-package/`).
2. Experts: annotate the development scenarios; set aside and approve the hold-out scenarios; approve the gates.
3. Owner: authorise the test, supply keys and prices, accept vendor terms.
4. Engineers: run the smoke request per vendor, fix what the vendors reject, record fixtures.
5. Tune on development scenarios; freeze the prompt.
6. Run the hold-out once; experts adjudicate; write the decision record.
7. Only then consider whether to enable anything, per installation, as a separate decision.
