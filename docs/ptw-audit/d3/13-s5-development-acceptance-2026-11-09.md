# S5 acceptance against the actual development environment

Date: 2026-11-09, Asia/Amman. Baseline: `6be8140`. Scope: evidence and design only. No S6, D3 activation, operational authorization change, Dev migration, seed, push or deployment.

## Acceptance verdict

**S5 code is verified as an inert, backward-compatible foundation; S4/S5 are NOT installed in SafePermit_Dev. This is not acceptance of a staged PTW system or HSE policy.**

| Question | Actual result | Evidence strength |
|---|---|---|
| Target | `localhost`, `SafePermit_Dev`, Windows integrated SQL authentication | Direct read-only SQL, 2026-11-09 |
| S4 migration `20261108181636_AddInertPtwPolicies` | Absent; all four `ptw_policy_*` tables absent | EF history + sys.tables SELECT |
| S5 migration `20261108192251_AddPtwReadinessFoundation` | Absent; `organization_lifecycle_settings` absent | EF history + sys.tables SELECT |
| Reserved permissions | All four unregistered; all four have **zero role grants** | Left join of requested keys, permissions and role_permissions. Absence is not successful installation |
| Operational permits | One existing permit, status APPROVED at inspection | Aggregate SELECT only; no permit, account or customer details copied |
| Permit types | ELEC, HOT, CSE, WAH, EXC, GEN all active | Direct permit_types SELECT |
| RequiresIsolation | False for all six types | Actual configuration, not a recommendation to leave it false |
| ControlLevel | HIGH: ELEC/HOT/CSE/WAH; STANDARD: EXC/GEN | Actual configuration; no automatic high-tier review chain inferred |
| Actual authenticated Admin readiness rendering | Pending user-opened Admin session; not yet accepted on Dev | Initial inventory had no local tab; later localhost:7195 tab was a Safety Officer risk-command-center session, not Admin readiness. No login/password bypass was attempted |
| LEGACY writes on Dev | Deliberately not exercised | Creating, approving or activating a real Dev permit would violate read-only scope |
| LEGACY compatibility without S4/S5 | Verified on isolated databases; prior real-browser old-schema case remains source-backed evidence | 30 targeted S4/S5 tests passed today; S5 browser fixture in commit 6be8140 |

Additional read-only consistency observations on the actual Dev records: the one permit has a coherent start/end window, is not past its planned end and has no actual start; its current review cycle has three APPROVED review records; both recorded hazards satisfy the current LEGACY score predicate; all ten checklist responses are YES. This is consistent with an approved permit awaiting activation, but does not prove current actor authorization, all safety blockers, physical site readiness or successful activation. No approval/activation was attempted.

Installed migrations, in order:

1. `20261106094614_InitialCreate`
2. `20261106105531_AddPermitTypeControlLevel`
3. `20261106143134_AddCompletionReportNotes`
4. `20261106165149_AddOnlinePayments`
5. `20261106185442_AddTaskMeetings`
6. `20261106203634_AddEmailOutbox`

Permission query result:

| Key | Registered | Role grants |
|---|---:|---:|
| permit.issue | 0 | 0 |
| permit.authorize.start | 0 | 0 |
| prestart.verify | 0 | 0 |
| issuer.appoint | 0 | 0 |

A first read attempt requested SNAPSHOT isolation, which this database does not allow; SQL returned 3952. No database option was altered. Queries were rerun using ordinary read committed SELECTs. These are point-in-time observations, not a frozen snapshot of all tables.

## What the actual Admin page must report

Source: `src/SafePermit.Web/Policies/PtwReadinessController.cs:23`, `PtwInfrastructure.cs:18`, `wwwroot/admin/ptw-readiness/readiness.js:111`.

For this measured schema, an authenticated authorized GET should show:

- Effective mode LEGACY; modeChangeAllowed=false; stagedActivationAvailable=false.
- Policy/configuration infrastructure unavailable; both missing migration IDs visible.
- Configuration source INFRASTRUCTURE_UNAVAILABLE, configuredMode=null, configurationValid=null. Do not claim a stored LEGACY row exists.
- Policy document/version counts null/unavailable, not fabricated zero.
- The four references marked missing with zero role grants.
- HSE approval, issuer appointments and competence unverified/unimplemented; staged activation unavailable.
- Normal loading/error/refresh behavior, EN/AR, and no activation or settings-write control.

These expectations follow current code plus actual SQL; they are **not yet a direct observation of the authenticated Dev page**. Session verification must check the served code is 6be8140, not a stale process/static build. Refresh only the readiness page; do not create records to make the display look complete.

The user agreed to open an Admin session and notify the reviewer. During this review the subsequently visible local tab was `https://localhost:7195/safety/risk-command-center/#indicators`, Arabic, authenticated as Safety Officer. It was observed read-only without switching accounts or clicking any write control. It does not establish positive Admin readiness acceptance.

Correction during the subsequent master-roadmap source review: the visible notice about browser-only collections is stale. `wwwroot/shared/js/safety-suite-store.js:87–141` routes all ten known collections through server APIs in server mode, including `safety/records/*`, implemented by `Permits/SafetyRecordsController.cs`. The notice is a confirmed copy defect; it is **not proof of missing server integration**. Report 15 has been corrected accordingly. The local-mode adapter still exists separately; persistence across devices must be accepted per feature, not inferred from an old banner.

The readiness GET itself has no SaveChanges, GetOrCreate, seeding or migration call. Opening/running the full app is not a read-only guarantee: `Permits/PermitExpiryService.cs:12` runs expiry at startup and periodically, and other configured background services can write independently. No Dev host was started by this review. An existing user-run server's background activity must be distinguished from this review's SELECT requests.

## Screenshot provenance and tests

The S5 screenshots in `docs/qa/s5-ptw-readiness/` were generated by `tests/server/ptw-readiness.test.cjs:10,77`, **not from SafePermit_Dev**. Its server harness creates `SafePermit_T_<random eight hex characters>`, migrates and installs synthetic accounts there, then drops its own database. The missing-infrastructure screenshot downgrades only that guarded disposable database to AddEmailOutbox before reading readiness. EN/light and AR/dark images use synthetic test users. No screenshot establishes Dev installation or real professional approval.

Today: `dotnet test tests/SafePermit.Web.Tests -c Release --no-build --no-restore --filter 'FullyQualifiedName~PtwReadiness|FullyQualifiedName~PtwPolicy' -v quiet` -> **30 passed, 0 failed, 0 skipped**, 34 seconds. Local log: `%TEMP%/SafePermit-S5-acceptance-20261109.log`. Existing Release binary matches unchanged baseline source. The compatibility test creates its own pre-S4 database and verifies settings/permit compatibility, missing schema diagnostics and fail-closed S4 API behavior. This is not a mutation test of the actual Dev records.

Historical S5 release results (not rerun in full today): 667 backend, 122 browser, 95 E2E; old frontend 513 passed/25 skipped. See [12](12-s4-acceptance-and-s5-readiness.md). No live provider was called by this review.

## Installation recommendation: useful, but separately gated

Installing S4/S5 is reasonable **after separate approval**, to let company Admin inspect real readiness storage and reviewers retain inert policy evidence. It will not add work-type safety content, issuance, start authorization, appointment verification or compliance. It is not a prerequisite for drafting/reviewing D2 documents. Do not migrate just to remove warning messages.

Plan before any approved application:

1. Confirm exact instance/database, commit/build, EF history, pending migration order, current permissions/grants and counts. Stop if the state differs from this report. Pause writes/jobs under a maintenance plan; do not reset Dev.
2. Have the local DBA create a **new uniquely named native SQL Server full backup** with CHECKSUM in an access-controlled server-writable location; never overwrite an existing backup. Preserve application/configuration version separately without copying secrets into Git. Record backup time and hash/location outside the repo as appropriate. No backup has been created by this review.
3. Run RESTORE VERIFYONLY WITH CHECKSUM, then perform an actual restore rehearsal into a separately named disposable database with distinct file paths. VERIFYONLY alone is not a restore proof. Verify counts, keys, permissions and migration history on the restored copy.
4. Review both committed artifacts: `s4-policy-foundation.sql` and `s5-readiness-foundation.sql`, migration Up/Down, generated model and actual schema. S5 adds one table and four missing references, plus LEGACY rows for existing companies. S4 adds inert tables/protections. Review SQL history prerequisites; do not execute a script twice or use it to repair drift silently.
5. Rehearse the exact combined migration on the restored disposable copy, compare existing permits/review cycles/audit/roles/keys, and inspect no new grants. Verify enabled/trusted constraints, unique keys, FKs and immutability triggers; compare schema definitions, not just names. Re-run policy/compatibility tests and user journeys there.
6. With a separate explicit Dev approval, apply reviewed pending migrations once, targeting the confirmed Dev connection only. No db push/reset/resolve, no demo seed, no reviewer key generation or role grants as side effects.
7. Acceptance: installed S4/S5 history, required schema/protections, unchanged old IDs/data/grants, exactly four references with zero grants, stored LEGACY rows/default, blocked mode changes, page/API accuracy in EN/AR for Admin, denied company/owner cross-access, ordinary LEGACY cycle on synthetic approved test data, no live provider calls. Verify final backup and log the operator/change reference.

Rollback default: revert application binary to the compatible release and **retain inert schema/evidence/permission IDs**. S5 Down refuses populated configuration (51021); do not delete rows to force it. S4 evidence is append-only; retain it. A full restore is a separately authorized recovery operation, after stopping writes, preserving post-backup evidence and agreeing data-loss/reconciliation implications. Restore rehearsal first; never automatically overwrite Dev or production. No rollback command was executed.

## Status and next purpose

Approved scope completed now: read-only environment inventory; targeted isolated verification; D2 review draft; UX impact design. Actual authenticated Dev page acceptance remains open until a valid user-opened session is observed. No new operational policy is approved.

Next safe engineering recommendation: **a read-only, permit-type control/evidence gap panel inside existing permit details and Admin permit-type inspection**, initially using only authoritative existing gates/isolation/competency/SIMOPS/risk/checklist data. Show not configured/not assessed distinctly, responsible role and an existing destination, without calculating a new permission to work. Any D2 draft content must be explicitly review-only and never loaded into authorization. This gives users a concrete next step before additional infrastructure or S6.

See [D2 matrix](14-d2-work-type-hse-review-matrix.md) and [workflow/UX map](15-d2-workflow-and-ux-impact-map.md) for the boundaries and acceptance criteria.
