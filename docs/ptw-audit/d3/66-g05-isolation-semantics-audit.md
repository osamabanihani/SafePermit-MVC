# 66 — G05: isolation (LOTO) requirements and release semantics — code audit and decision questions

Status: **read-only audit (2026-12-01). No code was changed.** Nothing here is an HSE decision. Every "current behavior" statement comes from reading `SafetyService.cs` and `SafetyController.cs` on HEAD `610d0b2`; none was re-proved by a new test in this slice. Items marked *to confirm* were not traced to the end.

## 1. What the system enforces today

| Topic | Current behavior (source) |
|---|---|
| When an isolation is required | `ReviewAsync`: the checklist item `loto` answered YES, **or** the permit type has `RequiresIsolation`; and the permit is **not** in PENDING_SUPERVISOR or RETURNED. So it is required at PENDING_SAFETY, PENDING_ADMIN, APPROVED, ACTIVE (and later review points). |
| What satisfies it | At least one isolation exists and every isolation is VERIFIED or released (`toVerify` counts only PENDING). The blocker text is "LOTO isolation verification required". |
| States | PENDING → VERIFIED → released (stored as `CLOSED`). Only these two transitions exist. |
| Who records / verifies / releases | A Safety Officer for the permit's site with the `SafetyManage` permission. Admin has no separate path. Evidence is free text, minimum 10 characters. |
| Permit state limits | Refused only when the permit is in a finished status. A release is allowed while the permit is ACTIVE. |
| Closure | `ClosureBlockerAsync`: blocks while an isolation is VERIFIED (applied) or a stop-work case is open. It does not itself check "required but never recorded" (*to confirm* whether another closure path calls `ReviewAsync`; it is called at `PermitsController.cs` lines 323 and 369). |
| Resume after stop work | `DecideResume` re-runs `ReviewAsync`; any blocker other than the stop/resume ones refuses the resume. |
| Automation | None. Verification and release are always a person's action with their own evidence. |

## 2. Observations that need a safety decision (not defects declared by this audit)

1. **Release while work is active.** A VERIFIED isolation can be released on an ACTIVE permit. After release the isolation counts as satisfied in `ReviewAsync`, so an active permit with all isolations released shows no LOTO blocker. Is that intended, or should release require that work has stopped or the permit has been closed or suspended?
2. **Released counts as "verified" for later gates.** For resume, activation or a later approval, should a released isolation satisfy the requirement, or must a currently applied and verified isolation exist?
3. **No separation of duties.** The officer who creates an isolation can verify and release it. Is a second person (independent verifier) required for any stage or permit type?
4. **No time bound.** Verification never expires; a long-lived permit keeps an old verification. Is re-verification required (per shift, per validity period, after a stop or suspension)?
5. **Stop work does not touch isolations.** Stopping and resuming leaves isolation states as they were. Must resume require re-verification?
6. **Stage matrix.** Today one rule applies from PENDING_SAFETY onward. Does the company need different requirements per stage (for example "recorded" before Safety approval, "verified" before final approval or activation, "released" before closure)?
7. **Closure completeness.** Closure only blocks an applied isolation. Should it also block when isolation was required and nothing was ever recorded?
8. **Evidence quality.** Only text length is checked. Is a structured record (isolation points, lock and tag identifiers, who applied) required?
9. **Authority.** Which role may release: the same site Safety Officer only, or also the isolation authority, supervisor or Admin?

## 3. What this audit cannot decide
Stage requirements, the meaning of release, independence of verifier, re-verification cadence and required fields are safety-policy choices owned by the authorized isolation engineer with HSE. Until they decide, the existing behavior stays as is: no re-defining release, no extra stage checks, no new authority grants, no automatic verification or release.

## 4. Suggested way to settle it
Send questions 1–9 to the isolation engineer / HSE with the table above. For each answer record: rule, stages it applies to, permit types affected, who may act, and what evidence is mandatory. Implementation then becomes a normal slice: tests for each stage and role first, no migration unless structured fields (item 8) are chosen, and compatibility with existing permits decided up front.

G05 stays **open — waiting for policy**. Related: Plan 62 M3 (LOTO management UI) depends on these answers.
