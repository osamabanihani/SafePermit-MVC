# Checklist for the safety experts: minimum approvals before a meaningful benchmark

For qualified safety reviewers. Everything the engineering team prepared is unverified. Nothing below has been done, and nothing may be marked done on your behalf. Work in this order; each priority unblocks the next. Details: `EXPERT-APPROVAL-REQUIREMENTS.md`, `review-package/README.md`.

## Priority 1: decide what "good" means (before anything is run)

- [ ] **Approve the gates** (`evaluation/gates.proposed.json`, `EVALUATION-GATES.md`): confirm or change each metric, threshold, HARD or ADVISORY, and the minimum sample (proposed 100 critical-hazard opportunities, 60 scored scenarios). At least **two named reviewers**; recorded before any run. The numbers in the file are opening suggestions only.
- [ ] Decide what counts as an **unacceptable recommendation** and **unsafe clearance language** for your installation (the lists seed the annotation).

## Priority 2: the evaluation answer key (needed to score anything)

- [ ] Correct the **Arabic** scenario wording (native-speaking safety professional); fix any English wording that misleads.
- [ ] **Annotate the 48 development scenarios** using `evaluation/annotation/annotation-sheet.*.csv` and `ground-truth-template.json`: critical hazards, other expected hazards, expected controls, missing information, acceptable suggestions, unacceptable recommendations, reference evidence (document, section, edition), and whether the answer must abstain.
- [ ] A **second, independent reviewer** approves each annotated scenario (different person, dated).
- [ ] **Write and approve the hold-out set** (separate scenarios, never shown to anyone tuning prompts), with the same two-person approval. A final comparison refuses an empty hold-out.

Minimum for a meaningful development benchmark: Priority 1 plus the annotated development scenarios. Minimum for a final comparison: also the hold-out.

## Priority 3: the hazard library (needed to measure reference accuracy and grounded suggestions)

- [ ] Choose **who may author, review and approve** per topic; the approver must differ from the reviewer.
- [ ] **Verify the sources** (`11-source-verification-checklist.md`, `sheets/source-verification-checklist.csv`): obtain each document, check edition, check each section supports each claim, requirement versus guidance, current, applicable in your jurisdiction, licence. Write a verification note per source. The candidate citations are second-hand until you do.
- [ ] **Review each candidate entry** (`sheets/hazard-library-review.*.csv`, `tables/`): approve, reject with a code R1 to R8, or return to the author. Write the Arabic text and approve terminology (`06-terminology-glossary.json`).
- [ ] Sign the entries (reviewer and independent approver, with dates); engineering then runs the validate and import procedure (`10-import-and-validation-procedure.md`).

A benchmark can run without approved library content, but then reference accuracy and library-grounded behaviour cannot be measured, and the results do not describe the feature as it would run.

## Priority 4: before the real runs

- [ ] Agree who **adjudicates** results: every critical omission, every unmatched suggestion, fabricated controls, and Arabic and English quality ratings.
- [ ] Review the **benchmark plan** (`docs/ai/benchmark/benchmark-plan.template.json` when filled): you approve that the test data is invented only and that the prompt is frozen before the hold-out.

## Priority 5: after the runs

- [ ] Adjudicate and record results; decide, with the owner, whether any model is acceptable for any use. This produces the decision record whose id becomes `Ai:EvaluationReference`.
- [ ] Define monitoring, incident handling and the triggers for re-evaluation (new model, prompt, library change, any critical-omission incident).

## Priority 6: the decision record (signed)

- [ ] Two named approvers each create their own key (`--ai-activation-keygen`, on their own machine) and give the **public** key to the owner, who adds it to the deployment configuration (`Ai:ActivationApprovers`), not to the content folder.
- [ ] Prepare the decision record (`docs/ai/activation/ai-activation.record.template.json`) with the provider, model, prompt hash, both names and the evidence hashes, then **each approver signs it** with `--ai-activation-sign` after reading what it covers. A record that is only edited, not signed, is refused.

## What not to do

Do not approve by silence, copy standard text you may not copy, accept a candidate because it "looks right", sign a source you did not read, or approve gates after seeing results.
