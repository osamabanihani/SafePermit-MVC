# P7-A — Worker and Supervisor LEGACY workflow UX completion

2026-11-09, Asia/Amman. Repository: `C:/Users/user/Desktop/SafePermit-Backend-Ready`. Implementation baseline `df09981`; E01 diagnosis preserved in `77aa51d`; the reviewed, unchanged G1 package was committed separately as **`d7ec069`** before application edits. This delivery stops at P7-A. [Master roadmap 16](16-master-development-and-production-roadmap.md), [P2-A report 17](17-p2-a-evidence-panel-verification.md), [G1 package 23](23-p1b-g1-isolated-instance-implementation-package.md).

**Scope:** make the existing supported LEGACY journeys easier to understand and complete, with backend authorization unchanged. No new lifecycle, HSE policy, issuer/start authority, schema, production integration or recovery operation. G1/P1-B remains NO-GO. Local final commit is discoverable using `git log -1 -- docs/ptw-audit/d3/24-p7-a-worker-supervisor-ux-verification.md`; no push/deployment.

## 1. Actual audit findings and implemented corrections

| Observed problem | Evidence / correction |
|---|---|
| A server Draft in assignments offered “Open my permit”, ending at read-only details rather than a clear preparation step | `shared/js/work-assignments-ui.js`, workerTask: existing task-bound wizard destination now says “Continue my draft”. Detail pages also have a contextual preparation link. Existing task identity, individual ownership, scoped local draft/recovery/shelf storage and server draft reuse remain intact |
| Supervisor card called every recorded permit “submitted”, including Draft | Same file, supervisorTask: truthful “individual permits recorded”; worker rows retain their actual distinct statuses. No backend data/count is fabricated |
| Task planning/release and individual permit review were easy to conflate; a long planning form hid the assignment list below | Existing Supervisor assignments page gains keyboard-reachable “View assignments” / “Plan a task” anchors, current next responsibility on individual rows, and separate task-stage badges. “Open assignments” does not imply Active work |
| Final report acknowledgment existed only deep in permit details; no direct pending-report navigation | One Supervisor sidebar destination points to **existing** `supervisor/assignments/?view=reports`, showing tasks with a submitted final report and a direct `#supervisorCompletionReport` link. This is a view/filter, not a new report workflow/page/permission. Acknowledgment remains separate from permit review and Admin closure |
| Worker assignment list could not narrow tasks by preparation/correction/review/work/finished status | Native labeled search/filter controls use current account-scoped task/permit reads. Counts, empty search results and clear-filter action reflect actual data. Rejected/cancelled/expired request history remains distinguishable from the task and any separately permitted new request |
| Missing permit-state reads lacked an actionable retry; an initial Supervisor read failure could leave an unusable editor | Read failures clear the list, suppress its editor/filter controls and expose a localized retry. Refresh rereads both assignments and permit snapshots, retains existing editor values, and initializes a previously failed editor only after reads recover. Loading uses real pending state/aria-busy; empty data is not an error fallback |
| Assignment and permit-list snapshots could disagree; choosing one as a permissive fallback would show misleading actions | `fullPermit` compares display-catalogue status identities. Unknown/future/conflicting results produce verification guidance and read-only navigation, not preparation/review/release fallback. This includes **two known but conflicting** statuses. The existing backend remains the mutation authority |
| Release/resend buttons allowed overlapping clicks and errors were hard to find | A pending guard disables the button, uses aria-busy, prevents a second dispatch and retains inputs. 403/404/409/503 messages explain recovery; uncertain outcome does not announce success. Refresh/unknown-state failures never become an optimistic “released” toast. Errors receive focus and role=alert |
| “Approved”, “Active”, correction, report correction, Stop Work and closure did not consistently explain who acts next | New **read-only** `workflow-guidance.js` vocabulary adds a concise summary to existing task rows and Worker/Supervisor detail/review pages. It distinguishes approval from activation, stopped work from resume authorization, permit correction from report correction and report acknowledgment from closure |
| Existing report copy overstated “Admin can close now” / “only after acknowledgment” | `completion-report.js` copy now describes the normal acknowledgment → Admin closure review and remaining checks. The existing explicit Admin no-report exception and closure blockers were **not changed or removed** |

The initial audit used source plus actual authenticated browser renders on guarded synthetic SQL data; before captures are retained below. Scope is refinement of the existing navy/orange operational UI, shared fonts/tokens/sidebar, sharp controls and light/dark themes. No framework/dependency/icon library or replacement dashboard was added.

## 2. Workflow trace and ownership

Authoritative paths inspected: `Controllers/TasksController.cs` for scoped task creation/recommendation/return/resend/release; `Permits/PermitsController.cs`, `PermitService.cs` and `PermitLifecycle.cs` for individual permit ownership/version/review/activation/closure; existing completion/report endpoints and `SafetyService` / safety controllers for Stop Work/resume/blockers. These C# paths were **not edited**.

| Stage | User-visible next step and destination | Authority preserved |
|---|---|---|
| Supervisor plans task | Existing assignments form; named workers and planned hazards | Server scopes company/site/supervisor/workers and validates task |
| Awaiting Safety / returned planned hazards | Task-level recommendation status; existing edit/resend controls, retained comments and inputs | Safety recommends/returns; Supervisor cannot self-recommend |
| Recommended task | Existing “Release to workers” action, pending/refusal feedback | Supervisor releases only through existing task endpoint |
| Released assignment / Draft | Worker prepares or continues their separate task-bound four-step wizard | Task work scope stays set by supervisor; drafts do not authorize work |
| Risk/checklist/review/submit | Existing stepper, save/recovery/validation and submit routes retained | Original risk/NA/checklist policies and server validation unchanged |
| Pending Supervisor | Supervisor sees their current review action | Existing stage, role, assignment and version guards |
| Pending Safety / Admin | Clear next responsible role; no Supervisor or Worker stage skip | Existing ordered review chain |
| Approved | “Awaiting activation”; explicit Approved ≠ Active | Admin activation and all current checks remain required |
| Active | Check current validity/evidence; accessible final report and existing stop controls | A status summary does not independently certify work authorization/site conditions |
| Returned permit | Read reviewer reason, correct **the existing request**, then normal review sequence | Existing review-cycle/archive/revision/draft mechanisms retained |
| Rejected / cancelled / expired | Clear no-work message/history; task context remains accessible; report remains available for Active/Expired where supported | No automatic restart or reopening; no new cancellation/expiry policy |
| Stopped / pending resume | Remain stopped, inspect stop reason/blockers/current evidence | Closing a case or requesting resume does not authorize restart; HSE controlled resume unchanged |
| Worker final report | Existing form, controls/incident/site evidence; submitted report identifies Supervisor next | Existing backend report validations, incident creation and duplicate guards |
| Supervisor report review | Pending report filter/deep link; acknowledge or return with comments | Report return is separate from permit correction; Supervisor cannot close permit |
| Acknowledged report / closure | Admin reviews remaining closure checks; closed record is history | Existing closure note/LOTO/report/exception rules; no automatic closure |

`workflow-guidance.js` contains **display descriptions/navigation only**. It never fetches policy configuration, grants a permission, posts a transition, writes a draft or derives safety clearance from a green status. Proposed D3 states use the existing display catalogue but get no supported next-action path. All actual mutation versions still come from the existing `data-adapter.js` repository/current backend; no new optimistic status store or authorization cache was introduced.

## 3. Screens and exact implementation files

Existing pages only:

- `src/SafePermit.Web/wwwroot/worker/tasks/index.html`
- `src/SafePermit.Web/wwwroot/worker/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/assignments/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/review-permit/index.html`

Shared presentation:

- New `src/SafePermit.Web/wwwroot/shared/js/workflow-guidance.js`
- New `src/SafePermit.Web/wwwroot/shared/css/workflow-guidance.css`
- Updated `src/SafePermit.Web/wwwroot/shared/js/work-assignments-ui.js`
- Updated `src/SafePermit.Web/wwwroot/shared/js/nav-config.js` and `session-sidebar.js` (Supervisor report shortcut only)
- Updated `src/SafePermit.Web/wwwroot/shared/js/completion-report.js` (three bilingual explanatory strings only)

Tests/evidence:

- New `tests/workflow-guidance.test.cjs`
- New `tests/server/p7-journey.test.cjs`
- `tests/supervisor-assignments-list-browser.test.cjs` and `tests/supervisor-cycle-browser.test.cjs`: expected report-filter entry/truthful badge text updated; existing behavior assertions retained
- `tools/e2e-permits.cjs`: wait for a saved command-center editor to finish its awaited refresh/close before navigating; no application safety change or relaxed assertion
- This report and controlled synthetic screenshots under `docs/qa/p7-a/`

No C#/project/dependency/database model/migration/SQL/appsettings/recovery-tool file changed. No persisted storage key, task/permit ID allocation or API contract changed.

## 4. Before/after evidence

All captures are **synthetic disposable test accounts**, not SafePermit_Dev or customer data. They are visual evidence, not pixel goldens with identical record counts: the after fixture includes additional lifecycle/report scenarios. The shared original theme/typography and role shell are retained.

| Surface | Before | After |
|---|---|---|
| Worker assignments, EN/light desktop | [Before](../../qa/p7-a/before-worker-assignments.png) | [After](../../qa/p7-a/after-worker-assignments.png) |
| Worker Draft detail, EN/light desktop | [Before](../../qa/p7-a/before-worker-draft.png) | [After](../../qa/p7-a/after-worker-draft.png) |
| Supervisor assignments, EN/light desktop | [Before](../../qa/p7-a/before-supervisor-assignments.png) | [After, assignment-list anchor](../../qa/p7-a/after-supervisor-assignments.png) |
| Worker final report | Existing form retained | [Directly reachable report](../../qa/p7-a/after-worker-final-report.png) |
| Supervisor pending final reports | No dedicated sidebar/filter destination | [Existing page, report review filter](../../qa/p7-a/after-supervisor-report-queue.png) |
| Worker AR/dark phone | — | [390px](../../qa/p7-a/after-worker-ar-dark-phone.png) |
| Supervisor AR/dark phone | — | [390px](../../qa/p7-a/after-supervisor-ar-dark-phone.png) |

Batched visual inspection used desktop and phone captures, followed by one confirmation batch of details/report destinations. Real browsers tested Arabic RTL/English LTR, dark/light, 390/768/1440px layouts and no horizontal document overflow on the targeted task views. Native Tab → Enter activates the assignment-list anchor; the target has programmatic focus support. Controls have accessible names/visible labels, current-page/pressed states, error focus/announcements and 44px task-page actions. New guidance uses text, not color alone. Existing sidebar/dialog/wizard protections remain covered by regression suites.

## 5. Verification and failure history

The final integrated verification results are recorded below. Targeted reruns are reported separately: neither combined browser run was completely green.

| Suite | Recorded result |
|---|---|
| Backend, Release | **677 passed, 0 failed, 0 skipped**, confirmed again in the retained final repeat, `docs/qa/p7-a/verification/backend.trx` |
| Final full server-browser suite | **133 total: 126 passed, 7 failed, 0 cancelled/skipped; exit 1.** All failures are in the commercial-payments parent/children, starting with `timeout: profile saved`; later invoice checks lacked the earlier result. Unmodified commercial-payments file rerun separately: **10/10 passed**. P7 parent plus five children: **6/6 passed** in the full run |
| Final full frontend suite | **541 total: 514 passed, 0 assertion failures, 2 cancelled by the existing 90s theme-parent timeout, 25 pre-existing skips; exit 1.** Unmodified theme file rerun separately: **7/7 passed**, original timeout retained. This is not a wholly green combined run |
| Focused P7 real-browser suite | Final run included in the full server-browser evidence; earlier expanded run **6 passed / 0 failed** |
| E2E tasks | **13/13** |
| E2E permits and safety/report/contact/audit | **40/40**, including correction cycle, ordered role reviews, Admin activation and report/closure |
| E2E server mode / Admin / access boundaries | **42/42** |
| Build / syntax / whitespace | Entire solution Release build: **0 warnings, 0 errors**. All changed/new JS/CJS passed `node --check`; `git diff --check` passed |
| Mechanical design scan | 130 inherited page findings; **0 findings in the new guidance JS/CSS**. See limitations below |

Commands use the existing guarded environments, with `Configuration=Release` to preserve any user's locked/running Debug host. Actual command shape:

```text
dotnet test tests/SafePermit.Web.Tests -c Release --no-restore --logger trx
node --test --test-concurrency=2 tests/server/*.test.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
node --check src/SafePermit.Web/wwwroot/shared/js/workflow-guidance.js
node --check src/SafePermit.Web/wwwroot/shared/js/work-assignments-ui.js
git diff --check
```

Retained local logs/TRX are under the Git-ignored `docs/qa/p7-a/verification/`: `backend.log`, `backend.trx`, `build.log`, `server-browser.log` and `frontend.log`. The sanitized tracked `results.json` records counts and evidence limits. Earlier OS-temp logs, including the three successful E2E runs, were no longer available at final packaging; their results above were observed directly from the completed commands, rather than inferred from missing artifacts. No real credentials/provider secrets are recorded in this report. The test harnesses create/migrate/seed and dispose **only their uniquely named** `SafePermit_Test_<hex>`, `SafePermit_T_<hex>` or `SafePermit_E2E_<hex>` fixtures through the existing guarded setup. They are explicitly approved test environments, not G1 provisioning or a recovery rehearsal. Existing migrations in those fixtures are not applied to Dev. SQL test harness trust settings are historical **test-only** and do not clear E01/trusted recovery-provider acceptance. No test was pointed at Dev and no existing user database was reset.

Important early failures were investigated, not hidden:

1. The new P7 fault test exposed mixed task/permit snapshots: known detail state was initially preferred over an unknown task state. Presentation was corrected to fail closed on unknown **and known-but-conflicting** states; no backend authorization was changed. The regression checks that only the genuinely matching Draft retains its preparation link.
2. Back/forward test initially compared the raw query to `?view=prepare`, ignoring the harness's `_phase1_test` cache-buster, then asserted before document rendering completed. It now checks the actual view parameter **and rendered expected record**, both backwards and forwards; no product failure is disguised by a longer timeout or forced reload.
3. Two historical assertions named the old “submitted” badge/filter inventory. They were updated only for the intentional truthful wording/new report view, retaining exact grouping/count/worker/order/search checks.
4. Initial permits E2E reached 29 successful checks and timed out when changing command-center section after SQL commit but before the awaited editor refresh/close. The test helper now awaits the real editor's closed state after every save. The application safety module was not changed; final E2E completed all 40 checks. The first failed attempt is not counted as a pass.
5. Final broad server-browser run first timed out waiting for billing-profile save feedback, cascading into six child failures plus the failing parent (7 counted failures). The same unmodified commercial file subsequently passed all 10 tests against another guarded fixture/local payment stub. The broad frontend run cancelled the theme child and parent at the original 90s timeout; the unmodified file then passed 7/7 separately within 73s. No timeout, production billing/theme code or assertion was weakened. Concurrent-suite stability remains an unresolved verification limitation; the successful reruns do not prove the original cause or erase the failed broad runs.

Focused P7 acceptance includes real authenticated worker drafts, correction/history, Approved-versus-Active and Stopped guidance, report submission → Supervisor acknowledgment → Admin closure, an actual refused Supervisor close (403), relogin/refresh, filters/no-results/reset, sidebar report destination/current page, keyboard anchors, responsive locales/themes, four fault statuses, simultaneous-click suppression, retained editor inputs, current-state retry, unknown/future/conflicting statuses, back/forward, accumulated Runtime exceptions and CSP violations. Fault injection is restricted to browser test responses; database state checks use the unmodified real APIs.

## 6. Feature preservation

| Feature | Preservation/evidence boundary |
|---|---|
| LEGACY task/permit/review/activation/closure | Actual APIs, unchanged backend guards/versions, backend regression and three E2Es; individual task-worker ownership retained |
| Risk, checklist, drafts/corrections/recovery | Existing wizard and account/task-scoped storage untouched; backend + browser/E2E validation; no scoring/NA acceptance changes |
| P2-A evidence panel | All original slots/sections/read-only endpoint remain. Full server-browser evidence suite verifies all four company roles, no new permission-to-start inference |
| Stop Work, controlled resume, LOTO, SIMOPS, competence/inspection | Existing controllers/predicates/UI remain reachable; regression and safety command-center E2E; no direct Stopped → Active shortcut |
| AI | Existing entry points and signed activation/evaluation gates retained; operational AI stays disabled; no live model/provider acceptance claimed |
| Signed QR | Original UI/reference/signed verification paths retained; status/QR regression covers authoritative current state and role restrictions |
| Zoom | Existing task meeting controls remain; local fake-provider browser tests, not real Zoom calls |
| Notifications/email | Existing feeds/outbox/settings remain; assignment/notification/read persistence tests and fake sender tests, not real delivery |
| Reports/audit | Final report acknowledgment/closure and reports/audit E2E; no audit/history deletion or hidden role bypass |
| Stripe/billing/subscriptions/Owner | Original commercial boundary and all pages/services retained; full backend/server regression with local fake providers, no live money movement |
| Admin and Safety workspaces | No navigation/action removal or policy changes; existing targeted/broad regression preserved |

## 7. Remaining scope and honest acceptance limits

- Qualified HSE decisions in D2 matrix/roadmap remain unresolved: type-specific gas/fire/rescue/competence/evidence, risk=1/strict reduction, required No/NA handling, issue/pre-start/briefing/start/revalidation/extensions/handover. P7-A does not change them or claim industrial/regulatory acceptance.
- The read-only guidance is a recorded workflow explanation, not a real-time physical-site certificate or a second authorization engine. Current versions/actions remain subject to the backend and existing safety checks; conflicting snapshots require refresh.
- Existing account-scoped browser draft/recovery behavior is preserved; P7-A does not add cross-device draft synchronization or attachment file transfer. Those need separate full-stack design/security work.
- Physical touchscreen, VoiceOver/NVDA/JAWS, Firefox/Safari and a human usability/HSE field study were **not performed**. Chromium viewport/keyboard tests do not establish those acceptances or WCAG certification.
- Mechanical scan findings on inherited HTML/shared presentation: 5 AI-palette, 5 side-tab, 2 real-loading dots, 93 undersized UI text, 20 tiny-text, 3 em-dash and 2 marquee. No new guidance-file finding; no global ignores or new suppressions were added. Existing site-wide typography/accent/motion issues were left standing for a separately scoped design/accessibility pass, rather than replacing the user's pinned visual identity during workflow work.
- Existing test analyzer/deprecation warnings remain visible, without suppression. Any suite skips are listed with the final frontend result; skipped optional/legacy cases are not certified.
- Broad-run billing feedback timing and theme-parent timeout did not reproduce in the unchanged individual reruns. Their underlying concurrency/timing cause is **not established**. Obtain a clean controlled sequential full-suite acceptance before treating the entire application as release-certified; P7's targeted behavior is verified, but this delivery does not claim an all-green whole-project run.
- The 25 inherited frontend skips explicitly cite removed Phase-6 sample sites/supervisors/rows. They include old demo-mode accessibility/navigation/QR/draft/notification cases; no new skip was added. The new guarded server acceptance covers current journeys but does not turn those skipped assertions into passes.
- No complete rehash/export/freeze of Dev records was performed, and independent user/jobs activity was not stopped. **This task issued no write/schema/configuration command against SafePermit_Dev or another existing user database.** No SQL instance/service/certificate/account/permission provisioning, backup/restore, live external action, operational AI, push or deployment occurred.

Rollback for this UI slice is a normal source revert of this P7-A commit, retaining the prior E01/G1 documentation commits. It requires no database migration/Down/reset, no storage clear and no deletion of permits/drafts/reviews/reports/audit. Stop after the verified local commit; no next roadmap phase is implicitly approved.
