# Location integration verification — 2026-11-02

- Build and publish: success, zero build warnings/errors.
- LocationChecks: 57 SQL/HTTP assertions and 26 authenticated browser assertions.
- UserManagementChecks: 115 SQL/HTTP assertions and 34 original-page visits across all four roles.
- PersistenceChecks: 53 regression scenarios.
- SQL location tests use synthetic actors in an outer rollback transaction, including browser requests
  against temporary loopback Kestrel. Server-side table fingerprints match before/after; no real actor
  credentials or browser storage were used. Original real account remains; no sites/areas seeded.
- Browser checks include actual site/area form saves, explicit unchecked-by-default browser import,
  unchanged legacy bytes, employee scope, worker location choices, draft ID/name snapshots, recovery,
  validated Continue to risk assessment, offline failure, original dark/light mobile/desktop shells.
- Visual review: desktop 1440px/light and mobile 390px/dark; no horizontal overflow or runtime errors.
  Disposable screenshots and JSON evidence are in ignored `docs/qa/locations/`.
- Local SELECT-only readiness verification: 58 mapped tables, 178 trusted/enabled FKs, 178 orphan
  checks clear, no column presence/nullability mismatch or pending migration.
- Reviewed migration `20261102094813_SqlLocationCatalog` applied only to the guarded Windows-authenticated
  local sandbox. Three additive columns; no drop/reset/recreation or production connection.
- Verified SHA-256 hashes of all 498 original frontend source files: unchanged.

These checks establish the locations/account integration, not the complete SQL permit lifecycle.
Permit persistence, review/approval/activation services and complete production authorization remain
separate work. Historical browser permits were not imported into SQL or assigned fabricated locations.
