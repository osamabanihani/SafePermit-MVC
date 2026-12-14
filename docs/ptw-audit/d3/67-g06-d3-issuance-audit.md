# 67 — G06: who issues, authorizes the start, extends and hands over a permit — code audit and decision questions

Status: **read-only audit (2026-12-01). No code, schema or configuration changed.** Not an HSE decision. Current-behavior statements come from `PermitLifecycle.cs`, `PermitConfiguration.cs` and `PermitsController.cs` on HEAD `11fc8cb`; the D3 design intent is in docs 01, 04, 05 and 16, which this note points to instead of repeating.

## 1. What exists today
| Topic | Current behavior (source) |
|---|---|
| Statuses | DRAFT, PENDING_SUPERVISOR_REVIEW, PENDING_SAFETY_REVIEW, PENDING_ADMIN_APPROVAL, APPROVED, ACTIVE, RETURNED_FOR_CORRECTION, REJECTED, STOPPED, EXPIRED, CLOSED, CANCELLED. |
| Review chain | Supervisor → Safety Officer → Admin, one role per stage. |
| Issue and start | `POST permits/{id}/activate` is a single act: it needs `permit.activate` (Admin), not the requester, status APPROVED, planned start reached, planned end not passed, complete approvals, acceptable risk, complete checklist and no safety blockers. It sets `ActualStartAt`, `IssuedAt` and `IssuedById` together (the lifecycle comment says "issue and start in one act"). |
| Pre-start, briefing, individual acknowledgement | None. |
| Extension | None. A permit that passes its planned end becomes EXPIRED by the system. |
| Handover (shift or person) | None. |
| Handback / completion | `close` exists (ACTIVE → CLOSED), with the closure blockers and the final report. |
| Stop and resume | Implemented (Stop Work, controlled resume back to a review stage). Work that was active returns to the safety review. |
| D3 design | Documented (docs 01, 04, 05, 16 P5/P6) but deliberately not enabled; roadmap says live transitions wait on HSE approval gates. |

## 2. Decisions needed before any D3 transition is built
1. **Issuer.** Is the issuer a separate appointed person (for example an area authority) or the Admin as today? Doc 05 holds the identity decision; it is not closed.
2. **Authorization to start vs issue.** Are they two acts by two people, and who performs the pre-start check on site?
3. **Independence.** Which combinations are forbidden (requester = issuer, issuer = authorizer, authorizer = worker)? Today only requester ≠ activator is enforced.
4. **Briefing and acknowledgement.** Must each named worker acknowledge their own permit revision before start? Where is it stored and how does a change of workers invalidate it?
5. **Extension.** Who may extend, how long, how many times, and what must be re-verified (gas, isolation, SIMOPS, competence, weather)? Does an extension create a new permit revision or a new permit?
6. **Handover.** Shift handover and replacement worker: transfer or new permit? What must the incoming person verify and sign?
7. **Planned suspension.** Is it a distinct state from STOPPED?
8. **Cutover.** How are in-flight LEGACY permits treated; is there a pilot company with qualified HSE oversight (roadmap P6)?
9. **State names.** Proposed names (for example READY_FOR_WORK vs READY_TO_START) must be fixed before any status constraint is touched.

Answers to 1–9 belong to the HSE manager and the site operations authority.

## 3. What stays as is
No new statuses, transitions, appointments, authority grants or D3 activation until the answers exist. The LEGACY flow, Admin activation and Stop Work remain unchanged. When decisions arrive, work follows the roadmap: complete vertical slices, additive reviewed migrations only, dual-model regression and tenant/site tests, no customer rollout merely because tests pass.

G06 stays **open — waiting for policy**. Related: G05 (doc 66) and Plan 62 M3/M4, which depend on the same authority model.
