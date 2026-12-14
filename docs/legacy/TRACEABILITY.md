# Legacy test → server-mode traceability (phase 13)

Baseline: `docs/legacy/LEGACY-AUDIT.md` and `docs/legacy/LEGACY-REMOVAL-PLAN.md` (phase 12). Counts come from `node tools/audit-legacy.cjs --summary`.
Rule applied throughout: **a legacy test is only retired when the code it exercised is removed, or when its production-relevant assertions run in server mode.** No test was deleted to improve a count.

## Server-mode browser harness

`tests/server/ui-harness.cjs` starts the real ASP.NET Core host on a throwaway database, creates one company with an account for every role through the supported APIs, and drives a real browser. Permits at any stage (`ui.permit('ACTIVE' | 'STOPPED' | 'RETURNED' …)`), tasks (`ui.task()`), phone/Arabic/dark presets and a CSP-violation collector are built in. Nothing is seeded into `localStorage`.

## Migrated to server mode (assertions preserved, data created through the real API)

| Legacy test (kept until its whole local flow is gone) | Server-mode replacement | What was kept | What was not carried over, and why |
|---|---|---|---|
| `worker-navigation-states-browser` | `tests/server/ui-worker.test.cjs` "navigation states" ×2 | signed-out redirect, honest empty state, every status filter shows exactly its permits, counters, rejected row, approval-tracking empty state, session survives page visits | cases that seeded browser-local accounts or permits (the setup no longer exists in server mode) |
| `worker-sidebar-clarity-browser` | `ui-worker` "sidebar" | unique ids, three sections, home first, own icon, ≥44px action, `aria-current` per status, phone/Arabic/dark without overflow, other roles keep their own navigation | none |
| `worker-nine-findings-browser` | `ui-worker` "updates", "task scope", "outcomes" | unread counts and mark-read persistence, locked task scope, next-step texts for returned/approved permits, phone layout, no page errors, no CSP violation | findings that depend on local-only storage layout |
| `admin-permit-views-browser` | `tests/server/ui-admin-safety.test.cjs` "admin permit views" | three separate views, counters, lists, filter visibility | none |
| `admin-cycle-browser` | `ui-admin-safety` "admin cycle" | no self-lockout, only real pending approvals, no sample audit events, activation audited exactly once with the actor | local account-creation steps (covered by xUnit `AuthTests`/`UsersAndPagesTests`) |
| `safety-resume-worklist-browser` | `ui-admin-safety` "controlled resume worklist" | next step close → request after closing the stop-work case, form prefill, stop-work centre headings | none |
| `safety-dashboard-clarity-browser` | `ui-admin-safety` "safety dashboard clarity" | hazards counted not scored, compare table 16 → 4, keyboard inspect, Arabic phone dark, record unchanged | none |
| `supervisor-cycle-browser` | `tests/server/ui-supervisor.test.cjs` ×6 | stopped permits listed but not counted active, work titles never run as markup, review is read-only past the supervisor stage and a forced click changes nothing, queue figures, assignment cards, history/notifications without invented facts, phone/Arabic/dark, no CSP violations | another supervisor's permits and past-end permits (need a second supervisor / a clock): covered by xUnit `PermitsTests.Isolation` and expiry tests |
| `workspace-navigation-browser` | `tests/server/ui-navigation.test.cjs` (4 role subtests + signed-out + deactivated account) | public information pages keep each role's session and offer the way back, guidance stays inside the worker workspace, no redundant sign-in link, a lingering role preference signs nobody in, a deactivated account is refused by the server | `mustChangePassword` navigation case (covered by `first-login` tests and xUnit `AuthTests`) |
| `worker-cycle-acceptance-browser` (partial) | `ui-navigation` "worker lists keep their context" | status-scoped no-match feedback and clear action, phone/Arabic/dark without overflow | browser draft shelf, stale-draft and storage-quota cases and screenshot capture: drafts are a legitimate browser-local convenience, so the legacy test stays for them |
| `commercial-pages-browser` | `tests/server/ui-owner-commercial.test.cjs` "commercial pages" + xUnit `CommercialTests` | pricing link, idempotent demo request, Arabic, phone, failure retention, billing page, worker 403, server invoice display | the "saved in this browser only" wording (the mode no longer exists) |
| `platform-owner-cycle-browser` | `ui-owner-commercial` "owner cycle" ×3 | every step through the real owner forms, bad decimal refused (400 `INVALID_INPUT`), wrong order refused (`ACCEPT_QUOTE_FIRST`, `PAYMENT_FIRST`), mobile drawer inert/modal/focus trap/Escape, company sees its result, company records untouched, owner code never reaches company pages | the browser-local consent sign-in |

Server-mode totals: 41 browser subtests in 6 files (`ui-worker` 7, `ui-admin-safety` 5, `ui-owner-commercial` 8, `ui-supervisor` 7, `ui-smoke` 6, `ui-navigation` 8), all run with `Configuration=Release node --test tests/server/*.test.cjs`.

## Server smoke coverage for the S-category pages

`tests/server/ui-smoke.test.cjs` opens every navigation destination of the worker, supervisor, safety and admin roles (about 60 pages) as that role against the real server with permits at every stage present: the page must stay put, render, and raise no script error or CSP violation; a worker is also refused on other roles' pages and the admin API (403). This covers the UI half of the S-category files (contact, closure/activation, expiry, completion report, task hazards, settings, assignments). Their rule-level assertions stay covered by xUnit and the E2E scripts. The 29 legacy S files are **kept** (they still pass) because a page-opens smoke is weaker than their per-flow assertions; they retire with local mode.

## Retired (files deleted) with justification

| Retired file | Why it is safe |
|---|---|
| `tests/commercial-pages-browser.test.cjs` | It exercised `business-preview-store.js` / `business-billing-preview.js` / the local branch of `commercial-repository.js`, all removed in this phase. Its behaviour is covered in server mode (table above) and by xUnit commercial/payment tests. |
| `tests/platform-owner-cycle-browser.test.cjs` | Same stack (`SafePermitBusinessPreview`, local owner repository and consent sign-in). Covered by `ui-owner-commercial` and the owner API tests. |

## Removed legacy modules

| Module | Why removal was safe |
|---|---|
| `shared/js/business-preview-store.js` | browser-only owner/commercial records; no page loads it any more; server mode uses `/api/owner/*` |
| `shared/js/business-billing-preview.js` | browser-only billing preview; the billing page uses the server commercial API |
| local branch of `platform-owner/owner-repository.js`, `owner-access.js` | replaced by an explicit "unavailable" stub that rejects with `SERVER_REQUIRED`; the server branch and the test-injected fixture guard (`if(root.X)return;`) are unchanged |
| local branch of `shared/js/commercial-repository.js` | same stub; server branch unchanged |
| `data-commercial-demo` notices, `business-preview-store.js` script tags (11 pages) | described a mode that no longer exists |
| `enterPreview` consent sign-in branch in `owner.js` | server mode uses the real owner sign-in form |

Kept on purpose: the three fixture-injecting owner UI tests (`platform-owner-readiness-browser`, `-dashboard-browser`, `-dashboard-motion-browser`) and `platform-owner-dashboard.test.cjs`. They provide their own repository before the page script runs, so they do not depend on browser-local data. The audit tool now classifies them (and `admin-audit-csv`) as **P**.

## Status of every remaining legacy file

| Category | Files | Status |
|---|---|---|
| P (independent) | 26 | keep as they are; all pass |
| S (rules enforced on server) | 29 | page-level server smoke added (`ui-smoke`); local tests kept (see above) |
| U (UI only tested locally) | 31 | 9 fully or partly migrated above (legacy copy kept because the local-mode pages they drive still exist); remaining: `phase1-accessibility`, `phase2-navigation-context`, `phase3-operational-ux`, `phase5-browser`, `phase6-browser-boundaries`, `phase6-save-state`, `risk-clarity`, `risk-guide`, `risk-selection-meaning`, `workflow-account-cycles`, plus the vm-based `phase5-integrity`, `phase6-validation`, `safety-cycle-fixes`, `v12_9_7-*`, `v12_9_8-qa`, `v13_6-cockpit`, `v13_7_2`, `v13_8`, `workflow-audit`, `workflow-dead-end-fixes` |
| L (local-only behaviour) | 5 | **not removed**: local accounts still exist in the published scripts; they go together with the local mode (next phase) |

## Not claimed

Legacy cleanup is **not complete**. Browser-local business data is still read by the worker/supervisor/safety/admin permit pages (see `node tools/audit-legacy.cjs --summary`); those scripts and their local tests are retired together in the next phase once the remaining U files are migrated and the S files have server smokes.
