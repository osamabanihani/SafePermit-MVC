# P1-B G1 — isolated SAFEPERMITP1B implementation approval package

2026-11-09, Asia/Amman. User selected **Route C as architecture only**. E01 documentation was verified and committed separately as **`77aa51d`**, on code baseline `df09981`. This package is an operator runbook for a later bounded approval, **not permission to execute it**. No installer, service/certificate/account/grant/configuration change, database creation, backup/restore, migration or cleanup ran in preparing it.

**Decision: architecture is supported; actual G1 provisioning is NO-GO until the approval sheet below is completed. Overall P1-B remains NO-GO.** Same-host named-instance isolation is not a VM/security boundary or a guarantee that Setup leaves shared components unchanged.

References: [P1-B identities and G1/G2 gates, package 20](20-p1-b-recovery-acceptance-approval-package.md), [E01 certificate evidence, report 22](22-p1b-e01-trusted-tls-diagnosis-and-remediation-plan.md), [recovery interface](../../deployment/BACKUP-RESTORE.md), [master roadmap](16-master-development-and-production-roadmap.md).

## 1. Compatibility, fresh preflight and concrete blockers

Microsoft supports concurrent default/named Database Engine instances. SQL Server **2025 Standard Developer**, like Enterprise Developer, is licensed for development/test only and supports the proposed named-instance installation; this is not a production-license approval. The Windows 11 Professional edition is listed as compatible with the Developer installation. Separate instances have distinct SQL services/data/registry settings, but Browser, VSS Writer, setup support files and some client/runtime components are shared. See sources S1–S4 below.

Fresh **read-only** Windows/media inventory (approximately 15:00–15:05 local):

| Item | Actual observation | Gate implication |
|---|---|---|
| Host | `DESKTOP-6IRNJ0B`, x64 Windows 11 Pro build 22621 (22H2) | Product compatibility does not imply supported OS servicing. **22H2 Pro has ended support** (S5); security/platform owner must resolve this before provisioning |
| Memory / CPU | 63.84 GiB total, 36.01 GiB available at sample; 16 logical processors | Proposed tiny rehearsal fits sampled capacity, not a reservation or tested load limit |
| Storage | C: NTFS, 376.92 GiB free at sample | Reserve proposed budget; recheck immediately before execution |
| .NET Framework | 4.8 (`Release=533320`) | Above SQL 2025's 4.7.2 minimum; no framework update requested |
| Common reboot flags | CBS RebootPending=false; WindowsUpdate RebootRequired=false; PendingFileRenameOperations absent | No pending reboot found in these three probes; not a comprehensive Setup/driver/OS health verdict |
| Existing service | `MSSQLSERVER` Running, PID 7944, Automatic | Protected; no stop/start/configuration permitted by this package |
| Shared services | SQLBrowser Stopped/Disabled; SQLWriter Running/Automatic, PID 4796 | Do not start Browser or restart/update Writer |
| Shared Writer binary | `C:\Program Files\Microsoft SQL Server\90\Shared\sqlwriter.exe`, file version `2025.0170.4025.03` | **Newer than candidate media**: do not downgrade/replace/repair it or infer no shared impact |
| New instance/service | No SAFEPERMITP1B registry mapping, engine service or Agent service found | Reserve; any later collision means stop, never adopt/repair an existing instance |
| Port | 15433 not listening; 1433 remains owned by PID 7944 | No fixed-port collision at sample; reservation/excluded port ranges still need elevated review |
| Paths / operator | Both proposed roots absent; `DESKTOP-6IRNJ0B\SafePermitRecoveryOp` not resolved | Creation requires explicit future OS approval; no account/SID guessed |
| Existing databases | Last SELECT-only E01 observation: **29 user databases**, Dev ONLINE/READ_WRITE | No fresh application row read here. DBA must capture a new metadata baseline before any authorized installation; independent clients may continue to write |

**Existing candidate media, found without running it:** `C:\SQL2025\StdDev_ENU\SETUP.EXE`, product version **17.0.1000.7**, `MEDIAINFO.XML` baseline **17.0.1000.7**, layout Full. Setup executable SHA-256:

```text
C6C6015EA6B419518EB8B3D595D652C520FD8EFBA193F0C69431C6D61B9EBC5F
```

This identifies one executable, **not trust/approval of all payloads**. Authenticode/provenance, full payload manifest, accepted patch level and shared-component impact are not yet approved. Do not download, upgrade, patch, repair, remove or run even Setup discovery/rules on the shared host under the present authorization. Setup preparatory phases can write support files before the final Install button. Do not use the media's existing `SqlServerInstallConfig.ini`: its whitelisted fields include Automatic SQL startup and instant file initialization=True, whereas this package requires Manual/False; other identity/path fields were not printed. Never copy an old setup configuration or product keys into Git.

### Must close before an execution approval can be issued

1. Platform/security owner chooses a supported/serviced host plan. Updating this Windows host entails a separate potentially rebooting maintenance change; it is **not included**. A time-limited synthetic-only exception, if organizational policy permits, must be explicitly signed by that authority; this document does not accept that risk. A VM/other host alternative changes the approved machine/endpoint/resource boundary and requires an amended package, not an automatic fallback.
2. Freeze authenticated installation media and payload hashes, edition/license and patch decision. Assess exact existing shared-component versions, especially Writer 17.0.4025.3 versus RTM media. No shared upgrade/downgrade/repair/restart is pre-approved. Rehearse that exact installer on a **separately approved disposable lab/VM** with equivalent component versions before same-host installation; no such lab was created/run here. If the shared changes cannot be excluded, same-host G1 stays blocked or needs a separately bounded shared-maintenance approval.
3. Supply approved SQL TLS leaf/chain fingerprints and PKI/renewal owner; none currently supplied. Existing fallback/localhost development certificates are not approved replacements.
4. Name the Windows administrator, new-instance DBA, recovery operator/account custodian and independent recovery-key/escrow custodian; approve exact new ACLs/login/metadata grants and their recorded actual SIDs. None were created/granted here.

## 2. Frozen target and installation/resource boundaries

| Field | Proposed exact value |
|---|---|
| Host / instance / instance ID | `DESKTOP-6IRNJ0B` / `SAFEPERMITP1B` / `SAFEPERMITP1B` |
| Expected observed SQL identity | `DESKTOP-6IRNJ0B\SAFEPERMITP1B`; MachineName=`DESKTOP-6IRNJ0B`, InstanceName=`SAFEPERMITP1B`, major 17 |
| Only recovery endpoint | **`tcp:localhost,15433`**, explicit port, Windows integrated authentication; no fallback to 1433/default/named-pipe/Browser discovery |
| Engine service / virtual identity | `MSSQL$SAFEPERMITP1B` / `NT SERVICE\MSSQL$SAFEPERMITP1B` |
| Service SID | Proposed deterministic `S-1-5-80-247527835-709297160-2939567175-1016439835-4294063442`, obtained using read-only `sc showsid`; verify real service binding after installation, not proof it exists |
| Bootstrap SQL DBA | Proposed existing Windows identity `DESKTOP-6IRNJ0B\user` **on the new instance only**, subject to named-operator approval. Never the recovery operator or an entire Administrators group by convenience |
| Authentication / features | Windows-only; **SQLEngine only**. No Mixed Mode/password/PID in report, replication, Full Text, SSAS/SSIS, ML, PolyBase, FILESTREAM, Azure extension/Arc, external runtimes or application deployment |
| Startup | New engine **Manual**; new SQL Agent Disabled; Browser remains Stopped/Disabled; existing service startup unchanged |
| Engine memory | min=0 MB, max=**2048 MB** on new instance only; not a total process cap. Reserve up to 4 GiB for engine + overhead; stop on sustained new-process working set >4 GiB or host available memory <8 GiB |
| CPU / parallelism | MAXDOP=**2**; no host affinity/global scheduler change. This is not a hard CPU quota. Pause setup/testing for sustained host CPU >80% for 60 seconds or protected-app degradation; a hard cap requires a separately approved VM/resource design |
| Tempdb | 1 data file 64 MB + log 64 MB, 64 MB fixed growth; separate new TempDB directory. No global/default-instance tempdb change |
| Space budget | At least **20 GiB free** on C: before start: planning allowance 10 GiB setup/binaries/system DB/temp/evidence + 2 GiB retained tiny fixture/rehearsal, with >=8 GiB free safety floor throughout. Stop below floor; no automatic deletion/shrink to recover space |
| Instance files | `C:\SafePermit-P1B-SQL\` only for new instance binaries/data/log/temp/default-backup paths; shared Setup/Windows logs are separately inventoried exceptions, **not blanket write permission** |
| Rehearsal files | `C:\SafePermit-Recovery-P1B-20261109\` as section 5; no existing SQL DATA/backup/profile/repository directory reused |
| Network | New instance initially TCP disabled during setup. Before enabling, configure new-instance loopback only: 127.0.0.1 and ::1, static port 15433; dynamic ports empty; ListenAll=No, disable all non-loopback IP entries. Resolve actual new IPn/address mappings, never assume IP1/IP2. Named Pipes disabled. No inbound LAN/firewall allow rule |
| TLS settings | Bind only approved leaf to new instance; retain tool `Encrypt=True;TrustServerCertificate=False`; no pinning/callback/name override. No ForceStrictEncryption experiment; no default-instance certificate/flags changed |
| G1 final database inventory | Only new instance's installer-created **master/model/msdb/tempdb**, zero user databases. Their creation is inherent in a future explicitly approved installation, not authorization to create a fixture now |

The setup process inherently has elevated host access; a parameter list cannot sandbox it. The operator must verify impacts in the lab/manifest. Manual startup reduces persistence after reboot; setup itself starts the new engine. A permitted future restart is **only** the new engine when TLS/TCP settings are ready. Fail on any listener at `0.0.0.0`, `::` or a non-loopback address on 15433; do not compensate by broadening firewall access. Local-host users remain a threat boundary; other SQL instances must not gain ACLs on these roots.

### Reviewed Setup parameter sheet (NOT RUN; not a standalone install command)

The Windows operator must use a **new** protected configuration, exact reviewed media above (or a newly approved manifest), and attended Setup after the execution gate. The following are literal parameter/value requirements, not permission to invoke setup:

```ini
[OPTIONS]
ACTION="Install"
FEATURES=SQLEngine
INSTANCENAME="SAFEPERMITP1B"
INSTANCEID="SAFEPERMITP1B"
INSTANCEDIR="C:\SafePermit-P1B-SQL\Instance"
INSTALLSQLDATADIR="C:\SafePermit-P1B-SQL\System"
SQLUSERDBDIR="C:\SafePermit-P1B-SQL\DefaultData"
SQLUSERDBLOGDIR="C:\SafePermit-P1B-SQL\DefaultLog"
SQLBACKUPDIR="C:\SafePermit-P1B-SQL\DefaultBackup"
SQLTEMPDBDIR="C:\SafePermit-P1B-SQL\TempDB"
SQLTEMPDBLOGDIR="C:\SafePermit-P1B-SQL\TempDB"
SQLTEMPDBFILECOUNT=1
SQLTEMPDBFILESIZE=64
SQLTEMPDBFILEGROWTH=64
SQLTEMPDBLOGFILESIZE=64
SQLTEMPDBLOGFILEGROWTH=64
SQLSVCACCOUNT="NT Service\MSSQL$SAFEPERMITP1B"
SQLSVCSTARTUPTYPE="Manual"
AGTSVCSTARTUPTYPE="Disabled"
SQLSYSADMINACCOUNTS="DESKTOP-6IRNJ0B\user"
SQLMINMEMORY=0
SQLMAXMEMORY=2048
SQLMAXDOP=2
SQLSVCINSTANTFILEINIT="False"
FILESTREAMLEVEL=0
TCPENABLED=0
NPENABLED=0
UpdateEnabled="False"
USEMICROSOFTUPDATE="False"
```

Leave SECURITYMODE/SAPWD out for Windows-only authentication. Confirm **Standard Developer** in the actual edition selector, accepted license and supported parameter semantics for the frozen media; no fabricated product key or silent license acceptance here. Do not select Upgrade/Repair/Patch, an existing instance, rule-skip switches, automatic-update downloads or global shared-feature destinations. Disabling update downloads is not patch acceptance; an approved compatible servicing baseline is still required. No unreviewed default may replace a missing mandatory value. Do not use `/Q` or `/QS` for the first run; neither supplies the required operator checkpoints. Record the final Setup summary/config/hash, with secrets absent, before allowing the approved instance phase to proceed.

## 3. TLS certificate order and acceptance

PKI must supply/approve a **dedicated SQL certificate**, not the default instance's fallback leaf:

- Subject `CN=DESKTOP-6IRNJ0B`; DNS SANs **`localhost` and `DESKTOP-6IRNJ0B`**. Certificate names do not contain `tcp:`, instance suffixes or ports. A later FQDN/IP/alias needs separate SAN/endpoint review, not a client name override.
- Explicit Server Authentication EKU `1.3.6.1.5.5.7.3.1`, RSA >=2048 (propose 3072), SHA-256 signature, SQL-supported key provider/`AT_KEYEXCHANGE` and reviewed key usage. Propose a 12-month validity starting before install, with rotation ticket at 60 days remaining and escalation at 30; actual dates/PKI rules must be accepted before issue.
- Issuer: an existing **approved enterprise/private CA** if available; otherwise PKI must submit a separate CA/trust design. No enterprise CA is known to exist here and no new root creation is authorized by Route C selection. Record exact leaf/root/intermediate public SHA-256 and provenance, trust scope, chain/revocation validation and issuance/renewal owner.
- New leaf/private key in LocalMachine\My, non-exportable where supported by approved key handling. Private-key Read only for new service virtual identity and approved SYSTEM/admin custodians. Neither recovery operator nor Web/application identity receives private-key access. Do not read/export a private key to verify permissions: use metadata/ACL checks by PKI operator.
- Root/intermediates: prefer the dedicated recovery operator's CurrentUser\Root/CA trust stores and the separately approved DBA context, avoiding machine-wide trust expansion when adequate. If LocalMachine trust is required by deployment, that wider host effect is a separate exact-fingerprint approval. **Never** import leaf into Root, repurpose development certs or change existing trust entries.
- Bind via SQL Server Configuration Manager **only Protocols for SAFEPERMITP1B**, verify thumbprint/port/service name a second time, then start/restart only `MSSQL$SAFEPERMITP1B`. The existing service certificate and PID/start time must be unchanged.
- Acceptance uses the actual recovery public SqlDatabase constructor/Identity call under the approved operator, followed by guarded metadata SELECTs; not a collector/sqlcmd `-C` success. Inspect served fingerprint, name/chain/validity and revocation separately. `Encrypt=True` means Mandatory encryption plus validation, not a claim to test TDS 8 `Encrypt=Strict`.

No PKI material/fingerprints are filled by assumption. Missing leaf/issuer approval is a hard execution blocker, not a reason to set TrustServerCertificate=true.

## 4. Recovery operator: staged least privilege, no sysadmin

Proposed OS identity: **`DESKTOP-6IRNJ0B\SafePermitRecoveryOp`**, new standard local account. Windows admin creates it only after explicit approval, using OS-managed secure credential input/custody, not chat, command-line passwords, setup INI or Git. No Administrators, Backup Operators, service-control, impersonation, interactive remote access or application identity membership. Use a local interactive process for first supervised acceptance; no unattended service/scheduled task yet. Record actual SID and effective groups; an existing identity with that name is a collision, not automatically reused.

| Stage | SQL authority on **SAFEPERMITP1B only** | Explicit exclusions |
|---|---|---|
| G1 infrastructure read-only acceptance | Dedicated Windows login, CONNECT SQL, `VIEW ANY DEFINITION`, `VIEW ANY DATABASE`; ability to connect to master for existing Identity/catalogue SELECTs | No sysadmin, CONTROL SERVER, ALTER ANY LOGIN, securityadmin, serveradmin, dbcreator or CREATE ANY DATABASE; zero user DBs |
| Later G2 source capture, only after separate fixture approval | Source-specific CONNECT, SELECT and VIEW DEFINITION, with complete metadata; no masked/RLS/encrypted/invisible fixture | No source DML/schema/ownership change by operator; DBA freezes synthetic source READ_ONLY after approved setup; never Dev |
| Later actual backup and metadata/restore phase | Source `BACKUP DATABASE`; time-bounded **CREATE ANY DATABASE** or DBA-reviewed equivalent on the dedicated empty rehearsal instance; master CONNECT; msdb CONNECT + SELECT on only `dbo.restorehistory` and `dbo.backupset` | No sysadmin/dbcreator/CONTROL SERVER. SQL's create permission is instance-wide and not restricted to a name prefix; isolation + change approval/tool guards mitigate, not SQL-enforced prefix security |
| Later verification | Target ownership or documented `db_owner` requirement for CHECKDB plus read/definition visibility, limited to receipt-bound synthetic target | No REPAIR options, no source db_owner for convenience, no existing-database restore/overwrite. Retain all targets |

**Why separate stages:** tool Backup calls HEADERONLY/FILELISTONLY/VERIFYONLY, which themselves need database-creation authority (S7), so backup acceptance is not satisfied by BACKUP DATABASE alone. CHECKDB requires sysadmin or db_owner (S8). A least-privilege operator cannot be promised all recovery stages with only metadata grants.

G2 must prove the non-sysadmin restore ownership/CHECKDB path on controlled synthetic data. If restored owner is not the operator, stop and obtain a bounded DBA target-ownership solution; do not grant sysadmin or add/change database roles after freezing the expected manifest just to pass. The tool fingerprints database principals/permissions/roles (`SqlDatabase.cs` SchemaQueries), so grant drift can correctly fail comparison. Ownership (`dbo` principal excluded from that principal query) still needs a deliberate audit/design decision. No new permission logic or ownership change is implemented in G1. No grants/logins on MSSQLSERVER, no application connection-string change, and no `guest`/cross-instance access workaround. Post-G1 elevated recovery grants remain absent; later removal/revocation requires its approved closure plan, not automatic cleanup here.

G1 negative acceptance (future SELECTs only): IS_SRVROLEMEMBER('sysadmin')=0; CONTROL SERVER/CREATE ANY DATABASE/ALTER ANY LOGIN checks=0, while the two D01 probes return integer 1; unknown/NULL means stop. Review inherited/effective grants, not just explicit entries. The existing-instance DBA must also check that the new standard account's actual groups do not inherit access/privileges on MSSQLSERVER through an existing broad Windows-group login. If they do, stop for a separate security decision; do not silently add a DENY or change an existing login/group. Sysadmin/bootstrap tests do not substitute for operator acceptance. Do not attempt a destructive statement to prove a denial.

## 5. Directories, NTFS, keys and separation

Reserve **new** roots, fail on pre-existence/reparse/unknown owner/writer. No share/UNC/subst/reparse path and no modification of existing SQL directories or C:\ ACL/owner. Protect new roots against broad inherited write/delete/owner-change entries; retain SYSTEM/Admin manageability. Effective access must be checked under each actual identity.

```text
C:\SafePermit-P1B-SQL\
  Instance\  System\  DefaultData\  DefaultLog\  DefaultBackup\  TempDB\
C:\SafePermit-Recovery-P1B-20261109\
  SourceData\  SourceLog\  Backup\  Restore Data O'Brien\  RestoreLog\  Evidence\
  OperatorConfig\  ProvisioningEvidence\
```

| New path scope | SYSTEM / Administrators | New SQL service | Recovery operator |
|---|---|---|---|
| Instance/system/temp/default engine directories | Full, protected | Engine's required instance-specific access; DBA validates setup ACLs | No write; only the inspection/traverse explicitly needed |
| SourceData / SourceLog / Backup / Restore Data O'Brien / RestoreLog | Full, protected | Modify incl. files/subdirectories | Read/list/traverse/ReadPermissions, no create/delete/write/ACL change |
| Evidence (signed recovery records/lease) | Full, protected | No write | Modify for create-new documents/intents/lock; not permission to overwrite artifacts |
| OperatorConfig | Full, protected | No access needed | Read only to finalized settings; no secret values stored |
| ProvisioningEvidence | Full, protected | No write | Read redacted approvals/inventory; installer evidence written by Windows operator |

Owner proposed SYSTEM or Administrators, never Everyone/Users/operator group by accident. Explicit NTFS allowlist for `LocalFiles` is SYSTEM (`S-1-5-18`), Administrators (`S-1-5-32-544`), verified new service SID, verified operator SID and the existing trusted C:\ ancestor owner **only if verified**. Prior observed TrustedInstaller SID: `S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464`. This is acknowledgment of existing ancestor ownership, **not a new ACE**. Unknown ancestor rights/owners mean stop; do not add every observed SID or change C:\ to force validation. Other SQL service SIDs receive no rehearsal-root access. Tool settings/ACL preflight must pass the real `LocalFiles.Validate` without creating a lease or invoking Engine; the current CLI capture/plan commands are not pure G1 diagnostics (they write a lease/use SQL app locks).

Recovery-key custody is an E03 sign-off: choose actual vault/product, named primary custodian and independent escrow/recovery custodian, retention covering all signed documents and retained backups, secure audit and retrieval drill. Only after approval, generate random **32 bytes** and base64-encode for process-only `SAFEPERMIT_RECOVERY_KEY`; never reuse TLS, Stripe, app DataProtection/QR keys or user passwords. Record key ID/escrow receipt, not value. OS keystore/vault choice is still unresolved; no magic absent product is assumed. Key injection is needed later for tool Engine commands, not for G1 TLS/metadata SELECTs. No key was generated here. Recovery files are synthetic-only until at-rest/off-host protection and real-data handling are separately approved.

The retained multi-file synthetic source name/logical names/paths remain those in package 20, but **G1 does not create its files/database or source config**. Do not create a usable recovery settings file with SourceDatabase=Dev or an existing DB as a temporary placeholder. Stop G1 with an infrastructure evidence record, not a runnable backup command.

## 6. Ordered operator actions and required approvals

Each row needs its evidence signed before advancing. Every action below is **future, NOT EXECUTED**. No row bundles G2, backup/restore or Dev migration permission.

| Step | Exact operator operation | Approval / boundary / stop |
|---|---|---|
| G1-00 | Data owner records current default-instance identity, service PID/startup/settings/shared binary versions, 29 DB identities/status including Dev GUID; platform records host/ACL/cert/trust/port baseline without row exports | Windows read access + DBA SELECT; if user activity changes inventory, reconcile before install rather than overwrite baseline or stop apps |
| G1-01 | Security/platform resolves 22H2 servicing and authenticates full media/build manifest; compare Writer/Browser/client/support components; exact-media rehearsal on separately approved disposable lab | No actual host Setup/rules until host/media/lab evidence accepted. Any unsupported prerequisite/update/reboot/shared-component change outside allowlist blocks |
| G1-02 | Change owner signs the filled approval sheet in section 9; reserve instance/15433/new roots/resource budget; check excluded ports, collisions, ancestor ACLs and duplicate provisioning | One operator/change lease in change management; competing operator or resource collision => stop. No deletion/reuse |
| G1-03 | Elevated Windows admin creates only the new standard operator account and protected roots/ACLs; PKI securely stages/imports approved leaf/CA trust with exact fingerprints; service-key ACL is finalized in G1-06 after the new service identity exists and is verified | Separate account, NTFS, key/trust approvals; no existing C:\/SQL/profile ACL changes. No broad remote access or passwords in logs |
| G1-04 | Elevated installer executes reviewed **new named SQLEngine installation only** using section 2 fields, attended checkpoints and signed payload; validates each planned path/identity | Explicit install/license/admin approval. No Upgrade/Repair/patch/new shared features. Stop before any unapproved shared action or reboot; Setup is not a sandbox |
| G1-05 | DBA verifies actual new identity/paths/system DBs/edition/version; new-instance min/max memory, MAXDOP/tempdb settings; confirms Agent disabled and no application/seed/user DB/job | May use local bootstrap transport only to configure the **new** SQL, never call it trusted TCP acceptance. No resource setting on existing instance |
| G1-06 | Windows/PKI operator configures loopback/static 15433 and exact approved leaf in new-instance Configuration Manager, verifies IPn mappings and key ACLs; starts/restarts **new engine only** | Explicit new-service restart permission. Existing PID/start time/1433/config/trust baseline must not change; restart prompt naming MSSQLSERVER => stop |
| G1-07 | New-instance DBA creates only the Windows recovery login and G1 metadata grants in section 4 | Explicit G1 login/grant approval; real operator remains non-sysadmin; no CREATE ANY DATABASE/backup/source/target rights yet |
| G1-08 | Operator performs strict recovery-provider Identity + guarded metadata SELECTs; PKI inspects peer/chain/revocation and effective operator-context trust; Windows checks loopback listeners/resources/NTFS | No trust bypass and no CLI Engine/capture/plan/app lock. SQL identity mismatch/NULL/denied/error/collision => fail closed. Public data and categories only |
| G1-09 | Independent reviewer compares protected-instance metadata/service/shared component baseline, confirms zero new user DBs and no Web config change; signs actual G1 evidence | A test connection/log does not prove row immutability of independent clients. Unexplained protected drift => incident/NO-GO; no automatic restore/undo |
| STOP | Retain installed new infrastructure and evidence under custody; request G2 fixture approval separately | No cleanup/uninstall/fixture/backup/restore/Dev migration follows automatically |

During G1, service-account creation/SQL system DB creation are Setup-inherent **new-instance** effects requiring the future install approval. Bootstrap sysadmin is a separate DBA identity, never the recovery operator. SQL login/grant/account creation still needs explicit scope even after an installer is approved.

## 7. Installer risk and stop matrix

| Trigger | Required disposition |
|---|---|
| New-instance supported with same shared versions and approved exact file changes | Eligible for signed execution approval only after remaining G1 inputs are filled; not automatically run |
| Existing Browser, VSS Writer, ODBC/OLE DB drivers, VC++/.NET or Setup support replacement/repair/upgrade/downgrade | Stop before execution; enumerate exact packages/files/services and impact for a **separate** shared-component approval. RTM versus newer Writer is unresolved, not a license to downgrade |
| Service stop prompt for default instance/Writer, host reboot, pending prerequisite servicing | Stop; do not suppress checks, reboot or stop those services. New-instance direction approval does not cover maintenance |
| Exit 3010/reboot-required | Installation is NOT accepted; preserve logs/state, do not reboot; request new decision |
| Exit 1641/reboot initiated, unexpected shared service interruption | Treat as boundary breach/incident, not successful rollback; notify owner, retain evidence, no automatic compensating changes |
| Partial install/nonzero exit | No re-run/Repair/Uninstall; capture sanitized status, inventory new owned resources and stop |
| New TCP listens beyond loopback / missing trusted cert | No recovery or application connections; approved new-service containment only, then investigate |
| Disk/memory/CPU thresholds or protected app performance incident | Stop starting further work; contain only approved new service; retain evidence and re-budget |
| PKI/NTFS/identity collision or unknown/revoked/expired/unavailable validation | Refuse; do not widen trusts/rights or silently rename a target |

## 8. Stop/rollback plan and honest test boundary

The **default rollback is stop-and-retain**, not automatic uninstall. It is the only rollback that can be proposed now without inventing tested installer reversibility or touching shared components:

1. Before any change: refuse/cancel before launching Setup; existing infrastructure untouched.
2. During/after partial setup: cancel only at a supported safe installer checkpoint; do not kill msiexec/SQL or interrupt a Windows Installer transaction. Preserve setup status, logs and actual owned-resource inventory. Never automatically rerun, repair or uninstall.
3. If a newly created instance is running in an unsafe state, a future execution approval may pre-authorize stopping **only** `MSSQL$SAFEPERMITP1B`, after confirming its mapped instance ID/service SID/path/PID belong to this change. Unknown identity => no stop. A service stop is not a SQL-data rollback. Retain system DBs, instance, account, certificate, paths and artifacts.
4. If host/default-instance/shared component changed unexpectedly: incident and owner review, **no guessed registry/DLL/trust/ACL reversal**, no default-instance restart/reboot/database restore to force baseline. No claim of zero downtime or tested restoration of shared binaries.
5. Optional eventual deprovisioning is a separate reviewed uninstall/removal change with exact owned instance/certificate/account/root/shared-file dependencies and current records. No removal command is included. Never uninstall a shared feature or delete a rehearsal automatically.

Offline stop/containment decision rehearsal is recorded in section 10: mocked evidence only, **no installer, service, SQL or real rollback was executed**. Actual installation/rollback is untested and must be rehearsed with the approved media in a disposable equivalent lab before shared-host provisioning. If a proven full rollback is mandatory, same-host G1 remains NO-GO until that evidence exists; this package does not mislabel a paper drill as real rollback acceptance.

## 9. Approval sheet and concise GO / NO-GO

Change identifier and execution window: **UNASSIGNED**. Architecture Route C: **selected by user**. Execution: **NOT APPROVED**. Fill/attach all rows; a placeholder or conditional assumption is NO-GO.

- [ ] Windows/platform authority: named elevated operator; host servicing/22H2 decision; no existing restart/reboot; exact approved media/payload hashes/provenance/edition/patch and equivalent-lab/shared-component evidence.
- [ ] Change/data owner: protected-instance identity/status/shared-resource baseline, current users' impact assessment, reserved instance/port/paths and section 2 resource/stop thresholds; single operator/approval window.
- [ ] PKI authority: actual leaf/root/intermediate fingerprints/SAN/EKU/validity/key provider; authenticated issuer; scoped trust additions; service key-read ACL; revocation/renewal named owners and rollback inventory.
- [ ] Windows account/NTFS authority: only the new standard operator, verified actual SID/groups, new roots and reviewed protected ACLs, ancestor acknowledgment without changing C:\; no old SQL/profile/account changes.
- [ ] New-instance DBA: bootstrap identity separately approved; Windows-only/SQLEngine/Manual/Agent Disabled; memory/tempdb/MAXDOP; G1 metadata-only login grants, zero elevated recovery privileges and zero user DBs.
- [ ] Recovery-key custodian + independent escrow custodian: actual vault/retrieval/retention audit plan approved; key may remain sealed until later tool use; no plaintext key in report/config/repository.
- [ ] New-service-only restart/containment approved by instance owner with identity checks; partial failures retained; no automatic repair/uninstall/cleanup.
- [ ] G1 acceptance evidence template: actual strict operator TLS/identity/metadata results and public cert identity, resource/listener/ACL checks, effective negative permissions, unchanged protected-instance configuration, no app/provider action.

**GO to request a bounded G1 execution** only when every row is filled/signed and the fresh preflight is unchanged. **G1 accepted** only after the later authorized actions and real checks pass. **Overall P1-B remains NO-GO** even then until separately authorized G2 synthetic fixture and actual backup/restore/verification evidence, least-privilege elevated stages and all remaining E02–E07 gates are completed. E01 default-instance failure is not repaired by Route C: the accepted TLS evidence, if achieved, applies only to the new approved endpoint. S4/S5 Dev migrations remain a separate approval.

## 10. Planning verification record

E01 commit `77aa51d` was made with only its two expected documentation files; Git was clean immediately afterward. G1 adds only this document plus the selected-route cross-reference/register in package 20. No application/recovery source or operational configuration was changed. Local links and whitespace pass; the embedded Setup fields were parsed offline for named-instance/feature/path/resource/identity restrictions.

**Executed offline planning checks: 20 passed, 0 failed.** These exercise a decision model of this runbook, not an implemented provisioning guard. Cases: eligible preconditions; missing execution authorization; instance, port or path collision; unknown media; unsupported host; pending reboot; shared-component impact; missing PKI; bad ACLs; insufficient resources; partial setup exit 1603; reboot-required 3010; reboot-initiated 1641; protected-instance drift; exposed but verified-owned new service; substituted default service identity; unverified new-service ownership; missing containment authority. Every modeled stop action is restricted to the verified new service; wrong identity returns an incident with no stop action. No model executes a command or deletes/reverts anything.

Reproducible local planning checker: `%TEMP%\SafePermit-G1-Approval-Review-20261109.py`; result `%TEMP%\SafePermit-G1-Planning-Verification-20261109.json`. The checker also validates the document's Setup fields and local Markdown links. It is not shipped as an operational installer/rollback script. **Not executed/accepted:** real installer behavior, cancellation/rollback, shared-component preservation under Setup, actual certificate/grant/ACL setup, limited-user TLS or backup/restore. Recovery backend tests were not rerun for a documentation-only change and no database-writing harness ran. The separately approved equivalent-media lab rehearsal remains a hard prerequisite; the offline result cannot clear it.

## 11. SafePermit development that can proceed independently

P2-A is already implemented (`75329b6`); do not recreate its panel. Recommended next **separately scoped application ticket** is **P7-A: LEGACY Worker/Supervisor journey clarity and accessibility acceptance**, using the existing panel/status/allowed-action contracts: assignments → separate worker permit → save/recover → review/correction/rejection → awaiting activation → active/stopped → completion report. Improve existing labels, contextual next-step links, keyboard/focus, mobile/RTL and truthful loading/empty/error states without changing safety predicates, roles, lifecycle or database schema. Demonstrate EN/AR and both themes with mocked/synthetic browser data; no Dev reset or provider call.

Other independent lanes after their own implementation approval:

- P3/D2: qualified HSE review of the six-category matrix and evidence/UX contract; no enforcement, thresholds, gas limits, issue/start privileges or S6/D3 activation.
- P7/P9: role-route/asset/status-fallback/403/409/503 regression, accessibility/touchscreen review, static security/documentation alignment and pure unit/browser tests. SQL-writing fixtures or new disposable infrastructure require their own approval; do not run them against Dev to bypass the recovery block.
- P8: local fake/simulation contract tests for Zoom/SMTP/Stripe/billing/subscriptions and safe QR expiry/tamper behavior, preserving LOTO/SIMOPS/Stop Work/reports/audit/Owner boundaries. No sandbox/live provider calls by inference; operational AI stays off.
- P9/10 planning: versioned acceptance/CI/security/monitoring/backup requirements without provisioning or deployment. CI SQL environments are not created under this package.

Blocked: Dev migrations, actual recovery/production readiness claims, staging provisioning, operational issuer/start/revalidation/extension/handover policy, HSE decisions replaced by code, external activation and payment/email/Zoom/AI actions. Recovery NO-GO is not a reason to freeze harmless UI/contract/QA work, and that work is not permission to bypass release recovery gates.

## Sources (primary Microsoft documentation, checked 2026-11-09)

- S1: [Named-instance support and separation](https://learn.microsoft.com/en-us/sql/sql-server/install/instance-configuration?view=sql-server-ver17).
- S2: [SQL Server 2025 Standard/Enterprise Developer licensing and features](https://learn.microsoft.com/en-us/sql/sql-server/editions-and-components-of-sql-server-2025?view=sql-server-ver17).
- S3: [SQL 2025 Windows/hardware prerequisites and setup-installed dependencies](https://learn.microsoft.com/en-us/sql/sql-server/install/hardware-and-software-requirements-for-installing-sql-server-2025?view=sql-server-ver17).
- S4: [Instance-specific versus shared components](https://learn.microsoft.com/en-us/sql/sql-server/install/work-with-multiple-versions-and-instances-of-sql-server?view=sql-server-ver17), [Setup features/parameters](https://learn.microsoft.com/en-us/sql/database-engine/install-windows/install-sql-server-from-the-command-prompt?view=sql-server-ver17).
- S5: [Windows 11 Home/Pro release support lifecycle](https://learn.microsoft.com/en-us/lifecycle/products/windows-11-home-and-pro).
- S6: [SQL certificate requirements](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/certificate-requirements?view=sql-server-ver17), [binding/service restart](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/configure-sql-server-encryption?view=sql-server-ver17).
- S7: [RESTORE permissions](https://learn.microsoft.com/en-us/sql/t-sql/statements/restore-statements-transact-sql?view=sql-server-ver17), [backup-header/device metadata permission](https://learn.microsoft.com/en-us/sql/t-sql/statements/restore-statements-for-restoring-recovering-and-managing-backups-transact-sql?view=sql-server-ver17).
- S8: [CHECKDB permissions](https://learn.microsoft.com/en-us/sql/t-sql/database-console-commands/dbcc-checkdb-transact-sql?view=sql-server-ver17).

These sources establish supported capabilities, not that the candidate media, this OS, certificate, account or installer impact has passed the execution gate.
