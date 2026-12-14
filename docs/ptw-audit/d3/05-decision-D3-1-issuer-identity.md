# Decision brief D3-1: who is the authorised issuer of a permit

**Status: DECISION BRIEF FOR QUALIFIED HSE REVIEW. Nothing here is approved or implemented.** The "recommendation" is the engineering team's view for the reviewers to accept, change or reject; it is not a decision. The signature block in section 9 is blank and must be completed by named people with authority over the company's safety management, not by the software team.

## 1. What is being decided

In the proposed lifecycle (`01-lifecycle-and-authorization-model.md`) a permit that has been reviewed and approved is not yet live. An **issuer** makes it a live document for a stated window and conditions. D3-1 decides **who may do that**, how that person is shown to be competent and appointed, and what independence rules apply.

The HSE permit-to-work guidance read for this audit does not prescribe a job title. It says a permit is a means of communication between management, supervisors and the people doing the work, that it should be clear who is in charge and who does what, and it refers to "PTW authorisers" and a "responsible person". It is guidance, not law. So the company must define the authorised person by **competence and written appointment**, which is a decision, not something software can infer.

## 2. How "issuer" works in SafePermit today (evidence)

* Today there is no issue step. `Activate` (`PermitsController.cs`) sets `ACTIVE`, `issued_at` and `issued_by` in one act, and `issued_by` is simply **whichever company-wide Admin clicked Activate**.
* The only requirement is the `permit.activate` permission (held by ORG_ADMIN and SYSTEM_ADMIN) and, since the first audit, not being the requester.
* There is **no record of competence or appointment**, no site-limited issuer (an Admin must be company-wide), no work-type limit, no substitute when the issuer is absent, and no distinction between a standard and a high-risk permit.
* Permissions are granted **to roles**, not to individuals (`role_permissions`; `AccessContext.HasPermissionAsync`). A permission on a role applies to every person holding it, so "this specific person is appointed" **cannot be expressed with permissions alone**.
* Your development company has one supervisor, one Safety Officer and one Admin: a useful reminder that independence rules need enough qualified people, which the options below handle differently.

## 3. Criteria any option must satisfy

| # | Criterion | Why |
|---|---|---|
| 1 | Independent of the requester, and of the performing authority | no one authorises their own work |
| 2 | Competent and appointed in writing, with a visible record | accountability; training and competence are a recurring theme of the guidance |
| 3 | Scoped: sites, work types, validity dates of the appointment | an issuer should not authorise work they are not competent for |
| 4 | Available: cover for absence and for each shift | otherwise work stops or people pressure the wrong person |
| 5 | Not an administrative convenience role | administering users and settings is not verifying field conditions |
| 6 | Workable for small companies | a rule nobody can satisfy gets bypassed |
| 7 | Accountable: every issue is attributable, audited and reportable | |
| 8 | Consistent with the existing review chain | avoid one person quietly holding approval and issue |

## 4. Options

| | A. Safety Officer only | **B. Designated authorised person (appointed)** | C. Assigned Supervisor | D. Admin | E. Tiered |
|---|---|---|---|---|---|
| Who | any Safety Officer in scope | any person with an **appointment record**, who may be a Supervisor or Safety Officer | the supervisor assigned to the permit | a company-wide Admin (today's behaviour) | standard tier: B or C; high tier: A or B with a second person |
| Independence from requester | yes | yes | yes | yes | yes |
| Competence and appointment recorded | by role only | **yes (per person)** | by role only | **no** | as B |
| Scoped by site and work type | by site (existing scope) | **yes** | by site | no (company-wide) | yes |
| Cover for absence | weak (few officers) | **good** (several appointees; delegate) | good | good | good |
| Administrative convenience | no | no | no | **yes (the problem)** | no |
| Small company | hard (one officer reviews and issues) | workable (appoint the supervisor or the officer, with documented independence limits) | easy but weak independence | easy | hardest |
| Independence from reviewers | **no**: the officer is a reviewer of the same permit | configurable per tier | **no**: the supervisor is a reviewer | partial (only the last step) | **yes for high tier** |
| Effort | low | medium (appointment register) | low | none | highest |

## 5. Engineering recommendation (for the reviewers to accept, change or reject)

**Option B, with tiering from Option E when D3-4 is decided.**

1. **Issuer = a person with a current appointment.** A new appointment record (person, sites, work types, valid from and to, who appointed them, a reference to their competence evidence, and a short statement of limits). Appointments are made by a person designated in the company's safety management (not by the issuer themselves), are audited, expire and can be revoked at once.
2. **Who may be appointed is a company decision**, not hard-coded. Expected population: Safety Officers and selected Supervisors. **SYSTEM_ADMIN and ORG_ADMIN are not appointable by default**; an Admin appointment is a documented exception, flagged on the Users page and in reports.
3. **Independence rules enforced by the server:** the issuer is not the requester and is not the performing authority; for a high tier the issuer is not a reviewer of the same permit; a second appointed person must be available or the system tells the Supervisor that issuing is blocked and why (never silently falling back to an Admin).
4. **Small sites:** one person may review and issue on a *standard* tier only if the owner and HSE accept it in writing for that site; high tier needs a second person (which may be a person from another site with an appointment covering this one).
5. **Absence:** appointments may list a named deputy with the same scope; nobody can issue outside their appointment's scope or dates.
6. **Record:** every issue stores who, when, the window, the conditions and the appointment relied on.

## 6. Why not the others

* **A** is simple but the Safety Officer already decides the second review of the same permit, so independence is lost, and one officer per site is a single point of failure.
* **C** has the same independence problem with the technical review and puts a production-pressure role in the authorising seat.
* **D** is what exists. It makes an administrative role the field authority, with no competence record and no scope. It is acceptable only as a documented, temporary exception.
* **E alone** needs tiers (D3-4) before it can be implemented.

## 7. What each choice would require (once approved)

| Item | A | **B** | C | D |
|---|---|---|---|---|
| Permission | `permit.issue` on the Safety Officer role | `permit.issue` plus an appointment record checked per person | `permit.issue` on the Supervisor role plus assigned-supervisor check | existing `permit.activate` renamed or kept |
| Schema | none | new `permit_issuer_appointments` (additive) | none | none |
| UI | issuer queue for Safety Officers | issuer queue for appointees, appointments page for the designated appointer | queue for supervisors | none |
| Reports | issuer counts | issuer counts and appointment validity | | |
| Tests | independence, scope | independence, scope, expiry, revocation, deputy, small-site rule, Admin-exception flag | independence | none new |
| Effect on existing permits | none under LEGACY | none under LEGACY | none | none |

Nothing is granted to anyone by default under LEGACY; existing role-permission links stay as they are.

## 8. Questions the HSE reviewers must answer

1. Which jurisdiction and standards govern this company, and do any of them name an authorised person or issuer (D3-0)?
2. Is the company's existing definition of "authorised person" (if any) a competence and appointment scheme? Where is it recorded?
3. Which roles or people may be appointed as issuers, per work type?
4. What competence evidence is required, and how often is it reviewed?
5. For which tiers must the issuer be independent of the reviewers (D3-4)?
6. Who designates and revokes issuers?
7. What is the arrangement for night shifts, absence and sites with only one qualified person?
8. May an Admin ever issue, and under what documented exception and review?
9. How should contractor-employed supervisors be treated (never appointable, or appointable by explicit decision)?
10. What does the company do in an emergency when no appointed issuer is available (the system does not provide an override)?

## 9. Decision record (blank; unsigned; not approved)

| Field | Entry |
|---|---|
| Decision | D3-1 authorised issuer |
| Option chosen (A, B, C, D, E or other) | |
| Conditions and limits (work types, sites, tiers) | |
| Who may appoint and revoke issuers | |
| Admin exception allowed? (yes, no, with conditions) | |
| Small-site rule | |
| Effective date and review date | |
| Approved by (name, role, date), at least two different people | 1. 2. |
| Qualified HSE reviewer (name, qualification, date) | |

**Until this record is completed and filed, SafePermit keeps today's behaviour (Admin activation, never by the requester) and no issuer permission or appointment exists.**

## 10. What this decision unlocks and what it does not affect

Unlocks: the permission and appointment reference data (D3-P2), the issuer queue and screens (D3-P3 and D3-P4). Interacts with D3-2 (may issuer and start-authoriser be the same person), D3-4 (tiers and the Admin final approval) and D3-8 (permits approved before cutover). **Does not affect** AI (still advisory and off), QR signing, Zoom, email, SIMOPS, LOTO, stop work, reports, billing or the Platform Owner.
