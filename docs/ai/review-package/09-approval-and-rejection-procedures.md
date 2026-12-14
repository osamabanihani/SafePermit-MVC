# Approval and rejection procedures

Nothing in this package is approved. These procedures say how a hazard-library entry becomes approved, how it is rejected, and what the tools check. Only qualified safety reviewers approve operational safety knowledge. Engineering cannot approve, and the tools only check that the record is complete and consistent; they cannot judge that the safety content is right.

## Roles

| Role | Who | What they may do |
|---|---|---|
| Author | Anyone (engineering or a safety professional) | Draft or edit an entry. Authors never approve their own work. |
| Reviewer | A qualified safety professional | Check the entry against the cited documents; recommend approve, reject, or return. Signs `reviewedBy` and `reviewedAt`. |
| Independent approver | A second qualified safety professional, **not the reviewer** | Confirms the review and approves. Signs `approvedBy` and `approvedAt`. |

The validator refuses an APPROVED entry whose reviewer and approver are the same person, whose dates are out of order (review before approval), or whose names are blank.

## Approving an entry

1. The reviewer obtains each cited document and completes the source checklist (`11-source-verification-checklist.md`, `sheets/source-verification-checklist.csv`). Every source needs a verification note written by a person.
2. The reviewer checks every claim (the hazard itself, each consequence, each control) against its citation. Each claim must cite one of the entry's own sources, with a section and whether the document states it as a requirement or as guidance.
3. The reviewer completes Arabic and English text. Terminology comes from the approved glossary (`06-terminology-glossary.json`).
4. The reviewer records "Reviewer decision" and comments on the review sheet (`sheets/hazard-library-review.*.csv`) and signs in the library file.
5. The independent approver repeats the checks they consider necessary, records "Independent approver decision", and signs.
6. `reviewStatus` becomes APPROVED, `unverified` becomes false, `active` becomes true, `version` is raised, and `libraryVersion` is raised. Run `validate` (see `10-import-and-validation-procedure.md`).

An entry is offered to a model only when every one of these holds: library status EXPERT_REVIEWED, entry APPROVED, active, not unverified, and the whole library valid. One invalid claim of approval withdraws the entire library.

## Rejecting an entry

Reject when the entry cannot be made correct by a small edit. Record one reason code on the review sheet, with comments:

| Code | Reason |
|---|---|
| R1 | Not supported by the cited source |
| R2 | Source not current or not applicable here |
| R3 | Control weaker than, or contradicting, our procedure |
| R4 | Hazard or consequence described wrongly |
| R5 | Translation error or unapproved term |
| R6 | Duplicates another entry |
| R7 | Out of scope for this installation |
| R8 | Other (explain in the comments) |

A rejected entry stays DRAFT (or becomes RETIRED if it was once approved) and is never offered to a model. Rejection is recorded in the decision log (`templates/`) with the reviewer's name and date.

## Return to the author

Where the idea is right but the wording, citation or translation needs work, return the entry to the author with specific comments. The entry stays DRAFT or IN_REVIEW. When the author changes it, the review starts again from step 1; earlier signatures do not carry over to changed text.

## Changing or withdrawing approved content

- Any change to approved text needs a new `version` of the entry, a higher `libraryVersion`, and a fresh review and independent approval. The import tool refuses silent edits (approved text changed with no version increase).
- To withdraw an entry, set RETIRED and `active` false. An approved entry may not simply be deleted; retire it so the history stays.

## No approval by silence

No approval by silence. An entry is not approved because no one objected, because a deadline passed, because engineering believes it is right, or because an AI model produced it. Approval exists only as a named reviewer and a different named approver, each with a date, in the file.

## Appeal

If an author disagrees with a rejection, they may appeal to the safety lead, who may ask a third qualified person to review. The outcome is recorded in the decision log. A rejection is never overridden by the engineering team.

## What these procedures do not do

They do not decide acceptance thresholds for AI models, and they do not approve evaluation ground truth. Those are separate expert decisions (see `docs/ai/EXPERT-APPROVAL-REQUIREMENTS.md`).
