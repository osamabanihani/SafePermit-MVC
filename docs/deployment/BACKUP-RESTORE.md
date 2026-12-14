# SafePermit — guarded backup and retained restore rehearsal

P1-A, 2026-11-09. Supersedes the unsafe fixed-target SQL procedure. **No actual backup/restore rehearsal, Dev migration or database cleanup was performed for this implementation.** Implementation/testing is not operational recovery acceptance. A real rehearsal requires separate approval of the exact instance, source, artifact, target, files, operation and checks. Stop after preparing/reviewing that proposal until approval arrives.

## Root cause and replacement

The former `deploy/sql/backup.sql` selected a hardcoded database, used timestamp-only filenames and destructive media options. The former `restore-verify.sql` forced a pre-existing fixed target into exclusive access, deleted it, and deleted the restored result automatically. Its table/migration counts were stale, and values were interpolated into dynamic SQL. Both entry points now contain **only an unconditional refusal**. Do not restore the previous versions to make an old scheduled task work.

Replacement: the independent `tools/SafePermit.Recovery` .NET 10 **Windows** CLI. It never loads Web/appsettings/user-secrets, starts a Web host, creates accounts, applies migrations, calls providers or performs deletion. It uses the existing SqlClient version and patched cryptography dependency. A dedicated Windows operator identity connects with integrated authentication and validated encrypted SQL TLS; there is no password argument or trust-certificate bypass.

## Preconditions — an operator/DBA must review these first

1. Explicit SQL endpoint, expected actual `SERVERPROPERTY('ServerName')`, and exact source database name. Neither instance nor database defaults to anything. For capture/backup, source must be non-system, ONLINE and **already READ_ONLY**; the tool never changes that setting. A separate DBA-approved maintenance procedure must quiesce jobs/application writes and set/restore this state. This deliberately conservative first release does not claim zero-downtime online backup with a simultaneous whole-data manifest.
2. Local Windows host only, SQL Server 2022+ (major 16+), same actual machine identity. Remote shares, remote SQL restore, clusters/availability-group relocation, URLs, striped media, differential/log chains, TDE/encrypted backup recovery, FILESTREAM/memory-optimized filegroups, RLS, dynamically masked/Always Encrypted values and user CLR are outside this version. Unsupported/hidden metadata stops the operation; do not remove guards to proceed. Backup-at-rest protection (e.g. approved encrypted volume) is required externally, not silently provided by this CLI.
3. Pre-provision dedicated, canonical local NTFS Backup/Data/Log/Evidence directories. Evidence and backup directories must be distinct and not nested. No UNC, relative path, traversal, alternate stream, wildcard, reparse/symlink/junction ancestor or missing parent is accepted. Restrict owners and effective write/delete/change-permission grants to reviewed operator/SQL-service/System/Administrators **SIDs** in `AllowedWriterSids`. Broad Everyone/Users/Authenticated Users entries are rejected. Ancestors must not permit unexpected replacement/deletion. Do not add an unknown capability/user SID simply to pass this check. Desktop/AppData may legitimately fail this preflight; use DBA-provisioned controlled roots instead.
4. Least privilege by operation, granted separately by the DBA: metadata inspection needs server `VIEW ANY DEFINITION`, `VIEW ANY DATABASE` and visibility of database GUIDs and all physical files; source fingerprinting needs full SELECT plus database VIEW DEFINITION; dynamic data masking is refused rather than treated as a complete view. Backup needs the database backup permission/appropriate backup operator membership. Restore needs narrowly scheduled database-creation/restore privileges on the rehearsal instance and access to its msdb restore history; CHECKDB needs its documented permissions on the rehearsal only. The SQL service needs filesystem read/write to its reviewed destinations. The operator needs directory/ACL inspection, read and new-file/lease creation. The tool grants no permissions and refuses unavailable metadata/denied inspection. The application login must not receive recovery permissions. System administrators can inherently bypass these controls; independent change control remains required.
5. Store a random **32-byte base64** `SAFEPERMIT_RECOVERY_KEY` in the operator's approved secret manager and inject it into that process environment. Never put the value in JSON, command arguments, Git, terminal transcripts or the app's secrets. The tool does not print it. Retain an independently protected recovery copy; losing it invalidates authenticated manifests/receipts. This key seals documents and keys data fingerprints; it does **not** encrypt SQL backup files. Rotation needs an explicit document/key-retention procedure.
6. Review the source schema and complete row fingerprints. Expected manifest must be captured/reviewed for the **actual** release/source, not generated by hand-editing counts or copying an unrelated fixture. No source manifest is shipped as production truth. No other privileged operator may alter the source state, artifacts, trusted directories or target namespace during the operation. Different trusted tools/DBAs must honor the maintenance/change window too.

The sample `deploy/recovery/settings.example.json` is intentionally unusable: placeholders, no source default and an empty writer allowlist. Copy it to a private operator location and fill only reviewed non-secret values. Do not commit local settings, signed manifests, plans, receipts or backups; they contain sensitive infrastructure/integrity metadata even though no personal rows are printed.

## Command interface — examples are a procedure, not authorization to execute now

Build/test/help do not connect to SQL:

```powershell
dotnet build tools/SafePermit.Recovery -c Release
dotnet test tests/SafePermit.Recovery.Tests -c Release
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- --help
```

After the DBA/operator completes preconditions, substitutes private reviewed paths and obtains the appropriate change approval, run commands **separately**. `$cfg` is the private settings path; `$evidence` is its pre-provisioned EvidenceDirectory. The secret environment variable must already have been injected securely. Every output must be new; pick a new filename if one exists.

```powershell
# Read-only SQL inspection; produces a signed schema/data manifest to review.
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- capture-manifest --config $cfg --out "$evidence\expected-manifest.json"

# Read-only plan: includes the actual source GUID/family/creation identity,
# unique run ID, exact new artifact and a one-hour expiry. Review the JSON.
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- plan-backup --config $cfg --manifest "$evidence\expected-manifest.json" --out "$evidence\backup-plan.json"

# STOP: present the exact plan and obtain backup authorization separately.
# Only after approval, bind that approval to the exact file bytes:
$backupApproval = (Get-FileHash -LiteralPath "$evidence\backup-plan.json" -Algorithm SHA256).Hash
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- backup --config $cfg --plan "$evidence\backup-plan.json" --approve $backupApproval
```

Backup generates `source_UTC_<128-bit-run-id>.bak`, a retained signed `intent-<id>.json` before SQL, and `backup-<id>.json` only after successful identity/checksum/hash/manifest checks. It uses COPY_ONLY/CHECKSUM and explicit non-overwriting media options plus a unique media name. Existing artifacts and receipts are refused, never appended intentionally. A verified backup is **not** a verified restoration. Protect and copy backup, manifest/receipt and the independent keys to reviewed off-host storage using a separately controlled process; retention/removal is not performed here.

```powershell
# Use the exact signed backup receipt created above, never a guessed filename.
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- plan-restore --config $cfg --receipt "$evidence\backup-<id>.json" --out "$evidence\restore-plan.json"

# STOP AGAIN: present the exact artifact/hash/set GUID, source and new
# SafePermit_Rehearsal_<128-bit-run-id> target with EVERY MOVE destination,
# operation and checks. Obtain separate explicit restore authorization.
$restoreApproval = (Get-FileHash -LiteralPath "$evidence\restore-plan.json" -Algorithm SHA256).Hash
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- restore --config $cfg --plan "$evidence\restore-plan.json" --approve $restoreApproval

# A separate read-only acceptance operation, against the receipt-bound target only:
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- verify --config $cfg --receipt "$evidence\restore-<id>.json" --out "$evidence\verification.json"

# Creates a signed cleanup REVIEW REQUEST ONLY. Does not authorize/execute deletion.
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- cleanup-plan --config $cfg --receipt "$evidence\restore-<id>.json" --out "$evidence\cleanup-request.json"
```

There is **no cleanup/delete execution command**. Approval for restoration is not approval for cleanup. A future separately authorized DBA change must inspect the exact retained database identity, receipt and review evidence and define its own bounded cleanup procedure. No prefix-based enumeration/deletion, automatic retry, connection killing or fallback over an existing database is provided. Never attach/run SafePermit, provider workers or the application login against retained restored personal/financial data.

`--approve` is a SHA256 binding to the reviewed plan, **not proof of who approved it**. Organizational approval must be independently recorded under the operator change process. HMAC rejects forged/wrong-kind documents and different keys; file hash rejects later plan changes. Malformed input/permissions/I/O/SQL errors fail closed with sanitized error codes (exit 2/3/4), not SQL/row/secret dumps. SQL sessions are not retried automatically. Plans expire after one hour. Help/argument rejection performs no connection.

## Verification and concurrency guarantees

- The actual instance/machine/version is checked before acquiring operation locks or doing consequential SQL. Before backup, the current source GUID, family GUID, creation identity, ONLINE/READ_ONLY state and exact expected schema/data are rechecked at execution; no reliance on a prior plan alone.
- A non-truncating exclusive filesystem lease and exclusive session-owned SQL application lock in **master** serialize cooperative operations, including callers using different evidence roots. Lock failure refuses, not waits/retries. Atomic create-new intents burn each attempt and protect against replay/restart ambiguity. Lease files persist harmlessly; closing them releases the lock.
- Every target and physical path is checked twice under locks, plus the SQL restore batch checks target existence again. Targets always differ from the database recorded in the backup, so SQL's native no-replacement safety checks remain in force. All D/L logical files come from FILELISTONLY and get distinct run-bound MOVE destinations; duplicate/absent/unsupported files are refused. Arbitrary file names are not accepted as restore plans.
- Backup media is read under a no-write/no-delete file handle while SHA256, named-column HEADERONLY/FILELISTONLY, checksum verification and restore are performed. Exactly one full, copy-only, checksummed, undamaged, read-only set must match source name, binding/family GUIDs, creation time, actual server, unique set name and signed receipt GUID/file map. Files are identified by names, not a version-dependent positional FILELISTONLY table.
- Restore creates a new retained database; a signed restore receipt records its actual new database GUID/creation state. Verification checks that identity and latest msdb backup-set origin, DBCC CHECKDB, schema definitions/protections, exact migration IDs and keyed multiset row fingerprints/counts of **every user table**. This includes accounts, role grants, permits, reviews, audit, payments and policy evidence; no sampled personal rows are logged. The schema fingerprint covers columns/defaults/computed/identity configuration, indexes/key/filter/disabled state, FKs/checks/trust flags, SQL module/trigger definitions/status, DB principals/grants/membership, selected database settings and partitions. Exact source/restore comparison is fail-closed; unsupported metadata requires review, never an exception guessed to make it pass.
- A failed operation keeps its intent, any new artifact/partial database and all pre-existing resources. An after-restore failure may intentionally produce no successful receipt; this is an ambiguous retained target requiring operator investigation, **not** permission to retry with weaker options. No receipt/console success is emitted until the corresponding checks complete.

Limits: cooperative locks do not control an out-of-band sysadmin or malicious process already trusted by the ACL. Directory ACL/reparse validation and immediate checks are defense in depth, not a filesystem/SQL transaction. Unique media IDs and SQL non-overwriting options preserve existing media; an authorized out-of-band empty-file creation race cannot be claimed impossible. Use isolated controlled roots and exclusive privileged change control; otherwise do not execute. The tool does not support replacing/migrating an existing production database, point-in-time/log replay, encrypted-key portability, offsite copying, retention, disk/capacity guarantees, non-Windows or remote hosts. Fingerprinting is bounded to configured rows/table (default 1M, maximum 10M), 8 MB/cell and supported scalar SQL value types; it may be expensive and must be load-tested on staging. Large values are materialized by SqlClient before their size check. The manifest is not a generic SQL Server feature inventory; new storage/module features need explicit coverage review. TLS, SQL permissions, actual SQL command execution/version behavior, disk space, backup throughput, RPO/RTO, encryption and a real restore remain **unverified here**.

## Recovery and release rollback

Prefer compatible code/configuration rollback while retaining accounts/evidence/schema. A populated database is never reset or replaced as an automatic deployment-error response. For migration faults, stop new incompatible activity, preserve the current state and get a separately reviewed repair/recovery plan. Restoring an older backup can lose post-backup permits, approvals, audit, money events and field-state history; reconcile these before a separate incident recovery decision. This tool intentionally cannot overwrite that populated environment. S4/S5 remain unapplied until separately approved after accepted backup/rehearsal evidence.

Protect key material independently: ASP.NET data-protection keys, QR signing keys (losing them invalidates existing signed QR), policy/AI approval verification/signing material, integration secrets and the operator recovery key. Files/attachments and their database metadata need a coordinated protected copy. Database-only restore does not reconstruct server logins, certificates, SQL jobs, OS ACLs, SMTP/Zoom/Stripe state or application secrets; these need an independently reviewed inventory. Do not enable operational AI or providers as a recovery test.

## Evidence required before scheduling or production use

Reviewed tooling/manifest diff; compatible SQL/Windows build and trusted TLS; provisioned least-privilege identities and directories; exact separately approved plan/artifact/target/MOVE map; isolated checksum/actual restore/CHECKDB and all-row/constraint/migration/grant comparisons; measured capacity/RPO/RTO and application smoke acceptance with providers off; offsite artifact/key recovery; operator acceptance and a separately approved cleanup plan. Current synthetic test results are documented in [P1-A verification](../ptw-audit/d3/19-p1-a-safe-recovery-tooling-verification.md). They do not establish production recovery readiness.

Microsoft reference semantics: [BACKUP media safety](https://learn.microsoft.com/en-us/sql/t-sql/statements/backup-transact-sql), [RESTORE arguments / native overwrite checks / MOVE](https://learn.microsoft.com/en-us/sql/t-sql/statements/restore-statements-arguments-transact-sql), [HEADERONLY identity columns](https://learn.microsoft.com/en-us/sql/t-sql/statements/restore-statements-headeronly-transact-sql). These describe SQL behavior; they are not evidence that this repository's new CLI has been run against SQL.
