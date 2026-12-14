# F. Workflow redesign specification

A controlled redesign of the affected modules, in the smallest coherent steps. **Section 8 lists what is implemented; everything else is a specification awaiting HSE and owner decisions.** Nothing here removes an existing check.

## 1. Concept model and relationships

```mermaid
erDiagram
    WORK_REQUEST ||--o| TASK : "becomes (if a permit is required)"
    TASK ||--|{ TASK_WORKER : names
    TASK ||--|{ TASK_HAZARD : "planned hazards and controls"
    TASK ||--|{ PERMIT : "one per named worker"
    PERMIT ||--|{ RISK_ASSESSMENT : "hazards, initial and residual"
    PERMIT ||--|{ PERMIT_CHECKLIST_RESPONSE : "type-specific items"
    PERMIT ||--|{ PERMIT_APPROVAL : "review cycle steps"
    PERMIT ||--o{ PERMIT_ISOLATION : LOTO
    PERMIT ||--o{ PERMIT_SAFETY_GATE : "required evidence"
    PERMIT ||--o{ PERMIT_EXTENSION : "extend (table exists, unused)"
    PERMIT ||--o{ PERMIT_SUSPENSION : stop-work
    PERMIT ||--o{ STOP_WORK_CASE : investigation
    PERMIT ||--o| COMPLETION_REPORT : closure
    PERMIT_TYPE ||--|{ CHECKLIST_TEMPLATE : "per type"
    PERMIT_TYPE ||--|{ PERMIT_TYPE_APPROVAL_STEP : "tiered chain (stored, not yet used)"
```

New entities proposed: `work_requests` (what/why/who asked, "permit required" determination with reason), `permit_prestart_checks` (check, evidence, verified by), `permit_acknowledgements` (worker, time), `permit_handovers`. Reuse `permit_extensions`. Everything else exists.

## 2. State machines

Part 2 of [C-lifecycle-state-machine.md](C-lifecycle-state-machine.md) defines the proposed states and transitions (issue, ready, started, suspension, handover, extension, completion). Each transition there lists actor, preconditions and evidence. Failure behaviour for every transition: the server returns a stable error code, changes nothing (all writes are one transaction with a version guard), and the UI shows the reason and the responsible person.

## 3. Business invariants (server-side, transactional)

| Invariant | Today | After the specification |
|---|---|---|
| No work start without authorisation | Admin click sets active | Start is recorded by the performing authority after pre-start verification |
| No activation with unresolved mandatory controls | Gates, isolations, conflicts, stop-work, competence, high residual risk block | Plus the work type's mandatory controls (isolation flag implemented; gas test, fire watch, rescue as structured gate types) |
| No self-approval | Reviews: yes. Activation and closure: **fixed** | Plus issuer is not a reviewer of the same permit for high tiers |
| No restart without release checks | Resume needs closed case, evidence, Safety Officer | Resume returns to pre-start, not directly to active |
| No work after expiry without reauthorisation | Expiry job marks expired | Extension or re-issue with re-verification |
| No closing unfinished obligations | Open case and applied isolations block | Plus handback verification, temporary controls removed |
| No silent overwrite of approval history | Immutable review-cycle snapshots, versioned writes | Unchanged |
| No cross-company access | Enforced | Unchanged |

## 4. Work-type requirements instead of one-size-fits-all

Per work type (electrical, hot work, height, confined space, excavation, general): a checklist template and a set of mandatory controls with who verifies them and what evidence is needed. Examples to be defined **by qualified HSE reviewers, not by engineers**: isolation and zero-energy proof for electrical; fire watch and flammables clearance for hot work; gas test, attendant and rescue plan for confined space; services location and shoring for excavation; fall protection and rescue for height. The `requires_isolation` flag is the first such control now effective. `control_level` should select the approval tier (for example HIGH adds a second approver and no same-person issue).

## 5. Risk assessment

Keep the 5x5 matrix, but (a) read the acceptable-residual limit from the matrix, (b) require evidence for controls the type marks critical, (c) require reassessment on a recorded change of conditions, (d) show initial and residual levels side by side at review. Risk classification stays deterministic and human; the AI feature remains advisory and cannot change risk or permits.

## 6. Commercial and operational separation (policy to be approved)

1. Billing status never changes a permit's status, edits operational records or blocks stop-work, resume, completion or closure.
2. A lapsed or suspended subscription may first restrict *creation of new tasks and permits* after a stated grace period, with a clear message; reading, stopping, resuming, completing and closing remain available so that live work is always handled safely.
3. Nothing is deleted on cancellation; records are retained and exportable for a defined period.
4. Platform Owner sees commercial data and company *metadata* only; never permits, hazards, incidents or audit of a company.
5. Add the missing lifecycle: subscription renewal, suspension, cancellation, each audited, none triggering operational effects beyond item 2.

## 7. Transactions, concurrency, idempotency

Already present: optimistic `version` on permits, tasks and safety records; serialised permit creation with unique server numbers; idempotent commercial writes; webhook de-duplication. Extend the same pattern to the new transitions; extension and handover must be single-transaction and version-checked.

## 8. What this audit implemented

| Item | Where | Effect |
|---|---|---|
| Work-type isolation requirement enforced, manageable through the permit-type API, audited, default off | `SafetyService.ReviewAsync`, `PermitTypesController` | A type with the flag cannot pass Safety, final approval or activation without a verified isolation |
| No self-activation or self-closure | `PermitsController.Activate`, `Close` | `SELF_AUTHORIZATION` |
| Worker Work assignments page layout | `wwwroot/worker/tasks` | Layout restored; guard test added |
| Tests | `PermitsTests.WorkflowRules.cs`, `ui-worker-layout.test.cjs`, `WorkspaceAssetTests.cs` | 4 + 7 + 3 |
