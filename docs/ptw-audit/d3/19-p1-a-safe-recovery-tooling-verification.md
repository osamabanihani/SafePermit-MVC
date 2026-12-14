# P1-A — non-destructive backup / retained restore tooling verification

Date: 2026-11-09 (Asia/Amman). Baseline `75329b6`. Implements the approved bounded tooling ticket, not a rehearsal or Dev/production change. Roadmap 16 and proposal 18 remain the decision/evidence history. No actual SQL connection, backup, restoration, migration or database cleanup was initiated by this task. No Web host, provider, AI or operational workflow was started/changed.

## Confirmed root cause / correction

Previous backup: hardcoded source, second-resolution name and destructive media initialization/formatting. Previous restoration: deletes a pre-existing fixed name, fixed destination paths, deletes result automatically; hardcoded counts and unbound sqlcmd interpolation. The two SQL files now contain comments and a single unconditional THROW only, so stale invocations fail before any action. The recovery guide no longer instructs restore-over-production or database replacement as automatic rollback.

The independent Windows .NET CLI is not referenced by Web or Data. SQL values use typed SqlClient parameters; identifiers are escaped (QUOTENAME / bracket escaping), MOVE's literal values are constructed server-side with quote escaping of bound parameters. It requires explicit instance/actual identity/source, trusted encrypted SQL TLS, reviewed local directories/SIDs, pre-existing read-only source and independently held recovery key. There is no config/provider/auth-service fallback. Snapshot plans, one-hour expiry, HMAC documents and exact-file approval hash bind the reviewed operation. Capture/plan commands inspect only; backup, restore and CHECKDB/manifest acceptance are separate commands.

Safety invariants: source GUID/family/creation/state rechecked; no destructive SQL option or cleanup method; distinct 128-bit run names; existing artifact/database/catalog-file/local-file refusal; complete D/L MOVE map; named-column backup header/source/checksum/set/file-map verification; read-locked artifact hashing; retained intent before any consequential SQL; no blind retries; readonly restored identity and msdb origin binding; all-table keyed row fingerprints and expected schema/migration/protection comparison. A file lease and master-scoped session SQL application lock serialize cooperative calls; failures preserve existing data and any partial new resources.

`cleanup-plan` only emits a signed, identity-bound request with `DeletionAuthorized=false`, after separate verification. There is deliberately no delete execution command. A separately approved DBA procedure is needed; this avoids confusing approval of a rehearsal with authority to delete a retained database.

## Tests and demonstrated refusals

| Validation | Result |
|---|---|
| Independent recovery test project | **85 passed / 0 failed / 0 skipped** at this review; mock SQL only |
| Actual local filesystem fixture | Existing synthetic file bytes preserved after refused create/write/delete; read handle blocks writers/deletion; concurrent exclusive lease refused; lease can reopen without deleting lock file |
| Pure ACL policy / path tests | Unexpected writer/owner, broad allowlist, missing directory, UNC/traversal/ADS/wildcard/ambiguous path refused; no production ACL bypass option |
| SQL safety / injection boundaries | Bound source/path/logical strings, server-side escaping/QUOTENAME, immediate target-existence check, no destructive options/implicit target |
| Instance/source/manifest negatives | Wrong server/machine/version; missing/offline/writable/encrypted source; missing GUID; denied file/SQL metadata/SQL lock; changed schema/data/key refused before backup |
| Artifact / restore negatives | Existing target/physical/catalog file; late file collision; modified file/hash/set/binding/family/server/creation/readonly/type/checksum/name; incomplete/duplicate/unsupported MOVE map refused before restore |
| Concurrent/replayed/failed operations | One winner for backup and restore, second refused; retained winner/bytes/intent; replay refused; failing SQL/identity/CHECKDB/manifest never deletes or certifies target |
| CLI/document boundaries | Help/invalid flags/missing approval/delete invocation cannot connect; HMAC/key/kind/tampering/approval-hash/byte changes refused; settings sample intentionally unusable |
| Whole solution compile | Passed, 0 errors; five existing Web test analyzer/nullability warnings; independent tool/test build has no new warnings |
| Preserved full frontend suite | **513 passed / 0 failed / 0 cancelled / 25 pre-existing skips**, 538 counted tests; no database/provider execution |

Actual CLI `--help`, missing backup arguments and an unsupported `cleanup` invocation were also run without connection; the two refusals returned exit 2. Both SQL entry-point files have a regression test requiring a single unconditional refusal statement after comments. No old SQL file was executed.

Executed local test command:

```text
dotnet test tests/SafePermit.Recovery.Tests -c Release --logger trx
dotnet build SafePermit.slnx -c Release --no-restore
node --test --test-concurrency=2 tests/*.test.cjs
```

TRX is local OS temp `SafePermit-P1-A/p1-recovery-final.trx`. All SQL is a controlled in-memory gateway: tests do **not** create/migrate/drop a SQL database. Real filesystem tests create only unique synthetic fixture directories/files and remove their own verified fixture paths. No user backup file is used. Directory ACL validation initially refused inherited capability-writer permissions under AppData. Attempts to provision a controlled synthetic root without elevated ACL rights also failed closed; no production guard was relaxed. Final filesystem-mechanics tests use an **internal test-only ACL seam**, while the same ACL predicate has explicit deny tests; the public CLI always uses real inspection and has no skip flag. Actual positive operator/SQL-service ACL acceptance remains pending. No host-wide ACL or production permission change was made.

The tool build pins the same SqlClient version as the repository and overrides its vulnerable transitive Pkcs dependency to the existing patched 10.0.14 version. Earlier test failures were fixture-precondition/assertion failures corrected without removing production checks; final results above do not count failing runs as acceptance.

## Scope preservation and limits

No application source, frontend, lifecycle rule, database entity/configuration/migration or existing account/permit/role/audit/payment row changed. No app host or live Zoom/Stripe/email/AI action, no S4/S5 migration, push or deployment. The solution only includes the two independent tooling/test projects; no product dependency on them was added.

Not established: live SQL syntax/edition/permission/TLS/disk throughput, actual CHECKDB/restore, source-vs-restored manifest equality on SQL, encryption/key portability, physical operator access, RPO/RTO, operational production acceptance or negative SQL behavior against an actual server. Synthetic tests prove the orchestration's refusal/preservation branches and real local file mechanisms, not these unexecuted claims. SQL metadata fingerprint coverage/limits and unsupported storage/value features are detailed in the recovery guide; whole-table hashing is bounded and may be expensive. Privileged out-of-band processes cannot be controlled by cooperative application locks. Real directories must be reviewed and exclusively controlled; otherwise execution is blocked.

There is no production-ready recovery verdict until the separately approved real rehearsal passes. No artifact/target was generated for a real database in this task. Next authorization request must present exact reviewed source instance/GUID, maintenance/read-only state, artifact/hash/header/set, proposed new target and all physical files, expected manifest and checks. Do not proceed from P1-A tooling directly to a Dev migration, cleanup or rollout.

## Exact delivery files

- `tools/SafePermit.Recovery/{SafePermit.Recovery.csproj,AssemblyInfo.cs,Program.cs,Models.cs,LocalFiles.cs,Engine.cs,SqlDatabase.cs}`
- `tests/SafePermit.Recovery.Tests/{SafePermit.Recovery.Tests.csproj,Fixtures.cs,RecoveryTests.cs,BoundaryTests.cs,FileTests.cs}`
- `SafePermit.slnx`
- `deploy/sql/backup.sql`, `deploy/sql/restore-verify.sql` (refusal-only legacy entry points)
- `deploy/recovery/settings.example.json` (no usable defaults/credentials)
- `docs/deployment/BACKUP-RESTORE.md`, `docs/deployment/DEPLOYMENT-GUIDE.md`
- `docs/ptw-audit/d3/18-backup-restore-safety-correction-proposal.md` (historical-status link only)
- This report, `docs/ptw-audit/d3/19-p1-a-safe-recovery-tooling-verification.md`

Tooling rollback preserves all data: disable scheduled callers of the new CLI; retain any intents/artifacts/rehearsals; revert only compatible tooling code if needed. Do not re-enable the unsafe old SQL files. Local implementation commit is discoverable with `git log -1 -- docs/ptw-audit/d3/19-p1-a-safe-recovery-tooling-verification.md`; no push/deployment is authorized.
