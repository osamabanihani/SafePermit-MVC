# SafePermit: Permit-to-Work and risk management logic audit

Prepared from the real code, database schema, running application and automated tests (commit base `760c665`). **Nothing here is regulatory certification, legal advice or a statement of compliance.** Any change to a safety-critical rule below needs review by qualified HSE people and the owner before it is switched on; this audit marks each one.

## Index

| Doc | Deliverable |
|---|---|
| [A-as-is-workflow-map.md](A-as-is-workflow-map.md) | A. What SafePermit really does today, traced UI to database |
| [B-to-be-workflow-map.md](B-to-be-workflow-map.md) | B. Recommended workflow (Mermaid) |
| [C-lifecycle-state-machine.md](C-lifecycle-state-machine.md) | C. States, transitions, actors, guards, evidence (current and proposed) |
| [D-roles-and-responsibilities.md](D-roles-and-responsibilities.md) | D. Role matrix and separation-of-duties rules |
| [E-gap-analysis.md](E-gap-analysis.md) | E. Evidence-based gaps with severity |
| [F-workflow-redesign-specification.md](F-workflow-redesign-specification.md) | F. Corrected business logic and module relationships |
| [G-user-journey-navigation.md](G-user-journey-navigation.md) | G. Per-role journeys and navigation |
| [H-database-and-api-impact.md](H-database-and-api-impact.md) | H. Database and API impact |
| [I-implementation-plan.md](I-implementation-plan.md) | I. Phased plan with acceptance criteria |
| [J-test-and-validation-report.md](J-test-and-validation-report.md) | J. What was actually tested, and what was not |
| [K-final-engineering-report.md](K-final-engineering-report.md) | K. Changes made, results, commits, remaining work |
| [d3/00-consolidated-architecture-and-roadmap.md](d3/00-consolidated-architecture-and-roadmap.md) | **START HERE for D3**: policy architecture (D3-0), reconciled decision register, issuer architecture, roadmap, first safe phase |
| [d3/01-lifecycle-and-authorization-model.md](d3/01-lifecycle-and-authorization-model.md) | **D3** seven-stage issue, pre-start and start-authorisation lifecycle, authorisation model, HSE decisions |
| [d3/02-feature-inventory-and-traceability.md](d3/02-feature-inventory-and-traceability.md) | D3 feature inventory and feature-to-workflow traceability matrix (every existing feature preserved) |
| [d3/03-ui-workflow-and-navigation.md](d3/03-ui-workflow-and-navigation.md) | D3 screens and role-based navigation |
| [d3/04-migration-impact-phases-and-acceptance-tests.md](d3/04-migration-impact-phases-and-acceptance-tests.md) | D3 migration impact, phases, acceptance tests |
| [d3/05-decision-D3-1-issuer-identity.md](d3/05-decision-D3-1-issuer-identity.md) | **D3-1 decision brief**: who is the authorised issuer (options, recommendation, questions for HSE, blank decision record) |

## Verdict in one page

**SafePermit's core is better than a collection of pages, and the review gates that exist are enforced on the server.** A permit is created from a released task, saved with optimistic versioning, and moves through Supervisor, Safety and Admin review, each by a different person, with no self-review. Approval and activation are re-blocked by unverified gates, missing LOTO isolations, open SIMOPS conflicts, stop-work cases, competency checks and high residual risk. Stop-work needs a closed case with evidence and a Safety Officer's controlled resume, and an active permit that was stopped goes back to Safety review. Closure is blocked by applied isolations and open cases. Every change is audited.

**But the process model is incomplete in ways that matter for a real PTW system:**

1. **Work-type requirements are decorative.** `permit_types` has `requires_isolation`, `requires_gas_test`, `control_level` and `max_validity_hours`; nothing read them. Whether a permit needed a LOTO isolation depended only on the requester's own checklist answer. *Partly corrected in this audit (isolation, opt-in).*
2. **"Approved" and "active" are separate, but "active" also means "started".** There is no pre-start verification, no worker or performing-authority acceptance, no recorded pre-job briefing, and nobody on site starts the work: an office Admin's click sets `ACTIVE` and `actual_start_at`. *Design only: this changes who authorises work and needs HSE review.*
3. **No extension, shift handover or revalidation.** The `permit_extensions` table exists and no code uses it. An expired permit can only be replaced by a new one. *Design only.*
4. **One universal approval chain and one universal ten-item checklist** for every work type and risk level. *Design only.*
5. **The configured risk matrix is not honoured**: the acceptable-residual limit is a literal 10 in code. *Design only (small fix proposed).*
6. **Stop-work authority is narrow**: only the permit's requester, the task supervisor, in-scope Safety Officers and Admins can stop work; a co-worker on the same task cannot. *Design only.*
7. **No commercial lifecycle after payment** (renewal, suspension, cancellation) and no written policy that billing never touches permits. Today commercial status has no operational effect, which is the safe default but is accidental. *Design only.*

**Corrected in this audit (small, tested, no policy change):** (a) a work type's `requires_isolation` setting is now enforced (default off, so nothing changes until a company turns it on) and manageable through the existing permit-type API; (b) nobody can activate or close a permit they requested themselves; (c) the Worker "Work assignments" page layout defect (supervisor stylesheet refused to workers).

**Decisions for the owner and qualified HSE reviewers** before any further change is activated are listed in [I-implementation-plan.md](I-implementation-plan.md).

## What is verified and what is not

Verified by running code: the permit, task, safety, stop-work, resume, SIMOPS, closure and authorisation behaviour described in A, through 50 permit integration tests, 104 browser tests against a real server and isolated SQL Server databases, and three end-to-end scripts. Not verified: whether the rules are *adequate* for any particular industry or jurisdiction (that needs qualified review), the 14 industrial scenarios of the brief as full browser journeys (partly covered; see J), live Stripe, email and meeting providers.
