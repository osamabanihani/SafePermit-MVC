# 75 — Slice G verification handoff and slice S installation design

Status (2026-12-05): **documentation and design only.** No code, migration or test changed for this document, no database was accessed, nothing was granted, installed, activated, pushed or deployed. Slice S is **not authorized and not implemented**.

Evidence: **[T]** shown by a committed test; **[R]** read in source, git or the acceptance files; **[E]** expected from SQL Server or EF behaviour, **not tested**; **[P]** proposal.

**Later update (2026-12-05):** the gap of section 2.2 was reproduced (under the harness identity, not an `INSERT`-only principal) and corrected in `0b3a90edd3c902315ef24f952c9e65619cd27697`; see document 76, section 8. Sections 1–3 describe `3b5f3e0` and are kept as the record; wherever they describe the seal or error 515, document 76 section 8 replaces them. The slice S design below is amended as follows: the approved commit must contain the correction (a script from `3b5f3e0` is not acceptable); S8 is covered for `database update` and seal behaviour by the new tests, and S still has to repeat it on its own script path; the line in section 4.5 about a decision on section 2.2 now means DBA acceptance of the corrected seal and its limits.

**As written before the correction:** the rollback seal of `3b5f3e0` does not stop a writer that names the seal column. Document 74 did not say this plainly.

**Later update (2026-12-06):** slice S was authorized for engineering and disposable-database testing, implemented and accepted in `f8e907efab55c4f4cfa598de064dd8f75e2434c9`; see document 77, which replaces section 4 where they differ. Section 8.4 there lists which of S1–S8 are covered. S3, S4 and S7 are not done. No real installation is authorized.

## 1. Slice G evidence

### 1.1 Revisions and git state [R]

| Item | Value |
|---|---|
| Base | `490640c21883cdf7a1f55e3afbbc28749ca36205` |
| Code, **tested commit** | `3b5f3e0bb8e0867094ca0aedd78a552f2708f12f` |
| Documentation after it | `c7616d20c097e0226d2a9aac0e83dc06a0dc500c`; differs from the tested commit only in documents 60, 72 and 74 |
| Git status before this document | Branch `main`, `git status --porcelain` empty. Ignored files exist, including the evidence under `docs/qa/` |

### 1.2 Frozen-source evidence [R]

Directory `docs/qa/slice-g/acceptance-01` (local, ignored by git), launched by `docs/qa/slice-g/run-acceptance-01.cmd`.

* `results.json`: head `3b5f3e0…` at start and at the last step, `trackedChanges` and `sourceChanges` empty both times; Release; browser concurrency 1 and 1; `automaticRetries` 0.
* `runner-01.meta`: same commit before and after; no tracked change and no untracked file under `src`, `tests`, `tools`; build exit 0 (0 errors, 8 warnings); runner exit 0. Local time 2026-12-04 20:47:28 to 23:59:55 (+03:00).

| File in `docs/qa/slice-g/` | SHA-256 |
|---|---|
| `acceptance-01/results.json` | `454f28e9420b0235eaddc097527370a7b516b47aa20f22ac898b8173b6d4ce22` |
| `runner-01.log` | `ebcd096821c3940b6fbfeca1e4aaade5d8e62ee33b0214a08092119587397ad9` |
| `runner-01.meta` | `1c1ecac9f8dbe584467264a93f9668f4813a0fa2e1b72da7f73fc87b2414489f` |
| `build-acceptance-01.log` | `a9c4222038837bf81642c5c297dfe86ccb7912498744cc6f640472578566d635` |

### 1.3 Results, seven groups, two rounds [R]

| Group | Round 1 | Round 2 | Exit codes | Failed / cancelled / skipped / todo |
|---|---|---|---|---|
| frontend | 588/588 | 588/588 | 0, 0 | 0 / 0 / 0 / 0 in both |
| server-browser | 365/365 | 365/365 | 0, 0 | 0 / 0 / 0 / 0 in both |
| backend | 830/830 | 830/830 | 0, 0 | 0 failed, 0 skipped in both |
| recovery | 126/126 | 126/126 | 0, 0 | 0 failed, 0 skipped in both |
| e2e-tasks | 13/13 checks | 13/13 checks | 0, 0 | no failed check |
| e2e-permits | 40/40 checks | 40/40 checks | 0, 0 | no failed check |
| e2e-server-mode | 42/42 checks | 42/42 checks | 0, 0 | no failed check |

No automatic or manual retry; this is the only acceptance run of slice G. Failures met **before** it (red test, two retention runs, one whole-backend run, one diagnostic attempt) are kept and listed in document 74, sections 10.1 and 10.4. After the documentation commit, the frontend files that refer to the audit folder passed 99/99 (`docs-frontend-1.log`).

## 2. The rollback seal

`Down` of #11, only after both tables are counted empty under exclusive locks, adds `sealed_by_rollback int NOT NULL` without a default to both plan tables, then drops the DDL guard. `Down` of #10, in a later transaction, drops the tables without checking anything.

### 2.1 Which writers it stops, by schema state

| State | Writer that does **not** name `sealed_by_rollback` | Basis |
|---|---|---|
| #11 installed (normal) | Inserts work; no seal exists | [T] T1, T4, T5 |
| #11 `Down` running, not committed | Waits on the locks, then fails (515, or 208 if the table is gone) | [T] T8, revision insert |
| #11 reverted, history at #10 | Fails, 515 | [T] T5, T8, T9 |
| Below #10 | Tables do not exist, 208 | [T] by T8 where the drop wins; otherwise [E] |
| After #11 `Up` runs again | Seal removed; inserts work | [T] T5, T9 |

"Does not name the column" covers: this application and any build that maps the #10 schema [E for older builds, not run], ordinary `INSERT` statements with the #10 column list [T], and a default `SqlBulkCopy` whose mappings omit the column [T] T13.

### 2.2 An insert that supplies the seal value

**It is expected to succeed.** [E] The column is a plain `int`; no constraint, trigger or permission restricts its value. Any principal with `INSERT` on the table, including a `db_datawriter` runtime login using hand-written SQL or a bulk load that maps the column, can add a row to a sealed table (subject to the usual keys). If #10 `Down` then runs, **that row is dropped with the table, without warning.** No test exercises this.

Consequences:

* The condition of document 74, section 9.2, "no insert that reported success is later removed by the rollback", is established **only for writers that do not name the seal column**. It is not established for arbitrary writers. This is a limit on slice G's claim, and the owner may treat it as a blocker.
* It needs a deliberate statement written against an internal column, during or after a rollback. It does not need DDL or administrator rights.
* The window: from the commit of #11 `Down` until #10 `Down` drops the table, and indefinitely if the rollback stops in between. If #11 is applied again instead, such rows survive (`Up` only drops the column) [E].

**Correction designed in document 76; not made and not tested [P]:** replace the plain column by one no writer can supply, for example a persisted computed column whose expression fails for every new row. Feasibility on an empty table, and against bulk loads, must be proven on disposable databases. It changes the committed, never-installed migration #11 or adds a later one; either needs a separate authorization. Until then, schema rollback is not offered by slice S and any manual one requires the application stopped and no other writer connected.

### 2.3 States left behind

| Path | State | Reported as | Basis |
|---|---|---|---|
| Empty tables, rollback to #9 | Tables, guard, seal gone; LEGACY unaffected | Unavailable: tables and history rows missing | [T] T4; script path T9 |
| Reinstall after that (`database update`) | Guarded, unsealed, usable | Available when switched on and visible | [T] T4 |
| Stop exactly at #10 | Guard gone, tables sealed and empty; structured writes impossible | Switch on: `SCHEMA_MISSING` with `GUARD:MISSING`, `GUARD:SEAL_PRESENT` and the missing #11 row. `--verify-deployment`: FAIL | [T] T5 |
| Rollback interrupted between #11 and #10 (blocking foreign key) | As above | As above; recovered by updating to head, or by removing the blocker and finishing | [T] T9 |
| Failure inside #11 `Down` | Transaction rolled back; manifest identical | Available as before | [T] T9 |
| Generated rollback script, plan data present, with and without `-b` | Data, guard and #10/#11 history rows kept | Available | [T] T9 |
| Generated rollback script on empty tables **interrupted** between the migrations | Expected as "stop at #10" | — | [E] |
| Reinstall by script after a full removal | Expected to work | — | [E]; T10 runs the forward script from a #9 state |

With the switch off the application answers `DISABLED` and does not probe; only `--verify-deployment` shows the seal.

### 2.4 Exact concurrency guarantees tested

All with `dotnet ef database update`, one competing session at a time, hand-written inserts without the seal column, ordering established from blocking reported by `sys.dm_exec_requests`:

1. A **revision** insert uncommitted when the rollback starts: the rollback waits; after the insert commits it is refused (51030); the row and guard remain.
2. A **revision** insert arriving after the count, seal and guard removal but before #11 `Down` commits: it waits, then fails (515 or 208).
3. Between the commit of #11 `Down` and the table drop (window observed, so the two are separate transactions): a **revision** insert and a **point** insert fail (515; the revision insert 515 or 208).

Not tested: a point insert in cases 1 and 2; several concurrent writers; writers during a script-driven rollback; application requests under load; inserts naming the seal column; bulk loads in a concurrent window; other isolation levels; any privileged action. `DELETE`, `UPDATE`, `TRUNCATE`, altering or renaming tables, disabling triggers, and dropping or restoring the database remain outside every guarantee (T13 shows several).

## 3. Deployment prerequisites

### 3.1 Runtime permissions for verification

| Need | Expected permission | Tested |
|---|---|---|
| Connect; read `__EFMigrationsHistory` and the plan tables; see their columns and indexes | `db_datareader` (the template's runtime role; writes need `db_datawriter`) | **Not with a restricted principal** |
| See the database DDL trigger, its state, events and text | `VIEW DEFINITION` on the database, expected to be the least that does it | **No** |

Every automated test connects with an integrated login that creates, owns and drops the disposable databases. The minimum is therefore a **design expectation, not a measured result**. `VIEW DEFINITION` on the database also exposes the definitions of all other objects; whether to accept that is a DBA decision. No grant was made.

### 3.2 Missing permission versus missing guard [R]; verdicts [T] on the pure assessment

| What the login observes | Problem reported |
|---|---|
| Has `VIEW DEFINITION`, no trigger row | `GUARD:MISSING` |
| Lacks it, no trigger row | `GUARD:UNVERIFIABLE`. It cannot tell "hidden" from "absent" |
| Trigger row visible, text not | `GUARD:UNVERIFIABLE` (a disabled state is then not separately reported) |
| Query fails | `GUARD:UNVERIFIABLE` |
| Seal columns visible | `GUARD:SEAL_PRESENT`, in addition |

All give the same user-facing result: structured plans unavailable, LEGACY unaffected. `--verify-deployment` answers for **the identity it runs under**: under a migration login it can PASS while the running service sees `UNVERIFIABLE`. With the switch off a guard problem other than a seal is only a WARN, which does not fail the check, so the guard line itself must be read.

**Untested:** a data-reader/writer principal; the same with `VIEW DEFINITION`; narrower or object-level grants; `DENY`; visibility through other permissions such as `ALTER ANY DATABASE DDL TRIGGER`; SQL authentication; #11 `Up` under a migration identity lacking the trigger permission; other SQL Server versions, editions or compatibility levels.

### 3.3 Do the untested older-build and later-migration cases block a path?

| Case | Blocks supported installation? | Blocks supported rollback? | Condition |
|---|---|---|---|
| Older build on a database at #10 without #11 | No: a completed installation never rests there | No: soft rollback keeps the current build and #11 | A failed #11 during installation, or an interrupted schema rollback, does leave #10. Then no older build may be started with the switch on. An unsealed #10 (failed install) would accept unguarded data from such a build [E] |
| Older build on a database at #11 (application binary rollback) | No | **Yes, for that path: not supported** | R-6 undecided, untested; `9f219a21` also restores name visibility (document 74, section 3.5) |
| A later migration #12+ | No: none exists | No for soft rollback | Whoever adds #12 must test rollback across it before it ships: its `Down` runs before #11 can refuse |

## 4. Slice S: installation design [P]

This **replaces, for planning, the standalone-script idea** of document 72 sections 1.3 and 5. S is an installation procedure for the unmodified migration chain.

**Standalone SQL that skips migrations is not designed and not approved.** It stays so unless all of these are first resolved and tested: its own history rows; schema equality with EF; later out-of-order application of #7–#9; the rule that naming an earlier target runs `Down`; #10 and #11 installed in one transaction. Recommendation for R-2: install the full chain; if #7–#9 are not acceptable on a database, do not install.

### 4.1 Starting histories

Supported means: may be approved **after** the tests of section 4.6 pass.

| Starting history (exact list, nothing else) | Applies | Note |
|---|---|---|
| Empty new database | #1–#11 | |
| #1–#6 (Release A) | #7–#11 | Brings S4, S5, durable M2 and M3-b1 |
| #1–#7, #1–#8 or #1–#9 | The remainder to #11 | |
| #1–#11 | Nothing | Verification only |

**Refused by preflight:** #1–#10 (a failed or interrupted state; needs its own recovery approval, after checking for a seal and rows); histories with gaps, including standalone-installed M2 on #1–#6; fewer than six migrations; unknown ids; plan or guard objects present without their history rows, or the reverse. No claim is made about any existing database.

### 4.2 Migration path

One path:

1. From the approved commit: `dotnet ef migrations script 0 20261204162114_AddIsolationPlanRetentionGuard --idempotent`, to a file. Record commit, EF version and the file's SHA-256.
2. DBA reviews that file.
3. Apply exactly that file with `sqlcmd -b -I` under the migration identity, application stopped. `-b` and `-I` are both mandatory.

Each migration commits separately. A failure at #k leaves #1…#k−1 applied: stop, keep the switches off, record the history, do not run `Down`. Re-running the same file after the cause is fixed is the intended resumption [E; to be tested]. Returning to the earlier state means restoring the backup, under separate approval. No other target, no `database update` without a target, no hand-edited SQL.

### 4.3 Configuration before installation

Set explicitly, before anything is applied, and keep until separately activated:

| Setting | Value | Why |
|---|---|---|
| `Safety:StructuredIsolation:Enabled` | `false` | Default is off; set it anyway |
| `SimopsAdvisory:Durable:Enabled` | `false` | **Default is on** [R]: once #9 exists the background evaluator would start writing notices |

#7 also makes the inert policy storage reachable to those the existing permissions allow, and #8 adds ungranted reference permissions and lifecycle storage with LEGACY behaviour. Approval of the installation must name these effects.

### 4.4 Preflight (read-only; run only after approval, by the named operator)

| Area | Check | Stop if |
|---|---|---|
| Identity | Server name, instance version and edition, database name, creation date, recovery model | Anything differs from the approval; the target is `SafePermit_Dev` |
| Artifact | Commit, script SHA-256, application build | Mismatch |
| History | Ordered ids and product versions in `__EFMigrationsHistory` | Not a list of section 4.1 |
| Schema | Objects match the history: no plan tables, guard or seal column below #10; M2 tables present exactly from #9; other database-level DDL triggers listed | Any mismatch; an unexplained DDL trigger |
| Platform | SQL Server version and compatibility level among those tested | Untested |
| Migration identity | Can create and alter the objects and has `ALTER ANY DATABASE DDL TRIGGER` (`db_owner` template) | Missing: otherwise #11 fails and leaves #10 unguarded |
| Runtime identity | Data reader and writer, no DDL rights (R-8); DBA's written decision on definition visibility | Undecided |
| State | Application stopped, no other sessions; verified backup and rehearsed restore, including that the DDL trigger is restored | Any missing |
| Baseline | Row counts and hashes of existing tables saved | Not saved |

### 4.5 After installation

1. History is exactly #1–#11; no pending migration.
2. `--verify-deployment` under the migration identity: the guard line is **PASS**.
3. The same under the runtime identity: PASS if visibility was granted; otherwise WARN `GUARD:UNVERIFIABLE`, recorded, and activation is not possible.
4. Existing rows unchanged against the baseline; only differences listed in advance (history, S5 reference rows, new empty objects) are allowed.
5. Application started with both switches off: health checks, sign-in, legacy isolation list, verify and release flows as agreed; an officer sees structured plans "switched off".
6. Never prove the guard by attempting to drop a table on a real database.

**Soft rollback (the only supported rollback):** set the switch off, restart the **same build**; keep tables, rows, history, audit rows and the guard. Verify counts and hashes unchanged. Re-enabling shows the same data [T for the application behaviour]. Schema rollback and application binary rollback are not offered.

**Activation** is a separate approval after: guard PASS under the runtime identity, DBA acceptance, the HSE decisions of document 72 section 7.1, and a decision on section 2.2.

### 4.6 Tests required before S can be offered (disposable databases only)

| Id | Case | Pass |
|---|---|---|
| S1 | The generated script from empty, and from #6, #7, #8, #9 with synthetic LEGACY data | Ends at #11, guard verified, existing rows identical except the listed differences; second run changes nothing |
| S2 | Injected failure in each of #7–#11, then rerun | Recorded intermediate history; no partial migration; rerun completes |
| S3 | #11 under a migration principal without the trigger permission | Fails, leaves an unsealed #10 reported unavailable; recovery after correction |
| S4 | Runtime principal: data roles only; plus `VIEW DEFINITION`; `DENY`; guard missing and disabled under each | Results as section 3.2; writes and LEGACY flows work under the data roles |
| S5 | Both switches off after installation from #6 | No M2 or plan rows appear; LEGACY contract equals the golden baseline |
| S6 | Preflight checks against every refused history | Each refused, nothing changed |
| S7 | `--verify-deployment` under both identities | Lines as section 4.5 |
| S8 | Insert naming the seal column during the window | Shows the gap of section 2.2, or the correction closing it |

S3, S4 and S7 need users without server logins and grants **inside the disposable databases only**; that needs explicit authorization. S6 needs the preflight written as a reviewed read-only script. Backup and restore rehearsal with the guard is a separate approval.

### 4.7 Approvals

| Step | Who | Separate approval for |
|---|---|---|
| S engineering and tests | Owner | Script and test authoring; in-database test users and grants; no existing database |
| Seal correction (section 2.2) | Owner + DBA | Migration change and its tests, or written acceptance of the limit |
| Preflight on a named database | Owner + DBA | Read-only access |
| Backup and restore rehearsal | Owner + DBA | The exact plan of `BACKUP-RESTORE.md` |
| Installation | Owner + DBA | Instance, database, commit, script hash, #7–#11 effects, DDL trigger and permissions, window, operator, stop authority |
| Runtime visibility grant | DBA | The exact permission and principal |
| Activation | Owner + HSE | Section 4.5 |
| Restore or any data destruction | Owner + DBA (+ HSE for retention) | Its own procedure |

Open: R-2, R-4, R-6, R-7, R-8. Nothing here is DBA or HSE approval, independent review, or production readiness.
