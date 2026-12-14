# D3: Feature inventory and feature-to-workflow traceability matrix

Built from the code, the database schema and the test suites at commit base `343f6ee`. **Rule for the whole redesign: nothing in this inventory is deleted, disabled, hidden, replaced by a placeholder or downgraded. Every endpoint, page and table listed here is protected by an automated guard (`FeatureSurfaceTests`) so a removal or rename fails the build, and each phase must keep every row at "Preserved".**

Columns: Feature | Current function | Current location | New workflow stage | Required integration changes | Regression tests | Preservation status. Stage numbers are those of `01-lifecycle-and-authorization-model.md` (1 approved, 2 issued, 3 pre-start, 4 start authorisation, 5 started, 6 completion and handback, 7 closure; P = permit preparation and review before stage 1; T = task planning before the permit).

## A. Planning and preparation

| Feature | Current function | Current location | New stage | Required integration changes | Regression tests | Status |
|---|---|---|---|---|---|---|
| Task management and worker assignments | Supervisor plans a job, names workers, schedule, hazards; Safety Officer recommends; Supervisor releases; workers see released tasks | `Controllers/TasksController.cs`; pages `supervisor/assignments`, `worker/tasks`; entities `WorkTask`, `TaskWorker`, `TaskHazard`, `TaskRecommendation` | T | none for D3; the named workers become the acknowledgement list at stage 3 (`permit_workers`, unused) | `TasksTests`, `ui-supervisor`, `ui-worker`, `ui-worker-layout` | Preserved |
| Hazard and control suggestions by AI | Advisory suggestions on the worker's risk page; validator rejects clearance wording and risk-level claims; fail-closed; disabled by default | `Ai/*`, `api/ai`, risk page card; offline tools (`--ai-smoke`, benchmark, activation check) | P (risk assessment input) | none: stays advisory, stays off until the signed activation policy is satisfied; never feeds an issue, verification or authorisation decision | `Ai*Tests` (about 300), `ui-ai-suggestions` | Preserved; remains disabled |
| Risk assessment and risk management | Initial and residual ratings per hazard, 5x5 matrix, residual limit, risk register, zones, indicators, live risk map | `PermitService.RiskAcceptable`, `RiskAssessments`, `RiskMatrix*`, `SafetyRecordsController` (`risks`, `zones`, `indicators`), safety pages `risk-overview`, `risk-command-center` | P, and re-checked at 2 to 4 | at issue and start authorisation re-check residual risk and the unreviewed high-residual blocker; condition-change action triggers reassessment (E-11) | `PermitsTests` (risk rules, high residual), `ui-admin-safety` | Preserved |
| Permit preparation wizard | Details, worker hazards, ten-item checklist, submit | `PermitsController` Create/Details/Risk/Checklist; `worker/create-permit/*` | P | D2 adds work-type checklists; no change to D3 | `PermitsTests`, legacy wizard tests | Preserved |
| Safety checklists | Ten-item permit checklist; per-item required/optional | `PermitConfiguration.Checklist`, `checklist_templates*`, `permit_checklist_responses` | P; **pre-start checklist** is new at 3 | reuse `checklist_templates` with a kind, or `inspections`; the permit checklist is untouched | `PermitsTests` | Preserved |
| Safety inspections | Schema only: `inspections`, `inspection_findings`; no API or page | entities `Inspection`, `InspectionFinding` | 3 (pre-start) and 5 (active check-ins) | **connect**: pre-start and active-check inspections use these tables (type `PRESTART`, `ACTIVE_CHECK`) | new tests (acceptance list) | Disconnected today; to be integrated, not removed |

## B. Review and authorisation

| Feature | Current function | Current location | New stage | Required integration changes | Regression tests | Status |
|---|---|---|---|---|---|---|
| Permit approvals and review cycles | Supervisor, Safety, Admin steps; return, reject; immutable snapshots | `PermitsController.Decide`, `permit_approvals`, `permit_review_cycles`, `permit_revisions`; pages `*/review-permit`, `*/review-queue`, `admin/pending-permits` | 1 | result status `APPROVED` keeps its name; tiering of the final step is D3-4 | `PermitsTests` (chain, roles, self-review, concurrency) | Preserved |
| Audit trail | `audit_logs` rows for every action, shown on permit details and in audit reports | `AuditWriter*`, `admin/reports-audit` | every stage | new actions listed in 01 section 7; each transition is audited with from and to status | `PermitsTests` audit asserts, `HardeningTests` | Preserved |
| Gates (safety evidence) | Named evidence verified by the Safety Officer; unverified gates block approval and activation | `SafetyController` gates, `permit_safety_gates` | 3 (gas test and similar become mandatory per type, D2) | blockers re-evaluated at issue, start authorisation and start | `PermitsTests` | Preserved |
| LOTO and isolation management | Isolation records, verification, release; applied isolations block closure; flag per work type | `SafetyController` isolations, `permit_isolations`, `requires_isolation` | 3 (verified before start) and 6 (released by owner) | start authorisation requires verified isolation where required; handback requires release | `PermitsTests`, `PermitsTests.WorkflowRules` | Preserved |
| SIMOPS conflict detection | Overlapping live permits in one area need review before approval and activation | `SafetyService.OverlappingPairs`, `SafetyRecordsController` conflicts/scan, `simops_conflicts`, pages `safety/*` | 1, 2, 4, 5 | add `ISSUED`, `PRESTART_VERIFIED`, `READY_TO_START` to the live statuses; re-scan at each | `PermitsTests` (two live permits) | Preserved |
| Safety passports (competency) | Verified, in-date passports linked to a permit; block when invalid | `SafetyRecordsController` passports, `permit_passports` | 3 (competence check for named workers) | start authorisation re-checks validity at the start time | `PermitsTests` (passport) | Preserved |
| Stop Work Authority and controlled resume | Case, suspension, evidence, resume request, Safety decision; blocks approval, activation, closure | `SafetyController`; pages `safety/controlled-resume`, `admin/resume-permit` | 2 to 5 | stop allowed from the new states; resume returns to re-verification (D3-5); stop by named workers (D3-6) | `PermitsTests` (stop, resume, concurrency) | Preserved (resume target changes only under the staged model) |

## C. Execution and closure

| Feature | Current function | Current location | New stage | Required integration changes | Regression tests | Status |
|---|---|---|---|---|---|---|
| Activation | Admin sets `ACTIVE`, issue and start in one act | `PermitsController.Activate`, page `admin/active-permits` | 2 to 5 | **legacy model keeps it exactly**; staged model replaces it with issue, verify, authorise, start | `PermitsTests` (approval is not activation) | Preserved under LEGACY |
| Active supervision | List of active permits for the supervisor | `supervisor/active-supervision` | 5 | gains check-ins, conditions-changed, pre-start queue | `ui-supervisor` | Preserved |
| Expiry job | Marks overdue approved, active, stopped permits expired, audited as system | `PermitExpiryService` | 2 to 5 | include new statuses; expiry of `ACTIVE` raises "make safe" notification | `PermitsTests` (expiry) | Preserved |
| Permit extensions | Schema only (`permit_extensions`); no API | entity `PermitExtension` | 5 | **connect** per section 6 of 01 | new tests | Disconnected today; to be integrated |
| Completion report and closure | Worker report, Supervisor acknowledges, Admin closes | `PermitsController` report/close | 6 and 7 | add handback verification before closure; closer per D3-1 | `PermitsTests` (report, closure) | Preserved |
| Incidents and corrective actions | Incidents and near misses (auto-opened from a report), corrective actions and verification | `SafetyRecordsController` incidents/actions, `incidents`, `corrective_actions*` | 5, 6 | none; handback failure may open an action | `PermitsTests` | Preserved |

## D. Verification, communication and notifications

| Feature | Current function | Current location | New stage | Required integration changes | Regression tests | Status |
|---|---|---|---|---|---|---|
| Signed QR verification | HMAC-signed code; public page shows number, status, window, area; `authorized` only when `ACTIVE` within the window; same answer for forged or unknown | `Permits/PermitQr.cs`, `api/verify/permit`, `permit-verify` page | 2 to 5 | show "issued, not started" for new states; `authorized` stays true only for `ACTIVE`; suspension and stop show not authorised; signing untouched | `PermitQrTests` | Preserved; signature unchanged |
| Zoom meetings | Supervisor creates one meeting per released task; named workers see the join link; no host link exposed; provider mocked in tests | `Controllers/TaskMeetingsController.cs`, `api/tasks/{id}/meeting` | T, and 3 (briefing) | offer the meeting link from the briefing screen; **a meeting is never proof of attendance or authorisation**: acknowledgements are recorded separately | `PermitsTests.Meetings`, `meetings.test.cjs`, `GatewayTests` | Preserved |
| Email notifications | Outbox, dispatcher, SMTP, per-event templates, user-controlled alert settings | `Email/*`, `email_outbox`, `EmailDispatchService`, `api/admin/email` | every stage | add the events in 01 section 7; templates say "may start only after authorisation" | `EmailTests`, `PermitsTests.Emails`, `SmtpSenderTests` | Preserved |
| In-app notifications | **Derived in the browser** from permit and task records (`worker-updates.js`); the server `notifications` table is unused | `shared/js/worker-updates.js`, role notification pages | every stage | add labels for the new statuses; optionally connect the server table later (not required) | `lists-reviews-notifications.test.cjs` | Preserved; server table disconnected |
| Notification and expiry settings | Administrators choose alert types and expiry alert time | `api/settings`, `admin/settings` | 2 to 5 | add pre-start overdue and validity alerts | `PermitTypesAndSettingsTests` | Preserved |

## E. Reporting, administration and platform

| Feature | Current function | Current location | New stage | Required integration changes | Regression tests | Status |
|---|---|---|---|---|---|---|
| Reports, dashboards and analytics | Permit counts by status, approvals, active by site, exports, role dashboards | `Reports/*`, `api/admin/reports`, `api/owner/reports`, `shared/js/reports.js` | all | add new statuses to counts and to the client status lists; legacy permits keep their statuses | `ReportsTests`, `reports.test.cjs`, `CommercialTests.Reports` | Preserved |
| User management and RBAC | Users, roles, site scope, permissions; Platform Owner hidden from employee lists | `UsersController`, `Security/Access.cs`, `roles`, `permissions` | all | new permissions (`permit.issue`, `permit.authorize.start`, `prestart.verify`) are **added, not substituted**; existing grants unchanged; none granted by default under LEGACY | `UsersAndPagesTests`, `AuthTests` | Preserved |
| Sites, areas, permit types | Company structure and work types | `SitesController`, `PermitTypesController`, pages `admin/sites-areas`, `admin/permit-types` | all | D2 adds work-type controls | `SitesTests`, `PermitTypesAndSettingsTests` | Preserved |
| Contact messages | Public form to Admin inbox | `ContactController`, `admin/messages` | none | none | `PermitsTests` (contact) | Preserved |
| Authentication | Cookie sign-in, lockout, first login, password recovery | `AuthController`, `PasswordRecoveryController` | none | none | `AuthTests`, `password-recovery.test.cjs` | Preserved |
| Arabic RTL and English LTR, themes | Language and theme on every page | `shared/js/i18n.js`, `theme.js`, CSS | all new screens | every new screen ships both languages and passes the layout and asset guards | `ui-*` tests, `ui-worker-layout`, legacy suite | Preserved |
| Platform Owner dashboard | Commercial workspace | `wwwroot/platform-owner/*`, `api/owner` | none (isolated) | none: no stage references it | `CommercialTests`, `ui-owner-commercial` | Preserved |
| Subscriptions, invoices, Stripe | Quotes, agreements, invoices, checkout, webhook, reconciliation | `Commercial/*`, `api/billing`, `api/payments/stripe/webhook`, `PaymentReconciliationService` | none (isolated) | none: billing status is never read by any permit transition; policy in the first audit F section 6 | `CommercialTests*`, `GatewayTests`, `payment-*` tests | Preserved |
| Platform hardening | CSP, rate limits, redaction, configuration check, deployment checks | `Security/*`, `Cli/DeploymentChecks.cs` | none | none | `HardeningTests`, `csp.test.cjs` | Preserved |
| Public site | Landing, pricing, demo request, permit verify, resources | `wwwroot/landing`, `pricing`, `request-demo`, `resources`, `permit-verify` | none | none | `ui-smoke`, legacy tests | Preserved |
| Installer and offline AI tooling | First admin, platform owner, permit types seeding; AI benchmark, smoke, activation check | `Cli/*`, `Ai/*` commands, `tools/` | none | none | `AiCommandStartupTests`, deployment tests | Preserved |

## F. Disconnected schema (to integrate, not remove)

| Table or entity | Today | Proposed use in D3 |
|---|---|---|
| `permit_workers` (briefing acknowledged, time, review cycle, attendance, assigned role) | unused | the per-worker briefing acknowledgement and attendance of stage 3; the performing authority at stage 5 |
| `permit_status_transitions` (from, to) | unused: a reference table of allowed status pairs, not a history | optionally seeded from `PermitLifecycle` per lifecycle model (needs an additive model column); the code model stays authoritative |
| `inspections`, `inspection_findings` | unused | pre-start verification and active check-ins |
| `permit_extensions` | unused | extension requests and decisions |
| `attachments` (links to isolation, gate, stop-work, permit, inspection...) | unused | evidence files (photos, certificates), with retention rules D3-9 |
| `notifications` | unused (in-app list is browser-derived) | optional server-side in-app notices |
| `contractors` | unused | contractor workers on permits (later) |
| `hazard_categories` | unused | hazard grouping for D2 |
| `sessions` | unused | no change |

## G. Intentional behavioural differences (all behind the staged model; none under LEGACY)

1. Approved no longer implies activatable by an Admin; issue, pre-start and authorisation come first.
2. `ACTIVE` means work in progress, recorded by the performing authority.
3. Resume after stop work returns to re-verification rather than directly to activation.
4. SYSTEM_ADMIN and ORG_ADMIN lose no existing power under LEGACY; under STAGED they hold issue and start permissions only by explicit grant.
