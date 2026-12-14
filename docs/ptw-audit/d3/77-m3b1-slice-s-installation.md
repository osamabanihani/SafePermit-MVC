# 77 — Slice S: installing the structured isolation plan schema

Status (2026-12-06): **engineering and disposable-database testing only**, under the owner's authorization. No existing database was accessed. Nothing is installed or activated anywhere. This document is not DBA or HSE approval, independent review or production readiness. Verification results are in section 8. The runtime verification was corrected and S5-1 and S8-1 were run in the closure slice (section 8.6, tested source `9401c6b`); that is engineering on disposable databases only and authorizes no installation or activation.

It replaces, for slice S, the standalone-script idea of document 72 (sections 1.3 and 5). The design it implements is document 75, section 4, with the corrected seal of document 76.

## 1. What was built

| Item | Content |
|---|---|
| `tools/SafePermit.Install` | Console tool. Commands: `plan`, `artifact`, `inspect`, `apply`, `verify`, `verify-runtime`, `snapshot`, `soft-rollback-check` |
| Application | Two read-only check modes: `--check-installation-switches`, and `--report-runtime-identity` (prints one `RUNTIME-IDENTITY` line with the database, login, original login, its SID and the database user of the connection the application itself uses; no secret) |
| Migrations | **None changed.** The tool installs the existing chain up to #11 from the idempotent script |
| Installer, internal `Target.ActAs` | A compiled, internal member added after the acceptance of `f8e907e` (section 8.5, document 78 section 3); not reachable from the command line |

The tool has no rollback, force, repair, clean-up, database-creation, permission or activation command. It does not install a subset of the chain and has no standalone SQL.

## 2. Target and artifact

**Target.** `--server` and `--database` are required; neither has a default. `SafePermit_Dev`, `master`, `model`, `msdb`, `tempdb` and names outside letters, digits and underscore are refused before any connection. The database reached must report the requested name. Authentication is Windows authentication of the identity running the tool; SQL authentication for the installer is not supported.

**Artifact.** `artifact` requires a clean checkout (`src`, `tools`) whose commit equals the one embedded in the build, and writes the forward script and `manifest.json` (commit, migration list, SHA-256 of the script and of the two application assemblies).

**The forward script alone does not identify the correction.** Migration #11 of `3b5f3e0` and the corrected one have the same identifier and the same forward script; only `Down` differs, and `Down` runs from the build in use. Provenance therefore rests on all of:

* the build's generated forward script **and** its #11-to-#10 rollback step matching content hashes pinned in the tool; a rollback step containing the plain `int NOT NULL` seal is refused as `UNCORRECTED_SEAL`;
* one commit in the approval, the manifest and the build;
* the script file matching the approved SHA-256 and the pinned content;
* the application assemblies matching the approved SHA-256. Before any application check mode is started, both assemblies must carry the tool's commit.

The tool cannot recognise a build that was altered and whose hashes were then approved, other than through these pins; the approver is responsible for the commit.

## 3. Starting states

| Observed | `apply` |
|---|---|
| No objects and no history table | Installs #1–#11 |
| History exactly #1–#6, #1–#7, #1–#8 or #1–#9, schema as this build creates it | Installs the remainder, which the approval must list one by one |
| #1–#11, schema and guard as expected | Verification only; no script is run |
| #1–#10, no seal (failed installation) | Only with `"recovery": "UNSEALED_10"` and no plan rows |
| #1–#10, corrected seal on both tables (interrupted empty rollback) | Only with `"recovery": "CORRECTED_SEAL_10"` and no plan rows |
| #1–#10 with any other seal, including the plain column of `3b5f3e0` | Refused (`UNRECOGNIZED_SEAL`); nothing is repaired |
| #1–#10 with plan rows | Refused (`PLAN_ROWS_AT_10`); **no policy exists for this** |
| Fewer than six migrations, gaps, unknown or later identifiers, objects without history, unexpected database triggers or seals, a schema that differs in any catalogued object | Refused |
| Not SQL Server major version 17 with compatibility level 170, read-only database, other sessions, or an installer that cannot create tables, manage database triggers, read definitions or see sessions | Refused |

An extra index or column added by anyone makes the schema differ and is refused.

## 4. Procedure

Every step on a real database needs its own approval (section 7). The database must already exist.

```powershell
dotnet build SafePermit.slnx -c Release
```

```powershell
dotnet run --project tools/SafePermit.Install -c Release --no-build -- artifact --repository . --app src/SafePermit.Web/bin/Release/net10.0 --out <new folder>
```

```powershell
dotnet run --project tools/SafePermit.Install -c Release --no-build -- inspect --server <server> --database <database>
```

The approval is a JSON file written by the operator from the `inspect` output and the manifest. Unknown fields are refused.

```json
{
  "server": "", "database": "", "serverName": "", "machineName": "", "productVersion": "", "edition": "",
  "databaseCreated": "", "recoveryModel": "", "startingHistory": [], "migrationsToApply": [],
  "commit": "", "scriptSha256": "", "webAssemblySha256": "", "dataAssemblySha256": "",
  "appEnvironment": "", "backupReference": "", "restoreRehearsal": "", "approvedBy": "", "recovery": null
}
```

`backupReference`, `restoreRehearsal` and `approvedBy` are **recorded statements; the tool verifies none of them**.

Before `apply`: stop the application and every other client, and set both switches **explicitly** to `false` in the configuration the application reads: `Safety:StructuredIsolation:Enabled` and `SimopsAdvisory:Durable:Enabled` (the second is on by default).

```powershell
dotnet run --project tools/SafePermit.Install -c Release --no-build -- apply --server <server> --database <database> --approval <file> --artifact <folder> --app <app folder> --evidence <new folder> --confirm <database>
```

`apply` verifies the artifact, the switches and the database, saves the facts and one hash per existing row, copies the verified script bytes into the evidence folder and runs them with `sqlcmd -b -I -X -x`. It then judges the database, whatever the exit code: full history, schema hash (which includes the guard's text, state and event), no seal, every earlier row unchanged, no rows beyond the S5 reference rows, and the application's `--verify-deployment` reporting all migrations applied and the guard verified. Anything else gives `FAILED`; nothing is rolled back, repaired or retried.

```powershell
$env:SAFEPERMIT_RUNTIME_CONNECTION = '<connection the service will use>'; dotnet run --project tools/SafePermit.Install -c Release --no-build -- verify-runtime --server <server> --database <database> --receipt <evidence>\receipt.json --app <app folder> --app-environment <name> --r8 <require-no-ddl|record-only> --service-report <file>
```

Since `6e7590f`, `verify-runtime` reports five separate blocks (document 78, section 2, as implemented): A the identity observed on the connection, B its comparison with the installer by SID, C the schema and guard under that connection, D the privilege assessment against the stated R-8 policy, E the operator-supplied report of the service's own identity. `--r8` has **no default** and R-8 is undecided: without it the result is at best `RUNTIME_POLICY_PENDING` (exit 4). `--service-report` is the output of the application's `--report-runtime-identity` as run by the service; it is **operator-supplied evidence, not independent verification**, and without it the result is at best `RUNTIME_CONFIG_NOT_ATTESTED` (incomplete, exit 3). Only `RUNTIME_CHECKS_COMPLETE` exits 0. A different installer name alone never establishes a separate identity; the same identity gives `RUNTIME_IDENTITY_NOT_SEPARATE` (exit 1). `RUNTIME_VERIFIED` and `NOT_A_SEPARATE_IDENTITY` are retired.

**Activation** is not part of this procedure and needs a separate approval.

## 5. Failure, rerun and soft rollback

* A failure at migration #k leaves #1…#k−1 applied. Keep the switches off, remove the cause, run `inspect`, and write a **new** approval from the observed history, with a new evidence folder. At #10 this is a recovery (section 3).
* A completed database can be approved again; it is only verified.
* **The only supported rollback is soft:** take `snapshot`, set `Safety:StructuredIsolation:Enabled=false`, restart the same build, then run `soft-rollback-check`. It confirms the switch, the unchanged schema, history and guard, and that the plan and durable-advisory tables hold exactly the snapshotted rows; other changed tables are listed. It changes nothing. Schema rollback and application binary rollback are not offered.
* Restoring a backup is outside the tool and needs its own approval.

## 6. Limitations

* Every database test ran under one integrated login that creates, owns and drops disposable databases. **No restricted login of the tool or of a service was exercised** (section 8.5 later observed database users without a login through `EXECUTE AS`, which is not that). Missing permissions are tested only as constructed facts; that SQL Server reports them so for a real principal is not shown.
* The switch check reads the application's configuration **as the process started by the tool sees it** (the files in the application folder and the operator's environment). Settings that only the real service receives are not seen.
* Other sessions are checked before execution; nothing prevents a connection arriving afterwards.
* The new-database path was tested on databases created empty by EF. A database created by other means may differ in database options, which are neither compared nor set.
* Users, permissions, collation and database options are not part of the schema hash.
* One local SQL Server 17.0.1000.7 on Windows.
* SQL Server can still count a session for a moment after its client has closed it. `apply` then refuses with `OTHER_SESSIONS` before executing anything, and `inspect` reports it. The tool does not wait or retry; run it again once every client is gone (section 8.2).
* The limits of the guard and seal stand (documents 74 and 76): no protection against `DELETE`, `UPDATE`, `TRUNCATE` or anyone able to alter, disable, drop or restore. The original seal defect was reproduced under the harness identity, not an `INSERT`-only principal. Refusals of bulk files lacking a seal field are format failures and are **not** evidence of bulk-load protection.
* Evidence folders hold server and login names and row hashes; protect them.

## 7. Approvals still required for a real installation

| # | Approval or decision | Who |
|---|---|---|
| 1 | Access to one named server and database, read only (`inspect`) | Owner + DBA |
| 2 | For that database: full chain or no installation (R-2), naming the effects of S4 (#7), S5 (#8, ungranted reference permissions and lifecycle rows) and durable M2 (#9) | Owner + DBA |
| 3 | DBA review of the exact script hash, the database-level DDL trigger and the installer's rights, including `ALTER ANY DATABASE DDL TRIGGER` and the server-level right to see sessions | DBA |
| 4 | Backup and restore rehearsal, including that the DDL trigger is restored | Owner + DBA |
| 5 | The installation itself: window, operator, application stopped, stop authority | Owner + DBA |
| 6 | Runtime identity: no DDL rights (R-8), and the grant that lets it read the guard (expected `VIEW DEFINITION` on the database; untested) | DBA |
| 7 | Retention, export and destruction rules for plan and audit history (R-7); row-level protection (R-4) | Owner + DBA + HSE |
| 8 | Supported previous application build (R-6) | Owner |
| 9 | Activation, only after `verify-runtime` returns `RUNTIME_CHECKS_COMPLETE` for a really separate service identity under the DBA's stated R-8 policy, with the service's own report (section 8.6; never reached in this environment) | Owner + HSE |

**Undecided, so the tool refuses or does not offer them:** plan rows at an unguarded #10; SQL authentication for the installer; other database-level DDL triggers; other SQL Server versions or compatibility levels.

### 7.1 Least-privilege testing — authorized later and done in part (section 8.5)

Scope proposed, **inside one harness-created `SafePermit_Test_*` database only, dropped with it**:

| Principal (`CREATE USER … WITHOUT LOGIN`) | Rights inside that database | Question |
|---|---|---|
| `sp_t_runtime` | `db_datareader`, `db_datawriter` | Does the guard read as `UNVERIFIABLE`? Can it write plan tables and not remove the guard? |
| `sp_t_runtime_view` | the same plus `GRANT VIEW DEFINITION` | Is that grant sufficient? |
| `sp_t_runtime_deny` | the data roles plus `DENY VIEW DEFINITION` | Still unverifiable? |
| `sp_t_ddl` | `db_ddladmin` | What do the installer facts report without the trigger permission? |
| `sp_t_insert` | `INSERT` on the two plan tables only | Is a sealed table refused for an `INSERT`-only principal, including a bulk load that maps the columns? |

They would be exercised with `EXECUTE AS USER` in the test's own connection. No server login, server permission, instance setting or object outside that database. **Not covered by this scope:** the application, `sqlcmd` or the tool actually signing in as a restricted identity; the server-level right to see sessions. Those need a server login or Windows account, which changes the existing instance and is not proposed here.

## 8. Verification

All runs used this machine and harness-created databases. Evidence is under `docs/qa/slice-s/` (not tracked by git).

### 8.1 Accepted revision

`f8e907efab55c4f4cfa598de064dd8f75e2434c9`: the implementation of `1db7e73926983975d4ee3ed1881776c96de812c2` plus a test-only change (two files under `tests/`). Frozen source, same commit and clean tree at start and end, build exit 0, runner exit 0, no automatic retry, browser concurrency 1. 2026-12-05 21:29:26 to 2026-12-06 00:44:04.

| Group | Round 1 | Round 2 |
|---|---|---|
| Frontend | 588 | 588 |
| Server browser | 365 | 365 |
| Backend | 903 | 903 |
| Recovery | 126 | 126 |
| E2E tasks / permits / server mode | 13 / 40 / 42 | 13 / 40 / 42 |

All 14 steps exit 0; no failure, cancellation or skip reported. 60 of the backend tests are new in this slice.

| Evidence file | SHA-256 |
|---|---|
| `acceptance-02/results.json` | `cf5ddc543fe44deccf4b0e4974f3a479b5ec56860949129cfebbe5d76c52ef3e` |
| `runner-02.meta` | `9da622d930774e24dc35a80f2604e0b19ceb104348c0ea350013ba715ee643d4` |

### 8.2 The failed first acceptance

The acceptance of `1db7e73` **failed** (`runner_exit=1`). Round 1 passed (588 / 365 / 902 / 126 / 13, 40, 42). In round 2 frontend 588 and server browser 365 passed, backend was 901 of 902, and the runner stopped; recovery and E2E did not run in that round. The failed test was the partial execution at #8. The runner's log did not keep its message.

| Diagnosis on the unchanged `1db7e73` | Result |
|---|---|
| The five partial-execution cases alone, 15 times | All passed |
| The whole backend suite, repeated | Runs 1 and 2: 902 passed. Run 3: 2 failed, the same partial-execution case and the pinned-schema test, both `OTHER_SESSIONS` where the test read the database straight after its own SQL |
| Count taken on an already open connection just after another client closed | 186 of 2000 idle and 156 of 500 under CPU load still counted it; it drained within 20 ms. 0 of 300 after an exited `sqlcmd` |
| The installer's own opening and read after the test's SQL, in isolation | Not reproduced (0 of 11044 idle, 0 of 78 under load) |

Conclusion: the repeated failures show the message and its place. That the unrecorded first failure had the same cause is an **inference** from the same test failing. The counted session is taken to be the test's own just-closed connection; its identity was not captured.

Change: the test helper now waits, from outside the database, until no session is counted before it judges a database, and fails if one stays for 30 seconds. One new test shows that the installer itself still reports a held session at once and that the helper waits for it. No assertion, installer check or existing timeout was changed. A first version of the new test passed without the fix and was discarded.

| Evidence file | SHA-256 |
|---|---|
| `acceptance-01/results.json` (failed) | `9f651d09669f48158a736430eea6c09a8bf8b06fc9b182c7feafec7fe9b2a96d` |
| `runner-01.meta` | `f8135bc02ce83342107a992dbd832b44f27576e9e18c14f785af2a0b89f296f7` |
| `diag-backend-3.log` | `6667c8fa28c969b4380da6474e3d7a8c06a8ac15d8dc252f107f0acb2edd2f3c` |
| `diag-summary.log` | `d1d362ace3b951d434eb13dd34809dc544bd2be5a94d6c4b426a48c3abd56f16` |
| `session-probe-results.txt` | `b0ccf0403dd1a76b401791666aa71cfb9b6bcd1e9a12e7fb7d2e9fea735ceff9` |
| `session-probe-sequence.txt` | `8ead03f20047ef2b596d00df749cb82364e1e6a3a9ec37e29df719600e82a600` |
| `session-probe-sequence-2.txt` | `5ad6141a2a8e6dec9949d832a8b133b1798cacbea67df29ca1b66afdf888e98b` |

The probe tests were temporary and are not committed. One probe run was stopped by a time limit and its test host aborted; by creation time it left the disposable database `SafePermit_Test_4c1d3c58`. It was **not** dropped: removing leftover test databases needs separate approval.

### 8.3 Targeted runs before acceptance

| Log | Result | Cause and correction |
|---|---|---|
| `targeted-1.log` | 55 of 57 | A defect in the tool: verifying after a failure at #8 queried a conflicting table and threw instead of writing a `FAILED` receipt; corrected. A test user that had to change its password; corrected |
| `targeted-2.log` | 7 of 8 | The same test user setting |
| `targeted-3.log` | 57 of 57 | |
| `targeted-4.log` | 59 of 59 | After adding the other-build and command-line tests |
| `targeted-5-1.log` | 76 of 76 | After the helper change; the filter also takes other tests whose names match |

The first measurement of the schema pins failed on a collation conflict in the catalog query, which was corrected; that failed log was overwritten by the successful one (`pin-measurement.log`).

### 8.4 Coverage against document 75, section 4.6

| Id | State |
|---|---|
| S1 | Covered: empty and #6–#9 with synthetic LEGACY data, through `sqlcmd`; rerun changes nothing |
| S2 | Covered: injected failure in each of #7–#11 from #6, then completion |
| S3 | Partly (section 8.5): the verified script run as a user denied the trigger right stops at #10 with nothing of #11 left, and the owner then completes it. Not a real login or service |
| S4 | Partly (section 8.5): the application's own guard check under data roles, with `VIEW DEFINITION` and with `DENY`, and with the guard intact, disabled and missing. Through `EXECUTE AS` only |
| S5 | S5-1 done (section 8.6): installed by the tool from #6 with synthetic LEGACY data, both switches off, the golden LEGACY contract journey matches; no plan, notice or scope rows. S5-2 (production-sized or real database) not done |
| S6 | Covered for the refused states listed in the tests |
| S7 | **Not done**: no separately authenticated identity exists in this environment |
| S8 | S8-1 done (section 8.6) on a database installed by the tool to #11, under the harness identity. S8-2 (`INSERT`-only principal) and S8-3 (real login or separate process) not done |

### 8.5 Restricted identities (2026-12-06)

Authorized by the owner for restricted-identity testing only, inside one new disposable database per test, with database users WITHOUT LOGIN, database-scoped grants and `EXECUTE AS` with `REVERT`. No server login, server role or server-level grant; no existing database; `SafePermit_Test_4c1d3c58` and the other old databases untouched.

**Level (document `docs/deployment/TESTING-POLICY.md`, applied first).** Tests added plus one **compiled internal change to the installer assembly** (the hook below), with no change to behaviour when it is unset; it is not literally "tests only". Selected T/I: build, the new tests, then the whole backend group **once**, and the documentation checks. No seven-group round and no two rounds were run. The acceptance of section 8.1 covers the installer as of `f8e907e` only; it does not cover this code.

**Hook.** `Target.ActAs` is compiled into `SafePermit.Install.dll` as an internal member, visible to the test project through `InternalsVisibleTo`, and not reachable from the command line (checked in document 78, section 3). The connection then runs `EXECUTE AS USER` before reading. It only lowers rights; it is refused unless the database name starts with `SafePermit_Test_` and the user name matches `sp_t_*`. It adds no grant, retry or escalation.

| Principal (no login) | Rights in the database |
|---|---|
| `sp_t_nothing` | none |
| `sp_t_runtime` | `db_datareader`, `db_datawriter` |
| `sp_t_runtime_view` | the same, `GRANT VIEW DEFINITION` |
| `sp_t_runtime_deny` | the same, `DENY VIEW DEFINITION` |
| `sp_t_ddl` | `db_ddladmin`, data roles |
| `sp_t_ddl_notrigger` | the same, `DENY ALTER ANY DATABASE DDL TRIGGER` |
| `sp_t_ddl_only` | `db_ddladmin` only (added to the proposal: it cannot read the history) |

**Results (six tests, all passed).**

| Question | Result |
|---|---|
| Missing installer rights refused without partial change | The real `inspect` preflight and the real `apply`, acting as each principal, report exactly the missing rights and refuse before any execution: nothing, runtime and deny lack schema, trigger and definition rights and the session right; the view user lacks schema and trigger rights; `sp_t_ddl` lacks `VIEW DEFINITION`; `sp_t_ddl_notrigger` lacks the trigger right and `VIEW DEFINITION`. No evidence folder; history, catalog hash and the retention manifest unchanged after every refusal. The harness owner lacks none (it is an instance administrator) |
| Unreadable history | `sp_t_ddl_only` cannot read `__EFMigrationsHistory`: `apply` ends with SQL error 229 before execution. This is an **exit 1 failure, not a refusal**; nothing was executed. Not changed |
| Verified script without the rights | Run as `sp_t_runtime` it stops before the first migration (history stays at #6); as `sp_t_ddl_notrigger` it stops at #10, nothing of #11 remains and the state is the recognised unsealed #10, which the owner completes with the recovery approval. This tests the script under reduced rights, not the tool's own execution |
| Runtime identity without DDL | `sp_t_runtime`, `sp_t_runtime_view`, `sp_t_runtime_deny` are denied create, alter and drop of tables, disable and drop of the guard and creation of database triggers; data reads and writes still work; the guard, history and catalog are unchanged. `sp_t_ddl` can disable and re-enable the guard; `sp_t_ddl_notrigger` cannot |
| Guard visibility versus missing protection | The application's own check on a connection acting as each user: intact guard: data roles only `GUARD:UNVERIFIABLE`, with `VIEW DEFINITION` verified, with `DENY` unverifiable and never `GUARD:MISSING`. Guard disabled: `GUARD:DISABLED` for those who can see it, unverifiable for the others. Guard dropped: `GUARD:MISSING` only for those who can see definitions, unverifiable for the others |
| Installer success is not runtime verification | Both the `INSTALLED` and the `VERIFIED` receipts say `NOT VERIFIED`; `verify-runtime` with the installer's own connection is `NOT_A_SEPARATE_IDENTITY`, and the login it reports is the one the server returned for that connection, not the name supplied as the installer's. `RUNTIME_VERIFIED` itself was obtained by supplying `"someone-else"` as the installer name for the same connection: that tests the comparison and the output, **not a separately authenticated identity** (document 78, section 1) |
| Identity binding | The tool records `SUSER_SNAME()`. Under `EXECUTE AS USER` without a login that returns a SID-like name different from the original login while `ORIGINAL_LOGIN()` stays the owner. The tool does not record the original login. A connection string cannot impersonate, so `verify-runtime` cannot be given an impersonated session; this is shown as a fact of SQL Server, not as a test of the tool |

**What this does not show.** A user without a login reached by `EXECUTE AS` is not proof that a separately launched application, `sqlcmd` or command line authenticated as that user, so **full service-identity verification is not claimed**. The server-level right to see sessions cannot be held by such a user, so no principal here passes the session check and a successful run by an installer with exactly the sufficient rights was not shown. `RUNTIME_VERIFIED` was reached only by supplying a different name for the same connection. Metadata that a user cannot see may make a database look empty to the preflight (`sp_t_nothing`, `sp_t_runtime_deny`), always together with missing-right refusals.

**Remaining S5 and S8 gaps.** S5: the LEGACY contract after installation was exercised through two lists and the absence of feature rows; it was not compared with the golden baseline. S8: the seal and the insert that names it were not repeated on a database installed from the script, and the `INSERT`-only principal of the original proposal (`sp_t_insert`) was not created, so the seal defect is still reproduced only under the harness identity. *(Section 8.5 describes the tool before `6e7590f`; its `RUNTIME_VERIFIED` and `NOT_A_SEPARATE_IDENTITY` are retired, and S5-1 and S8-1 are closed in section 8.6.)*

**Runs.** `identity-targeted-1` (one of six failed: it assumed the owner lacks the session right), `-2` (failed: it assumed `db_ddladmin` includes `VIEW DEFINITION`), `-3` (passed); both were mistakes of expectation, corrected from measurement without relaxing any check. The whole backend group then ran once on the Release build: 909 passed, 0 failed (903 before, plus these six); build 0 warnings and 0 errors; documentation checks 99 of 99. The measurement test (`identity-probe.txt`) was temporary and is not committed. Fifteen `SafePermit_Test_*` and five `SafePermit_T_*` databases exist on the instance, among them `SafePermit_Test_4c1d3c58`; none was examined or dropped.

| Evidence file | SHA-256 |
|---|---|
| `identity-probe.txt` | `3d80b20945d153689540f50198711aada4002c1e32fa76c7b48c1a5e5a25966d` |
| `identity-probe-run-1.log` | `5999030c6cd707178f640923f4bbc555efb72e25168a002cca12aca9674fb6ae` |
| `identity-targeted-1.log` | `c8f8d7d776b1b79900444afb05529581bb195e9005b2954877cda20818ec3793` |
| `identity-targeted-2.log` | `d9bfcc214e3987f46f242ce768690624e86ee619f6b82a40f16dc3542e6c40a8` |
| `identity-targeted-3.log` | `5cd5833f98545ba46142622c2ca0670bdb421e00338cc5dff9696bcf1cd1d7a7` |
| `identity-build.log` | `8f5042a8f55c3c47b49b89c09ad2c6c728a0f11e10c35d9c9c07e196002dbb7e` |
| `identity-backend-full.log` | `bd1053b309c106705c65ec60685e240a6abd41cbc09de6c9351c2131265268c1` |
| `identity-docs.log` | `db01d5d704b8b0abc24ce788a9929a3e1f9aadc750938fdb02d7b1bfe24a2bcf` |

### 8.6 Closure slice: runtime verification blocks, S5-1 and S8-1 (2026-12-06)

Authorized by the owner as the closure slice of document 78. Disposable databases only; no existing database, no login, principal or grant, no installation or activation.

**Code.** `6e7590f` separates `verify-runtime` into the five blocks of document 78, section 2, adds the explicit `--r8` input (no default), the operator-supplied `--service-report`, and the application's `--report-runtime-identity`. `9401c6b` changes only the test helpers (below). The tested source is `9401c6b2dcc80e0ff97d7bfa5f015a22e20f1ad4`.

| Status | Category | Exit |
|---|---|---|
| `RUNTIME_CHECKS_COMPLETE` | complete: every block held under the stated policy, with the service report matching | 0 |
| `RUNTIME_IDENTITY_NOT_SEPARATE`, `RUNTIME_GUARD_FAILED`, `RUNTIME_PRIVILEGE_NOT_ACCEPTED`, `RUNTIME_CONFIG_MISMATCH` | failed | 1 |
| refusals (usage, target, unreadable service report) | refused, nothing judged | 2 |
| `RUNTIME_NOT_OBSERVED`, `RUNTIME_IDENTITY_NOT_ESTABLISHED`, `RUNTIME_GUARD_NOT_VERIFIED`, `RUNTIME_PRIVILEGE_INCOMPLETE`, `RUNTIME_CONFIG_NOT_ATTESTED` | incomplete: required evidence missing or unverifiable | 3 |
| `RUNTIME_POLICY_PENDING` | the R-8 decision was not supplied | 4 |

The worst category wins (failed, then incomplete, then policy pending); the other open statuses are listed in `alsoOpen`. Identity is compared by SID with both the receipt and the tool's own identity at that moment; a name-only receipt or an impersonated context (`ORIGINAL_LOGIN()` differs) is `INDETERMINATE`, never `SEPARATE`. Block E is operator-supplied evidence and is reported as such.

**S5-1.** A database created at #6 with synthetic LEGACY data, installed by the tool to #11, then the existing LEGACY contract journey on a host over that database with both switches off: it matches `Golden/legacy-isolation-contract.json` (isolation, gate, evidence and audit responses of that journey only, synthetic data). Permits exist afterwards and there are no plan, notice or scope rows.

**S8-1.** A database installed by the tool to #11; before the rollback a plain insert and a correctly formatted `SqlBulkCopy` into the plan tables are accepted (so later refusals are not formatting failures). The documented rollback then seals both tables; on each, a plain insert fails with 245, an insert naming the seal with 271, `SqlBulkCopy` without the seal column with 245 and with it 271, every message names `sealed_by_rollback`, and no row is written. Constraints are re-checked, `RECOVERY_NOT_APPROVED` is refused, the approved corrected-seal recovery completes and no seal column remains. Under the harness identity only.

**Application identity report.** The test runs the application's `--report-runtime-identity`, feeds its line to `verify-runtime` as the service report: block E is `ATTESTED_MATCH` while the status stays `RUNTIME_IDENTITY_NOT_SEPARATE`, because the harness has only one real identity.

| Run | Result |
|---|---|
| Targeted 1 | 18 passed, 1 failed: a test supplied a mismatching service report; the test was corrected, the classifier unchanged |
| Targeted 2 (closure and classification tests) | 14 passed |
| Targeted 3 (closure, classification and all installer tests) | 79 passed |
| Acceptance `acceptance-03` on `6e7590f` | **Failed**, `runner_exit=1`: frontend 588, server browser 365, backend 922 of 923; the runner stopped, recovery and E2E did not run. Failed: `An_interrupted_rollback_with_the_corrected_seal_is_resumed_only_when_the_approval_says_so`; the quiet log kept no message. Alone it passed (`fail-diag-1.log`) |
| Change `9401c6b` | Inferred cause, the mechanism of section 8.2: the helpers handed the database to `apply` straight after the test's own SQL, and the preflight helper alone waited. The apply and refusal helpers now wait from outside until no session is counted; the one test that holds a session on purpose opts out. No assertion, installer check or timeout changed. Targeted 4: 79 passed |
| Acceptance `acceptance-04` on `9401c6b` | **Interrupted, not evidence for or against the product.** Frontend 588 passed; in the server browser group `structured-isolation-gaps.test.cjs` test 58 timed out (900000 ms, recorded 10903293 ms), test 3 was cancelled by its parent, tests 59–61 could not start. Windows recorded sleep at 16:01:53 (Kernel-Power 42, "Sleep Reason: Button or Lid") and wake at 19:02:40. The idle test process was then stopped by the owner's instruction after its identity was revalidated (`acceptance-04/INTERRUPTED.md`, `acceptance-04/interruption-evidence/`). Sleep is the strongly supported explanation, not proof that the file has no defect |
| Acceptance `acceptance-05` on `9401c6b` | **Passed**, one complete round under the risk-based policy (not two rounds) |

`acceptance-05`: started 19:38:44, finished 21:22:41; same commit and clean tracked tree and `src`/`tests`/`tools` at start and end; build exit 0; runner exit 0; concurrency 1; no automatic retry.

| Group | Exit | Result |
|---|---|---|
| Frontend | 0 | 588 passed, 0 failed, 0 cancelled, 0 skipped |
| Server browser | 0 | 365 passed, 0 failed, 0 cancelled, 0 skipped (including `structured-isolation-gaps.test.cjs`) |
| Backend | 0 | 923 passed, 0 failed, 0 skipped |
| Recovery | 0 | 126 passed, 0 failed, 0 skipped |
| E2E tasks / permits / server mode | 0 / 0 / 0 | 13 / 40 / 42 checks passed; each dropped its own `SafePermit_E2E_*` database |

**Idle-sleep hold.** For `acceptance-05` only, a helper (`hold-awake.ps1`, started by `launch-acceptance-05.ps1`) held `ES_SYSTEM_REQUIRED` on its own thread; its log shows the thread state `0x80000001` at 19:38:44, the run starting only after that, and the release at 21:22:43 when the launcher exited; no helper remained. No power setting was changed and nothing ran elevated, so Windows' own request list (`powercfg /requests`) was **not** checked. Such a hold cannot prevent a manual sleep, lid closure, the power button or shutdown. The stale acceptance lock of `acceptance-04` was moved aside, unchanged, after its owner was confirmed gone.

**What this does not show.** No test reached `RUNTIME_CHECKS_COMPLETE` or `SEPARATE`: there is no separately authenticated identity here, and block E against a real service was not tested. R-8 is still undecided. S5-2, S8-2 and S8-3 were not run. Nothing was installed or activated, and this is not service-identity acceptance, DBA or HSE approval, or production readiness. Leftover test databases from earlier runs (including `SafePermit_Test_4c1d3c58`) were not examined or dropped.

| Evidence file (under `docs/qa/slice-s/`) | SHA-256 |
|---|---|
| `acceptance-05/results.json` | `e7dda9db4ea220cd1c5037d91bc019191de059646180e8c38ba355e06e8bb5ba` |
| `runner-05.meta` | `9a83f97fe1ae1889b1f8610f32ec0e2d6de4958002f21fbdbb6754d622862a5b` |
| `hold-awake-evidence/hold-acceptance-05.log` | `c52c8da84ae713217f703befd1c6ad8806f6dd3e99dd8f206d0111e9f2092fc6` |
| `hold-awake-evidence/precheck-acceptance-05.txt` | `b2d07941c51e142cac0c6ba4b51ab0d69825b5c5750c52407c3e9f5b4e2018c6` |
| `hold-awake.ps1` | `2a5007908ed1eb31038c1af38051a9cb1007156bf525fe74361173bdb239dd2e` |
| `launch-acceptance-05.ps1` | `b616742d5f8c0ccc7c861f984eb44ec4288a7fd7958aebd8e9a5f197a788870d` |
| `acceptance-04/results.json` (interrupted) | `8c9847087157c7bedcd1cf1f9b83795f58da1c20f47c508800616b8dc41a2464` |
| `acceptance-04/INTERRUPTED.md` | `1553fb9037a5b3b44d3c45c8845731affbaf095ae6c1e62171845fe78fc4d9a7` |
| `runner-04.meta` | `04fe3de24362eb61bdc8695b65f0661f91941afc7b9565f7133ca5e5bbb335bf` |
| `acceptance-03/results.json` (failed) | `d3602842da77cbef1b928124f666a40157f9951bced865f16e2ca1c2f0591314` |
| `acceptance-03/r1-backend.log` | `417f23c232a0117b5d044012fe28b9cdd52577273e6b11120df4e9d207f89966` |
| `runner-03.meta` | `96f5a3ecd390e8d38af2a70add4b5a49401cf610b933d40a51a77b7b505399ac` |
| `closure/fail-diag-1.log` | `402363b16751ea272ba1e7e3d961b0cc240df0e32f1684320aece61f3f6c241a` |
| `closure/targeted-1.log` | `241cf4a35bdcc7d6266385c6c2c07f490e133e87e843c3c4b088f91b5e34e8d4` |
| `closure/targeted-2.log` | `d17ffb27338e51264e26163a96090d4a227d398e8cd792605ea5c9cd9529c64c` |
| `closure/targeted-3.log` | `55bcd0c3fea3d80a55d14e5cedee656adc4f600bb95b275d4be656e4c866e662` |
| `closure/targeted-4.log` | `7fc0af19e2c150ccea5fa13b6fd98aa39616ae50c36034c396b4b8fc0267009b` |
