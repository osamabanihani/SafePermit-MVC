# SQL location catalog (one company per installation)

Keep the existing Sites & Areas page, cards and dialogs. There is no company picker and no sample
site seed. The shared SQL catalog supplies Site scope and worker permit site/area options.

- GET `/admin/sites-areas/`: authenticated company admin with site.manage; original view.
- GET `/api/admin/locations`: management catalog including inactive records and concurrency versions.
- POST `/api/admin/locations/sites` / `sites/{id}`: create/update name, unique company site code,
  description and Active/Inactive state. Update requires the last rowversion. No hard delete.
- POST `/api/admin/locations/areas` / `areas/{id}`: create/update under an existing site. Area code
  unique within its site. Existing areas cannot be reassigned to another parent (preserve history).
- POST `/api/admin/locations/import`: explicit selected browser records only, atomic batch. No
  automatic migration of built-in examples; original localStorage bytes remain untouched.
- GET `/api/locations`: authenticated, password setup completed; active sites and active areas only,
  restricted to company-wide/site-scoped role grants. No fallback to browser examples on error.
- POST `/api/locations/validate`: CSRF, same scope checks, area must be active and belong to selected
  active site. Worker Continue and the final submit step revalidate; this is not a SQL permit-submit API.

All mutations require CSRF and live SQL site.manage permission; workers/supervisors/safety cannot
edit the catalog. Deactivation preserves IDs, assignments and historical FKs; children become
unavailable through parent status, without overwriting their own statuses. Duplicate/conflicting
updates fail without partial data or audit. Audit fields preserve actor and changed values.

Existing schema needs a nullable sites.description plus SQL rowversion columns on sites/work_areas.
The reviewed additive EF migration adds only these columns, never drops/recreates data. The required
legacy Organization FK uses the single installation owner: reuse exactly one active owner; if absent,
create explicitly labeled internal installation metadata atomically with the first admin-created site.
It does not represent a fabricated customer name and is never a public company registry or picker.
Multiple owner records cause a configuration failure rather than choosing an arbitrary company.

Validation uses rollback-only synthetic SQL/HTTP fixtures and authenticated browser workflows.
No real user/password/session or existing browser storage is used as a test actor/source.

## Client behavior and error contract

Employee scope refreshes on opening the original Add User dialog, so new sites appear without a
separate browser catalog. Failure blocks Save; a missing selected site is never silently broadened to
company-wide access. Admin role remains company-wide. All company sites means current and future
active sites, not an empty personal scope.

Permit Basic Info uses SQL IDs for selection and stores `siteId`/`areaId` plus human-readable `site`/
`area` name snapshots in the existing personal browser draft. This preserves display compatibility
with original review/detail pages. Pre-SQL location drafts have no verifiable IDs: recovery is blocked
without erasing the source, and the worker must explicitly start fresh/reselect real locations.
If a referenced SQL site/area is later inactive, it cannot pass Continue or final submit validation.
Historical local permits retain their names and IDs; no migration assigns fabricated locations.

APIs return 401 for unauthenticated requests, 403 for insufficient permission/pending password setup,
400 for invalid fields/selections, 404 for missing update targets, and 409 for duplicate/stale writes.
Writes use JSON, same-origin Identity cookies and `X-CSRF-TOKEN` from the server session bootstrap.
Never retry a timed-out write blindly: reload to see whether it committed first. Successful writes are
audited with actor, installation owner, previous/current values; versions are SQL-generated rowversions.
