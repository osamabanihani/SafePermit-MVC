# SafePermit academic version: delivery package (2026-12-06)

Supersedes `ACADEMIC-HANDOVER-2026-12-02.md` (kept unchanged as history). Local source only: branch `main`, not pushed, not deployed. The exact tested commit, the release-freeze acceptance and the package checksums are recorded in section 6 after the run.

**Update 2026-12-07:** the owner approved A6 for the non-operational academic release only; see [A6-SIGN-OFF-2026-12-07](A6-SIGN-OFF-2026-12-07.md).

This is an **academic hand-over** of the current local build. This hand-over is **not** itself A6 sign-off (that is the owner's decision, recorded separately), **not** HSE approval, **not** DBA approval, **not** production readiness and **not** an installation or activation of anything. No existing database, including `SafePermit_Dev` and the owner's demonstration database, was opened, inspected, migrated or changed to prepare it.

## 1. Implemented and tested code (in the source; tested on disposable databases only)

| Area | What | Main evidence |
|---|---|---|
| LEGACY permit lifecycle | Tasks, safety recommendation, release, one permit per worker, three reviews, approval separate from activation, Stop Work and controlled resume, final report, acknowledgement, closure, signed QR, platform owner, notifications, reports, audit | Reports 56 and 59; every acceptance since |
| Lists and stale views | Paged permit API (`GET /api/permits/page`); worker, supervisor, safety, admin and dashboard lists show bounded pages on the client; newest-request-wins list refresh; employee directory and report filters read every page | Document 60, sections 1 and 4 |
| Accessibility and sign-out | Shared skip link; a request in flight at sign-out cannot restore the session | Document 60 |
| Interim policy rules chosen by the owner (G02, G03, G04) | A mandatory NA needs a written reason; a 1 to 1 residual risk is accepted when the start is already 1 (permit hazards only); a permit type flagged `requiresGasTest` (admin, audited, default off) needs a verified safety gate before the Safety stage | Document 60, section 3. Owner choices, **not** HSE approval |
| Closed-permit report history (R1) | The worker sees the stored final report and its earlier versions read-only | Document 60 |
| SIMOPS advisory M0/M1 | Read-only advisory overlap evaluation for Safety and Admin; no writes, scan and blockers unchanged | Documents 60, 65 |
| LOTO honesty (M3-a) and isolation verify/release (M3-b0) | The evidence panel states what is and is not recorded; verify/release require the expected record version and commit with their audit row | Documents 60, 70 |
| Durable SIMOPS notices (M2) | Background evaluator and stored per-recipient notices; migration #9 `AddSimopsAdvisoryNotices` | Documents 68, 69 |
| Structured isolation plan (M3-b1) | Draft, record and read revisions, earlier revisions, LEGACY response contract, retention guard; migrations #10 and #11 | Documents 70, 72, 74, 76 |
| Installer and runtime verification (slice S) | `tools/SafePermit.Install`: plan, artifact, inspect, apply, verify, five-block `verify-runtime` (explicit `--r8`, operator-supplied `--service-report`), snapshot, soft-rollback check; S5-1 and S8-1 | Documents 77 (section 8.6), 78 |
| Test infrastructure | Fail-closed application host for the harness; acceptance runner with lock and source-drift check | Document 72, section 9; `TESTING-POLICY.md` |

## 2. Needs migrations or configuration; not verified on the existing installation

The chain has eleven migrations: #1 to #6 are LEGACY; #7 `AddInertPtwPolicies` (S4), #8 `AddPtwReadinessFoundation` (S5), #9 durable M2, #10 and #11 the structured isolation plan and its retention guard. According to the earlier reading in report 50 the owner's database held the six LEGACY migrations only; that was **not re-checked** for this hand-over, so nothing here states its current state.

| Feature | Requires | State |
|---|---|---|
| S4 / S5 policy and readiness foundation | #7, #8 | Installed only on disposable test databases; no installation on the existing database was performed or approved in this work, and its current state is not verified |
| Durable SIMOPS notices (M2) | #9 | **`SimopsAdvisory:Durable:Enabled` defaults to `true`.** Without the tables the page reports the capability as not installed; once the tables exist the first start can begin processing. Set it to `false` before any installation; install and activate only under separate approval (documents 68, 69) |
| Structured isolation plan (M3-b1) | #10, #11, `Safety:StructuredIsolation:Enabled` (default `false`) | Installation only by the verified tool after the approvals of document 77, section 7; activation needs `verify-runtime` to reach `RUNTIME_CHECKS_COMPLETE` for a really separate service identity under the DBA's R-8 decision. Never reached here |

Nothing in this package installs, migrates or activates any of these. **No installation or activation of M2 or M3-b1 was performed or approved in this work**, outside disposable test databases. Whether anything beyond the six LEGACY migrations is present on the existing database is **not verified**, because that database was not inspected; nothing here should be read as evidence that M2 or M3-b1 is installed or active there.

## 3. Available for the committee demonstration

On a database that holds the six LEGACY migrations, with the default configuration: everything in section 1 that needs no later migration, that is the LEGACY lifecycle and its pages, the list and stale-view fixes, the skip link and sign-out fix, the G02/G03/G04 interim rules (the gas-test flag is off until an admin sets it on a permit type), R1, the read-only SIMOPS advisory panel, and the M3-a and M3-b0 behaviour. The durable notices page and the structured isolation plan report themselves as unavailable there; the LEGACY isolation contract is unchanged (S5-1). The test suites exercise this behaviour on disposable databases, including a disposable database held at earlier migrations; **it was not run against the owner's existing database for this hand-over.** A presenter demo on a new `SafePermit_Demo_*` database is described in `DEMO-SETUP.md` and needs its own approval.

## 4. Owner decisions and unresolved release requirements

| Item | Status (unchanged by this hand-over) |
|---|---|
| A6 sign-off | **Granted by the owner on 2026-12-07 for the non-operational academic release only** (package `SafePermit-Academic-20261207-6adf426`); see [A6-SIGN-OFF-2026-12-07](A6-SIGN-OFF-2026-12-07.md). It authorizes no industrial use, installation, migration, activation, cleanup, push or deployment |
| Screen-reader pass; independent Arabic review | Deferred by the owner's decision (document 60, V1; `FINAL-HANDOFF.ar.md` section 9). The owner accepted the current wording for the local demonstration only; texts added since (G02 prompt, SIMOPS, M3-a, M3-b1, installer) are not independently reviewed |
| Phone camera QR scan and printing; Firefox and Safari; a real 8-hour session lapse | **Not done**; recorded as unverified, not as passed |
| HSE decisions G02 (who may allow NA), G03 (task hazards), G04 (readings, limits), G05, G06 | Open; interim owner rules are not HSE approval |
| DBA R-8 decision; real service identity; S5-2, S8-2, S8-3; approvals of document 77, section 7 | Open; deferred industrial work |

## 5. Known limitations

* Operational AI is disabled; no live Stripe, Zoom or email calls were made.
* A 409 after a lost commit acknowledgement on isolation verify/release does not prove the operation failed; the user must reread the record. Gate verification may share the pattern (unconfirmed).
* An omitted `expectedVersion` on isolation verify/release is a 400 (contract change).
* Server-side paging of the full permit list at page load, and a few small lists (G07-c), remain open.
* Attachments are metadata only (L1). D2 is an isolated prototype; D3 transitions are not built.
* Gates and Stop Work lists still return decider names to workers and supervisors.
* No real-device, phone-camera or screen-reader evidence. No industrial certification, DBA or HSE approval.
* Earlier disposable test databases on the development instance, including `SafePermit_Test_4c1d3c58`, were not examined or removed (needs approval).
* A full acceptance takes about 3.5 hours for two rounds; a sleep, lid closure or reboot interrupts it (`acceptance-04` of slice S).

## 6. Final acceptance and package

Release freeze under `TESTING-POLICY.md` level R: two consecutive complete rounds of the seven groups, `--concurrency 1,1`, automatic retries 0, Release build, on the frozen commit **`b2a45c634e8d6af746ff7db6b6c6fc2886f7e0c8`** (the commit that added this file). Folder `docs/qa/academic-release/acceptance-01` (local evidence, not in git; copied into the package's evidence archive).

* Started 2026-12-06 21:32:57, finished 2026-12-07 00:54:54 (local time); build exit 0, runner exit 0, empty error log.
* HEAD was `b2a45c6` at the start, at the last step and after the run; no tracked changes and no source changes in `src`, `tests` or `tools` before or after.
* No other acceptance ran at the same time; the runner's lock was released at the end.

| Group | Round 1 | Round 2 |
|---|---|---|
| Frontend (Node) | 588/588 | 588/588 |
| Server browser | 365/365 | 365/365 |
| Backend (xUnit) | 923/923 | 923/923 |
| Recovery | 126/126 | 126/126 |
| E2E tasks | 13/13 | 13/13 |
| E2E permits | 40/40 | 40/40 |
| E2E server mode | 42/42 | 42/42 |

Every group exited 0 with no failure, cancellation, skip or retry. Backend, recovery and E2E counts are read from their logs (the runner leaves the `counts` field empty for them).

A temporary, process-scoped idle-sleep hold ran for the duration: acquired at 21:32:57 (thread state read back as `0x80000001`) and released at 00:54:56 when the launcher exited ("watched process exited"); no helper, launcher or runner process remained. It prevents only idle sleep, not manual sleep, lid closure or shutdown, and no independent Windows request-list check was made (that needs administrator rights). No sleep or wake event was logged during the run.

SHA-256 of the main evidence files:

| File | SHA-256 |
|---|---|
| `acceptance-01/results.json` | `d416622290b3edf99959d8a21c4bfefc3c48932bb231286f52e0a15325c4a582` |
| `runner-01.meta` | `9c57638b8f66af1235f3a0bbdb3f42b499d9e818f0e16eb74180de622abd8b72` |
| `runner-01.log` | `8c76cad8940b1cf8a6b07a81c999514391bf03fadb8d4a7e267f3853edf1cbda` |
| `hold-awake-evidence/hold-acceptance-01.log` | `6a6eed640c8355047505a5c7b63cb918c3ad3b27bcdec1a74cfa2dbfb621fdba` |

The full list, with each group log, is in `docs/qa/academic-release/acceptance-01-sha256.txt`. The package is built from the commit that records this section; it differs from `b2a45c6` only under `docs/`, which the packaging step checks. The package path and its checksums are given in the package's own `CHECKSUMS.sha256` and `PACKAGE-VERIFICATION.json`.

This result is test evidence on disposable databases only. It is not A6 sign-off, HSE, DBA or production approval.

## Run it

Prerequisites: Windows, .NET 10 SDK, Node.js 22+, a local SQL Server instance, Windows PowerShell 5.1, Chrome or Edge. The SQL connection string and `Qr:SigningKey` are kept outside the repository and are not in the package.

```powershell
dotnet tool restore
dotnet restore SafePermit.slnx
dotnet build SafePermit.slnx -c Release --no-restore
```

Acceptance uses only guarded disposable databases that it creates and drops: `node tools/test-acceptance.cjs --out <new folder> --concurrency 1,1` (`docs/deployment/TESTING-POLICY.md`, level R). Do not run setup, `database update`, seed or the installer against an existing database. Presenter material: `COMMITTEE-GUIDE.ar.md`, `FINAL-HANDOFF.ar.md`, `COMMITTEE-PRESENTATION.ar.md`.
