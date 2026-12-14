# J. Test and validation report

**This report separates what was run from what was not. Passing software tests do not verify that a safety-critical workflow is adequate; that needs qualified HSE review.**

## Results of this audit's final run

| Suite | Result |
|---|---|
| xUnit (WebApplicationFactory, throwaway SQL Server database per run) | 597 passed, 0 failed (50 permit integration tests, of which 5 are new) |
| Server-mode browser tests (real Kestrel host, real browser, isolated database) | 104 of 104 passed (7 are new: worker layout) |
| End-to-end scripts (server mode, permits, tasks) | exit 0 each; 42, 40 and 13 checks |
| Legacy browser suite | exit 0 (535 tests, 510 passed, 25 skipped, 0 failed); last run before the final server-side changes, which do not touch static pages |

Environment: isolated databases `SafePermit_T_*` created and dropped by the harness; `SafePermit_Dev` was not modified by any test. No live Stripe, email, meeting or AI request was made.

## New tests and what each proves

| Test | Proves |
|---|---|
| `A_work_type_that_requires_isolation_blocks_safety_approval_even_when_the_worker_answers_LOTO_not_applicable` | the flag is off by default; only a settings Admin changes it; the change is audited; with it on, LOTO "not applicable" no longer avoids isolation; an unverified isolation still blocks; verification clears the way through approval and activation |
| `A_work_type_without_the_setting_keeps_the_checklist_driven_rule_unchanged` | no behaviour change for existing types |
| `The_requirement_applies_to_the_flagged_work_type_only_...` | two work types of one company: only the flagged type is blocked |
| `The_isolation_requirement_also_blocks_activation_of_an_already_approved_permit` | enabling the flag affects approved but not yet active permits at activation |
| `Nobody_activates_or_closes_the_permit_they_requested_themselves` | a worker who also holds Admin cannot activate or close their own permit; another Admin can |
| `ui-worker-layout.test.cjs` (7 checks) | worker pages load only their own and shared assets, every stylesheet arrives as CSS, the sidebar keeps 200 to 320 px with content beside it at desktop, tablet and phone in English and Arabic, navigation, back, forward and refresh keep the layout, the guard still refuses a worker supervisor files |
| `WorkspaceAssetTests` (3) | no page borrows another workspace's assets; no referenced asset is missing |

With the old stylesheet link restored, 6 of the 7 browser checks and 2 of the 3 static checks fail with exactly the reported symptoms.

## Coverage of the scenarios in the brief

| Scenario | Evidence | Gap |
|---|---|---|
| Full lifecycle draft to closed through three reviews, roles, audit | existing integration test and `e2e-permits` (real browser) | |
| Electrical work with LOTO | isolation and gate tests; new flag tests | no work-type-specific electrical content exists to test (E-04) |
| Hot work, work at height, confined space, excavation, general maintenance | each is a work type with identical rules today | **cannot be tested as distinct processes because the system treats them identically** (E-01, E-04) |
| Two concurrent permits in one area | SIMOPS test: review required before either is approved | |
| Rejected or returned permit and resubmission | returned permit restarts a new cycle with history | |
| Expired permit | expiry job and report-after-expiry tests | no re-authorisation path exists (E-03) |
| Suspended permit and reauthorisation | stop-work and controlled-resume tests | |
| Emergency stop work | stop-work tests (suspends, blocks approval, activation, closure) | only the requester, task supervisor, Safety Officers and Admins can stop (E-05) |
| Shift handover | **not testable: feature does not exist** | E-03 |
| Permit extension | **not testable: feature does not exist** (`permit_extensions` unused) | E-03 |
| Work completion and handback | report, acknowledgement and closure tests; applied isolations block closure | no handback verification beyond that (E-02) |
| Direct API calls bypassing the UI | decision, activate, close, stop, gates tests assert role and state refusals | |
| Cross-company or cross-site access | site-limited Safety Officer, Supervisor and Admin tests; Platform Owner exclusion tests | |
| Concurrency | simultaneous decisions, creations, resumes, numbers, meetings | |

## Worker workspace audit (real browser, real data)

22 worker routes at desktop in English and on a phone in Arabic (44 page loads), with permits at seven stages and an assigned task. All had a sound layout, correct stylesheets and no console errors. The one finding: `GET /api/tasks/{id}/meeting` returns 404 for tasks without a meeting (E-12).

## Unresolved risks

1. The rules are not validated against any particular industry or jurisdiction (D1).
2. Work types are not differentiated beyond the isolation flag (E-01, E-04).
3. Issue, pre-start and start are not separated (E-02); extension and handover do not exist (E-03).
4. The 14 industrial scenarios could not all be exercised as distinct browser journeys because several depend on features that do not exist.
5. Non-worker workspaces (supervisor, safety, admin, platform owner) were checked by the existing browser tests and the static asset guards only, not by the same real-data layout audit.
