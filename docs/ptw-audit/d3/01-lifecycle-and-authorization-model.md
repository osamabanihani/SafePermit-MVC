# D3: Permit issuance and pre-start verification: lifecycle and authorization model

**Status: PROPOSAL. Nothing in this document is implemented as behaviour, and no safety-critical rule changes until the decisions in section 9 are approved by qualified HSE reviewers and the owner.** Existing permits, roles, records and audit history are preserved by design (section 8 and `04-migration-impact-phases-and-acceptance-tests.md`).

Sources: UK HSE permit-to-work guidance and HSG250 (a permit is a means of communication between management, supervisors and the people doing the work; it is linked to risk assessment; it makes clear who is in charge and who does what; hazards and controls are communicated to everyone involved; leave work in a safe state at shift change; train users; review the system; **HSG250 is guidance, not law**) and the structure of OSHA 29 CFR 1910.147 where energy isolation applies (documented procedure, verification of isolation before work starts, release checks, group lockout, orderly transfer at shift change; note its scope exclusions). SafePermit's jurisdiction and industries are not yet established (decision D3-0). The design avoids any compliance claim.

## 1. The seven stages the owner asked to distinguish

| # | Stage | Meaning | Recorded fact | Proposed status |
|---|---|---|---|---|
| 1 | Reviewed and approved | The planned work, hazards and controls are accepted by the people responsible for technical and safety review | review decisions (exists today) | `APPROVED` (exists) |
| 2 | Formally issued | An authorised issuer makes the permit a live document for a stated validity window, with any special conditions | issuer, time, window, conditions | `ISSUED` (new) |
| 3 | Pre-start safety verification completed | Conditions on site and the controls the permit depends on have actually been checked, by named people, with evidence | structured checks, verifier, time | `PRESTART_VERIFIED` (new) |
| 4 | Work-start authorization granted | The authorising person, having seen the verification and the workers' acknowledgements, allows work to begin | authoriser, time | `READY_TO_START` (new) |
| 5 | Work actually started | The performing authority (the worker in charge) records that work has begun | starter, time | `ACTIVE` (exists; meaning narrows to "work in progress") |
| 6 | Work completion and handback | Work is finished, the area and equipment are handed back, temporary controls removed, isolations released by their owners | declaration, handback verification | `COMPLETED` (new) |
| 7 | Final permit closure | The permit is closed with a retained record | closer, time, note | `CLOSED` (exists) |

Approved never becomes active automatically, and "active" can no longer be set by an office click: it is recorded by the performing authority after stages 2 to 4.

## 2. State machine (proposed)

```mermaid
stateDiagram-v2
    direction LR
    [*] --> DRAFT
    DRAFT --> PENDING_REVIEW: submit
    RETURNED_FOR_CORRECTION --> PENDING_REVIEW: resubmit
    state PENDING_REVIEW {
        [*] --> SUPERVISOR_REVIEW
        SUPERVISOR_REVIEW --> SAFETY_REVIEW
        SAFETY_REVIEW --> FINAL_APPROVAL
    }
    PENDING_REVIEW --> RETURNED_FOR_CORRECTION: return
    PENDING_REVIEW --> REJECTED: reject
    PENDING_REVIEW --> APPROVED: all required approvals
    APPROVED --> ISSUED: issue (authorised issuer)
    ISSUED --> APPROVED: withdraw issue (reason)
    ISSUED --> PRESTART_VERIFIED: pre-start checks complete
    PRESTART_VERIFIED --> ISSUED: a check fails or conditions change
    PRESTART_VERIFIED --> READY_TO_START: start authorised (after worker acknowledgements)
    READY_TO_START --> ACTIVE: performing authority records start
    ACTIVE --> COMPLETED: worker declares completion
    COMPLETED --> ACTIVE: handback verification fails
    COMPLETED --> CLOSED: handback verified, closure
    ISSUED --> STOPPED: stop work
    PRESTART_VERIFIED --> STOPPED: stop work
    READY_TO_START --> STOPPED: stop work
    ACTIVE --> STOPPED: stop work
    STOPPED --> ISSUED: resume authorised (re-verify before any restart)
    APPROVED --> CANCELLED
    ISSUED --> CANCELLED
    ISSUED --> EXPIRED: window ends
    PRESTART_VERIFIED --> EXPIRED
    READY_TO_START --> EXPIRED
    ACTIVE --> EXPIRED: window ends (work must stop; see recovery)
```

Rules that apply to every transition: it is one server transaction with an optimistic version check; it writes an audit row (the audit log is the history; `permit_status_transitions` is a reference table of allowed from/to pairs, empty and unused today, which `PermitLifecycle` can later seed); it re-evaluates the live safety blockers (gates, isolations, SIMOPS, stop-work, competence, high residual risk); any change to permit content after approval returns it to review, which invalidates issue, verification and authorisation.

## 3. Stage definitions

For each stage: who, what, evidence, preconditions and blocks, acknowledgements, database effects, UI, audit and notifications, and the failure and recovery paths. Role names are those implemented today; **who may hold each permission is a decision (section 9).**

### Stage 1: Reviewed and approved (exists)
* **Roles:** assigned Supervisor (technical), Safety Officer (safety), final approver per tier (D3-4).
* **Evidence:** risk and checklist as submitted (immutable snapshot), gate and isolation records, decisions with comments.
* **Blocks:** unchanged (risk acceptable, checklist complete, safety review clear, schedule not passed).
* **DB:** `permit_approvals`, `permit_review_cycles` (unchanged). **Result:** `APPROVED`: reviewed, *not* authorised.
* **Recovery:** return to the requester for correction (new cycle) or reject.

### Stage 2: Formally issued
* **Role:** an *authorised issuer*: a person holding a new permission `permit.issue`. Not the requester and, for high tiers, not a reviewer of the same permit (D3-1). **SYSTEM_ADMIN / ORG_ADMIN do not hold it by default.**
* **Actions and evidence:** confirms scope, validity window (within the type's maximum), special conditions and required pre-start checks; records an issue statement.
* **Preconditions and blocks:** status `APPROVED`; start time reached or within the allowed early-issue limit; end not passed; live safety blockers clear; competence valid.
* **DB:** `permits.status = ISSUED`, `issued_at`, `issued_by` (columns exist; today they are set at activation), new nullable `valid_from`, `valid_until`, `issue_conditions`.
* **UI:** issuer queue "Permits to issue".
* **Audit:** `PERMIT_ISSUED`. **Notifications:** supervisor and workers: "Permit issued, pre-start verification required".
* **Failure and recovery:** the issuer may **withdraw issue** (back to `APPROVED`, reason required, audited); `CANCELLED` if the job is abandoned.

### Stage 3: Pre-start safety verification
* **Roles:** the Supervisor verifies site readiness and the briefing; the Safety Officer verifies the safety-critical items the permit depends on (isolations, gates such as gas test, SIMOPS clearance). Verifiers are not the requester.
* **Required checks (structure; content per work type is D2):** area barricaded and signed; isolation verified against the isolation record; required gates verified; PPE and equipment fit; emergency and rescue arrangements understood; named workers' competence valid (safety passport); SIMOPS cleared; weather or environment where relevant; **briefing held**.
* **Evidence:** each check is YES, NO or NA with a note, verifier and time; a failed mandatory check blocks. The briefing is recorded as who conducted it, when, and **explicit acknowledgement by each named worker**. A video meeting (Zoom) may be used for the briefing but **is not proof of attendance**: only the workers' own acknowledgements count.
* **Preconditions and blocks:** status `ISSUED`; no open stop-work; every mandatory check satisfied; permit content unchanged since issue.
* **DB:** reuse `inspections` (type `PRESTART`) and a checklist template of kind pre-start, or a small `permit_prestart_checks` table; `permit_workers.briefing_acknowledged*` (exists, unused) for acknowledgements; `attachments` for photos or certificates (exists, unused); `permits.status = PRESTART_VERIFIED`, `prestart_verified_at`, `prestart_verified_by`.
* **UI:** Supervisor "Pre-start verification" page; Safety Officer "Safety pre-start items"; the worker sees progress read-only.
* **Audit:** `PRESTART_CHECK_RECORDED`, `BRIEFING_RECORDED`, `PRESTART_VERIFIED`. **Notifications:** workers when checks are complete or failed; Safety Officer when their items are due.
* **Failure and recovery:** a failed check keeps the permit `ISSUED`, names the blocker and owner; a changed condition after verification sends it back to `ISSUED`; the verifier can **refuse start** with a reason, which returns the permit to the issuer (withdraw or cancel).

### Stage 4: Work-start authorization
* **Role:** the authorising person: the issuer or a person with `permit.authorize.start`; not the requester. Which of issuer and authoriser may be the same person is D3-2.
* **Actions:** confirms pre-start is complete and every named worker has acknowledged the briefing and the permit conditions for **this version**.
* **Blocks:** any missing acknowledgement, failed or stale check, open conflict, expired window.
* **DB:** `status = READY_TO_START`, `start_authorized_at`, `start_authorized_by`; acknowledgements are bound to the permit version so a later change invalidates them.
* **Audit:** `START_AUTHORIZED`. **Notifications:** workers and supervisor: "You may start".
* **Recovery:** revoke authorisation (reason) back to `PRESTART_VERIFIED` or `ISSUED`.

### Stage 5: Work actually started
* **Role:** the performing authority: the named worker in charge (or, for a group permit, the primary named worker). Nobody else records the start.
* **Action:** "Start work" after confirming conditions are unchanged. Server sets `actual_start_at` and `ACTIVE`.
* **Blocks:** status `READY_TO_START`; within `valid_from`..`valid_until`; no open stop-work.
* **Monitoring while active (foundation for E-11):** supervisor check-ins (`inspections` type `ACTIVE_CHECK`), a "conditions changed" action that suspends and requires re-verification, SIMOPS scan continues.
* **Audit:** `WORK_STARTED`. **QR:** the signed QR reports `authorized: true` only for `ACTIVE` within the window (today's rule, preserved); `ISSUED`, `PRESTART_VERIFIED` and `READY_TO_START` report "issued, not started".
* **Interruptions:** stop work (existing); planned suspension (new, e.g. shift end) with handover (see section 6).

### Stage 6: Completion and handback
* **Roles:** worker declares completion (existing report); Supervisor verifies handback (area restored, tools and people accounted for, temporary controls removed); the Safety Officer verifies isolation release by the isolation owner (OSHA 1910.147 (e)(3) principle; any exception documented).
* **Blocks:** open stop-work; applied isolations (existing); handback checks outstanding.
* **DB:** `COMPLETED`, `completed_at`, handback check records.
* **Audit:** `WORK_COMPLETED`, `HANDBACK_VERIFIED`. **Recovery:** failed handback returns the permit to `ACTIVE` with the outstanding items listed.

### Stage 7: Closure
* **Role:** the issuer or `permit.close` holder; not the requester (enforced since the first audit).
* **Blocks:** unchanged (no open case, no applied isolation, acknowledged report or documented exception).
* **Audit:** `PERMIT_CLOSED`. Retention rules are D3-9.

## 4. Responsibility matrix (R = does, A = accountable, V = verifies, C = consulted, I = informed, **X = must not**)

| Activity | WORKER | SUPERVISOR | SAFETY_OFFICER | ORG_ADMIN / SYSTEM_ADMIN | PLATFORM_OWNER |
|---|---|---|---|---|---|
| Prepare and submit permit | **R/A** | C | | | X |
| Technical review | X (own) | **R** | | | X |
| Safety review | X | X unless also Safety Officer | **R** | | X |
| Final approval (where the tier requires it) | X | | | R (D3-4) | X |
| **Issue permit** | **X** | R if granted `permit.issue` (not own review chain, D3-1) | R if granted `permit.issue` | **X by default** | X |
| Verify site readiness, conduct briefing | I (acknowledges) | **R/V** | C | | X |
| Verify isolations, gates, SIMOPS before start | I | C | **R/V** | **X** | X |
| Acknowledge briefing and conditions | **R** (each named worker) | I | I | | X |
| **Authorise start** | **X** | R if granted | R if granted | **X by default** | X |
| **Record work start** | **R** (performing authority) | X | X | **X** | X |
| Monitor, check-ins | I | **R** | R (inspections) | | X |
| Stop work | **R** (any named worker, D3-6) | R | R | R | X |
| Investigate, authorise resume | | | **R** | | X |
| Declare completion | **R** | I | I | | X |
| Verify handback | | **R/V** | V (isolation release) | | X |
| Close permit | **X** | R if granted | R if granted | R only by explicit grant | X |
| Configure users, sites, work types, policies | | | | **R/A** | X |
| Commercial subscription, billing | | | | own billing view only | **R/A** |

**Separation-of-duties rules (proposed; those marked *existing* are already enforced):** no one reviews or approves their own permit *(existing)*; one person decides at most one review step *(existing)*; no one activates or closes their own permit *(existing)*; the **issuer is not the requester**; for high tiers the **issuer is not a reviewer of the same permit**; the **verifier of a check is not the person who performed the work it covers**; the **performing authority is a named worker, never an administrator acting for them**; the Platform Owner has no role in any field stage.

**SYSTEM_ADMIN and ORG_ADMIN are not field authorities by default.** They administer people, sites, work types and policy. If a company chooses to give an Admin `permit.issue` (for example a very small site), that is an explicit, audited grant, recorded as an exception and visible in reports. This is a decision for HSE and the owner (D3-1), not an implementation default.

## 5. Preserving the existing features inside the lifecycle

See `02-feature-inventory-and-traceability.md`. In short: AI suggestions stay advisory in the risk assessment of the permit (stage 1 input) and stay off until their activation gates are met; the signed QR keeps its authorised-only-when-active rule; LOTO isolations and gates feed stage 3 and stage 6; SIMOPS is re-evaluated at issue, authorisation and start; stop work and controlled resume remain, with resume returning to re-verification; Zoom meetings support briefings and review but never count as attendance or authorisation; email notifications and the audit trail are extended with the new events; reports count the new statuses; commercial status never enters any of these transitions.

## 6. Suspension, shift handover and recovery paths

* **Stop work** (existing) keeps its case, evidence and Safety Officer resume authority; resume now returns to `ISSUED` (re-verification) rather than directly to `ACTIVE`. *This changes today's behaviour (active goes back to Safety review and then, on approval, is re-activated by an Admin); it is part of D3-5.*
* **Planned suspension** (shift end, weather): a distinct event, reversible by the Supervisor after re-checking conditions; not a stop-work case.
* **Handover:** outgoing and incoming performing authority both acknowledge; isolation ownership transfers by name (OSHA 1910.147 (f)(4) principle); stored with `permit_workers` and the audit log.
* **Expiry:** at the end of the window an `ACTIVE` permit becomes `EXPIRED`; the Supervisor must make the work safe; continuation needs an **extension** (`permit_extensions`, exists unused): request, re-verification of controls, re-issue by the issuer.

## 7. Notifications and audit events

| Event | Audit action | Notified (email today; in-app derived from records) |
|---|---|---|
| Issued / withdrawn | `PERMIT_ISSUED`, `PERMIT_ISSUE_WITHDRAWN` | requester, workers, supervisor |
| Pre-start check recorded / verified / failed | `PRESTART_CHECK_RECORDED`, `PRESTART_VERIFIED`, `PRESTART_FAILED` | workers, Safety Officer for safety items |
| Briefing recorded; worker acknowledged | `BRIEFING_RECORDED`, `WORKER_ACKNOWLEDGED` | supervisor |
| Start authorised / revoked | `START_AUTHORIZED`, `START_REVOKED` | workers, supervisor |
| Work started | `WORK_STARTED` | supervisor, Safety Officer |
| Completed / handback verified or failed | `WORK_COMPLETED`, `HANDBACK_VERIFIED`, `HANDBACK_FAILED` | supervisor, issuer |
| Deadlines | (system) validity ending soon, pre-start overdue | responsible role (existing expiry-alert setting extended) |

Existing events are kept unchanged, including the old `PERMIT_ACTIVATED` for permits under the legacy model.

## 8. Compatibility model (how this ships without breaking anything)

* A company-level setting `lifecycle_model = LEGACY | STAGED`, **default LEGACY** (today's behaviour exactly). Each permit stores the model it was created under, so permits in flight finish under the rules they started with.
* Existing `ACTIVE` permits are legacy permits: authorised and started in one act; they are never reinterpreted. Existing `APPROVED` permits stay legacy (activated by an Admin as today) unless HSE decides otherwise (D3-8).
* New statuses are strings; unknown statuses render neutrally in every client map until updated (`data-adapter.js`, `reports.js`, `work-assignments.js`, `worker-updates.js` and about 25 view files use display labels).

## 9. Decisions requiring qualified HSE approval (nothing is activated without them)

| ID | Decision | Options | Safety significance |
|---|---|---|---|
| D3-0 | Jurisdiction, industries, applicable standards and which of this model is mandatory versus good practice | owner states; HSE confirms | determines every other answer |
| D3-1 | Who is the authorised issuer | A (recommended): Safety Officer or a designated authorised person with `permit.issue`; B: the assigned Supervisor, not in the same review chain for high tiers; C: Admin (not recommended) | who authorises hazardous work |
| D3-2 | May issuer and start-authoriser be the same person; may the issuer also be the final approver | same allowed for standard tier only; always separate for high tier | separation of duties |
| D3-3 | Validity window, maximum validity per type, how early a permit may be issued, how long after issue a start remains valid | per type | exposure time |
| D3-4 | Is the Admin final approval still required, or only for a high tier; is a second approver needed for a high tier | tiered by `control_level` and residual risk | removes or keeps an approval |
| D3-5 | Resume path after stop work (always back to re-verification) and handling of suspended active work | proposed: re-verify | restart safety |
| D3-6 | Stop-work authority for every named worker | allow stop, never resume | safety-increasing |
| D3-7 | Pre-start content per work type | defined in D2 by HSE | the substance of verification |
| D3-8 | Treatment of permits approved but not yet activated at cutover | finish under legacy; or issue and verify; per permit | transition safety |
| D3-9 | Evidence retention period and form (photos, certificates) | per policy | records |
| D3-10 | Whether each named worker's acknowledgement is mandatory, and for group work who is primary | mandatory for all named workers | accountability |
| D3-11 | Whether the QR may show "issued, not started" | yes (never "authorised") | what a scan implies |
