# Import and validation procedure for reviewed content

Run these steps only after qualified reviewers have worked through the library file and signed it. All commands run from the repository root (use absolute paths):

```
dotnet run --project src/SafePermit.Web -- --hazard-library <command> ...
```

## 1. Validate the reviewed file

```
--hazard-library validate <reviewed.json>
--hazard-library report   <reviewed.json>
```

`validate` exits 0 only when the file is consistent. For an APPROVED entry it enforces: reviewer and approver named and different, dates in order, a potential consequence, every hazard/consequence/control citing one of the entry's own sources, and every source carrying an id, reference, issuer, an edition or access date, and a verification note. It also checks statuses, control kinds, origins, markup and duplicate ids for every entry, whatever its status. `report` shows counts and gaps; it says "usable by AI" only when the library is EXPERT_REVIEWED and valid with at least one approved entry.

## 2. Compare against what is published

```
--hazard-library diff      <published.json> <reviewed.json>
--hazard-library changelog <published.json> <reviewed.json>
```

`diff` lists entries added, changed and retired, and any violation (for example approved text changed without a version increase); it exits 2 on a violation. `changelog` prints change-log table rows for the history record.

## 3. Import

```
--hazard-library import-reviewed <reviewed.json> --current <published.json> --out <new-published.json>
```

Rules:

- The reviewed library status must be EXPERT_REVIEWED, and it must contain at least one APPROVED entry.
- The file must validate (step 1). Against `--current`, `libraryVersion` must increase, approved text may not change without a new entry version, and a published entry may not disappear: retire it instead.
- The result publishes only APPROVED and RETIRED entries. DRAFT and IN_REVIEW entries are stripped and counted in the summary ("stripped N unapproved").
- If any check fails, Nothing was written: the output file is not created and the exit code is 2.
- `--out` is required; the tool never overwrites the live file on its own.

Omit `--current` only for the very first publication.

## 4. Deploy and confirm

1. Place the published file where the application reads it (`Ai:LibraryPath`, default `content/hazard-library.json`) in a reviewed change; it is a content file, not code.
2. Start the application. Check the library state and approved count the application reports (the AI status endpoint). Anything other than Ready means no entry reaches a model.
3. Keep the signed review sheets and decision log with the version in the archive.

## Safety net

Even if someone sets a library's status to EXPERT_REVIEWED by hand without approving any entry, no entry is offered: every entry must itself be APPROVED, active and verified. Tests cover every library file shipped in the repository (placeholder, template, structure drafts, candidate content) to prove none can reach a model.

The AI feature also stays off by default; importing a library does not enable it.
