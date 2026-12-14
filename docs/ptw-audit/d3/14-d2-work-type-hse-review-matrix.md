# D2 work-type requirements — configurable HSE review draft

2026-11-09 / baseline 6be8140. **Proposal only; no operational policy, configuration seed or enforcement is authorized by this document.** Candidate subjects help qualified company HSE author the actual pack; engineers do not determine field safety, legal applicability or acceptable gas/risk limits.

## Evidence baseline: what actually exists

| ID | Existing enforced capability and limits | Repository evidence |
|---|---|---|
| E1 | Released supervisor task, named worker and separate permit per worker; scope/schedule/supervisor inherited | Controllers/TasksController.cs:45,117,198; Permits/PermitsController.cs:95,138 |
| E2 | Hazards with controls; 1–5 ratings; each residual score below 10 **and strictly below initial**. This is a fixed LEGACY rule, not a universal HSE matrix | Permits/PermitService.cs:51,84; Permits/PermitConfiguration.cs:73 |
| E3 | Same ten checklist items for all types. Eight mandatory; optional lighting/housekeeping. Required No rejected; optional No requires comment; NA accepted, including mandatory items, without a specific applicability rationale | Permits/PermitConfiguration.cs:44,131; PermitService.cs:69,92 |
| E4 | Three-stage Supervisor -> Safety -> Admin approval, then separate Admin activation with validity/current-blocker recheck | PermitConfiguration.cs:27,120; PermitsController.cs:266,322 |
| E5 | Type RequiresIsolation or a YES loto answer requires linked LOTO evidence after Supervisor review. All six actual Dev type flags are false. Linked pending isolations/gates can block; CLOSED isolation is accepted by current isolation-state check | Permits/SafetyService.cs:40–83; Controllers/PermitTypesController.cs:21,119 |
| E6 | Linked safety-passport validity and optional required-competency flag; unresolved SIMOPS, stop cases, pending resume, high residual risk and unverified recorded gates block applicable actions | Permits/SafetyService.cs:61–83 |
| E7 | Stop/resume/closure/expiry and audit exist. Closing stop case alone does not resume; formerly Active resume returns to Safety review. Applied isolation prevents closure | SafetyController.cs:130–280; SafetyService.cs:85; PermitLifecycle.cs:39–55 |
| E8 | HIGH/STANDARD classification is stored/displayed; current code does not derive a type-specific review tier from it | StandardPermitTypes.cs:14; Controllers/PermitTypesController.cs:101,124; PermitConfiguration.cs:120 |

Paths in this table are under `src/SafePermit.Web/` except StandardPermitTypes under `src/SafePermit.Data/ReferenceData/`. Existing rules are evidence of software behavior, not HSE approval. No generic gate implies that the correct work-type gate was necessarily created.

Confirmed gaps to take to HSE/design, without silently changing them:

- NA can bypass a mandatory checklist assertion without recorded justification. A comment on a mandatory No does not make it acceptable; the software rejects it before continuation.
- Strict score reduction cannot be achieved for an initial score of 1. Fixed thresholds and mandatory reduction can encourage score manipulation; company HSE must approve future semantics, including unchanged severity/low risk.
- Toolbox wording says a briefing **will** occur; it is not attendance, worker acknowledgment or completed pre-start evidence.
- RequiresIsolation=false is not proof of absence of energy hazards. HIGH is not proof of enhanced controls. Do not turn either label into readiness.
- Free-text evidence/character-length validation cannot verify physical implementation, a competent person's identity, calibration or an effective rescue capability.
- `Data/Entities/Permit.cs:33` contains RequiresGasTest, but a C# scan of the current Web project found no consumer of that field. A stored nullable flag is not a structured gas-test workflow or an enforced atmospheric safety rule.

## Configurable review record (design, not an implementation schema)

Each candidate control needs: stable ID, company and optional site/asset scope, work-type code and combinations, pack version/content hash, bilingual prompt, hazard/rationale, applicability condition and NA decision owner, expected evidence structure/unit, implementer and competent verifier, separation-of-duties rule, verification time, validity/freshness, revalidation trigger, unmet/unknown consequence, authoritative source/edition, named HSE review references, approval/revocation/effective dates and supersession handling. Unresolved values remain null/TBD; never default to safe/verified or import a candidate as mandatory.

Candidate statuses for the **document register only**: proposed / needs information / HSE-reviewed / approved-for-future-design / rejected. These do not set permit status or enable a pack. Publication/activation requires separate technical and HSE gates under the roadmap. Bind eventual evidence to permit revision, review cycle and pack version; task-wide supporting evidence must still be applicable to each worker's permit and current conditions.

Configuration dimensions: site and equipment, task method, energy sources, environment/atmosphere, adjacent activities, workers/competencies, shift/duration and emergency arrangements. Combined work (e.g. hot work in a confined space) cannot choose one category to evade another applicable control. Qualified HSE decides composition/precedence; ambiguity is a review question, never a software-inferred waiver.

## Electrical — ELEC

Existing: E1–E8 only; no automatic type-mandatory electrical isolation in measured Dev.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Shock, arc/thermal effects, stored energy, unexpected energization, adjacent sources and task-specific secondary harm; identify equipment and boundaries, not merely “electrical work” |
| Safety controls | Evaluate de-energized method, identify sources, secure boundaries/access, suitable tools and testing sequence; exceptional energized work needs a separately approved basis, never a convenient checkbox |
| Isolation/LOTO | Equipment/source-specific isolation plan, responsible authorized persons, locking/tagging and absence-of-energy verification; reconcile with existing isolation lifecycle and closure release |
| Gas testing | Conditional on classified/flammable atmospheres, enclosures or combined work; selection and limits TBD by site HSE |
| PPE/competencies | Named electrical competence for the actual task/test duties; suitable task-specific PPE selection from approved assessment, no engineer-selected arc rating |
| Fire/rescue | Electrical emergency response and rescue capability relevant to access/energy hazards; named availability and communication arrangements |
| Evidence/verification | Asset/source IDs, isolation points, test device/check reference, qualified verifier, time and current scope; attachment metadata alone is insufficient |
| Responsible roles | Supervisor defines job; Worker reports conditions; Safety Officer reviews coordination/evidence; designated electrical competent/authorized person performs technical verification. Product role alone grants no qualification |
| Pre-start | Confirm equipment identity, applicable isolation and boundaries, competent personnel and emergency readiness under current conditions |
| Revalidation | Source/configuration change, isolation disturbance, equipment substitution, shift/people change, unexpected energization or interruption per approved validity rules |
| Unresolved HSE | Energized-work exception authority; verifier competence/independence; zero-energy evidence; PPE method; test validity; re-energization ownership and isolation-release procedure |

Reference for HSE review: [OSHA 1910.333](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.333) discusses electrical work practices and de-energization; [1910.147](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.147) addresses hazardous-energy control with scope exceptions. They must not be assumed interchangeable or automatically applicable to the customer.

## Hot Work — HOT

Existing: E1–E8 only; no structured fire-watch or work-type gas-test gate.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Ignition, combustibles/dust, fumes, hot surfaces, sparks reaching adjacent/hidden areas and cylinders/hoses |
| Safety controls | Method/location suitability, combustible removal/protection, boundaries, ventilation and fire response equipment; identify affected adjacent processes |
| Isolation/LOTO | Process lines/equipment/energy as applicable; isolation from hazardous contents requires an approved technical method, not merely a generic loto answer |
| Gas testing | Conditional atmospheric clearance and monitoring where flammables or other atmospheric hazards may occur; analytes, devices, locations, units, limits and repeat interval TBD |
| PPE/competencies | Task/operator competence, equipment checks, eye/face/body/respiratory protection as approved by HSE; competent gas tester where relevant |
| Fire/rescue | Determine fire-watch applicability, named watch, readiness/communication and post-work monitoring duration from approved procedure |
| Evidence/verification | Area inspection, combustible/adjacent-area assessment, test record if applicable, watch identity/availability and recorded handback inspection |
| Responsible roles | Supervisor plans/coordinates; Worker follows method/reports; Safety Officer reviews applicable evidence; qualified watch/tester/technical verifier appointed under company rules |
| Pre-start | Current area clearance, available fire watch where required, valid tests, containment/ventilation and adjacent-work clearance |
| Revalidation | Process release/leak, atmospheric change, lost watch/ventilation, break/shift change, changed location/material or conflicting activity |
| Unresolved HSE | Watch applicability and duration; test limits/frequency; clearance boundaries; prohibition conditions; inspection authority; combined confined-space requirements |

Reference: [OSHA 1910.252](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.252) provides fire precautions, conditional fire-watch provisions and area inspection/authorization examples. Its numerical distances/durations are **not copied into SafePermit defaults**.

## Confined Space Entry — CSE

Existing: E1–E8 only; the name/HIGH classification does not implement an entry program.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Space classification, atmosphere, engulfment, entrapment, internal configuration, energy/process ingress and changed conditions |
| Safety controls | Entry method, segregation/ventilation, communication, access/egress and coordinated occupancy; assess whether entry is required at all |
| Isolation/LOTO | Identify energy/material entry paths and approved isolation method; technical verifier and independent confirmation as company policy requires |
| Gas testing | Structured atmospheric assessment/testing and monitoring plan, instrument identity/calibration checks, competent tester, location/sample time and actual readings; limits/order/frequency set by HSE |
| PPE/competencies | Named entrants, attendant, entry supervisor, testers and rescuers with verified task-specific competence; respiratory protection only under an approved program |
| Fire/rescue | Space-specific rescue method, available capable service/team, communication and retrieval arrangements as applicable; an emergency phone number alone is not rescue readiness |
| Evidence/verification | Space ID, approved entry controls, entry personnel log, valid test results, ventilation and rescue availability evidence, signed verification |
| Responsible roles | Existing product roles coordinate; entry supervisor/attendant/tester/rescuers are competence appointments, **not new automatic roles or permissions** |
| Pre-start | Current entry conditions, all named personnel/attendant/rescue readiness, tests, isolation, communication and applicable combined-work controls |
| Revalidation | Alarm/prohibited condition, loss of ventilation/communication/attendant/rescue, interruption, new hazards/entrants/shift or changed isolation |
| Unresolved HSE | Legal space classification, entry authority, limits/testing cadence, rescue capability demonstration, attendant coverage, evacuation/cancellation/re-entry procedure and combined permits |

Reference: [OSHA 1910.146](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.146) covers permit-space roles, conditions, testing and rescue; [Appendix B](https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.146AppB) distinguishes evaluating hazards from verifying conditions. The applicable industry/jurisdiction and procedure must be selected professionally.

## Working at Height — WAH (stored name: Work at Height)

Existing: E1–E8 only; no structured fall-system inspection/rescue gate.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Fall edges/openings, fragile surfaces, dropped objects, access equipment, weather and interaction below |
| Safety controls | Consider avoiding exposure, collective prevention and suitable access before personal fall systems; protect the area below and establish applicable conditions |
| Isolation/LOTO | Conditional nearby machinery, powered access and electrical/process hazards; height alone neither mandates nor waives isolation |
| Gas testing | Conditional on atmosphere/location or combined confined-space/hot work, not a blanket height-specific requirement |
| PPE/competencies | Appropriate inspected systems, anchors/access equipment and competent users/inspectors; selection and compatibility approved by qualified persons |
| Fire/rescue | Timely rescue/recovery plan for the actual access/fall system and available people/equipment; avoid assuming external response will suffice |
| Evidence/verification | Access/system inspection, anchor/design/compatibility reference where relevant, weather/site check, rescue readiness and competent verifier/time |
| Responsible roles | Supervisor coordinates access/work below; Worker checks/reports; Safety Officer reviews; qualified access/fall-system verifier provides technical evidence |
| Pre-start | Current access protection, equipment condition, exclusion zone, weather and rescue readiness |
| Revalidation | Weather, changed anchor/access, relocated work, damaged/impact-loaded system, people/shift change or rescue unavailability |
| Unresolved HSE | Applicable fall trigger, approved hierarchy/system selection, inspection interval, anchor competence, weather limits, rescue capability and validity |

Reference: [OSHA 1926.502](https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926.502) covers protection systems and rescue provisions. Construction-specific US criteria are review references, not customer applicability or universal height defaults.

## Excavation — EXC

Existing: E1–E8 only; STANDARD does not imply low physical risk.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Underground services, collapse, water, atmosphere, nearby loads/structures, plant interface and access |
| Safety controls | Service location/confirmation, competent ground/protective-system assessment, safe access, plant segregation, spoil/load management and inspection |
| Isolation/LOTO | Identified buried/adjacent services and sources as applicable, with responsible service owner confirmation and approved method |
| Gas testing | Assess possibility of hazardous atmosphere and combined confined-space conditions; define monitoring/response as applicable |
| PPE/competencies | Named excavation competent person and qualified designers/operators where needed; task PPE from assessment |
| Fire/rescue | Emergency access/recovery appropriate to collapse/water/atmosphere hazards; do not infer safe entry/rescue from the permit itself |
| Evidence/verification | Location/service survey references, ground assessment, protection/design/inspection, access and weather/water checks, competent person/time |
| Responsible roles | Supervisor coordinates plan/services; Worker observes/reports; Safety Officer reviews; appointed competent excavation person verifies site conditions |
| Pre-start | Service clearance, protection/inspection, access, plant boundaries, water/atmosphere assessment and emergency readiness |
| Revalidation | Rain/water ingress, ground movement, exposed unknown service, changed depth/loading/plant, protection disturbance or shift/inspection interval |
| Unresolved HSE | Legal depth/protection criteria, service survey method, competence/design authority, inspection cadence, water/atmosphere triggers and evacuation/re-entry rules |

Reference: [OSHA 1926.651](https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926.651) includes services, access, atmosphere and inspections; protective-system design may need additional applicable standards. No depth or soil assumption is preselected.

## General Work — GEN (stored name: General Maintenance)

Existing: E1–E8 only. The public wording “General Work” is not a seventh category or an automatic rename.

| Requirement area | Candidate review content; **not enabled** |
|---|---|
| Hazards/risk | Actual tools, handling, mechanical/process exposure, slips/trips, substances, noise and adjacent activity; assess actual task, not its general label |
| Safety controls | Task method, suitable tools/access, housekeeping/segregation and approved substance/handling controls |
| Isolation/LOTO | Equipment/energy assessment determines applicability; never waive because category is GEN |
| Gas testing | Conditional on environment/materials/location or combined work |
| PPE/competencies | Task-specific competence and suitable PPE, including specialist duties where identified |
| Fire/rescue | Appropriate emergency response; identify if method introduces fire, entry or height work requiring another applicable pack |
| Evidence/verification | Task risk assessment, applicability decisions, tool/equipment/site checks, technical evidence and verifier where required |
| Responsible roles | Supervisor classifies scope; Worker reports changes; Safety Officer reviews hazards/classification; technical verifier only where competent/appointed |
| Pre-start | Confirm classification remains appropriate, controls/competence available, unchanged site conditions and resolved interfaces |
| Revalidation | Scope/tool/material/environment change, unexpected energy/hazard, new adjacent activity or changed personnel |
| Unresolved HSE | GEN scope/exclusions, reclassification criteria, combined packs, minimum controls, technical verifier and validity |

## Decisions required before any enforcement

Company HSE/designated authority must resolve jurisdiction/industry and source editions (D3-0); type applicability and mixed work (D2/D3-7); accepted risk matrix and NA semantics; technical competence/appointments and independence (D3-1/2); review tiers (D3-4); validity/revalidation (D3-3/5); named-worker briefing (D3-6/10); evidence/retention (D3-9); gas limits, fire-watch/rescue/inspection rules. No numeric gas, wind, depth, height, PPE or post-watch threshold is approved here.

The OSHA links are primary-source review inputs checked on 2026-11-09. They illustrate subjects to assess; the customer jurisdiction is unknown. None constitutes a certification that SafePermit meets those standards or replaces a competent site assessment.

Review acceptance for **each** pack: named author/reviewer/authority; applicability and NA authority; all TBDs resolved; evidence/competence and timestamps defined; combined-work example tested; stale/changed conditions invalidate the intended evidence; no worker can self-certify a specialist gate; a meaningful negative/unknown result cannot turn green; approved version and audit retained. Until then: document review only, no live config/API grants.
