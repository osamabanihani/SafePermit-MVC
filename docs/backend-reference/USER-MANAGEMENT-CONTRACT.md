# User management: one company per installation

This database/application instance is sold/deployed for one company. It is not multi-tenant SaaS.

- GET /admin/users/ and /admin/users/index.html: authenticated company administrator, password setup
  completed; SQL directory, search, role/status filters and paging, in the preserved original shell.
- POST /admin/users/: CSRF-protected FullName, Email, RoleId, optional SiteId. Exactly the four product
  roles are assignable. No OrganizationId in the DTO. Company-wide roles are stored in user_roles.
  A site-scoped operational role uses the existing site owner/membership records internally; no
  company ownership is chosen or created by the employee form. Invalid/inactive sites are rejected.
- POST /admin/users/organizations no longer exists. No organization/company creation UI is exposed.
- Every account is ACTIVE, locked-out after configured failed attempts, and MustChangePassword=true.
  Initial password is random and shown once after commit in no-store HTML, never audit/TempData/storage.
  Existing emails are never silently reused or changed. Account/grant/audit writes are transactional.

SYSTEM_ADMIN remains bootstrap-only. An active ORG_ADMIN with user.manage can administer employees
of this installed company via user_roles; compatibility for pre-existing unscoped admin memberships
is retained. A legacy site-only admin grant does not grant company-wide management. Worker,
supervisor and safety roles cannot manage employees. Disabled accounts and revoked grants are
rechecked from SQL. Site resource authorization must remain explicit in future business services.

Organizations tables/FKs are retained as internal compatibility metadata, not a user-facing list of
companies. There are no fabricated company records or required company-registration steps. Identity
branding can be configured once during customer installation separately from employee onboarding.

SQL/HTTP tests use synthetic actors/rows under one rolled-back transaction, even when a real account
exists. Baseline counts and SHA-256 digests are compared. AuthChecks retains its existing-user safety
refusal. Real directory rows are omitted from browser screenshots. No production/multi-company
isolation or completed SQL permit workflow is claimed.

Location follow-up: Sites & Areas is now server-backed. The Add User modal refreshes the shared
active SQL catalog when opened. See LOCATIONS-CONTRACT.md for live validation, status and import rules.
