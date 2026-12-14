# P1-B — first real-SQL recovery acceptance approval package

**Decision: NO-GO for provisioning, backup, restoration, migration or cleanup. D01 engineering correction is now complete; strict-TLS recovery-provider acceptance remains BLOCKED.**

**D01 follow-up (2026-11-09):** the separately authorized correction uses `(NULL,NULL,...)`, rejects denied/missing/malformed/error results and passes **126 recovery tests (85 original + 41 new)**. SELECT-only diagnostics return `1 / 1` as Int32; the strict recovery provider still fails certificate validation. See [21 — D01 verification](21-p1b-d01-permission-probe-correction.md). This does not complete G1 or authorize any subsequent gate. The original preparation observations below are retained as the `9c24f0b` baseline.

**E01 diagnostic follow-up (2026-11-09):** TCP public-certificate capture identifies `CN=SSL_Self_Signed_Fallback`, self-issued, untrusted, no SAN and not matching either tested hostname. Three actual strict recovery connection attempts remain BLOCKED. Client-only CA installation cannot repair the currently presented certificate. See [22 — verified TLS diagnosis and bounded remediation options](22-p1b-e01-trusted-tls-diagnosis-and-remediation-plan.md). No certificate/trust/service/database change was made; E01 and overall P1-B remain NO-GO. The shared-instance replacement/restart and isolated-instance alternatives require distinct operator approvals.

**Route selection (2026-11-09):** the user selected **Route C / SAFEPERMITP1B** as architecture only, explicitly withholding installation/configuration/execution approval. [23 — concrete G1 implementation approval package](23-p1b-g1-isolated-instance-implementation-package.md) fixes proposed operator steps, resources, TLS/NTFS/key/permission boundaries and stop criteria. G1 remains NO-GO pending its filled approval sheet, supported-host/media/shared-component review and actual PKI/operator inputs. The existing-instance alternative is not selected. No fixture or recovery operation is authorized.

2026-11-09, Asia/Amman. Primary environment snapshot around **11:08 Amman / 08:08 UTC**, with a final SELECT-only Dev state/history recheck after writing this package. Repository baseline `9c24f0b`; P2-A `75329b6`. This is preparation/evidence, not authorization to execute the proposed operations. Read alongside [19](19-p1-a-safe-recovery-tooling-verification.md), [recovery guide](../../deployment/BACKUP-RESTORE.md), and [master roadmap 16](16-master-development-and-production-roadmap.md).

No application/tool source was changed. No backup, RESTORE statement (including header/filelist/verify), CREATE/ALTER/DROP DATABASE, migration, seed, account/grant change, service/job stop, certificate/trust-store change, recovery-directory provisioning or database cleanup was executed. Only temporary read-only probe files outside the repository and this documentation were written. SQL observations used SELECT/catalogue reads only, plus session-local NOCOUNT/target guards. Native server diagnostic logging of connections is not an application-data update. The recovery CLI's capture/plan commands were deliberately **not** run: they also create a filesystem lease and acquire a SQL application lock. No live providers/operational AI, push, deployment or new Web host.

## 1. Observed environment — not inferred from mock tests

| Item | Actual observation | Consequence |
|---|---|---|
| Host | `DESKTOP-6IRNJ0B`, Windows 11 Pro 22H2, build `22621.4317` | Windows requirement met functionally; OS/security-support/patch approval still belongs to platform owner before production use; no OS update authorized |
| .NET | SDKs `10.0.401`, `10.0.403` installed | Current tool can be built on this Windows host |
| SQL service | `MSSQLSERVER` running as `NT SERVICE\MSSQLSERVER` | Shared existing instance, not a disposable service |
| Actual SQL identity | `DESKTOP-6IRNJ0B`; machine `DESKTOP-6IRNJ0B` | Matches local host; no remote server was inspected |
| Engine | `17.0.1000.7`, Standard Developer Edition (64-bit), engine edition 2; not clustered, HADR disabled | SQL Server 2025 major 17 satisfies tool's major >=16 check; Developer is a non-production fixture choice, not a production license verdict; current servicing level not approved here |
| Existing instance transport | TCP enabled, fixed port 1433; SQL Browser stopped | Do not change Browser, instance protocols or service state for this task |
| Strict TLS, existing ODBC client | Encrypted connection without certificate bypass failed: untrusted certificate chain | Not accepted as trusted TLS |
| **Strict TLS, exact recovery SqlClient path** | Calling only `SqlDatabase.Identity()` failed for both `localhost` and `tcp:DESKTOP-6IRNJ0B,1433`, error `-2146893019`, category `CERTIFICATE_CHAIN_UNTRUSTED` | Confirmed blocker in the actual provider, not an ODBC-only assumption |
| Certificate configuration | No explicit certificate thumbprint bound in current instance registry; ForceEncryption=0 | This does not prove which automatically selected/generated certificate was presented. PKI operator must identify issuer/SAN/EKU/validity/thumbprint; do not trust an unknown leaf or disable validation |
| Diagnostic metadata channel | Local Windows-integrated encrypted connection with explicit trust bypass, machine guard; session `encrypt_option=TRUE`, shared memory, NTLM | Used **only** for catalogue inspection, never as an accepted recovery connection or a recommended workaround |
| Windows operator | `DESKTOP-6IRNJ0B\user`, token **not elevated** | SQL admin membership is not NTFS/UAC/certificate-admin authority |
| Current SQL authority | Current Windows login is SQL `sysadmin`; effective server metadata/create authority confirmed using the correct function syntax | Sufficient for read-only diagnosis; does not demonstrate least privilege. Do not grant more rights to fix the defect below |
| Storage/resources snapshot | C: NTFS, approximately 406.7 GB free (decimal); 63.84 GiB RAM, approximately 43.96 GiB free | Small synthetic fixture is plausible; capacity/load and installation impact still need fresh checks before execution |
| Existing SQL users' databases | **29** user databases | Do not assume the service is dedicated to SafePermit; restarting/reconfiguring it can affect other databases |
| Visible application activity | No `SafePermit.Web.exe`/matching `dotnet.exe` or listener 5217 was visible at inspection. One other Dev session was sleeping SSMS | Not permission to stop anything, and not proof that no other host/job exists. No processes/jobs were stopped |
| Key ownership | `SAFEPERMIT_RECOVERY_KEY` absent in process/user/machine environment; SecretManagement module not installed | No managed key/custodian/escrow was established. Module absence does not prove no external vault exists; do not ask for a key/password in chat |
| Proposed dedicated service/operator | `SAFEPERMITP1B` instance/service absent; port 15433 not listening; `SafePermitRecoveryOp` Windows identity not resolved | Separate authorized provisioning is required; none was performed |
| Proposed filesystem root | `C:\SafePermit-Recovery-P1B-20261109` absent | No approved roots/ACLs exist yet; the sample settings are not runnable |

The exact-provider probe was a temporary standalone console referencing the existing recovery project, outside the repository, at OS-temp `SafePermit-P1B-ReadOnly-6a75e858a2fe4637884b9ea6210f88eb`. It called **Identity/SELECT only**, never Engine/Lock/Backup/Restore. Its diagnostics printed categories, not credentials or raw records. No recovery key was read/exported and no application settings/secrets were loaded.

## 2. Protected SafePermit_Dev baseline

| Property | Read-only observation |
|---|---|
| Database | `SafePermit_Dev` on existing `DESKTOP-6IRNJ0B` |
| Database GUID | `0CDC035F-6EEE-428A-BBC7-4932C8509211` |
| Family GUID | `D192AE78-2065-42D2-8D72-7BCBDD5D5B5E` |
| SQL-reported creation time | `2026-11-06 12:46:24.020` (no timezone inferred) |
| State | ONLINE, MULTI_USER, **READ_WRITE**, TDE off, FULL recovery, compatibility 170 |
| Tables | 80 including EF history = 79 business tables |
| Latest installed migration | `20261106203634_AddEmailOutbox`; six installed migrations total |
| S4/S5 | Neither migration installed; zero `ptw_policy_*` / `organization_lifecycle_settings` tables |
| Four staged references | `permit.issue`, `permit.authorize.start`, `prestart.verify`, `issuer.appoint`: **each absent, each zero grants** |
| Files | Existing `SafePermit_Dev.mdf` and `SafePermit_Dev_log.ldf` in `C:\Program Files\Microsoft SQL Server\MSSQL17.MSSQLSERVER\MSSQL\DATA\`, each 75,497,472 bytes |

Installed IDs, exactly:

```text
20261106094614_InitialCreate
20261106105531_AddPermitTypeControlLevel
20261106143134_AddCompletionReportNotes
20261106165149_AddOnlinePayments
20261106185442_AddTaskMeetings
20261106203634_AddEmailOutbox
```

The four permission keys above were checked **individually**, not with a `ptw.%` wildcard (the actual keys do not use that prefix). No personal/financial/permit rows were exported. These observations are not a whole-data freeze: independent user/application activity can continue, and this inspection must not claim to prevent it.

**Never set Dev READ_ONLY for this rehearsal.** That would break normal permit/review writes, expiry, outbox/reconciliation and other jobs. Installing/binding a new certificate on the current service may require its restart and affect all its databases. Windows trust changes, SQL/OS patching, certificate binding/restarts, backup permissions and database-creation permissions all require their own reviewed operator change. If client-only trust repair of an already valid approved server certificate is possible, it must first be demonstrated; it is not assumed from the untrusted-chain error.

## 3. Confirmed tool defect that blocks acceptance

**P1B-D01 — invalid server permission-probe class at baseline `9c24f0b`**, `tools/SafePermit.Recovery/SqlDatabase.cs:83–87`; corrected in the follow-up linked above.

The baseline tool used `HAS_PERMS_BY_NAME(NULL,'SERVER',...)`. Read-only execution against actual SQL returned:

| Probe | Actual result |
|---|---|
| Tool expression for VIEW ANY DEFINITION / VIEW ANY DATABASE | NULL / NULL |
| Server expression using `(NULL,NULL,...)` | 1 / 1 |
| `sys.fn_my_permissions(NULL,'SERVER')` | Confirms the current principal has both permissions and CONTROL SERVER |

Reproduction, SELECT only:

```sql
SELECT HAS_PERMS_BY_NAME(NULL,'SERVER','VIEW ANY DEFINITION') AS ToolExpression,
       HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DEFINITION') AS CorrectExpression;
```

This is not a missing grant: even the current sysadmin receives NULL from the tool expression. Its `Convert.ToInt32` on DBNull will fail instead of completing the intended permission check. The correct server example is documented by [Microsoft HAS_PERMS_BY_NAME](https://learn.microsoft.com/en-us/sql/t-sql/functions/has-perms-by-name-transact-sql). `fn_my_permissions` has a different class convention; do not confuse the two functions.

**Required separate bounded correction:** fix both server expressions to the proper server form; handle NULL/non-int explicitly as refusal; retain fail-closed authorization and all target/path guards; add actual read-only SQL semantic tests for granted/denied/unavailable results. No new role grant or sysadmin escalation is the remedy. Re-run the 85 isolated tests and exact-provider read-only checks after that patch. P1-A's mocked tests remain useful but did not establish actual SQL semantics; acceptance is therefore blocked, not silently grandfathered. This preparation did **not** edit the tool.

## 4. Recommended isolated topology and exact proposed identities

**Preferred, requires separate approval:** a second local SQL Developer instance, leaving current MSSQLSERVER/1433 and all existing databases untouched. If installation would restart/update the existing service or reboot the host, stop and obtain a different maintenance/infrastructure decision; do not proceed on this package. Apply a conservative memory budget (proposed 2 GiB max server memory on the new instance only, subject to DBA approval) and do not open it to the network for this test.

| Boundary | Exact proposed value / rule |
|---|---|
| New instance name | `SAFEPERMITP1B` on `DESKTOP-6IRNJ0B` |
| Expected actual SQL ServerName | `DESKTOP-6IRNJ0B\SAFEPERMITP1B`, verified after installation before any database DDL |
| Client endpoint | `tcp:localhost,15433`, explicit fixed port; trusted server certificate must cover localhost and the approved host identity; no trust bypass |
| New SQL service | `MSSQL$SAFEPERMITP1B`, virtual account `NT SERVICE\MSSQL$SAFEPERMITP1B` |
| Proposed service SID | `S-1-5-80-247527835-709297160-2939567175-1016439835-4294063442`, calculated by read-only `sc showsid`; service currently **inactive/nonexistent**, re-verify actual binding after provisioning |
| Recovery operator | Proposed `DESKTOP-6IRNJ0B\SafePermitRecoveryOp`, not yet created/resolved. Exact SID must be recorded after separately approved creation; no guessed SID |
| New synthetic source | **`SafePermit_P1B_Source_20261109_a7e36b41`**. No collision on the inspected current instance; new instance must be checked independently immediately before creation |
| Source ownership | Setup DBA creates it; intended non-application database owner is the new instance's reviewed disabled `sa` principal (verify actual identity/name). Recovery operator is not made sysadmin/database owner merely to pass tests |
| Source GUID/family/creation | **Not assigned yet**. SQL must assign them on authorized creation; record actual values, then bind every subsequent step to that identity. An existing database with the same name is a refusal, never adopted |
| Protected exclusions | Existing default MSSQLSERVER and its 29 databases, `SafePermit_Dev` GUID above, system DB payloads, all existing backup/media/files and unrelated local paths |

**Alternative, not currently approved:** the existing instance `tcp:DESKTOP-6IRNJ0B,1433`, ExpectedServer=`DESKTOP-6IRNJ0B`, still using the same newly created synthetic source only. It is viable only if approved trusted TLS can be achieved without violating the no-interruption requirement, and shared-instance privilege/resource boundaries are separately accepted. No automatic fallback between instances is allowed. Choosing this route changes the reviewed settings/identity and invalidates the other route's plan approval.

## 5. Exact paths, filesystem owners and key responsibilities

No paths below were created. DBA/operator must provision them with protected ACLs, no reparse ancestors and no unexpected delete/owner-change rights. Reserve at least 2 GiB for the initial tiny fixture/rehearsal/negative-test artifacts, plus a separately reviewed SQL-installation budget. Recheck free space at execution; current capacity is not a reservation.

```text
C:\SafePermit-Recovery-P1B-20261109\
  SourceData\p1b_source_data01.mdf
  SourceData\p1b_source_data02.ndf
  SourceLog\p1b_source_log01.ldf
  SourceLog\p1b_source_log02.ldf
  Backup\
  Restore Data O'Brien\
  RestoreLog\
  Evidence\
```

The source has **two data + two log files** to exercise full FILELISTONLY/MOVE mapping. Proposed logical names are `P1B_Data_01`, `P1B_Data_02_O'Brien`, `P1B_Log_01`, `P1B_Log_02`. The second logical name and restore-data directory deliberately test safely bound apostrophes/spaces. Actual FileIds are SQL-assigned, not assumed from list order.

New roots: reviewed operator/Administrators owner; SYSTEM/Administrators full control. SQL service needs Modify on its Source/Backup/RestoreData/RestoreLog locations; recovery operator needs read/ACL inspection there and Modify on Evidence for signed documents/intents/lease. SQL service does not need Evidence write access. No Everyone/Users/Authenticated Users write/delete grants. Windows ACL provisioning must be reviewed by an elevated OS administrator; current token is not elevated. Do not alter ACLs on the existing SQL DATA folder, user profile or C:\ to make the test pass.

Current C:\ owner is TrustedInstaller SID **`S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464`**. Current tool checks ancestor owners using the same allowlist as writers (`LocalFiles.cs:36,57–63`). Thus the reviewed settings must acknowledge this existing trusted OS ancestor owner, in addition to SYSTEM `S-1-5-18`, Administrators `S-1-5-32-544`, the actual new operator SID and the actual new SQL-service SID. This is **not** a request to grant TrustedInstaller new ACL entries or to change C:\ ownership. Confirm the entire ancestor ACL chain passes without widening access. An unknown ancestor/capability writer is a stop, not an invitation to add its SID blindly.

Key: operator-managed random 32-byte base64 `SAFEPERMIT_RECOVERY_KEY`, protected in an approved vault with a named custodian and separately protected escrow copy. Inject transiently into the operator process, never into the Web host, appsettings, CLI arguments, Git or chat. Record key ID/escrow evidence, not value. No key was generated or found here; actual custody/permission/retention review remains unresolved. Existing secret-manager products can be used; absence of a PowerShell module is not a requirement to install that specific product. Backup-at-rest encryption status of C:\ was not established; keep the first fixture strictly synthetic and establish approved at-rest protection before any real-user backup. P1-A does not support TDE/encrypted SQL backup portability.

The final private settings will point only to the selected instance and paths above, with `MaxRowsPerTable=10000`, `CommandTimeoutSeconds=1800` for this small fixture. Populate only verified SIDs. The empty-allowlist example is not accepted settings. No usable operator config/key file is delivered in Git by this package.

## 6. Approval sequence — executable scope per gate, not blanket authorization

All gates below are **proposed and unexecuted**. Each requires recorded operator approval and successful previous evidence. Retain every created database/artifact. Use the dedicated instance only if that route is approved; never infer permission to use the default instance.

| Gate | Exact proposed operation / input | Must stop unless |
|---|---|---|
| G0 — engineering | Correct P1B-D01 in recovery tooling only; isolated regression and actual SELECT-only permission checks | Separate code-fix authorization; no authorization/target guard weakened |
| G1 — infrastructure | Approve chosen route; provision dedicated instance/port/cert/trust/service/operator/vault/roots and resource budget | Actual trusted SqlClient TLS, expected instance/machine, reviewed ACLs and least-privilege identities; no existing-service restart/reboot or existing-user-DB change |
| G2a — source creation | On approved new instance only, check exact source name and all four paths absent; create `SafePermit_P1B_Source_20261109_a7e36b41` with the four logical/physical files above (proposed 32 MiB/data file, 16 MiB/log file); record actual GUID/family/creation/owner/files | Separate CREATE authorization and reviewed provisioner; any collision/uncertain ownership refuses without adopt/delete/recreate |
| G2b — schema/data | Apply repository migrations **only through AddEmailOutbox (six)** to that recorded new source; seed reviewed synthetic fixture below via an explicit Data-context runner, no Web host. Capture counts/protections; set **only this new source** READ_ONLY with NO_WAIT after seeder connections close | Reviewed migration SQL/hash and retained fixture runner/seed hash, exact source GUID/instance guard; no existing test harness, no default EF connection, no S4/S5. If transition is blocked, stop; no connection killing/exclusive-access workaround |
| G3 — freeze/plan | Source ONLINE/READ_ONLY, operator has exact needed metadata/full SELECT/backup rights. Run CLI `capture-manifest`, review signed result, then `plan-backup` to new Evidence files | All prerequisites fixed and actual source/schema/data identity independently accepted. This stage creates lease/documents and session application lock; it was **not** part of current SELECT-only inspection |
| G4 — actual backup | Present G3 plan including exact source identity, literal unique artifact and expected manifest; separately approve exact plan SHA256. Run `backup`, with its COPY_ONLY/CHECKSUM/native header/filelist/VERIFYONLY/hash/manifest checks | Explicit backup approval including those verification reads, no existing file, no active competing operation; success receipt only after checks |
| G5 — exact restore proposal | Run `plan-restore` against the signed backup receipt. Present actual BackupSetGUID, artifact SHA256, new literal target name, every literal MOVE path, permissions and expected manifest | Existing artifact/source identity verified; all proposed targets/files/catalogue paths absent; separate human review of the concrete generated plan |
| G6 — actual restore | Separately approve G5 file SHA256; run `restore` once to the new target, never source/Dev; retain target and signed restore receipt | Actual explicit restore authorization; target/name/path checks repeated; no replacement, restart, retry or cleanup |
| G7 — integrity acceptance | Separately run `verify`: receipt-bound target identity/latest msdb origin, DBCC CHECKDB and exact schema/migrations/full-row HMAC comparison. Independently SELECT actual physical files and compare all MOVE destinations/source file preservation | Matching actual identities and every digest/protection/file; no success by table count alone |
| G8 — bounded negative/concurrency acceptance | Execute the separately approved matrix below with only new synthetic/sacrificial fixtures and listed target literals | Exact extra files/databases/identities authorized; golden source/backup/accepted target immutable |
| G9 — retain/review | Preserve source, target, artifacts/intents/receipts, timings and sanitized evidence. Sign technical acceptance or NO-GO | No unresolved integrity/auth/concurrency failure. No automatic cleanup; a cleanup request is not deletion approval |

No runnable CREATE/migration/backup/restore script was executed or silently staged as an approved job. A retained, non-auto-cleaning fixture/provisioning runner still needs review before G2. Do **not** use `AppFixture.InitializeAsync/DisposeAsync`: `tests/SafePermit.Web.Tests/AppFixture.cs:65,74` applies all migrations and automatically deletes its fixture. Existing E2E helpers have similar cleanup behavior and are not this rehearsal's operator procedure.

For later reviewed G2b only, the repository supports an explicit connection on EF update; target exactly `20261106203634_AddEmailOutbox` using `src/SafePermit.Data`, never an unqualified latest update. `DesignTimeFactory.cs:14` has a design-only fallback, so a provisioner must require/verify an explicit new-source connection rather than use that fallback. Generate/review the six-migration SQL/hash offline first. This package does not apply or generate a new migration. Later command templates:

```text
dotnet tool run dotnet-ef migrations script 0 20261106203634_AddEmailOutbox --project src/SafePermit.Data
dotnet tool run dotnet-ef database update 20261106203634_AddEmailOutbox --project src/SafePermit.Data --connection <explicit-approved-synthetic-connection>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- capture-manifest --config <private-config> --out <new-expected-manifest>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- plan-backup --config <private-config> --manifest <signed-expected-manifest> --out <new-backup-plan>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- backup --config <private-config> --plan <approved-backup-plan> --approve <exact-sha256>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- plan-restore --config <private-config> --receipt <signed-backup-receipt> --out <new-restore-plan>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- restore --config <private-config> --plan <approved-restore-plan> --approve <exact-sha256>
dotnet run --project tools/SafePermit.Recovery -c Release --no-build -- verify --config <private-config> --receipt <signed-restore-receipt> --out <new-verification>
```

Templates are intentionally not a copy/paste authorization. No `--approve` value exists yet. Current CLI generates fresh GUIDs in `Engine.cs:43,101`; plan expires in one hour. **It is impossible to truthfully provide today's actual artifact, backup-set GUID, target GUID/name or final MOVE FileIds before the approved source/backup/plan exists.** Do not invent/reserve a literal target and then edit a signed plan to force it. Exact late-bound identities must be submitted at G4/G5 before the next corresponding action:

```text
Artifact = C:\SafePermit-Recovery-P1B-20261109\Backup\
           SafePermit_P1B_Source_20261109_a7e36b41_<UTC>_<backup-run-id>.bak
Target   = SafePermit_Rehearsal_<restore-run-id>
Data MOVE= C:\SafePermit-Recovery-P1B-20261109\Restore Data O'Brien\<Target>_<actual-FileId>.mdf
Log MOVE = C:\SafePermit-Recovery-P1B-20261109\RestoreLog\<Target>_<actual-FileId>.ldf
```

## 7. Synthetic data/manifest contract — no copy from Dev

Provision **the real six-migration schema**, not a miniature imitation. Expected 80 user tables including history must be confirmed from the reviewed migration script; counts are only a sanity check. Use new fixture IDs and `.invalid` addresses, no real passwords, tokens, bank/card details or copied records. Users can be disabled with no usable password; no sign-in is needed for a byte-preservation test. Fixture contents must be reviewed and its SHA256 retained before writing the new source.

Minimum fixture coverage (exact row counts/key set frozen from the reviewed runner, not guessed after a mismatch):

- One synthetic company, two sites/areas; actual six existing application role keys, seven synthetic users (two workers plus Supervisor/Safety/Company Admin/System Admin/Owner); company memberships/global roles preserve the existing separation. No new role vocabulary. Current ReferenceDataSeeder may insert four staged **reference** keys, but their grants must remain zero; source Dev itself is not seeded.
- Named task/worker links with separate worker permits. Include a coherent Draft, Returned-for-Correction with real review-cycle/return history, and a historical Closed record with ordered three-stage approval and completion-report acknowledgment using actual existing enum values/FKs. These are synthetic persisted test graphs, not approvals of live work; do not run operational lifecycle jobs.
- Linked risk/checklist/evidence rows, representative verified/pending/released LOTO, passports/validity, SIMOPS/Stop Work/suspension/resume, audit logs and notifications; ensure relationships are valid and distinguish historical/closed records from open work. Include Arabic/English Unicode, apostrophe, NULL, empty string, date/time, binary and monetary-minor-unit values supported by the actual columns.
- Existing commercial customer/billing profile/agreement/invoice/payment structures, with a clearly labeled synthetic manual BANK_TRANSFER reference, `ProviderRef=null`, no bank/provider verification claim. Include existing billing/subscription configuration where the model actually stores it; do not invent a subscriptions table. No Stripe/Zoom/email/AI requests or application host; any outbox sample is retained without a dispatcher.
- Fingerprint **all user tables including empty ones**, migration IDs, identities/keys/role grants/approval history/audit/payment records and actual schema protections. Explicit column list includes hidden columns, as in the tool. SQL/source and restored key IDs must match; never log row content, passwords, key values or raw financial records.

S4/S5 tables are intentionally absent in this first source, matching the Dev baseline. Therefore first-pass recovery cannot claim preservation of populated S4 policy/signature records. A later, separately approved isolated post-S4/S5 fixture/rehearsal must establish immutable policy/signature/trigger/grant preservation before a Dev migration can be accepted. Do not fill this gap with fabricated policy success evidence.

## 8. Actual SQL acceptance and negative/concurrency matrix

These are future tests, not results. Positive permissions must be exercised as the reviewed **non-sysadmin recovery operator**, not inferred from the current sysadmin inspection. Backup needs its actual source backup rights; new-target restoration needs CREATE DATABASE authority, and verification needs documented DBCC/read/metadata/msdb-history rights. Validate the narrow grants on the isolated instance; no application account receives them. Independent DBA holds elevated setup authority only. The tool itself grants nothing.

| Scenario | Required evidence / refusal boundary |
|---|---|
| Correct permissions and trusted TLS | Same SqlClient/connection builder succeeds with `Encrypt=True;TrustServerCertificate=False`, expected instance/machine, explicit source. Granted server probes return integer 1, not NULL; denied probes refuse without SQL recovery actions |
| Native syntax and multi-file strings | Actual COPY_ONLY backup, named-column HEADERONLY/FILELISTONLY/VERIFYONLY and RESTORE command succeed with all four files, apostrophe in logical name/path and spaces. No acceptance from mock SQL construction alone |
| Source/identity mismatch | Wrong instance, unknown GUID, writable/offline source or changed expected manifest refuses before backup. Use only newly approved synthetic negative sources, never Dev |
| Existing backup/file/database | Prepare separately authorized synthetic collision fixtures with sentinel bytes/rows; tool refuses, before/after sentinel hashes/GUIDs/schema/counts identical. Never use a user's file/database as a collision fixture |
| Wrong/corrupt artifact or set identity | Dedicated sacrificial fixture copy/independent verifier detects checksum/hash/header/binding/family/set mismatch; golden backup remains untouched. Do not forge/edit production signed receipts or create fake success records to reach a branch |
| Missing NTFS/SQL permissions | Dedicated restricted test identity/roots fail closed; no grant escalation or weakening validation. Prepare/revoke only explicitly approved isolated fixture permissions, never the current user's/Dev's grants |
| Simultaneous same-plan backup/restore | Observable overlap, one winner, other refuses via lease/SQL lock/intent/target; exactly one backup set/target, matching winner digest. If operations merely serialize without overlap, contention result is inconclusive, not a pass |
| SQL lock across different Evidence roots | Approved test-only session on isolated master holds the exact application-lock resource; second caller with a different root refuses before native backup/restore. Close only test-owned sessions to release; no KILL/exclusive database mode or cleanup |
| Replay/expiry/changed plan | Expired or altered approved bytes/MAC and second attempt after an intent fail without rewriting the prior result; keep all evidence |
| Disk/SQL interruption or post-restore verification failure | No success receipt/certification, no retry-over-target, no deletion. Preserve partial owned target/files/intent and record sanitized code/operation identity. An ambiguous target without a successful receipt requires engineering/DBA investigation, never a manufactured receipt |
| Data and schema equality | CHECKDB reports no errors; exact source/restored migrations, schema definitions/enabled/trusted constraints/indexes/triggers, all-row keyed digests/counts and critical key/grant/audit/payment relationships match. Independent SELECT checks verify every actual physical MOVE path and unchanged source paths |

No source/target replacement, automatic fixture disposal or negative-case cleanup is permitted. Additional sacrificial copies/collision databases require their **literal names/paths** to be added to a separate approved operation list. A broad prefix is not ownership evidence. Keep the accepted source/backup/target frozen and separate from destructive-corruption test fixtures.

## 9. Definition of success, retained evidence and failure handling

Accept the first **technical six-migration synthetic recovery** only when all required positive and bounded negative cases pass under recorded identities, trusted TLS and reviewed least privileges; current tool defect fixed; source/backup/target concrete identities and all MOVE paths recorded; single-source manifest and original key available; checksum/header/file SHA/HMAC/CHECKDB/schema/data checks pass; no unauthorized existing-resource write or live provider action; measured backup/restore/verification time and peak disk/memory recorded. Do not invent RPO/RTO targets: record measurements, then have the operator set/approve requirements. Technical acceptance is not HSE, production recovery or full application UAT acceptance.

Retain: source/target GUID/family/SQL-reported creation/owner, exact instance/version/certificate public thumbprint, operator principal/permissions evidence, settings/fixture/migration/tool commit hashes, signed plans/intents/receipts/manifest/verification, artifact SHA256 and backup-set identity, exact physical files, collision sentinels/refusal codes, timings and signed GO/NO-GO. Key and credentials stay in their vault; raw records stay in the synthetic DB. Retention/escrow owner must be assigned before execution. Do not schedule automatic jobs after a single test.

On any discrepancy: stop subsequent gates, keep all partial resources and diagnostic codes, close only tool-owned connections normally, compare actual resource identity to the intent, and request bounded investigation/correction. Never delete/recreate, overwrite, force a read-only mode on Dev, silence a failed digest, apply a latest migration to repair it, or use the retired SQL scripts. No cleanup execution is included; even a later `cleanup-plan` document has `DeletionAuthorized=false` and requires a separate DBA change for any removal.

## 10. Separate S4/S5 Dev migration approval gate

P1-B acceptance **does not** approve either Dev migration. That requires another package and explicit approval containing:

1. Fresh read-only Dev identity/history/data/protection/grant baseline and a separately approved recoverable backup of its actual current state; maintenance/job/write coordination is a new, potentially interrupting change, never borrowed from this synthetic test approval.
2. Reviewed S4 `20261108181636_AddInertPtwPolicies` and S5 `20261108192251_AddPtwReadinessFoundation` Up/Down and exact generated SQL hashes. No unconditional latest update, reset or Down deleting evidence.
3. Approved installation rehearsal on a **new isolated copy** with populated inert policy/signature fixtures; immutability/authenticated approval/revocation/tenant boundaries/trusted triggers/zero four-key grants/LEGACY-only configuration verified. Keep the first accepted recovery target unchanged.
4. Actual role/API/browser readiness and LEGACY/feature regression acceptance on that copy, providers and operational AI off; before/after key/account/permit/review/audit/payment comparisons and durable application/QR/key recovery evidence.
5. Only then a specific Dev change window, operator, actual Dev GUID and backup, one-time reviewed migration operation, acceptance/stop/rollback criteria and data-preserving recovery plan. No staged PTW activation/issuer grant/S6/production deployment is authorized by installing inert tables.

## 11. Current blocker register and next safe task

| ID | Current blocker | Required owner/action before execution |
|---|---|---|
| D01 | **Corrected in code; 126/126 tests; diagnostic SELECT semantic check passes** | No grants/guards/TLS weakened. Strict-TLS end-to-end recovery connection remains BLOCKED under E01; see report 21 |
| E01 | **BLOCKED: served self-issued fallback is untrusted and name-mismatched; strict tool fails at all three tested endpoints** | See report 22. PKI/DBA must approve matching SQL certificate/chain/operator trust and either shared-instance maintenance/restart or isolated provisioning. Client-only trust repair is not viable for the current peer. No bypass, change or recovery acceptance authorized |
| E02 | Approved roots/ACLs absent; token not elevated; trusted C:\ ancestor owner needs explicit acknowledgment | Elevated platform operator: provision/check dedicated roots without modifying existing SQL/profile/C:\ ACLs |
| E03 | Recovery key/custodian/vault/escrow not established | Designated recovery operator and key custodian; secure transient injection and protected escrow, no key in chat/repo |
| E04 | Non-admin recovery identity and narrow SQL/NTFS permissions unprovisioned | DBA/OS operator: new identity/SID and scoped rights on approved rehearsal topology; current sysadmin is not least-privilege evidence |
| E05 | **Route C selected as direction only; SAFEPERMITP1B remains uninstalled and execution unapproved** | Package 23: resolve unsupported host servicing, exact media/shared-component impact and lab evidence, PKI/operator/resource/ACL/key approval sheet. No installation, shared-service restart or reboot by inference; existing-instance alternative is not selected |
| E06 | No reviewed retained fixture/provisioner, frozen manifest or actual source/backup/target identities | Engineering/DBA: prepare bounded six-migration/synthetic fixture artifact; obtain G2 approval, then capture actual identities for later separate approvals |
| E07 | Live SQL syntax/permissions/checksums/CHECKDB/MOVE/concurrency/data consistency not yet executed | Authorized operator: gated acceptance on owned synthetic data only; report unexecuted cases honestly |

**Final assessment: NO-GO remains.** D01's bounded code correction/tests/diagnostic validation are complete; hardware/engine capability is plausible, but infrastructure prerequisites are not already satisfied. OS/SQL provisioning and all actual recovery operations remain separately gated. Stop after D01; no G1/G2 or later operation is authorized. This package grants no operational permission and does not change any existing SafePermit feature, account, record or policy.

Primary reference semantics: [HAS_PERMS_BY_NAME server examples](https://learn.microsoft.com/en-us/sql/t-sql/functions/has-perms-by-name-transact-sql), [SQL certificate requirements](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/certificate-requirements), [certificate configuration/restart considerations](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/configure-sql-server-encryption), [new-database restore permissions](https://learn.microsoft.com/en-us/sql/relational-databases/backup-restore/restore-database-general-page). These references explain requirements, not evidence of an unexecuted rehearsal.
