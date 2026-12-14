# 78 — Slice S closure plan: what `RUNTIME_VERIFIED` means, the `ActAs` hook, S5 and S8

Status (2026-12-06): **read-only investigation and documentation.** Nothing was installed, granted, created or run against any existing database; no source was changed. The CLI isolation of section 3 was checked by running the built tool with options that never reach a connection. This is not DBA or HSE approval, independent review or production readiness.

**Update (2026-12-06, closure slice):** the correction of section 2 is **implemented** (`6e7590f`) and S5-1 and S8-1 were run; the tested source is `9401c6b`, with one complete acceptance round passing (`acceptance-05`; document 77, section 8.6). Sections 1 and 3 describe the tool **before** `6e7590f` and are kept as the record of why it was changed. S is complete for disposable-database engineering only (section 5).

## 1. What `RUNTIME_VERIFIED` means today

Source: `Installer.VerifyRuntimeAsync` and `InstallCli` (`verify-runtime`).

| `RUNTIME_VERIFIED` is returned when | It is not conditioned on |
|---|---|
| the connection string named by `SAFEPERMIT_RUNTIME_CONNECTION` opens and names the target server and database | whether the connection really is the deployed service's: the string is whatever the operator exports |
| the application's `--verify-deployment`, started with that string substituted for the configured one, prints both the all-migrations and the guard lines | the service's own configuration, account, secret store or environment: the service is never started or read |
| `SUSER_SNAME()` of the connection differs, ignoring case, from the **text** `installerLogin` of the receipt file | the receipt being authentic, the installer's identity being observed again now, SIDs, `ORIGINAL_LOGIN`, authentication scheme, or an `EXECUTE AS` context |
| | DDL rights: they only append a finding |

**The test supplies `"someone-else"` as the installer name while using the same connection.** It exercises the comparison and the shape of the output. It is **not** a separately authenticated runtime identity, and it is not evidence that any real service identity was verified.

**The tests of document 77, section 8.5** show what SQL Server and the existing code report for six database users without a login reached by `EXECUTE AS`. They are **not** independent-service acceptance and **not** least-privilege acceptance: no login, no process signed in as these users, no server-level session right.

### When the CLI succeeds despite DDL findings

`verify-runtime` exits 0 **exactly when** the status is `RUNTIME_VERIFIED`. The DDL test (`CREATE TABLE` or `ALTER ANY DATABASE DDL TRIGGER` through `HAS_PERMS_BY_NAME`) only adds the sentence about R-8 to `findings`. So a separately signed-in login that is `db_owner` passes: status `RUNTIME_VERIFIED`, exit 0, the finding in the output. The check also does not look at `CONTROL`, `IMPERSONATE`, schema-level `ALTER`, or role membership as such, so a DDL-capable identity can also show no finding. `apply`, `verify` and `soft-rollback-check` have no runtime notion and exit 0 on success.

Documented requirements: R-8 "runtime login without DDL rights" is recommended as "Require" in document 72 and is **undecided** (documents 74, 75, 77); document 75 section 4.5 expects the guard to pass under the runtime identity; document 77 section 7 makes activation depend on a separate-identity `RUNTIME_VERIFIED`. **Until corrected, a `RUNTIME_VERIFIED` that carries a DDL finding must be read as "this connection saw the guard", not as R-8 satisfied, and the status alone is not an activation prerequisite.**

## 2. Narrow correction design (implemented in `6e7590f`)

Five separate blocks, each with what observed it. The result carries all of them; no block is folded into another.

| Block | Content | Provenance and statuses |
|---|---|---|
| A. Connection identity observed | on the connection actually used: `SUSER_SNAME()`, `SUSER_SID()`, `ORIGINAL_LOGIN()`, `USER_NAME()`, authentication scheme and transport from `sys.dm_exec_connections`, and whether it is an impersonated context (`ORIGINAL_LOGIN()` differs) | observed by this tool on a connection it opened from the supplied string. `OBSERVED` / `NOT_OBSERVED` |
| B. Comparison with the installer identity | against (1) the receipt's claim and (2) the identity the tool itself has at this moment, by SID and original login, not by text | the receipt is an unauthenticated file: its hash is recorded and it is a claim. `SEPARATE` / `SAME` / `INDETERMINATE` (no receipt, impersonated context, SID unavailable). Only `SEPARATE` counts |
| C. Schema and guard | the application's deployment check and the guard read under that connection | `PASS` / `UNVERIFIABLE` (cannot see) / `FAIL`. `UNVERIFIABLE` is never `PASS` and never reported as missing |
| D. Runtime privilege assessment | observed rights: create, alter, DDL trigger, `CONTROL`, `IMPERSONATE`, `db_owner`, `db_ddladmin`, server roles, and the rights on the plan tables; the limits of what was checked | `NO_DDL_OBSERVED` / `DDL_CAPABLE` / `INCOMPLETE`. **The policy is a separate, required input with no default** (`--r8`, values to be fixed by the DBA's decision, for example "require no DDL" or "record only"). Undecided policy cannot produce a passing result |
| E. Deployed service configuration | the real service, run by its own account with its own configuration, runs the application's check and reports the identity it used; the operator supplies that report; the tool records its hash and compares its identity with block A | operator-attested, never independently verified. `ATTESTED_MATCH` / `MISMATCH` / `NOT_PROVIDED` |

**Overall status and completion rule.** The first that applies, in this order: `RUNTIME_NOT_OBSERVED`; `RUNTIME_IDENTITY_NOT_SEPARATE` (B not `SEPARATE`); `RUNTIME_GUARD_NOT_VERIFIED` (C not `PASS`); `RUNTIME_PRIVILEGE_NOT_ACCEPTED` (D against the stated policy); `RUNTIME_CONFIG_NOT_ATTESTED` (E not `ATTESTED_MATCH`); otherwise `RUNTIME_CHECKS_COMPLETE`. Exit 0 only for the last, 2 for refusals, 1 otherwise. The last status is not activation approval and not independent verification; it says every block held under the stated policy. `RUNTIME_VERIFIED` would be retired so that the old name cannot be read as more than it is. R-8 is **not decided here**.

**As implemented, the completion rule differs in one respect.** Instead of the first-applicable order above, open results are grouped: failed (exit 1: identity the same, guard failed, privilege not accepted under the stated policy, service report mismatching), incomplete (exit 3: not observed, identity not established, guard not verifiable, privilege assessment incomplete, service report not provided), and policy pending (exit 4: `--r8` not supplied). The worst group decides the status and the others are listed in `alsoOpen`, so a missing policy or missing evidence can never end in exit 0 and a failure is never hidden behind a missing input. Exit 0 only for `RUNTIME_CHECKS_COMPLETE`; 2 for refusals. The policy values are `require-no-ddl` and `record-only`, with no default; R-8 remains undecided. Block A reads `SUSER_SID(ORIGINAL_LOGIN())`; the authentication scheme and transport of `sys.dm_exec_connections` are not recorded. Block E reads the line printed by the application's `--report-runtime-identity`. Statuses and exit codes: document 77, section 8.6.

**Tests for it.** Possible now in the disposable harness: pure classification tests over supplied observations (every block combination, no second login, no database), and the real observation queries under `EXECUTE AS` to show that an impersonated context is classified `INDETERMINATE`. **Needs new authorization:** any test with a real separately authenticated identity (a server login or Windows account on the instance), and any test of block E against a real service.

## 3. The `ActAs` hook, stated accurately

`Target.ActAs` is a **compiled, internal member of the shipped installer assembly** (`SafePermit.Install.dll`), used by `TargetReader.OpenAsync`; `InternalsVisibleTo` exposes it to the test project. It is not literally "tests only", and the commit message that says "test-only hook" is imprecise. Behaviour with `ActAs` unset is unchanged. When set it runs `EXECUTE AS USER`, which only lowers rights, and is refused unless the database name starts with `SafePermit_Test_` and the user name matches `sp_t_*`. It was added after the acceptance of `f8e907e`; the installer assembly of `8126c04` was verified at level T/I only (document 77, section 8.5).

**CLI isolation, verified by reading and by running the built tool:** the only references to `ActAs` are its declaration, `TargetReader` and the tests; the CLI builds targets through `Target.Create`, which never sets it; each command whitelists its options, and `inspect`, `verify` and `apply` each refused `--act-as`, `--ActAs` and `--actas` with `Refused (USAGE)` and exit 2 before any connection (run against a server name that does not exist). The usage text does not mention it, and the only environment variable the tool reads is `SAFEPERMIT_RUNTIME_CONNECTION`. `verify-runtime`, `snapshot` and `soft-rollback-check` share the same option check and were not run separately. Code running in the same process with reflection, or another assembly granted `InternalsVisibleTo`, could still set it; neither exists here.

## 4. Minimum tests still needed for S5 and S8

| Test | Content | Possible in the current disposable harness? |
|---|---|---|
| **S5-1** | A database installed by the tool from #6 with synthetic LEGACY data, both switches off, then the existing LEGACY contract journey (`PermitsTests.LegacyContract`) on a host over that database, compared with `Golden/legacy-isolation-contract.json`; no plan, notice or scope rows afterwards | **Yes**, with test code only: the journey must be parametrised on its host and database. It covers that golden file's isolation endpoints, not all LEGACY behaviour. **Done** (`9401c6b`, document 77 section 8.6) |
| **S5-2** | The same on a production-sized or real database | **No**: needs access to an existing database and its approval |
| **S8-1** | A database installed by the tool to #11, then an operator-style `database update` to #10 interrupted as in the existing test; the seal columns are recognised as the corrected seal; on both plan tables a plain insert (245), an insert naming the seal (271), `SqlBulkCopy` mapped and unmapped, all with 0 rows; the tool's recovery then completes and no seal remains | **Yes**, under the harness identity (repeats document 76 section 8.3 on a script-installed database; the schemas are pinned equal). **Done** (`9401c6b`, document 77 section 8.6), with a correctly formatted bulk copy shown to succeed before the seal |
| **S8-2** | The same statements by an `INSERT`-only database user, including a bulk copy under it | **No**: creates a new principal and grants; needs separate authorization, even though it stays inside one disposable database |
| **S8-3** | Any run as a real login or from a separately launched process | **No**: needs a server login or account on the instance |

## 5. Closure plan for S

1. **Done in this step (documentation):** this document; document 77 corrected where it said "tests only", where activation leaned on `RUNTIME_VERIFIED`, and where section 6 contradicted section 8.5; the gap register points here.
2. **Done in the closure slice:** the correction of section 2 (`6e7590f`), S5-1 and S8-1, a test-helper fix after the failed `acceptance-03` (`9401c6b`), and one complete seven-group round on `9401c6b` that passed (`acceptance-05`, after `acceptance-04` was interrupted by a system sleep). Results, failed and interrupted attempts and evidence hashes: document 77, section 8.6.
3. **S is complete for disposable-database engineering only.** It is not an installation or activation approval, not service-identity acceptance and not production readiness.
4. **Needs separate authorization or a decision:** the DBA's R-8 policy; any real login or service identity (including block E); S8-2; S5-2; the DBA and owner approvals of document 77, section 7.
