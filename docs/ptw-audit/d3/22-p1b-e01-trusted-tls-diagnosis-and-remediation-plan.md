# P1-B E01 — trusted TLS diagnosis and bounded remediation proposal

Date: 2026-11-09, Asia/Amman; inspection around 14:54–15:00 local time. Code baseline: `df09981`. Read with [approval package 20](20-p1-b-recovery-acceptance-approval-package.md) and [D01 report 21](21-p1b-d01-permission-probe-correction.md).

**Verdict: E01 BLOCKED; overall P1-B NO-GO. Diagnosis complete; remediation not executed or authorized.** A trust-store-only repair of the certificate currently presented is not an acceptable solution. No certificate installation, SQL configuration, restart, database change or recovery operation was performed.

## 1. Verified root cause

The existing SQL listener presents **`CN=SSL_Self_Signed_Fallback`**, a self-issued fallback certificate. Windows cannot build a trusted chain to it. Its identity also fails to match either `localhost` or `DESKTOP-6IRNJ0B`: no SAN extension exists and its sole CN is neither endpoint. Consequently importing a CA alone would not fix both problems: the presented certificate has no external issuing CA and the names would still be wrong.

The immediate error actually emitted by recovery SqlClient is **untrusted certificate chain**, not a separately emitted hostname error. The name mismatch is independently established from the captured certificate fields; do not claim that SqlClient continued past the chain failure to report it. The certificate is currently within its validity period; expiration is not the observed cause. There is no evidence of a cipher/protocol negotiation failure in the diagnostic capture.

Empty explicit certificate binding, the observed fallback name, self-issued chain and validity beginning approximately at the engine's latest startup are consistent with SQL Server's generated startup fallback. The startup ERRORLOG message could not be read with this Windows token, so that log message is **unverified**, not fabricated evidence.

## 2. Evidence and collection boundaries

### Actual listener certificate (public material only)

| Property | Observed value |
|---|---|
| TCP endpoints sampled | `localhost:1433`, `DESKTOP-6IRNJ0B:1433` |
| Listener ownership | Both IPv4/IPv6 port 1433 listeners belong to PID 7944, `sqlservr`; `MSSQLSERVER` is Running with the same PID |
| Service identity | `NT Service\MSSQLSERVER` |
| Subject / issuer | Both `CN=SSL_Self_Signed_Fallback` |
| SHA-256 of DER | `7d330fe6eea084e3ad593d47d989704fc8aaeef0e1970aa30bb0c758a1075874` |
| SHA-1 thumbprint (identifier, not algorithm recommendation) | `6DF6E18131ACF6A04FCFA6BA4AB4E23A5D363B73` |
| Presented chain | One certificate, identical DER at both endpoints |
| Validity UTC | 2026-11-09 06:52:40 through 2056-11-09 06:52:40 |
| Public key / signature | RSA 3072 bits; SHA256-RSA |
| SAN | Absent |
| EKU / key usage / basic constraints | Absent: the parsed certificate contains **zero extensions** |
| Diagnostic negotiated protocol | TLS 1.2 |
| Windows offline chain result | False; `UntrustedRoot` (32), one chain element |
| Public certificate objects | `HasPrivateKey=False`; no private key requested, accessed or exported |

Absence of EKU is not evidence that SqlClient separately rejected an EKU: some validators treat absent EKU as unrestricted. It does mean this fallback is not evidence of a deliberately provisioned SQL certificate with explicit Server Authentication EKU, SAN, appropriate key usage and reviewed service key permissions. Those are requirements for the proposed replacement, not extra error codes claimed from this connection.

Capture method: a temporary Python standard-library socket sent a TDS PRELOGIN requesting encryption, then used an SSL MemoryBIO with TDS framing to obtain the public peer certificate/chain. It sent **no LOGIN7, credentials or SQL batch**. Verification was disabled **only in this unauthenticated diagnostic collector**, to observe the failed peer, never in the recovery tool. It proves the bytes presented by the local SQL TCP listener; it is not trusted peer authentication or recovery acceptance. The two captures agree and are correlated with the recovery TCP destinations and service PID. No SqlClient validation callback was installed. The default `localhost` provider transport's certificate was not separately extracted; its real strict failure was tested below.

Public DER/PEM artifacts were written outside Git to `%TEMP%\SafePermit-E01-public-certificates\`, with endpoint-named `.cer` and `-chain-0.pem` files. No PFX, private-key export or certificate-store write occurred. Windows chain inspection used `DisableCertificateDownloads=True`, `RevocationMode=NoCheck` and no validation exception flags; this bounded offline diagnostic establishes untrusted root, **not** online revocation acceptance.

### Exact recovery provider

The temporary console at `%TEMP%\SafePermit-E01-StrictTls\` references the existing recovery project, using its public `SqlDatabase` constructor and only `Identity()` (a SELECT if connection succeeds). It does not instantiate Engine or call Lock/capture/plan/recovery. The unchanged tool uses SqlClient **6.1.7**, integrated authentication, `Encrypt=True`, `TrustServerCertificate=False`, pooling off and no connect retry.

| Endpoint | Actual current result |
|---|---|
| `localhost` | BLOCKED; SQL error `-2146893019`; untrusted chain |
| `tcp:localhost,1433` | BLOCKED; same error/category |
| `tcp:DESKTOP-6IRNJ0B,1433` | BLOCKED; same error/category |

Here **strict TLS validation** means the tool's existing certificate-validation settings. `Encrypt=True` is SqlClient's Mandatory mode; this task did not change it to the distinct `Encrypt=Strict`/TDS 8 mode or claim that mode was tested. No provider connection succeeded and no permission/recovery acceptance is inferred from the capture.

### Configuration and Windows stores, read-only

Registry instance mapping: `MSSQLSERVER` → `MSSQL17.MSSQLSERVER`. Under `HKLM\SOFTWARE\Microsoft\Microsoft SQL Server\MSSQL17.MSSQLSERVER\MSSQLServer\SuperSocketNetLib`:

- `Certificate` is an empty string; no explicit thumbprint is bound.
- `ForceEncryption=0`; `ForceStrictEncryption` is absent. No flags were changed. This does not override the tool's client encryption requirement.
- TCP `IPAll` has port 1433, empty dynamic-port value; actual listeners independently confirmed.
- SQL startup Parameters registry key access was denied. Direct ERRORLOG filesystem access was denied. These are visibility limitations; no elevated token/ACL change/read bypass was attempted.

| Windows store inspected | Certificates visible | Exact presented thumbprint matches | Subject matching presented issuer |
|---|---:|---:|---:|
| LocalMachine\Root | 44 | 0 | 0 |
| LocalMachine\CA | 5 | 0 | 0 |
| LocalMachine\My | 1 | 0 | 0 |
| CurrentUser\Root | 46 | 0 | 0 |
| CurrentUser\CA | 7 | 0 | 0 |
| CurrentUser\My | 1 | 0 | 0 |

The two visible Personal-store certificates are self-issued `CN=localhost` certificates with Server Authentication EKU: machine certificate valid 2026-10-06–2031-10-06; current-user certificate valid 2026-11-01–2027-11-01. Both have a `localhost` DNS entry; the user certificate also has development/container aliases. Neither is the served certificate; neither covers `DESKTOP-6IRNJ0B`; neither was established as an approved SQL certificate. Merely observing `HasPrivateKey=True` on their metadata did not open/export their keys. Do not repurpose them or assume a development certificate is approved. Service-account Personal stores, enterprise PKI inventory, key provider/KeySpec/ACLs and off-machine approved certificates were not accessible/validated by this inspection. No suitable **already approved and currently served** certificate was identified.

### SELECT-only state check (separate diagnostic channel)

An explicitly diagnostic `sqlcmd -S localhost -E -N -C -b -l 10 -d master` connection read only:

```sql
SELECT CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS actual_server,
       CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) AS actual_machine;
SELECT name,state_desc,is_read_only FROM sys.databases WHERE name=N'SafePermit_Dev';
SELECT COUNT(*) AS user_database_count FROM sys.databases WHERE database_id>4;
SELECT sqlserver_start_time FROM sys.dm_os_sys_info;
```

Results: actual server/machine `DESKTOP-6IRNJ0B`; Dev ONLINE and READ_WRITE (`is_read_only=0`); **29 user databases**; engine start `2026-11-09 09:52:39.310` (SQL local timestamp). This connection explicitly bypassed trust **for diagnostics only**. It does not establish E01 acceptance. No application table rows, passwords, application secrets or keys were read, printed or exported. No database command other than SELECT was issued. No account, permit, payment, audit, policy or existing record was modified by this task; independent clients were not frozen or audited for row-level changes.

## 3. Smallest remediation options — proposals, not executed

### A. Client-only trust repair: currently NOT APPLICABLE

This is the smallest acceptable change **only if** the server already presents a PKI-approved, name-matching, valid SQL server certificate and the sole remaining defect is a missing approved client trust chain. That is not the observed situation. The current peer is fallback/self-issued and name-mismatched; there is no external issuer to install for it. Do not import this fallback leaf into Root, map an endpoint to its fallback CN, pin it, set `HostNameInCertificate` to the fallback name or enable a bypass to manufacture acceptance.

If a later fresh inspection identifies an already installed/served approved certificate, a separate client trust change would need the exact approved root/intermediate fingerprints, authenticated provenance, target operator/store scope, revocation validation and rollback inventory. Import only the authorized chain and re-test with unchanged tool settings. It normally avoids a SQL restart **only when the server is already serving that approved certificate**. It cannot switch the current server certificate.

### B. Existing shared instance: fewer new resources, shared outage approval required

1. PKI/DBA selects and approves a certificate and canonical endpoint. For current tested names, require DNS SAN `DESKTOP-6IRNJ0B` and `localhost` if both remain supported; any chosen FQDN/alias must be explicitly resolved and added. Do not invent an organization DNS name or require an IP SAN unless IP connections are actually approved.
2. Review expiry/renewal owner, explicit Server Authentication EKU `1.3.6.1.5.5.7.3.1`, SQL-supported key provider/KeySpec and key usage, authenticated CA chain and revocation policy. Review the actual certificate and service key-read ACL **before binding**; inability to read a key can prevent SQL startup. A generic localhost development certificate is not the reviewed replacement.
3. Under **separate approval**, a qualified Windows/PKI/SQL operator installs the exact certificate in the reviewed machine/service store, grants only the service's required private-key read access, binds it with SQL Server Configuration Manager and distributes only approved CA trust to the recovery operator context. No tool code change is needed. Do not bundle ForceEncryption/ForceStrictEncryption changes, account grants or Dev migrations into this change.
4. Schedule the required `MSSQLSERVER` restart as an explicitly approved shared-instance outage. All **29 user databases**, including Dev and other applications, may lose connections; in-flight work/jobs and application retries need owner coordination. No zero-downtime claim is possible here. Existing evidence does not establish current activity, recoverability or maintenance consent.
5. After the approved change, verify the new public thumbprint/chain/SAN and service PID/identity, strict tool Identity SELECT and granted metadata SELECT under the separately reviewed operator; inspect Dev ONLINE/READ_WRITE and expected database identity without changing data. Coordinate application acceptance and monitoring with affected owners.

Rollback/stop plan **must be approved before step 3**: record original empty certificate binding and unchanged encryption flags, approved trust-store deltas, service account and original certificate inventory. If startup/connectivity fails, stop further operations and let the DBA restore only the reviewed prior certificate binding/trust deltas and perform the separately approved restart. Do not delete certificates/keys or blindly remove a shared CA. Returning to the original fallback restores baseline only; it **does not clear E01**. No database restore/drop/reset is part of TLS rollback. This diagnosis performs none of these steps.

### C. Isolated rehearsal instance: recommended when existing service must remain uninterrupted

Retain package 20's proposed **new** `SAFEPERMITP1B` instance on the same host and explicit fixed port 15433, subject to a fresh collision/resource/version/license/firewall/installation-impact review. Proposed endpoint `tcp:localhost,15433`; planned SQL identity `DESKTOP-6IRNJ0B\SAFEPERMITP1B` must be observed, never assumed or substituted for the existing instance. Approve matching SANs, issuer, service identity, key ACLs and operator trust before provisioning. Startup/restart of **the new instance only** may be approved; if installation requires reboot, touches shared SQL components, changes existing service/configuration or interrupts other applications, stop for a new impact approval.

This avoids replacing/restarting the current SQL service, but is more infrastructure, not a completed setup. No instance, port, certificate, login or database was created. Certificate trust distribution can still affect the Windows host and needs its own bounded approval. No fixture database/G2 follows from infrastructure approval. No automatic fallback to the existing service is allowed. Failed setup is retained and documented; cleanup remains separately authorized.

## 4. Exact next operator approvals and acceptance gates

**Next safe request: approve one bounded PKI/infrastructure change package, not backup/restore.** Prefer C if preserving uninterrupted shared SQL is mandatory. Before executing B or C, require:

- Chosen route and actual SQL instance/service, canonical endpoint/port, approved certificate public fingerprint/subject/SAN/EKU/validity/CA provenance and revocation/renewal owner. These are currently **not supplied/approved**, so no executable import/binding/restart command is provided.
- Qualified operator, private-key custody/location (never a private key/password in this report), service key access, exact root/intermediate trust-store scopes and approved additions. SQL login/grants are a separate E04 approval, not inferred from TLS approval.
- For B: explicit consent to the `MSSQLSERVER` outage across all databases, affected application/job owners, readiness/recoverability evidence, change window, before/after checks and rollback restart. For C: exact new-instance resource/install/port boundaries, no existing-service interruption and a stop-on-reboot/shared-component-impact rule.
- Approved rollback inventory and operator actions; no broad trust removal, certificate/key deletion, database-state change or cleanup. Any protective backup is itself a separately approved operation, never silently included.

**E01 can become GO only after actual execution under separate authorization and all evidence below:**

1. The approved endpoint serves the exact approved certificate, valid at inspection, correct SAN, approved SQL certificate properties and service access, and a trusted reviewed chain/revocation outcome in the **actual recovery operator** context.
2. The existing tool succeeds with `Encrypt=True;TrustServerCertificate=False` and no validation callback/bypass/pinning/name override, using the approved explicit endpoint; actual expected server/machine identity is checked. Record public fingerprint and result categories, not credentials. Success as the current sysadmin alone does not clear E04 least privilege.
3. D01's guarded permission SELECTs succeed under the approved identity; unknown/denied/error outcomes remain refusals. Unapproved aliases/IPs are not considered supported.
4. Chosen topology impact checks pass, Dev/data/configuration protections remain intact, and operator records/renewal/rollback are retained.

**NO-GO** while any identity/chain/name/key/trust/expiry/revocation item is unresolved, a bypass is needed, the shared restart is unapproved, or only diagnostic/mock evidence exists. Even E01 GO would **not** make overall P1-B GO: E02 roots/ACLs, E03 recovery-key custody, E04 least-privilege identity, E05 chosen infrastructure, E06 reviewed synthetic fixture and E07 real recovery acceptance remain open, with separate operation approvals. No G1/G2, recovery, S4/S5 migration or production rollout is authorized by this report.

## 5. Delivery and limitations

Repository changes are documentation only: this report and the E01 follow-up/register in package 20. Application/tool code, database/schema/migrations, service settings, certificate stores and permissions are unchanged. No full regression suite was needed for documentation and inspection; no database-writing test harness ran. Public certificate capture, offline Windows chain inspection, three real strict-tool failure checks and bounded SELECT-only catalogue checks are actual evidence, not recovery tests. No push/deployment/AI/provider action occurred. No local commit was requested for this diagnostic task.

Remaining unverified: protected ERRORLOG/startup registry contents; service-account certificate inventory/key ACLs; approved organization PKI material; online revocation; replacement certificate suitability; safe restart/provisioning and actual trusted connection under a limited operator. No assertion about external clients' concurrent record activity is made.

Primary requirements (checked 2026-11-09): [SQL Server certificate requirements](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/certificate-requirements?view=sql-server-ver17), [certificate binding/restart and fallback behavior](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/configure-sql-server-encryption?view=sql-server-ver17), [SqlClient identity validation and encryption modes](https://learn.microsoft.com/en-us/sql/connect/ado-net/encryption-and-certificate-validation?view=sql-server-ver17). These explain the proposal; they do not substitute for the host evidence or operator approval.
