# P1-A backup / restore safety correction — separate proposal, NOT executed

Historical P2 proposal. The subsequent **tooling implementation and synthetic tests** are recorded in [report 19](19-p1-a-safe-recovery-tooling-verification.md). No actual rehearsal/Dev change is implied; this proposal's execution limits remain in force.

2026-11-09. Prepared during P2-A at the user's request. **No backup, restore, migration, actual database cleanup or replacement of the deployment scripts was performed.** This is the reviewable correction specification for a separately authorized P1-A implementation/rehearsal. It does not authorize touching SafePermit_Dev or production.

## Confirmed current hazards

- `deploy/sql/backup.sql:6–10`: hardcoded database `[SafePermit]`; timestamp-to-second filename; `WITH FORMAT, INIT` can overwrite/reinitialize media. It does not validate the source against an explicit operator-approved database/server.
- `deploy/sql/restore-verify.sql:13`: pre-existing fixed-name `SafePermit_RestoreCheck` is forced SINGLE_USER and dropped. A naming convention does not prove that database is disposable.
- The restore target physical paths use a fixed name, and the script drops the restored database automatically at the end.
- The restore check hardcodes 79 business tables / at least six migrations. This describes pre-S4/S5, not a current compiled schema fingerprint. Updating a count alone would not detect disabled/missing constraints, triggers or unintended grants.
- Existing `BACKUP-RESTORE.md` examples and generic restore-over-production instructions must not be used as authorization or as the procedure for this task.

## Proposed corrected interface

Use a parameter-bound operator runner, rather than interpolating arbitrary strings into sqlcmd macros/shell text. Native integrated authentication by default; a secret-store connection may be selected separately without printing it. The runner must not load production configuration automatically.

| Explicit input | Required checks before consequential action |
|---|---|
| Expected SQL instance identity | Resolve actual `SERVERPROPERTY` identity and compare to the reviewed expected value. Abort on mismatch/unreachable identity; “localhost” alone is not sufficient evidence of the database's purpose |
| Source database | Mandatory, no default/fallback to SafePermit or Dev; exists, online, non-system, matches operator-reviewed name, expected migration/schema/data manifest and change approval |
| Backup directory/file | Server-side approved directory, canonical absolute path, access checked. New filename with source name, UTC time and 128-bit random run ID. Refuse existing file/directory collision, invalid path or unexpected media |
| Backup selected for restore | Existing approved artifact; inspect HEADERONLY using a reader by column name, confirm source database, backup set identity/type, encryption/key availability and file/hash manifest; VERIFYONLY WITH CHECKSUM before restore |
| Restore database | Generated `SafePermit_RestoreCheck_<32 hex run id>` or explicitly reviewed equivalent; not source/Dev/production/system DB, does not exist; check sys.databases immediately before restore and refuse collision, never kill connections or drop a pre-existing target |
| Restore physical files | Derive **all** logical files from FILELISTONLY, generate distinct names in reviewed data/log directories; verify paths/files not used or existing and quote names safely. Support multiple data/log files; no hardcoded logical file assumptions |
| Expected release manifest | Exact migration IDs, expected schema objects/definitions, protected indexes/FKs/checks/triggers, reference keys/grants, relevant data counts/IDs and artifact hash, reviewed for the source version |

Identifiers must be quoted with SQL Server identifier escaping (`QUOTENAME`) only after allowlist/length validation; values (paths, hashes, expected IDs) passed as parameters. Fail closed on missing permissions to inspect files/header/schema. Do not expose secrets, private keys or record content in output.

## Proposed corrected sequence

1. Read/print **non-secret** preflight summary and run ID; a dry-run performs metadata/path inspection only. Record the operator's separate approval and selected source/target. A dry-run success is not backup/restore acceptance.
2. Backup: new unique destination only, CHECKSUM and COPY_ONLY where appropriate to preserve the existing backup chain; **no FORMAT, INIT or replacement option**. Refuse any existing artifact; use non-overwriting media options as defense against a path-check race. Verify the exact resulting backup set. Compression/encryption choices require the actual SQL edition/key/restore plan; no unsupported option chosen silently.
3. Restore rehearsal: validate approved backup/header/source identity and empty/new target. Verify again that the target database and all destination physical files do not exist. Perform RESTORE with explicit MOVE entries, CHECKSUM/RECOVERY and **without REPLACE**. If any race/collision occurs, abort; never “repair” it by deletion, forced SINGLE_USER or overwriting a file.
4. On the restored target only: CHECKDB, schema manifest/protection checks, account/permit/review/audit/financial data consistency and reference-grant comparison. Preserve technical policy history. Use restored rows only in a network-isolated environment with provider dispatch/AI off; no real email/Stripe/Zoom calls.
5. Leave the rehearsal database and evidence available for review by default. Cleanup is **another explicit operator action**, verifies a recorded run's exact created database identity against its creation/backup manifest, refuses pre-existing/renamed/uncertain targets, and never uses a broad prefix enumeration to delete databases. No auto-cleanup merely because a validation failed.
6. Only after accepted rehearsal: separately approve a Dev migration plan (report 13), with a new backup of its actual current state. Rehearsal is not a migration authorization.

## Required correction tests before any real rehearsal

| Case | Expected outcome |
|---|---|
| Wrong instance, missing source, system DB, no approval, source manifest differs | Abort before filesystem/backup/restore work |
| Existing backup file (including same timestamp), path traversal or unapproved directory | Refuse, no overwrite/append into the old artifact |
| Existing restore database or destination file, including a prefix-shaped target | Refuse, no ALTER/SINGLE_USER/DROP/REPLACE |
| Header is another database, backup set/file differs, corrupt/incomplete/encrypted backup without recoverable keys | Refuse; preserve source/target/artifacts; generic safe diagnostic |
| Concurrent same target attempt | Exactly one can create the intended new target; loser refuses without deleting the winner's database/files |
| Several logical data/log files | All relocated to unique reviewed paths; source files untouched |
| Missing/disabled S4 trigger/FK/check or unexpected permission grant | Verification fails even if table count matches |
| Restore/validation failure | No cleanup or retry-with-REPLACE; retain diagnostics and require operator review |
| Pre-S4 versus post-S5 backup | Compare to the correct exact release manifest; no hand-edited count to manufacture success |
| Successful rehearsal | Verified CHECKDB, key/data/history/grant comparisons, measured recovery duration and recorded acceptance; target retained until separate cleanup approval |

Evidence needed: reviewed runner/script diff, negative tests in an explicitly disposable isolated test environment, SQL version/edition compatibility, safe parameter/identifier tests, operator log, artifact hashes, backup-set/source/target identities and timed actual restore. **None of that execution evidence is claimed by this proposal.**

Operational rollback is data-preserving: stop new incompatible activity, revert a compatible artifact while retaining inert schema where possible. Restoring an older database over a populated environment is a separate recovery/change decision with downtime and post-backup evidence/payment reconciliation; it must not be an automatic application error handler. S5 populated Down must not be forced by deleting rows.
