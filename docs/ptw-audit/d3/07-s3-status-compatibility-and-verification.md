# D3-P1 S3 — status display compatibility and verification

Reviewed on 2026-11-08 in `SafePermit-Backend-Ready`. Scope: frontend compatibility and regression coverage only.

## S2 finalization

- Reviewed the complete nine-file S2 hardening package against `ed9626f`, including the recovered Claude transition tests and [06-s2-recovery-and-verification.md](06-s2-recovery-and-verification.md).
- Only intended transaction, retry, guarded-write, acceptance-test and supporting documentation changes were present. No credential/configuration or unrelated product edits were included.
- Local S2 commit: `3a57bf143cc103da64affcecca9b91e5ff37bf49` (`Harden S2 permit transitions with atomic audit and safe retries`). The working tree was clean immediately after that commit, before S3 began. Nothing was pushed or deployed.

## Findings and implementation

| Surface / evidence | Finding and resolution |
|---|---|
| `shared/js/data-adapter.js` | Previously passed unknown API values through and some consuming screens defaulted missing values to a pending or approved state. Normalize API status through the shared display catalog; retain the authoritative raw code in `serverStatus`. Clear failed reads, show a bilingual recoverable error, expose availability so assignments cannot mistake unavailable permit data for no permit. |
| `shared/js/permit-status-display.js` | One exact-match `Map` holds all 12 existing states and the four proposed display-only states. Unknown, missing, malformed, prototype-key and case-mismatched values have explicit neutral labels, never a permissive state. Values inserted into markup are escaped or rendered as text. |
| `shared/js/work-assignments.js`, `work-assignments-ui.js` | Task API nested permits had raw uppercase states and internal record IDs, unlike the main permit adapter. Use the same labels and permit numbers, keep internal IDs/raw codes separately, preserve the existing released-permit rules. Recover task read failures visibly. Unknown states have read-only permit links; supervisor grouping uses Other rather than In progress. |
| `worker/permits/permits.js`, `permits.css` | Unknown records were counted as pending; missing values also acquired pending labels. Add a conditional Other filter/count and neutral badges; preserve normal legacy filters, sorting and navigation. Remove obsolete Completed-as-approved display grouping. |
| `shared/js/role-dashboard.js`, `shared/js/cockpit/cockpit-core.js` | Both dashboard renderers now show unknown/proposed records in a separate read-only Other panel. They are not included in approval, activation or work-action queues. Existing chart lanes remain the LEGACY lanes; the separate panel accounts for unsupported records. |
| `worker/permit-details/permit-details.js`, `worker/approval-tracking/approval-tracking.js` | Replace pending fallbacks with explicit unknown text; show a read-only next step and no inferred next approval stage for unsupported states. Existing correction and completion controls retain their exact-state guards. |
| `supervisor/permit-details/permit-details.js`, `supervisor/review-permit/review-permit.js` | Remove implicit pending fallback. Review still requires the actual supervisor-review state and existing scope/authorization. |
| `safety/permit-details/permit-details.js`, `safety/review-permit/review-permit.js`, `safety/risk-overview/risk-overview.js` | Explicit unknown text, no implicit safety-review state; exact-state decision guards retained. Risk levels are not used as lifecycle states. |
| `admin/review-permit/review-permit.js`, `admin/active-permits/active-permits.js`, `active-permits.css` | Remove Approved fallback, retain unsupported records for read-only viewing, neutral wrapping badges, no activation/closure/cancellation action for an unsupported state. Do not falsely claim a final Admin decision was recorded. |
| `shared/js/worker-updates.js`, all three reviewer `notifications/notifications.js` files | Unsupported statuses have read-only notifications. Worker historical events include the current authoritative status so an old approval event is not mistaken for current permission. Existing mark-read and supported event behavior remains. |
| `shared/js/reports.js`, `shared/css/reports.css` | Permit filter and table labels share the catalog. Preserve unsupported URL filter values on reload/language change. Keep status text readable in a scrollable table. Raw server JSON and CSV status codes are unchanged. Other report types, including owner commercial reports, keep their own vocabularies. |
| `permit-verify/permit-verify.js` | Signed verification labels/errors in both languages; unknown/proposed status cannot appear authorized even if a response incorrectly claims it. Authorization requires literal server `authorized: true` AND raw `ACTIVE`. No signature, endpoint, expiry, or server authorization rule changed. |
| `shared/js/i18n.js`, `shared/locales/{ar,en}.json` | Translate distinct permit display phrases at runtime without conflating generic invoice Issued/Completed. Both directions of language switching work; logical CSS preserves RTL/LTR. |
| 45 existing HTML pages | Load the dependency-free catalog before permit data/report consumers. Includes shared-adapter pages such as profile/settings and the owner report page because their scripts depend on that adapter; no page/route was removed. |

Paths in this section are relative to `src/SafePermit.Web/wwwroot/`.

### Proposed display vocabulary (not operational states)

| Code | English | Arabic |
|---|---|---|
| ISSUED | Issued — not started | صادر — لم يبدأ العمل |
| PRESTART_VERIFIED | Pre-start checks recorded — not started | فحوص ما قبل البدء مسجلة — لم يبدأ العمل |
| READY_TO_START | Ready to start — work not started | جاهز للبدء — العمل لم يبدأ |
| COMPLETED | Work finished — handback pending | انتهى العمل — بانتظار التسليم |

Unknown values: `Unknown permit status (CODE)` / `حالة تصريح غير معروفة (CODE)`. The optional code is bounded to 80 characters. Empty/non-string values get the label without a code. None of these displays grants an action or counts as Active/Approved.

## Boundaries preserved

- No production C# code, database schema, constraints, migrations, policies, roles, permissions, background jobs, endpoints or external provider settings changed in S3.
- `src/SafePermit.Data/Configurations/ModelConfiguration.cs` retains `CK_permits_status`: proposed/unknown states cannot be stored. `PermitLifecycle` remains LEGACY; the guarded transition rejects proposed targets.
- All status changes remain backend actions with S2 authorization, safety gates, version checks and transactional audit/outbox. Frontend visibility is not authorization.
- AI remains operationally disabled. Existing AI interfaces and mocked opt-in test coverage remain; QR, Zoom, LOTO, SIMOPS, Stop Work, Stripe, subscriptions, reporting, audit and role workspaces were retained.
- Tests use temporary local databases through the existing test fixtures/harnesses; no configured development or production data was altered. Test migrations/cleanup are confined to those randomly named disposable databases.

## Validation evidence

| Check | Final result |
|---|---|
| Full xUnit backend suite, Release | 637 passed, 0 failed, 0 skipped (4m18s) |
| Existing server-mode browser tests | 104 passed |
| New S3 browser suite, final targeted rerun | 8 passed, 0 failed; includes actual Page.reload and browser Back |
| Task end-to-end cycle | 13/13 checks passed |
| Permit end-to-end cycle | 40/40 checks passed |
| Account/server end-to-end cycle | 42/42 checks passed |
| Status catalog + existing lifecycle/status/cockpit Node tests | 34 passed, 0 failed |
| Changed JS/CJS syntax, JSON parsing and HTML script order | passed; catalog dependency present once in 45 pages |
| Whitespace and credential-pattern review | passed; no configuration or operational database changes |

The full browser run initially reported 111/112: all 104 existing tests and all seven S3 subtests passed, but the S3 parent found an error in its **test interception** (the task matcher also matched `/api/tasks/workers`). The matcher was restricted to task IDs, then the complete eight-test S3 suite was rerun successfully, including an additional real reload/Back check. No browser exception is ignored or suppressed.

The first full backend run had one obsolete source-location assertion: it expected status literals in `reports.js`, before the catalog was shared. `FeatureSurfaceTests` now verifies all legacy status entries in the shared catalog and verifies that both adapter and reports consume it. The original lifecycle VM fixture loads the new catalog dependency as the real page does. These changes preserve rather than remove the coverage.

Commands (PowerShell; existing local test fixtures only):

```powershell
dotnet test tests/SafePermit.Web.Tests -c Release --no-restore --verbosity quiet
$env:Configuration = 'Release'
$env:SAFEPERMIT_TEST_SERVER = 'localhost'
$env:SP_SERVER_TEST_SLOTS = '2'
node --test --test-concurrency=2 tests/server/*.test.cjs
node --test tests/server/status-compatibility.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
node --test tests/permit-status-display.test.cjs tests/v13_6-cockpit.test.cjs tests/v13_1-permit-status.test.cjs tests/v12_5-lifecycle.test.cjs
```

Final logs are local TEMP artifacts prefixed `SafePermit-S3-`: `backend-final.log`, `browser-full.log` (initial full pass with the corrected fixture issue explained above), `browser-targeted-navigation.log` (final S3 suite), `e2e-tasks.log`, `e2e-permits.log`, `e2e-server.log`, and `model-unit.log`. Backend TRX: `%TEMP%/SafePermit-S3-full/s3-final.trx`.

Browser compatibility tests intercept read responses only to simulate the four proposed codes, unknown codes, null and prototype-like strings. Those values are NEVER written into database rows or enabled as transitions. Separate backend tests deliberately attempt invalid writes on disposable databases and assert the existing constraint rejects them, leaving the original status/version/audit intact. They compare the real permit, report JSON, report CSV and signed QR for a real Active permit and reject a tampered token.

The targeted browser suite exercises Worker assignments, all four role dashboards and notifications, review buttons, details/tracking, Admin permit control, filtering/sorting/empty search, URL navigation/reload, Arabic/English, phone/desktop, report failures/retry/empty results, QR fail-closed behavior, permit/task API failures and recovery. Existing browser/E2E suites cover legacy work cycles and feature preservation.

### Browser artifacts

Screenshots are local QA artifacts under the ignored directory `docs/qa/s3-status-compatibility/` (not committed):

- `worker-assignments-ar-phone.png`
- `report-unknown-en-desktop.png`
- `report-unknown-ar-desktop.png`
- `qr-ar-desktop.png`

These show synthetic fixtures and simulated unsupported statuses, not operational D3 records. Desktop Arabic report and phone assignment screenshots were visually reviewed; status-column width was adjusted after the first review.

## Limits / remaining work

- This is display compatibility, not certification of safety procedures or approval of the staged model. S4 and later work require a separate user instruction; no further D3 implementation was started.
- LEGACY fixed-stage operational queues/graphs continue to represent their existing states. Unsupported records are available through the read-only Other panels/lists/details/reports rather than inserted into a new operational queue.
- Automated browser coverage uses Chromium/Edge through CDP; screen readers, physical touch devices and every browser engine were not tested.
- Existing build/analyzer warnings and Node DEP0190 in the pre-existing test launcher are separate tooling debt; no dependency or launcher changes were made for S3.
- Rollback is a reviewed revert of the separate S3 commit only. No schema/data rollback is needed. Retain S2 hardening. Do not reset or drop a database to roll back this frontend change.

## Exact S3 file manifest

- `docs/ptw-audit/d3/00-consolidated-architecture-and-roadmap.md`
- `docs/ptw-audit/d3/07-s3-status-compatibility-and-verification.md` (new)
- `src/SafePermit.Web/wwwroot/admin/active-permits/active-permits.css`
- `src/SafePermit.Web/wwwroot/admin/active-permits/active-permits.js`
- `src/SafePermit.Web/wwwroot/admin/active-permits/index.html`
- `src/SafePermit.Web/wwwroot/admin/dashboard/index.html`
- `src/SafePermit.Web/wwwroot/admin/notifications/index.html`
- `src/SafePermit.Web/wwwroot/admin/notifications/notifications.js`
- `src/SafePermit.Web/wwwroot/admin/pending-permits/index.html`
- `src/SafePermit.Web/wwwroot/admin/permit-types/index.html`
- `src/SafePermit.Web/wwwroot/admin/profile/index.html`
- `src/SafePermit.Web/wwwroot/admin/reports-audit/index.html`
- `src/SafePermit.Web/wwwroot/admin/reports/index.html`
- `src/SafePermit.Web/wwwroot/admin/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/admin/review-permit/review-permit.js`
- `src/SafePermit.Web/wwwroot/admin/settings/index.html`
- `src/SafePermit.Web/wwwroot/admin/sites-areas/index.html`
- `src/SafePermit.Web/wwwroot/admin/users/index.html`
- `src/SafePermit.Web/wwwroot/permit-verify/index.html`
- `src/SafePermit.Web/wwwroot/permit-verify/permit-verify.js`
- `src/SafePermit.Web/wwwroot/platform-owner/reports/index.html`
- `src/SafePermit.Web/wwwroot/safety/controlled-resume/index.html`
- `src/SafePermit.Web/wwwroot/safety/dashboard/index.html`
- `src/SafePermit.Web/wwwroot/safety/history/index.html`
- `src/SafePermit.Web/wwwroot/safety/notifications/index.html`
- `src/SafePermit.Web/wwwroot/safety/notifications/notifications.js`
- `src/SafePermit.Web/wwwroot/safety/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/safety/permit-details/permit-details.js`
- `src/SafePermit.Web/wwwroot/safety/profile/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-permit/review-permit.js`
- `src/SafePermit.Web/wwwroot/safety/review-queue/index.html`
- `src/SafePermit.Web/wwwroot/safety/risk-command-center/index.html`
- `src/SafePermit.Web/wwwroot/safety/risk-overview/index.html`
- `src/SafePermit.Web/wwwroot/safety/risk-overview/risk-overview.js`
- `src/SafePermit.Web/wwwroot/shared/css/reports.css`
- `src/SafePermit.Web/wwwroot/shared/js/cockpit/cockpit-core.js`
- `src/SafePermit.Web/wwwroot/shared/js/data-adapter.js`
- `src/SafePermit.Web/wwwroot/shared/js/i18n.js`
- `src/SafePermit.Web/wwwroot/shared/js/permit-status-display.js` (new)
- `src/SafePermit.Web/wwwroot/shared/js/reports.js`
- `src/SafePermit.Web/wwwroot/shared/js/role-dashboard.js`
- `src/SafePermit.Web/wwwroot/shared/js/work-assignments-ui.js`
- `src/SafePermit.Web/wwwroot/shared/js/work-assignments.js`
- `src/SafePermit.Web/wwwroot/shared/js/worker-updates.js`
- `src/SafePermit.Web/wwwroot/shared/locales/ar.json`
- `src/SafePermit.Web/wwwroot/shared/locales/en.json`
- `src/SafePermit.Web/wwwroot/supervisor/active-supervision/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/assignments/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/dashboard/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/history/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/notifications/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/notifications/notifications.js`
- `src/SafePermit.Web/wwwroot/supervisor/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/permit-details/permit-details.js`
- `src/SafePermit.Web/wwwroot/supervisor/profile/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/review-permit/review-permit.js`
- `src/SafePermit.Web/wwwroot/supervisor/review-queue/index.html`
- `src/SafePermit.Web/wwwroot/worker/approval-tracking/approval-tracking.js`
- `src/SafePermit.Web/wwwroot/worker/approval-tracking/index.html`
- `src/SafePermit.Web/wwwroot/worker/create-permit/basic-info/index.html`
- `src/SafePermit.Web/wwwroot/worker/create-permit/review-submit/index.html`
- `src/SafePermit.Web/wwwroot/worker/create-permit/risk-assessment/index.html`
- `src/SafePermit.Web/wwwroot/worker/create-permit/safety-checklist/index.html`
- `src/SafePermit.Web/wwwroot/worker/dashboard/index.html`
- `src/SafePermit.Web/wwwroot/worker/notifications/index.html`
- `src/SafePermit.Web/wwwroot/worker/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/worker/permit-details/permit-details.js`
- `src/SafePermit.Web/wwwroot/worker/permits/index.html`
- `src/SafePermit.Web/wwwroot/worker/permits/permits.css`
- `src/SafePermit.Web/wwwroot/worker/permits/permits.js`
- `src/SafePermit.Web/wwwroot/worker/profile/index.html`
- `src/SafePermit.Web/wwwroot/worker/safety-guidance/index.html`
- `src/SafePermit.Web/wwwroot/worker/tasks/index.html`
- `tests/SafePermit.Web.Tests/FeatureSurfaceTests.cs`
- `tests/SafePermit.Web.Tests/PermitsTests.StatusCompatibility.cs` (new)
- `tests/permit-status-display.test.cjs` (new)
- `tests/server/status-compatibility.test.cjs` (new)
- `tests/v12_5-lifecycle.test.cjs`
