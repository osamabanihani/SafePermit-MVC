# SafePermit — consolidated completion and production roadmap

**Planning baseline:** 2026-11-09, Asia/Amman; implementation commit `6be8140`. Repository: `C:/Users/user/Desktop/SafePermit-Backend-Ready`. This document authorizes no implementation, migration, provider action, push, deployment or operational AI. Reports 13–15 remain working documents, not implementation commits.

## 1. Executive assessment

SafePermit is an implemented, substantially tested **single-company-per-installation application with a LEGACY PTW workflow**, not merely an unconnected frontend. It serves the existing HTML/CSS/vanilla-JS product through ASP.NET Core `net10.0`, SQL Server/EF Core `10.0.14`, with authenticated role/site checks, guarded transactional status changes, signed QR, company and commercial workspaces, risk/safety records and mocked external-provider integrations. That is meaningful engineering maturity; it does not establish a professionally accepted industrial PTW procedure, production deployment or customer site acceptance.

S1–S5 code exists. S4/S5 are inert policy/readiness foundations, and **are absent from the actual Dev database**. S6 is not implemented. Issue, verified pre-start, worker briefing/acknowledgment, separately authorized start, extensions and handover are not a complete operational staged workflow. Existing Admin activation remains LEGACY behavior; proposed issuer authority must never be inferred from it.

The principal finishing work is **end-to-end product completion plus evidence**: approve actual safety requirements, make controls/actions comprehensible in the existing UI, connect future evidence to identity/version/conditions, complete lifecycle journeys without breaking existing ones, and prove recoverable operation in staging. More metadata tables alone do not complete these outcomes.

### Evidence register and corrections

| ID | Inspected evidence | What it establishes / limit |
|---|---|---|
| R1 | `src/SafePermit.Web/SafePermit.Web.csproj`; `src/SafePermit.Data/SafePermit.Data.csproj`; `Program.cs:140–195` | Actual server/static architecture and pinned packages. Root README/AGENTS describe an older frontend-only baseline; those descriptions are not the current runtime architecture |
| R2 | `Permits/PermitLifecycle.cs:39–64`; `PermitService.cs:103`; `PermitsController.cs:208,266,322,350,419,503`; `Controllers/TasksController.cs:45,198` | LEGACY transition guard, ordered reviews, separate Admin activation, per-worker task permits, reports and closure |
| R3 | `Permits/PermitService.cs:51–98`; `PermitConfiguration.cs:44,120`; `SafetyService.cs:40–94`; `Controllers/PermitTypesController.cs:21,119` | Current fixed risk/checklist behavior, conditional type isolation and other blockers; not complete D2 packs |
| R4 | `Policies/PtwInfrastructure.cs`, `PtwPoliciesController.cs`, `PtwReadinessController.cs`; migration `20261108192251`; reports [11](11-s4-foundation-verification.md), [12](12-s4-acceptance-and-s5-readiness.md), [13](13-s5-development-acceptance-2026-11-09.md) | Inert S4/S5 code, signed evidence/readiness checks, zero default grants; not professional HSE acceptance |
| R5 | Read-only SQL in this review, localhost/SafePermit_Dev | **80 user tables including EF history = 79 business tables; six installed migrations; latest AddEmailOutbox; zero S4/S5 history rows.** No migration or seed run. Report 13 holds earlier permission/type observations; counts are not a complete schema fingerprint |
| R6 | `wwwroot/shared/js/safety-suite-store.js:87–141`; `Permits/SafetyRecordsController.cs:21`; `tests/SafePermit.Web.Tests/PermitsTests.cs:665–754` | All ten safety collections already use server APIs in server mode. The browser-only notice in `safety-suite-ui.js:19` is stale. Reports 13/15 were corrected: do **not** backlog a duplicate server rewrite based on that notice |
| R7 | `Entities/Inspection.cs`, `PermitExtension.cs`, `Attachment.cs`, `PermitWorker.cs`; Web references inspected | Existing schema candidates for reuse. A table is not evidence of a complete inspection/extension/file-transfer/acknowledgment journey |
| R8 | `Commercial/PaymentService.cs`; `Controllers/TaskMeetingsController.cs`; `Email/EmailCore.cs`; `Reports/ReportService.cs`; deployment integration guide | Existing Stripe/Zoom/SMTP/report paths. Real providers remain unaccepted; fake-provider tests do not prove deliverability or money movement |
| R9 | `Security/{Hardening,ConfigurationCheck,Access,WorkspacePages}.cs`; `Cli/DeploymentChecks.cs`; `docs/deployment/*`; `deploy/*` | Security/deployment tools exist. Old deployment counts and residual-risk statements are historical; fresh independent/security/restore/load evidence still required |
| R10 | `deploy/sql/restore-verify.sql:13,32–36`; `deploy/sql/backup.sql:6–10` | **Do not execute as-is for this migration task:** restore script drops a pre-existing fixed-name RestoreCheck database and assumes 79 business tables; backup hardcodes SafePermit and uses FORMAT/INIT. Needs non-overwriting, collision-refusing, target-validated tooling before rehearsal |
| R11 | `Ai/AiActivation.cs`, `AiActivationSigning.cs`, `AiGates.cs`, `AiProviders.cs` | Evidence/signature-based AI activation machinery exists; selfhosted adapter explicitly unimplemented. Preserve disabled operational default; no provider/model is accepted simply because an adapter exists |
| R12 | Tests/reports [12](12-s4-acceptance-and-s5-readiness.md), [13](13-s5-development-acceptance-2026-11-09.md), `tests/server/*`, `tools/e2e-*` | Historical S5: 667 backend, 122 browser, 95 E2E; old frontend 513 pass/25 skip. Latest targeted S4/S5: 30 pass. These are dated local results, not newly rerun full suites or production certification |

Paths without a prefix in R2–R4/R8–R11 are under `src/SafePermit.Web/`; Entities is `src/SafePermit.Data/Entities/`. No `.github` workflow directory was found; hosted CI acceptance has not been established. Inspect any non-GitHub CI externally before claiming it is absent everywhere.

**Direct Dev Admin readiness observation remains open.** The last observed local user session was Safety Officer. SQL absence plus a successful disposable old-schema test predicts the correct warning; it is not positive acceptance of the actual authenticated Admin page or current running binary. Do not change this to green without that observation.

## 2. Release targets and stopping rules

| | Release A — Demo / Academic | Release B — Commercial / Industrial |
|---|---|---|
| Purpose | Stable, explicitly non-operational demonstration of the implemented LEGACY journeys and disclosed future concepts | Customer/site-approved industrial PTW system with an adopted procedure, competent appointed people and operational support |
| Data and identity | Separate synthetic accounts/data/database; no Dev clone containing personal data without approved sanitization; authenticated demo roles | Real controlled onboarding, verified appointments/competence, least privilege and customer/site acceptance; one company per installation unless separately redesigned |
| Lifecycle | LEGACY only unless a separately approved isolated staged simulator is requested. No future action may pretend it is live | Complete adopted lifecycle, evidence and revalidation, including approved handling of legacy permits at cutover |
| Providers / AI | Local mocks/sinks, conspicuously labeled; signed QR still correctly reflects authoritative demo status; AI off with honest availability explanation | Each enabled integration accepted in its real account/environment under separate authorization. AI may remain disabled; enabling it requires its existing signed activation gates plus professional/data review |
| Main blockers now | Reproducible demo deployment/restore, current documentation, actual target acceptance, stale notices, evidence/next-action clarity, scoped role journeys and known QA limits | All A quality gates plus D2/HSE decisions, appointments, staged/advanced journeys, real integration evidence, security/load/accessibility assessment, monitored staging, restore/DR, legal/commercial and site acceptance |
| Compliance claim | None; banner/materials say demonstration does not authorize real work | Only claims specifically supported by qualified, applicable documented evidence; tests and signatures alone are insufficient |

Release A does **not** depend on operational S6/D3 completion or approving speculative policies. Do not delay a truthful demo until every production feature is ready; do not sell that demo as Release B. Preserve every feature: mocked/unavailable capabilities are explicitly disclosed, not deleted.

## 3. Numbered phases and decision gates

Status notation: **implemented** = inspected code; **verified** = named dated test; **proposed** = not approved policy/implementation; **blocked** = required authority/evidence missing. “Parallel” describes possible future delivery after authorization, not permission to run background agents or changes now.

### P1 — Safe S4/S5 installation rehearsal and actual development acceptance

**User outcome:** Admin can inspect truthful readiness backed by installed inert storage; maintainers can recover all existing records. This must not change who authorizes work.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | S4/S5 source/migrations tested on disposable DBs, not Dev; actual Admin readiness acceptance incomplete. Backup/restore scripts have collision/destructive behavior and stale counts (R10) |
| Exact modules | Data/Migrations S4/S5, Policies/*, `admin/ptw-readiness`, deploy/sql scripts, DeploymentChecks, docs/deployment, reports 12/13 |
| Dependencies / HSE | No HSE content needed to install **inert** tables; separate explicit approval required before Dev migration. Resolve backup ownership/path, maintenance window and application build |
| Backend | Preserve immutable policy records/current trust checks, missing-table diagnostics, strict LEGACY constraint and no grants. Compare deployed build/config to baseline; never run automatic startup migrations |
| Database | First authorize/fix target-validated non-overwriting backup and unique-name restore rehearsal tooling; refuse existing targets. Backup CHECKSUM, VERIFYONLY **and actual restore**, CHECKDB/schema/key/grant/history comparison. Review exact pending scripts/model. Apply only approved migrations to confirmed Dev, after rehearsal |
| Frontend / roles | Admin readiness EN/AR must show actual installed/missing fields and blockers, no mode toggle; Worker/Supervisor/Safety remain unchanged; Platform Owner excluded |
| Integrations | Pause/coordinate expiry/outbox/reconciliation jobs for approved maintenance; no live dispatch; preserve QR key/DataProtection/config recovery material securely outside Git |
| Tests / acceptance | Before/after record/key/grant comparison, enabled/trusted constraints/triggers, S4 tamper/expiry/revocation/tenant tests, four refs zero grants, unsupported mode rejection, actual Admin page/error/role denial and LEGACY cycle on isolated rehearsal data |
| Rollback / preservation | Retain inert metadata; revert compatible binary first. Do not force Down by deleting evidence (S5 refuses populated rows). Full restore is separately approved, after preserving newer data and agreeing recovery loss/reconciliation |
| Completion evidence | Backup/restore identifiers/results, reviewed SQL hash, operator approval, before/after manifest, actual EN/AR Dev screenshots/API result and signed acceptance record; no secrets/customer data in reports |
| Parallelism | P2, D2 review and P7 planning can proceed while migration approval waits. P1 is prerequisite for database-backed governance installation, not for read-only panel design |

### P2 — Permit Safety Evidence and Blocker Panel (early user-facing delivery)

**User outcome:** On an existing permit, understand the actual blocker, evidence state, responsible role and destination to resolve it without inventing new authorization.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Existing SafetyReview API and blockers; role pages show pieces. No accepted unified panel. Stale storage notice is a confirmed copy defect; do not rebuild server adapters |
| Exact modules | Permits/SafetyService, SafetyController review endpoint, PermitService/DTOs as needed; existing Worker/Supervisor/Safety/Admin permit-detail pages, shared status/i18n, risk-command-center notice; tests/server |
| Dependencies / HSE | Can implement against LEGACY now **after user approval of this ticket**. No D2/HSE threshold/role change; no P1 migration prerequisite |
| Backend | Scoped read-only projection of existing risk/checklist/current-review/validity/gates/isolations/passports/Stop Work/SIMOPS facts. No Ensure/GetOrCreate/write/seed/provider call. Reuse existing endpoint where sufficient; new aggregation only if a documented DTO gap exists |
| Database | None planned. Query/index changes only if profiling proves need and reviewed independently. Distinguish absent record from unavailable query; no backfill or derived approval row |
| Frontend / roles | Worker reads own outstanding facts; Supervisor coordinates own tasks; Safety links to existing verify/control destinations; Admin sees final-review/activation blockers; Owner sees no company panel. Show “recorded/unverified/not assessed/unavailable”; avoid “safe to start”. Keep real existing actions, no duplicated sidebar section |
| Integrations | Existing LOTO/SIMOPS/stop/passport/QR/history remain authoritative; read-only links into same workspace; no AI analysis or payment dependency |
| Tests / acceptance | Own/site/foreign/Owner denial; exact eligibility unchanged; missing/closed/pending isolation differentiated without changing its predicate; expired passport, conflict, stopped, returned/rejected/unknown, API error/stale/409; EN/AR, keyboard, 390px/tablet/desktop, both themes, refresh/back/forward, no page errors or horizontal overflow |
| Rollback / preservation | Remove/revert read-only display/projection without changing any permit/evidence; no DB rollback |
| Completion evidence | API contract, zero-write proof, before/after decision regression, actual role screenshots and working action/deep-link matrix, targeted browser/backend results, corrected banner assertions |
| Parallelism | First executable feature ticket; parallel with P1 planning and P3 HSE workshop. P7 design rules apply from day one |

### P3 — D2 work-type controls and evidence packs (six categories)

**User outcome:** Requirements match the actual work and site; users know what to provide and which qualified person verifies it.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Six seeded types, fixed ten-item checklist and three-step chain; optional type isolation supported. RequiresGasTest field has no Web consumer; structured gas/fire-watch/rescue not implemented. HIGH metadata is not a tier engine; fixed risk/NA semantics need HSE review |
| Exact modules | [Matrix 14](14-d2-work-type-hse-review-matrix.md), StandardPermitTypes, PermitTypesController, PermitConfiguration/Service, TasksController, SafetyService/RecordsController; type editor and task/wizard/review UI |
| Dependencies / HSE | Company jurisdiction/industry, applicable references, each type/combined-work applicability, approved risk/NA rules, technical competence, validity and revalidation. P1 inert storage useful for approved version evidence; **matrix draft is not policy** |
| Backend | First design versioned applicability/evidence/verifier/freshness contract. Then approved controls rechecked at correct transitions; fail closed on missing/unknown evidence; persist negative answers without conflating draft capture with authorization only if approved. No silent risk threshold change |
| Database | Reuse checklist_templates/items, gates, risk, inspections, attachments after constraint inspection. Add only missing version/evidence linkage, company/site scope, units/times/provenance and retained supersession. Avoid a parallel duplicate permit engine. Existing rows/cycles stay interpretable |
| Frontend / roles | Worker: task-specific hazard/control guidance, before/after risk and accountable evidence; Supervisor: scope/type/combined work and unresolved controls; Safety: specialist review/verification with current evidence; Admin: pack readiness and approved configuration; Owner: none |
| Integrations | LOTO, competence passports, SIMOPS, inspections, files and P2 panel. Zoom is briefing context, AI suggestions never satisfy controls |
| Tests / acceptance | One approved normal/negative/NA/stale/combined-work scenario per ELEC/HOT/CSE/WAH/EXC/GEN; initial-risk=1 and unchanged-severity decisions explicitly tested; no fabricated gas limits; backend/frontend outcomes agree; LEGACY baseline unaffected until separately approved adoption |
| Rollback / preservation | Retain published versions and evidence; stop new enrollment in a pack, do not mutate referenced versions or silently waive an in-flight control |
| Completion evidence | Named qualified HSE approvals, source/version/applicability register, parameter units/limits/verifiers resolved, approved contract/migration, six full-stack acceptance records; drafted content alone does not complete phase |
| Parallelism | Review each type concurrently; shared contract before independent implementation. Dependent on P4 for qualified appointments where verification/authorization requires them; design can proceed in parallel |

### P4 — HSE governance, appointments, competence and conditional S6 shadow evaluation

**User outcome:** A named appointed person can see what they are authorized/competent to do, at which sites/types and until when; everyone sees why a missing qualification prevents a future action.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | S4 technical signatures and S5 ungranted reference permissions exist. No approved issuer/competence appointment register; D3-1 is a decision brief. Role permission alone applies to all members, not an individual appointment |
| Exact modules | D3 docs 00/01/05/10–12, PolicyRecords, Security/Access/AuthSetup, roles/permissions, proposed company governance UI/readiness; eventual shadow audit/reporting |
| Dependencies / HSE | D3-0 jurisdiction; D3-1 appointer/issuer; D3-2 independence; D3-4 tiers/second approver; small-site exception/deputy limits; competence evidence/revocation/expiry/retention. Commercial PLATFORM_OWNER is never company HSE authority |
| Backend | Appointments checked by current authenticated identity, company/site/type/time/competence; no self-appointment or Admin fallback; authenticated independent decisions; scoped deputies cannot widen authority. S6 computes observation only for approved candidate rules, without granting or denying actual LEGACY operations |
| Database | Approved additive appointment/evidence/revocation references; restrictive deletion, effective windows, concurrency and immutable history. Shadow result links policy/appointment/permit versions with retention/privacy and clear “non-authoritative” tag |
| Frontend / roles | Designated company appointer uses explicit governance screens (not employee role dropdown masquerading as competence); appointee sees scope/expiry; Supervisor sees coverage gaps; Safety sees evidence; Admin readiness reports facts; Owner denied |
| Integrations | Existing passports may support evidence but are not automatic appointment; notifications for expiry/revocation; audit/report explain projected vs actual outcome |
| Tests / acceptance | No grant by default; expired/revoked/foreign/type-mismatch/deputy/self-appointment denied; signed evidence replay fails; independence cases per approved policy. For S6, identical real transition result with shadow on/off, failure/timeout cannot alter operation, no decision or sensitive-data leak |
| Rollback / preservation | Disable shadow recording or new appointments/enrollment, preserve histories and existing LEGACY; never delete adverse evidence to resume work |
| Completion evidence | Approved authority model and UI permissions, competent named signatories, appointment negative tests, operational/shadow equivalence proof and HSE-reviewed observation report |
| Parallelism | Governance design alongside P3; S6 only after rule/appointment design and **separate implementation approval**. S6 is not the next automatic step just because it has the next number |

### P5 — D3 issue, pre-start, briefing and work-start authorization

**User outcome:** Reviewed, issued, checked, authorized and actually started are distinct attributable facts, with an unambiguous next action for each user.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | LEGACY Admin activation sets ACTIVE/actual_start/issued fields together. S3 can display future states but does not enable them. No complete pre-start/individual acknowledgment path |
| Exact modules | PermitLifecycle/Service/Transactions, PermitsController, SafetyService, policy/appointments, notifications/QR/reports; [03](03-ui-workflow-and-navigation.md), [04](04-migration-impact-phases-and-acceptance-tests.md), [UX map 15](15-d2-workflow-and-ux-impact-map.md) |
| Dependencies / HSE | P3 approved applicable packs; P4 authority/independence; D3-3 windows; D3-6/10 named workers/briefing; D3-8 cutover; D3-11 QR language. Decide any unresolved proposed state names, especially old READY_FOR_WORK vs consolidated READY_TO_START; do not enable both accidentally |
| Backend | Parallel LEGACY and approved staged transition models, immutable per-permit model selection; one guarded transaction per issue/withdraw/check/authorize/start, current blockers/version/appointment/time checked again. Bind acknowledgment to that worker's separate permit revision, not team-wide click; unknown transitions denied |
| Database | Reviewed additive model/version/appointment/verification/acknowledgment references and status constraints; do not rewrite existing statuses/history. Reuse inspections/permit_workers only after identity/lifecycle design; snapshot approved pack/procedure and decisions |
| Frontend / roles | Worker sees Before you start, own acknowledgment and Start only when authorized; Supervisor records approved site/briefing evidence; Safety/appointed issuer sees scoped verification/issue/start queue; Admin keeps LEGACY duties/no automatic staged powers; Owner unchanged. Each result says next owner/action, no ambiguous green “approved” as start |
| Integrations | LOTO/SIMOPS/stop/competence/evidence at issue/authorization/start; Zoom not attendance; QR authoritative status/validity, no extra personal data; outbox notifications after commit, reports distinguish actual start from planned window |
| Tests / acceptance | Complete journey per type and role, dual-model regression; concurrent issue/start, revoke between page load/click, stale/expired tests, changed workers/scope, missing acknowledgment, no self-authorization, tenant/site denial, signed QR/reports/notifications exact status; EN/AR real browser |
| Rollback / preservation | Block new staged enrollment, retain model and evidence on in-flight permits; approved procedure for those permits, not mass reversion of states. Revert only to a compatible binary; no destructive enum/table rollback |
| Completion evidence | Approved lifecycle/authority/cutover, migration rehearsal, role/action table, UI/API/database/audit consistency evidence and controlled site simulation. No customer rollout merely because tests pass |
| Parallelism | UI prototypes/contracts may progress earlier as clearly labeled non-operational artifacts. Live transition implementation/enrollment waits on P3/P4 approval gates; staged substeps ship only as complete vertical slices |

### P6 — Stop Work, revalidation, extension, shift handover, completion and handback

**User outcome:** Changed or unfinished work has an explicit safe next process; responsibility and isolation ownership never disappear during a shift or closure.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Stop cases/controlled resume, expiry and completion-report review/closure exist. Applied isolation blocks closure; formerly Active resume goes to Safety review. Extension entity lacks complete API/UI, no approved handover/pre-start revalidation/handback lifecycle |
| Exact modules | SafetyController/Service, PermitExpiryService, PermitsController report/close/cancel, tasks, PermitExtension/Inspection/Attachment/PermitWorker, role active/stopped/report queues |
| Dependencies / HSE | P5 model, D3-3/5/6/8/9/10, existing plan D5/D6/D8: stop authority, triggers, reissue/extension windows, replacement worker vs transfer, technical isolation release, handback/retention and without-report exception |
| Backend | Stop not gated behind normal readiness; revalidation invalidates only defined evidence and blocks unauthorized restart. Extension not direct end-date edit; identity/version/evidence/timer consistency; linked worker permits coordinated explicitly. Distinguish declared completion from verified handback/administrative closure |
| Database | Additive versioned requests, decisions, evidence references and responsibility/ownership history; reuse existing extension/report structures where valid; immutable prior windows, no overwrite of audit or removal of submitted evidence as incidental cleanup |
| Frontend / roles | Worker Stop/report/request extension and own responsibilities; Supervisor assesses job/time, conducts named handover and verifies approved handback duties; Safety rechecks technical evidence/resume/releases; Admin oversight/closure per adopted procedure; Owner none. Outstanding next person always visible |
| Integrations | Recompute overlaps/SIMOPS after proposed schedule changes; retain LOTO across task/shift and report release; notify affected named people; update QR validity/status; export extension/stop/handback evidence |
| Tests / acceptance | Negative/positive stop/resume; expire during pending extension; two simultaneous handovers; revoked incoming authority; missing isolation release/rescue/briefing; report return/resubmit/exception; no double close, illegal restart or lost evidence; user returns after refresh/back with correct action |
| Rollback / preservation | Retain requests and decisions, suspend new requests if needed; do not revert approved window by data overwrite or reassign permit owners. Handle in-flight work through approved operational recovery |
| Completion evidence | HSE-approved procedures, coherent named responsibility, field simulation for each lifecycle branch, audit/timer/outbox tests, role UI acceptance and evidence-retention decision |
| Parallelism | Detailed design alongside P5, but operational behavior follows adopted model. Preserve current Stop Work while future branches are being built |

### P7 — Complete role journeys and unified frontend quality

**User outcome:** Every relevant person understands current state, their next action, blocker owner and expected result, in Arabic/English on desktop/phone.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Five role workspaces, shared shell/sidebar/theme/status catalog and extensive browser tests exist. Known old banner/README and deployment wording conflict with runtime; new staged journeys remain proposals. Real touchscreen/screen-reader acceptance outstanding |
| Exact modules | wwwroot role pages, shared nav/status/server adapters/i18n/locales, wizard/save state/dialogs/charts, Owner account/commercial screens; root README/maintained entry docs |
| Dependencies / HSE | Existing UI clarity fixes independent; future action labels/ownership depend on P3–P6. Preserve business decisions: named workers, separate permit per worker, company Admin distinct from commercial Owner |
| Backend | Complete scoped DTO/error/allowed-action contracts, consistent pagination/filter/sort/search and versioned writes; identify which legacy browser adapters remain required only for demo. Server cookie/UI selection never grants permission |
| Database | Usually none; any query/index changes driven by actual performance. Preserve browser drafts with explicit user/account/task context; no automatic local-to-DB import of unverified safety records |
| Frontend / roles | Worker assignments->wizard->correction->awaiting activation->active/stopped->report; Supervisor plan/recommend/release/review/supervision/report; Safety recommendation/control/decision/stop/resume; Admin users/sites/types/review/activation/settings/reports/billing; Owner leads->customer->quote->agreement->invoice->payment->setup/profile. Keep responsibilities separate |
| Integrations | No duplicate status shortcuts/queues; authoritative counters, context-preserving links, semantic action labels/RTL placement, no invented summaries; retain zoom/theme controls, AI entry state, signed QR, safe logout/return behavior |
| Tests / acceptance | Every page/asset for each role, EN/AR light/dark desktop/tablet/phone; keyboard/focus/escape/trap and screen-reader labels; real touch; loading/empty/403/404/409/503/retry; stale/cross-tab drafts, slow network/double click; navigable next step without cross-role permission leak |
| Rollback / preservation | Small feature-scoped styles and reusable shell contracts; retain actions/routes or compatible redirects; revert individual UI slice without deleting records/features |
| Completion evidence | Role-screen-action API inventory, before/after screenshots and human usability walkthrough, accessibility findings closed, no hidden feature removal; updated current entry docs with historical notes clearly separated |
| Parallelism | Continuous from P2 and per vertical slice, not a final cosmetic phase after backend completion. Page/role ownership avoids concurrent shared-shell conflicts |

### P8 — Existing feature completion and external integration acceptance

**User outcome:** Existing features form one truthful journey; external success is verified, failures recoverable and commercial actions never grant PTW authority.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Server implementations for safety, meetings, payments/outbox/reports/QR and AI adapters exist; provider tests mostly mocks. Structured D2 evidence and durable attachment transfer incomplete; provider accounts, real delivery/finance/legal acceptance pending |
| Exact modules | SafetyRecords/Controller/Service and suite adapter; Ai/*; PermitQrService; TaskMeetingsController; Email/*; Reports/*; Commercial/*; integration scripts/docs; role notifications/meetings/billing/profile/public forms |
| Dependencies / HSE | Approved evidence/state contracts for PTW-facing integrations; separate provider authorization/accounts and data processing/retention decisions. Single-company deployment/commercial topology must be chosen; no invented multi-tenant SaaS redesign |
| Backend | Complete durable scoped attachment service with allowlisted types/size/content/auth/storage scanning policy; preserve safety-record persistence/verification; idempotent events/webhooks/reconciliation and backoff; accurate notifications/email; signed QR minimal data; AI remains advisory/off until gates satisfied |
| Database | Reuse attachment keys/hash/meta (no file blobs); storage reconciliation/retention audit; strengthen cross-record scope/IDs if design finds gaps. Preserve commercial idempotency/provider refs and invoice/payment history; don't couple subscription state to emergency stop/resume/handback |
| Frontend / roles | File upload progress/retry/retained drafts, protected preview/download; informative meeting/error state; scoped persistent notifications with clear actions; Admin invoice/payment/plan status and Owner reconciliation/commercial reports; Worker/Supervisor/Safety never see financial-owner actions |
| Integrations | Feature matrix below defines each required preservation test. Provider sandbox tests only after account/scenario authorization; do not run integration scripts merely because they exist |
| Tests / acceptance | Upload/download cross-tenant/path/content tests; every safety collection save/refresh/other browser; QR tamper/time/key-rotation procedure; Zoom failure/cancel; mail bounce/retry/dedup/reset; Stripe invalid signature/replay/wrong amount/currency/abandonment/refund/reconcile; subscription lapse safety non-interference; AI gates/disabled/no-call tests |
| Rollback / preservation | Disable new provider initiation via existing safe configuration; preserve received payment/events/outbox and reconcile in-flight external actions; never restore away paid records blindly. Retain files/evidence with DB linkage and secure backups |
| Completion evidence | Real authorized non-production provider scenario receipts, no secrets, negative/failure drill records, full authoritative persistence mapping, Finance/legal acceptance, AI gate dossier if enablement requested; mocked evidence labeled distinctly |
| Parallelism | Separate integration lanes can progress alongside P3–P7 contracts, using local fakes. Live/sandbox calls and AI activation always separate approval; no launch dependency on optional AI being turned on |

### P9 — Whole-product QA, security, performance and accessibility release acceptance

**User outcome:** Complete workflows and failure recovery work across accounts/devices; access and data are protected under realistic load and adverse conditions.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Dated large local suites and security controls exist; no evidence yet of independent pentest, current dependency audit, load/SLO results, complete physical-device/assistive-tech acceptance or hosted CI run |
| Exact modules | tests/SafePermit.Web.Tests, tests/server/root tests, tools/e2e-*, migrations verification, deployment/security config and APIs; proposed reproducible CI pipeline and release evidence index |
| Dependencies / HSE | Accepted feature slices and intended release scope. HSE owns safety scenario expected outcomes, security assessor owns independent findings; engineering test pass cannot approve policy |
| Backend | Threat model, object-level company/site/assignment/owner boundaries, revocation/rate-limit/CSRF/input/output/log review; SQL least privilege, concurrency/retry, timers/outbox/reconciliation multi-instance design before scale-out |
| Database | Migration/restore rehearsals and foreign-key/enum/index invariants; representative anonymized/synthetic data; SQL query/lock profiling, bounded exports/pagination and backup consistency. Never reset Dev for test repeatability |
| Frontend / roles | Actual browser workflows for all roles, server enforcement under forced clicks/direct URLs, API failure and refresh; WCAG-oriented assessment with chosen target/independent checks, real keyboard/screen-reader/touch, bilingual readable actions |
| Integrations | Regression includes every matrix feature and provider-failure stand-ins; separately authorized sandbox receipts. Attack unknown lifecycle/proposed display codes, QR, uploads and payment/webhook boundaries |
| Tests / acceptance | Reproducible full suites + explained skips, dependency/static/dynamic security assessment, penetration findings triaged/remediated, load/failure endurance with agreed concurrency/latency/error budget, job recovery and no duplicate decisions/provider actions |
| Rollback / preservation | Candidate artifacts/release markers and reversible configuration; all destructive tests on isolated data only. Defects trigger rollback/candidate rejection, not weakened assertions or deleted features |
| Completion evidence | Versioned release test matrix/results, independent assessment/waivers with owner/date, per-role UX acceptance, SLO/load evidence and restore proof; no “100% secure” claim |
| Parallelism | Continuous regression/CI while coding; final acceptance gates after all included feature slices. Security/accessibility work starts early rather than waiting for P10 |

### P10 — Staging, deployment operations and production-readiness/site acceptance

**User outcome:** A demonstrably recoverable, monitored service with clear accountable support, maintenance and customer acceptance; staging proves the exact artifact/configuration to deploy.

| Dimension | Delivery boundary |
|---|---|
| Current status / gaps | Deployment templates, config/verify CLI, least-privilege and backup scripts exist. No accepted staging DNS/TLS/SQL/monitoring/offsite restore/provider environment or customer acceptance in current evidence |
| Exact modules | deploy/*, Program/Hardening/ConfigurationCheck/DeploymentChecks, docs/deployment, build/publish/release pipeline, environment secret store and operational runbooks |
| Dependencies / HSE | Hosting/customer/data-residency decisions, owner/operator/on-call, budget/capacity, RPO/RTO/retention; Release B requires P3–P9 applicable approvals and site acceptance. Production change decision separate from roadmap |
| Backend | Pinned reproducible artifact, supported runtime patch review, HTTPS/hosts/trusted proxy/TLS, persistent protected DataProtection keys, stable QR signing/revocation/rotation plan, secrets outside Git, safe health endpoints/log redaction and structured traces |
| Database | Separate Dev/test/staging/production connections/identities; app DML least privilege vs time-limited migration operator; encrypted trusted TLS, offsite protected backup incl. files/keys, timed restore/DR rehearsal. No startup auto-migrate; reviewed deployment manifest per schema |
| Frontend / roles | Public/domain/subpath/assets/CSP/browser checks; real authenticated demo vs industrial labels; role onboarding/recovery; provider redirects, mobile/RTL checks and accessibility on staging; do not expose developer docs, default/test accounts or secrets in production |
| Integrations | Authorized staging SMTP/Zoom/Stripe test accounts, alerting/job health/outbox/payment reconciliation, synthetic checks without hazardous actions; no production money/email/meetings/AI initiation without separate approval |
| Tests / acceptance | External TLS/security headers/proxy/rate limits, release command checks, cold start/restart/key persistence, disabled AI, scheduled backup/restore/offsite recovery, provider outage, SQL loss/retry, expiry/outbox/reconciliation alerts, controlled pilot and customer HSE/operator sign-off |
| Rollback / preservation | Tested compatible previous artifact; stop new enrollment/actions per release plan; retain evidence/paid events; database restore only by separate incident/change decision with post-backup-data accounting. No automatic state rewind of physical work |
| Completion evidence | Environment inventory, migration/change approvals, verify-deployment output plus deeper schema/security checks, signed RPO/RTO drill, tested alarms/on-call playbooks, UAT/site acceptance and explicit go/no-go |
| Parallelism | Provision isolated staging early for A/P8/P9 after authorization. Production activation waits for its full gates; CI/preparation is not deployment approval |

## 4. Dependencies, release branches and critical path

```mermaid
flowchart TD
    B[Baseline 6be8140 + evidence reconciliation] --> P2[P2 Read-only evidence/blocker panel]
    B --> P1[P1 Backup tools + restore rehearsal]
    P1 --> M{Separate Dev migration approval}
    M --> D[S4/S5 installed + actual Admin acceptance]
    B --> P3[P3 D2 HSE packs + contracts]
    B --> P4[P4 Governance + appointment design]
    D --> G[Governance storage / approvals]
    P4 --> G
    G --> S{Separate S6 authorization}
    S --> SH[Non-operational shadow evaluation]
    P3 --> H{Qualified HSE procedure acceptance}
    G --> H
    SH -. observation informs review .-> H
    H --> P5[P5 Approved staged issue / pre-start / start]
    P5 --> P6[P6 Revalidation / extension / handover / handback]
    B --> P7[P7 Role UX vertical slices]
    B --> P8[P8 Feature / provider completion]
    P2 --> P7
    P3 --> P7
    P5 --> P7
    P6 --> P7
    P7 --> P9[P9 QA / security / accessibility / load]
    P8 --> P9
    P6 --> P9
    P1 --> P10[P10 Isolated staging / recovery / monitoring]
    P9 --> ACC[Staging + site acceptance]
    P10 --> ACC
    P2 --> AQA[Release A scoped LEGACY demo QA]
    P7 --> AQA
    P8 --> AQA
    P10 --> AQA
    AQA --> A[Release A: labeled demo, no real work]
    ACC --> GO{Separate commercial production go/no-go}
    GO --> PR[Release B]
```

Dashed S6 observation informs policy review; it cannot approve or enable it. The consolidated roadmap lists S6 after S5, but sequence numbering does not remove its appointment/design/HSE dependencies. P7–P10 support workstreams run continuously, not only after the previous numbered phase finishes.

**Release A critical path:** accurate scope/data-source documentation + P2/readable existing role journeys -> isolated reproducible demo environment/restore -> scoped LEGACY QA/accessibility/security checks -> named demo acceptance. S4/S5 warning must be accurate if deliberately uninstalled; if A claims to demonstrate policy records/readiness as installed, P1 installation/acceptance on the **demo** database is required. No full staged production or real provider activation prerequisite.

**Release B critical path:** P1 rehearsal -> approved S4/S5/governance setup + P3/P4 HSE decisions and appointment competence -> P5 complete issue/pre-start/acknowledgment/start -> P6 condition-change/end-of-work journeys -> full-stack/feature acceptance -> P9 security/performance/accessibility -> P10 recoverable staging + controlled customer/site pilot -> independent go/no-go. Provider/legal acceptance is a parallel critical path for any enabled paid/email/meeting capability. An unresolved critical HSE decision cannot be replaced by an arbitrary schedule estimate.

## 5. Prioritized backlog (not an instruction to implement)

P0 = stop-before-execution/release blocker; P1 = next high-value product or industrial requirement; P2 = supporting completion. “Confirmed gap” does not imply an exploitable vulnerability or an approved replacement policy.

| ID / priority | Classification / confirmed evidence | Next bounded action | Phase / owner / release |
|---|---|---|---|
| B01 P0 | Restore tool drops a pre-existing fixed-name DB; backup hardcodes target/FORMAT/INIT (R10) | Refuse collisions; unique names; validated target/path and non-overwrite; regenerate schema manifest, rehearse only after approval | P1; DBA/engineering; before any rehearsal/application |
| B02 P0-B | No approved D2/issuer/pre-start procedure or competence register | Company HSE decisions/evidence, no engineer-chosen limits or default privileges | P3–P5; qualified HSE/company; B |
| B03 P1 | S4/S5 absent in Dev, actual Admin view acceptance open | P1 plan/approval, observe actual page honestly; do not reset/seed to hide warnings | P1; operator/Admin; conditional A, B |
| B04 P1 | Fragmented blockers/next-step presentation | Read-only P2 panel; prove existing eligibility unchanged | P2; full-stack/product; A/B |
| B05 P1 | Stale browser-only safety banner, old root frontend-only docs and outdated deployment residuals/counts | Correct source/persistence map and maintained entry docs; keep historical reports labeled | P2/P7/P10; product/engineering; A/B |
| B06 P1-B | Mandatory NA lacks rationale; required No cannot be retained through canonical checklist; risk=1 cannot strictly decrease | HSE decide applicability/answer persistence/acceptance; improve explanation without altering predicates beforehand | P3/P7; HSE/full-stack; disclose A, resolve B |
| B07 P1-B | RequiresGasTest unconsumed, type HIGH not tiered, generic checklist | Implement approved applicable gas/fire/rescue/type controls; no universal guessed flags | P3; HSE/full-stack; B |
| B08 P1-B | No complete extension/handover/pre-start/handback journey | Versioned lifecycle contracts and role UIs; no direct date edits/implicit owner transfer | P5/P6; HSE/full-stack; B |
| B09 P1-B | Attachment metadata/entity, no complete Web file transfer service found | Scoped durable upload/download/evidence pipeline with failure recovery | P8/P3; engineering/security; disclose A, B evidence requirement |
| B10 P1-B | Provider readiness is mocked, not real-service acceptance | Authorized SMTP/Stripe test-mode/Zoom scenarios; no live calls now | P8/P10; operator/provider owner; B if enabled |
| B11 P1-B | Tax/currency/refund/customer contract and subscription lapse decisions unresolved | Finance/legal product decisions; retain safety access under lapse; one-company topology explicit | P8; commercial owner/company authority; B sales |
| B12 P1-B | No accepted pentest/load/assistive-device/staging/DR evidence | P9/P10 measured assessments; no blanket assurance from test counts | Security/QA/operations; B, scoped A gates |
| B13 P2 | Deployment check calls role presence “roles and permissions”; doesn't independently prove all permission/grant/schema protections (DeploymentChecks.cs:43) | Add explicit schema fingerprint/reference grants/constraints checks, preserving read-only behavior; don't infer full acceptance from exit 0 | P1/P9/P10; engineering |
| B14 P2 | No repository-hosted GitHub workflow found, tests local | Establish authorized CI with disposable SQL/fakes/artifacts; inspect other CI before duplication | P9; DevOps |
| B15 P2 | CSP permits inline styles, cookies/job schedulers/rate limits have deployment constraints | Threat review/hardening by evidence; multi-instance locking/shared rate policy before scale-out; don't weaken CSP to pass UI | P9/P10; security/operations |
| B16 P2 | AI activation evidence/provider evaluation incomplete; selfhosted adapter stub | Preserve disabled path; complete only selected approved provider/evaluation contract; no requirement to activate for release | P8; AI/HSE/privacy/security |
| B17 P1-B | Isolation CLOSED accepted in current readiness presence check; owner-based release/physical coverage/freshness not a full D2 model | Qualified review of intended technical coverage and active-work semantics; characterize current behavior before approved change | P3/P6; HSE/engineering |

Historical E-15 worker stylesheet and post-S3 defects are fixed and regression-protected; **do not reopen them as unfixed**. Historical E-01 isolation is partially fixed (type opt-in implemented), not wholly unimplemented. Documented old “no email/reconciliation” residuals are superseded by actual outbox/reconciliation code. No new live safety bypass was reproduced by this planning review.

## 6. Feature-to-workflow preservation matrix

| Existing feature | Current inspected capability | Preserve / complete and user-facing proof |
|---|---|---|
| Tasks / individual permits | Named assignments, Safety recommendation, Supervisor release, worker permit per person | Never merge team permits; locked task scope, clear next owner and task/permit counts; multi-worker full journey tests |
| Risk / six types | Deterministic scores, generic checklist and type metadata/isolation opt-in | Approved P3 content and explanatory UI; no low default for missing/unknown; retain manual path |
| AI | Adapters/library/evaluation/signed gates, operational default off; some providers deliberately unimplemented | Keep advisory/no-action boundary, disabled UI/error disclosure; benchmark/holdout/signatures/privacy before separate enablement, fake provider only in normal tests |
| Signed QR | Server-signed link, authoritative verification, safe unknown handling | Stable protected key, minimal public data, expiry/stop/revocation/cycle semantics; scanner test checks exact backend status, no AI/green styling authority |
| Zoom | Server meeting lifecycle, allowed join hosts, host link not exposed | Named task/role access, visible unavailable/retry/cancel, authorized sandbox proof; meeting is not attendance/worker acknowledgment |
| LOTO / gates | Linked create/verify/release + blocker/closure rules | No deletion or reset; approved technical coverage/owner/freshness rules and working deep links; release/stop/closure negative tests |
| SIMOPS | Server records/detection and blocker integration | Schedule/location changes re-evaluated; explain collision/resolution owner; no silent waiver by task membership or future extension |
| Passports / competence | Server records, linked validity and required competency behavior | Verify task/site/type applicability and expiry, link to appointments without equating record to automatic authority |
| Incidents / actions / risk maps / indicators | All ten suite collections already route to server in server mode; incident/action verification paths exist | Correct misleading banner; cross-session/site tests and truthful descriptive dashboards, no fabricated predictive/live sensor claim |
| Stop Work / controlled resume | Persisted cases, explicit HSE decision, review-chain return | Always preserve emergency access; no case-close->Active shortcut; future staged revalidation only after approval |
| Notifications / SMTP | Scoped records/outbox/reset/invoice messages and fakes | Commit->notify consistency, read-state/retry/next action, deliverability/reset/bounce acceptance; no duplicate/exposed recipient data |
| Reports / audit | Company/Owner reports, filters/export authorization, CSV formula safeguards | Retain historical decisions and exceptions; statuses/policy/model versions agree with QR/API; bounded exports and retention/privacy |
| Stripe / payments | Checkout, signed webhooks, idempotency and reconciliation | No paid state from redirect; wrong amount/currency/replay/retry tests and authorized sandbox evidence, real-money enablement separate |
| Billing / subscriptions | Quote/agreement/invoice/payment and company/Owner boundaries | Commercial expiry never silently authorizes or disables emergency safety duties; approved lapse/finance/legal behavior with distinct UI |
| Accounts / profiles / preferences | Identity/server role checks, first-login password change, recovery, shared language/theme | Preserve account IDs/security; accessible own-role navigation, no Company Admin->Owner privilege expansion; persistent key/recovery acceptance |
| Visual system / zoom | Existing shared fonts/tokens/sidebar/buttons/dialogs/theme and zoom controls | Scope CSS, EN/AR LTR/RTL, reduced motion, browser/page zoom usability, no feature removal to simplify layouts |

## 7. Common Definition of Done (every implemented vertical slice)

1. Named user outcome and owner; approved design/decisions cited. A database-only implementation cannot close a workflow ticket.
2. Backend authorization, company/site/assignment ownership, concurrency/idempotency and current evidence checks; no client-only role/status authority. Unknowns/errors fail closed; existing LEGACY eligibility characterized before change.
3. Reviewed additive schema/model/SQL consistency where needed, migration/restore rehearsal and data-preservation plan; no secrets, default real accounts or guessed safety reference seeds. Actual adopted status vocabulary/constraints consistent across layers.
4. Relevant Worker/Supervisor/Safety/Admin/Owner screens and notifications show current state, blocker owner, next action and consequence; not-applicable roles explicitly denied. No duplicate nav/actions or broken return paths.
5. EN/AR, RTL/LTR, light/dark, desktop/tablet/phone, keyboard/focus/labels/real touch where affected; loading/empty/error/retry/stale and refresh/back/forward are accepted, not just a screenshot of the happy path.
6. Unit/service + isolated SQL/API + real-browser journey + regression tests for affected features. Security negatives and race/provider failure tests meaningful; skips explained. No live provider calls unless separately authorized.
7. Audit/history/outbox/reports/signed QR reflect authoritative committed state; preserve prior decisions/files/financial events. Evidence of physical verification is attributable, not fabricated by software.
8. Release notes, runbook, feature inventory and dated evidence agree with actual code/database/environment; secret-redacted logs, screenshots, SQL hashes and remaining limits linked. FeatureSurface/WorkspaceAsset/lifecycle protections remain.
9. Compatible rollback verified and owner accepts residual risks; qualified HSE signs any safety-policy/field acceptance; finance/security/operations approvals where applicable. Commit/worktree/release artifact recorded; push/deploy is a separate action.

Test execution plan: retain backend suites under `tests/SafePermit.Web.Tests`, browser suites `tests/server/*.test.cjs`, historical frontend suites and `tools/e2e-{tasks,permits,server-mode}.cjs`; re-run appropriate targeted suites per slice, full suites for release candidates. Baseline counts are comparison evidence, not fixed counts to game. New UI uses local/fake providers and disposable DB names guarded against Dev/production. Security/load tests need an agreed target, data, constraints and stopping rules; never run destructive/load tests against Dev by default.

## 8. External decisions and sign-off owners

| Decision gate | Accountable evidence / owner | Blocks |
|---|---|---|
| Company jurisdiction/industry and adopted standards | Qualified company HSE + designated company authority, source editions/applicability | P3/P4/P5 and B; no compliance assumption |
| Six type packs + mixed work + risk/NA semantics | Qualified technical/HSE reviewers and company procedure authority | D2 operational adoption, accurate pre-start tests |
| Issuer/appointer/independence/deputy/competence | Named company authority, HSE and technical competence evidence | P4 S6 candidate evaluation, P5 start privileges |
| Validity/revalidation/stop/resume/handover/handback | HSE + operations, named-worker scope and isolation owner responsibilities | P5/P6; no engineer-selected durations/limits |
| Dev migration / staging provisioning | Data owner + operator/change approval, rehearsal and restore evidence | Actual P1 application/P10 environment actions |
| SMTP / Zoom / Stripe | Account owner, minimal-scope secrets through approved store, exact authorized sandbox scenarios and privacy agreements | Corresponding enabled B functionality, not permission for live calls now |
| AI activation | Existing signed HSE/security evidence, curated content/holdout/benchmark, data/provider approval | Operational AI only; manual product can release with AI off |
| Finance/legal/lapse/topology | Product commercial owner + finance/legal/customer authority | Commercial sale/payment/refund/subscription policy, any central-owner/multiple-installation service expansion |
| Security/accessibility/performance targets | Security assessor + product/customer + operations | Measurable P9 acceptance, B go/no-go |
| RPO/RTO/support/site pilot | Operator/service owner + customer HSE/site authority | P10 recovery/monitoring/UAT and industrial launch |

No dates or effort estimates are commitments until these owners, scope and team capacity are assigned. Track work in bounded vertical slices with dependencies; do not use a percentage-complete score unsupported by evidence.

## 9. Release checklists

### Release A — explicitly non-operational demo

- [ ] Choose and freeze the exact demo scope/commit, implemented LEGACY vs labeled future concepts; no fake active authorization from staged/unknown statuses.
- [ ] Separate reproducible demo database/accounts/site data, no real personal/financial/secrets; safe reset operates only on its explicitly disposable target.
- [ ] Correct source-of-data/storage notices, current architecture/start instructions and known unavailable provider/AI/file/staged features; preserve all feature destinations.
- [ ] Complete core user journeys for all five roles, including negative/correction/reject/stop/resume/report/closure and Owner commercial mock flow, with understandable next actions.
- [ ] P2 panel accepted; risk/checklist limitations visibly disclosed rather than forcing misleading Yes/score selections.
- [ ] Missing S4/S5 accurately diagnosed, or exact demo installation accepted after rehearsal if claimed installed; no forced Dev migration.
- [ ] Full selected candidate suites pass with explained skips; role/site/Owner denial, signed QR, keyboard/RTL/phone/theme/zoom, API failures and no broken assets verified.
- [ ] AI operationally off; provider mocks/sinks clearly named; no real payment/email/meeting initiation from demonstration controls.
- [ ] Accepted isolated hosting/TLS/security baseline, reproducible artifact, backup/restore and demo incident instructions; avoid public exposure of developer/admin secrets/docs.
- [ ] Named demo owner signs scope/disclosures/test evidence. No industrial deployment or regulatory claim.

### Release B — industrial/commercial go/no-go

- [ ] All applicable A quality gates plus actual production-bound artifact/environment acceptance, not copied demo sign-off.
- [ ] Customer/site-specific HSE jurisdiction/procedure, six applicable packs and combined-work controls, competent appointed issuers/verifiers and separation-of-duties/coverage signed.
- [ ] P5/P6 entire adopted workflow accepted in real user-facing journeys, including briefing, pre-start/start, changed conditions, extensions/handover and end-of-work/LOTO handback; safe legacy cutover agreed.
- [ ] User accounts/permit/evidence/audit/finance data preserved; approved schema/permissions/constraint fingerprints and rehearsed migrations; no unintended grants.
- [ ] File storage/access/content checks/retention and restored evidence linkage accepted; privacy/data residency, finance/tax/currency/refund and subscription-lapse rules resolved.
- [ ] Enabled SMTP/Zoom/Stripe integrations have separately authorized account-specific evidence, failure/reconciliation tests and support ownership. Live money/provider enablement has a separate change approval.
- [ ] AI remains off unless **all** existing activation gates plus current content/provider/data approvals passed; it never becomes a safety decision-maker.
- [ ] Independent security/dependency review and remediation, agreed performance/endurance targets, assistive-tech/touch/EN/AR usability and full regression accepted; critical findings resolved before rollout.
- [ ] Trusted TLS/proxy/SQL identity, persistent DataProtection/QR key recovery, secret management/rotation, monitoring/alerts for expiry/outbox/reconciliation/DB/5xx, on-call/escalation and incident response demonstrated.
- [ ] Protected offsite DB/files/keys backups; measured restore/RPO/RTO and rollback drills; no destructive fixed-name recovery script or unaccounted post-backup data loss.
- [ ] Controlled pilot at the actual site with qualified HSE/customer/operators, documented training, support and stop/go criteria; formal release authority signs go/no-go. No checkbox substitutes for field acceptance.

## 10. Exact next executable ticket

**Recommend P2-A: “Read-only Permit Safety Evidence and Blocker Panel for existing LEGACY permits.”** It can provide immediate user value without awaiting Dev migrations or selecting a new safety policy. This roadmap is the reviewable proposal; start only after the user authorizes implementation.

Bounded scope:

1. Inventory/reuse existing `SafetyReview` and permit DTO facts; agree minimal read-only response and role-specific existing destinations. Write no readiness/approval/evidence rows and call no provider.
2. Add a scoped shared presentation in the existing role permit-details pages: current status/window, evidence state, blocker and responsible role, next permitted existing action. Company Admin and commercial Owner remain distinct. Preserve all current action handlers and backend predicates.
3. Correct the stale server-storage notice using the actual adapter boundary; do not rewrite the ten server-backed safety collections. Mark unavailable/not assessed honestly; no new “safe” determination from absent gates.
4. Targeted tests: same permit eligibility before/after, zero-write GET, authorized vs foreign/site/Owner access, closed/pending/missing isolation, expired competence, stop/SIMOPS, unknown status, errors/stale response, refresh/context, EN/AR/theme/keyboard/phone and every deep link. Retain legacy action/layout tests.
5. Deliver API/route/UI inventory, screenshots and targeted/full regression scope, known limits and a separate local commit **only if requested in the implementation task**. No S6, Dev migration, D3 state/grant, AI/provider activation, push or deployment.

In parallel, prepare—but do not execute—the **P1-A backup/restore tool safety correction and reviewed rehearsal plan**, because the existing scripts must not be used unchanged. Continue the P3 HSE review workshop with matrix 14. Do not build another policy table or automatically start S6 ahead of this visible product improvement.
