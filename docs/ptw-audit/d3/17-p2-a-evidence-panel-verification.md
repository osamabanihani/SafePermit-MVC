# P2-A — read-only permit safety evidence and blocker integration

2026-11-09. Implementation baseline `6be8140`; planning preservation commit **4857e63**. This delivery stops after P2-A. No P3/P4/S6, staged lifecycle, issuer grant, new safety predicate, Dev migration, provider activation, push or deployment.

## Scope and architecture

The shared panel is integrated directly into the existing permit pages for Worker, Supervisor, Safety Officer and company Admin, including the existing Supervisor/Safety review pages. No new workspace, sidebar item, navigation permission or replacement design is introduced. The original risk/checklist/review/activation/correction/completion/Stop Work/AI/QR controls remain intact. Record details are disclosed in native expandable sections so the summary remains readable.

New read-only endpoint: `GET /api/permits/{id-or-number}/safety-evidence`. It resolves the installation company server-side; active product-account authorization runs before the controller; the projection checks current company/site/assignment grants and rejects even a mixed company/Platform Owner account. It does not reuse a broad company-wide grant from another organization. Foreign/unassigned resources return a non-disclosing 404. A pure commercial owner is refused by the product-role policy; mixed owner is explicitly denied.

The read executes under a single retryable SERIALIZABLE **read transaction**, including role/evidence reads. It never calls SaveChanges, Ensure/GetOrCreate, migration/seed/write methods, a provider or a status mutation. This is consistency for reading, not a new authorization transaction. SQL failures produce generic 503 `PERMIT_EVIDENCE_UNAVAILABLE`, without raw exception/credentials. Response is no-store. The endpoint works with the pre-S4/S5 schema and does not query inert policy tables.

Authoritative data returned:

- Permit ID/number, current raw status/version/updated time, planned window and server check time. Unknown/proposed/terminal states do not produce a next transition role.
- Canonical risk assessments and linked risk-register entries; persisted scores/controls, not browser-local hazards or freshly invented risk bands.
- Existing checklist answers/comments/completion metadata, safety gates/verification evidence and actual isolation state.
- Linked competency/passports with validity, recorded SIMOPS conflicts (without exposing the other permit's private details), Stop Work cases, suspensions and resume requests.
- The **unchanged** `SafetyService.ReviewAsync` result and `PermitService.RiskAcceptableAsync` / `ChecklistCompleteAsync` checks. These are explicitly not a permission-to-start decision; no no-blockers -> Active shortcut exists.
- Existing type isolation and permit competency flags, with no inference that unconfigured means not applicable. No D2 gas/fire/rescue threshold or new policy is introduced.

States distinguish RECORDED / VERIFIED under existing rules / PENDING / FAILED / NOT_ASSESSED / NOT_CONFIGURED, plus overall UNAVAILABLE on failed reads. YES or NA is a recorded assertion, not field verification. Missing gates are not assessed, not verified. CLOSED isolation is labeled released/recorded, with an explanation that the current legacy predicate accepts the record and the panel does not certify an isolation is still applied. That existing predicate is **not changed**. Expired passports are shown failed with their actual date; an unrelated failure is not mislabeled expiry.

Role-specific existing links stay in the current workspace: worker assignments/tracking/correction/report; assigned Supervisor review/details; Safety gates/LOTO/passports/SIMOPS/stop/resume; Admin review/activation checks. The panel offers navigation, not mutation. Existing endpoint authorization decides whether a consequential action is allowed. It never provides cross-role “fix it” links to an unauthorized workspace. The next role describes the existing lifecycle stage; explicit safety blockers still name the Safety Officer.

## Frontend behavior and visual verification

Scoped shared CSS/vanilla JS, original navy/orange tokens, bundled fonts, buttons, sidebar, light/dark and RTL/LTR. No framework/dependency or unrelated shell redesign. Buttons name their destination/action; details keep long evidence out of the initial summary. Native disclosure controls, semantic headings/dl/lists, focus indication and keyboard refresh preserve focus.

Fetch uses same-origin authenticated GET, no cache and no browser-data fallback. Loading/error/unauthorized/missing/stale states clear the old evidence. Abort/sequence guards prevent an older response overwriting a newer one; session-display-cookie changes invalidate it, page visibility/back-forward/focus and existing safety/permit-update events handle stale views. A local age timer hides results after 60 seconds until refresh; it makes no provider/HTTP polling calls. No UI state grants work authority. JS-disabled/local-demo pages keep their original behavior; this new server projection remains hidden there.

The old safety-suite notice is corrected in English and Arabic: **all ten known collections use server APIs in server mode**, subject to role/site/permit access. No duplicate rewrite of the existing adapter/collections was made.

Screenshots use synthetic accounts and permits on guarded disposable SQL databases, never SafePermit_Dev. Generated under existing ignored QA artifacts:

| Role | English / light / desktop | Arabic / dark / phone |
|---|---|---|
| Worker | [EN](../../qa/p2-evidence/worker-en-light-desktop.png) | [AR](../../qa/p2-evidence/worker-ar-dark-phone.png) |
| Supervisor | [EN](../../qa/p2-evidence/supervisor-en-light-desktop.png) | [AR](../../qa/p2-evidence/supervisor-ar-dark-phone.png) |
| Safety Officer | [EN](../../qa/p2-evidence/safety-en-light-desktop.png) | [AR](../../qa/p2-evidence/safety-ar-dark-phone.png) |
| Admin | [EN](../../qa/p2-evidence/admin-en-light-desktop.png) | [AR](../../qa/p2-evidence/admin-ar-dark-phone.png) |

The browser suite also checks tablet width, both review pages, native disclosure/refresh keyboard operation, current-workspace links, unknown status, failure/staleness/session denial and refresh/back/forward. Batched visual inspection preserved the incumbent design; one copy refinement made navigation labels specific. Physical touchscreen/screen-reader acceptance and a full usability study are not established by automation.

## Validation and consistency evidence

| Suite | Actual result |
|---|---|
| Full backend, final rebuilt Release run | **677 passed / 0 failed / 0 skipped**, including all 10 new P2 cases; TRX `p2-verified.trx` |
| Full server-browser suite | **127 passed / 0 failed / 0 cancelled**; includes the 5-counted P2 parent/subtest suite and preserved feature suites |
| Historical frontend suite, initial full concurrent run | **511 passed / 0 assertion failures / 2 timeout cancellations / 25 existing skips**, 538 counted tests |
| Theme timeout, isolated retry without assertion/timeout changes | **7/7 passed**, including the cancelled parent/role-preferences scenario; the initial full run is not represented as an uninterrupted pass |
| E2E tasks / permits / server mode, final Release runs | **13/13 + 40/40 + 42/42 = 95/95 checks passed**, each process exit 0 |
| JS syntax, staged whitespace and added-line secret-pattern review | Passed; no secret-pattern finding; manual changed-file review includes no credentials/configuration changes |

Logs/TRX remain under the local OS temporary directory (`SafePermit-P2-*`, `SafePermit-P2/p2-verified.trx`); synthetic browser captures are under the ignored QA paths above. There is no operational AI, external-provider or industrial-field acceptance claim.

Commands (repository root; existing guarded local test fixtures; `SAFEPERMIT_TEST_SERVER=localhost`, `Configuration=Release`; operational AI and provider dispatch disabled):

```text
dotnet test tests/SafePermit.Web.Tests -c Release --no-restore -v quiet --logger trx
node --test --test-concurrency=3 tests/server/*.test.cjs
node --test --test-concurrency=2 tests/*.test.cjs
node --test tests/animated-theme-toggler.test.cjs
node tools/e2e-tasks.cjs
node tools/e2e-permits.cjs
node tools/e2e-server-mode.cjs
node --check src/SafePermit.Web/wwwroot/shared/js/permit-safety-evidence.js
node --check src/SafePermit.Web/wwwroot/shared/js/safety-suite-ui.js
node --check tests/server/permit-evidence.test.cjs
git diff --check
```

The first E2E attempt used Debug and could not rebuild files locked by the user's running Web host. It did not run product acceptance. The retry uses the existing MSBuild `Configuration=Release` environment property for build/run/tool evaluation; the user's host was not stopped and no test runner/product logic was weakened.

Targeted backend cases compare the original service result before/after the new GET and preserve permit/audit/outbox snapshots. The direct projection is run with an EF command interceptor that refuses anything other than SELECT; it leaves no changed tracked entity. Tests exercise all four role readers, unauthorized/foreign company/site/unassigned/mixed-owner denial, missing/pending/verified/released isolations, expired competence, gates, recorded conflicts, stop/suspension, returned/rejected and a real allowed approval-to-activation path through unchanged existing endpoints.

The first full backend run exposed a pre-existing fixture ordering bug: `AppFixture.CreateSiteAsync` used unordered FirstOrDefault on organizations, while the runtime OrganizationProvider orders by CreatedAt. After foreign-membership fixtures, new test permits could belong to a different company. Read-only SQL on the disposable failing fixture confirmed different selected IDs and permits under the unordered selection. The fixture now follows the runtime's installation-company ordering; a positive task/evidence read after foreign membership setup guards this case. The projection's tenant restriction was not relaxed. Early failing runs are not acceptance results.

Browser data setup uses the existing authenticated APIs on its own guarded `SafePermit_T_<hex>` database; fault/unknown-status injection is test-only, not enabled operationally. The test fixtures migrate/seed/create/drop **their own explicitly disposable databases** as existing harnesses do; no deployment backup/restore/migration or cleanup command was executed against Dev or any existing user database. Normal tests use fake/local providers; no operational AI or live provider action was initiated.

Manual design detector was run once in file/static mode on changed surfaces; that mode does not render the authenticated server panel. It reports inherited small text/AI accent/side-stripe/marquee/dash patterns from existing page/shared styling, not a new visual system. Existing unrelated legibility issues remain for P7, not silently suppressed or redesigned. Six file-scoped `pulsing-dot: *` exceptions were persisted only for the six included HTML pages: their inherited loader dots indicate actual pending page assets, an intentional user-requested loader, not live operational safety. The existing readiness-page exception remains unchanged; no global rule/file exclusion was added. Actual panel screenshots were inspected in the browser; final EN/light desktop and AR/dark phone confirmation retains the original visual identity. No new icon library/font/palette was introduced.

Read-only Dev acceptance check (Windows-integrated `localhost`, explicitly `SafePermit_Dev`, SELECT only): six installed migrations ending `20261106203634_AddEmailOutbox`; zero `ptw_policy_*` / `organization_lifecycle_settings` tables; zero role grants for `ptw.%` permission keys. This matches the earlier report 13. No Dev host was started by this task; the user's already-running Debug host was left running. These metadata reads do not claim every Dev row remained unchanged by the user's own host/jobs.

Feature-preservation coverage uses the existing backend suite and `tests/server/*.test.cjs`: AI activation/off and fake-provider paths, signed QR authorization/status, Zoom mock provider, LOTO/SIMOPS/Stop Work, risk/inspection records, all workspaces including commercial Owner, assignments, notifications/email outbox, reporting/audit, Stripe test providers and billing/subscription state. No live account/provider delivery is claimed. Existing analyzer/deprecation warnings remain; no suppression was added to make tests pass.

## Feature preservation / remaining boundaries

No PermitLifecycle/PermitService/SafetyService predicate, approval tier/order, isolation/passport/Stop Work/SIMOPS write path, issuer permission or database model/migration changed. AI activation/signatures stay intact and operationally off; signed QR, Zoom, tasks, inspections/risk, notifications/email, reports/audit, Stripe/billing/subscriptions and all role pages remain present. Full regression evidence below establishes the executed software scope, not live account/provider/field acceptance.

Remaining qualified HSE matters: risk=1/strict score-reduction and NA semantics; per-type/combined-work gas/fire/rescue/evidence/competence/validity; issuer appointments/independence; active isolation ownership/coverage/release; pre-start/briefing/start; revalidation/extensions/handover/handback and cutover. This read-only display resolves none by inventing a policy. Source report 14/roadmap 16 remain proposals. Actual Dev Admin readiness positive acceptance is still separate from disposable screenshot evidence.

Backup/restore proposal is deliberately separate: [18-backup-restore-safety-correction-proposal.md](18-backup-restore-safety-correction-proposal.md). Existing deployment scripts are **not executed or replaced** by P2-A. Review/approve the bounded P1-A correction and its isolated negative tests before any actual rehearsal; do not run the destructive old fixed-target script.

Rollback: revert the new projection/shared panel and its six script/style/slot inclusions; no schema/data rollback is needed. Keep corrected truthful storage copy. Never reset permits/evidence or hide failing legacy rules to remove a panel warning.

## Exact implementation files

- `src/SafePermit.Web/Permits/PermitEvidenceController.cs`
- `src/SafePermit.Web/wwwroot/shared/js/permit-safety-evidence.js`
- `src/SafePermit.Web/wwwroot/shared/css/permit-safety-evidence.css`
- `src/SafePermit.Web/wwwroot/shared/js/safety-suite-ui.js`
- `src/SafePermit.Web/wwwroot/worker/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/supervisor/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/safety/permit-details/index.html`
- `src/SafePermit.Web/wwwroot/safety/review-permit/index.html`
- `src/SafePermit.Web/wwwroot/admin/review-permit/index.html`
- `tests/SafePermit.Web.Tests/PermitsTests.Evidence.cs`
- `tests/SafePermit.Web.Tests/AppFixture.cs` (deterministic installation-company test setup)
- `tests/server/permit-evidence.test.cjs`
- `docs/ptw-audit/d3/17-p2-a-evidence-panel-verification.md`
- `docs/ptw-audit/d3/18-backup-restore-safety-correction-proposal.md`
- `.impeccable/config.json` (six file-scoped actual-loader exceptions only)

Final local commit is discoverable with `git log -1 -- docs/ptw-audit/d3/17-p2-a-evidence-panel-verification.md`; no push/deployment is authorized.
