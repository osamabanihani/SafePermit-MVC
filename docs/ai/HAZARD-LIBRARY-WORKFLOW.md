# Hazard library — authoring and review workflow

The full package prepared for the experts (taxonomy, candidate hazard names, control prompts, required references, evidence fields, terminology, workflow, change tracking and templates) is in `docs/ai/review-package/` (start at its README). This page describes the tools and the short version of the steps.

Purpose: let qualified safety professionals write, review and approve the hazard library that grounds AI suggestions (and, later, other features) without engineers authoring safety content. Design and rules: [HAZARD-LIBRARY.md](HAZARD-LIBRARY.md). **Nothing in the repository is approved; the shipped file and the template are explicitly unverified.** This workflow never records an approval for anyone: an approval exists only when a named expert is written into the file.

## Roles (people, not accounts)

| Role | Who | Can |
|---|---|---|
| Author | a qualified safety professional | create or edit DRAFT entries |
| Reviewer | a different qualified person who did not author the entry | review a DRAFT, record `reviewedBy`/`reviewedAt`, request changes |
| Approver | a third person, different from the reviewer, accountable for the installation's safety content | record `approvedBy`/`approvedAt`, set APPROVED |
| Library owner | the installation owner | confirms the process, deploys the file, sets the library `status` to `EXPERT_REVIEWED` |
| Engineer | SafePermit developer | runs the tools, never writes entry content |

## Supported content (per entry)

Category (`categories[]`, bilingual); applicable permit types by **permit type code** (lower-case, e.g. `hot`; empty = all) and optional work tags; hazard name and description in English **and** Arabic; recommended controls (`C1`, `C2`…, each bilingual); source documents (title, section/page reference, optional link); `version`; review trail (`reviewedBy/At`, `approvedBy/At`); `reviewStatus` (`DRAFT`, `IN_REVIEW`, `APPROVED`, `RETIRED`); `active`; `unverified`.

## Steps

1. **Start** from `docs/ai/library/authoring-template.json` (valid, unverified). Keep `status: UNVERIFIED_PLACEHOLDER` and `unverified: true` on every entry while drafting.
2. **Author** an entry: category, permit types, bilingual name and description, controls, and *at least one source document you can cite* (no source, no approval). Do not copy text you may not copy; cite it.
3. **Check structure** (offline, reads files only):
   ```bash
   dotnet run --project src/SafePermit.Web -c Release -- --hazard-library validate C:\full\path\library.json
   dotnet run --project src/SafePermit.Web -c Release -- --hazard-library report C:\full\path\library.json
   ```
   `validate` lists structural problems; `report` shows, per unfinished entry, what is still missing (Arabic text, controls, sources, review, approval) and whether the library is usable by AI (it is not until an approved, reviewed library exists).
4. **Review**: export a review sheet for the reviewer (CSV with Arabic, one row per entry, blank decision and comment columns):
   ```bash
   dotnet run --project src/SafePermit.Web -c Release -- --hazard-library review-sheet C:\full\path\library.json --out C:\full\path\review.csv
   ```
   The reviewer works through the checklist below, writes comments, and either asks for changes (back to the author) or records `reviewedBy`/`reviewedAt` and sets `IN_REVIEW`.
5. **Approve**: a different person checks the review and records `approvedBy`/`approvedAt`, removes `unverified`, sets `APPROVED`. The validator rejects an approval without a source, a control, Arabic text, two different names, or in-order dates.
6. **Publish**: when the owner confirms the process, set the library `status` to `EXPERT_REVIEWED`, increase `libraryVersion`, and deploy the file as `content/hazard-library.json` (outside `wwwroot`).
7. **Change later**: before merging any change run
   ```bash
   dotnet run --project src/SafePermit.Web -c Release -- --hazard-library diff C:\full\path\old.json C:\full\path\new.json
   ```
   It fails (exit 2) if approved content changed without a higher `version` **and** a newer approval, if a version went down, or if an approved entry was deleted (retire it instead). Changed approved content must go back to review.
8. **Retire** rather than delete: `reviewStatus: RETIRED`, `active: false`.

## Reviewer checklist (per entry)

- [ ] The hazard is described clearly and applies to the permit types listed.
- [ ] Each control is specific, actionable and technically sound for those work types; none is weaker than the organisation's own procedures.
- [ ] Nothing says or implies that the work is safe, approved or that no further controls are needed.
- [ ] Arabic and English say the same thing (checked by someone fluent in both).
- [ ] Every source exists, is current, is cited precisely (section/page), and supports the control.
- [ ] No regulatory compliance is claimed unless the cited source says so and the reviewer has verified it.
- [ ] The entry does not conflict with another entry or with the organisation's procedures.
- [ ] Missing or uncertain items are marked for the author rather than guessed.

## What this does not do

It does not make an entry correct (a validator cannot judge safety), does not store a reviewer's identity beyond the name typed into the file (the owner's change-control and the git history are the record), and does not approve anything automatically.
