# C. Permit lifecycle state machine

Part 1 is what the server enforces now (verified in code and by tests). Part 2 is the recommended extension; **none of Part 2 is implemented**, and each marked item needs HSE and owner review first.

## Part 1: current states and transitions

All changes to an existing permit's status go through `PermitService.TransitionAsync`, which checks the legacy transition table and requires a transaction. Its UPDATE matches the expected source status and version. A lost race returns "stale" and changes nothing. The transaction commits the status, audit row and queued notifications together. `PermitTransactions` restores tracked values after rollback so the SQL Server execution strategy can retry the whole operation. New permits are initially inserted as `DRAFT` through the existing creation endpoint.

| # | From | To | Actor (guard) | Preconditions | Evidence | Audit |
|---|---|---|---|---|---|---|
| 1 | (task `RELEASED`) | `DRAFT` | the named Worker (`permit.create`, site scope) | task released and names the worker; end in the future; type active; no other live permit of this worker on the task | none | `PERMIT_CREATED` |
| 2 | `DRAFT` / `RETURNED` | `PENDING_SUPERVISOR_REVIEW` | the requester | readiness (details, risk acceptable, ten checklist answers, required items not "No"); task still released; type active | snapshot of the submission | `PERMIT_SUBMITTED` / `PERMIT_RESUBMITTED` |
| 3 | `PENDING_SUPERVISOR_REVIEW` | `PENDING_SAFETY_REVIEW` | the **assigned** Supervisor in scope (`permit.review.supervisor`); not the requester | risk acceptable, checklist complete, safety review clear *except* LOTO is not yet demanded at this stage | comment optional | `PERMIT_APPROVE` |
| 4 | `PENDING_SAFETY_REVIEW` | `PENDING_ADMIN_APPROVAL` | a Safety Officer in scope (`permit.review.safety`); not the requester or a previous decider | all gates verified, LOTO isolation verified or released where required, no open stop-work, no competency or SIMOPS blocker, no unreviewed high residual risk | gate and isolation evidence text (10+ chars) | `PERMIT_APPROVE` |
| 5 | `PENDING_ADMIN_APPROVAL` | `APPROVED` | a company-wide Admin (`permit.approve.admin`); not the requester or a previous decider | as 4; schedule not passed | none | `PERMIT_APPROVE` |
| 6 | any pending step | `RETURNED_FOR_CORRECTION` | the reviewer of that step | comment 5+ chars | the comment | `PERMIT_RETURN` |
| 7 | any pending step | `REJECTED` | the reviewer of that step | comment 5+ chars | the comment | `PERMIT_REJECT` |
| 8 | `APPROVED` | `ACTIVE` | a company-wide Admin (`permit.activate`); **not the requester (new rule)** | planned start reached, end not passed, three approvals complete, risk and checklist valid, safety review clear | none | `PERMIT_ACTIVATED` |
| 9 | `ACTIVE` | `CLOSED` | a company-wide Admin (`permit.close`); **not the requester (new rule)** | no open stop-work case; no isolation still applied; note 10+ chars; acknowledged completion report or explicit exception | closure note | `PERMIT_CLOSED` / `PERMIT_CLOSED_WITHOUT_REPORT` |
| 10 | `APPROVED` / `STOPPED` | `CANCELLED` | a company-wide Admin | reason 3+ chars | the reason | `PERMIT_CANCELLED` |
| 11 | pending, `APPROVED`, `ACTIVE` | `STOPPED` | requester (`permit.stop`), task supervisor, Safety Officer in scope, Admin | no open case; title and condition text | the unsafe-condition text | `PERMIT_STOPPED` |
| 12 | `STOPPED` | previous status (`ACTIVE` goes to `PENDING_SAFETY_REVIEW`) | Safety Officer with resume authority | case closed with evidence; resume requested with rationale; other blockers clear; end not passed | evidence text | `RESUME_*` |
| 13 | `APPROVED`, `ACTIVE`, `STOPPED` | `EXPIRED` | the system | planned end passed | none | `PERMIT_EXPIRED` (system) |

Work-type setting (new, opt-in): when `permit_types.requires_isolation` is true, row 4, 5 and 8 additionally require a verified LOTO isolation regardless of the checklist answer.

Business invariants already enforced server-side: version-checked writes; no review of own permit; one person decides at most one step; the previous steps must be approved; editing is locked once submitted (a change after approval needs a return and a new cycle, so approvals are not carried over); numbering is server-issued and unique; site scope and company isolation on every read and write.

## Part 2: recommended additions (not implemented; HSE review required)

| Proposed state or event | Why | Actor | Guards and evidence |
|---|---|---|---|
| `ISSUED` (replaces "approved means ready") | separate technical approval from formal issue | authorised issuer (new permission, not the requester or a reviewer of the same permit) | valid window within the type's maximum; issue recorded with who and when |
| `READY_FOR_WORK` (pre-start) | the authority to start belongs to the people who verify site conditions | Supervisor verifies; each worker acknowledges | isolations verified, gas test where the type requires it, area inspected, toolbox talk recorded with attendees, competence valid |
| `ACTIVE` = "work started" | a recorded fact, not an office click | the performing authority (worker) | pre-start complete; start timestamp and actor |
| `SUSPENDED` vs `STOPPED` | stop-work is an event with a case; suspension (for example shift end, weather) is planned and reversible | Supervisor or Safety Officer | reason; conditions to resume |
| Handover (`ACTIVE` stays, record added) | continuity at shift change | outgoing and incoming performing authority, Supervisor | safe state recorded; isolations transferred by name |
| Extension (`permit_extensions`, unused table) | time beyond the planned end must be re-authorised | requester asks; issuer and Safety Officer approve | controls re-verified; new end within the type's maximum; previous approvals shown, not reused silently |
| `COMPLETED` before `CLOSED` | distinguish "work finished" from "permit closed" | worker declares, Supervisor verifies handback, issuer closes | tools and people accounted for, temporary controls removed, isolations released by their owners |
