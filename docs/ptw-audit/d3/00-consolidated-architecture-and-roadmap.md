# D3 consolidated architecture and executable roadmap

This is the document to work from. It completes D3-0, reconciles it with D3-1 and the other D3 decisions, designs the authorised-issuer architecture, ties everything to the existing features, and gives one roadmap. The other files in this folder are the detail it points to: `01` lifecycle and authorisation model, `02` feature traceability, `03` UI workflow, `04` migration and acceptance tests, `05` the D3-1 options brief.

**Vocabulary used everywhere below**

| Label | Meaning |
|---|---|
| **IN FORCE** | implemented today and enforced by the server |
| **APPROVED** | approved in writing by qualified HSE reviewers and the owner. **Nothing new is approved yet.** |
| **PROPOSED** | an engineering proposal awaiting review; not a requirement |
| **UNRESOLVED HSE** | a decision only qualified HSE people and the owner can make |
| **IMPLEMENTABLE NOW** | technical work that decides no safety policy and changes no operational behaviour |

## 1. D3-0 completed: the policy architecture

D3-0 asked which rules apply. SafePermit is a configurable multi-company platform, so the answer cannot be one jurisdiction chosen by engineering. The answer is an **architecture that keeps the layers separate, records which one each rule comes from, never claims compliance, and refuses to activate a new safety rule without an approval record.**

### 1.1 The six layers

| Layer | What it contains | Who owns it | Where it lives | Can software change it? |
|---|---|---|---|---|
| **L0 Core safety invariants** | rules true for every customer: no self-approval, no work start without a recorded authorisation, stop work always available and never blocked by billing or AI, immutable audit, tenant isolation, AI advisory only, no override of live safety blockers | the product, reviewed once by HSE | code and tests (many IN FORCE; see section 2) | no, never configurable, never relaxable |
| **L1 Regulatory profile** | which national or regional references the company says apply (jurisdiction, document, edition, link, mandatory or guidance, date reviewed, reviewer) | the company, reviewed by its HSE | per-company policy record | no: software records references, never interprets them and never labels a company "compliant" |
| **L2 Industry requirement pack** | per work type: mandatory controls, who verifies each, evidence, approval tier hints (this is D2) | qualified HSE, versioned and approved | policy records, shipped as empty drafts | no authoring by engineers; approval needs named reviewers |
| **L3 Company and site procedure** | choices the company makes within what HSE has approved: lifecycle model, issuer policy, tiers, validity windows, acknowledgement rules, retention | the company's safety management | policy records plus `organization_settings` | only through an approved record |
| **L4 HSE review state** | the approval record of every L1, L2 and L3 artefact: two named approvers, date, version, status | qualified HSE and the owner | approval fields on each policy record | no: a person signs; nothing is auto-approved |
| **L5 Software configuration and authorisation** | roles, permissions, issuer appointments, feature flags | administrators and the designated appointer | existing RBAC plus the new appointment register | yes, but only inside what L0 to L4 allow |

### 1.2 Composition rules (how the layers combine)

1. **Restrict-only.** A lower layer may add requirements or choose among HSE-approved options; it can never remove or weaken a requirement from a higher layer. Where several layers require something, the strictest applies.
2. **No silent activation.** A new or changed L2 or L3 artefact has no effect until its approval record is complete. This is the same fail-closed pattern already used for AI activation (signed records, hash-bound evidence, two distinct approvers).
3. **No compliance claim.** The product shows "Regulatory profile: not reviewed / reviewed by *name* on *date*" and the references the company listed. It never displays "compliant", "certified" or "approved by regulator".
4. **Effective dating and versioning.** Every policy record is versioned and effective-dated; each permit stores the policy versions it was issued under, so history is never rewritten.
5. **Stop work and read access are exempt from every gate.** Nothing in L1 to L5 can block stopping work, completing, closing safely or reading records.

### 1.3 Data structures (additive, inert until approved)

* `policy_documents`: organisation, kind (`REGULATORY_PROFILE`, `INDUSTRY_PACK`, `PROCEDURE_SETTINGS`), version, status (`DRAFT`, `IN_REVIEW`, `APPROVED`, `RETIRED`), content (JSON), content hash, supersedes, created by, and the approvals (reviewer, independent approver, dates). Reuses the pattern of the hazard library (`DRAFT`, `IN_REVIEW`, `APPROVED`; reviewer differs from approver) and the signed activation record.
* Proposed company `lifecycle_model` setting and per-permit model selection: S5 implements only read-only company metadata in the separate `organization_lifecycle_settings` relation (LEGACY only), preserving old `organization_settings` queries when new migrations are absent. STAGED and per-permit selection remain unimplemented proposals.
* **Activation gate for the STAGED model** (fail closed, like `AiActivationPolicy`): the company may switch to STAGED only when an approved regulatory profile, approved procedure settings including the issuer policy, an approved industry pack for each active work type, and the required appointments all exist. Any missing item keeps the company on LEGACY and says why.

What this answers for D3-0: **the platform decision is the architecture above (PROPOSED).** Which jurisdiction applies to a given customer is **data entered and reviewed per company (UNRESOLVED HSE per customer)**; the owner must state it for the first customers before anything is switched on. Nothing in the repository assumes a country.

## 2. What is already in force (L0 and above), and what is not approved

**IN FORCE today, enforced by the server and tests:** no self-review; one person decides at most one review step; assigned supervisor only; Safety Officer verifies gates, isolations, cases and resume; no activation or closure of one's own permit; live safety blockers (gates, LOTO, SIMOPS, stop-work, competence, high residual risk) block approval and activation; stop work needs evidence to close and an authorised resume; applied isolations block closure; versioned writes; tenant and site isolation; immutable audit; QR `authorized` only when active in its window; AI advisory, disabled, fail-closed activation; billing never touches permits.

**APPROVED by HSE and the owner: none of the D3 rules.** The staged lifecycle, the issuer model, tiers, validity windows, acknowledgement rules and the jurisdiction for any customer are all awaiting review.

## 3. Reconciled decision register

All D3 decisions together, with what each blocks and depends on. Status: UR = unresolved HSE, P = engineering proposal exists.

| ID | Decision | Layer | Status | Depends on | Blocks | Affects |
|---|---|---|---|---|---|---|
| D3-0 | policy architecture; jurisdiction per customer | L1 | architecture **P**; per-customer jurisdiction **UR** | owner input | D3-1, D3-3, D2, D3-9, STAGED activation | regulatory profile record, reports labels |
| D3-1 | authorised issuer (option B proposed) | L3, L5 | **P**, approval **UR** | D3-0 | D3-2, issuer queue, appointments, STAGED | `permit.issue`, appointment register, issue endpoint, Users page |
| D3-2 | may issuer and start-authoriser be the same; may issuer be final approver | L3 | UR | D3-1, D3-4 | start authorisation | SoD rules, `permit.authorize.start` |
| D3-3 | validity window, maximum validity, early issue, start validity | L3 | UR | D3-0, D2 | issue, start, expiry job | `valid_from/until`, expiry service, QR window |
| D3-4 | tiers; need for Admin final approval; second approver | L2, L3 | UR | D3-0, D2 | tiered chain, D3-2 | `control_level`, `permit_type_approval_steps`, review chain |
| D3-5 | resume path after stop work (re-verify) and suspension | L3 | UR | none | resume redesign | `SafetyController` resume, QR wording |
| D3-6 | stop-work authority for every named worker | L3 | UR (safety-increasing) | none | stop endpoint scope | `MayStopAsync` |
| D3-7 | pre-start content per work type | L2 (this is D2) | UR | D3-0 | pre-start verification | industry pack, checklists, gates |
| D3-8 | permits approved but not yet activated at cutover | L3 | UR | D3-1, D3-3 | cutover | legacy permits |
| D3-9 | evidence retention | L1, L3 | UR | D3-0 | attachments, reports | `attachments`, exports |
| D3-10 | acknowledgement rules (all named workers; group primary) | L3 | UR | D3-7 | start authorisation | `permit_workers` |
| D3-11 | QR wording for new states (never "authorised" before start) | L0 | P (safety-increasing) | none | QR display | `api/verify/permit`, public page |

```mermaid
flowchart LR
    D0[D3-0 architecture and jurisdiction] --> D1[D3-1 issuer]
    D0 --> D3[D3-3 validity]
    D0 --> D7[D3-7 / D2 pre-start content]
    D0 --> D9[D3-9 retention]
    D7 --> D4[D3-4 tiers]
    D7 --> D10[D3-10 acknowledgements]
    D1 --> D2[D3-2 same person rules]
    D4 --> D2
    D1 --> D8[D3-8 cutover]
    D3 --> D8
    D5[D3-5 resume path] --> STG
    D6[D3-6 stop authority] --> STG
    D11[D3-11 QR wording] --> STG
    D2 --> STG[STAGED lifecycle goes live]
    D8 --> STG
    D10 --> STG
    D9 --> STG
```

**Blocking software implementation of the staged lifecycle:** D3-0, D3-1, D3-2, D3-3, D3-4, D3-5, D3-7, D3-8, D3-10 (D3-6, D3-9 and D3-11 can follow). **Can proceed now:** everything in section 6 phase D3-P1.

## 4. Authorised-issuer architecture (Option B, PROPOSED; not activated, not enforced)

Nothing below is built as behaviour. It is the design for D3-P3, enforced only after D3-0 and D3-1 are approved.

### 4.1 Data model (additive)

| Table | Content |
|---|---|
| `permit_issuer_appointments` | id, organisation, **user**, status (`ACTIVE`, `REVOKED`; expiry computed), valid from, valid until, tier limit (`STANDARD`, `HIGH`), appointed by, appointed at, competence reference (document and number), **competence valid until**, limits statement, revoked by, revoked at, revocation reason, version (immutable rows; a change makes a new version) |
| `permit_issuer_appointment_scopes` | appointment, site (required), work type (nullable = all types of the site) |
| `permit_issuer_cover` | covered appointment, covering user, from, to, reason (temporary deputy; the deputy must have their own appointment covering the same scope, so cover never widens authority) |
| `permits` (additive columns) | `issued_appointment_id`, plus the staged columns of `04` |
| `policy_documents` | the approved issuer policy (kind `PROCEDURE_SETTINGS`) that these appointments operate under |

### 4.2 Rules the server would enforce (in `IssuerPolicy.Evaluate(actor, permit)`, one place, returning reason codes)

1. The actor holds `permit.issue` through a role **and** has an ACTIVE appointment today whose scope covers the permit's site and work type and whose tier limit covers the permit's tier, and whose competence reference has not expired.
2. The actor is not the requester, not the performing authority, not a named worker on the permit; for a HIGH tier not a reviewer of the same permit.
3. No Admin fallback: if no eligible issuer exists the issue action is unavailable and the screen names the appointed people and what is missing.
4. Appointment: made only by a person holding `issuer.appoint` (designated in the approved procedure), never by the appointee; requires the competence reference and expiry; the appointment cannot outlive the competence.
5. Revocation takes effect at once; revoked or expired appointments cannot issue; permits already issued stay valid unless the revoker also stops work or withdraws the issue (a deliberate, separate act, shown at revocation).
6. Appointments are append-only versions; nothing is edited in place or deleted; audit actions `ISSUER_APPOINTED`, `ISSUER_REVOKED`, `ISSUER_EXPIRED`, `ISSUER_COVER_SET`, and each issue records the appointment relied on.

### 4.3 Small-company scenarios (PROPOSED options for HSE)

| Situation | Proposed handling |
|---|---|
| One qualified person on site | may review **and** issue for the STANDARD tier only under an approved, site-specific exception record (named approvers, review date); marked on every such permit and in reports; HIGH tier needs a second person, which may be appointed from another site for this site |
| Night shift or absence | deputy cover as above; otherwise issue is blocked, work waits, stop work stays available |
| Contractor-employed supervisors | not appointable unless the company decides explicitly and records it (D3-1 question 9) |
| Admin as sole manager | an Admin appointment is a documented exception, flagged on the Users page and in reports, reviewed on its expiry |
| Emergency | no issue override exists; emergency response is outside the permit system and stop work is never gated |

### 4.4 Shadow evaluation (IMPLEMENTABLE after the register exists, still no enforcement)

While LEGACY remains in force, the server can compute what the proposed rules *would* decide for each real activation and record it in the audit log without affecting anything. HSE can then see, from real use, how often the proposed independence and appointment rules would have blocked or allowed, before approving them. This is observation only.

## 5. Preserving every existing feature inside the redesign

The full traceability matrix is `02-feature-inventory-and-traceability.md`. The rules for integration:

| Feature | Rule |
|---|---|
| AI hazard and control suggestions | advisory input to the risk assessment only; disabled; the signed activation policy is unchanged; never an input to issue, verification, authorisation or any approval |
| Signed QR | signature and the `authorized` rule unchanged; new wording for new states; suspended, stopped, expired, withdrawn are never authorised |
| Zoom | available for task coordination and as a briefing aid; **a meeting is never evidence of attendance or authorisation**; acknowledgements are recorded by each person |
| Notifications and emails | events extended per `01` section 7; the browser-derived in-app list gets the new status labels; deadlines use the existing alert settings |
| LOTO and SIMOPS | re-evaluated at issue, start authorisation and start; isolation verified before start and released by its owner at handback |
| Stop Work Authority | always available in every live state, exempt from every gate; resume returns to re-verification (D3-5) |
| Risk assessment and inspections | risk stays deterministic and human; the unused inspections tables become the pre-start and active check records |
| Reports and audit | counts include new statuses; legacy permits keep their statuses and audit; the audit vocabulary only grows |
| Worker assignments | named workers become the acknowledgement list |
| Commercial and billing | isolated: no policy or lifecycle record reads billing status |
| Arabic and English | every new screen both languages; layout and asset guards apply |
| Roles and permissions | all existing roles and grants unchanged; new keys are added and granted to nobody by default |

**Guards:** `FeatureSurfaceTests` fail the build if any recorded endpoint, page, sidebar destination, status, role or permission key, audit action or background service disappears; `WorkspaceAssetTests` and the browser layout test protect pages; the lifecycle model tests (below) protect the status machine.

## 6. Executable roadmap

### 6.1 Policy decisions awaiting approval (section 3). Nothing is activated until each required record is complete.

### 6.2 Non-policy improvements that can be implemented immediately (IMPLEMENTABLE NOW)

| # | Item | Status | Behaviour change |
|---|---|---|---|
| S1 | `PermitLifecycle` model as data (legacy transitions, terminal and live sets) with consistency tests and real-API journey characterisation (return, stop, resume, reject, cancel, close) | **done** (`PermitLifecycle.cs`, `PermitLifecycleTests`, `PermitsTests.Lifecycle`); used by the runtime guard introduced in S2 | none for known legacy transitions |
| S2 | one server function through which every permit status write passes, asserting the transition is in the model (fails closed on an unknown one) | **implemented in `ed9626f`, transaction and retry hardening added on 2026-11-08**. `TransitionAsync` requires an enclosing transaction and matches both source status and version; activation, closure, cancellation and expiry commit with audit and outbox. Recovery and verification are recorded in [06-s2-recovery-and-verification.md](06-s2-recovery-and-verification.md). | successful legacy journeys retain their existing states and gates; partial writes on failure are rolled back |
| S3 | client status maps and report lists tolerate unknown statuses and carry labels for the staged statuses | implemented 2026-11-08; shared bilingual display catalog, neutral read-only fallbacks, assignments/report/QR compatibility. Verification: [07-s3-status-compatibility-and-verification.md](07-s3-status-compatibility-and-verification.md). Proposed statuses are display-only. | none under LEGACY |
| S4 | Implemented inert `ptw_policy_*` records, independent authenticated signatures and immutable evidence; architecture `10`, verification `11` | after S2; post-S3 remediation `2aafaf3` | none |
| S5 | Implemented: four reserved reference keys (zero grants), isolated company `organization_lifecycle_settings.lifecycle_model` locked to LEGACY, read-only Admin readiness from backend metadata; acceptance and verification `12` | after S4 acceptance; no Dev migrations | none |
| S6 | shadow evaluation of the proposed issuer rules (needs the appointment register) | after D3-1 is at least drafted; observation only | none |

### 6.3 Database changes and migration strategy
All additive and nullable; none rewrites data. Order: S4 tables, S5 settings and keys, then the staged columns, appointment tables, and the reused `permit_workers`, `inspections`, `permit_extensions` and `attachments`. Each migration has a tested disposable-database down step and a production data-preservation plan. Once staged columns contain evidence, retain them; disabling new staged enrollment is the default rollback, not dropping populated columns. The existing status CHECK constraint must be migrated explicitly before any future approved staged rollout. `SafePermit_Dev` is backed up and verified before any migration is applied, as done before.

### 6.4 Backend state machine changes
S1 defines the legacy table. The staged table is added beside it, selected by the permit's stored `lifecycle_model`; the guard (S2) checks membership in the table for that model. Each staged transition (issue, withdraw, pre-start, authorise, start, complete, handback) is one transaction with a version check, the blockers re-evaluated, an audit row and notifications. Existing endpoints keep their routes; new ones are added.

### 6.5 Frontend and role workflows
`03-ui-workflow-and-navigation.md`: new queues and panels for STAGED companies only; a policy and appointments area for the designated appointer; the Worker's "Before you start" panel; no Activate button for workers; Admin screens unchanged unless an Admin is granted issue as an exception.

### 6.6 Integration with existing features: section 5 and `02`.

### 6.7 Realistic end-to-end acceptance tests
The 25 in `04`, plus for the issuer architecture: appointment required to issue; scope by site and work type; expiry and competence expiry stop issuing; revocation takes effect at once; deputy cover never widens scope; self-appointment refused; independence from requester, worker and (high tier) reviewers; no Admin fallback; small-site exception limited to the standard tier and marked on the permit; every issue records its appointment; Platform Owner refused everywhere. Each runs on an isolated database with real browser journeys for each role in Arabic and English, using synthetic people only.

### 6.8 Rollback and legacy permits
Set the company back to LEGACY (new permits only). Permits keep the model they were created under, so in-flight work finishes under the rules it started with. Existing permits, accounts, audit history and `SafePermit_Dev` data are never rewritten. Approved-but-not-activated permits at cutover are D3-8.

## 7. Which safe phase begins first

**D3-P1, the foundation.** S1–S5 are implemented. S2 hardening was finalized locally in `3a57bf1`; S3 verification is recorded in `07`, post-S3 remediation in `09` (`2aafaf3`), and the explicitly requested inert S4 foundation in `10`/`11`. **STOP after S5: no further D3 implementation is authorized by this delivery.** S4 acceptance and S5 verification are recorded in `12`. S5 uses a separate company lifecycle-settings table to keep pre-S4 databases compatible; configuration is read-only and constrained to LEGACY, and reserved keys have no default grants. S4/S5 migrations have been exercised only on disposable databases, not SafePermit_Dev. No policy can affect operations. S6 shadow evaluation remains unimplemented and depends on the separately designed appointment register; no issuer authority or staged transition is unlocked. Display compatibility does not approve a safety policy or activate the staged lifecycle. D3-P3 (the staged lifecycle and the issuer model) starts only when the blocking decisions in section 3 are approved and recorded.

## 8. Honest limits

This is an architecture and a plan. No staged lifecycle or issuer appointment behavior is implemented. S4 policy records and S5 readiness/configuration exist as inert technical metadata only. The jurisdiction for any customer is unknown to the software and to this analysis. Passing tests would not make any of it safe to use; qualified HSE review does that.
