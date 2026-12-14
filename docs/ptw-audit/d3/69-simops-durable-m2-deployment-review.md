# 69 — Durable M2: migration, deployment review and rollback plan (for separate approval; NOT executed)

Status: **prepared and verified 2026-12-01 (section 7), not approved, not executed.** No migration has been applied to any existing database (not `SafePermit_Dev`, not a demo database). The migration was installed only on throwaway `SafePermit_Test_*` / `SafePermit_T_*` databases created and dropped by the test harnesses. Design and behavior are in [68](68-simops-advisory-m2.md).

## 1. What would be installed
Migration `20261201113604_AddSimopsAdvisoryNotices` (EF Core, additive). Reviewed SQL: [68-simops-advisory-m2-durable.sql](68-simops-advisory-m2-durable.sql) (SHA-256 `d63ca33f54113014cbb50941c497e14e9feb708d8c36ad6358c96481c311a7f2`); rollback SQL: [68-simops-advisory-m2-durable-rollback.sql](68-simops-advisory-m2-durable-rollback.sql) (SHA-256 `4679fd2867575a0abea3ed8d2f298cf8b926b8ed8fb7630311bc821dd04fc6de`). Both run in one transaction and are not idempotent: a second run fails and rolls back.
- Creates `simops_advisory_notices` and `simops_advisory_scope_state` with their primary keys, three foreign keys (notices: `organizations`, `users`; scope state: `organizations`), two check constraints (both on notices), three indexes (one unique: `UX_simops_advisory_notices_recipient_pair`).
- Does **not** alter, rewrite, backfill or lock any existing table; inserts no rows (no seed, no permission, no role link). No existing module reads the new tables.
- Release A (the six LEGACY migrations through `AddEmailOutbox`) is unaffected: it does not receive this migration, and the application keeps running without it (the durable capability reports `SCHEMA_MISSING`; see 68 section 7). `tools/demo-lib/target.cjs` now lists `AddSimopsAdvisoryNotices` as excluded from the demo target.

## 2. Deployment review checklist (each step needs its own approval)
1. Name the exact SQL Server instance and database to receive it, and confirm it is **not** `SafePermit_Dev` and not a database whose data must be preserved without a restorable backup.
2. A current backup of that database exists and its restore has been rehearsed by the owner (backup/restore are not performed by this work).
3. Read the SQL file above; confirm it matches `dotnet ef migrations script 20261108192251_AddPtwReadinessFoundation 20261201113604_AddSimopsAdvisoryNotices` (generation does not connect to a database).
4. Apply the migration **before** starting the new application version; the application never creates schema at runtime. **Choose the method by the target's history:**
   - *Database already at S5 (`AddPtwReadinessFoundation`):* the SQL script, or `dotnet ef database update` with `SAFEPERMIT_CONNECTION` set for that one command.
   - *Release A database (stops at `AddEmailOutbox`):* do **not** use `dotnet ef database update` to head or to this migration. EF history is linear, so that would also apply S4 and S5, which AGENTS.md forbids without their own approval. The SQL itself needs only `organizations` and `users` and does not depend on S4/S5, so the reviewed script *can* be run alone, but that is **not an approved route**: see section 6 for its verified effects (S4/S5 stay pending and a later routine update would apply them; deployment and demo tooling report the database as not Release A). Running a hand-picked script on a Release A database needs the owner's explicit decision, and the safer alternative is to leave Release A databases without this migration.
   - Either way the first start finds the tables and begins first activation immediately (step 5). To separate installing from activating, start the new version with `SimopsAdvisory__Durable__Enabled=false`, apply the migration, verify the schema, then switch it on.
5. Start the new version. The worker (`SimopsAdvisory:Durable:IntervalSeconds`, default 15) finds the tables and performs the **first activation**: it records the activation moment and stores every pair that already exists as a read `BASELINE` notice (nobody is flooded). Only pairs that appear after that are announced.
6. Verify: `GET api/safety/simops/notices` as a Safety Officer reports `status.code` `CURRENT`; one system audit entry `SIMOPS_ADVISORY_NOTICES_UPDATED` exists; a new overlapping pair produces a notice within about one interval.
7. Choose per environment: `SimopsAdvisory:Durable:Enabled=false` keeps the code but switches the capability off (the page then shows a clearly labelled live check that is not saved).

## 3. Rollback plan
- **Soft (preferred, no schema change):** set `SimopsAdvisory:Durable:Enabled=false` (or `IntervalSeconds=0` to stop only the worker) and restart. Stored notices stop being created and read; everything else is unchanged. Nothing is lost.
- **Hard (drop the tables):** first do the soft rollback (disable and restart) so no worker is mid-pass, then run the rollback SQL, which removes only `simops_advisory_notices` and `simops_advisory_scope_state` and their `__EFMigrationsHistory` row. This **destroys the stored notices and read marks**; they are derived data and are rebuilt from live permits (as a new baseline) the next time the migration is applied. It touches no permit, conflict, approval, gate, isolation or audit data. Audit entries already written (`SIMOPS_ADVISORY_NOTICES_UPDATED`) stay (audit is append-only by policy).
- If the application version is rolled back to one that does not know the tables, the extra tables are inert; no code reads them.
- The EF `Down` method does the same drop; it was exercised on a disposable database by the tests (migrate down to `AddEmailOutbox` and back up).

## 4. Risks and how they are handled
| Risk | Handling |
|---|---|
| Worker runs in every application instance | A short lease (`lease_owner`/`lease_until`) plus an optimistic-concurrency `version`; tests cover two competing workers, a stale worker that lost its lease, and a crashed worker. |
| Duplicate notices | Unique index `(recipient_id, pair_fingerprint)`; duplicate delivery tested. |
| Evaluator stops | `checked_at` heartbeat: the page reports `UNAVAILABLE` (not running) or `FAILING` (last pass failed, back-off up to 5 minutes) instead of showing a list as current. |
| Clock difference between instances | Lease times come from each instance's clock; skew could expire a lease early. The version check still stops an older pass from overwriting a newer one, and the unique index stops duplicates; the effect is at worst a wasted pass. Keep instance clocks synchronized. |
| Large data | Same bounds as the on-demand advisory (1000 live permits, 200 pairs). When coverage is limited the evaluator does not mark a pair as ended just because it is missing from a partial list, and the page states that coverage is limited. |
| Recipients | Active accounts holding the Safety Officer role only (company-wide or site-scoped; site scope is checked again when notices are read). Admin, System Admin, Platform Owner, supervisors and workers receive nothing. |
| Safety boundary | The pass never creates or changes a `SimopsConflict`, permit, approval, gate, isolation or stop-work/resume; it writes only the two new tables and one system audit entry per pass that changed something. |

## 5. Review findings (2026-12-01)
Checked against the migration, the generated SQL and the code: the object counts in section 1 were wrong (fixed above); the Release A install path would have pulled in S4/S5 through `dotnet ef database update` (now stated in step 4); a hard rollback while a worker is running could block on the tables (now ordered after the soft rollback); activation happens as soon as the tables exist (now separable with `Enabled=false`); lease clock skew was not listed (added). The SQL is purely additive, contains no data statement and no change to an existing table; the rollback SQL drops only the two new tables and their history row. Remaining decisions for the owner: the target database and instance, the install method for it, and when to enable the worker.

## 6. Verified install-versus-activation and standalone-script behavior (disposable databases only)
Tests: `SimopsDurableInstallationTests` (three tests, committed in `99ddb8f`), each on its own throwaway `SafePermit_Test_*` database. **None of this makes the standalone script an approved deployment route; it only records what happens.**

**Default setting.** The durable capability is **ON by default** (`SimopsAdvisory:Durable:Enabled` defaults to true, `IntervalSeconds` to 15). Installing and activating are therefore the same event unless the setting is turned off first: the first application start after the tables exist runs first activation (baseline notices, one system audit entry). With `Enabled=false` or `IntervalSeconds=0` the worker never opens a database scope (tested); stored notices are then not served (`DISABLED`). To keep installing and activating separate, deploy the new application version with `SimopsAdvisory__Durable__Enabled=false` (server configuration only), install, verify, then enable.

**Running the reviewed script alone on a Release A history (six LEGACY migrations).**
- EF history becomes the six plus `AddSimopsAdvisoryNotices`; S4 and S5 are *not* recorded. `GetPendingMigrations` then lists exactly S4 and S5, and not the new migration. EF does not require predecessors to be recorded, so nothing errors.
- The durable probe is satisfied (tables, columns, unique index and the history row), status `NOT_ACTIVATED` until the first pass.
- **Future updates:** a routine `dotnet ef database update` (or the application's migrator) on that database applies S4 and S5 only; the new tables and their rows are untouched and survive (tested). That means a later routine update would install S4/S5, which AGENTS.md forbids without their own approval, so after a standalone install that database must not receive a routine "update to head" until S4/S5 are separately approved.
- **Deployment checks:** `--verify-deployment` fails with "2 migration(s) not applied" naming S4 and S5, exactly as it does today for any database at the six migrations; it does not mention the new migration, and (existing behavior) skips the reference-data and admin checks while any migration is pending. The readiness page reports 2 missing migrations. Neither check can tell an operator that the durable migration is installed; use the durable status (`GET api/safety/simops/notices`) for that.
- **Demo tooling:** `tools/demo-setup.cjs` and `target.isReleaseAHistory` require a history of exactly the six Release A migrations, so a demo database that received the script is reported as "not exactly the six Release A migrations" and the tool refuses to continue with it (fails closed). Demo databases should not receive it.
- **Rollback:** the reviewed rollback SQL removes the tables and the history row (tested; the database returns to six applied, three pending, and the script can be run again). EF also rolls it back with `database update AddEmailOutbox` (tested). If S4/S5 were applied afterwards, roll back only this migration with target `AddPtwReadinessFoundation` (tested); targeting `AddEmailOutbox` would also run S5's own down, which refuses while lifecycle configuration rows exist (existing guard), leaving this migration reverted and S5 in place.
- **Without any install** nothing changes for Release A: the application runs and the page reports `SCHEMA_MISSING`.

## 7. Verification results (2026-12-01, frozen source revision `99ddb8f128ddfb27f0d028ab926e7dffc1dc2b5c`)
Source did not change during the runs (`HEAD` unchanged, only this document uncommitted). Release build: 0 errors. Evidence is in the git-ignored `docs/qa/m2-verify/`. No sleep or wake event occurred during any run below (Windows power log); the earlier sleep-interrupted run is kept in `docs/qa/simops-m2-durable/failed-evidence/` and is not counted.

**Full server/browser suite, sequential** (`tests/server/*.test.cjs`, concurrency 1, 16:04Z-16:52Z, `server-full.log`): exit 0; **310 tests, 310 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo**.

**Two-round acceptance** (`node tools/test-acceptance.cjs --out docs/qa/m2-verify/acceptance-01 --concurrency 1,1`, automatic retries 0, started 16:52Z, finished 19:23Z, runner exit 0, `results.json` holds all 14 groups, every `exitCode` 0 and `signal` null, lock file removed):

| Group | Round 1 | Round 2 |
|---|---|---|
| frontend | 570/570 | 570/570 |
| server-browser | 310/310 | 310/310 |
| backend | 761/761 | 761/761 |
| recovery | 126/126 | 126/126 |
| e2e-tasks | 13/13 checks | 13/13 checks |
| e2e-permits | 40/40 checks | 40/40 checks |
| e2e-server-mode | 42/42 checks | 42/42 checks |

No failures, cancellations or skips in any log. Backend is 761 (758 + the three installation tests). This verifies the repository state `99ddb8f`; it is not a claim about any installed database, HSE acceptance, or the Arabic wording (still unreviewed). Documentation-only edits after this run (this file) do not require a rerun under the repository rule.

## 8. Not covered
Installation on any existing database; production-like load; multi-instance deployment beyond the disposable-harness races; screen-reader and physical-device checks; the Arabic wording (unreviewed). Approving this document approves only the review steps in section 2, not any change to safety policy.
