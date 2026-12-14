# Review and approval workflow

The tools and file format are described in `docs/ai/HAZARD-LIBRARY-WORKFLOW.md`. This page adds the stages, the people and the evidence that make a review defensible.

## People (named individuals, not job titles alone)

| Role | Requirement | Cannot also be |
|---|---|---|
| Author | A qualified safety professional familiar with the permit type | Reviewer or approver of the same entry |
| Reviewer | A different qualified professional with experience of the work type | Author or approver of the same entry |
| Language reviewer | Fluent in Arabic and English and understands the safety meaning | May be the reviewer if qualified for both |
| Approver | A person accountable for the installation's safety content | Author or reviewer of the same entry |
| Library owner | The installation owner (not necessarily a safety professional) | Does not judge content; confirms the process was followed and publishes |
| Engineer | A SafePermit developer | Never writes entry content and is never named as author, reviewer or approver |

The qualifications and names are recorded outside the library file (the sign-off sheet), because the file records only names and dates.

## Stages

| Stage | Entry status | Gate to leave the stage |
|---|---|---|
| 1. Draft | `DRAFT`, `unverified: true` | Author has filled category, permit types, bilingual name and description, controls, and at least one fully specified source (see 05). `--hazard-library report` lists what is still missing |
| 2. Independent review | `IN_REVIEW` | Reviewer has worked through the checklist below, written comments, and either returned the entry to the author or recorded `reviewedBy` / `reviewedAt` |
| 3. Language review | `IN_REVIEW` | Arabic confirmed to match the English and the approved terminology (06). Differences resolved by the author |
| 4. Approval | `APPROVED`, `unverified` removed | Approver, a third person, has read the entry, its sources and the review comments and recorded `approvedBy` / `approvedAt`. The validator confirms the structure |
| 5. Publication | library `status` `EXPERT_REVIEWED` | The owner confirms stages 1-4 were followed for every APPROVED entry, signs the sign-off sheet, increases `libraryVersion` and deploys the file |
| 6. Change | back to stage 2 for the changed entry | `--hazard-library diff old new` reports no violation: changed approved content carries a higher `version` and a newer approval |
| 7. Retirement | `RETIRED`, `active: false` | Never delete; record the reason in the change log |

## Reviewer checklist (per entry)

- [ ] The hazard is described clearly and applies to the permit types and activities listed.
- [ ] Each control is specific, actionable, technically sound for those work types, and not weaker than the organisation's procedure.
- [ ] Nothing says or implies that the work is safe, approved, or that nothing further is needed.
- [ ] Every claim traces to a source with a precise reference, edition and applicability.
- [ ] No regulatory compliance is claimed unless the cited document says so and the reviewer verified it.
- [ ] Mandatory requirements and guidance are not confused.
- [ ] Arabic and English say the same thing, with the approved terms.
- [ ] The entry does not conflict with another entry or with the organisation's procedures.
- [ ] Anything uncertain is marked for the author, not guessed.

## Approver checklist

- [ ] I am not the author or the reviewer of this entry.
- [ ] I read the entry, every source and the reviewer's comments.
- [ ] I am accountable for this content being used to prompt workers.
- [ ] I understand that approving makes it eligible to be offered to an AI model as grounding, and that the AI's suggestions will always remain proposals for people to accept or reject.

## When a reviewer is unsure

Leave the entry in DRAFT or IN_REVIEW with a comment. An entry that is not approved is simply not used; leaving it out costs nothing, approving it wrongly can.

## Sign-off

Use `templates/sign-off-sheet.md` for each publication. Keep it with the change log and decision log (see 08).
