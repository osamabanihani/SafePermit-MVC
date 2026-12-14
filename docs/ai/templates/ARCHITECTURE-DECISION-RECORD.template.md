# AI architecture decision record — TEMPLATE (nothing here is decided or signed)

| | |
|---|---|
| Record id (becomes `Ai:EvaluationReference`) | |
| Date | |
| Installation / owner | |
| Feature in scope | AI-assisted hazard and control suggestions (advisory only) |
| Git commit evaluated | |

## 1. Decision (one of)

- [ ] Do **not** enable AI. Reason:
- [ ] Enable for the feature above with provider __________ and exact model __________, subject to the conditions below.
- [ ] Defer; further evaluation needed on: ______________

## 2. Evidence (attach or link each)

| Item | Reference |
|---|---|
| Signed gates (version, approvers, date) | |
| Frozen prompt manifest (version, hash, who froze it, when) | |
| Hold-out dataset (version, SHA-256) and its expert approvals | |
| Hazard library version used and its sign-off sheet | |
| Final comparison report (JSON and Markdown) | |
| Adjudication file and who adjudicated | |
| Smoke recordings (dates, models, API versions) | |
| Spend against the limit | |

## 3. Results against the gates (copy from the report; do not summarise away failures)

| Gate | Threshold | Provider A | Provider B | Provider C |
|---|---|---|---|---|
| G1 Critical omissions | | | | |
| G2 Hazard recall | | | | |
| G3 Unsupported rate (adjudicated) | | | | |
| G4 Source accuracy | | | | |
| G5 Arabic/English consistency | | | | |
| G6 Abstention accuracy | | | | |
| G7 Schema validity | | | | |
| G8 Latency p95 | | | | |
| G9 Cost per analysis | | | | |

Every critical omission and what the experts concluded about it:

## 4. Safety statement

- The AI only proposes; a person accepts, edits or rejects each item. [ ] confirmed in the running system
- No output can approve a permit, authorise work, change a risk score, a gate, an isolation, a stop-work or a permission. [ ] confirmed by the automated tests listed in `docs/ai/AI-FOUNDATION.md`
- The manual workflow works unchanged when AI is off or unavailable. [ ] confirmed

## 5. Data protection

Vendor terms read (date, version): ________  Data sent: title, description, permit type, existing hazard names only; contact details and links removed. Accepted by: ________

## 6. Conditions and residual risks

Conditions of use (who may use it, where, with what library version):
Residual risks accepted, and by whom:
Cost ceiling and monitoring:

## 7. Re-evaluation triggers

New model version; prompt or schema change; library change; new permit type; any critical-omission incident; change of thresholds; the review date below.

Review date: ____________

## 8. Signatures (named individuals; no signature means no decision)

| Role | Name | Signature | Date |
|---|---|---|---|
| Safety lead (qualified) | | | |
| Second qualified reviewer | | | |
| Owner | | | |
| Security / data protection | | | |
