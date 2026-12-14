# D. Roles, responsibilities and separation of duties

Implemented roles (from `ReferenceDataSeeder`): **WORKER, SITE_SUPERVISOR, SAFETY_MANAGER ("Safety Officer"), ORG_ADMIN ("Admin"), SYSTEM_ADMIN ("Admin (installer)"), PLATFORM_OWNER.** No new role is needed: the gaps are in what the existing roles are asked to verify, not in missing roles.

## What each role is and does today

| Role | Scope | Permissions (as seeded) | Owns today |
|---|---|---|---|
| WORKER | organisation or site | permit.create, permit.read.own, permit.correct, permit.stop, completion.submit | Prepares and submits own permits, corrects returns, stops own permit, files the work report |
| SITE_SUPERVISOR | organisation or site | task.manage, permit.review.supervisor, completion.review | Creates and releases tasks, names workers, first review, acknowledges reports |
| SAFETY_MANAGER | organisation or site | task.recommend, permit.review.safety, safety.manage, stop.resume.decide | Recommends hazards, second review, gates, isolations (LOTO), SIMOPS, incidents, resume decisions |
| ORG_ADMIN | company-wide only (a site-limited grant is not an Admin) | user.manage, site.manage, settings.manage, permit.approve.admin, permit.activate, permit.close | People, sites, work types; final approval; **activation**; **closure**; cancellation |
| SYSTEM_ADMIN | company-wide | same as Admin | Created once by the installer; cannot be assigned from the employee form |
| PLATFORM_OWNER | system | **none** (role key only) | Commercial workspace; hidden from company user lists; no company data |

## Responsibility matrix (R = does, A = accountable, C = consulted, I = informed, V = verifies)

| Stage | Worker | Supervisor | Safety Officer | Admin | Platform Owner |
|---|---|---|---|---|---|
| Plan job, hazards, assign workers | C | **R/A** | C (recommends) | I | |
| Recommend hazards and controls | | C | **R** | | |
| Release task | I | **R/A** | | | |
| Prepare permit (details, risk, checklist) | **R/A** | C | | | |
| Technical review | | **R** | | | |
| Safety review, gates, isolation, SIMOPS | | | **R/V** | | |
| Final approval | | | | **R** | |
| Issue / activate (start recorded) | I | | | **R** (gap: should be issuer plus field start) | |
| Pre-start verification | | | | | (not implemented) |
| Monitor active work | | **R** (view only; no records) | C | | |
| Stop work | R (own) | R | R | R | |
| Investigate and close stop-work case | | | **R/V** | | |
| Authorise resume | | | **R** | | |
| Completion report | **R** | V (acknowledges) | | | |
| Close permit | | | C (isolation release) | **R** | |
| Users, sites, work types, settings | | | | **R/A** | |
| Quotes, agreements, invoices, payments | | | | (own billing view) | **R/A** |

## Separation-of-duties rules (enforced now unless marked)

| Rule | Status |
|---|---|
| Nobody reviews or approves a permit they requested | Enforced (`SELF_REVIEW`) |
| One person decides at most one step of a review cycle | Enforced (`REVIEWER_ALREADY_DECIDED`) |
| Only the supervisor assigned to the permit may give the supervisor approval | Enforced (`NOT_ASSIGNED_SUPERVISOR`) |
| Safety gates, isolations, cases and resume are Safety Officer only; Admin cannot verify them | Enforced (tests show Admin forbidden) |
| **Nobody activates or closes a permit they requested** | **Enforced since this audit** (`SELF_AUTHORIZATION`) |
| A site-limited Admin grant is not an Admin | Enforced |
| Platform Owner cannot read or write company operational data; company roles cannot use `/api/owner` | Enforced (tests in `CommercialTests`) |
| The approver of the final step cannot also issue the permit | **Not enforced** (the same Admin may approve and activate); recommended where the work type's tier is high |
| Anyone on the job may stop work | Not enforced (see E-05) |
| Isolation owner releases their own isolation, with a second check | Not enforced (any Safety Officer can release) |

## Detected issues

* **Admin carries too much for a PTW system:** approval, activation, closure and cancellation of field permits plus user, site and settings administration. Office administration should not stand in for field verification. Recommendation in F: keep Admin for configuration and exceptions, move *issue* to a permission that can be given to the Supervisor or a named authorised issuer, and move *start* to the performing authority. **Needs owner and HSE decision.**
* **No role owns pre-start verification** or handback verification (the supervisor acknowledges a report, nothing more).
* **Active-work monitoring has no owner:** Supervisor "Active supervision" is a list; there are no recorded checks or condition-change records.
* Tasks have a responsible assignee (supervisor and named workers); permits have a requester and assigned supervisor. No task or permit is ownerless.
