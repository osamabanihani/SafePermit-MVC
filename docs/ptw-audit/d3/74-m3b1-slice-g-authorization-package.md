# 74 — Slice G (retention guard): authorization package

Status (2026-12-05): **slice G is implemented and tested on disposable databases only; see section 10. It is not installed on any existing database and has no DBA or HSE approval.** Sections 1–8 were written as a **review only** package; slice G engineering was then authorized with the conditions of section 9. Sections 2–5 were revised after implementation to describe what was built. Read at HEAD `490640c21883cdf7a1f55e3afbbc28749ca36205`. No database was accessed. One check generated a rollback script of existing migrations to a scratch file (`dotnet ef migrations script`, no connection). Builds on document 72, sections 1–3; where this document differs, it says so.

Evidence: **[V]** read in source or generated output; **[C]** expected, to be confirmed by a named test; **[P]** proposal.

## 1. Current state [V]

* Migration #10 `20261202214849_AddIsolationPlanRevisions`: `Down` drops `isolation_plan_points`, then `isolation_plan_revisions`, with no check.
* Plan data is two tables only. Drafts, recorded and discarded revisions are rows of `isolation_plan_revisions` told apart by `status`; points are in `isolation_plan_points`.
* The availability probe (`StructuredIsolationInfrastructure`) requires the tables, columns, unique indexes and the #10 history row.
* The generated rollback script wraps **each migration in its own transaction** (`BEGIN TRANSACTION … COMMIT; GO`). Whether `database update` and `IMigrator` in EF 10.0.14 do the same is **[C]**.

## 2. Objects as built

One forward, hand-written migration #11 `<timestamp>_AddIsolationPlanRetentionGuard`. No model or snapshot change beyond tooling output. #1–#10 are not edited.

| Object | Created by | Behaviour |
|---|---|---|
| Database DDL trigger `TR_isolation_plan_retention` (`FOR DROP_TABLE`) | `Up` | For `dbo.isolation_plan_revisions` or `dbo.isolation_plan_points`: rolls back and throws **51030**, empty or not. Other tables unaffected |
| Seal: column `sealed_by_rollback int NOT NULL`, no default, on **both** plan tables | `Down`, only after the emptiness check passes | No insert can fill it by accident, so inserts fail (SQL error 515, or 208 once the table is gone). Disappears with the tables, or when `Up` runs again |

`Up` is re-runnable (drops and recreates the DDL trigger, removes any seal), creates the trigger through `EXEC` and sets the required `SET` options itself.

`Down` is one batch with `SET XACT_ABORT ON`: count revisions then points under `TABLOCKX, HOLDLOCK`; if either holds any row throw 51030; add the seal to both tables; drop the DDL trigger.

**Changed from the reviewed proposal:** the seal was first proposed as an `AFTER INSERT` trigger (`TR_isolation_plan_revisions_sealed`, 51031). That was rejected before authoring: a default `SqlBulkCopy` skips triggers and foreign keys, so it could have filled a sealed table. T13 shows that a bulk load skips them. No 51031 error and no seal trigger exist.

## 3. Behaviour

| Situation | Result |
|---|---|
| Any row of any status, or any point; target ≤ #10 | #11 `Down` throws 51030; trigger, tables, rows and history stay (T2) |
| Drafts only, or discarded revisions only | Same refusal. Drafts, recorded revisions, discarded revisions and points are all protected **against table removal** |
| Row edits or deletes | **Not protected** (decision R-4). The application's own draft editing is unaffected |
| Empty tables, target ≤ #9 | #11 `Down` seals and removes the guard; #10 `Down` drops the empty tables; reinstall works |
| Empty tables, target exactly #10 | Guard gone, both tables sealed, #11 row gone, feature unavailable and the seal reported. Applying #11 again restores it |
| Empty tables, manual `DROP TABLE` or rollback from a checkout without #11 | Refused: the DDL trigger does not count rows |
| `database update AddEmailOutbox` or S5 target with plan data | Refused at the first step (#11), so M2, S4 and S5 are not reverted (T3) |

### 3.1 `Down` ordering

EF reverts newest first, so #11 `Down` runs **before** #10 `Down` and necessarily removes the guard before the tables are dropped. Therefore:

1. #11 `Down` itself refuses while any row exists; the guard is never removed from a populated installation by this path.
2. With separate transactions, a row written between the two commits would be destroyed by #10. Document 72 did not cover this window. The seal closes it without editing #10. Requiring the #11 row (decision R-3) and stopping the application are not enough alone: a request already past the probe could still write.
3. A future migration #12+ is reverted before #11 refuses; those earlier reverts may persist [C]. Not covered by a test in this slice, because no #12 exists.

### 3.2 Bypasses and privileges

| Bypass (stays possible) | Needs |
|---|---|
| Disable or drop the guard trigger, or drop the seal column, then remove | `ALTER ANY DATABASE DDL TRIGGER` / `ALTER` on the table |
| `sp_rename` a plan table, then drop it under the new name (T13) | DDL rights |
| `DELETE` or `UPDATE` of rows | **The runtime login**, which has `db_datawriter` [V `deploy/sql/least-privilege-login.sql`] |
| `TRUNCATE` of points; `ALTER TABLE … DROP COLUMN` | `ALTER` on the table |
| `database drop`, `DROP DATABASE`, restore of an older backup, storage loss | Server or database administration |
| Rollback script run without stop-on-error | Operator error. In T9 data, guard and the #10/#11 history rows survived; other histories and later migrations were not exercised |

Installing needs `ALTER ANY DATABASE DDL TRIGGER` besides table DDL; the template migration login (`db_owner`) covers it, the runtime template has no DDL rights. **No existing login or permission was inspected.** The recovery tool's schema manifest reads `sys.triggers` (presence and disabled state) but, from its queries, appears not to capture a database trigger's text [V query; C].

### 3.3 Availability: the guard itself is verified

The probe requires the #10 and #11 history rows **and** reads the guard. This replaces the history-row-only proposal (condition 9.1).

| Observed with the switch on | Reported problem |
|---|---|
| No database trigger, and the login can see definitions | `GUARD:MISSING` |
| Trigger disabled | `GUARD:DISABLED` |
| Stored text differs (white space ignored), other or extra events, or `QUOTED_IDENTIFIER` off | `GUARD:ALTERED` |
| Login cannot see the trigger or its text, or the read fails | `GUARD:UNVERIFIABLE` |
| A seal column is present | `GUARD:SEAL_PRESENT` |

Any problem gives `SCHEMA_MISSING`: structured reads say unavailable (reason only to the Safety Officer and company administrators), writes answer 503 `STRUCTURED_LOTO_UNAVAILABLE`; the problem list is logged and never sent to a browser. With the switch off the answer is `DISABLED` without a probe. `--verify-deployment` reports the guard once #10 is applied: PASS when verified; FAIL when the switch is on or a seal is present; otherwise WARN.

**Privileges.** Seeing a database trigger and its text needs, for example, `VIEW DEFINITION` on the database. The least-privilege runtime template (data reader and writer) does not include it, so under that login the feature is **expected to stay unavailable as UNVERIFIABLE** until a DBA decides to grant visibility. No such session was tested: no user or grant was created, and the unverifiable verdict is covered by a test of the pure assessment only.

**Limits.** The answer describes the moment of the read (cached for one request). It cannot stop someone disabling or dropping the guard a moment later.

LEGACY isolation list, verify, release, gates and permits do not depend on the probe (tested with the switch off, on, and on with the guard disabled). A database holding #10 data without a verified guard hides that data in the feature; it is not deleted.

### 3.4 Compatibility

* **Release A (#1–#6):** `database update` would install #7–#11, all five. Slice G adds no standalone path (slice S, decision R-2). `tools/demo-setup.cjs` still targets `AddEmailOutbox`; its excluded-migration list must name #11 [V `demo-lib/target.cjs`, `tests/demo-setup.test.cjs`; **missing from document 72 section 5**].
* **Durable M2:** #11 has no schema dependency on M2. Because history is linear, an **EF rollback of M2, S4 or S5 would be refused whenever plan data exists**. M2's switch-off and its standalone rollback script (document 68) remain; T7 runs that script beside the DDL trigger and compares the plan data. M2 tables get **no** protection from this guard.
* **Standalone-installed M2 on #1–#6:** `database update` applies #7, #8, #10, #11.
* **Deployment check:** `--verify-deployment` reports #11 as pending until applied, and the guard state (section 3.3).

### 3.5 Soft rollback and identity visibility

Switch off and restart; keep tables, rows, history and audit rows. Switching on shows the same data.

| Rollback | Plan recorder and creator names | Legacy isolation list verifier names |
|---|---|---|
| Current build, switch off | Not shown (structured reads unavailable) | **Restriction stays**: administrators and the site's Safety Officer only. The code does not depend on the switch [V `SafetyController`] |
| Older build `9f219a21` | Not shown (no feature) | **Shown to Workers and Supervisors again** [V diff] |

Gate and Stop Work decider names are unchanged either way. The evidence pack's isolation items carry no names [V]. Slice G does **not** choose a supported older build (decision R-6).

## 4. Implementation

| File | Change |
|---|---|
| `src/SafePermit.Data/Migrations/<ts>_AddIsolationPlanRetentionGuard.cs` + designer | Section 2 (migration `20261204162114_AddIsolationPlanRetentionGuard`) |
| `src/SafePermit.Web/Permits/StructuredIsolationInfrastructure.cs` | Require both history rows and the verified guard (section 3.3); `Cli/DeploymentChecks.cs` reports it |
| `tools/demo-lib/target.cjs`; `tests/demo-setup.test.cjs` message | Name #11 as excluded |
| `StructuredIsolationRetentionTests.cs`, `StructuredIsolationRetentionTools.cs`, `PermitsTests.StructuredIsolationRetention.cs` (new), `PermitsTests.LegacyContract.cs` | Section 5 |
| `AppFixture.cs` | Test-only fix found during this slice (section 10.4) |
| `PtwReadinessMigrationTests.cs`, `PtwReadinessTests.cs`, `SimopsDurableInstallationTests.cs`, `tests/server/ptw-readiness.test.cjs` | Newest-migration, pending-list and count expectations (10→11; pending +1). Any further one found by the run is reported |
| `README.md`, `AGENTS.md`, `docs/SERVER-DATA-API.md`, `docs/deployment/DEPLOYMENT-GUIDE.md` | Targeted update is a rollback; soft rollback; guard, bypasses, required permission. Correct the stale migration counts (README "eight", AGENTS "nine") |
| Documents 60, 72, 74 | Result and limits |

Not included: row-level triggers, force flag or override, standalone scripts, a synthetic #12, starting an older build.

## 5. Deterministic tests (disposable databases only; results in section 10)

T2 is written first and must fail on current source. Every refusal compares a before/after manifest: history rows, plan schema, triggers with enabled state, row counts, revision ids/statuses/`content_hash`, point rows, plan audit rows.

| Id | Case | Pass |
|---|---|---|
| T1 | Empty database to head | Guard present and enabled, no seal; probe available |
| T2 | Only recorded; only draft; only discarded; with points; target M2 | 51030; manifest identical |
| T3 | Populated; targets S5 and `AddEmailOutbox` | 51030; nothing reverted |
| T4 | Empty; target M2; reinstall | Tables and triggers gone, then restored |
| T5 | Empty; target exactly #10; also a sealed installation removed completely | Insert fails; probe `SCHEMA_MISSING` with the seal named; reapplying #11 removes the seal |
| T6 | #10 `Down` SQL or manual `DROP TABLE` while guarded, empty and populated | 51030 |
| T7 | Unrelated table drops; document 68 rollback script with plan data | Succeed; plan manifest identical |
| T8 | Writer holding an uncommitted insert when `Down` starts; writer arriving after the count and before the removal commits; writers between the #11 and #10 transactions | `Down` waits, then refuses and keeps the row; later writers fail; no insert that reported success is removed. Ordering is established from observed blocking in `sys.dm_exec_requests`, not from sleeps |
| T9 | Generated rollback script with and without stop-on-error | Rows survive; history outcome recorded; recovery by reapplying shown or reported as manual |
| T10 | Idempotent forward script through `sqlcmd`, with and without `-I`; run twice | Guard works, or the required option is documented. (#10's filtered indexes may already require `-I` [C]) |
| T11 | Guard disabled, altered, extra event, missing; seal present; history row missing; unreadable (assessment unit test); LEGACY with a broken guard | Never healthy; LEGACY contract equals the golden baseline |
| T12 | Soft rollback: store plans, switch off, legacy verify/release, switch on | Plan manifest identical; name visibility as section 3.5 |
| T13 | Bypasses: disable trigger, rename then drop, `TRUNCATE`, `DELETE`; bulk load that skips triggers; default bulk load into a sealed table | Bypasses demonstrated and recorded as unprotected; the default bulk load cannot fill a sealed table |

Then two sequential acceptance rounds on frozen committed code per `AGENTS.md`, with the tested commit and host records; failures preserved and investigated; no weakened assertion or raised timeout; documentation committed separately.

## 6. Decisions

Case ids in document 72 section 3 also start with "R-"; below, R-n means a **decision** of section 7.3.

| Decision | Blocks G? | What is asked now |
|---|---|---|
| **R-1** guard as forward #11 with DDL trigger | **Yes** | Owner approval to author and test on disposable databases, including the seal. Document 72 names Owner + DBA: DBA acceptance is proposed as a condition of any existing database, not of authoring. The owner must accept that split or obtain DBA approval first |
| **R-3** unavailable without the #11 row | **Yes** | Owner: yes or no |
| **R-5** no force flag or override | **Yes** (fixes `Down`) | Owner: yes for G. DBA concurrence stays open before installation |
| R-2 Release A path | No (slice S) | Nothing |
| R-4 row-level protection | No | Nothing; stays unprotected |
| R-6 supported rollback build | No | Nothing |
| R-7 backup, retention, export | No | Nothing; needed before real data |
| R-8 runtime login without DDL | No | Nothing; needed before installation |

## 7. Three separate things

**A. Can be authorized now (engineering, disposable databases):** sections 2, 4 and 5.

**B. Needs a separate approval (any existing database):** named instance and database (`SafePermit_Dev` stays untouched); exact migration list or script hash; DBA approval including the database-level trigger and permission; R-8; backup and rehearsed restore; maintenance window with the application stopped; before/after manifests and stop conditions. Activation, application rollback and data destruction are each separate again (document 72, section 7).

**C. HSE:** **no HSE decision blocks authoring or testing G.** The guard protects stored data; it defines no isolation rule, gate, verification or work permission. HSE becomes relevant for how long recorded plans must be kept and who may approve destroying them (part of R-7), and for any later activation or rule that makes a plan affect work (document 72, section 7.1). Passing G is not HSE approval.

## 8. Authorization text

> I authorize slice G only, as defined in document 74, sections 2, 4 and 5. I approve R-1 (forward migration #11 with the DDL trigger and the `Down` seal, for authoring and testing on disposable databases; DBA acceptance required before any existing database), R-3 (feature unavailable without the #11 row) and R-5 (no force or override). Historical migrations are not edited. Apply migrations only to disposable databases created and dropped by the guarded harnesses. Run targeted tests, then two sequential acceptance rounds on frozen source, record the tested commit, keep failed evidence, update documents 60, 72 and 74, and commit locally. Do not implement S, access `SafePermit_Dev` or any existing database, activate features, start M3-b2 or M4, push or deploy. Stop after G.

## 9. Authorization and acceptance conditions (2026-12-04)

The owner authorized slice G **engineering implementation and disposable-harness testing only**: R-1 (additive forward migration, no historical edit), R-3 (unavailable when the protection is absent **or cannot be verified**) and R-5 (no application-level force or override). DBA acceptance is still required before installation on any existing database; the authorization is not independent DBA approval. The following conditions were added before implementation and override sections 2–5 where they are stricter.

### 9.1 Actual protection is verified

* A history row alone is insufficient. The probe must read the guard itself: database-level trigger present, enabled, bound to `DROP_TABLE` only, and its stored definition equal to the expected version (whitespace and line endings normalised); no seal present.
* A missing, disabled, altered or unverifiable guard, or a present seal, is never healthy. The probe reports which.
* The privileges needed to see the guard, and what the check cannot establish, are documented. No privilege is granted and no account is changed on the existing SQL instance.
* LEGACY operations do not depend on the result.

### 9.2 The seal is a design to validate

* Rollback is exercised through the actual `dotnet ef database update` path and through a generated script, on disposable databases.
* A concurrent writer is placed before the empty check, between the check and the end of the guard removal, and between guard removal and table removal, using observed lock blocking. A sleep is never the proof.
* Pass: no insert that reported success is later removed by the rollback.

### 9.3 Data and scope

* Any plan revision or point (draft, recorded, discarded) refuses removal.
* Covered: empty rollback, reinstall, a failed transaction and a partly executed rollback. The seal must not persist unreported in a supported state or block recovery without a stated condition. **If these cannot be met, stop and report the blocker; do not weaken the protection.**
* Not in scope: row-level `DELETE`/`UPDATE` protection, M2 tables, any guarantee against privileged administrators.

## 10. Result (2026-12-05)

### 10.1 Revisions

| Revision | Content |
|---|---|
| `490640c21883cdf7a1f55e3afbbc28749ca36205` | Base. T2 written first and run here on unchanged source: 4 of 4 failed, the rollback destroyed plan data (`docs/qa/slice-g/red-t2.log`) |
| `3b5f3e0bb8e0867094ca0aedd78a552f2708f12f` | Slice G code, tests and operational documents; **tested commit** |

Historical migration files are byte-identical to the base (`docs/qa/slice-g/migrations-before.sha256`). Logs under `docs/qa/` are local and not tracked by git.

### 10.2 Acceptance

`docs/qa/slice-g/acceptance-01` on `3b5f3e0`, Release, two sequential rounds, concurrency 1, no retries, same clean commit before and after. All 14 groups exit 0. Per round: frontend 588/588, server and browser 365/365, backend 830/830, recovery 126/126, E2E tasks 13/13, permits 40/40, server mode 42/42.

### 10.3 Concurrency and partial execution, as observed

* `dotnet ef database update` ran #11 `Down` and #10 `Down` in separate transactions (#11 committed while #10 was blocked), so the between-migrations window is real. The seal covers it.
* A writer already holding an insert was waited for; its row made the rollback refuse. Writers arriving later could not succeed. No case removed a row whose insert had reported success.
* A rollback stopped after #11 (blocking foreign key) leaves sealed, empty tables, reported as unavailable. Recovery is either to update to head (restores the guard) or to remove the blocker and finish the rollback.
* The generated rollback script, run with and without stop-on-error against stored plan data, kept the data and the guard, and the history rows of #10 and #11. Against empty tables it removes them.
* The generated forward script needs `sqlcmd -I`. Without it, it fails at #10's filtered index (error 1934) and installs nothing; this predates slice G. The deployment guide now says so.

### 10.4 Failures met and kept

| Log in `docs/qa/slice-g/` | What happened |
|---|---|
| `retention-1.log` | 22/28: a wrong integer cast in a new test helper; the `sqlcmd -I` requirement; an `EXECUTE AS USER = 'guest'` attempt that cannot open the database (removed; no user was created) |
| `retention-2.log` | 25/29: four timeouts creating disposable databases |
| `t-backend.log` | 828/830: one expected migration count not updated (4 → 5); the same creation timeout |

The timeout was a race in the test fixture that predates slice G: the host started before the database existed, and another connection to the new database makes the following `ALTER DATABASE … SET READ_COMMITTED_SNAPSHOT` wait until it times out. `race-mechanism-2.log` shows an idle connection alone causing that timeout on a disposable database (temporary test, not committed; the first attempt, `race-mechanism-1-pool-still-open.log`, failed because the fixture's own pooled connection was still open). The fix creates the database before the host starts. No timeout, assertion or retry setting of the existing tests was changed. Rerun: `t-backend-2.log` 830/830.

### 10.5 Limitations

**Correction (2026-12-05):** the first item below was subsequently reproduced and corrected; see section 11. As built in `3b5f3e0`, slice G did **not** satisfy the guarantee for a writer supplying the seal value.

* **The seal does not stop a writer that names `sealed_by_rollback` and supplies a value.** Such an insert is expected to succeed, needs only `INSERT` permission, and would be dropped by #10 `Down`. Not tested. The statements about the seal in sections 2, 3.1 and 10.3 hold only for writers that do not name the column (document 75, section 2).
* No protection against `DELETE`, `UPDATE` or `TRUNCATE`; the runtime role `db_datawriter` can delete plan rows.
* Anyone able to disable or drop triggers, alter or rename the tables, or drop or restore the database can bypass the guard and seal. No guarantee against privileged administrators.
* The durable M2 tables are not protected. While plan data exists, an EF rollback past #11 (including M2, S4 and S5 targets) is refused.
* Under a login without definition visibility the feature is expected to be unavailable; not tested with such a login.
* A build older than this one on a database stopped at #10 is expected to report the feature available while inserts fail naming `sealed_by_rollback`. Not run.
* A later migration #12 or above would be reverted before #11 can refuse; not tested because none exists.
* Windows and one local SQL Server only. No existing database was accessed, installed, backed up or restored. No standalone script, activation, push or deployment.
* DBA acceptance (including the database-level trigger and permissions) is still required before any existing database; the HSE decisions of document 72, section 7.1 remain open.

## 11. Rollback seal correction (2026-12-05)

Authorized separately; full record in document 76, section 8. Tested commit `0b3a90edd3c902315ef24f952c9e65619cd27697`; acceptance `docs/qa/slice-g2/acceptance-01`, two rounds, per round frontend 588, server browser 365, backend 843, recovery 126, E2E 13/40/42, no failure, skip or retry.

* Defect confirmed on the earlier source: rows naming the seal were accepted and the rollback then removed them with the tables. Reproduced under the harness identity, **not** an `INSERT`-only principal.
* The seal of #11 `Down` is now a persisted computed column that cannot be evaluated for any row. Inserts omitting it fail with 245 instead of 515; naming it fails with 271. This replaces the seal described in sections 2, 3.1 and 10.3.
* Editing a committed migration changes artifact provenance; no existing database's migration state was verified. The migration class summary still describes the old column.
* The remaining items of section 10.5 stand.
