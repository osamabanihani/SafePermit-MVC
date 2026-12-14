# Version control and change tracking

Safety content that can change silently is not safety content. These rules make every change visible, attributable and, for approved content, impossible without a new review.

## What is versioned

| Item | Version field | Changes when |
|---|---|---|
| The library file | `libraryVersion` | Any published change (increase on every publication) |
| One hazard entry | `version` (integer, starts at 1) | Any change to its content or sources (category, name, description, controls, permit types, work tags, sources) |
| Terminology | the glossary file is versioned with the package | A term decision changes |
| Evaluation scenarios | `datasetVersion` | A scenario is added, edited or removed (and earlier results are then void) |
| Pass thresholds | `version` in the gates file | Any threshold changes (and earlier results are then void) |
| The AI prompt | `AiPrompt.Version` and its manifest hash | The system prompt or answer schema changes |

## Rules

1. **Everything lives in Git** (or the installation's equivalent). A change is a commit with a message saying what changed and why, and who requested it. Direct edits to a published file outside version control are not allowed.
2. **Approved content changes only through review.** Change an approved entry → increase its `version`, return it to `IN_REVIEW`, and approve again with a newer date. The command `--hazard-library diff <old> <new>` fails otherwise: approved content changed without a higher version, a version went down, approval dates not newer, or an approved entry deleted.
3. **Retire, never delete.** `reviewStatus: RETIRED` and `active: false`, with the reason in the change log.
4. **Two people.** The reviewer and the approver of a change are different from its author.
5. **The diff is part of the review.** The reviewer reads the diff output and the changed text side by side; the approver reads the same.
6. **Run the checks before publishing.** `validate` and `diff` must pass; the report must show no unexpected gaps.
7. **Hold-out and thresholds are protected.** The hold-out dataset and the gates are changed only through the same process, and a change voids earlier results.
8. **Keep the trail.** Change log, decision log and sign-off sheets are kept for as long as the library is in use.

## Templates

- `templates/change-log.template.md` — one row per change.
- `templates/decision-log.template.md` — one row per decision that is not a content change (for example "we follow procedure X where it differs from source Y").
- `templates/sign-off-sheet.md` — one per publication.
- `templates/annotation-guide.md` — how to write the ground truth for evaluation scenarios.
