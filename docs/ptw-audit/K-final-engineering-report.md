# K. Final engineering report

## What was done

| Area | Result |
|---|---|
| Diagnosis | AS-IS map (A), gap analysis (E, 16 findings, no CRITICAL), role matrix and separation-of-duties rules (D), TO-BE and state machine (B, C), redesign specification (F), journeys (G), impact (H), plan and decisions (I), validation (J) |
| Implemented (small, tested, no policy activated) | (1) `permit_types.requires_isolation` is now enforced and manageable, default off; (2) nobody activates or closes a permit they requested; (3) worker Work assignments layout repaired with browser and static regression tests |
| Specified, not implemented | issue, pre-start verification and recorded start; extension, handover, revalidation; per-type checklists and mandatory controls (gas test, fire watch, rescue); approval tiers; stop-work by any named worker; reading the matrix limit; subscription lifecycle and separation policy; wording and navigation changes |

## Why the larger redesign is not implemented here

The remaining items change **who authorises hazardous work and what is mandatory for each kind of work**. Those are decisions for the owner and qualified HSE reviewers (I, D1 to D8), based on the jurisdiction and industry, which this audit could not establish. Implementing them on engineering judgement alone would put an unreviewed safety rule into a system whose purpose is safety. The work is staged so each phase can start as soon as its decision is made.

## Changed files

* `src/SafePermit.Web/Permits/SafetyService.cs`: work-type isolation requirement in the safety review
* `src/SafePermit.Web/Controllers/PermitTypesController.cs`: optional `requiresIsolation` on the request and view, audited
* `src/SafePermit.Web/Permits/PermitsController.cs`: `SELF_AUTHORIZATION` on activate and close
* `src/SafePermit.Web/wwwroot/worker/tasks/index.html`, `tasks.css`: layout fix (commit `dab0662`)
* `tests/SafePermit.Web.Tests/PermitsTests.WorkflowRules.cs`, `WorkspaceAssetTests.cs`, `tests/server/ui-worker-layout.test.cjs`
* `docs/ptw-audit/*`

## Results

597 xUnit tests, 104 server-mode browser tests and three end-to-end scripts pass; the legacy suite passed (535 tests, 25 skipped) before the final server-side change. See J for what these do and do not show.

## Safety constraints kept

`SafePermit_Dev` was not modified. No audit history was altered. No authentication, authorisation or tenant isolation was weakened (one separation-of-duties check was added). No live Stripe, email, meeting or AI request. AI remains advisory and disabled. Nothing pushed or deployed.

## Remaining work, in order

1. Owner and HSE decisions D1 to D8 (I).
2. Phase 1: enable `requires_isolation` for the work types HSE names; author per-type checklists and gate types.
3. Phases 2 to 4 after their decisions: pre-start and issue, extension and handover, subscription policy.
4. Phase 5 and 6: navigation wording, shared layout contract, small fixes (E-06, E-08, E-12).
5. A real-data layout and journey audit of the Supervisor, Safety Officer, Admin and Platform Owner workspaces, like the one done for Worker.
