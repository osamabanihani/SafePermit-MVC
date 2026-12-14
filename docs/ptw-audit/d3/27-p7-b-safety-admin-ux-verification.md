# P7-B — Safety Officer and Company Admin UX verification

2026-11-09–2026-11-10, Asia/Amman. Baseline `a4d2318`. This audit was recorded **before operational UI edits**. Actual ASP.NET Core/SQL Server code and current browser pages take precedence over the historical frontend-only PRODUCT.md/AGENTS architecture descriptions. No documentation drift repair is included.

## Audit: current screens, ownership and authoritative boundaries

| Screen / responsibility | Authoritative source / permission boundary | Next actor / existing destination |
|---|---|---|
| Safety `review-queue/`, task hazard recommendation | `GET /api/tasks?queue=safety`; recommendation/return in `Controllers/TasksController.cs`; current Safety role, company/site access and task stage enforced server-side | Recommend → assigned Supervisor releases; return → Supervisor revises/resubmits; this is not permit approval |
| Safety `review-queue/`, `review-permit/`, `permit-details/`, `risk-overview/`, history | `/api/permits`, `/{id}`, `/{id}/decision`; `PermitsController.MayDecideAsync`, Safety review permission, current stage/version and site constraints | Pending Safety → Admin review on approval, Worker on correction; rejected record is history |
| P2 evidence on Safety/Admin detail/review | `GET /api/permits/{id}/safety-evidence`, existing read-only coherent projection, company/site/assignment access; no owner access or inferred clearance | Links to the current workspace's recorded evidence, never a start authorization |
| Safety command center: gates, LOTO, SIMOPS, passports, incidents/actions, risk records | `SafetyController` `/api/safety/review`, `/gates`, `/isolations`, `/stop-work`; `SafetyRecordsController` `/api/safety/records/{kind}`, conflicts scan and action/incident verification endpoints | Existing SafetyManage/site checks and distinct resume decision permission; a role label does not certify specialist competency |
| Safety `controlled-resume/` | `/api/safety/resume/request`, `/resume/decide`, actual stop cases/review; `SafetyController` existing scope/permission/transaction gates | Open stop → resolve evidence; request → explicit HSE decision; formerly Active resumes to Pending Safety Review, never directly Active |
| Admin `pending-permits/`, `review-permit/` | Current `/api/permits` projection and `/{id}/decision`; company-wide Admin plus PermitApproveAdmin | Approval produces Approved; separate activation checks/action, not permission inferred from a badge |
| Admin `active-permits/` and existing `status=approved/stopped` views | Canonical permit list/details, safety review, `/activate`, `/close`, `/cancel`; unchanged `PermitsController` and `PermitService` gates | Approved → separate Admin activation; Active → closure review; stopped remains subject to HSE resume; terminal records remain history |
| Final work reports / closure | Persisted latest report, `/{id}/report` / `/report/review`; Worker submit, assigned Supervisor acknowledgment; Admin close permission/note/current stop/isolation checks and explicit no-report exception | Missing/returned report → Worker; submitted → Supervisor; acknowledged → Admin closure review, not automatically clear to close |
| Admin users/sites/types/settings/messages | Existing Users/Sites/PermitTypes/Settings/Contact APIs, company-wide management policies | Existing management pages retained; no new organization/role workflow |
| Admin reports/audit and read-only PTW readiness | ReportsControllers, `/api/admin/reports/*`; `/api/ptw-readiness` SettingsAdmin, no-store actual infrastructure reads | Read-only reports/history/readiness. Missing S4/S5 remains unavailable; no migration/activation control added |

## Confirmed initial gaps

1. `shared/js/task-hazards.js:mountSafetyQueue` hides a failed task read like an empty queue; it does not inspect `api.readError` or offer reload. Task and permit reviews need clearly separated navigation on the same page.
2. Its per-button `run` disables only the clicked button, with no shared card pending guard: Recommend/Return can overlap, and synthetic repeated dispatch can enter twice. A comment label is a sibling without a `for`/contained control. Re-rendering can erase inputs; failures need retained inputs, explicit feedback and refresh for uncertain outcomes.
3. `admin/active-permits/active-permits.js:refresh` reports initial failure as raw English text without retry, leaves prior `entries`/summary state available, and later filtering can redraw stale cached cards. This is a presentation fail-closed defect, not a backend authorization bypass.
4. Admin's acknowledged report text says “ready to close”; missing report text omits the supported recorded exception. Both overstate the unchanged closure rules. There is no direct final-report/closure worklist, although the action/forms already exist.
5. Admin activation checks show useful actual conditions but action affordances can remain available during pending/failed checks; list/detail status conflicts should request refresh. Shared guidance currently explains Worker/Supervisor only, so Safety/Admin lack consistent next-actor context and useful decision/evidence anchors.
6. Admin filtered view headings are initialized once while language updates mainly recheck readiness; refresh/list errors need explicit localized recoverability. Pending/returned/rejected/activation/closure must remain separate responsibilities.
7. Safety controlled resume already has a sound staged worklist and pending guard, but a worklist read failure asks for manual ID input without a direct retry. English “demo/local” copy is misleading in server mode. Missing/unknown evidence must remain unavailable, not clear.
8. Existing P2 panel, core review confirmation/validation, generic safety command-center actions, readiness, management and commercial modules already exist. Improve their contextual reachability; do not replace these modules or invent new policy/evidence.

These are frontend clarity/recovery/interaction findings from the actual source, to be checked in guarded synthetic browsers. No backend safety/authorization defect is asserted by this audit. An Expired report can exist while the current close endpoint permits Active only; this policy boundary is documented, not changed.

## Delivery evidence

The implemented changes, screenshot matrix and exact source inventory follow. The final acceptance ledger is distinct from the stopped preliminary attempts; no stopped attempt is certified as a pass.

## Implemented improvements and responsibility map

- Safety review queue separates **task recommendations** from **individual permit reviews** with native in-page links. The badge combines these actual queues, and hides an unavailable count. Returned tasks remain with their Supervisor until resubmission; no extra Safety stage is invented.
- Recommendation/return has one shared pending guard per task, associated comment labels, in-memory retained inputs, explicit outcome/next actor, an unavailable-read state and refresh/retry. A 403/404/409/503 or unconfirmed write is never announced as a successful decision.
- Safety/Admin permit details and reviews reuse P7 guidance and P2 evidence. The next-step link reaches the real decision section by keyboard. Unknown/future or conflicting raw/display states have no permissive navigation. Review inputs stay unchanged after refusal; refresh reads the canonical state before retrying. All rationale/confirmation/current-stage checks remain.
- Admin **Final reports & closure** is a filtered view of the existing Permit Control route, not another closure endpoint. It shows submitted, returned and acknowledged reports with existing report details. Acknowledgment explicitly leaves the other closure checks outstanding. The current missing-report exception is retained and remains an explicit audited choice. Expired reports are visible but have no Close action under current policy.
- Admin Approved checks initially disable Activate, then use current canonical status, evidence, chronology, validity and integrated blockers. The actual activation rereads and writes through the existing API. Approval remains distinct from activation. Conflict/unavailable snapshots cannot enable activation.
- Permit Control has a real refresh/retry, removes stale cards on a failed read, and cannot resurrect actions through filtering. Contextual `q` links now locate the intended permit. Closure/cancellation notes and explicit exception selections survive list refresh and live language changes. Known refusals and uncertain transport outcomes require refresh before another mutation.
- Controlled Resume exposes a direct stopped-list refresh and actionable reasons why request/decision is unavailable. An open stop case prevents a known-ineligible request; a pending request is required for a decision. Server mode no longer describes server persistence as local storage. Request, HSE decision, checks, evidence and recorded history still use the existing services. Approving formerly Active work returns to Pending Safety Review.
- Scoped additions use existing fonts, tokens, buttons, focus and shell, with wrapped phone controls and EN/AR copy. Safety queue placeholder contrast was corrected to the existing readable text-soft token. Pinned identity was retained.

### Operational journeys

| Actor | Existing work / action | After the action |
|---|---|---|
| Safety | Recommend planned task hazards | Supervisor must explicitly release the task; workers cannot act on recommendation alone |
| Safety | Return planned task | Assigned Supervisor revises and resubmits; it does not remain a fictitious actionable Safety queue entry |
| Safety | Review an individual permit; approve / return / reject | Admin pending review / Worker correction through same sequence / retained rejection history |
| Safety | Review P2 linked gates, isolation, SIMOPS, passport, stop evidence | Existing command-center destination; missing evidence stays missing, role alone does not certify competence |
| Safety | Close stop case, request and decide controlled resume | Closing a case is not restart; formerly Active approval returns to Safety review |
| Admin | Final permit decision | Approved awaits distinct activation checks; approval does not start work |
| Admin | Current activation checks and explicit Activate | Existing authenticated API checks current version, status, dates and safety evidence before Active |
| Admin | Final report/closure worklist | Worker files report, assigned Supervisor acknowledges, Admin reviews all closure conditions and records the existing note/exception |
| Admin | Management, reports, read-only readiness | Existing pages/APIs retained. No new control for S4/S5 migration, policy approval, issuer/start authority or lifecycle mode |
| Platform Owner | Commercial workspace | No operational permit access added; company authorization boundaries are unchanged |

## Verification method and preliminary failure history

The before capture used an isolated `SafePermit_T_*` harness and eight EN/light desktop / AR/dark phone surfaces. An initial capture used a nonexistent Safety `#permitStatusLayers`; it was corrected to the actual Safety `#permitStatus` and recaptured. This was an evidence-selector error, not a product failure.

Targeted-01/02 exposed test selectors that expected a serialized DOM element and used the wrong readiness attribute / fragment-only href. The browser helper returns serializable values; readiness uses `data-readiness=<permit>` with `data-state=blocked|ready`, and existing context handling expands URLs. Assertions now inspect boolean presence, actual state and fragment suffix, without dropping checks. Targeted-03 passed all 30 tests (four existing/new browser suites), zero failures/cancellations/skips.

Targeted-04 additionally exercised the historical Phase 3 suite. Two assertions caught lost contextual error prefixes; the UI retained the detailed new message and restored its action-context prefix. One assertion attempted to click an open-stop request that P7-B now correctly disables beforehand; that assertion was updated to require disabled state, explanatory text, unchanged Stopped persistence and retained rationale. The underlying service blocker assertions remain. No test was skipped or deleted.

Post-correction targeted results and the final full-run ledger are recorded separately below.

## Accessibility and design review boundaries

Real Chromium checks exercise native keyboard activation, review focus/dialog behavior through existing regressions, EN/LTR and AR/RTL, light/dark, widths 390/768/1440, no document overflow, no runtime exceptions or CSP violations on the targeted paths. This does not establish screen-reader certification, physical touch-device behavior, all operating systems/browsers, or industrial site usability acceptance.

One mechanical Impeccable detector pass on the 17 changed application files reported 145 findings: 102 undersized UI, 25 tiny text, four palette, four side-accent, three loader-dot, three marquee, three dash and one placeholder-contrast warning. The inherited shared loader/AI/animation typography and palette are outside this scoped workflow change; no suppressions were added and no inherited warning is declared fixed. The specific Safety queue placeholder contrast was corrected within scope using the existing text-soft token. New scoped controls keep native semantics, visible focus and readable type. The existing P2/P7 identity is intentional.

## Safety, preservation and remaining limits

No C#, database model, migration, permission grant, provider configuration, operational AI switch or lifecycle policy was edited. All actual SQL changes performed by acceptance belong only to the existing guarded synthetic test fixtures and their teardown. SafePermit_Dev, existing accounts/records, user Web host, SQL services/certificates and infrastructure are outside execution. No backup/restore, G1, Dev migration, live email/AI/Zoom/Stripe, push or deployment is authorized by this work.

P1-B remains NO-GO. Unapproved D2/HSE/S6/D3 issuance/pre-start/start policies remain unimplemented. Expired-report closure is still a policy/design question because the current endpoint only closes Active permits. The 25 inherited skipped tests remain visible test debt, never passes. Live delivery, settlement, operational AI and qualified HSE acceptance are not established by mocked integration tests.

Rollback is a source-only revert of the P7-B commit; no schema Down/reset, data deletion, account change, localStorage clear or infrastructure change is required. Existing records and integrations remain compatible.

### Keyboard defect confirmed and corrected

Targeted-05 added a stronger native-fragment focus assertion. It confirmed that the existing context decorator added `returnTo` to new same-document journey anchors, causing full navigation and losing keyboard destination focus. `permit-context.js` now leaves only fragment-only links inside `.sp-journey` untouched. Other return paths, selected-record links and workspace navigation are unchanged. Targeted-06 passed all eight P7-B server/browser tests, zero failures/cancellations/skips, including destination focus, both languages/themes, retained closure text during language switch and the actual task-return path. The corrected Phase 3 checks passed in Targeted-05; its 13 inherited skips are included within the existing 25 full-suite skips.

### Before / after evidence

All images show synthetic test users and work, not development/customer records. EN is light desktop 1440px; AR is dark phone 390px, unless the filename says tablet or closure. The extra closure AR view demonstrates a live language change while retaining the unsubmitted note.

| Surface | Before EN | After EN | Before AR | After AR |
|---|---|---|---|---|
| Safety recommendations/queue | [before](../../qa/p7-b/before-safety-queue-en.png) | [after](../../qa/p7-b/after-safety-queue-en.png) | [before](../../qa/p7-b/before-safety-queue-ar.png) | [after](../../qa/p7-b/after-safety-queue-ar.png) |
| Safety review | [before](../../qa/p7-b/before-safety-review-en.png) | [after](../../qa/p7-b/after-safety-review-en.png) | [before](../../qa/p7-b/before-safety-review-ar.png) | [after](../../qa/p7-b/after-safety-review-ar.png) |
| Admin Permit Control | [before](../../qa/p7-b/before-admin-control-en.png) | [after](../../qa/p7-b/after-admin-control-en.png) | [before](../../qa/p7-b/before-admin-control-ar.png) | [after](../../qa/p7-b/after-admin-control-ar.png) |
| Admin review | [before](../../qa/p7-b/before-admin-review-en.png) | [after](../../qa/p7-b/after-admin-review-en.png) | [before](../../qa/p7-b/before-admin-review-ar.png) | [after](../../qa/p7-b/after-admin-review-ar.png) |

Keyboard target/focus: [Safety EN](../../qa/p7-b/after-safety-decision-en.png), [Safety AR](../../qa/p7-b/after-safety-decision-ar.png), [Admin EN](../../qa/p7-b/after-admin-decision-en.png), [Admin AR](../../qa/p7-b/after-admin-decision-ar.png).
Closure: [EN](../../qa/p7-b/after-admin-closure-en.png), [AR with retained note](../../qa/p7-b/after-admin-closure-ar.png). Resume: [EN](../../qa/p7-b/after-safety-resume-en.png), [AR tablet](../../qa/p7-b/after-safety-resume-ar-tablet.png).

The bounded visual review compared actual desktop/phone screenshots, then confirmed the keyboard-focused decision and retained-note closure surfaces. No layout or identity replacement was performed.

## Exact changed source files

- `src/SafePermit.Web/wwwroot/admin/active-permits/active-permits.js`
- `src/SafePermit.Web/wwwroot/admin/active-permits/index.html`
- `src/SafePermit.Web/wwwroot/admin/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/admin/review-permit/review-permit.js`
- `src/SafePermit.Web/wwwroot/safety/controlled-resume/index.html`
- `src/SafePermit.Web/wwwroot/safety/controlled-resume/resume.js`
- `src/SafePermit.Web/wwwroot/safety/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-permit/review-permit.js`
- `src/SafePermit.Web/wwwroot/safety/review-queue/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-queue/review-queue.js`
- `src/SafePermit.Web/wwwroot/shared/css/workflow-guidance.css`
- `src/SafePermit.Web/wwwroot/shared/js/nav-config.js`
- `src/SafePermit.Web/wwwroot/shared/js/permit-context.js`
- `src/SafePermit.Web/wwwroot/shared/js/session-sidebar.js`
- `src/SafePermit.Web/wwwroot/shared/js/task-hazards.js`
- `src/SafePermit.Web/wwwroot/shared/js/workflow-guidance.js`
- `tests/closure-activation-browser.test.cjs`
- `tests/e2e-browser-waits.test.cjs`
- `tests/helpers/admin-view-dom.cjs`
- `tests/phase2-navigation-context.test.cjs`
- `tests/phase3-operational-ux.test.cjs`
- `tests/phase6-browser-boundaries.test.cjs`
- `tests/server/p7b-journeys.test.cjs`
- `tests/task-hazards-browser.test.cjs`
- `tests/v12_5-lifecycle.test.cjs`
- `tests/v12_9_7-safety-regression.test.cjs`
- `tests/workflow-dead-end-fixes.test.cjs`
- `tests/workflow-guidance.test.cjs`
- `tools/e2e-browser-waits.cjs`
- `tools/e2e-permits.cjs`
- `tools/e2e-server-mode.cjs`
- `tools/e2e-tasks.cjs`

Delivery documentation: this report, `docs/qa/p7-b/acceptance-evidence.json`, and the 24 linked synthetic before/after PNGs. Raw TAP/build/detector logs and per-run images remain ignored local evidence; a sanitized command/result/hash manifest is retained. No historical P7/P9 artifacts are overwritten.

### First whole-product attempt and regression corrections

`acceptance-01` stopped after its first failed frontend suite as designed: **548 total, 508 passed, 15 failed, 0 cancelled, 25 inherited skips**. Parent-suite failures are included in the 15, not additional independent defects. This run is not an acceptance pass.

- Current-check tooltip had replaced the specific scheduled-start blocker with generic copy. It now lists the actual failed checks, preserving the date explanation and blocked button.
- The old Phase 6 test clicked a now-disabled Activate button and expected post-click feedback. It now requires disabled state, the actual Basic Info blocker and unchanged persistence. Existing direct mutation/metadata guard tests remain intact.
- The task recommendation comment moved inside its native label for association. Its old browser selector was updated to the labeled control; the complete recommendation/return/release/worker-baseline assertions remain.
- Three old VM lifecycle fixtures did not supply the newly used URL/DOM/status-display dependencies. They now load the real display helper and a shared minimal DOM stub. Pure date-normalization extraction has an explicit real display context. This does not substitute for the real P7-B browser suite or weaken lifecycle assertions.
- Closure tests now perform the new explicit current-read step after a refused/uncertain mutation, retaining their original stop/isolation/note/audit assertions. Targeted-08 passed the corrected end-to-end legacy closure test (1/1).
- QR focus failed once in the full run and caused subsequent English-label assertions to see leftover Arabic. An isolated diagnostic showed the correct QR identity, restored focus and no inert residue; no QR/signing implementation was changed. The original assertion now waits on focused identity with a bounded condition and always restores English in `finally`, preventing cascading test pollution. The identity/focus assertion is retained. Targeted-07 passed the actual Phase 2 suite and the remaining corrected unit/browser checks; its only failure was the old closure test subsequently corrected in Targeted-08 (91 passed, 1 failed, 6 inherited skips).

`acceptance-02` requested fresh complete rounds but stopped at the first E2E group, as detailed below. No automatic retry, removed assertion, new skip or altered safety policy was used.

## Feature-preservation coverage map

The final full-run results below determine acceptance; these are the actual suite mappings, not claims of live-provider operation.

| Capability / boundary | Current coverage |
|---|---|
| Worker/Supervisor task, preparation, correction, report and acknowledgment | `tests/server/p7-journey.test.cjs`, task/permit E2Es and original browser suites |
| Safety task recommendation/return, individual review, Admin decision/activation/closure, controlled resume | New `tests/server/p7b-journeys.test.cjs`, `ui-admin-safety`, original closure/task-hazard and Phase 3 tests |
| Unknown/future statuses; P2 gates, isolation, SIMOPS, competence, stop and incidents evidence | `status-compatibility`, `permit-evidence`, backend safety tests and server-mode E2E; no missing evidence becomes verified |
| Signed QR, notifications, review-dialog focus and server-standing consistency | `lists-reviews-notifications`, `status-compatibility`, backend verification and original context/QR tests |
| Read-only readiness, actual missing S4/S5 handling and unchanged grants | `ptw-readiness` server/browser and existing backend readiness tests |
| Reports and audit | `reports` server/browser, existing backend report tests and action audit assertions |
| Owner isolation, billing, subscriptions, Stripe payments/recovery | `ui-owner-commercial`, `commercial-readiness`, `commercial-payments`, `payment-recovery`, existing backend suites with test-only fake providers |
| Zoom; notification/email | `meetings`, notification/password recovery and backend suites with local fake providers; no live meeting/delivery initiated |
| AI off and activation/signing boundaries | `ui-ai-suggestions`, backend AI activation/provider contract tests using controlled test doubles; no operational AI setting changed |
| Recovery tooling | Unchanged mock-based recovery suite; this does not establish trusted-TLS real recovery acceptance |

No application feature is removed or hidden to obtain a passing result. Static-demo tests remain separate from authoritative-server tests; their 25 inherited skips remain documented in [the P9 inventory](26-p9-a-inherited-skip-inventory.md).

### E2E display expectation corrected; no application change

`acceptance-02` completed frontend **523 pass / 25 inherited skips**, server/browser **142/142**, backend **677/677**, recovery mocks **126/126**, all with zero failures/cancellations in those groups. The runner then stopped at E2E tasks: **8/9 checks**, because the old test waited for the recommendation section to become hidden. P7-B deliberately leaves an honest empty/next-actor explanation visible. The canonical recommendation itself was not rejected or lost.

`tools/e2e-tasks.cjs` now uses the associated recommendation comment, requires the task card to disappear and the Supervisor-release explanation to appear, and retains the subsequent authoritative API queue, Supervisor release, assigned-worker visibility, unauthorized-worker exclusion and no-client-copy assertions. This is an expectation correction for the intentional UX, not a safety rule change. No application source changed after `acceptance-02`. Targeted E2E tasks passed **13/13** and permits passed **40/40**, including real authenticated server records, report/contact/audit, Stop Work, isolation, passport and SIMOPS behavior. The server-mode result and final fresh rounds follow below.

`acceptance-03` requested two fresh P9 rounds at bounded file concurrency **2,2**, but stopped at the server/browser fault-injector error below. No second round ran. The earlier concurrency-1 groups and stopped E2E attempt remain separate evidence; failed invocations are never relabeled as clean.

Targeted server-mode E2E completed **42/42**. Together the three targeted E2Es passed **95/95**, with their owned synthetic databases removed by the existing guarded teardown. No user database was used.

### Concurrent recommendation and interception cleanup hardening

`acceptance-03` passed its frontend group (523 pass, 25 inherited skips), then stopped on the server/browser group: 140 passed, 1 failed, 1 cancelled. The failure was an unhandled CDP `Invalid InterceptionId.` when navigation cancelled a paused fault-injection request; the parent cancellation was not an application API refusal. The fault injector now tracks/drains its promises before disabling Fetch, records known browser-cancelled interception events separately (never as delivered HTTP responses or passing tests), and explicitly asserts that unexpected interception errors remain empty. Closure UI completion is awaited before navigating to the read-failure test. No product error is suppressed.

A new actual-browser two-task scenario also confirmed a narrow UI race: task A had persisted while task B was held pending, but A's controls became actionable again while the shared queue waited to redraw. Targeted-09 demonstrated the failed disabled-state assertion (7 passed, 2 failed including parent; no Node cancellations); its cleanup also exposed the Fetch-disable ordering issue, subsequently fixed.

Successful recommendations now remain completed/disabled, announce the recorded next actor, and detach their draft reader immediately. They cannot be resent while another task is pending, and their old draft cannot be re-collected into a later recommendation. The test holds only B's real request, allows A to persist through the real authenticated API, repeats the completed A click, then releases B and verifies both persisted stages with exactly one A request. No HTTP success is fabricated.

Targeted-10 passed **15/15**, zero failures/cancellations/skips: the nine-test P7-B journey (including concurrency), existing real Admin/Safety suite and original planned-hazard browser workflow. `acceptance-04` requested fresh P9 rounds at concurrency **2,2**, but stopped at the existing E2E navigation timing failure below. Earlier stopped attempts remain separate evidence and are not relabeled as clean rounds.

Diagnostic transparency: the ignored `repro-phase2.cjs` copy logged the correct browser QR focus/inert state; its separate deployment-subpath VM case had an incorrect relative path (ENOENT), so that diagnostic copy is not recorded as a passing suite. The unchanged original subpath assertions passed in the original targeted/full suites.

### Existing E2E navigation timing corrected

`acceptance-04` passed frontend **523 + 25 inherited skips**, server/browser **143/143**, backend **677/677** and recovery **126/126**, all without failures or cancellations. It stopped at E2E tasks (**10/11 checks**) when its original fixed-delay navigation evaluated a page while the inspected target was navigating during a role/session change. The real recommendation and Supervisor release had already been verified; no application status or policy failed.

All three existing E2E scripts now use a small shared `tools/e2e-browser-waits.cjs` adapter to P9's existing readiness-aware `browser.goto`, instead of a fixed 1.5-second sleep. Read-only polling tolerates only the named CDP navigation-context interruptions. Application, permission, SQL and provider-timeout errors still fail immediately; actions are not retried. The adapter also refuses cross-origin, nonlocal and credential-bearing navigation. Three targeted contract tests pass, including propagation of genuine errors, followed by the real E2Es **13/13 + 40/40 + 42/42 = 95/95**. No application source changed after the completed-card hardening.

`acceptance-05` is the final fresh two-complete-round P9 run, concurrency **2,2**, with the final source snapshot. Earlier failed/stopped attempts remain visible and separate. Test navigation corrections do not authorize new application behavior or infrastructure.


## Final audit and verification coverage boundaries

The final review covers all 33 staged source/test/tool diffs against `a4d2318`. Seventeen are application HTML/CSS/JS; sixteen are regression fixtures, tests or E2E navigation tools. No controller, service, database schema/migration, policy or integration credential/configuration is changed. The existing P9 runner itself is unchanged.

- **P2-A:** `tests/server/permit-evidence.test.cjs` exercises all role read boundaries, existing gate/isolation/SIMOPS/Stop Work/competence evidence, failed/stale/unknown reads and session denial. It also uses actual reload and browser back/forward between Safety evidence and history. P7-B reuses the panel and does not edit its source or API.
- **P7-A:** `tests/server/p7-journey.test.cjs` retains Worker/Supervisor task/draft/correction/report/acknowledgment, 403/404/409/503 feedback, relogin and browser history traversal. P7-B only extends its shared next-actor helper and styles; existing worker/supervisor destinations remain. Passing original tests are regression evidence, not a claim that every possible browser history sequence was executed.
- **Current versions and authorization:** existing real API tests exercise the unchanged server permission, company/site/assignment and current revision guards; P7-B adds actual Safety conflict/refetch and unauthorized Worker closure refusal. No front-end role check substitutes for the backend. Unknown/future/conflicting display states are neutral and expose no permissive journey.
- **Presentation matrix:** targeted P7-B paths use real Chromium at EN/light 1440px, AR/dark 390px and AR/dark resume at 768px, including native decision-anchor focus. Existing full-suite regressions cover additional locale/theme combinations. This is not an exhaustive locale × theme × viewport × action matrix or physical-touch acceptance.
- **Failure/recovery matrix:** task writes explicitly exercise 403/404/409/503, preserve text and require a fresh read; task/permit read 503 is not presented as an empty list; Safety review conflict preserves rationale. Existing P2/P7-A and authorization suites cover session loss, returned/rejected records and role changes. Not every HTTP status is separately injected into every Admin/Safety endpoint; that exhaustive cross-product remains unverified.
- **Preserved input lifetime:** retained recommendation/closure notes survive the tested failed requests, current-read refresh and live locale changes within the page. This change does not promise durable cross-tab/cross-device drafts or preservation through a full browser close/session switch.

### Explicit remaining blockers and unverified acceptance

No new confirmed P7-B policy/authorization defect remains in the executed scenarios. The inherited 25 skipped tests, five build warnings, shared design-checker findings described above, screen-reader/physical-device/Safari/Firefox testing and exhaustive failure/navigation combinations remain outstanding. Test harness logs also expose an inherited Node DEP0190 shell-spawn deprecation; no shell runner refactor is included. These limits are not passes or production certification.

Qualified HSE approval is still required for proposed D2/D3 changes, issuer competence/appointments, pre-start/start authority and future lifecycle activation. P1-B trusted TLS, isolated infrastructure, key custody and recovery acceptance remain separate NO-GO work. Real-provider delivery, payment settlement, load/security assessment and deployment acceptance were not executed. AI stays operationally disabled; no live Zoom/Stripe/email/AI action ran.

## All 25 inherited skips — retained, not passed

Copied from the maintained [P9-A skip inventory](26-p9-a-inherited-skip-inventory.md). Each final frontend round must still report exactly 25 skips. O = obsolete assertion; M = fixture modernization; G = exact current server coverage gap.

| # | Source / exact skipped scenario | Classification and disposition | Current evidence / remaining work |
|---|---|---|---|
| 1 | `tests/phase1-accessibility.test.cjs:217` — Basic Info: chronology and worker-count blockers retained, valid data still continues | O: the free-form Worker form selects removed sites/supervisors and edits count 51; current individual task scope/count are locked | `tests/server/lists-reviews-notifications.test.cjs` task-driven wizard verifies locked fields, real task prefill and browser-only draft. `tests/phase6-validation.test.cjs` retains canonical count boundaries. Server task schedule validation is backend coverage. Do not re-enable by inventing demo options |
| 2 | `tests/phase2-navigation-context.test.cjs:112` — remaining lists restore search/filter state and keep navigation orientation | M: use API-created rows | Current counterpart: server `lists-reviews-notifications`, `ui-navigation`, `status-compatibility` restore filters, clear no-results, preserve query and role context |
| 3 | `tests/phase2-navigation-context.test.cjs:188` — Admin approval filter restores case-insensitively without activating or weakening blockers | M: replace hard-coded PTW-1042/expiry fixture | Server `lists-reviews-notifications` tests approved filter and actual activation; backend guards/P2 evidence test blockers. Exact old case-insensitive/expired combination is not claimed as recertified; modernize that combination explicitly |
| 4 | `tests/phase2-navigation-context.test.cjs:210` — reference verification stays explicitly unverified, including expired and unknown records | O: old DEMO/UNVERIFIED wording is not the signed server QR design | Server `lists-reviews-notifications` proves signed live state, forged token refusal and old ID-only link unverified; `status-compatibility` verifies unknown/future status cannot authorize |
| 5 | `tests/phase2-navigation-context.test.cjs:218` — a missing bundled image reports failure without inventing a code or authorization | O: server QR is a generated signed data SVG, not a bundled sample PNG/SVG path | Existing CSP and signed/invalid/unavailable QR server tests cover current delivery/verification; a test of a failed dynamically generated QR image presentation would be separate, not resurrection of a bundled asset |
| 6 | `tests/phase2-navigation-context.test.cjs:228` — mobile QR and filters work in EN/AR, light/dark, RTL/LTR and reduced motion | G: retain full responsive/focus matrix using a signed API-created QR | Current signed QR, CSP, layout and bilingual verification tests cover parts separately. They do not establish the original complete 320/390/768 × locale × theme QR focus-restoration matrix. Restore this matrix as a current server test |
| 7 | `tests/phase3-operational-ux.test.cjs:46` — interrupted edits save to recovery, require explicit restore, and retain every Basic Info field | G: account/task-scoped recovery replacing global free-form draft | Server wizard verifies actual draft save; P7 verifies continuing Draft and E2E correction recovery. Add explicit interruption/keyboard/field-by-field recovery under current immutable assignment fields |
| 8 | `tests/phase3-operational-ux.test.cjs:66` — quota failure never reports Saved or advances; retry succeeds without losing entries | G: inject quota failure into a real task-scoped Basic Info draft | Existing `phase6-save-state` verifies Risk/Checklist failure/retention/retry; it does not replace this exact Basic Info test |
| 9 | `tests/phase3-operational-ux.test.cjs:96` — malformed draft never silently populates or overwrites storage | G: current account/task-key malformed envelope | Some active legacy parser/error tests remain, but no exact authenticated current-task counterpart is asserted here |
| 10 | Same source loop — array draft never silently populates or overwrites storage | G: current task envelope rejection | Add current key/owner fixture and preserved-byte assertion |
| 11 | Same source loop — incompatible draft never silently populates or overwrites storage | G: current unsupported envelope version | Add current key/owner fixture and explicit recovery refusal |
| 12 | Same source loop — wrong workflow draft never silently populates or overwrites storage | G: current task/correction mismatch | Add real returned permit plus foreign-task envelope; assert no overwrite |
| 13 | Same source loop — invalid option draft never silently populates or overwrites storage | M: old `factory-a` option is no longer the data source | Validate against current task-owned site/type and retained bytes rather than fabricated select options |
| 14 | Same source loop — invalid calendar draft never silently populates or overwrites storage | M: immutable assignment schedule and current envelope validation | Canonical validation remains tested; exact recovery presentation requires modernization |
| 15 | Same source loop — invalid number draft never silently populates or overwrites storage | M: current individual request count is task-controlled | Preserve malformed-envelope rejection; do not make count editable to run an old test |
| 16 | Same source loop — legacy draft never silently populates or overwrites storage | G: compatibility/recovery disclosure for the current scoped legacy envelope | Add explicit retained-byte and opt-in restore assertions using current supported legacy-reader contract |
| 17 | Same source loop — stale draft never silently populates or overwrites storage | G: current scoped stale recovery warning | Add aged task-bound envelope and intentional restore, without reducing stale validation |
| 18 | `tests/phase3-operational-ux.test.cjs:106` — a mismatched correction context cannot be overwritten by a new draft | G: real Returned permit, correct owner/task and mismatched recovery | P7/E2E correct real returned records; exact conflicting-envelope refusal still needs a replacement |
| 19 | `tests/phase3-operational-ux.test.cjs:133` — edits during continuation cannot advance using an earlier validation result | M: current mutable risk/checklist or permitted Basic Info fields | Active `phase6-save-state` checks mutation/pending invalidation. Replace original edit to immutable work title with supported editable fields; do not unlock scope |
| 20 | `tests/phase5-browser.test.cjs:19` — F02 supervisor completion has contained focus, safe Escape and no duplicate decision | M: current API-created pending Supervisor request | Server `lists-reviews-notifications` runs actual role-specific dialog, focus/Tab/Escape and exactly-one-decision checks; old demo test can later be explicitly retired with that mapping |
| 21 | Same role loop — F02 safety completion has contained focus, safe Escape and no duplicate decision | M: API-created pending Safety request | Same existing server test, Safety role branch; no new skip/reduced assertion |
| 22 | Same role loop — F02 admin completion has contained focus, safe Escape and no duplicate decision | M: API-created pending Admin request | Same existing server test, Admin role branch; no privilege extension |
| 23 | `tests/phase5-browser.test.cjs:28` — F05 native individual notification action, unread focus and failed save truth | M: current server persistence/failure, not localStorage notification rows | Server `lists-reviews-notifications` tests keyboard mark-read, retained focus and failed HTTP save with actual notifications |
| 24 | `tests/phase5-browser.test.cjs:32` — F06 consumed draft is not offered again; newer recovery survives | G: current scoped draft receipt plus newer local recovery | Backend prevents duplicate submission; P7/E2E prove normal submit/recovery. Exact newer-recovery/consumed receipt interaction needs current server fixture |
| 25 | `tests/phase6-browser-boundaries.test.cjs:10` — recovered invalid draft cannot submit | M: current scoped recovery and canonical validation | Direct-invalid branch and canonical invalid-count tests still execute. Restore recovered branch with a real assignment/owned key; do not restore nonexistent select options |



## Final two-round acceptance verdict

**PASS within the documented P7-B LEGACY/test scope.** The existing P9-A runner completed two consecutive complete rounds, with zero automatic retries and no overlapping acceptance invocation. Every one of its 14 suite processes exited 0, with no signal termination. Both Node frontend rounds report 25 inherited skips, not passes; every other group reports zero skips. No incomplete earlier attempt or isolated rerun is included in this verdict.

Executed from `C:\Users\user\Desktop\SafePermit-Backend-Ready`:

```powershell
dotnet build SafePermit.slnx -c Release --no-restore -v quiet
node tools/test-acceptance.cjs --out docs/qa/p7-b/acceptance-05 --concurrency 2,2
```

Release build: **0 errors / 5 inherited warnings**, in unchanged C# test files (CS8631, two xUnit2004, xUnit1031, xUnit2013). Backend/recovery use that Release build with `--no-build --no-restore`. Browser file concurrency is bounded to 2 in each round; groups themselves execute serially. Node and dotnet versions, process commands, UTC start times, durations and log SHA-256 values are preserved in the [sanitized acceptance ledger](../../qa/p7-b/acceptance-evidence.json).

| Group | Round 1 | Round 2 | Failures | Skips each round | Exit / signal each round |
|---|---:|---:|---:|---:|---|
| Frontend | 526/551 | 526/551 | 0 | 25 | 0 / none |
| Authenticated server/browser | 143/143 | 143/143 | 0 | 0 | 0 / none |
| Backend | 677/677 | 677/677 | 0 | 0 | 0 / none |
| Recovery mocks | 126/126 | 126/126 | 0 | 0 | 0 / none |
| E2E tasks | 13/13 | 13/13 | 0 | 0 | 0 / none |
| E2E permits | 40/40 | 40/40 | 0 | 0 | 0 / none |
| E2E server mode | 42/42 | 42/42 | 0 | 0 | 0 / none |

Frontend totals are **551 = 526 passed + 25 skipped**, with zero failed/cancelled/todo. Server/browser is **143/143** with zero failed/cancelled/skipped/todo. Each E2E round is **13 + 40 + 42 = 95/95 checks**. Skips remain listed individually above, with identical actual skipped scenario names retained from both final TAP logs in the ledger.

### Artifact locations and integrity

- `docs/qa/p7-b/acceptance-05/results.json` and `r1-*.log` / `r2-*.log`: complete local raw runner evidence (ignored, retained on this workstation).
- `docs/qa/p7-b/acceptance-evidence.json`: committed sanitized results, exact commands, exit codes/signals, counts, hashes, inherited skips and prior stopped attempts. The stopped attempts are diagnostic history only.
- `docs/qa/p7-b/runs/run-5qvXX9/verification.json`: final round-2 P7-B fixture provenance; synthetic only, no real providers, empty runtime exceptions/interception errors/cancelled-interception arrays. Its 16 after screenshots were copied to the linked selected artifact paths; the eight before captures were preserved.
- The 24 selected PNGs linked above are committed. Per-run redundant captures, raw logs, machine profiles, temporary QA scripts and caches are not staged.
- Static review: **26 changed JS/CJS files parse**, **182 local HTML resource references resolve**, all report links resolve, no whitespace errors or high-confidence key/token/private-key pattern findings in the intended staged diff. This is a scoped pattern check, not a professional secret/security audit.

Source snapshot: **686** source files; SHA-256 `2bd8c6d109096e47eb6b0cd372e3b786a1143a67dc4086bdf116e6efca6cabb9`. The snapshot matches the final run's start and post-run checks exactly. No application, test or tool code changed after `acceptance-05` began. Only the requested verification report and selected evidence were finalized afterwards; no claim is made that packaging/documentation edits constitute a new full test round.


### Final scope, rollback and delivery gate

The exact source inventory above contains 33 files. Delivery additionally contains this requested report, one sanitized acceptance JSON and 24 selected PNGs: **59 changed/added files total**. No existing working-tree changes outside this P7-B inventory were found or discarded. The report was finalized at the requested `27-p7-b-safety-admin-ux-verification.md` path rather than keeping a duplicate draft report.

The reviewed code/evidence is to be recorded in one separate local P7-B commit. The resulting hash and post-commit clean-tree check are reported to the user; a self-referential hash is not embedded here. The repository-required delivery ZIP is built outside the repository from that committed tree, then CRC/inventory/content and extracted JS syntax are checked without starting the application or touching a database.

Rollback remains a reviewed source-only revert of this commit; no schema reversal, Dev migration, data reset, account deletion or infrastructure change is necessary. Do not clear browser storage as a rollback shortcut. Stop here: no P9-B, P3, S6, G1, D2/D3 activation, real recovery, push or deployment is part of P7-B acceptance.
