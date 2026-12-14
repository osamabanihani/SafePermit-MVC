# A. AS-IS workflow map

Reconstructed from the code, not the documentation. File names are under `src/SafePermit.Web` unless stated.

## Modules and what they really do

| Module | Users | Trigger | Data | Effect | Key code |
|---|---|---|---|---|---|
| **Task (work request + plan + assignment)** | Supervisor creates; Safety Officer recommends hazards; Supervisor releases; named Workers see it | Supervisor creates a task | title, scope, work type, site, area, schedule, hazards with initial and residual ratings, named workers | Stages `AWAITING_SAFETY` then `RECOMMENDED` (or `RETURNED`) then `RELEASED`. Release lets each named worker prepare a permit. Optional task meeting (video) | `Controllers/TasksController.cs`, `Controllers/TaskMeetingsController.cs`, entity `WorkTask` |
| **Permit preparation** | Named Worker only | Worker creates a permit for a released task | details (workers, tools, PPE, emergency), worker-added hazards, ten-item checklist | Draft permit with server number `PTW-nnnn`; baseline risk rows copied from the task's hazards; optimistic `version` on every write | `Permits/PermitsController.cs` Create/Details/Risk/Checklist |
| **Submission** | Worker | Submit | validates risk, checklist, task still released, type active | `PENDING_SUPERVISOR_REVIEW`, review cycle, immutable snapshot of what reviewers judge, three approval step rows | `Submit` |
| **Review chain** | Assigned Supervisor, then Safety Officer, then company-wide Admin | Each decision | decision approve/return/reject + comment | Each step by a different person; no self-review; approve re-checks risk, checklist and the safety review; return or reject closes the cycle | `Decide`, `MayDecideAsync` |
| **Safety records** | Safety Officer | Added during or after review | gates (named evidence), isolations (LOTO), risks, inspections, actions, incidents, SIMOPS conflicts, passports | Unverified gates, unverified or missing isolations, open stop-work, open conflicts, expired or unverified competency, high residual risk each block approval and activation | `Permits/SafetyService.cs`, `SafetyController.cs`, `SafetyRecordsController.cs` |
| **Activation** | company-wide Admin (`permit.activate`) | Activate an approved permit | none beyond the checks | Re-runs all checks; requires planned start reached and end not passed; sets `ACTIVE`, `actual_start_at`, `issued_at`, `issued_by` | `Activate` |
| **Stop work and resume** | Requester, task supervisor, in-scope Safety Officer, Admin may stop; Safety Officer closes the case with evidence and decides resume | Stop | case, suspension (remembers previous status), reason | `STOPPED`; resume needs a closed case, a request, and Safety approval; `ACTIVE` returns to `PENDING_SAFETY_REVIEW` | `SafetyController` stop-work/resume |
| **Expiry** | system | background job | planned end | `APPROVED`, `ACTIVE`, `STOPPED` past planned end become `EXPIRED`, audited as a system action | `PermitExpiryService` |
| **Completion report and closure** | Worker reports; Supervisor acknowledges; Admin closes | Report, review, close | report with hazard controls, incidents (auto-opens an incident) | Admin closes an `ACTIVE` permit if no open case and no applied isolation, with a note; needs an acknowledged report unless closed as an explicit exception | `SubmitReport`, `Close` |
| **Cancel** | Admin | Cancel | reason | only `APPROVED` or `STOPPED` become `CANCELLED` | `Cancel` |
| **Platform Owner commercial** | Platform Owner only | demo request, owner actions | company, quote, agreement ("subscription"), invoice, payment, setup confirmation | records and Stripe or manual payment; no effect on permits | `Commercial/*` |

## Real permit lifecycle today

```mermaid
stateDiagram-v2
    [*] --> DRAFT: worker creates (task RELEASED, worker named)
    DRAFT --> PENDING_SUPERVISOR_REVIEW: worker submits
    RETURNED_FOR_CORRECTION --> PENDING_SUPERVISOR_REVIEW: worker resubmits
    PENDING_SUPERVISOR_REVIEW --> PENDING_SAFETY_REVIEW: supervisor approves
    PENDING_SAFETY_REVIEW --> PENDING_ADMIN_APPROVAL: safety approves (blockers must be clear)
    PENDING_ADMIN_APPROVAL --> APPROVED: admin approves
    APPROVED --> ACTIVE: admin activates (issue = start)
    ACTIVE --> CLOSED: admin closes
    PENDING_SUPERVISOR_REVIEW --> RETURNED_FOR_CORRECTION: return
    PENDING_SAFETY_REVIEW --> RETURNED_FOR_CORRECTION: return
    PENDING_ADMIN_APPROVAL --> RETURNED_FOR_CORRECTION: return
    PENDING_SUPERVISOR_REVIEW --> REJECTED: reject
    PENDING_SAFETY_REVIEW --> REJECTED: reject
    PENDING_ADMIN_APPROVAL --> REJECTED: reject
    PENDING_SUPERVISOR_REVIEW --> STOPPED: stop work
    PENDING_SAFETY_REVIEW --> STOPPED: stop work
    PENDING_ADMIN_APPROVAL --> STOPPED: stop work
    APPROVED --> STOPPED: stop work
    ACTIVE --> STOPPED: stop work
    STOPPED --> ACTIVE: resume approved (goes via PENDING_SAFETY_REVIEW)
    APPROVED --> CANCELLED: admin
    STOPPED --> CANCELLED: admin
    APPROVED --> EXPIRED: planned end passed
    ACTIVE --> EXPIRED: planned end passed
    STOPPED --> EXPIRED: planned end passed
```

## One trace end to end (Frontend, API, rules, database, authorisation, audit, UI)

1. **Task** (Supervisor, `supervisor/assignments`): `POST /api/tasks` requires the supervisor role and site scope; writes `tasks`, `task_workers`, `task_hazards`; audit `TASK_CREATED`; the task waits at `AWAITING_SAFETY`. Safety Officer `POST /api/tasks/{id}/recommendation` (`task.recommend`) records the hazards the supervisor must accept; Supervisor `POST /api/tasks/{id}/release`. UI states: the worker only sees `RELEASED` tasks that name them.
2. **Permit** (Worker, `worker/tasks` then `create-permit/*`): `POST /api/permits {taskId}` requires a released task naming the worker, `permit.create`, site scope, a future end and an active type; one live permit per worker per task (serialised in the server and tested under concurrent requests). Details, risk and checklist are `PUT`s guarded by `Editable` states (draft and corrections) and by version. Audit `PERMIT_CREATED`, `PERMIT_*_SAVED`.
3. **Submit**: re-validates, locks editing by status, writes `permit_review_cycles` with a JSON snapshot and three `permit_approvals` rows, audit `PERMIT_SUBMITTED`, notifies the supervisor.
4. **Review**: `POST /api/permits/{id}/decision`. The server checks the stage, the version, the reason text for return or reject, self-review, role, site scope, permission, the *assigned* supervisor, previous steps approved, and that one person decides at most one step; approval re-checks schedule, risk, checklist and the safety review. Everything is one transaction with a version guard. Audit `PERMIT_APPROVE|RETURN|REJECT`; UI follows the status the server returns.
5. **Activate / close / stop / resume / expire** as in the table; all transitions go through the optimistic `TransitionAsync`.

## Where the real system differs from the intended process

| Intended (documents, UI wording) | Actual |
|---|---|
| Work type drives safety requirements ("Safety review: Required", gas test, isolation flags) | The flags are stored and never read; the API view returns constants; `control_level` changes nothing |
| LOTO required for isolation work | Required only when the worker answered "yes" to the LOTO checklist item |
| Matrix configurable | The matrix and its `max_acceptable_residual` are stored and snapshotted; the check uses a literal `< 10` |
| Permit issue and start are distinct | One Admin click does both |
| Toolbox talk before work | A checklist promise, never verified; task meetings are not linked to the permit |
| Extensions, handover | Table exists (`permit_extensions`), no code |
| "Stop work authority" | Limited to the requester, task supervisor, Safety Officers in scope and Admins |
