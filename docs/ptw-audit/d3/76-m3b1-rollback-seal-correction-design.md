# 76 — Rollback seal correction: design

Status (2026-12-05): **implemented and verified on disposable databases** under the owner's later authorization; tested commit `0b3a90edd3c902315ef24f952c9e65619cd27697`. Result in section 8. Sections 1–7 are the design as written before implementation and are kept unchanged; their [E] marks are superseded only where section 8 reports a measurement. No existing database was accessed.

Evidence: **[T]** shown by a committed test; **[R]** read in source; **[E]** expected from SQL Server behaviour, **not tested**; **[P]** proposal.

## 1. Defect

Document 75, section 2.2. `Down` of #11 seals the empty plan tables with `sealed_by_rollback int NOT NULL` [R]. A writer that names the column and supplies a number is expected to succeed [E], and `Down` of #10 then drops that row with the table. It needs only `INSERT`. So "no insert that reported success is later removed by the rollback" (document 74, section 9.2) does not hold for such a writer.

## 2. Required property

From the commit of #11 `Down` until the table is dropped or #11 `Up` runs again: **no statement that only needs data permissions can add a row to either plan table**, whatever columns it names, however it loads, and whatever session settings it uses. Actions that need `ALTER` or higher stay outside the claim.

## 3. Proposed correction [P]

Replace the plain column with a **persisted computed column whose expression fails for every row**, on both tables:

```sql
ALTER TABLE dbo.isolation_plan_revisions
    ADD sealed_by_rollback AS (CONVERT(int, 'sealed_by_rollback:' + id)) PERSISTED NOT NULL;
-- and the same on dbo.isolation_plan_points
```

| Expectation | Basis |
|---|---|
| Adding it to an empty table succeeds, because there is no row to compute; the expression references `id`, so it should not be folded as a constant | [E], **first thing to prove** |
| An insert that omits the column must compute it and fails (conversion error, expected 245) | [E] |
| An insert or bulk load that names it is refused, because a computed column cannot be written (expected 271 for `INSERT`) | [E] |
| A conversion failure is not turned into `NULL` by `ARITHABORT` or `ANSI_WARNINGS` settings; this is why a division by zero is **not** used | [E] |
| `Up` removes it with the existing `DROP COLUMN IF EXISTS`; `DropTable` in #10 is unaffected | [E] |
| The probe is unchanged: it counts columns named `sealed_by_rollback` | [R] |
| The application cannot write while sealed, as today; it does not map the column | [R] |

An insert that selects no rows still succeeds and adds nothing.

### 3.1 Why not the alternatives

| Alternative | Reason not chosen |
|---|---|
| Keep the column, add a `CHECK` or an `AFTER INSERT` trigger | A bulk load that maps the column can skip both by default |
| `DENY INSERT` | Changes permissions; does not bind owners; must be undone reliably |
| Rename the tables during `Down` | #10 `Down` drops by name and is not to be edited |
| Hold locks across both migrations | Each migration commits separately [T] |
| Disable the clustered primary key (blocks all access) | Strong, but also disables other indexes and foreign keys, which `Up` would have to rebuild and re-validate, and makes the sealed tables unreadable to backup verification. **Fallback only**, needing its own design |

If section 3 fails any test of section 5, **stop and report**; do not fall back or weaken a check without a new decision.

## 4. How it is delivered

**Edit `Down` of migration #11 in place** [P]. A later migration cannot do it: it would be reverted before #11 and cannot change what #11 `Down` then does.

* This edits a committed migration. The slice G authorization covered adding it; **editing it needs explicit approval.** #1–#10 stay byte-identical.
* Only `Down` changes. The migration id, `Up`, the guard text, the model snapshot and the designer stay. A database that already has #11 needs no change: `Down` runs from the build in use.
* #11 is known to have been applied only to disposable test databases; the repository has no remote and nothing here installed it elsewhere. No existing database was inspected to confirm it. If it was applied anywhere else, say so before approving.
* A checkout of `3b5f3e0`, and any rollback script generated from it, keeps the old seal. Slice S must name a commit that contains the correction.

Files: the migration; `StructuredIsolationRetentionTests.cs`; wording in documents 60, 72, 74, 75, 76 and the deployment guide if needed. No application, probe, permission or tool change is expected; if one proves necessary, report it first.

## 5. Tests (disposable databases only)

| Id | Case | Pass |
|---|---|---|
| C1 | **Red first, on unchanged source:** at #10, insert naming the column; then finish the rollback | Shows the insert succeeding and the row lost. If it does not, the defect statement is wrong: stop |
| C2 | Empty rollback to #10 with the correction | The seal is added to both tables without error |
| C3 | On each sealed table: insert omitting the column; naming it with a value; `DEFAULT VALUES`; `INSERT … SELECT`; `MERGE` | Every row-producing statement fails; row count stays 0; the error names the column |
| C4 | `SqlBulkCopy`: default mapping, explicit mapping without and with the column, `KeepNulls`, `TableLock`, with and without trigger and constraint options | All fail; row count 0 |
| C5 | Sessions with `ARITHABORT`, `ANSI_WARNINGS`, `QUOTED_IDENTIFIER` off | All fail; no `NULL` is stored |
| C6 | Concurrency as T8, plus a point writer in the first two windows and a value-supplying writer in each window | No insert reports success after the rollback has passed its count; a writer before it makes the rollback refuse |
| C7 | T4, T5, T9, T10 again: reinstall, stop at #10, recovery both ways, generated rollback script with plan data and empty, interrupted script on empty tables, reinstall by script | States and reports as document 75, section 2.3 |
| C8 | Privileged bypass: drop the seal column, then insert | Succeeds; recorded as outside the claim |

Expected error numbers in the existing seal tests change from 515 to the measured number, and are asserted exactly together with the column name. This follows the changed mechanism; it is to be listed in the report, not hidden.

Then: targeted backend tests, two sequential acceptance rounds on frozen committed code, tested commit recorded, failed evidence kept, documents updated and committed locally.

## 6. What stays unchanged

No protection against `DELETE`, `UPDATE`, `TRUNCATE`, renaming or altering tables, disabling triggers, or dropping or restoring the database. No force option. Application writers other than those listed in section 5 are covered only by the argument that a persisted computed value must be computed for every stored row [E]. Permissions, older builds, later migrations and installation remain as document 75. DBA acceptance is still required; slice S stays unauthorized.

## 7. Authorization text

> I authorize the rollback seal correction of document 76: edit only `Down` of migration #11 as in section 3, with the tests of section 5 on disposable databases through the existing guarded harnesses. Write C1 first. If any test of section 5 fails because of the design, stop and report. Run targeted tests, then two sequential acceptance rounds on frozen source, record the tested commit, keep failed evidence, update the documents and commit locally. No existing database, installation, permission change on the existing instance, activation, slice S, M3-b2/M4, push or deployment. Stop afterwards.

## 8. Result (2026-12-05)

### 8.1 Honest status of slice G

**The earlier implementation (`3b5f3e0`) did not satisfy the guarantee for a writer that supplies the seal value.** On that source an insert naming `sealed_by_rollback` succeeded while sealed (2 rows accepted), and the rollback then exited 0 and removed both plan tables with them. Its acceptance run passed because no test did this.

**Limit of that reproduction:** it ran under the test harness identity, which creates, owns and drops the disposable databases. It was **not** reproduced under an `INSERT`-only principal, and the correction was not verified under one. No least-privilege verification is claimed. No user was created and no permission granted.

### 8.2 Change

Only the body of `Down` in migration #11 changed: the seal is the persisted computed column of section 3, with a comment. Text before and after `Down`, `Up`, the guard, the designer, the snapshot and migrations #1–#10 are unchanged (`docs/qa/slice-g2/migrations-before.sha256`: only the #11 source file differs). No schema object was added beyond the column that replaces the old one; no safety policy changed.

**Stale text left in place:** the XML summary of the migration class still describes the old plain `NOT NULL` column. It is outside the authorized `Down` scope. A comment inside `Down` says it is replaced. Correcting the summary needs a separate approval.

Other files: `StructuredIsolationSealTests.cs` (new, 13 cases) and `StructuredIsolationRetentionTests.cs`. In the latter the expected error of existing seal assertions changed from **515 to 245** (the window test accepts 245 or 208), and a point insert naming the seal (271) was added to the window test. This follows the changed mechanism.

### 8.3 Measured behaviour (SQL Server 17.0.1000.7, local, disposable databases)

| Statement on a sealed table | Result |
|---|---|
| Insert without the seal column; multi-row; `INSERT … SELECT`, also with `TABLOCK`; `MERGE`; within a transaction with `XACT_ABORT OFF`; prepared before sealing | 245, message names `sealed_by_rollback:<id>` |
| Naming the column with a number, `NULL` or `DEFAULT`, also through `INSERT … SELECT` and `MERGE` | 271 |
| `DEFAULT VALUES` | 515 (`id` is null) |
| The error swallowed by `TRY/CATCH` | The batch reports no error; 0 rows stored |
| `INSERT … SELECT` selecting no rows | Succeeds; nothing stored |
| `QUOTED_IDENTIFIER`, `ANSI_NULLS`, `ANSI_PADDING`, `ANSI_WARNINGS`, `ARITHABORT`, `CONCAT_NULL_YIELDS_NULL` or `ANSI_DEFAULTS` off; `NUMERIC_ROUNDABORT` or `XACT_ABORT` on | Omitting the column: 245 or 1934. Naming it: 271 |
| `SqlBulkCopy`, eight option sets, mapping by name and by position | Without the seal column 245; with it 271 |
| `bcp` and `BULK INSERT` with a seal field in the file | 245 |
| `bcp` and `BULK INSERT` with a file without a seal field | Refused on file format (`bcp` unexpected end of file, 0 rows; `BULK INSERT` 4832). **This is a format refusal, not evidence about the seal** |
| Adding the seal to a table holding a row | 245 |

An unsealed control insert succeeds first, so the refusals are not caused by the fixture.

### 8.4 Concurrency, interruption and reinstall

Order is established from blocking reported by `sys.dm_exec_requests`, on revisions and on points.

* Writers arriving while the real #11 `Down` is held before commit (plain insert, insert naming the seal, bulk copy) were observed blocked; none succeeded (245 or 208; 271 or 208 when naming).
* A writer that started first was waited for; the rollback was refused (51030) and its row remained.
* In the tested cases no insert that reported success was later removed. This covers these cases, not every possible interleaving.
* An empty generated rollback script interrupted between #11 and #10 (blocking foreign key), with `-b` (exit 1) and without it (**exit 0**, so the exit code must not be trusted without `-b`): two empty sealed tables, no guard, the history keeps #10 and not #11. Recovery by `database update` was tested for the `-b` case.
* Reinstall by the idempotent script works from the sealed state and after a full removal.
* The generated rollback script carries the computed seal on both tables and no `int NOT NULL` seal (`docs/qa/slice-g2/rollback-final.sql`). The forward and rollback scripts generated before and after moving the expression into `Down` are byte-identical.

### 8.5 Verification record

| Stage | Evidence in `docs/qa/slice-g2/` (local, ignored by git) | Result |
|---|---|---|
| Stage 1, original source (`7a0f4da` plus tests) | `stage1-run1.log` | 5/8: the expected red defect and two concurrency timeouts caused by a test error (the row shape was read while the table was locked) |
| | `stage1-run2.log` | 7/8: only the expected red defect |
| Stage 2 | `stage2-run1.log` | 40/41: test setup error (foreign keys enabled again after reinstall) |
| | `stage2-run2.log` | 41/41 |
| Targeted | `targeted.log` and `t-*.log` | Backend 843/843, recovery 126/126, selected server files 54/54. Run before the expression and comment moved into `Down`; afterwards build and script comparison |
| Acceptance | `acceptance-01/`, `runner-01.*`, `build-acceptance-01.log` | Below |

Acceptance on `0b3a90edd3c902315ef24f952c9e65619cd27697`: Release, two sequential rounds, concurrency 1 and 1, `automaticRetries` 0, the same clean commit at start and end, build exit 0 (0 errors, 8 warnings), runner exit 0, local time 2026-12-05 12:52:43 to 16:01:19. No retry; only acceptance run of this correction.

| Group | Round 1 | Round 2 | Exit codes |
|---|---|---|---|
| frontend | 588/588 | 588/588 | 0, 0 |
| server-browser | 365/365 | 365/365 | 0, 0 |
| backend | 843/843 | 843/843 | 0, 0 |
| recovery | 126/126 | 126/126 | 0, 0 |
| e2e-tasks | 13/13 checks | 13/13 checks | 0, 0 |
| e2e-permits | 40/40 checks | 40/40 checks | 0, 0 |
| e2e-server-mode | 42/42 checks | 42/42 checks | 0, 0 |

No failure, cancellation or skip. SHA-256: `acceptance-01/results.json` `9761b411a9e85183d905f6bc65006e36c1cd0b6359dc33ba610d3179deb87f40`; `runner-01.meta` `16b4dd5e229a60f99bca9db4fb84016eb4d357a258f6cd8e1f283ac22a70d5cc`.

### 8.6 Artifact provenance

Changing a committed migration means two artifacts now exist under the same migration id. Any checkout of `3b5f3e0` (up to the commit before `0b3a90e`), and any build or rollback script made from it, keeps the old seal. An artifact must be identified by commit and file hash, not by migration id. `Down` runs from the build or script in use, so applying the corrected build to a database that has #11 needs no schema change; **but a database already stopped at #10 with the old seal stays exposed until `Up` runs again.** The migration state of the original or any existing database was **not** inspected or verified.

### 8.7 Remaining limits

* No `INSERT`-only or other least-privilege principal; harness identity only.
* No protection against `DELETE`, `UPDATE`, `TRUNCATE`; dropping or altering the seal column (shown possible for the harness identity), renaming tables, disabling triggers, or dropping or restoring the database.
* One local SQL Server on Windows; other versions, editions and compatibility levels untested. Application requests under load, other isolation levels and several simultaneous competing writers beyond those listed are untested.
* DBA acceptance and HSE decisions absent. No production readiness is claimed. Slice S is not authorized.
