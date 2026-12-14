# Hazard & control library — design and readiness

## Current readiness: **nothing usable**

The shipped file `src/SafePermit.Web/content/hazard-library.placeholder.json` is a **format example**: seven DRAFT entries named `[PLACEHOLDER] …`, all marked `unverified`, with **no controls, no sources, no reviewers**. No hazard wording or control in the repository has been written or verified by a qualified safety professional, and nothing in the file may be used to plan, review or authorise real work. By default the library path (`content/hazard-library.json`) does not exist, so the library state is `MISSING` and a model is offered nothing.

## Can the existing schema hold it?

| Need | `Hazard` / `HazardCategory` (existing) | Verdict |
|---|---|---|
| Category, name, description | `CategoryId`, `Name`, `Description` | yes |
| Recommended controls | one free-text column `TypicalControls` | partly (no per-control id, language or review) |
| Active/inactive | `IsActive` | yes |
| Applicable permit/work types | none | **no** |
| Reference sources | none | **no** |
| Versioning | none (`UpdatedAt` only) | **no** |
| Expert review / approval status | none | **no** |
| Arabic and English text | single text | **no** |
| Use today | entities exist; **nothing reads or writes them** and the seeder only seeds roles and permissions | unused |

Decision: **reuse nothing for now and add no migration.** The library is a versioned, validated JSON file (`HazardLibraryFile`) behind `IHazardLibrary`. A database-backed implementation can replace it later without touching the AI code. Proposed future columns/tables (only when an expert-reviewed library exists and an admin editing screen is approved): extend `Hazard` with `Version`, `ReviewStatus`, `ReviewedBy/At`, `ApprovedBy/At`, `Unverified`, name/description in two languages; add `HazardControl(HazardId, Code, TextEn, TextAr)`, `HazardPermitType(HazardId, PermitTypeId)`, `HazardSource(HazardId, Title, Reference, Url)`, and an append-only `HazardRevision` for history.

## Entry structure

`id` (`HZ-HOT-001`), `categoryKey`, bilingual `name`/`description`, `controls[]` (`C1`… with bilingual text), `permitTypes[]` (permit type **codes**, lower-case, e.g. `hot`, `elec`; empty = all), `sources[]` (title, reference, url), `version`, `reviewStatus` (`DRAFT → IN_REVIEW → APPROVED → RETIRED`), `reviewedBy/At`, `approvedBy/At`, `active`, `unverified`. File header: `libraryId`, `libraryVersion`, `status` (`UNVERIFIED_PLACEHOLDER` | `EXPERT_REVIEWED`).

## Rules enforced by `HazardLibraryValidator` (checked on load; a broken file serves nothing)

- A placeholder library cannot contain APPROVED entries and every entry must be `unverified`.
- APPROVED requires: ≥ 1 control, an Arabic name, ≥ 1 titled source, a named reviewer **and a different named approver**, dates in order, not `unverified`, and the file status `EXPERT_REVIEWED`.
- RETIRED entries must be inactive; ids and control ids are unique and well-formed; no markup or links in any text.
- Only APPROVED, active entries of an `EXPERT_REVIEWED` library are ever offered to a model (`ApprovedFor(permitType)`); drafts, in-review, retired and unverified entries are invisible to the AI layer.
- When a model cites `libraryId` (`HZ-…` hazard or `HZ-…/C1` control) the server replaces the model's wording with the library's canonical text; an unknown id rejects the whole answer.

## How a real library gets made (not done here)

The full workflow, roles, offline tools (`--hazard-library validate|report|review-sheet|diff`), the reviewer checklist and the authoring template are in [HAZARD-LIBRARY-WORKFLOW.md](HAZARD-LIBRARY-WORKFLOW.md). In short: a qualified author drafts entries with sources, a different qualified person reviews, a third records the approval; the owner publishes the file as `content/hazard-library.json` (outside `wwwroot`); approved content can only change with a new version and a new approval (the diff tool enforces it); entries are retired, never deleted. SafePermit's engineers do not author approved content, and no approval exists in the repository.

Schema additions in phase 15: optional `categories[]` (bilingual; entries must use a declared category) and optional `workTags[]`.
