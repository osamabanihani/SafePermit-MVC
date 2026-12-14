# I. Implementation plan and decisions required

## Decisions needed from the owner and qualified HSE reviewers (nothing below is switched on without them)

| # | Decision | Why it needs a person | Default if no decision |
|---|---|---|---|
| D1 | Which jurisdiction, industries and standards apply (for example whether OSHA 1910.147 applies, or national equivalents; HSG250 is guidance) | Determines what is mandatory versus good practice | None assumed; no compliance claim |
| D2 | Which work types must require isolation, gas test, fire watch, rescue arrangements, and who verifies each | Safety-critical content | `requires_isolation` stays off for every type until set |
| D3 | Should "issue" and "start" be separate from approval, and who is the authorised issuer and the performing authority | Changes who authorises hazardous work | Current behaviour (Admin activates) |
| D4 | Approval tiers by risk (when a second approver or a different chain is required) | Safety policy | The current three-step chain for all |
| D5 | Stop-work authority: may every named worker stop work | Safety policy (it increases authority) | Current limits |
| D6 | Maximum permit validity per type; extension and handover rules; whether expired permits may be re-issued | Safety and operations | Planned window only; new permit after expiry |
| D7 | Subscription lapse policy (F section 6) | Commercial and safety | Billing has no operational effect (today's behaviour) |
| D8 | Isolation ownership: who may release an isolation | Safety policy | Any Safety Officer in scope |

## Phases

| Phase | Content | Acceptance criteria |
|---|---|---|
| **0 (done)** | Worker layout defect; self-activation and self-closure block; isolation requirement by work type (opt-in) | tests listed in J pass; no existing test regressed |
| **1** | After D2: enable `requires_isolation` for the chosen types; add structured gate types and enforce gas test; type-specific checklist templates authored by HSE | a permit of a flagged type cannot pass Safety, final approval or activation without the mandatory evidence, tested per type; unflagged types unchanged |
| **2** | After D3 and D4: issue, pre-start verification, recorded start; tiered approvals | no permit can become ACTIVE without a verified pre-start by the named actors; live permits unaffected; audit shows who verified what |
| **3** | After D5 and D6: stop-work for named workers; extension, handover, re-issue; condition-change reassessment | extension cannot proceed without re-verification; expired work cannot continue; handover records both people |
| **4** | After D7: subscription lifecycle and the separation policy | lapse affects only creation of new work; a test proves live permits, stop-work and closure keep working |
| **5** | Navigation and wording per G; shared shell layout contract | every worker page passes the layout and asset tests; labels match actions |
| **6** | Small fixes: matrix limit read from configuration; empty result instead of 404 for tasks without a meeting; cancel for drafts | covered by tests |

## Change-management rules for every phase

Backup `SafePermit_Dev` before any schema or data change and verify it; disposable databases for tests; no audit rewrite; migration with a tested rollback; HSE sign-off recorded before a safety rule is activated; AI stays advisory and off.
