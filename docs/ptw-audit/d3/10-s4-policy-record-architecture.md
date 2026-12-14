# D3-P1 S4 — inert policy-record architecture and API

2026-11-08. Implements only the non-operational S4 foundation in the consolidated roadmap. The four company workspaces, commercial Platform Owner and LEGACY PTW retain all existing rights and behavior. **No policy record is executable.** S5 is not implemented.

## 1. Boundary and actual application scope

The current `OrganizationProvider` implements **one company per installation**, not a request-selected multi-tenant resolver. Policy ownership uses that server-resolved company; organization IDs in a request are not accepted. A foreign document ID is 404, a site of another company cannot be attached, and live organization/site role scope is checked in SQL. This is tenant isolation within the current architecture, not a claim that the host now serves arbitrary companies from one session.

Existing SettingsAdmin authorization (`settings.manage` plus company-wide Admin/SYSTEM_ADMIN) allows draft administration. Signing/read access for non-admin reviewers additionally requires explicitly configured reviewer trust; no reference permission or role grant is inserted. PLATFORM_OWNER, including an account with mixed owner/company grants, is denied company policy data. The company sign-off authority is not the commercial product owner.

All reads report `operational:false`, `eligibleForOperationalUse:false`, `professionalHseValidityVerified:false`, `lifecycleModel:"LEGACY"`. A technically APPROVED record changes **no** permit, gate, timer, role, billing state, AI setting or operational permission. No operational code consumes this repository. A string in policy JSON saying STAGED/approved has no effect.

## 2. Data model (four new tables only)

Existing IDs, tables and rows are untouched. Types below follow `PtwPolicyConfiguration.cs`; SQL review artifact: [s4-policy-foundation.sql](s4-policy-foundation.sql).

| Table | Fields and constraints |
|---|---|
| `ptw_policy_documents` | `Id char(36)` PK; `OrganizationId char(36)` required FK organizations RESTRICT; `SiteId char(36)` optional FK sites RESTRICT, same-company trigger; `Code nvarchar(60)` required, unique with organization, API ASCII letters/digits/hyphen/underscore and uppercase; `Kind nvarchar(30)` CHECK REGULATORY_PROFILE/INDUSTRY_PACK/PROCEDURE_SETTINGS; `CreatedById char(36)` FK users RESTRICT; `CreatedAt datetime2(3)` UTC; `Revision int` positive optimistic token default in code 1; `NextVersion int` >1, default in code 2. Site/author FK indexes. Identity/provenance immutable by trigger. |
| `ptw_policy_versions` | `Id char(36)` PK; `DocumentId char(36)` required FK documents RESTRICT; `Number int` >0, unique per document; `Title nvarchar(160)`; `ContentJson nvarchar(max)` ISJSON CHECK; `ContentHash char(64)` lowercase SHA256; `CreatedById char(36)` FK users RESTRICT; `CreatedAt datetime2(3)`; nullable `SupersedesVersionId char(36)`, composite `(DocumentId,SupersedesVersionId)` FK to `(DocumentId,Id)` ensures same document; `Status nvarchar(20)` CHECK; `Revision int` positive concurrency token. Content/provenance/title/supersedes cannot be rewritten or deleted, only state/revision projection can change. |
| `ptw_policy_attestations` | `Id char(36)` PK; `VersionId char(36)` FK version RESTRICT; `Action nvarchar(12)` CHECK REVIEW/APPROVE/REVOKE, unique `(VersionId,Action)`; `ExpectedRevision int`; `ActorUserId char(36)` FK users RESTRICT; `KeyId nvarchar(80)`; `Signature nvarchar(200)` base64 P1363; `PublicKey nvarchar(500)` SPKI public-key snapshot; `AuthorizationReference nvarchar(200)`, `CompetenceReference nvarchar(200)`, `EvidenceSha256 char(64)`, `TrustValidUntil datetimeoffset`, `SignedAt datetimeoffset`, `RecordedAt datetime2(3)` UTC; `Reason nvarchar(1000)`. Actor index. UPDATE/DELETE blocked by trigger. No private key. |
| `ptw_policy_events` | `Id char(36)` PK; `VersionId char(36)` FK version RESTRICT; `Sequence int`, unique per version; `Action nvarchar(40)`; `ActorUserId char(36)` FK users RESTRICT; `At datetime2(3)` UTC; `ContentHash char(64)`. Actor index. UPDATE/DELETE blocked by trigger. Companion existing `audit_logs` row in the same transaction. |

Required scalar fields have non-null CLR/SQL mappings; optional site/supersedes are nullable. Defaults are application-generated GUID/UTC timestamps, version 1 and DRAFT; no seeded customer, user, permission, policy content or approver exists. Each document has many immutable versions, each version many events/attestations. No FK from a policy to permits or commercial tables is introduced.

## 3. Version and record state machine (not a permit lifecycle)

`DRAFT → IN_REVIEW → REVIEWED → APPROVED → REVOKED`.

A version explicitly replacing an APPROVED version marks the old one SUPERSEDED **only when** the replacement receives its two valid signatures. Both projections/events and the new attestation commit atomically. A concurrently revoked/superseded predecessor prevents that transaction; no success is reported for a rolled-back replacement. Creating a draft never modifies an old version. Multiple historical approvals have no automatic "effective policy" selection.

The document revision serializes allocation of version numbers; the policy version revision serializes submit/review/approve/revoke. Expected revisions are mandatory, unique SQL keys catch duplicates, stale/replayed writes return 409. There are no edit/delete endpoints. A new version is how a draft is changed. This small immutable-draft default avoids an unsigned content edit racing a review signature.

Every state update and its attestation/event/audit uses the existing S2 transaction/retry helper. Event sequence/hash is checked against the projection when returning integrity information.

## 4. Content and signature integrity

Content is a JSON object up to 65,536 UTF-16 characters and nesting depth 32, subject to a 150,000-byte request limit. Duplicate property names at any depth are rejected. Canonical encoding sorts object keys ordinally, preserves array order and numeric lexemes, and uses UTF-8 System.Text.Json output. **Not RFC 8785**: `1` and `1.0` deliberately hash differently. Document this contract for signing tools rather than assuming another canonicalizer is interchangeable.

SHA256 detects changed content but does not authenticate a person. Signed proof uses **ECDSA P-256 / SHA-256, IEEE P1363 format**, with deployment-pinned SPKI public keys. The exact UTF-8 `payload` returned by the server must be signed as-is. The domain separator `SafePermit.PTW.PolicyAttestation.v1.NON_OPERATIONAL` prevents cross-protocol use.

The payload binds company/site, document identity/kind/code, version ID/number/title/content hash, superseded version, action, expected revision, authenticated actor user ID, key ID, UTC signed time, reason, authorization/competence references, evidence hash and trust expiry. Copying a signature to another policy, actor, action, revision or reason fails. The session actor is taken from the authenticated principal; typed names/IDs and unknown input fields are refused, not treated as authentication.

A signature must be fresh (within ten minutes, at most one minute ahead), within the trusted signer's validity interval and over the current revision. Consuming it advances that revision; replay is stale and cannot add another row. This is a record-signing freshness limit, **not an HSE permit validity policy**.

## 5. Trusted reviewers and professional validity

Reviewer trust is read only from deployment `PtwPolicies:Reviewers`, outside editable policy rows and request bodies. **Absent/invalid configuration means no one can record a signature.** No configuration file with real identities/keys is shipped. Private keys remain with reviewers outside the server/repository. The server never generates, uploads, logs or stores a reviewer's private key.

Each configured reviewer entry requires:

- `UserId`, `OrganizationId`, unique `KeyId`, and valid `PublicKey` (base64 SPKI P-256).
- `CompanyWide` or explicit `SiteIds`; explicit `Kinds` and `Actions` (REVIEW/APPROVE/REVOKE).
- Explicit `ValidFrom`, `ValidUntil` UTC dates, nonempty `AuthorizationReference`, `CompetenceReference`, and a 64-hex `EvidenceSha256` identifying externally reviewed evidence.

Invalid dates, unknown/malformed keys, duplicate key IDs, or shared public keys within a company's trust root fail closed. Different account labels cannot make one key two independent reviewers. The creator cannot review/approve; final approver must differ from the reviewer. Both need current live company/site roles and configured scope. Removing trust or deactivating a signer makes `currentTrustValid`/`technicalApprovalValid` false on later reads while preserving historical signed records. Revocation itself needs a configured REVOKE signer and signed reason.

**Human trust bootstrap remains unresolved operational work:** the company's designated authority must verify key ownership, identity, appointment and competence evidence before configuring trust. A hash/reference is not proof that an HSE qualification is valid. S4 verifies authenticated signature integrity, not professional expertise, legal/regulatory approval or adequacy of safety content. Neither a typed name nor two ordinary Admin clicks approve a policy. A compromised deployment configuration/code or SQL sysadmin is outside this application's trust boundary; immutable triggers are not protection against an administrator who can disable them. Preserve independent backups/audit retention.

## 6. API contract

All routes require current authenticated company roles and first-login/password/account checks. POST uses existing antiforgery (`X-CSRF-TOKEN`), body validation and request-size limit. No new role/policy grant is seeded.

| Method/route | Authorization and behavior |
|---|---|
| GET `/api/ptw-policies` | SettingsAdmin; installation-company document list, always non-operational |
| POST `/api/ptw-policies` | SettingsAdmin; `{code,kind,siteId?,title,contentJson}`; creates identity and immutable v1 draft; 201 |
| GET `/api/ptw-policies/{id}/versions/{number}` | SettingsAdmin with matching company scope or explicitly trusted reviewer with current matching scope; returns document/version, history, signed evidence summaries and integrity flags; foreign ID 404 |
| POST `/{id}/versions` | SettingsAdmin; `{expectedDocumentRevision,title,contentJson,supersedesVersionId?}`; new immutable version, 201 |
| POST `/{id}/versions/{number}/submit` | SettingsAdmin; `{expectedRevision}`; DRAFT to IN_REVIEW only |
| POST `/{id}/versions/{number}/signing-payload` | Existing company role PLUS configured signer scope; `{action,keyId,reason?}`; returns exact payload, fixed algorithm, expectedRevision, signedAt; does not approve anything |
| POST `/{id}/versions/{number}/attestations` | Same checks; `{action,keyId,expectedRevision,signedAt,signature,reason?}`; independently verifies signature before transactional state/event/audit write |

The last four shortened routes have prefix `/api/ptw-policies`. JSON bodies reject unknown fields (including forged status, reviewer name, organization ID or algorithm). 400 covers invalid content/signature/expired signing time; 403 missing trust/rights; 404 inaccessible tenant/document/site scope; 409 stale revision, wrong record state, self/duplicate reviewer, supersession conflict or persistence conflict. Codes are stable machine identifiers; no policy authoring UI was introduced (the read-only model/settings UI is S5, not S4).

Example safe local sequence: authenticated SettingsAdmin creates a synthetic DRAFT, submits it; each externally trusted reviewer obtains and signs their exact payload from their own authenticated session, then submits it. With no configured public-key trust the signature step returns 403. No example includes real credentials, real competence evidence or an operational policy pack.

## 7. Migration and rollback

Migration `20261108181636_AddInertPtwPolicies` creates only four new tables, their restrictive FKs/indexes/checks and immutable-history triggers. It does not alter permit status CHECK, existing account grants, settings, tables or data. EF SQL Output is disabled for these trigger-bearing entities; existing mappings are unchanged. Model snapshot and offline SQL artifact match the new mapping.

Generation and `has-pending-model-changes` use the project's design-time factory and do not contact a database. The review SQL was generated from `AddEmailOutbox` to `AddInertPtwPolicies`, **not run against an installed database**. Only disposable SQL tests applied it.

Default rollback: deploy the prior application and retain the inert tables/evidence. Do not drop populated policy tables or downgrade the runtime to a model that interprets their contents. `Down` explicitly throws SQL 51020 if any S4 rows exist; only an empty disposable database roundtrip may remove the new tables. A populated production rollback requires a separately reviewed export/backup/restore/retention plan. Trigger immutability also blocks ordinary UPDATE/DELETE of recorded evidence. A DB owner can bypass triggers; backups and administrative controls are still required.

No command to apply this to `SafePermit_Dev` was executed or authorized. Before any later approved local apply: verify exact target/backup, review this SQL and configure a least-privilege application DB account. Existing `dotnet ef database update --project src/SafePermit.Data` must only be run with an explicitly reviewed target; do not copy it blindly into an existing environment.

## 8. Unresolved HSE decisions and next phase

All D2/D3 decisions in consolidated `00` remain unapproved: jurisdiction, per-type controls and thresholds, issuer/verification competence and independence, validity/tier rules, acknowledgment/briefing content, stop/resume changes, handover/extensions, retention and cutover. This foundation stores draft/evidence records, not approved regulatory content. No inspection/gas-test requirement is invented. Attachments/retention integration is future work, not a claim that referenced evidence files were verified here.

S4 acceptance requires signed-version, forged-proof, independence, revoked-trust/account, cross-company/site, concurrency, atomic rollback, immutable SQL history and populated-down refusal tests, plus all LEGACY feature regressions. See the separate verification report.

**Next after review/verification: S5 inert metadata only** (zero-grant proposed permission references, LEGACY defaults, read-only readiness display). Do not implement S5 here. No STAGED activation, appointment authority, safety predicate change or D3-P3 endpoint is unlocked by finishing S4.
