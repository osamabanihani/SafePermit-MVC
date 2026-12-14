# SafePermit — AI Feasibility Study, Architecture Decision & Implementation Roadmap

Status: research only. No source code, dependency, migration or commit was made for this study (this file is the only addition, left uncommitted).
Conventions: **[V]** verified in the repository · **[E]** external, from the linked official page, prices may change · **[A]** assumption or my judgement · **[U]** could not be verified.
Disclosure: I am a Claude model, made by Anthropic. To offset that bias the recommendation below requires a head-to-head evaluation across at least two providers before one is chosen.

---

## 1. Executive summary

- SafePermit already has the *deterministic* safety backbone an AI feature must sit behind: permit state machine, safety gates, LOTO isolations, stop-work, high-residual-risk blockers, safety-passport competency and a SIMOPS overlap scan [V] (`SafetyService.cs`, `SafetyRecordsController.cs`, `PermitService.cs`).
- It has **no AI today**. The "Generate suggestions" button on the worker risk page is a 920 ms timer that reveals three hard-coded cards [V] (`wwwroot/worker/create-permit/risk-assessment/risk-assessment.js:586-610`, `index.html:145-175`: "Unexpected energization", "Unauthorized access", "Pre-work toolbox talk"). It presents canned text as analysis. It should be relabelled or replaced regardless of the AI decision.
- It has **no training data**. A fresh install holds zero business records (Phase 12 audit, `no-demo-data` test), the `Hazard`/`HazardCategory` library entities exist but nothing reads or writes them and the seeder only seeds roles and permissions [V] (`ReferenceDataSeeder.cs`; no `db.Hazards` usage). There are no labelled incidents.
- **Recommendation: a hybrid with a thin LLM layer — hosted-API model behind a provider abstraction, constrained to a human-curated hazard/control library, validated by deterministic code, advisory only, every output stored and audited.** No RAG, no fine-tuning, no custom model for now. Predictive analytics is **not supported** by the data and should not be built.
- **Best first feature:** *hazard and control suggestions for task planning and the worker risk assessment*, replacing the fake button. First deliverable is non-AI: seed and curate the hazard library with a safety expert.
- Running cost at SafePermit's current scale is small (about $1 to $32 per month depending on model tier, under the assumptions in §7). Expert time and evaluation, not API fees, are the real cost.

## 2. Current AI readiness (repository evidence)

| Area | Evidence [V] | Readiness |
|---|---|---|
| Stack | ASP.NET Core net10.0, EF Core, SQL Server, Identity cookie auth; nginx/Linux deployment templates in `deploy/`; no GPU assumed | good for an API client; no GPU path |
| Roles & scoping | Worker, Site Supervisor, Safety Manager, Org Admin, System Admin, Platform Owner; site-scoped checks in controllers; one company per installation | AI endpoints can reuse the same policies |
| Structured risk data | `TaskHazard` (description, controls, likelihood/severity, residual L/S), `RiskAssessment` (cause, consequence, levels, review status, source), `RiskMatrix(+Band)`, `RiskRegisterEntry`, `RiskIndicator` | good input schema |
| Human review history | `TaskRecommendation` (Safety Officer decision, comment, `HazardsChanged`, `HazardsSnapshot`), `PermitApproval`, `PermitRevision`, `PermitStatusTransition`, `AuditLog` | will become the first *labelled* evaluation data once real use accumulates |
| Safety records | `PermitIsolation`, `PermitSafetyGate`, `StopWorkCase`, `SimopsConflict`, `SafetyPassport`, `Incident`, `CorrectiveAction(+Verification)`, `Inspection(+Finding)`, `PermitCompletionReport(+Hazard)` | entities exist; volumes unknown/zero in new installs |
| Reference content | `PermitType` with `ControlLevel`, `ChecklistTemplate(+Item)`; hazard library entities **unseeded and unused** | the biggest gap |
| Existing "AI" | static demo (above) | misleading; remove or replace |
| Bilingual UI | English/Arabic i18n across pages | AI output must be bilingual |
| Infrastructure patterns | hosted background service (`PermitExpiryService`), idempotency table, email outbox with retries, redacting log formatter, `--check-config`, CSP | reusable for queueing, retries, config validation, secret-safe logging |
| Reporting | `ReportService` JSON/CSV with audit | usable for AI usage/cost reporting |
| Data volume & quality | none seeded; production usage not yet measured | **[U] cannot size any statistical model** |

## 3. Use cases ranked

Scores 1–5 are my judgement [A]. Value/feasibility/data: higher is better. Risk/effort/cost: higher is worse.

| # | Use case | Value | Feasibility | Data available | Safety risk | Effort | Ongoing cost | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | **Hazard & control suggestion** (task planning, worker risk page) | 5 | 5 | 3 (library must be authored; no history needed) | 3 (omissions; mitigated by checklist-style "also consider" framing, human edit) | 2 | 1 | **Build first** |
| 2 | AI-assisted permit review: completeness/inconsistency hints | 4 | 4 | 3 | 4 (false reassurance) | 3 | 1 | Phase 2; do deterministic completeness checks first, LLM only for free-text consistency |
| 3 | Toolbox-talk draft from task + its recorded hazards | 3 | 5 | 4 (uses the task's own data; `TaskMeeting` exists) | 2 | 1 | 1 | Cheap quick win, Phase 1b |
| 4 | Incident intelligence (pattern/corrective-action ideas) | 4 | 3 | 1 (no history) | 2 (advisory) | 3 | 1 | Wait for ≥ real incident volume; summarise-only until then |
| 5 | Safety knowledge assistant (RAG over company procedures) | 4 | 3 | 1 (no documents ingested) | 4 (wrong procedure quoted) | 4 | 2 | Phase 3, only after documents + expert sign-off |
| 6 | Compliance assistance vs regulations | 3 | 2 | 1 | 5 (legal reliance) | 5 | 2 | Do not build now; needs verified regulatory sources and legal review |
| 7 | SIMOPS conflict intelligence | 3 | n/a | existing | — | — | — | **Keep deterministic** (area + schedule overlap is already implemented and tested). LLM may only *explain* a conflict already found |
| 8 | Predictive safety analytics | 2 | 1 | 0 | 4 (false confidence) | 5 | 3 | **Not supported by data; do not build.** Revisit with ≥ 12–24 months of real records [A] |

Should be deterministic, not generative: permit eligibility, gate/LOTO/stop-work enforcement, SIMOPS detection, risk scoring and bands, expiry, authorisation, any "is this permit allowed to proceed" decision. These already exist and AI must never replace them.

## 4. Technology options

### A. External AI APIs
- **Quality / structure:** current hosted models support JSON-schema constrained output and tool calling; Arabic quality must be measured on our own scenarios [U — no verified Arabic benchmark was found].
- **Prices [E, change often]:** Anthropic: Haiku 5.5 from $0.10 in / $0.50 out per MTok; Sonnet 5.5 $2 / $10; Opus 5.5 $4 / $20; batch −50% ([Haiku 5.5 docs](https://platform.claude.com/docs/en/models/haiku-5-5/overview), [Sonnet 5 announcement](https://www.anthropic.com/news/claude-sonnet-5); the Sonnet 5.5 figure came from a comparison table, confirm on the pricing page). OpenAI lists models from about $0.10/$0.50 up to $10/$50 per MTok ([pricing](https://developers.openai.com/api/docs/pricing); some model-page figures conflicted, treat as indicative). Google: Gemini Flash/Pro tiers roughly $0.5–$2 input, $3–$12 output per MTok ([pricing](https://ai.google.dev/gemini-api/docs/pricing)).
- **Data handling:** retention/training terms differ per provider and plan. OpenAI states no training on API data and zero-retention on request for enterprise ([API page](https://openai.com/api/)). Anthropic and Google terms were **[U]** in my search; a legal/security review of the chosen provider's current terms is a precondition for real data.
- **Fit with ASP.NET Core:** plain HTTPS+JSON from a typed `HttpClient`; no SDK required; latency seconds, acceptable for an advisory button; availability depends on provider → needs timeout, retry, fallback.
- **Lock-in:** low if prompts, schemas and the eval set are ours and the provider sits behind an interface.

### B. Self-hosted open-weight models
- Apache-2.0 families such as Qwen are reported to cover Arabic and run mid-size models on one GPU, but my sources were secondary and **[U]**: confirm licence, Arabic quality and VRAM on the exact checkpoint from its official model card.
- Needs a GPU host (the current deployment templates have none), a serving stack, monitoring and patching. CPU-only is feasible for small models but slow; quality for structured safety analysis in Arabic is the risk [A].
- Not cheaper at this volume: a rented or owned GPU costs more per month than the API fees in §7 [A; quote needed]. Justified only by a hard data-residency or air-gap requirement.

### C. Fine-tuning
Not justified now: no labelled data, no expert annotators, no evaluation set. Becomes reasonable only after (i) ≥ hundreds of expert-reviewed examples per task [A], (ii) a stable eval proving prompt-only quality is insufficient, (iii) a budget for annotation and retraining on every taxonomy change. Risks: overfitting to one company's wording, silent regressions.

### D. Training from scratch
- LLM from scratch: not remotely economical; excluded.
- Small specialised classifier (e.g. hazard category from description): needs thousands of labelled rows we do not have.
- Structured risk-prediction model: needs historical outcomes (incidents/near-misses with exposure data) we do not have; also statistically unsafe to present as prediction. Excluded.

### E. Hybrid (rules + LLM + curated library [+ RAG later])
Genuinely beneficial here and not over-engineered if kept thin: the library and validators are needed for safety regardless; the LLM only proposes. RAG adds value only once company documents exist, so it is deferred.

## 5. Weighted decision matrix

Method: weights Critical = 5, High = 3, Medium = 2; scores 1–5 are my judgement [A] (5 = best; for complexity and cost, 5 = simplest/cheapest at SafePermit's scale). Maximum = 38 × 5 = 190.

| Criterion (weight) | A API | B Self-host | C Fine-tune | D Scratch | E Hybrid |
|---|---|---|---|---|---|
| Safety & reliability (5) | 3 | 3 | 3 | 2 | **5** |
| Integration with SafePermit (5) | 5 | 3 | 2 | 1 | **5** |
| Accuracy & explainability (5) | 3 | 3 | 3 | 1 | **4** |
| Security & privacy (5) | 3 | 5 | 4 | 5 | 4 |
| Development complexity (3) | 5 | 2 | 2 | 1 | 3 |
| Operational usefulness (3) | 4 | 3 | 3 | 1 | **5** |
| Cost (3) | 5 | 2 | 2 | 1 | 4 |
| Arabic/English (3) | 4 | 3 | 3 | 1 | 4 |
| Scalability (2) | 4 | 3 | 3 | 2 | 4 |
| Maintenance (2) | 4 | 2 | 2 | 1 | 3 |
| Vendor independence (2) | 2 | 5 | 3 | 5 | 3 |
| **Weighted total / 190** | 144 | 120 | 106 | 73 | **158** |

Sensitivity: B overtakes A only if Security & privacy is weighted far above everything else, and E with a self-hosted model as its LLM component is the natural variant if data may not leave the premises. Option E contains A as its model component, so E vs A is "API alone" vs "API inside guardrails".

## 6. Recommendation

1. **Architecture:** Option E — deterministic rules and curated library as the authority; hosted LLM proposes from that library and may add clearly-marked free-text items; deterministic validation of every output; human accepts/edits; all stored and audited.
2. **First use case:** hazard & control suggestions (task planning by the Supervisor; worker risk page).
3. **Model family:** start by evaluating a small/fast tier and a mid tier from at least two providers on the same expert-reviewed set (e.g. Haiku-class vs Sonnet-class, plus one non-Anthropic model) and pick on measured omission rate, Arabic quality and cost, not on brand.
4. **Hosting:** hosted API, called server-side only (key in server configuration, never in the browser or repository).
5. **RAG initially:** no. The hazard library for one company fits in the prompt; add RAG when company procedures are ingested and signed off.
6. **Fine-tuning:** not justified. 7. **Custom training:** no.
8. **Trade-offs:** operational data leaves the premises (mitigated by minimisation, no personal data, provider terms review); provider availability (fallback = manual flow, which remains complete); vendor lock-in (abstraction + own eval set).
9. **Cost:** §7.
10. **If the preferred provider disappears:** switch the configured provider to the second evaluated hosted provider; if none is acceptable, self-hosted open-weight model behind the same interface (GPU needed) or run with the AI feature disabled — SafePermit works fully without it.

## 7. Cost estimate (assumptions explicit)

Assumptions [A]: one company, 200 permits/month, 3 analyses per permit = 600 analyses/month; 6,000 input tokens (task + library excerpt + instructions) and 1,500 output tokens per analysis. Prices from §4, to be re-verified.

| Model tier | Input $/MTok | Output $/MTok | Monthly tokens (in/out) | Monthly cost |
|---|---|---|---|---|
| Haiku-class | 0.10 | 0.50 | 3.6 M / 0.9 M | about $0.8 |
| Sonnet-class | 2 | 10 | 3.6 M / 0.9 M | about $16 |
| Opus-class | 4 | 20 | 3.6 M / 0.9 M | about $32 |

Ten times the volume is ten times these figures. Prompt caching and batch (−50% where available) lower them further. Not included: expert time, which dominates.

One-off effort [A, person-weeks]: PoC 2–3; Phase 1 production feature 5–7; hazard-library curation is expert time (days to weeks, scope-dependent) and the main schedule risk. Self-hosting would add a GPU host and operations; no verified price was obtained **[U]**, so none is stated.

## 8. System architecture

Existing components are marked (E), new ones (N).

```mermaid
flowchart LR
  subgraph Browser
    UI["Task planning / risk page (E)<br/>'Suggest hazards' button (N, replaces static demo)"]
  end
  subgraph ASPNET["ASP.NET Core (E)"]
    AUTH["Auth, roles, site scope (E)"]
    API["AiSuggestionsController (N)"]
    CTX["Context builder + minimiser (N)<br/>task, permit type, library excerpt"]
    RULES["Safety rules engine (E: SafetyService)<br/>mandatory controls by permit type (N data)"]
    PROV["IAiProvider abstraction (N)<br/>Primary / Secondary / Disabled"]
    VAL["Output validator (N)<br/>JSON schema, library ids, no score changes"]
    STORE[("AiAnalysis, AiSuggestion (N)<br/>+ AuditLog (E)")]
    LIM["Rate limit + cost meter (N)"]
  end
  LIB[("Hazard library (entities E, content N)")]
  LLM["Hosted LLM API"]
  UI --> API --> AUTH
  API --> LIM --> CTX
  CTX --> LIB
  CTX --> PROV --> LLM
  PROV --> VAL --> STORE --> UI
  RULES -. "never bypassed; AI cannot call it" .- API
```

Key design points:
- **Where it plugs in:** `TasksController` (planned hazards) and the worker risk page, as an *assist* step before the existing submit; permit submission, approval and activation paths are untouched.
- **Provider abstraction:** `IAiProvider.Analyse(request, schema)`; implementations: real provider(s), a deterministic **fake provider** for tests, and a `Disabled` provider (feature hidden, everything else works). Provider and key come from server configuration, validated by the existing `--check-config` pattern; `Ai:Enabled` defaults to **false**.
- **Context & scoping:** the server builds the prompt from records the caller is already authorised to read (same site scope as the controllers). Minimisation: no names, emails or account ids; only task title/description, permit type, area type, existing hazards, and the library excerpt.
- **Output contract:** JSON schema with `suggestions[]` of `{kind: hazard|control, libraryId|null, text, rationale, confidence, source}`. Validator rejects unknown shapes, strips anything outside the schema, flags items without a `libraryId` as "AI-proposed, unreviewed", and ignores any field that tries to set scores, status or approvals (AI has no write path to those).
- **Storage:** new tables (proposal) `AiAnalysis` (subject, purpose, provider, model, promptVersion, inputHash, status, outputJson, tokens, latency, cost, createdBy/At) and `AiSuggestion` (analysisId, kind, text, libraryId, decision accepted/edited/rejected, decidedBy/At). Plus `AuditLog` entries. No migration is created by this study.
- **Background work:** not needed for an on-demand 2–10 s call; a hosted-service queue (pattern from `PermitExpiryService`/email outbox) only if batch analysis is added later.
- **Failures:** timeout, one bounded retry, then secondary provider if configured, else a clear "suggestions unavailable — continue manually" message. No state change on failure.
- **Controls:** per-user and per-company rate limits, monthly cost cap with alert, usage report reusing `ReportService`.

## 9. Safety, security and responsible AI

| Requirement | Mechanism |
|---|---|
| AI never approves/authorises/overrides/downgrades/bypasses | no code path from AI output to permit status, scores, gates, approvals; validator drops such fields; endpoint exposes nothing that writes permit state; covered by tests |
| Mandatory human review | suggestions are inert until a person accepts or edits; acceptance is a normal edit made under that person's account and is audited |
| Deterministic enforcement | `SafetyService` and the state machine are unchanged and evaluate the final human-entered data only |
| Facts vs suggestions | suggestions are visibly labelled, library-backed items distinguished from free-text AI proposals |
| Sources | each suggestion carries `libraryId`/source and rationale; no source ⇒ "unreviewed" |
| Uncertainty / abstention | schema allows `insufficient_information`; below-threshold items hidden by default; UI never says "no hazards found", only "no additional suggestions" |
| Prompt injection | task text and any later documents are passed as delimited data, never as instructions; model has no tools; output validated against schema and library; no URL/code rendering (text only, escaped like all current UI output) |
| Confidential data | minimisation, server-side keys, redacted logs (prompts and keys are not logged by default; the existing redacting formatter is extended), provider terms reviewed before real data |
| Authorization | same role and site checks as the data it reads; Worker/Supervisor/Safety only per feature |
| Auditability & versioning | `promptVersion`, `model`, `inputHash`, full output stored; reproducible review |
| Failure behaviour | fail closed to the manual flow |
| False reassurance | evaluation tracks critical-omission rate; UI copy forbids completeness claims |

## 10. Evaluation strategy

Dataset: expert-reviewed realistic PTW scenarios (authored by a qualified safety professional, non-sensitive, bilingual) covering hot work, confined space, electrical, working at height, excavation, lifting, energy isolation, SIMOPS, incomplete information and conflicting controls. Include adversarial items (injection text inside descriptions, contradictory controls, missing fields). Size: start with a few dozen per permit type [A]; no accuracy figure is assumed in advance.

Metrics: hazard-identification recall against the expert list; **critical-hazard false-negative rate** (the gating metric); unsupported-recommendation rate (not in library and not justified); source-reference correctness; schema validity rate; Arabic/English consistency (same hazards both languages); reviewer acceptance/edit rate in pilot; p50/p95 latency; cost per analysis.

Baseline before acceptance: (1) the expert list; (2) what workers and supervisors currently enter without AI (a keyword/library-lookup baseline can be built deterministically); (3) AI must beat or match baseline recall **without** raising unsupported or critical-miss rates; thresholds are set with the safety expert before the first run, not after.

## 11. Roadmap and proof of concept

| Phase | Objective | Work | Needs | Effort [A] | Acceptance |
|---|---|---|---|---|---|
| 0 (now, no credentials) | Foundations | relabel/remove the static demo; design hazard-library schema + seed format; author evaluation scenarios with an expert; define `IAiProvider`, schemas, fake provider and tests as a design | domain expert time | 1–2 wk + expert | library reviewed and signed; eval set v1 |
| 1 PoC (isolated) | Prove value on non-sensitive data | standalone console/test harness (not in production code) running scenarios through 2–3 providers + a self-hosted candidate; measure §10 metrics | API keys for test only; optionally a GPU/rented host for B | 2–3 wk | metrics report; provider decision; no permit logic touched |
| 2 | Production feature 1 | endpoints, validator, tables, UI panel, audit, limits, config switch (off by default) | chosen provider key, security/legal review | 4–6 wk | gating metric met on eval; zero write path to permit state (tests); manual flow unchanged when disabled |
| 2b | Toolbox-talk drafts | draft from task + recorded hazards, editable, stored as suggestion | same | 1–2 wk | reviewers accept ≥ agreed rate |
| 3 | Reviewer assist | deterministic completeness checks, then optional LLM consistency hints | pilot data | 3–5 wk | no rise in false reassurance |
| 4 | Knowledge assistant (RAG) | ingest signed-off procedures, cited answers, abstention | documents + sign-off | 5–8 wk | citation correctness target |
| 5 | Incident intelligence / analytics | only if real volume exists | historical data | — | decide on evidence |

Immediately startable without credentials: Phase 0 entirely, test-only fake provider design, eval-set drafting. Needs credentials: PoC runs. Needs hosting/GPU: self-hosted candidate only. Needs safety documents: RAG. Needs experts: library and eval set. Needs historical data: incident intelligence and any analytics. Needs legal/security review: any real company data to a provider.

## 12. Risks, limitations, dependencies

- Library quality is the biggest dependency and an expert-time risk.
- Omission risk: LLM may miss a critical hazard; mitigated by library-backed prompts, "also consider" framing, gating metric, human review; cannot be eliminated.
- Pricing, model names and provider terms are volatile; all figures here are indicative.
- Arabic quality is unmeasured; must be tested, not assumed.
- Self-hosting claims were not verified against official model cards.
- Over-reliance: users may treat suggestions as complete; UI wording and training mitigate.
- Cost spikes if misused; caps and rate limits required.

## 13. Final answers

- **Best approach and why:** hybrid — hosted-API LLM inside deterministic guardrails and a curated hazard library; highest weighted score (158/190) and it adds value without touching the safety state machine.
- **API or own model:** use an API behind an abstraction; do not train a model; keep a self-hosted fallback option open only if data residency demands it.
- **Best first feature:** hazard & control suggestions for task planning and the worker risk page (replacing the static demo).
- **Integration:** new `AiSuggestionsController` using existing auth and site scope, reads `Task`/`TaskHazard`/`PermitType`/library from SQL Server, writes only `AiAnalysis`/`AiSuggestion` and `AuditLog`; the user's accepted edit goes through the existing task/permit endpoints.
- **Data now vs needed:** now — schemas, role model, safety rules, decision history structures (`TaskRecommendation`) but no content volumes and an unused, unseeded hazard library; needed — curated hazard/control library, expert-reviewed eval scenarios, later real reviewed records, and signed-off procedures for RAG.
- **Preventing unsafe output:** §9 — no write path, human review, validation against schema and library, labelling, abstention, injection hardening, audit, fail-closed, and a critical-omission gate.
- **Cost:** about $1–$32 per month in API fees for 600 analyses/month depending on tier (assumptions §7); 2–3 weeks PoC and about 5–7 weeks production engineering plus expert time [A].
- **Buildable now without credentials:** Phase 0 (library schema/seed design, eval dataset, provider interface and fake provider design, removal/relabelling of the static demo).
- **Next phase should contain:** Phase 0 followed by the isolated multi-provider PoC against the expert-reviewed set.
