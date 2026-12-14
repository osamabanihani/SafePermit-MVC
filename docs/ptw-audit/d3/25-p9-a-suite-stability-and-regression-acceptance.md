# P9-A — full-suite stability and regression acceptance

2026-11-09, Asia/Amman. Baseline `64badf1`. Repository `C:/Users/user/Desktop/SafePermit-Backend-Ready`. This phase changes QA code/documentation only. It authorizes no subsequent PTW, infrastructure or deployment phase.

## 1. Evidence and diagnosis

Read [P7-A report](24-p7-a-worker-supervisor-ux-verification.md), [master roadmap](16-master-development-and-production-roadmap.md), its retained full-suite logs under `docs/qa/p7-a/verification/`, actual browser/server helpers, commercial page initialization and theme implementation. No existing knowledge graph was available; direct source and execution evidence were used. No dependency was installed for that optional inspection.

### Billing — confirmed asynchronous-readiness race in the test

`tests/server/commercial-payments.test.cjs` previously waited only for `#billingProfileForm` to exist, filled it, then invoked `requestSubmit()`. `wwwroot/shared/js/commercial.js:init()` awaits `repo.getBilling()`, optionally populates the saved profile and renders invoices **before** binding the profile's submit handler; only at the end does it enable submit controls. A complete document/page-loader is not the completion of that asynchronous API read. `requestSubmit()` bypasses a disabled submit button: it can run before the handler exists, unlike clicking the disabled native button. Late prefill can also overwrite test entries made before readiness.

P7's exact first failure was `timeout: profile saved`; requestId/invoice then remained undefined and subsequent tests cascaded. The 7 counted failures were the initial child, five dependent children and their failing parent. This is not evidence of seven separate billing defects. Random database names, disposable browser profiles, distinct host/provider ports and separate API cookie jars were inspected; no collision/shared-record explanation was found for that failure.

**Deterministic before evidence:** the initial P9 reproduction held the real `GET /api/billing` using CDP `Fetch.requestPaused`, observed an existing form and disabled submit button, and observed a programmatic submit whose `defaultPrevented` was false. A test-only document listener prevented the native navigation so no fixture values entered a query string. It then released the GET, waited for enabled controls, clicked the real Save button and verified the profile through the actual API. That reproduction passed without arbitrary sleeps. Its original source/log are retained locally as `baseline-readiness-reproduction.cjs` / `baseline-controlled.log` in `docs/qa/p9-a/`.

**Correction:** `tests/helpers/billing-ready.cjs` waits for the existing submit-enabled state. The payment test uses it before entering/submitting values; all save, quotation, checkout, signature, replay and isolation assertions remain. The permanent `commercial-readiness.test.cjs` holds the initial response, verifies that the shared wait does **not** resolve for DOM existence, then releases it and verifies native-click save plus server persistence. It does not permanently require the old implementation's missing handler or fake API success.

This establishes a concrete flaw in the test's readiness precondition. It does not reconstruct a missing network trace from P7, prove that every possible billing latency is harmless, or claim a new live payment-provider acceptance. Product billing code was not changed.

### Theme — confirmed aggregate deadline, not a theme assertion failure

The old root test had one 90,000ms deadline around five preceding subtests plus all four roles × three viewport/language/motion cases. `theme.js` uses real 1300ms transitions. The role matrix alone executes **16 animated transitions, 8 reduced-motion changes and 24 role/login navigations**, plus current-state/no-extra-transition assertions. P7's first five subtests took 13,573.575 + 4,318.3048 + 4,631.7584 + 4,733.8564 + 3,178.921ms (30,436.416ms). The role child was cancelled after 58,485.184ms; the parent ended at 90,016.205ms. It was a cumulative parent deadline, with no failed theme assertion reported.

P9's unmodified affected-files controlled baseline completed 18/18 tests, with theme parent ~56.46s and billing parent ~50.64s. This further measures sensitivity but does not, by itself, certify a full suite. The precise machine-resource attribution of P7's extra elapsed time is not proven; CPU, browser load, SQL/build contention are not relabeled as independently confirmed application defects.

**Correction:** keep the original 90s deadline for the first group and for each independent role case, each with its own browser/cleanup. All role/viewport/language/motion combinations and assertions remain; product animation duration, stored preference behavior and motion settings are unchanged. This fixes aggregate test composition and state isolation rather than raising the existing deadline, accelerating animations or adding retries/sleeps/skips. The reported test total rises by three because one matrix child becomes four independent role cases.

### Orchestration — remove uncontrolled cross-suite overlap

The P7 commands allowed frontend, server-browser and backend fixture workloads to overlap. The server harness already has bounded server slots/build serialization, but static browser tests and backend fixtures do not participate in that server-only limit. The old theme budget therefore included unrelated machine workload. An isolated rerun is insufficient regression acceptance.

`tools/test-acceptance.cjs` provides one awaited sequence across **all complete suites**, a live-owner lock, new output directories, per-command exit codes/times and bounded browser file concurrency. It never retries a failed suite: the first nonzero exit stops the sequence and remains in `results.json`. A second runner refuses the lock rather than evicting a slow run. There is no age-based lock theft, timeout increase, name-filter exclusion or hidden test omission. This is a reproducible execution envelope, not a performance benchmark or proof against arbitrary external system saturation.

The live CLI refusal was also exercised during round 1: a second runner exited **1 / EEXIST** before creating `concurrent-must-not-exist` or starting tests. `concurrent-refusal.log` records that expected negative result separately from suite acceptance. Unit tests cover the same ownership boundary, sequential dispatch and first-failure stop behavior.

### Historical screenshot side effect — isolated after the full browser rounds

Both full runs also revealed that `p7-journey.test.cjs` saved its new screenshots over the **tracked P7 delivery evidence**. Four images became modified solely from the approved test runs (the starting tree was clean). Their rerun copies were retained under `docs/qa/p9-a/p7-recognized-rerun-images/`, then only those four generated modifications were restored to HEAD; no user source edit was reset. P7 captures now use a uniquely created ignored `docs/qa/p7-a/runs/run-*` directory, prepared before starting the fixtures so an artifact-path error cannot leak them. No scenario/assertion/application behavior changed. This artifact-only adjustment happened after the two full browser runs; a separate real P7 rerun verifies the final path and unchanged tracked images. It is not disguised as another full-suite run.

## 2. Exact changes

- `tests/server/commercial-payments.test.cjs`: await actionable readiness before editing/submitting; original behavioral assertions retained.
- New `tests/helpers/billing-ready.cjs`: shared observable-ready wait.
- New `tests/server/commercial-readiness.test.cjs`: held-response regression, actual UI save and API persistence.
- `tests/animated-theme-toggler.test.cjs`: independent role/browser cases, original deadlines/coverage/motion retained.
- `tests/server/p7-journey.test.cjs`: unique per-run screenshot directory; preserve committed historical captures. The final artifact-only change is verified separately as disclosed above.
- New `tools/test-acceptance.cjs`: non-overlapping full-suite acceptance and durable results; no SQL/production operations of its own.
- New `tests/qa-acceptance-runner.test.cjs`: complete plan inventory, bounded/nonoverlapping dispatch, first-failure/no-retry behavior and concurrent lock refusal.
- This report, [25-skip inventory](26-p9-a-inherited-skip-inventory.md) and sanitized evidence manifest.

No application JS/CSS/HTML, C#, dependency, API, model, SQL, migration, recovery-provider or environment configuration file changed. No legacy skip was edited. Test-only credentials and names are synthetic; no secrets or personal records are added to documentation.

## 3. Reproducible acceptance

Build prerequisite (no database operation):

```powershell
cd C:\Users\user\Desktop\SafePermit-Backend-Ready
dotnet build SafePermit.slnx -c Release --no-restore -v quiet
node tools/test-acceptance.cjs --out docs/qa/p9-a/acceptance-01 --concurrency 1,2
```

The evidence folder must be **new**; use another clearly named suffix for an independent run. The runner refuses overwriting a previous folder. Do not launch other full suites alongside it. For each round it executes frontend → server-browser → backend → recovery tests → E2E tasks → E2E permits → E2E server-mode. Round 1 uses one browser test file at a time; round 2 uses at most two. Backend/E2E never overlap either browser suite. `Configuration=Release` preserves an existing Debug host; `SP_SERVER_TEST_SLOTS` matches each round's browser bound. `SP_TRACE_LOADS` records route/load durations only, without request bodies/cookies/secrets.

The output directory's parent must already exist (for example create `docs/qa/p9-a` using `New-Item -ItemType Directory -Force` on a fresh clone). Missing executable/build/startup errors are hard failures, not retries. A stale lock left by an interrupted process requires operator inspection; the runner does not assume age means ownership has ended.

The exact expanded commands, start times, durations and exit codes are in the evidence `results.json`; raw TAP/log files and per-browser load summaries are local ignored artifacts under that folder. All suites are complete globs, not selected passing tests. The recovery suite uses synthetic fakes/mocks; it is **not** an actual SQL backup/restore, trusted-TLS recovery-provider acceptance or G1 rehearsal.

### Recorded results

Two consecutive complete acceptance rounds finished with **all 14 commands exiting 0**, no assertion failures or cancellations, and no automatic retry. Round 1 browser-file concurrency = 1; round 2 = 2. The same 25 inherited frontend skips remain in each round.

| Complete suite | Round 1 | Round 2 |
|---|---|---|
| Frontend | **522 passed / 25 skipped**, 757.5s | **522 passed / 25 skipped**, 405.2s |
| Server-browser | **134 passed / 0 skipped**, 897.3s | **134 passed / 0 skipped**, 476.2s |
| Backend | **677 passed / 0 skipped**, 182.1s | **677 passed / 0 skipped**, 181.1s |
| Recovery mocks | **126 passed / 0 skipped**, 1.4s | **126 passed / 0 skipped**, 1.3s |
| E2E tasks | **13/13 checks passed**, 46.1s | **13/13 checks passed**, 44.9s |
| E2E permits | **40/40 checks passed**, 127.9s | **40/40 checks passed**, 125.4s |
| E2E server-mode | **42/42 checks passed**, 54.6s | **42/42 checks passed**, 54.1s |

These counts include Node parent/subtest accounting and must not be added together as a count of independent business scenarios. Each E2E round completed **95/95** checks (13 + 40 + 42). The final screenshot-directory-only change is covered separately below; these full runs did not include that late artifact-path adjustment.

Final artifact-path check: **P7 6/6 passed**, 41.7s, with **7 new PNGs** in `docs/qa/p7-a/runs/run-RZijk1/` and **zero changed tracked P7 images**. The earlier rerun images were retained separately. The live existing-output-directory negative check returned the expected exit 1 and left the acceptance results SHA-256 unchanged. This negative refusal is separate from the 14 successful suite commands.

Environment recorded from this machine: Node **24.21.0**, .NET SDK **10.0.403**, Chromium/Chrome **156.0.8078.80**, Windows; no `SAFEPERMIT_TEST_SERVER` override was present. The build/test configuration is Release.

**Scoped acceptance:** the functional full suites passed consecutively under both reproducible configurations; the final artifact-only path correction passed its affected real-browser suite separately. No remaining failed/cancelled check was observed. The 25 inherited skips/coverage debts, retained warnings and external/HSE acceptance limits below still apply. This is not a production-readiness or arbitrary-load certification. See the tracked [sanitized evidence manifest](../../qa/p9-a/results.json) for exact commands, durations, hashes and the late artifact-change boundary.

The initial build reported five inherited C#/xUnit warnings and zero errors. Warnings are retained, not suppressed. Existing Node DEP0190 warnings from historical shell-based fixture process helpers remain in raw logs; the new runner spawns directly without a shell.

## 4. Skips and remaining coverage

The [inventory](26-p9-a-inherited-skip-inventory.md) identifies every one of the 25 expanded skips: 3 obsolete demo assertions, 11 applicable cases needing modernized fixtures, 11 exact-coverage gaps needing current server replacements. No valid conditional skip was found. Existing server dialog/list/notification/signed-QR tests are mapped individually; partial coverage is explicitly not called a replacement pass. All 25 remain visible, justified as inherited test debt rather than silently deleted/reclassified in execution. Restoration priorities are recovery/quota/conflicting-envelope cases followed by the signed-QR mobile/focus matrix.

Physical devices, screen readers, Firefox/Safari, live-provider delivery/financial settlement, load/security certification and qualified industrial HSE acceptance are outside this QA execution. No skipped or unperformed case is certified by a passing suite.

## 5. Feature preservation and safety boundaries

| Existing capability | Verification evidence |
|---|---|
| P7 Worker/Supervisor, correction, report/ack/closure | Full `p7-journey`, worker/supervisor/layout/navigation suites and task/permit E2Es |
| P2 evidence; Admin/Safety; unknown/future states; LEGACY guards | `permit-evidence`, `status-compatibility`, readiness, admin/safety suites, backend/E2Es |
| Owner separation, Stripe/subscriptions/billing | Complete commercial payment, payment recovery, owner-commercial, reports and backend suites with local fake providers |
| Theme/preferences/RTL/LTR | All original theme assertions/cases retained; full root suite and server responsive regressions |
| Signed QR | Real signing/live-standing/forgery/refusal/CSP/status tests, not a fabricated reference approval |
| Zoom; notifications/email; reporting/audit | Meetings/password recovery/reports/notification browser/backend tests using local stubs, no live delivery |
| AI restrictions, LOTO/SIMOPS/Stop Work, risk/inspections | AI-off and explicitly test-only mock-provider suites, backend and safety E2Es; no operational activation or policy change |
| Recovery | Existing mock-based recovery suite and unchanged provider code; P1-B remains NO-GO |

Tests use only the pre-existing guarded random `SafePermit_T_*`, `SafePermit_Test_*`, `SafePermit_E2E_*` synthetic fixtures and their own disposable Chromium profiles. Fixture setup/teardown remains owned by those existing harnesses. No test targets SafePermit_Dev. No existing user database, SQL setting, account/permission, certificate/service, backup/restore or migration was operated on. Applying historical migrations to isolated fixtures is not approval to migrate Dev. Historical test TLS settings are not trusted recovery-provider evidence. The running user Web host was not stopped.

Rollback: revert this P9-A source commit; no database Down/reset, record deletion, storage clear, application rollback or configuration change is needed. Generated evidence stays outside operational paths. If a runner is interrupted, inspect its recorded PID/owned fixture processes before any manual cleanup; this tool does not auto-delete databases or claim successful cleanup of a killed process. Do not remove a live owner's lock.

Stop after the separate local P9-A commit and a clean working tree. No push/deployment or subsequent phase is implied.
