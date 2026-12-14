# Source verification checklist

The candidate content (`candidate-content/hazard-library.candidate.json`) cites public pages from OSHA and the UK HSE. Those pages were read on 2026-11-07 by an automated reader and paraphrased by engineering, so every citation is **second-hand** and **unverified**. No source is marked verified. A source becomes usable only when a qualified person completes this checklist for it and writes a verification note.

Spreadsheet version: `sheets/source-verification-checklist.csv` (one row per source per entry; the verification columns are blank).

## For each source

| Check | What to confirm |
|---|---|
| Document obtained and read | You have the document itself (not a summary of it, and not the engineering paraphrase) and have read the relevant parts |
| Edition recorded matches | The edition, date or revision in the file is the one you read |
| Section really supports each claim | For every claim that cites this source (hazard, each consequence, each control): the cited section says it, in substance |
| Requirement versus guidance stated correctly | "requirement" is used only where the document is mandatory in our jurisdiction; otherwise "guidance"; "not stated" if the document is silent |
| Still current | No newer edition or withdrawal supersedes it |
| Applies in our jurisdiction | The document applies where SafePermit is used, or is acceptable as a reference; note the difference if not |
| Licence or terms allow our use | We may paraphrase and cite it in the product; no text is copied where not allowed |
| Verified by (name) and date | Your name and the date; only a person fills this |

## Recording the result

Write what you checked in the source's `verificationNote` (for example, which sections you read and any limits). Fill `reference` (the exact section or clause), `issuer`, and `edition` or `accessedAt`. An APPROVED entry is refused by the validator if any source lacks these.

## When a source fails

Do not approve the claims that depend on it. Either find a better source and cite it, rewrite the claim to what the source supports, or reject the claim (reason code R1 or R2). Never fill a verification note you did not earn.

## Not to do

- Do not add a standard, regulation or clause number from memory. Add it only when you hold the document.
- Do not mark a source verified because the candidate text "looks right".
- Do not rely on the engineering team's paraphrase as the evidence; it is what you are checking.
