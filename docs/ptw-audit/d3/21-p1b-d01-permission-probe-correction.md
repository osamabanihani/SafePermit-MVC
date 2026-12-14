# P1B-D01 — fail-closed SQL Server permission-probe correction

2026-11-09 (Asia/Amman). Implementation baseline `9c24f0b`. Scope: the user's **D01-only** authorization; [P1-B package 20](20-p1-b-recovery-acceptance-approval-package.md) is preserved and its blocker status updated. No G1/G2, backup, restore, database creation/change, migration, seed, permission/role change, service restart, certificate change, cleanup, provider/AI activation, push or deployment was authorized or performed.

**Outcome: D01 engineering correction verified. Overall P1-B remains NO-GO. Strict-TLS recovery-provider connection/acceptance: BLOCKED, not passed.**

## Root cause and exact correction

`tools/SafePermit.Recovery/SqlDatabase.cs` previously called `HAS_PERMS_BY_NAME(NULL,'SERVER',...)` and converted results using `Convert.ToInt32`. On the actual local SQL instance, both expressions returned SQL NULL even for the current sysadmin. `DBNull` could therefore produce a conversion failure instead of a controlled permission refusal.

The server-level probes now use the correct expression, as in [Microsoft's server-permission example](https://learn.microsoft.com/en-us/sql/t-sql/functions/has-perms-by-name-transact-sql):

```sql
SELECT HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DEFINITION') AS definitions,
       HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DATABASE') AS databases;
```

No grant has been added. The new gate:

- Requires exactly one row with the two expected columns. Each value must be a native Int32 in the valid 0/1 range; no Boolean/string/decimal/Int64 coercion is accepted.
- Allows continuation only when **both values equal integer 1**. A legitimate 0 produces `SERVER_METADATA_PERMISSION_REQUIRED`.
- Missing result/row/column, NULL/DBNull, malformed shape/type or out-of-range value produces `SERVER_METADATA_PERMISSION_UNAVAILABLE`.
- SqlException (including denied-query, timeout, deadlock and unknown provider error), invalid provider state, DataException and TimeoutException produce the sanitized UNAVAILABLE refusal. Raw provider text/inner exception is not attached or logged. No automatic retry occurs.
- Cancellation propagates and does not continue. Permission results are rechecked for every `Database()`/`PhysicalFiles()` operation, not cached after a prior success.

Both catalogue callers still await the permission check before their existing SELECT. A narrow **internal test-only SELECT reader seam** exercises these real public caller paths without sockets/SQL: it is not a public constructor/configuration/CLI switch, changes no connection settings and is not used by the CLI. The normal public constructor still uses the original SqlClient/master connection with `Encrypt=True`, `TrustServerCertificate=False`, integrated authentication, pooling off and no connection retry. All safety/target/path/source/identity/plan/signature/permission requirements and recovery SQL templates are otherwise unchanged. The separate database-level VIEW DEFINITION probe was not refactored as part of this server-probe ticket.

## Regression and build evidence

| Check | Actual result |
|---|---|
| Entire independent recovery test project | **126 passed / 0 failed / 0 skipped** = all **85 existing** tests plus **41 new** D01 cases |
| Granted checks | Actual `Database()` and `PhysicalFiles()` callers execute the exact corrected probe followed by their one expected SELECT only |
| Denied/missing/unavailable | Both callers stop after one probe; no subsequent database/file SELECT, retry or grant inference |
| Unexpected SQL errors | Actual SqlClient exception objects with codes 229, -2, 1205 and 50000 are constructed offline; sanitized refusal and no continuation verified |
| Provider failures/cancellation | State/data/timeout failures refuse; cancellation stops; a formerly granted caller is rechecked and denied on its next operation |
| Existing 85 tests | Retained unchanged, including safety boundaries, concurrency/replay/refusal and owned synthetic filesystem mechanisms. SQL recovery is mocked, never a real backup/restore |
| Whole solution Release build | **Succeeded, 0 errors**; five pre-existing Web-test analyzer/nullability warnings. No new warning suppression/dependency change |
| Scope/whitespace review | No application/frontend/model/migration/deployment-script change; staged whitespace review passes |

Commands executed:

```text
dotnet test tests/SafePermit.Recovery.Tests -c Release --no-restore -v quiet --logger trx
dotnet build SafePermit.slnx -c Release --no-restore -v quiet
```

Local evidence: OS-temp `SafePermit-P1B-D01/d01-recovery.trx` and `SafePermit-P1B-D01-build.log`. Unit tests do not open SQL connections; SqlClient error construction is reflection confined to the new test helper for the pinned provider. No actual denied login, database user/grant change, deadlock or SQL timeout was induced. Full Web/database/E2E suites were not run: they are outside this small CLI correction and some existing harnesses create/migrate/delete databases, prohibited by this authorization.

## Actual SELECT-only SQL diagnostics and TLS boundary

Inspected existing local instance: `DESKTOP-6IRNJ0B`, machine `DESKTOP-6IRNJ0B`, SQL `17.0.1000.7`, current Windows-authorized identity is SQL sysadmin. Only SELECT statements were issued. There was no application lock, lease, Engine/capture/plan/verification/recovery operation, application host or background/provider job invocation.

| Evidence channel | Actual outcome | What it does NOT establish |
|---|---|---|
| Authorized diagnostic `sqlcmd` connection, encrypted, explicit diagnostic trust bypass | Correct expressions **1 / 1**; previous server-class expressions **NULL / NULL**. Session reports encrypt_option TRUE, shared memory/NTLM | Trusted TLS, least privilege, or successful normal recovery-tool connection |
| Temporary independent diagnostic console using SqlClient and the **exact SQL constant from the corrected tool assembly**, not a hand-copied query | **definitions=1 (Int32), databases=1 (Int32)** | The diagnostic connection is separate and explicitly bypasses trust; it is not injected into or enabled in the recovery tool |
| Actual recovery `SqlDatabase.Identity()` using its unchanged strict connection, endpoint `localhost` | **BLOCKED**, certificate chain untrusted, SQL error `-2146893019` | No successful strict connection/permission gate is claimed |
| Same strict recovery connection, endpoint `tcp:DESKTOP-6IRNJ0B,1433` | **BLOCKED**, same certificate error | No endpoint fallback or TLS weakening is used |

The temporary console is outside the repository at OS-temp `SafePermit-D01-SelectOnly-bcb528629ce54662962bb04315aacd43`. It attempted the strict path first and did not report it passed. Its separately authorized diagnostic connection used SELECT only, checked the actual server/machine, retrieved the compiled permission-query constant, and printed only permission values/types and diagnostic classification. It did not call the internal test reader seam or read row values. No certificate/trust-store/server option was changed and no key/credential was printed.

Actual denied/unknown/error permission-result handling is verified by offline regression; no restricted principal was created and the current sysadmin diagnostic is **not** least-privilege acceptance. Live strict-provider verification remains **BLOCKED by TLS**, rather than being forced through a bypass.

## Database/data preservation and blocker status

The initial SELECT-only catalogue baseline was ONLINE/READ_WRITE `SafePermit_Dev`, six migrations ending `20261106203634_AddEmailOutbox`, no S4/S5 tables. Final read-only recheck is recorded below. No database-mutating SQL, recovery command or permission/configuration change was issued against **any database** in this task. Existing user records/accounts/permits/audit/payments were not written, migrated, seeded, backed up, restored or deleted by it. SQL connection/audit telemetry is not a change to application records. No full row export/freeze was performed, so this report does not claim that independent user/jobs activity stopped.

Final SELECT-only recheck: actual server `DESKTOP-6IRNJ0B`; Dev remains ONLINE/READ_WRITE (`is_read_only=0`), GUID `0CDC035F-6EEE-428A-BBC7-4932C8509211`; six migrations, latest AddEmailOutbox; zero S4/S5 tables; each of the four exact staged permission keys absent with zero role grants. Existing user database count remains 29. This is catalogue consistency evidence, not a claim that all independent clients' row activity was frozen. No existing record in any database was modified by this task.

- **D01: corrected** in code, 126 tests and positive SELECT-only diagnostic semantics verified.
- **E01: still BLOCKED** — strict certificate validation fails; diagnostic trust bypass is not acceptance.
- **E02–E07: not cleared by this task** — controlled directories/ancestor ACL review, least-privilege operator/credentials, key custody/escrow, chosen infrastructure/resource/certificate plan, retained synthetic fixture and actual SQL recovery acceptance still require separate approval and evidence. The diagnostic sysadmin identity is not the proposed limited operator.
- **Overall P1-B: NO-GO**. No G1/G2, backup/restore, S4/S5 Dev migration, cleanup, rollout or operational PTW/AI change follows automatically.

Exact delivery: `tools/SafePermit.Recovery/SqlDatabase.cs`; new `tests/SafePermit.Recovery.Tests/ServerMetadataPermissionTests.cs`; previously untracked package `docs/ptw-audit/d3/20-p1-b-recovery-acceptance-approval-package.md` with the follow-up status; this report. The preparation package is included to preserve the approved reference and deliver one clean local commit, not to add execution authority. Local commit can be found via `git log -1 -- docs/ptw-audit/d3/21-p1b-d01-permission-probe-correction.md`. No push/deployment.
