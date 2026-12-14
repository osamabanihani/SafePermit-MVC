# D3: Migration impact, implementation phases and acceptance tests

## 1. Migration impact (all additive and backward compatible)

| Item | Change | Existing data |
|---|---|---|
| Statuses | new string values (`ISSUED`, `PRESTART_VERIFIED`, `READY_TO_START`, `COMPLETED`); the existing `CK_permits_status` explicitly excludes them; a reviewed additive rollout needs an intentional constraint migration only after approval | all existing rows keep their values |
| `permits` | nullable columns `lifecycle_model` (default `LEGACY`), `valid_from`, `valid_until`, `issue_conditions`, `prestart_verified_at/by`, `start_authorized_at/by`, `completed_at`; `issued_at/by` and `actual_start_at` already exist | existing rows get `lifecycle_model = LEGACY`; `issued_at/by` stay as written (issue and start were one act); nothing rewritten |
| `organization_settings` | key `lifecycle_model` (default `LEGACY`) | none |
| Reused unused tables | `permit_workers` (acknowledgements), `permit_status_transitions` (allowed-transition reference, optional), `inspections` and `inspection_findings` (pre-start, check-ins), `permit_extensions`, `attachments` | empty today; no data to migrate |
| New table, only if reuse proves insufficient | `permit_prestart_checks` (permit, check code, result, note, verifier, time, permit version) | n/a |
| Permissions | new keys `permit.issue`, `permit.authorize.start`, `prestart.verify`; added to the reference data, **granted to nobody by default** | existing role-permission links untouched |
| Audit | new action names; old ones unchanged | history untouched |
| In-flight permits | finish under the model they were created under | no reinterpretation, no forced re-approval |
| Rollback | set the company back to LEGACY (new permits only); keep all staged columns/evidence once populated; disable new staged enrollment while in-flight permits retain their model; destructive down-migrations require a separate reviewed data-preservation plan | never assume dropping populated columns is lossless |

## 2. Compatibility checklist applied to every phase

For each change: list affected features and API contracts (use the traceability matrix); check backend, frontend and database; keep user data and audit history; keep role and tenant isolation; verify Arabic and English; run the feature-specific regression tests; add integration tests for the new flow; document intentional differences (02, section G); **do not mark a phase complete while a known regression is unresolved.**

## 3. Phases

| Phase | Content | Needs approval | Acceptance |
|---|---|---|---|
| **D3-P0 (done in this step)** | design documents; **feature-surface guards** that fail if any API endpoint, sidebar destination, permit status, permission or audit action recorded in the baseline disappears | none (no behaviour change) | guards pass; every existing suite passes |
| **D3-P1** | foundation, no policy: a `PermitLifecycle` model (states, display names, allowed transitions, live and terminal sets) used by tests; tests that prove every transition the server performs is known to the model; client status maps tolerate unknown statuses | none (observational) | existing behaviour byte-for-byte; every transition in complete real-API journeys is in the model |
| **D3-P2** | reference data for the new permissions and the `lifecycle_model` setting (default LEGACY); admin setting screen that is read-only until approved | inert metadata may follow consolidated S5; appointments, grants and activation still require D3-0/D3-1 approval | no role gains any power; setting read-only and audited |
| **D3-P3** | STAGED model server side: issue, withdraw, pre-start checks, briefing and acknowledgements, start authorisation, start, completion, handback; QR and reports and email extended | D3-1 to D3-11 | the acceptance tests in section 4 |
| **D3-P4** | screens for the new roles' queues in both languages; navigation additions for STAGED only | as P3 | layout, asset and browser journey tests pass for each role in Arabic and English |
| **D3-P5** | extension, handover, planned suspension | D3-3, D3-5 | extension cannot proceed without re-verification |
| **D3-P6** | pilot on one company with qualified HSE oversight, then wider use | owner and HSE sign-off | recorded sign-off before activation |

D2 (risk-based work-type controls) follows D3-P2, because the pre-start content per work type is defined by D2.

## 4. Acceptance tests for the STAGED model (each runs on an isolated database; API and real-browser versions where marked B)

**Lifecycle and gates**
1. Approved never becomes issued, ready or active by itself; no endpoint changes it except the named actor's action.
2. Only a holder of `permit.issue` who is not the requester can issue; an Admin without the grant gets 403; a Worker gets 403.
3. Issue is refused when a gate, isolation, SIMOPS conflict, stop-work case, competence check or high-residual-risk blocker is open, with the reason.
4. Withdrawing issue returns to `APPROVED` with a reason and an audit row.
5. Pre-start cannot be verified with a failed mandatory check; a changed permit after verification invalidates it.
6. A video meeting link existing for the task does not satisfy the briefing; only each named worker's acknowledgement does (B).
7. Start authorisation is refused unless every named worker has acknowledged this permit version.
8. Only the named performing authority can record the start; Supervisor, Safety Officer and Admin get 403 (B).
9. Start outside the validity window or with an open stop-work case is refused.
10. Direct API calls cannot skip a stage: each transition from the wrong state returns 409 with a stable code.
11. Concurrent issue, authorise and start requests leave exactly one winner and one history row.

**Safety paths**
12. Stop work from `ISSUED`, `PRESTART_VERIFIED`, `READY_TO_START` and `ACTIVE`; resume returns to re-verification; no restart without it.
13. Expiry in each live state; an expired permit cannot start; extension needs re-verification.
14. Completion cannot be declared with an open stop-work case; closure is refused while an isolation is applied or handback is unverified; a failed handback returns to `ACTIVE`.
15. Closure by the requester is refused (existing rule retained).

**Separation of duties**
16. Requester cannot issue, authorise, verify or close their own permit.
17. For a high tier the issuer cannot be a reviewer of the same permit; verifier cannot be the performing worker.
18. A Platform Owner session gets 403 on every lifecycle endpoint and sees no lifecycle data.

**Preservation (run before and after every phase)**
19. `FeatureSurfaceTests` guards: no endpoint, sidebar destination, status, permission or audit action recorded in the baseline is missing.
20. All existing suites: AI (still disabled, activation policy unchanged), QR (signature verification and `authorized` rule unchanged, new wording for new states), meetings (mocked provider, no host link), email (events, templates), SIMOPS, LOTO, stop-work, reports, commercial and Stripe (mocked), RBAC, Arabic and English, layout and asset guards.
21. Under `LEGACY` the complete existing permit journey (create, review, activate, stop, resume, close) passes unchanged, including the browser end-to-end script.
22. Existing permits and audit rows are byte-identical before and after migration (checksum test on an isolated database seeded from a snapshot).

**Notifications, QR and reports**
23. Each new event sends the notification in 01 section 7 to the right people only; no notification for a person without access.
24. QR: `ISSUED`, `PRESTART_VERIFIED`, `READY_TO_START` report "not started" (`authorized: false`); `ACTIVE` in window is `authorized: true`; `STOPPED` and `EXPIRED` are `authorized: false`; a forged code is indistinguishable from an unknown permit.
25. Reports count every status; legacy and staged permits are both included; totals reconcile.
