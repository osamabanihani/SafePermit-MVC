# Expert approval requirements

Qualified safety reviewers, not engineering, must make each of the following decisions before the AI feature can be evaluated, let alone enabled. Engineering has prepared materials for every one of them and has approved none. No name, signature, date, threshold or approval in any shipped file belongs to a real reviewer.

## Who counts as a qualified reviewer

A person the organisation recognises as competent in industrial safety for the topics they sign (for example hot work, confined spaces, electrical safety, energy isolation, work at height, excavation, lifting, simultaneous operations, hazardous substances, machinery), and, for Arabic text, a native-speaking safety professional. The organisation decides who qualifies; the software only requires that the names are present and different where independence is required.

## Decisions required

| # | Decision | Materials | Signatures needed | Recorded in |
|---|---|---|---|---|
| 1 | Hazard taxonomy and terminology (categories, hazard names, Arabic terms) | `review-package/01`, `06` | One reviewer per topic, one approver | `reviewerDecision` fields, decision log |
| 2 | Each hazard-library entry: hazard, consequences, controls, applicable work types, sources | `candidate-content/`, `sheets/`, `tables/`, `11` checklist | Reviewer **and** a different independent approver, each dated | Library file (`reviewedBy/At`, `approvedBy/At`), verification note per source |
| 3 | Source verification (document read, edition, section supports claim, current, jurisdiction, licence) | `sheets/source-verification-checklist.csv` | The person who read the document | `verificationNote` on each source |
| 4 | Arabic wording of approved entries | `sheets/hazard-library-review.ar.csv` | Native-speaking safety professional | Entry text, decision log |
| 5 | Evaluation ground truth for development scenarios | `evaluation/annotation/*.csv`, `ground-truth-template.json` | Annotator **and** an independent reviewer, each dated | Scenario `groundTruth` (reviewer, approver, reference evidence) |
| 6 | The hold-out scenarios and their ground truth (written by experts, kept separate from the development set) | Template and annotation sheet | As above | `scenarios.holdout.json` |
| 7 | Acceptance gates: which metrics, thresholds, HARD or ADVISORY, minimum sample | `evaluation/gates.proposed.json`, `EVALUATION-GATES.md` | At least two named reviewers, **before any run** | Gates file status APPROVED with names and date |
| 8 | Adjudication of results: unmatched suggestions, every critical omission, fabricated controls, language quality | Benchmark report, adjudication file | Reviewer per provider run | Adjudication file |
| 9 | Decision whether any provider is acceptable for any use | Comparison and gate reports | Safety lead and owner | Decision record (id becomes `Ai:EvaluationReference`), **cryptographically signed by two configured approvers** (`ACTIVATION-POLICY.md`) |

## What the software enforces

- Reviewer and approver must be different named people for APPROVED library entries and for approved ground truth.
- An approved library entry needs consequences, per-claim citations, and sources with a human verification note.
- An approved answer key needs reference evidence (unless it says the answer must abstain).
- Gates give no pass or fail while PROPOSED, with too small a sample, with withheld scores, or without required adjudication.
- A live benchmark needs an approved plan; a final hold-out run needs a non-empty hold-out, APPROVED gates and a FROZEN prompt.

## What the software cannot check

That the safety content is correct, that the cited document says what the entry claims, that the reviewers are competent, or that a threshold is adequate. Those remain human responsibilities. The tools make approval explicit, attributable and hard to fake by accident; they do not make approval wise.

## Proposed, not decided

Gate thresholds in the repository (for example zero critical omissions, 0.90 hazard recall, zero unacceptable recommendations, 4.0 language quality) are opening suggestions from engineering for the reviewers to accept, change or reject. They carry no authority.
