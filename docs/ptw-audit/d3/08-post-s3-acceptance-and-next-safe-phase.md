# Post-S3 acceptance review and next safe phase

Date: 2026-11-08. Repository: `C:/Users/user/Desktop/SafePermit-Backend-Ready`.
Reviewed baseline: S2 `3a57bf143cc103da64affcecca9b91e5ff37bf49`; S3 `ae534db62b9c1a36d5d2a1499de4c0e05d89ea0e`.

## 1. Verdict

**S2 is accepted for the tested LEGACY paths. S3 passes functional and authorization regression checks, with the non-authorizing display/accessibility gaps below remaining. This is not unconditional production accessibility acceptance and does not approve D2 or any D3 safety decision.**

No operational implementation was performed during this review. No push/deploy, production AI enablement, live external integration, change/reset of `SafePermit_Dev`, or alteration of existing permit data occurred. Tests migrated and cleaned up only their randomly named local disposable databases. This report is the only new tracked-scope deliverable; browser evidence is in the existing ignored QA directory.

## 2. Complete change review

All 80 paths in the S3 diff were accounted for (the exact manifest is in [07](07-s3-status-compatibility-and-verification.md#exact-s3-file-manifest)):

- **45 HTML pages:** verified programmatically against the S2 tree. Removing only the new `permit-status-display.js` script tag and normalizing whitespace between tags produces the original HTML. No unrelated markup, page or feature was removed.
- **Remaining 35 files:** reviewed the shared display catalog and adapter changes; both dashboard renderers; assignment adapter/UI; role lists/details/reviews/notifications; reports and QR; the three small CSS additions; two locale additions; five test files; and two architecture/verification documents.
- No deleted paths, runtime backend C# edits, model/schema/migration changes, dependency/configuration edits, or role/permission changes in S3.
- The updated `FeatureSurfaceTests` still guards all pre-existing statuses, roles, permission keys, endpoints, routes, audit vocabulary and hosted services. Its source-location check now follows the shared catalog rather than requiring literals in the report consumer. The lifecycle VM fixture now loads that dependency. Neither change removes a behavioral safety assertion.
- S2 still has a single guarded status UPDATE, checking permit ID, persisted source state and version, within a transaction. Callers retain authorization and safety predicates; audit/outbox participate in the transaction. Retry restoration and rollback paths remain tested.

Source anchors: `src/SafePermit.Web/Permits/PermitService.cs:107`, `PermitTransactions.cs:10`, `PermitsController.cs:344`, `SafetyController.cs:147`; `tests/SafePermit.Web.Tests/FeatureSurfaceTests.cs:73`.

### Status and action acceptance

- Shared catalog: `wwwroot/shared/js/permit-status-display.js:4–50`; exact Map lookup, 12 operational LEGACY states plus four **display-only** D3 states. Unknown/missing/malformed values receive explicit bilingual neutral text. No default Active/Approved.
- Raw server status remains `serverStatus`; user-facing labels do not become backend transition targets. Task nested permit rows use the same mapping and the human permit number.
- Worker Other filter/neutral badges, read-only details/tracking; unknown permit never creates another permit action in Work Assignments. API failures are visible and recoverable rather than confused with an empty assignment list.
- Reviewer decisions require their real legacy review stage; Admin activation/closure/cancellation remain exact-state controls. Unknown records have viewing links only. Forging a click does not bypass server policy.
- Reports use the same display vocabulary while raw report JSON/CSV keeps authoritative codes. Unsupported filter values survive refresh. Notification messages show authoritative current status, not a fabricated approval.
- Signed QR authorization still requires the server's literal `authorized: true` and raw `ACTIVE`; backend additionally checks the time window. D3 display-only/unknown values never authorize work; tampered tokens are rejected.

The future-state browser scenarios are **response simulations**, not persisted D3 records. The database still refuses these codes (`CK_permits_status`), and the lifecycle guard refuses unsupported targets.

## 3. Confirmed findings (separate from untested work)

### A1 — P1 accessibility: completion-report textareas have no accessible names (pre-existing)

- Reproduced on the Worker's **Active permit details** in both languages: four textarea controls had no associated label/ARIA name. Chromium's accessibility tree independently reported four unnamed `textbox` nodes.
- Evidence: `wwwroot/shared/js/completion-report.js:184`, `:215`, `:218`, `:220`, `:225`. The hazard comment's visual label is a sibling without `for`; the remaining areas rely on fieldset text rather than individual accessible names.
- Impact: keyboard/screen-reader users cannot reliably distinguish the comment, unplanned-hazard, incident and notes fields. Treat as a release accessibility defect (WCAG label/name association), not a safety-policy change.
- Fix: stable IDs and explicit labels/`aria-labelledby`, plus error-description links; verify the accessibility tree and keyboard error focus in English/Arabic.
- Attribution: this file was not changed by S2/S3. Do not label it an S3 regression.

### A2 — P2 S3 localization gap: failed QR result stays in the previous language on live switch

- Reproduction: open `/permit-verify/?t=invalid` in English, then call the same language API used by preferences to switch to Arabic. The document is Arabic/RTL, but the invalid-code sentence stays English. Fresh loading in Arabic works.
- Evidence: `wwwroot/permit-verify/permit-verify.js:28` redraws only when `result` exists; the 404 branch at `:32` and failure branch at `:37` do not retain redrawable error state. Browser confirmation is in `focused-confirmation.json`.
- Impact: inconsistent failure guidance; **no authorization leak**. Invalid verification remains unauthorized.
- Fix: retain a result/error view model and redraw all branches on language change; test 404, 503 and malformed results in both switch directions. No re-verification success should be invented during translation.

### A3 — P2 clarity gap: the new Other-status panel is outside chart filters

- Reproduced with a browser-only `FUTURE_REVIEW` response: a no-match dashboard search leaves the record in the Other panel.
- Evidence: `wwwroot/shared/js/cockpit/cockpit-core.js:124` builds filtered chart data; `:534` refreshes only the deck/context panel; the S3 panel at `:703–709` reads `model.other` and `ctx.all`.
- This is **confirmed behavior and an ambiguous filter scope**, not a proven authorization defect. Existing action/history lists also sit outside deck filters; therefore do not describe it as the existing chart filter having stopped working.
- Fix either label the panel explicitly as an unfiltered current-record list, or intentionally apply matching filters and update it on filter/clear/saved-view changes. Add a scope-specific regression test before claiming dashboard-wide filtering.

### A4 — P1 design prerequisite: migration/rollback wording needs correction before later implementation

- `d3/04-migration-impact-phases-and-acceptance-tests.md:7` says new string statuses cause no schema break. Actual `src/SafePermit.Data/Configurations/ModelConfiguration.cs:939` explicitly whitelists the twelve LEGACY values. S3 backend tests prove proposed values fail SQL constraint 547. A later approved staged rollout **will need an intentional check-constraint migration**; S3 did not apply one.
- `04:15` describes dropping added columns as no-data-loss rollback. That is safe only before those columns carry new evidence. After staged operation, destructive down-migration can lose issue/verification/authorization history. Prefer stopping new staged enrollment while retaining in-flight model/evidence; require a data-aware rollback design and backup verification.
- The consolidated roadmap's S5 inert-reference-data allowance differs from the older P2/issuer brief's approval prerequisites (`04:27`, `05:10`). Use the consolidated document for engineering order, but explicitly distinguish **zero-grant inert metadata** from appointments/grants/operational activation. None of the latter is approved.
- Fix these design contradictions before generating S4/S5 or staged migrations; do not weaken the existing constraint to make a proposed state work.

### A5 — P2 touch usability / documentation debt (pre-existing; not a blanket WCAG failure)

- Dashboard controls use 34px minimum heights (`wwwroot/shared/css/cockpit.css:136`); completion choices use 36px wrappers around 18px inputs (`shared/css/completion-report.css:12–13`). These are below a 44px comfortable industrial touch target. Small inline links and the labeled radio's hit area must be assessed separately; input box size alone does not prove WCAG failure.
- Menu navigation itself passed synthesized touch in all five workspaces and both languages. Physical gloves/wet screens and chart gestures were not exercised. Increase frequently used standalone targets in a bounded non-policy accessibility pass, then test actual gestures.
- `PRODUCT.md` still describes a no-backend prototype; actual code is ASP.NET Core/SQL Server. Treat it and older prototype comments as stale documentation, not architecture truth. Update via a separate documentation task; this review did not rewrite product context.

### A6 — P1 light-theme contrast: Stop Work guidance is washed out (pre-existing)

- Visually confirmed in `worker-en-desktop.png`: the Stop Work section is a white surface inside the dark permit hero, but its safety instruction paragraph remains pale blue-grey and is difficult to read.
- Evidence: `wwwroot/shared/js/worker-stop-work.js:8–17` inserts `.sp-worker-stop` inside the heading's hero; `.details-hero p` in `worker/permit-details/permit-details.css:244–249` applies `#CDD8E0` to all descendant paragraphs; the editor uses the light surface token (`shared/css/work-assignments.css:1`, white in the observed capture). These colors have approximately **1.45:1** contrast on white. This is an observed CSS/screenshot defect, not a site-wide computed-contrast audit.
- Fix: scope the dark-hero paragraph color to the hero copy, or explicitly give the nested Stop Work instructions/status text the surface's text tokens in both themes. Keep the reporting action and its safety wording intact. Add a light/dark contrast regression for that panel.
- Attribution: the injection and broad paragraph styling predate S2/S3. S3 did not change the affected CSS or Stop Work implementation.

No confirmed P0 or unsafe unknown-status action was found in the exercised paths. A1/A2/A6 and A4 should be addressed before a broader production-readiness sign-off. A3 needs a declared UI scope rather than a guessed change.

## 4. Actual verification and limits

| Check in this review | Result |
|---|---|
| Full backend xUnit suite, Release, isolated SQL | **637 passed, 0 failed, 0 skipped**, 4m16s |
| Focused server browser suite (status compatibility, all-role navigation, owner commerce, meetings, payments, reports) | **45 passed, 0 failed** |
| Complete LEGACY permit browser/API E2E | **40/40 checks passed** |
| Additional read-only browser probe | **47 role/language/viewport page observations**, zero horizontal page overflow and zero recorded page exceptions |
| Synthesized touch navigation | **10 successful role/language paths**: company roles to Notifications, Platform Owner to Invoices, EN/LTR and AR/RTL |
| Completion-form accessibility tree | four unnamed textboxes confirmed |
| 200% base-text probe | Worker assignments desktop had no page overflow; not a site-wide text-scaling certification |
| Mechanical detector on five changed UI modules | `[]`; no rule suppression added; runtime/AX issues above still exist |
| Source/HTML integrity | all 80 S3 paths accounted for; 45 dependency-only HTML edits; no feature/page deletion |

Browser evidence uses Chromium via CDP. The four company roles were observed on their core dashboard, notification and permit/assignment/control pages in both languages; the owner was observed on EN commercial pages and both-language dashboard/invoice touch paths. Existing server tests also exercise owner Arabic/dark phone dialogs, focus trapping and cross-workspace refusal. `admin` in the browser harness is the real **SYSTEM_ADMIN** account; it is distinct from **PLATFORM_OWNER**.

The first additional probe had a navigation-settle timing failure; the later continuation waited for the language API before inspecting a new page. The first owner touch selector matched a hidden Quick Find result rather than the visible navigation link. Restricting it to `.sp-owner__nav > a` confirmed real visible-link taps work in both languages. **That selector failure is not an application defect.** Evidence is retained transparently; do not count aborted observations as successful touch checks.

A simultaneous backend/browser build initially hit CS2012 on a compiler-locked output. Backend tests were then run with `--no-build` against the already-built current S3 binaries and passed. No process/service used by the user was stopped and no source workaround was applied.

### Evidence artifacts (local, ignored, not committed)

`docs/qa/post-s3-acceptance/` contains `acceptance-evidence.json`, `focused-confirmation.json`, role/language desktop/touch screenshots, and `owner-en-touch-confirmation.png` / `owner-ar-touch-confirmation.png`. Local logs:

- `%TEMP%/SafePermit-acceptance-backend.log`; TRX `%TEMP%/SafePermit-post-s3/post-s3-acceptance.trx`.
- `%TEMP%/SafePermit-acceptance-browser.log`, `SafePermit-acceptance-e2e.log`.
- `%TEMP%/SafePermit-acceptance-probe.log`, `SafePermit-acceptance-focused.log`, `SafePermit-acceptance-detector.json`.

### Untested (not reported as working or broken)

- Physical touchscreen/glove testing, iOS Safari/VoiceOver, Android TalkBack, Windows screen-reader use and all browser engines.
- Every chart drag/zoom gesture, full keyboard-only operation of every editor, full contrast/forced-colors audit, and site-wide 200%/400% reflow.
- Live Zoom/Stripe/email/AI credentials and provider delivery; only local stand-ins were exercised. No live integration was triggered.
- Production-scale record volumes, long-running background-worker load, production deployment/backup restore, and actual company HSE procedure compliance.
- Any new D3 transition, issuer appointment, per-worker briefing acknowledgment, extension or handover: they are not operational features today.

## 5. Existing feature preservation

| Feature | Current acceptance evidence | Boundary |
|---|---|---|
| LEGACY PTW | 40-check E2E covers task preparation, correction/review cycles, three approvals, separate activation, stop/closed case/resume, completion report and closure; backend concurrency/rollback tests passed | existing policy unchanged |
| AI | full `Ai*Tests` retained/passing; `AiContracts.cs:9` defaults Enabled false; `AiAnalysisService.cs:29` additionally requires operational provider, evaluation reference and activation gate | remains off operationally; no live analysis |
| Signed QR | `PermitQrTests`, S3 compatibility tests and signed/tampered-token checks | authoritative status/window and signature retained |
| Zoom | backend meeting tests + real-browser meeting suite against `fakeZoom` on loopback | meeting existence is not briefing attendance/evidence |
| LOTO / isolation | backend isolation/workflow tests + E2E verifies required isolation blocks Safety, verified isolation permits review, applied isolation blocks closure | no verifier/release-policy change |
| SIMOPS / Stop Work | backend safety/lifecycle tests and E2E controlled stop/resume | stop-case closure is not authorization to resume; active-work resume returns to Safety review |
| Stripe / subscriptions | backend commercial tests + fake-Stripe browser checkout/webhook path and owner agreement/invoice cycle | opening checkout never marks Paid; commercial rights do not authorize work |
| Reporting / audit | report suite, raw JSON/CSV checks, immutable cycle/history assertions, S2 rollback tests | authoritative server data; no rewritten history |
| Role isolation / navigation | all-role route smoke, direct API/page denial, owner/company separation, EN/AR rendering and synthesized menu taps | Platform Owner remains commercial only |

Provider stand-ins: `tests/server/commercial-payments.test.cjs:15–42`, `tests/server/meetings.test.cjs:10–36`, `tests/SafePermit.Web.Tests/AppFixture.cs:49–55`. Passing mocked integration tests preserves the contract; it does not certify live provider setup.

## 6. Exact next phase and approval boundary

**Next engineering step: D3-P1 S4 — inert policy-record infrastructure.** Source of order: consolidated roadmap `00:163–165`, stop boundary `00:186`. It is not D3-P3 and not automatic issuer/pre-start implementation.

| Classification | Work |
|---|---|
| Safe now, with an explicit scoped engineering task | non-policy A1/A2/A6 fixes and A3 scope clarification; correct A4 documentation; prepare S4 technical spec, then additive policy draft/version/hash/approval-record persistence and tests, with no lifecycle consumer |
| Needs technical design first | S4 JSON schema and canonical hashing; immutable versions/approval binding; tenant/site scope; independent reviewers and their authorization; invalidation/supersession; audit/idempotency/concurrency; attachment access/retention; migration/up/down safety; data-aware rollback |
| S5 after S4 | permission keys granted to nobody, LEGACY defaults and read-only model display; no role grant, appointment, STAGED switch or reinterpretation of in-flight permits |
| S6 deferred | shadow issuer evaluation only after an appointment register and specified rules exist; analysis of D3-1 alone does not create those dependencies |
| Needs qualified company HSE and designated decision-maker approval | actual D2 controls/thresholds/verifiers; issuer competence/appointment and independence; tiers/review chain; validity and pre-start freshness; acknowledgments and briefing evidence; resume/suspension; extensions/handover; retention and cutover |
| Changes operational workflow; do not start now | D3-P3 issue/pre-start/start/handback endpoints and transitions, D3-P4 staged-only queues, D3-P5 extension/handover, D3-P6 pilot/cutover |

S4 **approval records are evidence of a human decision, not software approval of safety content**. Inert draft infrastructure may be built without choosing a jurisdiction or required gas-test threshold. It must not silently activate an approved-looking record. The term "owner" in HSE sign-off must be resolved as the company's designated authority; it must **not** grant the commercial PLATFORM_OWNER access to company safety records.

### HSE decisions still open

The consolidated register `00:54–70` and unsigned issuer decision `05:8–9` remain proposals:

1. **D3-0 / D1:** company jurisdiction, applicable references/editions and scope; software cannot invent these or claim compliance.
2. **D2 / D3-7:** per-work-type mandatory controls (isolation, gas testing, fire watch, rescue, etc.), acceptable evidence, qualified verifier and time validity. Current opt-in isolation capability is not an approved universal control matrix.
3. **D3-1, D3-2, D3-4:** appointed issuer/competence/scope, separation from requester/reviewer/start-authorizer, deputies/small-site arrangements, risk tiers and final approval rules. Option B is a recommendation, not a decision.
4. **D3-3, D3-8 / D6:** issue/start/maximum validity windows and cutover of approved-but-inactive permits.
5. **D3-5, D3-6 / D5:** suspension/resume/re-verification and named-worker stop authority; do not silently broaden or reduce existing authority.
6. **D3-10:** exactly who acknowledges which permit/version after which briefing, how absence/replacement is handled, and what changes invalidate acknowledgments.
7. **D3-9 / D8:** evidence retention and isolation-release ownership; extension/handover/revalidation responsibilities and required sign-off.

## 7. Practical incremental plan toward D2 and the staged lifecycle

1. **Close bounded acceptance debt:** A1 labels/AX regression, A2 QR error-language regression, A6 Stop Work light-theme contrast, A3 explicit filter scope. Correct A4 migration/rollback documentation. Rerun focused legacy/role tests. No status or safety predicate changes.
2. **S4 design checkpoint:** write a short ADR/API/schema contract for policy documents, content hash/version, independent approval records, tenant ownership, restrictive deletes and immutable audit. Decide how qualification evidence is verified rather than trusting a text field. Resolve the meaning of company sign-off owner. Acceptance: no lifecycle code reads these drafts.
3. **S4 implementation after scoped authorization:** additive schema/migrations on disposable SQL first; draft/review/record APIs and bilingual read-only/draft UI; independent-actor/version/hash tests; rollback and evidence-retention review. Do not apply to `SafePermit_Dev` in this review. No migration deleting existing evidence.
4. **S5 inert metadata:** zero grants for proposed permissions, explicit LEGACY defaults, read-only readiness view. Test that all existing users/permits retain exactly their old powers/model and that billing cannot affect reading/stopping/closing safely. Do not offer a functioning STAGED toggle.
5. **D2 preparation alongside HSE:** inventory actual active permit types, existing checklists/gates/isolation rules. Prepare a blank versioned matrix (control, applicability, verifier, evidence, validity, failure consequence, source/approval). HSE supplies values; engineers do not seed guessed mandates. Design reuse of inspections/checklist/gate tables before adding duplicates.
6. **Design-only lifecycle integration after decisions:** bind issue, pre-start, each acknowledgment and start authorization to the correct permit version/review cycle and policy versions. Preserve the current **separate permit per worker** decision: do not turn task membership into a shared/group permit or treat one person's click/Zoom meeting as everyone's attendance. Determine revalidation/invalidation for content, control, shift, worker or schedule changes. Reuse `permit_workers`, inspections and extensions only after verifying their actual constraints/APIs.
7. **Approved staged implementation, later:** add the required status constraint migration deliberately; new endpoints through S2's guard/transaction/version/audit; re-evaluate existing safety blockers at the approved stages; staged-only role navigation with one authoritative next action, no owner operational access; status-consistent QR/reports/notifications. Full interop tests for AI-off, Zoom, LOTO, SIMOPS, stop work, billing and legacy coexistence.
8. **Extensions/handover and controlled pilot, later:** no direct end-time edit on an approved/active permit as a substitute for revalidation. Record request/decision/reason/actors and which evidence/acknowledgments must be renewed under approved rules. Test old/new owner responsibility and no work before reauthorization. Pilot only with documented company/HSE sign-off; default remains LEGACY.

No S4/S5 or safety-policy-changing implementation was begun as part of this acceptance review. Product source and both reviewed commits were left intact.

## Tooling note (no product/configuration change)

Impeccable context reported stale prototype-era PRODUCT.md. No context migration, detector suppression or tool update was performed. A newer Impeccable (v4.8.1) is available. Update now? It runs `npx impeccable update`. This optional tool-maintenance notice is separate from acceptance and no update is required to read or act on this report.
