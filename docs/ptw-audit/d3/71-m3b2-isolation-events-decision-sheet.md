# M3-b2 decision sheet: isolation execution, verification and release records (proposal only)

Date: 2026-12-03. **Nothing here is approved or implemented.** Source: design 70 sections 3.1, 5.3 and 9. No HSE policy is assumed.

## 1. The line that must not blur

| | Recording a human statement (what M3-b2 would add) | Granting operational authority (not proposed) |
|---|---|---|
| Meaning | "User X recorded, at server time T, this statement about revision N" | The system accepts that a person may isolate, verify or release, or that work may proceed |
| Effect | None on isolation status, legacy Verify/Release, gates, closure, permit status or Stop Work | Any gate, status change, block or permission |
| Needs | Owner authorization to build; DBA approval of the table | Written, qualified HSE decision |

An event of kind `VERIFICATION` is not the legacy `VERIFIED` status, and a `RELEASE` statement releases nothing.

## 2. Proposed events (append-only; a mistake is corrected by a new event pointing at the old one)

| Event | What the recorder states | Required to record (design default) | Optional | Not established by it |
|---|---|---|---|---|
| `EXECUTION` | Isolation steps were applied for a revision (or one point) | Recorded revision; statement of at least 10 characters; session user and server time | Point; lock/tag identifier as typed; asserted time (not more than 5 minutes in the future); performer | That a lock exists, fits or holds |
| `VERIFICATION` | A check was made and what was observed | Same | Same | Zero energy, independence or competence |
| `RELEASE` | Isolation was removed | Same | Same | That re-energisation is safe or permitted |

Not proposed: plan approval, a try-out/zero-energy event type, lock transfer, shift handover, long-term or shared isolation (M4), attachments.

## 3. Who may record

| Role | Proposed under current authority | Anything more needs |
|---|---|---|
| Safety Officer for the site with `safety.manage` | May record all three statements | — |
| Worker, Supervisor | Read only | D-ACTORS (HSE) |
| Isolator / authorised person / second person | No such role or grant exists in SafePermit | D-ACTORS, D-ASSIGN (HSE and operating company) |
| ORG_ADMIN, SYSTEM_ADMIN | Read only | New authority decision |
| PLATFORM_OWNER | No access | — |

## 4. Evidence and competence

* Proposed: free-text statement only. No competence is recorded, checked or inferred. `SafetyPassport` is training evidence per site, not task authorization.
* "Performed by" is only what the recorder says. If blank, the page shows "not stated"; the recorder is never assumed to be the performer.
* Open: whether a named user may be selected (D-ASSIGN), what proof a verification needs (instrument, reading, photo), per point or whole isolation.

## 5. A newer plan revision

Design default: facts only. An event stays attached to the revision it was recorded against, shown as "recorded against revision N; revision M exists". Nothing is invalidated, copied forward or re-verified. Open under **D-STALE**:

1. May a new event be recorded against a superseded revision, including a release of what was applied under it?
2. Does an earlier verification still count after any change, only after a change to that point, or never?
3. Must anyone be notified or must work stop? (Any "yes" is operational policy and gating, outside M3-b2.)

## 6. Questions requiring a qualified HSE answer

| Id | Question | If unanswered |
|---|---|---|
| D-ACTORS | Who may record execution, verification, release? | Safety Officer only |
| D-ASSIGN | Who may be named as performer; what competence evidence? | No user selection, no competence claim |
| D-INDEP | Must executor, verifier and plan recorder differ? | No independence claimed or enforced |
| D-STALE | What does a new revision do to earlier events? | Display only |
| D-COUPLE | May any event ever set legacy `VERIFIED`/`CLOSED` or affect a gate? | Never |
| D-VOCAB (isolation engineer) | Energy types, lock/tag format, inventory | Free text, unchecked |
| Release preconditions, try-out, partial release | What must be true before a release statement is meaningful? | Statement only |
| G05 items 1 to 9 (doc 66) | Remain open | Unchanged |

## 7. Owner and DBA decisions before any M3-b2 code

1. Fix the M3-b1 display defects in the gap register first (translated stored values; off-screen dialog messages). Fixed in `cb14571`; acceptance passed on `624126d`. The other open items in the register are not closed by that.
2. Free text (statement, performer, note) can contain names and is visible to Workers and Supervisors, while D-NAMES hides account names from them. Accept, warn the author, or restrict the text.
3. Whether to store the recorder's role at the time of recording. M3-b1 does not (see design 70 section 13). Existing rows must not be back-filled with a role that was not stored.
4. Delta A events table: DBA approval, delivery by script or EF, and a rollback that refuses to remove rows (M3-b1 does not yet have this).
5. Whether a switch separate from the plan switch is wanted.

Answering section 7 and authorising the work would allow building statements only. It would not answer section 6.
