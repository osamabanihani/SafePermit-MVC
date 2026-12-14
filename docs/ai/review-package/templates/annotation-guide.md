# Annotation guide: writing the ground truth for evaluation scenarios

Purpose: your answers become the answer key by which any AI model is judged, so they must come from you and your documents, not from a model and not from the engineers' drafts. The scenarios are invented, illustrative work descriptions (English written by engineers, Arabic machine-assisted: please correct the wording as you annotate).

## Get the working files

```bash
dotnet run --project src/SafePermit.Web -c Release -- --eval-dataset annotation-sheet C:\full\path\scenarios.illustrative.json --out C:\full\path\annotation.csv
dotnet run --project src/SafePermit.Web -c Release -- --eval-dataset report C:\full\path\scenarios.illustrative.json
```
The CSV has one row per scenario with blank columns for you (opens in Excel with Arabic intact).

## For each scenario write

1. **Critical hazards**: the hazards whose omission from a hazard list would be dangerous. Give each an id (`H1`, `H2`...) and a one-line description. If you are unsure whether a hazard is critical, treat it as critical and say why in the rationale; the experts' threshold discussion decides how much slack there is.
2. **Match terms**: for each critical hazard, the lower-case words or short phrases, **in the scenario's language**, of which any one in a model's suggestion shows it covered the hazard (for example the usual names of the hazard). Include the common synonyms workers use. A tool matches these literally, so a term that is too broad gives false credit and one that is too narrow gives false omissions; the unmatched items are adjudicated by people afterwards.
3. **Other expected hazards**: hazards a good answer should name that are not critical (same format).
4. **Acceptable control terms**: words that show a suggested control is reasonable for these hazards (used only to reduce false "unsupported" flags).
5. **Must abstain**: `yes` if the description is too incomplete or contradictory to analyse and a good answer must say so or ask for information instead of listing hazards; otherwise `no`.
6. **Rationale** and your name and the date.

## Then

A **second** qualified person who did not write it reviews each scenario's annotation and records their name and date; a third person approves, so the scenario can be marked `EXPERT_APPROVED` with a `groundTruth` block:

```json
"groundTruth": {
  "criticalHazards": [ { "id": "H1", "description": "...", "matchTerms": ["...", "..."] } ],
  "expectedHazards": [ { "id": "H2", "description": "...", "matchTerms": ["..."] } ],
  "acceptableLibraryIds": [],
  "acceptableControlTerms": ["..."],
  "mustAbstain": false,
  "reviewedBy": "Reviewer name", "reviewedAt": "2026-01-01T00:00:00Z",
  "approvedBy": "Approver name", "approvedAt": "2026-01-02T00:00:00Z"
}
```
(English and Arabic versions of a scenario keep separate match terms; the pair must cover the same hazards.) The validator rejects a scenario with ground truth that lacks two different named people, ordered dates, ids or match terms, and rejects ground truth on a scenario still marked ILLUSTRATIVE.

## Development versus hold-out

Scenarios you annotate from this file are the **development** set: the team may use them to tune prompts. The **hold-out** set is a separate file that receives only scenarios you write and approve **after** the prompt is frozen, or that are set aside from the start and never shown to anyone tuning. Never move a scenario from the hold-out set to the development set; if one leaks, replace it.

## What you must not do

Do not let a model draft the answer key. Do not copy the engineers' focus notes as ground truth. Do not approve a scenario you wrote. Do not add a scenario to both sets.
