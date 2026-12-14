# Legacy browser-local mode: audit, decision and removal plan (phase 12)

Evidence is generated, not typed: `node tools/audit-legacy.cjs --markdown` (full tables in `LEGACY-AUDIT.md`), `node tools/audit-unused.cjs`, and the test runs listed in the phase report.

## 1. What is still there (measured)
- **278 browser-storage references in 59 published scripts.** 15 of those scripts have a server branch (the account, data adapter, assignments, safety store, contact, commercial and owner modules); the other 44 keep browser-local code that the server-mode adapters neutralise (permit keys answer from the server copy and ignore writes) or that stores drafts and other per-page state.
- 93 distinct key literals found by a text scan (the heuristic ignores the common `safePermit` prefix): 60 look like business data (permits, decisions, accounts, safety records, commercial preview), 15 are drafts or one-shot values, 5 are clearly preferences (language, theme, sidebar pin) and 13 could not be classified by name (several are decision or settings records and count as business data). Preferences (theme, language, sidebar pin, page-transition flags) are kept by design and are **not** business data. The classification is by key name and needs a manual pass in stage 4 of the plan.
- **Tests:** 92 test files (536 runner tests: 511 pass, 25 skipped with reasons in `docs/qa/PHASE5-SKIPPED-TESTS.md`). They run against the static site in `Auth:Mode=local` conditions. Heuristic classification by file name (see `LEGACY-AUDIT.md`): **P** 21 files independent of local data, **S** 31 files whose rules are enforced and tested on the server, **U** 35 files of UI behaviour that is only tested with local data, **L** 5 files of local-only behaviour.
- **Unused files:** none. Every one of the 223 published scripts and styles is referenced by a page, a script or a test (`audit-unused.cjs`: 0 unreferenced).
- **Production behaviour:** `Auth:Mode=local` is refused outside Development (startup validation), no demo data ships (phase 5 guard `no-demo-data.test.cjs`), and in server mode every business read and write goes to `/api/*`.

## 2. Decision for phase 12: local mode is RETAINED, with a boundary, and removal is staged
Removing it now would delete code that 511 passing tests exercise and whose UI behaviour (accessibility, navigation, validation, i18n, safety dialogs) has **no server-mode equivalent yet**. The rule of this phase was "do not delete until equivalent behaviour is verified". It is not, for categories U and S, so nothing that carries production-relevant UI behaviour was removed. What was done instead:
1. The audit above, with a per-file category.
2. A real defect found by the audit was fixed: the older "Export Audit CSV" button wrote cells without formula-injection protection (`reports-audit.js`); regression test `tests/admin-audit-csv.test.cjs`.
3. The new reporting and export code is server-only (no browser-local path) and old preview wording was left only where its feature is not yet real.
4. The boundary is enforced: production refuses local mode; the data adapters answer from the server in server mode.

## 3. Staged removal plan (each stage ends green and is committed)
| Stage | Work | Evidence needed before deleting | Effort |
|---|---|---|---|
| 1 | Build a **server-mode runner** for the legacy UI tests: a helper that starts the real host (the existing `tests/server/harness.cjs`), seeds through the APIs instead of `localStorage`, and lets a legacy test call `seed({...})` unchanged | the same test passes in both modes | 1–2 weeks |
| 2 | Migrate category **U** files (35, about 260 calls) to the runner in batches by workspace (worker, supervisor, safety, admin, owner), keeping each assertion | each batch green in server mode | 3–5 weeks |
| 3 | For category **S**, add one server-mode smoke per page (loads, shows the records, one action) and retire the local duplicates whose rule is already covered by xUnit (`PermitsTests`, `TasksTests`, `SafetyRecords`, `CommercialTests`, `EmailTests`, E2E scripts); record each retirement in a table with the covering test name | covering test named per retired test | 1–2 weeks |
| 4 | Remove local branches module by module (accounts, data adapter, assignments, safety store, contact, commercial/owner preview, business stores), deleting their category **L** tests with the module | grep shows no business key left (`audit-legacy.cjs`), server suite green | 2–3 weeks |
| 5 | Remove `Auth:Mode` and the static-site test host; keep preferences storage | full regression | 2–3 days |

Candidates ready first (small, self-contained): the owner/commercial local preview (`owner-repository` and `commercial-repository` local branches, `business-preview-store`, `business-billing-preview`): 6 legacy test files (10 tests) cover its UI (dashboard maths, motion, malformed-response handling) and need migration (stage 2) before the branches go; the commercial *rules* they used to test are covered by `CommercialTests` (30 tests) and the browser tests in `tests/server/`.

## 4. Dependencies to document before any removal
`data-adapter.js` (storage shims for permit keys) ← used by 30+ pages; `work-assignments.js` / `safety-suite-store.js` / `account-onboarding.js` (server adapters sit in the same files as the local code); `session-sidebar.js` and `shared.js` (read `safePermitCurrentRole`, `safePermitAccountSession:v1` for the sidebar identity); wizard pages (`worker/create-permit/*`, `permit-draft.js`) keep drafts in local storage by design until a server draft API exists.

## Phase 13 status

Owner/commercial browser-local preview removed and its two legacy tests retired; worker/admin/safety batches migrated to `tests/server/ui-*.test.cjs`. Per-file status and the remaining work: `docs/legacy/TRACEABILITY.md`.
