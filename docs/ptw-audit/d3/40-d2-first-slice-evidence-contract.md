# 40 — D2 first slice: work-type evidence contract for review

Status: engineering draft for qualified company HSE review. D2 covers all six types in [matrix 14](14-d2-work-type-hse-review-matrix.md). Use one type first to validate the shared design. Electrical (ELEC) is the proposed starting slice because the current system already has an isolation path to compare against. This choice sets development order only.

## Current baseline

- Electrical and the five other categories are seeded in [StandardPermitTypes.cs](../../../src/SafePermit.Data/ReferenceData/StandardPermitTypes.cs).
- [PermitService.cs](../../../src/SafePermit.Web/Permits/PermitService.cs) evaluates the current risk rule. Whether a low initial score may remain unchanged is an HSE decision.
- [SafetyService.cs](../../../src/SafePermit.Web/Permits/SafetyService.cs) evaluates type isolation and other recorded blockers. A type flag alone does not establish that a specialist checked the work.
- [PermitEvidenceController.cs](../../../src/SafePermit.Web/Permits/PermitEvidenceController.cs) already exposes recorded risks and existing requirements. Use that read surface as the starting point for future D2 evidence display.

## Proposed common contract

| Record | Minimum links and fields |
| --- | --- |
| Requirements version | Company, site scope, work-type codes, stable version ID, content hash, source references, approval and supersession history |
| Requirement | Stable ID, applicability criteria, evidence format and units if relevant, responsible role, verifier qualification, freshness rule, revalidation triggers, applicable workflow checkpoint |
| Evidence | Permit, revision, review cycle, requirement version and ID, recorded result, actor and timestamp, supporting record reference, verifier decision and timestamp if required |
| Applicability decision | Applicable, not applicable, or undecided. Record the deciding actor and rationale. HSE defines when a decision is valid and who may make it. |

Keep applicability, recorded result and verifier decision separate. An entered result can remain recorded even when incomplete or adverse. Only an approved rule can determine its effect on a workflow checkpoint. Reference the exact version used by a permit so later changes cannot silently rewrite its history. Assess each applicable type in mixed work and send unresolved composition rules for review. Reuse existing evidence records where their scope and lifecycle match these contracts.

## Electrical review questions

| Decision | Answer needed from company HSE |
| --- | --- |
| Scope | Which sites and procedures apply? What qualifies as electrical work and what additional requirements apply to mixed work? |
| Isolation and evidence | Which tasks require isolation and evidence of verification? What records are acceptable for the site's procedure? |
| Authority | Who records, verifies and approves each item? What appointment, competence or independence is required? |
| Risk and applicability | Who can record a requirement as not applicable? How should unchanged low risk and adverse or undecided answers be handled? |
| Freshness | Which changes trigger renewed evidence? When does earlier evidence cease to be valid? |
| Checkpoint | Which requirements apply at submission, review, or a future pre-start step? What should operators see when evidence is missing or out of date? |

For each answer, capture the site scope, source and edition, reviewer and authority, decision date, and rationale. Keep unanswered values unset. Use the same questions as a template for HOT, CSE, WAH, EXC and GEN, alongside the category-specific questions in matrix 14.

## Acceptance for the first slice

Prepare scenarios for applicable evidence, absent evidence, adverse evidence, justified non-applicability, stale evidence, and mixed work. Include a permit revision change and a verifier without the required authority. After approval of the rules, assert that the API status and the Worker, Supervisor, Safety and Admin views agree for each case. Retain the existing LEGACY workflow as the regression baseline. This document adds no runtime rule, migration or authority grant.
