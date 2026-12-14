# Server authentication, phase 1

> Current business model: one company per installation. Company selection/creation in user management has been removed; SINGLE-COMPANY.ar.md supersedes older multi-company instructions below.

User-management increment: `/admin/users/` is now a real scoped server page rather than a workspace
redirect; see USER-MANAGEMENT-CONTRACT.md. Other business workspaces still use the boundary below.

Only the existing local SQL Server sandbox is permitted. No schema migration is required.
No browser account/password verifier is imported, and no default user is seeded.

| Entry | Contract |
|---|---|
| CLI `--create-first-admin` | Interactive local console only. Hidden password; refuses any existing user. Atomically creates one ACTIVE SYSTEM_ADMIN and an audit record. No public setup endpoint. |
| GET `/auth/login/` | Existing branded sign-in view, now SQL/Identity only. Anonymous requests allowed. |
| POST `/auth/login/` | Email/password/rememberMe/local returnUrl, antiforgery required. Generic credential errors, Identity lockout, IP rate limit. Successful login sets an HttpOnly cookie. |
| GET `/system/login` | Redirect to the canonical sign-in URL. |
| GET `/system/workspace` | Authenticated active account, completed password setup; redirects to the original role dashboard. Optional `/account/overview` retains account details without replacing the workspaces. |
| GET/POST `/account/password` | Authenticated active account; current password + matching 8–128-character new password, uppercase + digit. Reject reuse. Clear first-login flag only after successful change. Refresh cookie after commit. |
| POST `/account/logout` | Antiforgery required; removes the actual server session cookie. GET never logs out. |
| `/admin/*`, `/worker/*`, `/supervisor/*`, `/safety/*` | Anonymous requests challenge to login. Authenticated requests require the live DB role/active membership; wrong role gets 403. Original Razor pages/sidebar/workflow render with a real server identity bridge. Permit business operations remain browser-local until SQL adapters ship. |

All role access is evaluated from SQL; client storage/role words are ignored. Global grants count only
for SYSTEM-scoped roles. Organization grants require active membership and active organization;
site-scoped grants require an active site in that same organization. This phase does not authorize
SQL business-resource access: those endpoints/services do not exist yet. No organization ownership
or site scope is inferred from a selected workspace. Disabled/deleted users, lockouts and security
stamp changes invalidate the cookie on the next request. Role changes are reflected on each request.

Identity owns PasswordHash, AccessFailedCount and LockoutEnd. Legacy FailedLoginCount/LockedUntil
remain unused for compatibility. Passwords and hashes are never returned or placed in audit JSON.
Cookie uses the framework data-protection store; preserve/protect its keys across deployment restarts.
Development HTTP is loopback-only; production uses HTTPS and Secure cookies.

Verification: offline persistence regressions; live read-only HTTP checks; live SQL-backed Identity
and HTTP scenarios inside one explicitly rolled-back test transaction against the local sandbox,
only while it contains no users. No permanent test administrator is created.
