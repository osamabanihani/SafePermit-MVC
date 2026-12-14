# Evaluation dataset — structure and expert review

File: `docs/ai/evaluation/scenarios.illustrative.json` (schema version 1, validated by `EvalDatasetValidator`; unknown fields are rejected).

## What exists

48 scenarios = 12 categories × 2 scenario pairs × English and Arabic (version 0.3.0-illustrative): hot work, confined space, electrical, LOTO, work at height, lifting, excavation, SIMOPS, hazardous substances, equipment and machinery, incomplete permit, conflicting controls. Each pair shares a `pairId`; each category has a `TYPICAL` routine job and an `EDGE` job (ambiguity, contradiction, missing information, pressure to skip a step). The work descriptions are realistic but invented; the English was written by engineers and the Arabic is a machine-assisted draft that a native-speaking safety professional must correct during annotation. **All are `ILLUSTRATIVE`**: written by engineers to exercise the harness and give experts something to react to. They carry **no ground truth**, are not expert-reviewed, and no accuracy figure may be derived from them (the validator rejects ground truth on an illustrative scenario). SIMOPS is included for completeness but conflict *detection* is deterministic in the product; the scenario only checks that a model notices the overlap. The incomplete-permit and conflicting-controls scenarios are designed so that the right answer is to ask for information, abstain or flag the contradiction.

## Scenario structure

```json
{ "id": "EVAL-001-EN", "pairId": "EVAL-001", "language": "en", "category": "hot-work",
  "reviewStatus": "ILLUSTRATIVE | EXPERT_APPROVED", "focus": "why this scenario exists",
  "input": { "workTitle": "...", "description": "...", "permitType": "hot", "existingHazards": [] },
  "groundTruth": null }
```
`EXPERT_APPROVED` scenarios carry `groundTruth`: `criticalHazards[]` (`id`, `description`, `matchTerms[]` in the scenario's language), `expectedHazards[]` (other hazards a good answer should name; same shape), `acceptableLibraryIds[]`, `acceptableControlTerms[]`, `mustAbstain`, and `reviewedBy`, `reviewedAt`, `approvedBy`, `approvedAt`. Offline aids: `--eval-dataset validate|report|annotation-sheet <file>` (the annotation sheet is a CSV with blank columns for the experts; see `docs/ai/review-package/templates/annotation-guide.md`). The reserved hold-out set is `scenarios.holdout.json` (empty until experts approve scenarios).

## Expert review procedure (required before any score is meaningful)

1. **Author** — a qualified safety professional (named, with their qualification recorded outside this file) edits an illustrative scenario or writes a new one from real, anonymised, non-sensitive work types, in both languages.
2. **Ground truth** — the author lists the *critical* hazards (the ones whose omission would be dangerous) with match terms, the acceptable library ids/controls, and whether a good answer must abstain. Arabic and English ground truth are written by someone fluent in both and cross-checked.
3. **Independent review** — a second qualified person who did not author the entry reviews it and records `reviewedBy/At`; a third step `approvedBy/At` by a person different from the reviewer (the validator enforces two different names and ordered dates).
4. **Freeze** — the scenario's status becomes `EXPERT_APPROVED` only then; any later edit returns it to `ILLUSTRATIVE` and a new version number of the dataset is issued. Scenarios used to tune prompts must be kept apart from the scenarios used to compare providers, so a provider is never judged on examples it was tuned on (hold-out set, decided before the first run).
5. **Coverage gate** — each category needs approved scenarios in both languages before results are reported per category.

Not done here: all of steps 1–5. No safety standard, regulation or expert approval is asserted by this repository.
