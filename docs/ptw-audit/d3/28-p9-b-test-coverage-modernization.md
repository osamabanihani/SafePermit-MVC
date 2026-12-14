# P9-B — Legacy coverage modernization and Release A QA gate

2026-11-10, Asia/Amman. Baseline `4699596` (P7-B), clean tree verified before editing. This is QA coverage and narrowly scoped browser correctness, not safety-policy or lifecycle redesign.

## Actual-source audit and scope

Read roadmap 16, P9-A report 25, skip inventory 26 and P7-B report 27. Inspected current Basic Info/recovery, account data, task server adapter, risk persistence, final submission receipt, QR issuance/dialog/verification, existing authenticated list/dialog/notification tests, PermitQr service/controller and backend tests. Historical AGENTS frontend-only descriptions are not treated as the current backend architecture.

The released supervisor task fixes Basic scope (including count 1); extra risk hazards/control fields remain editable. Drafts and their recovery envelopes, shelves and read-mark convenience data use current account-scoped browser keys. Canonical tasks, permits, safety evidence and authorizations are server-owned. The existing `serverUi`/`startHost` fixtures own random disposable synthetic databases and browser profiles; no fixture uses SafePermit_Dev.

Planned/actual source scope: two new server/browser test files; extend existing authenticated list regression; five historical frontend test files with their original skipped source preserved in a reference JSON; three narrow application corrections; this report and selected evidence. No C#, SQL, migration, policy, role/permission, provider configuration, dependency or framework edits.

## Exact disposition of all original 25 scenarios

**0 simply re-enabled demo fixtures. 22 authenticated replacements (11 fixture-modernization cases + 11 previously missing exact-coverage cases); 3 formally retired obsolete expectations.** These are disjoint dispositions. The old source is preserved verbatim with per-block hashes in `tests/legacy/p9b-inherited-scenarios.json` (15 source blocks expanding to 25 scenarios, baseline commit included). That JSON is reference data, not 25 passing tests. Old calls are retired only after executing their current counterparts; no static mapping test is counted as business coverage.

| Original # | Exact original scenario / source | Disposition | Current executable evidence / contract |
|---|---|---|---|
| 1 | `tests/phase1-accessibility.test.cjs:217` — Basic Info: chronology and worker-count blockers retained, valid data still continues | Retired O | Locked task scope is the current contract: `lists-reviews-notifications` wizard + P9-B Basic quota/immutable-field test. Canonical invalid-count and chronology predicates still execute in backend/root tests. Do not recreate editable count/site options. |
| 2 | `tests/phase2-navigation-context.test.cjs:112` — remaining lists restore search/filter state and keep navigation orientation | Replaced M | `lists-reviews-notifications` lists restore/clear; `ui-navigation` role orientation; `status-compatibility` real reload/history/filter state. |
| 3 | `tests/phase2-navigation-context.test.cjs:188` — Admin approval filter restores case-insensitively without activating or weakening blockers | Replaced M | New `P9-B D03: mixed-case Admin filters, clearing and refresh never activate a blocked approved server record`; actual API pending gate returns 409. Actual expired schedule predicates remain in backend tests; no time-expiry fixture is fabricated. |
| 4 | `tests/phase2-navigation-context.test.cjs:210` — reference verification stays explicitly unverified, including expired and unknown records | Retired O | Old DEMO/UNVERIFIED wording is superseded by signed server verification. New Q04 real Active→Stopped scan, forged/unknown/id-only references, unavailable verification, plus existing PermitQrTests real SQL expired/status/window and correctly signed nonexistent-id cases. |
| 5 | `tests/phase2-navigation-context.test.cjs:218` — a missing bundled image reports failure without inventing a code or authorization | Retired O | Bundled-image path is obsolete. New Q05 deliberately breaks decoding of a real issued SVG, requires visible fallback and preserves only the genuine signed link. |
| 6 | `tests/phase2-navigation-context.test.cjs:228` — mobile QR and filters work in EN/AR, light/dark, RTL/LTR and reduced motion | Replaced G | New Q06 full 24-case EN/AR × light/dark × 320/390/768 × reduced/normal-motion signed QR matrix: visible image/link, dialog containment, inert background, native keyboard/restored identity, viewport bounds and CSP. |
| 7 | `tests/phase3-operational-ux.test.cjs:46` — interrupted edits save to recovery, require explicit restore, and retain every Basic Info field | Replaced G | P9-B interrupted supported additional-risk edits, explicit Basic recovery envelope, preserved full task fields/scope locks and account separation. Basic task fields are immutable; no free-form work title edit is reintroduced. |
| 8 | `tests/phase3-operational-ux.test.cjs:66` — quota failure never reports Saved or advances; retry succeeds without losing entries | Replaced G | P9-B Basic save QuotaExceededError: failed state, all values preserved, no advancement/server permit, unload warning; restore storage and explicit Save succeeds. |
| 9 | `tests/phase3-operational-ux.test.cjs:96` — malformed draft never silently populates or overwrites storage | Replaced G | P9-B `malformed scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 10 | Same source loop — array draft never silently populates or overwrites storage | Replaced G | P9-B `array scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 11 | Same source loop — incompatible draft never silently populates or overwrites storage | Replaced G | P9-B `incompatible scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 12 | Same source loop — wrong workflow draft never silently populates or overwrites storage | Replaced G | P9-B `wrong workflow scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 13 | Same source loop — invalid option draft never silently populates or overwrites storage | Replaced M | P9-B `invalid option scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 14 | Same source loop — invalid calendar draft never silently populates or overwrites storage | Replaced M | P9-B `invalid calendar scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 15 | Same source loop — invalid number draft never silently populates or overwrites storage | Replaced M | P9-B `invalid number scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 16 | Same source loop — legacy draft never silently populates or overwrites storage | Replaced G | P9-B `legacy scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 17 | Same source loop — stale draft never silently populates or overwrites storage | Replaced G | P9-B `stale scoped Basic envelope is explicit and byte-preserving`: real account/task keys; invalid envelopes cannot restore/write/submit. Legacy/stale require opt-in, retain bytes and scope locks, and return keyboard focus to an enabled action. |
| 18 | `tests/phase3-operational-ux.test.cjs:106` — a mismatched correction context cannot be overwritten by a new draft | Replaced G | P9-B real returned permit → correction entry → wrong correction URL: hidden/inert form and unchanged exact Basic/context bytes, server still Returned. |
| 19 | `tests/phase3-operational-ux.test.cjs:133` — edits during continuation cannot advance using an earlier validation result | Replaced M | P9-B recovered invalid additional risk and immediate supported control edit during Continue: pending navigation cancelled and persisted snapshot differs; no permission or scoring change. |
| 20 | `tests/phase5-browser.test.cjs:19` — F02 supervisor completion has contained focus, safe Escape and no duplicate decision | Replaced M | Existing authenticated `the supervisor decision dialog traps focus, closes safely with Escape and records exactly one decision`: native focus/inert/Tab/Escape + unchanged server version and approval count after close. |
| 21 | Same role loop — F02 safety completion has contained focus, safe Escape and no duplicate decision | Replaced M | Same authenticated suite, Safety role branch; preserves real decision stage/version and no duplicate write. |
| 22 | Same role loop — F02 admin completion has contained focus, safe Escape and no duplicate decision | Replaced M | Same authenticated suite, Admin role branch; Approved remains distinct from Active. |
| 23 | `tests/phase5-browser.test.cjs:28` — F05 native individual notification action, unread focus and failed save truth | Replaced M | Existing authenticated Admin notification test: server-origin notification records, native Enter, retained focus, local account-scoped read marking and failed local-save truth. Read marks are currently browser-local; no new server read-receipt persistence is claimed. |
| 24 | `tests/phase5-browser.test.cjs:32` — F06 consumed draft is not offered again; newer recovery survives | Replaced G | P9-B held real create request: double click sends once, newer recovery + additional-risk bytes survive actual server submission, reload cannot resubmit consumed bytes, exact consumed Basic is not offered, newer recovery explicitly is. |
| 25 | `tests/phase6-browser-boundaries.test.cjs:10` — recovered invalid draft cannot submit | Replaced M | P9-B recovered Basic count 51 remains disabled, can be retained as a draft but final Submit focuses exact worker-count error and creates no permit. Also recovered incomplete risk cannot continue. |

## Confirmed application defects corrected

1. **QR image decoding failure:** issued SVGs had no image-error handler, leaving a broken image. Q05 failed on missing removal/fallback. Add a localized text fallback in the existing dialog, preserve its genuine signed verification URL, and never invent verification success. No signing or authorization algorithm changes.
2. **Recovery keyboard focus:** the helper focused the first field even when task-owned fields were disabled, leaving focus on the just-hidden Recover button. Red assertions observed `recoverDraft`; focus now uses the first editable field or the existing Save Draft action.
3. **Assigned area unlocked during restore:** Basic recovery called the generic area-options updater, enabling the select. The next focus assertion observed `area`; source inspection confirmed the enabled scope field. Restore now reapplies `area.disabled` when an assigned task exists; the complete immutable-field assertion verifies this. The backend scope checks are unchanged.

No safety-critical authorization/predicate defect is asserted or fixed here. Incomplete/invalid drafts remain preservable but cannot authorize, continue or submit as valid. The recorded rejection/correction/review/activation/stop/resume/report/closure rules remain unchanged.

## Test engineering corrections and non-passing evidence

- Initial draft probe: 9 passed / 6 failures including parent, zero skips/cancellations. Incorrect risk form ID (`riskAssessmentForm` versus current `riskForm`), invisible ancestor versus child-only hidden assertion, and a helper whose Enter dispatch used Escape's virtual key code were test defects. Correct selectors/visibility/explicit native Enter preserved the intended assertions; no product fix or new wait was used for those failures.
- Targeted-02: 41 passed / 2 failures including parent, no cancellation/skip. The 14 draft subtests passed; the new real-SVG image failure was confirmed.
- Targeted-03: original recovery-focus assertions failed and newer concurrent recovery/actual submission passed. This run is red-before evidence, not acceptance.
- Targeted-04: 51 passed / 5 failures including parents. The first focus fix exposed the area-select side effect; the invented assumption that Reset retains Approved was also corrected to the original supported clear-filter contract. Actual blockade/version/status assertions were retained. All 24 QR matrix cases and the image fallback passed.
- Later targeted and complete runner results below determine acceptance. Earlier failures are never relabeled as passing complete rounds. No timeouts were raised, sleeps added to hide failures, action retries or new skips introduced.

## Safety and feature preservation

Only UI recovery focus, assigned-area lock and QR-image presentation change in application code. `PermitLifecycle`, `PermitService`, risk scoring thresholds, checklist predicates, company/site access, permission grants, signed QR server logic and all C# sources remain byte-identical to baseline. No operational lifecycle/configuration is changed.

Full acceptance includes P2-A evidence, P7-A worker/supervisor, P7-B Safety/Admin, unknown-status behavior, tasks, reports/handback, LOTO/SIMOPS/Stop Work/competence/inspections and audit. Existing owner commercial, Stripe/subscription/billing, Zoom, email/notification and AI-gate tests use controlled test doubles; they are preservation evidence, not live-provider delivery/settlement/AI acceptance. Operational AI is not enabled. PLATFORM_OWNER remains separate from company PTW access.

## Explicit limits and Release A blockers

- The backend's existing PermitQrTests verify actual persisted EXPIRED/STOPPED/CLOSED/CANCELLED and out-of-window Active records and correctly signed nonexistent ids. The new browser tests verify real Active→Stopped state; expired/future browser labels use an explicitly identified HTTP response-fault boundary. They do not claim a time-aged browser/SQL end-to-end expiry rehearsal or QR-token expiry: current tokens have no independent TTL.
- Basic scope is immutable. Interrupted user edits are tested on supported additional hazards/controls. Basic opt-in recovery, malformed envelopes, quota, account/task separation and invalid recovered count are also directly tested; no task field is unlocked to revive an obsolete free-form workflow.
- Chromium emulation is not a physical-touch, camera/print/scanner, screen-reader, Firefox/Safari or site HSE usability acceptance. No industrial compliance, penetration/load/security certification or production readiness is claimed.
- P1-B infrastructure/TLS/least privilege/key custody/recovery rehearsal remains NO-GO. S4/S5 Dev installation, D2/D3, S6, issuer privileges, live providers and deployment are not authorized. None are run by P9-B.
- Release A still needs named scope/disclosure acceptance, isolated hosted demo/TLS/security/operational setup and its applicable manual accessibility acceptance. Removing inherited test debt alone is not a deployment GO.

Rollback: reviewed source-only revert of this P9-B commit. No database rollback, reset, storage wipe or account deletion is required. Existing fixture teardown is limited to databases the existing synthetic harness created. Preserve any interrupted run's ownership evidence and investigate before manual cleanup.

## Exact source/test/reference inventory before acceptance

- `src/SafePermit.Web/wwwroot/shared/js/permit-draft.js`
- `src/SafePermit.Web/wwwroot/shared/js/permit-qr.js`
- `src/SafePermit.Web/wwwroot/worker/create-permit/basic-info/basic-info.js`
- `tests/page-loader-browser.test.cjs` (failure diagnostics only)
- `tests/legacy/p9b-inherited-scenarios.json`
- `tests/phase1-accessibility.test.cjs`
- `tests/phase2-navigation-context.test.cjs`
- `tests/phase3-operational-ux.test.cjs`
- `tests/phase5-browser.test.cjs`
- `tests/phase6-browser-boundaries.test.cjs`
- `tests/server/lists-reviews-notifications.test.cjs`
- `tests/server/p9b-draft-recovery.test.cjs`
- `tests/server/p9b-qr-accessibility.test.cjs`
- `tests/server/status-compatibility.test.cjs`
- `tests/workflow-account-cycles-browser.test.cjs`

This report and final selected evidence are additional delivery files. The P9-A runner and all backend predicates/integrations are unchanged.

## Initial targeted gate before complete-run attempts

Targeted-05: **58/58**, zero failures/cancellations/skips, real authenticated draft/QR/list suites at file concurrency 2. Targeted-06: **80/80**, zero failures/cancellations/skips, every remaining active test in the five changed historical frontend files. The removed calls are all archived skipped scenarios, not active checks. Release build: **0 errors / 5 inherited warnings**. No backend, recovery-provider, integration or safety-policy code changes were needed.


## First complete-run attempt: actual readiness precondition failure

`acceptance-01` passed the entire frontend **526/526**, zero skips/failures/cancellations. Its server/browser group then exposed the old authenticated approved-filter test's race: it waited only for an Activate button to exist and immediately asserted enabled, although P7-B correctly initially disables that button while `updateReadiness()` awaits the real `/api/safety/review/{id}` response. Actual was `disabled:true`; expected was `false`. The child and parent failures are not two application defects.

The minimum correction is confined to that test. It holds only the actual safety GET (not a fabricated success), proves the button is disabled with `data-state=pending` and canonical server status still Approved, releases the read once, then waits for actual `data-state=ready` before preserving the original enabled/id/status assertions. It adds no action retry, sleep or timeout extension. The real application guard is unchanged. The first attempt is retained as a failed, incomplete acceptance invocation and will not be counted toward two clean rounds. Final fresh runner results and the focused readiness verification follow separately.


### Completed first-attempt outcome and protocol correction

The first full invocation stopped exactly as the runner specifies after server/browser **188 pass / 3 fail / 0 cancelled / 0 skipped** (191 total). Two failure units are the approved-filter child and its parent. The third is the S3 suite's final protocol-error assertion: its seven business subtests passed, but an asynchronous intercepted response recorded `Invalid InterceptionId.` during navigation. No backend/E2E or second round ran in that invocation. It is not accepted.

The S3 fixture now tracks response-handler promises, drains them before navigation and before disabling Fetch, and asserts unexpected protocol errors only after complete teardown. The exact cancelled-interception error is classified separately only when a navigation epoch changes; it is logged as a non-delivered response, never a fabricated success. All status, no-permissive-action, report, unknown QR and error/retry assertions remain. Any same-document or other protocol error still fails. No application source, permission, status or timeout changed for these two fixture corrections.

Targeted-07 passed **19/19**, zero failures/cancellations/skips, at file concurrency 2: the complete authenticated list suite (including controlled readiness) and S3. Recorded navigation-cancelled response list was empty. The final ordering drains existing work before incrementing the navigation epoch, so an intended future navigation cannot excuse an existing unrelated error; that final ordering is checked separately in Targeted-08 and in both new complete rounds.

Targeted-08: **8/8**, zero failures/cancellations/skips, final drain-before-navigation ordering; navigation-cancelled response list empty. The second complete invocation was `acceptance-02`, with a fresh source/fixture snapshot and concurrency 2,2. No earlier isolated or incomplete invocation is counted as full acceptance.


## Second complete attempt: measured aggregate workflow deadline

`acceptance-02` stopped at frontend **525 pass / 0 fail / 1 cancelled / 0 skipped** (526 total), process exit 1. The cancelled case is the unchanged monolithic `workflow-account-cycles-browser.test.cjs` with one 100,000ms limit across account creation, three role-return/correction cycles, approvals/activation, report/acknowledgment/isolation/closure, histories and corrupt-storage handling. It is not accepted, and no server/backend/E2E group or second round ran.

The existing opt-in load evidence records **92 page loads** in both runs: acceptance-01 completed the same chain in **59.6s** (slowest navigation 2.49s); acceptance-02 hit **100.005s** (slowest 5.25s). P7-B's clean rounds completed it in **48.9s / 52.2s**, also 92 loads, slowest 1.77s / 1.83s. No functional assertion failure was recorded in the cancelled chain. These facts establish a cumulative test deadline with variable navigation times; they do not prove a specific CPU/OS/network cause or certify product performance.

Following the established P9-A theme-test composition correction, the same sequential chain is now nine named child cases with the **same 100,000ms case budget**, shared browser/data, preserved order and fail-fast parent completion checks. Every original assertion-bearing source line is retained (the permit id declaration moves to the enclosing shared state). No navigation, safety assertion, role switch, fixed wait or validation is removed or accelerated, and no per-case timeout is raised. Timings for every business stage are visible. This reports where a genuine stalled stage fails instead of cancelling all 92 navigations under one unrelated aggregate cap. It is a test-composition change, not a performance optimization or increased timeout to conceal a failed business assertion.

This adds nine Node child entries to the frontend count, **526→535**; it adds no new business functionality and is not counted as closing additional skip scenarios. The 25-case disposition remains 22 authenticated replacements and 3 obsolete retirements. The third acceptance invocation was `acceptance-03`; earlier incomplete/failed attempts stay separate.

Targeted-09 passed **11/11**, zero failure/cancellation/skip: the complete nine-stage legacy account chain and Worker sidebar ran together at file concurrency 2. The account chain took **100.49s** and retained **92 recorded page loads**; the same aggregate 100s deadline would have cancelled it despite completed business assertions. No per-case limit increased. The third acceptance attempt used `acceptance-03`, concurrency 2,2.


## Third full attempt: measured render-load contention and bounded concurrency

`acceptance-03` completed frontend **533 pass / 2 fail / 0 cancelled / 0 skipped** (535 total), exit 1. The failed loader child and its parent are one readiness assertion, not two defects. The runner correctly stopped before server/browser or round 2. All nine account-workflow stages passed. This is a failed/incomplete invocation, never a clean acceptance round.

The loader still correctly has a five-second fail-safe; the test requires `page-ready` for ordinary local pages and independently requires `maximum-timeout` for its deliberately held asset. Added failure-only diagnostics preserve that exact assertion, showing route and resource/navigation timings. Targeted-10 passed **8/8** alone. Targeted-11 was intended to pair a video test but selected a nonexistent filename; Node executed only the eight loader entries. It is another standalone result, not concurrency evidence. Targeted-12 used the actual `home-film-fullscreen-browser.test.cjs` and reproduced **12 pass / 2 fail** of 14 at concurrency 2: `/auth/login/` reached DOM readiness at **7548ms** and load at **7702ms**, after the legitimate five-second escape. Multiple local scripts took about 945–1022ms to fetch. There is no missing-resource or runtime-exception evidence here, and no claim of a specific hardware bottleneck.

The minimal response is the runner's already supported **file concurrency 1 in both complete rounds**, rather than changing the product fail-safe, accepting `maximum-timeout` as normal readiness, adding a sleep/retry or increasing deadlines. All tests and assertions still execute; heavy rendering tests no longer compete with other files for local execution resources. This is bounded functional acceptance, not a parallel-render performance certification. The repeatable concurrent readiness limitation remains explicitly disclosed. No loader, renderer or safety-policy application code is changed. The extra loader test change is diagnostic assertion context only.

Targeted-13: **14/14**, zero failures/cancellations/skips, the same loader and video tests at file concurrency 1; unchanged page-ready assertion and five-second product deadline. Final fresh complete invocation: `node tools/test-acceptance.cjs --out docs/qa/p9-b/acceptance-04 --concurrency 1,1`.


## Two-complete-round acceptance verdict

**P9-B automated coverage acceptance PASS within the documented LEGACY/synthetic scope.** The unchanged P9-A runner completed all 14 processes in two consecutive complete rounds at file concurrency 1,1. Every process exited 0, with no signal termination, test failure or cancellation. There were no automatic retries or overlapping acceptance runs. Isolated targeted passes are not counted as complete acceptance.

```powershell
dotnet build SafePermit.slnx -c Release --no-restore -v quiet
node tools/test-acceptance.cjs --out docs/qa/p9-b/acceptance-04 --concurrency 1,1
```

Run from `C:\Users\user\Desktop\SafePermit-Backend-Ready`. Backend/recovery tests use the actual Release build with `--no-build --no-restore`. The guarded fixture harness remains the sole owner of synthetic SQL setup/teardown; this is not authorization for Dev migration or real recovery. The machine and .NET/Node versions, exact expanded commands, start times, durations, log SHA-256, source/archive hashes and non-passing targeted history are in the [committed sanitized evidence ledger](../../qa/p9-b/acceptance-evidence.json).

| Group | Round 1 | Round 2 | Failed / cancelled | Skipped | Process exit / signal |
|---|---:|---:|---|---:|---|
| Frontend | 535/535 (999.9s) | 535/535 (907.8s) | 0 / 0 | 0 | 0 / none |
| Authenticated server/browser | 191/191 (1416.6s) | 191/191 (1406.6s) | 0 / 0 | 0 | 0 / none |
| Backend | 677/677 (248.2s) | 677/677 (282.8s) | 0 / 0 | 0 | 0 / none |
| Recovery mocks | 126/126 (1.9s) | 126/126 (2.1s) | 0 / 0 | 0 | 0 / none |
| E2E tasks | 13/13 (52.8s) | 13/13 (56.5s) | 0 / 0 | 0 | 0 / none |
| E2E permits | 40/40 (120.0s) | 40/40 (127.1s) | 0 / 0 | 0 | 0 / none |
| E2E server mode | 42/42 (54.5s) | 42/42 (62.0s) | 0 / 0 | 0 | 0 / none |

### Count reconciliation — no skip laundering

- Previous frontend: 551 total = **526 executed passes + 25 inherited skips**. After skip retirement the frontend retained **526 executed passes, zero skips**; the final frontend has **535 passes** because the pre-existing 92-navigation account workflow is now nine explicitly reported bounded child cases. The 25 historical nonexecuted calls have explicit retirement/replacement records. No formerly active assertion was removed to make this count. The additional nine Node entries are reporting/composition boundaries around original assertions, not nine invented new business checks. Each retains the original 100,000ms case budget; the meaningless 100s aggregate across all 92 navigations is no longer used as a page-latency SLO.
- Previous server/browser: 143. Current server/browser: **191**. The increase of 48 includes the two new Node parent tests, 17 draft/recovery subtests, 28 QR subtests (24 are the full responsive/motion matrix) and one new mixed-case blocked-Admin-filter test. These are actual browser/API checks, not static pass-count proxy tests.
- Of the original 25: **22 replaced with authenticated executable evidence (11 M + 11 G), 3 obsolete demo contracts formally retired, 0 remaining inherited skips**. The original source and exact current counterpart are retained for each row above.
- Backend 677 and recovery 126 are unchanged; each E2E round remains **13 + 40 + 42 = 95/95**. Node parent/subtest totals and E2E checks are different counting units; do not sum them into independent business scenarios.
- Build: **0 errors, 5 inherited warnings** in unchanged test sources. No warning/skip suppression. Inherited Node DEP0190 from existing fixture shell helpers remains; those helpers were not refactored within this coverage ticket.

### Browser evidence and artifact locations

The 24-case matrix asserts real rendered signed SVGs, actual link origin/token, correct direction, no document overflow, dialog bounds, native focus containment/restoration, inert background, CSP and reduced-motion behavior. Additional tests exercise real signed current-state changes/forgeries/missing references, separate HTTP error/display faults and image-decoding failure. Four selected 320px synthetic captures:

- [qr-ar-dark-320.png](../../qa/p9-b/qr-ar-dark-320.png)
- [qr-ar-light-320.png](../../qa/p9-b/qr-ar-light-320.png)
- [qr-en-dark-320.png](../../qa/p9-b/qr-en-dark-320.png)
- [qr-en-light-320.png](../../qa/p9-b/qr-en-light-320.png)

All screenshots contain synthetic records only. The bounded visual review compared EN/light and AR/dark phone dialogs; no redesign was performed. Raw full TAP/results remain locally under `docs/qa/p9-b/acceptance-04/`; raw target logs and per-run QR directories remain ignored. Selected images and the sanitized ledger are committed.

Code/fixture snapshot: **746 files**, SHA-256 `b06d4c4cce28a08a32c90970abdb40e64de6422b3485c79dc74d3fb9a965eaa2`. It matches the complete-run start and end exactly. No application, test or fixture code changed after the final runner started; only the final report and selected evidence were assembled afterwards.


### Release A decision and stopping boundary

This closes the tracked inherited automated coverage gaps for the current supported product. It is **not a Release A deployment GO** or industrial production approval. The manual/accessibility/hosting/security/disclosure/HSE/infrastructure limitations listed above remain explicit; the future lifecycle, S6 and real providers are not approved by a test pass.

The separate local P9-B commit and clean-tree result are reported to the user after final diff review. The repository-required archive is produced outside the repository from committed tracked files and checked for CRC, inventory, content and extracted JS syntax without starting the application/database. Raw machine evidence/cache/helper files are not staged. Stop after P9-B; no automatic next roadmap phase, Dev migration, G1, backup/restore, policy activation, operational AI, provider call, push or deployment.
