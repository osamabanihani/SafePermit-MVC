# Server-side authentication (phases 3a and 3b)

Status: **implemented and tested; `Auth:Mode=server` is the default since phase 5** (`local` only serves the legacy browser-test harness, see "Server mode" below). Everything below is enforced from SQL on each request: the browser's stored role, URL or workspace choice is never trusted.

Design follows `docs/backend-reference/AUTH-CONTRACT.md` and `SINGLE-COMPANY.ar.md` (one company per installation, Identity owns the password hash and lockout, no default account).

## Installer (console only, no public setup endpoint)

```bash
dotnet run --project src/SafePermit.Web -- --seed-reference-data     # roles, permissions and their links; idempotent
dotnet run --project src/SafePermit.Web -- --create-first-admin      # asks for email, name and a hidden password; refuses if any user exists
```

`--create-first-admin` creates exactly one ACTIVE `SYSTEM_ADMIN` (shown as "Admin") and an audit record. For an unattended install the password can come from `SAFEPERMIT_FIRST_ADMIN_PASSWORD` for that one command; clear it afterwards. The connection string is `ConnectionStrings:SafePermit` (user-secrets in development).

## Endpoints

| Method and path | Purpose |
|---|---|
| `GET /api/auth/csrf` | Sets the antiforgery cookie and returns `{ token, header: "X-CSRF-TOKEN" }`. Fetch it again **after** signing in or out (the token is bound to the signed-in identity). |
| `POST /api/auth/login` | `{ email, password, rememberMe }`. 200 returns the same body as `/me`. Wrong password, unknown email, disabled or locked account all return the same `401 INVALID_CREDENTIALS`. 5 failed attempts lock the account for 15 minutes; per-IP rate limit (`429`). |
| `POST /api/auth/logout` | 204. |
| `GET /api/auth/me` | `{ id, fullName, email, mustChangePassword, roles:[{key,label}], workspaces:["worker"\|"supervisor"\|"safety"\|"admin"] }`. Never includes a hash, stamp or token. 401 when signed out. |
| `POST /api/auth/set-initial-password` | `{ newPassword }`. First-login only: the caller just proved the temporary password; the new one must differ from it. 409 when no first-login change is pending. |
| `POST /api/auth/change-password` | `{ currentPassword, newPassword }` (8-128 characters, an uppercase letter and a digit; must differ from the current one). Clears `mustChangePassword` only after the new password is stored; old sessions are invalidated by the security stamp. |
| `GET /api/auth/workspace/{worker\|supervisor\|safety\|admin}` | The server-side replacement for the browser workspace gate. 200 allowed, 401 `SIGN_IN_REQUIRED` / `ACCOUNT_INACTIVE`, 403 `PASSWORD_CHANGE_REQUIRED` / `FORBIDDEN`. |

Every `POST` needs the `X-CSRF-TOKEN` header (otherwise 400). `/api/*` never redirects: it answers 401/403. The cookie is `safepermit.auth`, HttpOnly, SameSite=Lax, `Secure` outside development, 8 hours sliding (14 days with "remember me").

### Second factor (TOTP) — `Auth:Mfa:Enabled`, default off

Off (the default and every existing installation): login is unchanged and every `/api/auth/mfa*` endpoint answers 404. On: an account with
`ORG_ADMIN`, `SYSTEM_ADMIN` or `PLATFORM_OWNER` (`Auth:Mfa:RequiredRoles`), or any enrolled account, gets from a correct password only
`200 { "mfa": "SETUP_REQUIRED" | "CODE_REQUIRED" }` and the 5-minute partial cookie `safepermit.mfa` — no session; every protected API stays 401.
Contract, limits and open items: `docs/security/M1-ACCOUNT-SESSION-CONTRACT.md`. Do not switch it on before the sign-in UI and admin factor reset exist.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/mfa/challenge` | Partial sign-in, `CODE_REQUIRED`. `{ code }` or `{ recoveryCode }`. 200 = `/me` body and the session cookie (RememberMe as chosen at the password step). 401 `MFA_CODE_INVALID` (wrong, replayed or used), 401 `MFA_SIGN_IN_EXPIRED`, 423 `ACCOUNT_LOCKED`. |
| `POST /api/auth/mfa/setup/start` | Partial sign-in, `SETUP_REQUIRED`. `{ sharedKey, authenticatorUri, qrSvg }` (`no-store`; `qrSvg` is the URI drawn as an SVG QR code by the server, so the secret never leaves for a third-party QR service). |
| `POST /api/auth/mfa/setup/confirm` | `{ code }` from the new secret. 200 `{ me, recoveryCodes[10] }` (shown once, `no-store`) and the session cookie. `500 MFA_CHANGE_UNCONFIRMED`: outcome unknown — do not repeat; restart sign-in (`SETUP_REQUIRED` = not saved, `CODE_REQUIRED` = saved). The same code applies to the two signed-in factor and recovery-code changes below (session still valid = not saved). |
| `GET /api/auth/mfa` | Signed in, `no-store`. `{ enrolled, required, recoveryCodesLeft, factorSetAt, recoveryCodesSetAt }`. The two times change only when a factor or recovery-code change is saved: after a lost answer or `MFA_CHANGE_UNCONFIRMED`, compare them with the values read before the change instead of repeating it. Never a secret, code or hash. |
| `POST /api/auth/mfa/authenticator/start` / `confirm` | Signed in. Add or replace the factor: `{ currentPassword, code }` (code of the current factor if one exists), then `{ code }` of the new one. Ends every other session of the account. |
| `POST /api/auth/mfa/recovery-codes` | Signed in, enrolled. `{ currentPassword, code }`. Replaces all recovery codes. |

### Fingerprint or face sign-in (passkeys) — `Auth:Passkeys:Enabled`, default off

The person's own device checks the finger, the face or its screen lock (Windows Hello may offer its PIN) and signs a one-time challenge. The server stores a public key and
never receives fingerprint or face data. Optional for every role; the password keeps working. Devices are rows of `AspNetUserTokens`, so there is no migration. While the switch
is off every address below answers 404. `GET /api/auth/capabilities` returns `passkeys`.

Browsers allow this only over HTTPS or on a `localhost` name, never on a numeric address such as `127.0.0.1`. A device is tied to the host name it was added on.

| Endpoint | Behaviour |
| --- | --- |
| `GET /api/auth/passkeys` | Signed in. `{ devices: [{ id, name, addedAt }], codeRequired }`: the person's own devices only. |
| `POST /api/auth/passkeys/register/options` | Signed in, `{ currentPassword, code? }`; the code is required for an account with a second factor. 200 = the challenge. 400 `CURRENT_PASSWORD_INCORRECT` or `MFA_CODE_INVALID`, 423 `ACCOUNT_LOCKED`, 403 `PASSWORD_CHANGE_REQUIRED`, 409 `PASSKEY_LIMIT` (10 devices). Rate limited like the second factor. |
| `POST /api/auth/passkeys/register` | `{ name, credential }`, within five minutes of the challenge and once. 400 `INVALID_DEVICE_NAME` or `PASSKEY_NOT_ADDED`. |
| `DELETE /api/auth/passkeys/{id}` | 204, or 404 `PASSKEY_NOT_FOUND` (also for another person's device). |
| `POST /api/auth/passkeys/sign-in/options` | Anonymous. The challenge; it names no account. |
| `POST /api/auth/passkeys/sign-in` | Anonymous, `{ credential, rememberMe }`. 200 = `/me` body and the session cookie. 401 `PASSKEY_REFUSED` for every reason, including a disabled or locked account. Rate limited like the password. |

- The device check counts as both steps, so an account with a second factor is not asked for a code.
- Every password reset (by email, by an administrator, or the first password) removes the account's devices.
- Audit: `PASSKEY_ADDED`, `PASSKEY_REMOVED`, `PASSKEYS_REMOVED`, `PASSKEY_REAUTH_FAILED` (wrong password or code while adding), and `LOGIN_SUCCEEDED` with `method: passkey`.
- It signs a person in and does nothing else: permit decisions and permissions are unchanged.

### Server-side sessions — `Auth:Sessions:Enabled`, default off

Off: the cookie alone is the session (8-hour sliding ticket; 14-day persistent ticket with RememberMe; logout clears the browser's cookie only).
On (see `docs/security/M1-SESSION-MANAGEMENT-DESIGN.md`, slice 1): a full sign-in stores a row in `sessions` (token hash only); every
authenticated request needs that row unrevoked and before its absolute end (12 h, or 14 days with RememberMe, never extended); logout
(`POST /api/auth/logout`, `DELETE /api/owner/session`) revokes it, so copies of the cookie stop working while the account's other sessions
continue; `rememberMe` is ignored for ORG_ADMIN, SYSTEM_ADMIN and PLATFORM_OWNER; a request with `X-SafePermit-Background: 1` never renews
the cookie. Turning the switch on ends every existing session once.

Idle slice (same switch; needs migration `20261208105619_AddSessionLastActivity`, which is never applied automatically): a session also
ends 30 minutes after the last user activity (a page navigation, a state-changing request with `X-CSRF-TOKEN`, or the activity signal
below); GETs and anything marked `X-SafePermit-Background: 1` are not activity. With the switch on and the migration missing, sign-in and
every authenticated request answer `503 { code: "SESSIONS_UNAVAILABLE" }` (the cookie is kept).

| Endpoint | Auth | Notes |
|---|---|---|
| `GET /api/auth/session` | signed in | `{ serverNow, idleEndsAt, endsAt, idleMinutes }` of the presented session, `no-store`; not activity. 404 while the switch is off |
| `POST /api/auth/session/activity` | signed in + antiforgery | The page's activity signal (sent after real input); same answer. 404 while the switch is off |

## Who can open what

| Workspace | Role keys accepted | Grant source |
|---|---|---|
| worker | `WORKER` | `user_roles`, or an active `membership_roles` row (site-scoped allowed) |
| supervisor | `SITE_SUPERVISOR` | same |
| safety | `SAFETY_MANAGER` | same |
| admin | `ORG_ADMIN`, `SYSTEM_ADMIN` | company-wide grants only; a site-limited grant never makes an Admin |

Access also requires: account `ACTIVE`, not deleted, first-login password already changed, and for membership grants an `ACTIVE` membership in an `ACTIVE` organization (and an `ACTIVE` site of that organization for site-scoped grants). Disabling a user ends the session on the next request.

## Server mode (phase 3b)

`Auth:Mode` defaults to `server`. Only the explicit value `local` (appsettings, user-secrets or `Auth__Mode`) selects the browser-local mode that the legacy browser tests still use; it has no sign-in of its own, no sample accounts and no sample data, and it is removed in phase 6. Without a database connection the host fails closed: the workspaces answer 503.

In server mode:

- **Pages:** `/worker/`, `/supervisor/`, `/safety/` and `/admin/` are served only to a signed-in, active account with the matching live role grant. Anonymous: redirect to `/auth/login/?reason=sign-in-required`. First-login account: redirect to the password page. Wrong role: redirect to the account's own dashboard, or 403 if it has no role. Disabled account: signed out and redirected. Without a database the workspaces answer 503 (fail closed). Public pages, `/shared`, `/assets` and `/auth` stay public.
- **Cookies:** `safepermit_mode=server` (not secret; tells the pages the server is the authority) and `safepermit_identity` (readable display copy: name, email, role labels, workspaces; no secret, decides nothing; removed on sign-out). Access is decided only by the HttpOnly `safepermit.auth` cookie and the live database.
- **Browser code:** `shared/js/account-onboarding.js` and `auth/login/sign-in.js` switch to the API: sign-in, sign-out (`safepermit:signout` is cancelled so the logout call finishes first), first-login password (`POST /api/auth/set-initial-password`, new password only; it must differ from the temporary one), change password. Quick-role buttons and demo notes are hidden. Changing the sign-in email is not available in server mode yet. The browser-local directory (`listUsers`) is empty in server mode. The "Remember me" box is sent as `rememberMe` (only an explicit tick counts). When the login answers `mfa`, both sign-in pages run the second step in `shared/js/mfa-step.js` (script version `?v=13.11.0` on the changed files) and open the workspace only after it succeeds.
- **Sessions end immediately** when an account is disabled, its password is reset or its role is changed (the security stamp is checked on every request).

### Employee API (company Admin with `user.manage`; installer admin and own account protected)

| Method and path | Purpose |
|---|---|
| `GET /api/admin/users?q=&role=&status=&page=` | Directory, 50 per page. |
| `POST /api/admin/users` | `{ fullName, email, role, siteId? }`. Role is `WORKER`, `SITE_SUPERVISOR`, `SAFETY_MANAGER` or `ORG_ADMIN` (never `SYSTEM_ADMIN`; no company id). Optional active site gives a site-scoped role; its membership is derived from the site. Returns `{ user, temporaryPassword }` once (`Cache-Control: no-store`); the account must change it at first login. 409 for an existing email. |
| `PUT /api/admin/users/{id}/role` | Replaces the company-wide product role. |
| `PUT /api/admin/users/{id}/status` | `ACTIVE`, `INACTIVE` or `BLOCKED` (only `ACTIVE` can sign in). |
| `POST /api/admin/users/{id}/reset-password` | New one-time temporary password; first-login flag set again. |

## Not done yet (be explicit)

- **Day-to-day workflows run on the server** (phase 4, see `docs/SERVER-DATA-API.md`).
- The Admin **Users page** now runs on the employee API in server mode (slice 4b, see `docs/SERVER-DATA-API.md`).
- The login page has no demo notice, quick role buttons or sample accounts (phase 5).
- Resource-level authorization (this company/site/assignment/permit) belongs to the permit services of phase 4. Policies here say which workspace an account may enter.
- The Platform Owner sign-in is a separate identity and boundary and is not part of this phase.
- The permission keys in `ReferenceDataSeeder` are a **proposed** vocabulary derived from `AGENTS.md`; review before relying on them.
- Cookie data-protection keys must be preserved across restarts and shared across instances in production. Script URLs carry `?v=13.10.0`; bump it when deploying so browsers fetch the changed files.

## Verified (2026-11-06)

- `dotnet test tests/SafePermit.Web.Tests` (25 tests): the real app against a throwaway SQL Server database created from the migrations and dropped afterwards (`SafePermit_Dev` is never touched). Covers generic credential errors, HttpOnly cookie, no secrets in responses, 401 not redirect, CSRF required, lockout, first-login flows, each role opens only its workspace, disabled account loses its session at once, site-scoped grants, idempotent seeding, the first-admin command, page protection in server mode, the employee API (temporary password, role change, status, reset, protected accounts) and the identity cookie.
- `node tools/e2e-server-mode.cjs`: a real browser against the real host, SQL Server and installer command (throwaway database `SafePermit_E2E_xxxx`, dropped at the end): 17/17 checks, including anonymous redirect, demo buttons hidden, wrong password, admin sign-in, worker creation, sign-out, first-login password page and workspace separation.
