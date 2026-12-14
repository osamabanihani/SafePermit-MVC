# B. TO-BE workflow map (recommended; needs HSE and owner review before activation)

Principles taken from the HSE guidance read for this audit (the permit as communication between management, supervisors and the people doing the work; linked to risk assessment; clear who is in charge; communicate hazards and controls to everyone involved; leave work in a safe state at shift change; train users; review the system) and from the structure of OSHA 29 CFR 1910.147 where energy isolation applies (documented procedures, verification of isolation before work, release checks, group lockout, orderly transfer at shift change). HSG250 is guidance, not law, and 1910.147 has scope exclusions (for example construction and electrical work covered by Subpart S), so **which of these are mandatory depends on jurisdiction and industry, which the owner must establish.** The design below is a recommendation, not a statement of compliance.

Concepts that must stay distinct: **Work request** (what and why), **Task** (planned, risk-assessed, assigned job), **Permit** (authorisation for a defined window and scope), **Pre-start verification** (confirming conditions on site), **Work started** (a recorded fact, by the people doing the work).

```mermaid
flowchart TD
    R[Work request: owner of the job, site, area, equipment, work type] --> N{Permit required?<br/>decided by work-type rules,<br/>confirmed by Supervisor}
    N -- no --> X[Routine work: no permit, request closed]
    N -- yes --> T[Task: scope, schedule, hazards with initial and residual risk, named workers, competence check]
    T --> SR[Safety Officer recommends hazards and required controls for the work type]
    SR --> REL[Supervisor releases the task]
    REL --> P[Worker prepares the permit: type-specific checklist, controls linked to hazards]
    P --> RV[Review: Supervisor technical, Safety Officer safety, further approver only if the risk tier requires it]
    RV -- return --> P
    RV -- reject --> E1[Rejected]
    RV -- approved --> I[ISSUED by the authorised issuer: permit valid for a stated window]
    I --> PS[Pre-start: isolations verified, gas test and fire watch where required, area checked, toolbox talk recorded, workers acknowledge]
    PS -- not ready --> I
    PS -- ready --> S[Work STARTED: recorded by the performing authority; Supervisor monitors]
    S --> M{Conditions change, or shift ends, or time runs out?}
    M -- shift handover --> H[Handover: safe state, outgoing and incoming sign, isolation transfer]
    H --> S
    M -- extension --> EX[Extension request: re-verify controls, issuer and Safety Officer re-authorise]
    EX --> S
    M -- unsafe --> SW[STOP WORK: anyone on the task may stop; case opened; area made safe]
    SW --> INV[Safety Officer investigates, corrects, records evidence]
    INV --> RES[Resume authorised by the Safety Officer: re-verify, return to pre-start]
    RES --> PS
    S --> C[Work complete: worker declaration and report]
    C --> HB[Supervisor verifies handback: tools, people, temporary controls removed, isolations released by their owners]
    HB --> CL[Permit CLOSED by the issuer, with audit and retention]
    M -- window passes --> EXP[EXPIRED: no work; re-issue or close out safely]
```

## Responsibility lanes

| Lane | Owns |
|---|---|
| Worker | Prepares permit, accepts and starts work after pre-start, raises stop work, declares completion |
| Supervisor | Owns the job and the task, technical review, monitors work, verifies handback |
| Safety Officer | Hazard recommendation, safety review, isolation and gate verification, investigation and resume authority |
| Admin | People, sites, work types and configuration; final approval only where the work type's tier requires it; **does not substitute for field verification** |
| Platform Owner | Commercial platform only; no access to any company's operational data |
