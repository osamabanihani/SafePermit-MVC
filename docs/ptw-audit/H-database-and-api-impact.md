# H. Database and API impact

## Implemented in this audit: no schema change, backward compatible

| Change | Database | API |
|---|---|---|
| Enforce `permit_types.requires_isolation` | None: the column already existed (default 0), so existing types behave exactly as before | `PermitTypeRequest.requiresIsolation` (optional, omitted = unchanged); `PermitTypeView.requiresIsolation` (new trailing field, default false). Old clients that ignore the field keep working |
| No self-activation or self-closure | None | `POST /api/permits/{id}/activate` and `/close` can return 403 `SELF_AUTHORIZATION` |
| Worker layout fix | None | None (a static stylesheet) |

Rollback: revert the commit; no data or migration is involved. A company that turned the flag on loses only the enforcement.

## Proposed (not implemented), in order of value

| Change | Schema | API | Notes |
|---|---|---|---|
| Structured gate types (`GAS_TEST`, `FIRE_WATCH`, `RESCUE_PLAN`, `SERVICES_CHECK`) and enforce `requires_gas_test` | add `kind` to `permit_safety_gates` (nullable, default null); no data rewrite | gate create accepts `kind`; review blockers name the missing kind | additive migration; rollback = drop column (loses only the kind label) |
| Type-specific checklist templates | `checklist_templates` already has `permit_type_id`; add seed data per type, authored by HSE | permit checklist endpoint returns the type's items instead of the fixed ten | the answers table already references a template item, so it generalises |
| Read the matrix's acceptable residual | none | none | one-line behavioural change; needs owner agreement that 9 stays the default |
| Tiered approvals from `control_level` | use `permit_type_approval_steps` (exists; currently ignored by the state logic) | `decision` endpoint reads the steps instead of the hard-coded chain | HSE decision; the review-cycle snapshot already stores the steps used |
| Pre-start, issue, recorded start | new `permit_prestart_checks`, `permit_acknowledgements`; add `issued` and `ready` statuses (status is a string column, so no schema break); `issued_at`/`issued_by` and `actual_start_at` already exist | new endpoints: issue, prestart verify, acknowledge, start | **changes who authorises work: HSE decision first**; existing `ACTIVE` permits stay valid |
| Extension and handover | use `permit_extensions`; add `permit_handovers` | request, approve, handover endpoints | re-verification of controls on extension |
| Stop-work by any named worker | none | `MayStopAsync` widened for stop only | safety-increasing; still a policy decision |
| Work requests | new `work_requests`; task gains nullable `work_request_id` | request endpoints | optional step in front of tasks |
| Subscription lifecycle | add status and dates to the agreement; audit events | owner endpoints for renew, suspend, cancel | must implement the policy in F section 6 and test that no operational record changes |

## Backward compatibility rules for any future change

Status values are strings; adding states must not break old readers (the UI maps unknown statuses to a neutral label). Existing permits, approvals, review-cycle snapshots and audit rows are never rewritten. New requirements apply to permits *submitted after* they are enabled, except safety blockers that must apply to live work.
