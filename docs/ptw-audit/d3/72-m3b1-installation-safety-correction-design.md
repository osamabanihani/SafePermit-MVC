# 72 — M3-b1 installation-safety correction design

Status (2026-12-05): **slice H (sections 4 and 8; see section 9) and slice G (retention guard; see section 10 and document 74) are implemented and tested on disposable resources. Slice S and all installation steps are design only. Nothing is installed on an existing database or independently approved.** Sections 1–8 were written before slice H. Read from source at HEAD `6eec5b103aac65ee9d6a0a1eb3cb1d05da46ef1b` (documentation); the accepted application revision is its parent `c36152fa63b5ffb8e41b63ef75540c035bed5704`. No database was accessed, no migration or `Down` was run. M3-b1 remains **not complete**.

Evidence legend: **[V]** read in the named source; **[C]** expected, to be confirmed by a named test; **[P]** proposal.

## 1. Installation paths

### 1.1 Migration chain and real dependencies [V]

| # | Migration | Creates | Depends on | Existing `Down` |
|---|---|---|---|---|
| 1–6 | `InitialCreate` … `AddEmailOutbox` | LEGACY schema (Release A scope) | — | outside this design |
| 7 | `20261108181636_AddInertPtwPolicies` (S4) | 4 policy tables, triggers | LEGACY tables | refuses when policy rows exist (51020) |
| 8 | `20261108192251_AddPtwReadinessFoundation` (S5) | lifecycle settings, reference permissions | LEGACY tables | refuses when configuration exists (51021) |
| 9 | `20261201113604_AddSimopsAdvisoryNotices` (M2) | 2 tables | `organizations`, `users` | drops both, **no guard** |
| 10 | `20261202214849_AddIsolationPlanRevisions` (M3-b1) | `isolation_plan_revisions`, `isolation_plan_points` | `organizations`, `users`, `permits`, `permit_isolations` (all from `InitialCreate`); points → revisions | drops both, **no guard** |

#10 has **no schema dependency on #7–#9**. It follows them only in EF's linear history. All foreign keys are `RESTRICT`. `site_id` has no foreign key.

### 1.2 What each starting state can do

| Starting history | EF `database update` (head or any target ≥ #10) | Standalone script for M3-b1 only |
|---|---|---|
| Empty disposable database | Applies all. The only M3-b1 install path exercised today [V `AppFixture`, installation test] | Not meaningful |
| **Release A (#1–#6)** | Applies **#7, #8, #9 and #10**. EF cannot apply #10 alone. Needs approval of all four | Would add #10 (and its guard) and their history rows, leaving #7–#9 pending. **Not authored, not tested, not approved** |
| #1–#6 plus standalone M2 (doc 68) | Applies #7, #8, #10 | As above |
| #1–#9 | Applies #10 only | Not needed |
| #1–#10 (known only for disposable databases) | Nothing today; with the proposed #11, applies #11 | Guard-only script, if ever needed |

No claim is made about the history of `SafePermit_Dev` or any other existing database; none was read.

### 1.3 History compatibility and later upgrades

* A standalone script must create schema and its own `__EFMigrationsHistory` row(s) (migration id, product version) in one transaction with `XACT_ABORT ON`, and must refuse when preconditions fail (required LEGACY history missing, object names already present, history and schema disagreeing). Its schema must be shown equal to the EF-created schema (section 3.2). This approach was tested for M2 only [V `SimopsDurableInstallationTests`]; for M3-b1 it is **[C]**.
* After a standalone install, a later `database update` applies the unrecorded predecessors out of order. For M3-b1 followed by #7–#9 this is **[C]** (test I-5).
* `--verify-deployment` reports every unapplied migration as FAIL and says to apply them before starting the new version [V `DeploymentChecks`]. On a Release A or standalone-installed database this remains true for #7–#9. It is **not** an installation approval, and following it with an untargeted `database update` installs everything pending.
* **Hazard in an existing instruction [V `README.md` setup step 2; behaviour C, test R-4]:** `database update AddEmailOutbox` is written for an empty database. On a database that already holds later migrations, EF treats that target as a rollback and runs their `Down`. On a standalone-installed Release A database it would therefore run M3-b1's `Down`. The M2 installation test shows EF rolling back a standalone-installed migration this way.

## 2. Data-preserving rollback

### 2.1 Soft rollback is the normal rollback

1. Set `Safety:StructuredIsolation:Enabled=false` (or remove it) in server configuration and restart the application.
2. Verify: an authorised officer sees "switched off"; legacy isolation list, verify, release and gates work; plan row counts are unchanged.
3. Leave tables, rows, drafts, history rows and audit rows in place. Re-enabling shows the same data.

No schema change and no data deletion. A committed test with stored rows does not exist yet (section 3, S-1..S-3).

### 2.2 Rolling the application back

| Application revision on a database holding #10 | Expectation | Caveats |
|---|---|---|
| `c36152f`, switch off | Supported soft rollback [V for switch-off contract] | — |
| `1f2a534` … `0088b7c` | Same schema [C] | Loses earlier-revision reading and availability messages; before `cb14571` the display defects V1–V3 return |
| `9f219a21` (before M3-b1) | Expected to ignore the extra tables and the unknown history row [C, test S-4] | **Restores decider names to Worker and Supervisor on the isolation list.** Needs explicit owner acceptance. Its EF tooling does not know #10 or #11 |

The extra foreign keys restrict deleting a referenced permit, isolation or user. A limited source search found no such delete path in the application (only draft plan points are deleted) [V search; not an audit].

Which build is the "previous version" of a real installation is not recorded anywhere; owner decision R-6.

### 2.3 Refusing destructive rollback [P]

`AddIsolationPlanRevisions` is committed history and **is not edited**. Add a forward migration **#11 `AddIsolationPlanRetentionGuard`** (hand-written SQL, no model change):

* **`Up`:** create an enabled database DDL trigger (`FOR DROP_TABLE`) that rolls back and throws **51030** for either plan table. A DDL trigger runs after the drop inside the transaction and cannot count the dropped rows, so it refuses **unconditionally** while installed.
* **`Down`:** lock both tables (`TABLOCKX, HOLDLOCK`); if either holds any row (recorded, draft or discarded revision, or point) throw **51030**; only then drop the trigger, in the same batch.
* An empty installation can still be removed: #11 `Down` removes the guard, then #10 `Down` drops the empty tables.
* **No force flag and no override setting.** Deliberate destruction of recorded plans would be a separate reviewed script with its own approval after a verified export. This is stricter than design 70 section 7, which allows an explicit parameter; owner decision R-5.
* The availability probe additionally requires the #11 history row, so an unguarded installation answers `SCHEMA_MISSING` (R-3). The trigger itself is checked by the operator verification script, not at runtime, because the runtime login may not be allowed to see database triggers [C].

Rejected: editing #10 `Down` (rewrites committed history; an old checkout would still hold the unguarded version); a warning or a runbook note alone (stops nothing).

### 2.4 Protection and bypass

| Path | #11 `Down` check | DDL trigger | Residual risk |
|---|---|---|---|
| `database update <target ≤ #10>` from current source | Refuses when populated | Backstop | None known [C] |
| Same from a checkout without #11 | **Not run** | Refuses | Relies on the trigger alone |
| Generated rollback script run with `sqlcmd -b` / stop-on-error | Stops | Backstop | — |
| Generated script run **without** stop-on-error | Its batch fails | Refuses the drop | Later batches may still delete history rows: data kept but schema and history disagree [C, test R-5] |
| Manual `DROP TABLE` | Not run | Refuses | — |
| Trigger disabled or dropped, then drop | — | **Bypassed** | Needs DDL rights; operator control only |
| `DELETE`, `TRUNCATE` of `isolation_plan_points`, `UPDATE` of rows | — | **Bypassed** | Row-level protection is a separate DBA option (R-4); it must still allow draft editing, and it would not stop `TRUNCATE` |
| `DROP DATABASE`, `database drop`, restore of an older backup, storage loss | — | **Bypassed** | Permissions and backups only |
| #10 installed without #11 | Absent | Absent | Feature unavailable (R-3); data unprotected if any exists |
| A later migration #12+ reverted before #11 refuses | Refuses at #11 | — | Earlier reverts may persist if EF does not use one transaction [C, test R-3] |

The runtime database login should hold no DDL rights. Current login permissions were not inspected.

**`Down` is not safe.** With #11 it is refused on populated tables along the paths marked above, and remains destructive along the bypasses.

## 3. Acceptance plan (disposable databases only; none of it has been run)

### 3.1 Cases

| Id | Case | Pass condition |
|---|---|---|
| I-1 | Empty database to head | Schema manifest equals the expected one; guard enabled; probe available |
| I-2 | #1–#9 populated with LEGACY data to head | Only #10, #11 added; all earlier rows and audit rows identical |
| I-3 | #1–#6 populated, EF to head | Records that #7–#11 are applied; documents the full effect, including S5 reference rows |
| I-4 | #1–#6, standalone apply (only after R-2) | Only the plan objects, guard and their history rows added; schema equals EF's; re-apply changes nothing; each failed precondition changes nothing |
| I-5 | After I-4, EF to head | #7–#9 applied out of order; stored plan rows unchanged |
| M-1 | Each of: table, column, unique index, #10 row, #11 row missing; switch off | `DISABLED`/`SCHEMA_MISSING` as designed; no 500; writes change nothing; legacy contract equal (extends the contract to the tables-absent state) |
| S-1 | Record plans, discard one, keep one draft; switch off by restart | Full data manifest identical; legacy flows work |
| S-2 | Switch on again | Revisions, points, hashes, draft and history reads identical |
| S-3 | Legacy verify/release while off | Plan rows untouched; only the expected legacy and audit changes |
| S-4 | Build `9f219a21` against the S-1 database | Starts, legacy contract equals the golden baseline, plan rows unchanged |
| P-1 | Upgrade, switch cycles, application rollback and every refused case | Recorded revisions, points, `content_hash` (recomputed) and plan audit rows unchanged |
| R-1 | `Down` with recorded rows; with only a draft; only a discarded revision | 51030; manifest identical |
| R-2 | Empty tables | Guard and tables removed; reinstall succeeds |
| R-3 | Target several migrations back, populated, including a synthetic later migration in a test assembly | Refused; resulting history and schema recorded exactly |
| R-4 | Standalone-installed #1–#6, then `database update AddEmailOutbox` | Refused when populated |
| R-5 | Generated rollback script, with and without stop-on-error | Tables and rows survive; history outcome recorded |
| R-6 | Rollback from source without #11; manual `DROP TABLE` | Refused by the trigger |
| R-7 | Bypasses (disable trigger, `TRUNCATE`) | Demonstrated and recorded as bypasses, not presented as protected |
| R-8 | Concurrent write during `Down` | Either the write commits and `Down` refuses, or the write fails; no recorded row is lost |

Existing tests already execute `Down` of #10 on their own disposable databases with empty plan tables, through `database update` or the migrator to an earlier target: `StructuredIsolationInstallationTests`, `SimopsDurableInstallationTests`, `tests/server/ptw-readiness.test.cjs` and any other migration test targeting an earlier migration. Doc 70 section 15.3 mentions only the installation test; that statement was incomplete.

Tests are written first and R-1 must fail on current source (today `Down` succeeds). Existing expectations that count ten migrations change to eleven; that is disclosed, not hidden. Frontend, server-browser, backend, recovery and E2E groups then run as two full rounds per AGENTS.md.

### 3.2 Manifests

Taken before and after every operation, saved as files with the commit id:

* **Schema:** tables; columns (type, length, nullability, default); primary keys; indexes (uniqueness, filter, disabled); foreign keys with delete action; check constraints; table and database triggers with enabled state; `__EFMigrationsHistory` rows.
* **Data:** per table row count and SHA-256 over a deterministic key-ordered serialisation; separately, revision ids, statuses, numbers, `content_hash`, point rows and the plan audit rows.
* **Rule:** each case lists the exact allowed differences. Anything else fails. The recovery tool's manifest code may be reused [C].

## 4. Test-host integrity

### 4.1 The defect [V `tests/server/harness.cjs`]

`startHost` polls `/healthz` 80 times and **continues whether or not it ever succeeds**. It accepts any 2xx from whatever holds the port, never checks that its child is alive, discards the host's output (`stdio: 'ignore'`), and `stop()` does not check that the child survived the test. `/healthz` returns a constant `{status:"ok"}` that identifies nothing.

The same loop without a failure exit is in `tools/e2e-tasks.cjs`, `e2e-permits.cjs`, `e2e-server-mode.cjs` and `e2e-permits-setup.cjs`. `tools/demo-setup.cjs` does fail on child exit and timeout, but still accepts any 2xx, so a foreign listener could answer while the child is starting and then receive the seeding requests. Several test files reuse one port (5361, 5391, 5393, 5394).

Observed once: port 5357 held by a Windows service made the harness continue and fail later (doc 70 section 14).

### 4.2 Minimum fail-closed correction [P]

New `tests/helpers/app-host.cjs`, used by every launcher above. Test and tool code only; no application change.

1. **Before launch:** list TCP listeners on the port for all addresses; any listener is a refusal that names the owning process id. Nothing is killed.
2. **Launch** the built `SafePermit.Web.dll` of the requested configuration with `dotnet`, without a shell, working directory `src/SafePermit.Web`, so the child's process id is the listening process [C: Development static assets must still resolve]. Output goes to a log file.
3. **Ready only when all hold:** child alive; every listener on the port belongs to the child's process id; the child's own log reports listening on the expected origin [C: log level]; `/healthz` and `/healthz/db` return 200 with exactly `{status:"ok"}`; child and ownership still hold after the responses. HTTP status alone is never identity.
4. **Otherwise throw** at child exit or at the caller's existing time budget (each request gets an abort signal inside that budget; no budget is raised). Kill only the own process tree, drop only the own database, release the slot, include the exit code and log tail.
5. **At `stop()`:** fail if the child had already exited or lost ownership; after killing, confirm exit and a free port; report a failed database drop.
6. If ownership cannot be determined (unsupported platform, query error), fail.
7. Append one record per host (file, port, process id, database, ready and stop checks) to a host trace; the acceptance runner collects it.

Optional later hardening, not part of the minimum: a random first-admin password per host.

### 4.3 Regression cases

| Id | Case | Expected |
|---|---|---|
| H-1 | Port held by a non-application server (503) | Refused before launch |
| H-2 | Port held by an impostor answering 200 `{status:"ok"}` on both paths | Refused; the impostor receives no login or setup request |
| H-3 | Port held by another real SafePermit host on another database | Refused; that host and database untouched |
| H-4 | Foreign listener on a wildcard or other address of the same port | Refused |
| H-5 | Child fails at start (for example `Demo__Enabled=maybe`) | Error with exit code, promptly |
| H-6 | Child stays alive but never listens | Timeout error; no test body runs |
| H-7 | Ownership differs after launch (impostor wins the race) | Refused |
| H-8 | Child exits after readiness | `stop()` fails the test |
| H-9 | Ownership query fails | Refused |
| H-10 | After each of the above | No leftover own process, own database or slot; foreign listener still alive |

H-2 is run against the current helper first and is expected to show it proceeding.

### 4.4 What existing acceptance artifacts establish

For `docs/qa/m3b1-gaps/acceptance-01` on `c36152f`:

* **Not recorded:** host process id, port ownership, confirmation that the child listened, child output, or child survival. **Host identity is not directly established**, and the same applies to earlier runs using these launchers.
* **Indirect, partial:** both rounds ran files serially (concurrency 1), so shared ports did not overlap by design. Scenarios that create the standard company (fixed site code and accounts) would fail against a non-application server or an already used harness host. They would **not** detect an unused foreign host of this application with the same fixed test credentials. Two files tie the answering server to its own database for specific assertions: `demo-seed` reads that database directly, and `ptw-readiness` downgrades it and then sees the server report the change.
* A look on 2026-12-04, after the run, showed no `SafePermit.Web` process and only the known Windows listener on 5357 in the harness port range. It says nothing about the time of the run. The process filter used when verifying the run matched only `node` and `dotnet` names and would not have matched an application executable.
* **Assessment:** no indication of a wrong host was found; absence cannot be proven. The recorded results are neither invalidated nor repeated for this reason. After the correction, the next acceptance run that is required anyway supplies the host trace.

## 5. Affected files and proposed changes

| Slice | File | Change |
|---|---|---|
| H | `tests/helpers/app-host.cjs` (new) | Section 4.2 |
| H | `tests/server/harness.cjs` | Use the helper; clean up on every failure path; checked `stop()` |
| H | `tools/e2e-tasks.cjs`, `e2e-permits.cjs`, `e2e-server-mode.cjs`, `e2e-permits-setup.cjs`, `demo-setup.cjs` | Use the helper; keep each time budget |
| H | `tests/app-host.test.cjs` (new), `tests/server/app-host.test.cjs` (new), `tests/demo-setup.test.cjs` | H-1…H-10 |
| H (optional) | `tools/test-acceptance.cjs` | Record HEAD, dirty state and host trace in `results.json` |
| G | `src/SafePermit.Data/Migrations/<ts>_AddIsolationPlanRetentionGuard.cs` and designer (new) | Section 2.3; snapshot unchanged apart from tooling output |
| G | `src/SafePermit.Web/Permits/StructuredIsolationInfrastructure.cs` | Require the #11 row |
| G | `tests/SafePermit.Web.Tests/StructuredIsolationRetentionTests.cs` (new), `StructuredIsolationInstallationTests.cs`, `SimopsDurableInstallationTests.cs`, `tests/server/ptw-readiness.test.cjs`, other tests that count migrations | R, S, P, M cases; migration and pending counts |
| G | `README.md`, `AGENTS.md`, `docs/SERVER-DATA-API.md` | Warn that a target is a rollback on a non-empty database; soft rollback procedure; guard limits |
| S | `docs/ptw-audit/d3/73-…sql` apply, verify and rollback scripts (new; only after R-2) | Section 1.3; rollback refuses on any row |
| S | `tests/SafePermit.Web.Tests` script tests | I-4, I-5, R-4, R-5 |

## 6. Installation and rollback matrix

| Operation | Today | After slices G and S | Approval needed on an existing database |
|---|---|---|---|
| Switch off | Preserves data (manual demonstration only) | Committed tests S-1…S-3 | Owner (configuration change) |
| Switch on | Off by default | Unchanged | Separate activation approval (section 7) |
| EF install from Release A | Installs #7–#10 | Installs #7–#11 | All migrations named; DBA |
| Standalone install from Release A | Does not exist | Reviewed script, if R-2 | DBA review of the exact file hash |
| Application rollback | No committed evidence | S-4 | Owner, including the name-visibility regression |
| Schema rollback, empty tables | `Down` drops | Guard removed, then drop | Owner and DBA |
| Schema rollback, populated | **Destroys data** | Refused on the covered paths; bypasses in 2.4 | Not offered. Destruction needs its own reviewed procedure |
| Database drop or restore | Destroys or rewinds data | Unchanged | Separate approval; verified backup |

## 7. Approvals and decisions

### 7.1 Technical installation approval is not operational approval

Installing inert tables and a guard, with the switch off, is a technical act for the owner and DBA. It authorises **no** activation and no new safety behaviour. Activation is a separate owner decision. Any rule that makes a structured plan gate, verify or change work, and the open G05, D-COUPLE, D-ACTORS, D-INDEP, D-STALE, D-ASSIGN and D-VOCAB questions, belong to HSE and the isolation engineer. Neither a passing acceptance run nor an installation approval is HSE approval.

### 7.2 Required before any operation on an existing database

1. Named instance and database, and confirmation it is not out of bounds (`SafePermit_Dev` stays untouched).
2. Chosen path and the exact migration list or script file hash.
3. Written DBA approval (DBA-1), including the database-level trigger and the permissions to create it.
4. Separately approved backup and a rehearsed restore; recovery point stated.
5. Before manifest, maintenance window with the application stopped, named operator.
6. After manifest compared; stop conditions and the person who decides.
7. Separate approvals for activation, application rollback and any data destruction.

### 7.3 Open decisions

| Id | Decision | Owner | Recommendation |
|---|---|---|---|
| R-1 | Guard as forward migration #11 with DDL trigger | Owner + DBA | Approve |
| R-2 | Release A path: standalone script, full chain, or do not install | Owner + DBA | Do not install until decided; if installation is wanted without S4/S5/M2, a reviewed standalone script |
| R-3 | Feature unavailable without the #11 row | Owner | Yes |
| R-4 | Row-level protection of recorded revisions | DBA | Decide separately; not required for slice G |
| R-5 | No force override in any rollback script | Owner + DBA | No override |
| R-6 | Which build is the supported application rollback target; accept or exclude `9f219a21` | Owner (+ privacy) | Soft rollback only; no build older than M3-b1 without written acceptance |
| R-7 | Backup, retention and export rules for plan and audit history | Owner + DBA + HSE | — |
| R-8 | Runtime login without DDL rights | DBA | Require |

## 8. Next executable slice

**Slice H — fail-closed test host** (implemented 2026-12-04, section 9; the scope text below is as proposed: needs owner authorization to change test and tool code; no application, schema, data or permission change; databases only the harness's own disposable ones).

Scope: section 4.2, cases H-1…H-10, the launchers listed in section 5. Done when: H-2 is shown red on current code and green after; every launcher uses the helper; no timeout, retry or assertion is weakened; two full acceptance rounds pass on the committed code with a host trace; the tested commit is recorded; documentation is committed separately.

**Not part of slice H:** slice G (retention guard; needs R-1, R-3, R-5 and authorization to add a migration for disposable databases only) and slice S (standalone scripts; needs R-2 and DBA direction). Neither includes installing on an existing database.

Slices G and S close only the rollback and rollout rows of design 70 section 15 that their tests actually demonstrate. DBA approval, the remaining section 8 items and HSE decisions stay open.

## 9. Slice H result (2026-12-04)

Authorized by the owner for slice H only. Test and tool code only: no application behaviour, safety policy, permission or schema change. Databases used were the harnesses' own disposable ones. Slices G and S are not implemented.

### 9.1 Revisions

| Commit | Content |
|---|---|
| `814c40d9977526717bc8f533a2ec2968ba4fff63` | Helper, launchers, regression tests, runner revision and host-trace recording |
| `ff938256861e96ca16d463edd19e159676afb15b` | One real-host test case corrected (section 9.4). **The tested commit** |

### 9.2 What was built

`tests/helpers/app-host.cjs` follows section 4.2 and is used by `tests/server/harness.cjs`, `tools/e2e-tasks.cjs`, `e2e-permits.cjs`, `e2e-server-mode.cjs`, `e2e-permits-setup.cjs` and `demo-setup.cjs`. The application is launched as `dotnet <SafePermit.Web.dll>` without a shell; only that process id is accepted as owner of the port, and any other process, including its own child, is refused. Readiness also needs the child's own listening line and both health routes returning exactly `{"status":"ok"}`. `demo-setup.cjs` never drops a database. Each start writes a record and a redacted log; the acceptance runner gives each step its own `<step>-hosts` folder and records the revision at start and at the last step in `results.json`. Redaction is by configured secret values and patterns.

### 9.3 Regression cases

| Case | Where shown |
|---|---|
| H-1, H-4, H-6, H-7, H-9 | `tests/app-host.test.cjs` (stand-in processes, no database) |
| H-2 | Red on `4769c36` with the unchanged harness: it returned a host while an impostor held the port, and the impostor received `GET /healthz`. Green: `tests/app-host.test.cjs` and the real-harness case in `tests/server/app-host.test.cjs` |
| H-3 | `tests/server/app-host.test.cjs`: a second start on a running host's port is refused; the first host still serves a sign-in |
| H-5 | Stand-in exit, and a real start failure provoked by an unsupported endpoint scheme (not the `Demo__Enabled` example) |
| H-8 | Stand-in and real application |
| H-10 | Assertions inside the cases above |

The launcher rule is also held by a static test. The real `demo-setup` start and `e2e-permits-setup` premature exit were checked only by an uncommitted script kept with the evidence. A real Ctrl+C on `e2e-permits-setup` was not exercised.

### 9.4 Acceptance

**First run, failed** (`docs/qa/slice-h/acceptance-01`, `814c40d`): frontend 588/588; server browser 361 passed and 4 cancelled on test timeouts (all four new real-host cases); the runner stopped there and the other 12 groups did not run. Cause: the first case, while holding its host, called `startHost` again; `startHost` waits for a test slot before it looks at the port, the acceptance runner allows one slot, so the second call waited on its own holder for about two hours and the later cases timed out behind it. The targeted runs before acceptance had used the default of four slots and did not show it. Reproduced separately (`repro-slot-0.log`: still waiting after 60 s; `repro-slot-1.log`: refused in 103 ms with one more slot). Correction: only the refused second start gets one more slot. No assertion, timeout or harness behaviour changed. The four cases then passed with one slot (`real-2-slots1.log`).

**Second run, passed** (`docs/qa/slice-h/acceptance-02`, `ff93825`, Release, concurrency 1, 1): 14 groups, exit 0, no signal, no automatic retries. Per round: frontend 588, server browser 365, backend 798, recovery 126, E2E 13/13, 40/40, 42/42; no failures, cancellations or skips reported. Revision at start and at the last step equals the tested commit with no tracked or `src`/`tests`/`tools` changes. In the host records every record naming a database reports it dropped; the only outcomes other than `stopped` are the intended refusal, start-failure and premature-exit cases of `tests/server/app-host.test.cjs`. A search of the host evidence for the test secrets and for unredacted password or link-token patterns found none.

Evidence under `docs/qa/slice-h/` is local and not committed.

### 9.5 Limitations

* Windows only; on another platform, or if the TCP table cannot be read, the start is refused.
* Ownership is checked at readiness and at `stop()`, not continuously in between.
* Identity is the launched process id plus the environment passed to it; the database behind the host is not proven separately (no random first-admin password).
* Readiness depends on the Information-level "Now listening on" line.
* Poll counts and intervals are unchanged and none was raised. Polls no longer spend time on `dotnet run` or refused connections, so the wall-clock window may be shorter; each request is now aborted after 10 s.
* A hard kill of the test process itself can leave its host and disposable database behind, and an unredacted temporary log.
* `startHost` still waits for a slot before it refuses an occupied port, so a refusal is not immediate while all slots are held.
* `demo-setup` foreground `run` and the A2 refusal spawn are unchanged.
* Section 4.4 still stands: host identity in earlier artifacts is not directly established; they are neither invalidated nor repeated.

This closes the test-host defect of section 4.1 to the extent shown above. It does not complete M3-b1, approve installation or activation, or replace DBA or HSE approval.

## 10. Slice G result (2026-12-05)

Implemented and tested on disposable databases; full record in document 74, section 10. Tested commit `3b5f3e0bb8e0867094ca0aedd78a552f2708f12f`, acceptance `docs/qa/slice-g/acceptance-01` (two rounds, all groups passed).

Where the built design differs from, or settles, sections 2, 3 and 5:

| Point | As built |
|---|---|
| Between-migrations window | #11 `Down` seals both empty plan tables before removing the guard. The `NOT NULL` column of `3b5f3e0` **did not stop a writer supplying its value**; corrected in `0b3a90e` to a persisted computed column that no insert can satisfy (document 76, section 8) |
| Availability | Needs the #10 and #11 history rows **and** the guard present, enabled, unaltered and visible, with no seal (document 74, section 3.3) |
| Force or override | None |
| Not covered | Row `DELETE`/`UPDATE`/`TRUNCATE`, M2 tables, privileged bypass, a #12 migration, a login without definition visibility, any existing database |

R-1, R-3 and R-5 were approved by the owner for engineering and disposable testing only. DBA acceptance before any existing database remains open, as do R-2, R-4 and R-6 to R-8.
