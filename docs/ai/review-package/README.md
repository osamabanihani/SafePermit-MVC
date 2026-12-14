# Expert safety review package (for qualified safety professionals)

The package now holds 65 candidate hazard entries (in `candidate-content/`) for you to review. They are unverified: the text is an engineering paraphrase of public pages, not a standard, and every citation is second-hand until you verify it.

**Everything in this package is a proposal and is unverified.** It was written by the SafePermit engineering team, who are not safety professionals, to give you something to correct. Nothing here is reviewed, approved or a safety standard, no regulation or standard is cited or relied on, and nothing may be used to plan, review or authorise real work. Nothing here records an approval for anyone; an approval exists only when you are named in the file by your own hand.

## What you are being asked to do

SafePermit is a permit-to-work application. An AI feature is being prepared that may later *suggest* hazards and controls to a worker (never approve anything). Its suggestions must be grounded in a library of hazards and controls **that qualified people have written, checked against documents, and approved**. You are the people who make that library real, and later the people who write the "answer key" (ground truth) that decides whether any AI model is good enough. Until you do, the feature stays off.

## Contents

| File | What it is | What you do with it |
|---|---|---|
| `01-hazard-taxonomy.json` | Proposed hazard categories, candidate hazard *names*, permit types and activity types, in English and draft Arabic | Add, rename, merge or delete; record each decision in `reviewerDecision` |
| `02-proposed-hazard-drafts.library.json` | The same 65 candidate hazards as empty DRAFT library entries (structure only: no description, controls or sources) | Complete, rewrite or delete each entry (see the workflow) |
| `03-control-prompts.json` | Eight questions in the order of the usual hierarchy of controls, to prompt you when writing controls | Use as a checklist; they are not controls |
| `04-required-references.json` | The kinds of documents you will need to cite; none has been supplied | Decide which apply; supply them; list them as sources |
| `05-evidence-and-source-fields.md` | What a source must record for an entry to be approvable | Fill the source fields exactly |
| `06-terminology-glossary.json` | Draft Arabic terms for safety vocabulary | Confirm or replace each term in `arApproved` |
| `07-review-workflow.md` | Roles, stages, checklists, sign-off sheet | Follow it |
| `08-version-control-and-change-tracking.md` | How changes are recorded and how approved content is protected | Follow it; templates for the change log and decision log are included |
| `candidate-content/` | 65 candidate hazard entries drafted by engineering from public pages of two government safety agencies (named per source in the file) read on 2026-11-07 (second-hand, paraphrased, **unverified and unapproved**), plus a readiness report | Verify, correct, translate, approve or reject each entry |
| `sheets/` | Reviewer spreadsheets in English, Arabic and both, and the source verification checklist | Work through them; they record nothing until you fill them |
| `tables/` | One readable table per category in English and Arabic | Read and mark up |
| `09-approval-and-rejection-procedures.md` | Roles, approval, rejection codes R1 to R8, return to author, appeal | Follow it |
| `10-import-and-validation-procedure.md` | How reviewed content is validated and published | Follow it (engineers run it) |
| `11-source-verification-checklist.md` | What to check for each cited source | Complete it per source |
| `templates/` | Sign-off sheet, change log, decision log, annotation guide | Copy and use |

Related: `docs/ai/HAZARD-LIBRARY-WORKFLOW.md` (the tools: validate, report, review sheet, diff), `docs/ai/EVALUATION-DATASET.md` and `docs/ai/evaluation/` (scenarios to annotate), `docs/ai/EVALUATION-GATES.md` (the proposed pass thresholds you must decide).

## Rules for this package

1. Nothing proposed here becomes true because you did not object. Silence is not approval; only a named signature with a date is.
2. If a hazard, control, term or threshold is wrong, change it or delete it. Do not leave doubtful content in place for later.
3. Write controls from documents you can cite. Where you cannot cite a source, say so in the entry and leave it unapproved.
4. Do not copy text you may not copy; cite the document and section instead.
5. Arabic and English must say the same thing. Have the Arabic checked by someone fluent who also understands the safety meaning.
6. The person who writes an entry cannot be the one who approves it.
