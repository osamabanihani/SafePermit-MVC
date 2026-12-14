# M1 — Session management: design and open decisions

Status: **design. No session-management code exists yet.** Values marked *Decision* need the owner's answer before they are fixed in
code. Until then the proposals are the defaults implementation will use, behind configuration (`Auth:Session:*`), so an answer changes
a setting, not the design.

## Measured behaviour (step 1, 2026-12-08)

Measured on throwaway databases with the unchanged code. The test host has the second factor off, as on every existing installation;
the MFA case uses the MFA test host. Times are moved with a test clock given to the cookie handler; production uses the system clock.
Each session ticket was decoded with the application's own ticket format, so issue and expiry times are measured, not inferred. The
facts are pinned as assertions in `tests/SafePermit.Web.Tests/SessionBehaviourTests.cs` (6 tests) plus one replay check in `MfaTests`,
so a later policy change has to change them on purpose. Evidence: `%LOCALAPPDATA%\Temp\claude\m1-evidence\session-measure\` (tables and trx).

| Question | Ordinary sign-in | RememberMe |
|---|---|---|
| Browser cookie | No `expires`: a browser-session cookie, gone when the browser session ends (browsers that restore sessions may keep it) | `expires` = ticket expiry: survives a browser restart; the attribute moves forward on every renewal |
| Ticket lifetime at sign-in | 8 h | 14 days |
| Request at 3h59 / 4h01 (ordinary); 6d23h / 7d01h (RememberMe) | not renewed / renewed | not renewed / renewed |
| When renewal happens | A request after **more than half** of the ticket's lifetime has passed. Earlier requests do not renew. | Same rule. The renewed ticket keeps the full 14-day span. |
| One request just before the end | At 7h59 it restarts a full 8 h | At 13d23h it restarts a full 14 days |
| First request just after the end | 8h01: 401 | 14d+1m: 401 |
| Background polling, no user action | Every 30 min for 48 h: never refused, 12 renewals | Every 6 h for 60 days: never refused, 8 renewals |
| Absolute limit | None | None |

Which requests renew, measured at 4h01:
- **Renew:** signed-in API (`/api/auth/me`), the anonymous `/api/auth/csrf`, a 403 answer (worker on `/api/admin/users`, SIMOPS
  notices), and a workspace page. Every request that reaches the authentication middleware renews past half-life, whatever its answer.
- **Do not renew:** static files (`/index.html`), which are served before authentication.

The two real pollers:
- **Platform owner pages:** `GET /api/owner/session` every 30 s, and **also in a hidden tab**. Hidden-tab timers are throttled by
  the browser, but not stopped.
- **SIMOPS notices:** `GET /api/safety/simops/notices` every 30 s, only while the tab is visible.

An open owner tab therefore keeps a session alive indefinitely. A visible SIMOPS tab does too.

What ends a session (immediately, measured):

| Event | That session | Other sessions of the account | Copy of the old cookie |
|---|---|---|---|
| Logout | Ended in that browser (cookie deleted) | Unaffected | **Still accepted (200).** Logout does not revoke anything on the server; a copied cookie stays valid until it expires and can keep renewing. |
| Own password change | Continues (re-issued) | 401 | 401 |
| Admin password reset | 401 | 401 | 401 |
| Admin role change | 401 | 401 | 401 |
| Admin status INACTIVE | 401 | 401 | 401 |
| Second-factor replacement | Continues (re-issued) | 401 | 401 |

Account-level changes work because the security stamp is checked on every request. The gap is logout of a single session: nothing
records it on the server.

## Decision table (owner decisions recorded 2026-12-08)

| # | Decision | Recommended | Main trade-off | Owner decision (2026-12-08) |
|---|---|---|---|---|
| A | Absolute lifetime | 12 h ordinary; 14 days RememberMe, never extended by activity | A long shift needs one new sign-in per 12 h; a remembered device repeats the full sign-in (with second factor) every 14 days | Approved: 12 h ordinary, 14 days RememberMe, never extended by activity |
| B | Idle timeout (user activity only) | 30 min ordinary; RememberMe not exempt: 8 h | Shorter is safer on shared site tablets but interrupts form filling; the expiry warning (design item 4) softens this | Approved with a change: 30 min for **all** accounts at first, RememberMe included (not 8 h) |
| B2 | Background requests renew sessions | No: pollers send `X-SafePermit-Background: 1` and neither renew nor count as activity | Every poller must be marked; an inventory test enforces it | Approved: polling neither renews authentication nor resets inactivity |
| F | Logout revokes on the server | Yes: session rows (design step 2), checked on each request | One indexed lookup per request; closes the measured copied-cookie gap | Approved |
| G | RememberMe for privileged roles (ORG_ADMIN, SYSTEM_ADMIN, PLATFORM_OWNER) | Not offered: the box is ignored for these roles | Admins sign in more often; their sessions never outlive A's 12 h | Approved, enforced on the server |
| C | Store IP and user agent for the session list | Truncated IP (/24, /48) and browser/OS name only. Retention to be decided; no cleanup is built until it is | Helps users spot a foreign session; it is personal data | Not now: no IP or user-agent collection and no retention cleanup yet |
| D | Admin power over another user's sessions | None beyond today's disable / password reset (which end all sessions) | Waits for the admin recovery policy's authority model | No new administrative authority over other users' sessions |
| E | Extra operations needing recent reauthentication | Owner to choose from: role changes, admin password reset, permit-type configuration, billing | Each one adds a password (and code) prompt to that task | Separate decision, still open |

A, B2 (renewal part), F and G are implemented in slice 1 (below) behind `Auth:Sessions:Enabled`, which is **off** unless configured, so an
existing installation keeps the measured behaviour above. B and the activity half of B2 are in the idle slice (same switch); the expiry
warning and the session list are the next slices.

## Slice 1 (implemented 2026-12-08, switch off by default)

`Auth:Sessions:Enabled` (default `false`). With it off, every code path is the one measured above (the measurement tests still pin it). With it
on (`src/SafePermit.Web/Security/SessionService.cs`, hooked in `AuthSetup`):

- **No migration.** The existing `sessions` table already has every column slice 1 uses (`id`, `user_id`, `token_hash` with its unique index,
  `created_at`, `expires_at`, `revoked_at`). `ip_address` and `user_agent` stay empty (decision C). `LastActivityAt` belongs to the idle slice
  and is not added yet.
- **Created only after full authentication.** `POST /api/auth/login` when no second factor is owed, otherwise only the second-factor step
  (`challenge`, `setup/confirm`) stores a row. The partial `safepermit.mfa` sign-in never has one. A wrong password stores nothing.
- **Token, not id, in the cookie.** The ticket carries a random 256-bit token (claim `sp:session`); the row stores its SHA-256 (hex). The
  stamp validator rebuilds the principal on every request, so `OnRefreshingPrincipal` copies the claim; the account's own refreshes
  (password change, first-login password, factor replacement, owner password) re-issue the cookie with the same token and persistence.
- **Checked on every authenticated request**, right after the unchanged security-stamp check: the row must exist for the same user, have
  no `revoked_at` and not have reached `expires_at`. Otherwise the cookie is rejected and cleared. A cookie without a token (for example
  one issued while the switch was off) is refused, so turning the switch on signs everybody out once.
- **Absolute lifetime (A).** `expires_at` = sign-in + 12 h, or + 14 days with RememberMe; nothing moves it. The cookie's own 8-hour sliding
  ticket still applies inside that limit.
- **No RememberMe for privileged accounts (G).** An account holding ORG_ADMIN, SYSTEM_ADMIN or PLATFORM_OWNER, directly or through a
  membership, gets an ordinary (browser-session, 12 h) session even when the client sends `rememberMe: true`.
- **Logout revokes (F).** `POST /api/auth/logout`, the owner's `DELETE /api/owner/session` and the inactive-account path of
  `/api/auth/workspace/{name}` set `revoked_at` on the presented session only. Copies of the cookie and cookies renewed by requests still in
  flight are refused afterwards; the account's other sessions keep working. A new sign-in from a browser that still presents a session
  revokes that session.
- **Background requests never renew (B2, first half).** With the switch on, a request carrying `X-SafePermit-Background: 1` is never given
  a renewed cookie. The SIMOPS notices check and the platform owner's session re-check send it; the user's own requests do not. Not
  counting background requests as activity is part of the idle slice.

Evidence (Release, throwaway databases): `SessionServerSideTests` 12 and `SessionWithMfaTests` 2 (switch on), `SessionBehaviourTests` 7
(switch off, including the same logout/renewal race, which still revives the session there: the measured gap the switch closes), browser
`tests/server/session-background-ui.test.cjs` (switch on). A mutation that ignores `revoked_at` fails 6 of the switch-on tests.

Still open before the switch can be turned on for an installation: the idle timeout and its warning (B), the poller inventory test (only
the two pollers above are marked so far), the session list, the cache-busting version of the changed scripts, and an owner decision on
when to switch it on (every current session ends once at that moment). The idle timeout, the inventory and the cache versions are in the idle
slice below.

## Idle slice (implemented 2026-12-08, same switch, off by default)

- **Column.** Additive migration `20261208105619_AddSessionLastActivity`: nullable `sessions.last_activity_at datetime2(3)`, nothing else (its
  script is checked to contain no drop, delete, update or column change; rolling it back on a throwaway database keeps every row). Sign-in
  writes it with the server's UTC time; existing rows stay NULL and their `created_at` counts as the last activity.
- **Idle end (B).** A session is refused once `now >= (last_activity_at ?? created_at) + 30 min`, for every account, ordinary or RememberMe
  (`Auth:Sessions:IdleMinutes`, default 30). Checked on every authenticated request beside the unchanged stamp, revocation and absolute-end
  checks; an idle session is cleared like a revoked one and nothing revives it. Times are the server's clock only; the client never sends one.
- **What counts as activity** (`SessionService.CountsAsActivity`):
  - a page navigation by the browser itself (`Sec-Fetch-Mode: navigate` and `Sec-Fetch-Dest: document`);
  - a state-changing request (not GET, HEAD or OPTIONS) carrying an `X-CSRF-TOKEN` header, which the application's pages always send and
    another site cannot add (no CORS is configured, so no cross-origin custom header is allowed). The header is only a marker: the idle check
    runs while the cookie is validated, before antiforgery validation, so a request with a wrong token still counts as activity even though
    the endpoint then answers 400 (pinned by a test). It helps only the holder of the session cookie, and a script of the page could equally call
    the activity endpoint with a valid token; **the server cannot prove a human made the request**, so the idle timeout protects against an
    unattended session, not against script running inside the signed-in page;
  - the page's activity signal `POST /api/auth/session/activity`, which `shared/js/session-activity.js` sends after a trusted pointer, key,
    touch or wheel event in a visible page, at most once every 20 s. Synthetic events, hidden tabs and timers never send it.

  Nothing else counts: no GET without navigation headers (so a poller that forgets the background header, or an old cached script, still
  cannot keep a session alive), and nothing carrying `X-SafePermit-Background: 1`. The header is a client hint that can only *remove*
  activity; it is never trusted to grant anything.
- **Bounded writes.** Activity is stored at most once a minute, only forward (`last_activity_at < now`) and only on an unrevoked row, in one
  conditional `UPDATE`. The stored time is never later than the real input, so batching can end a session early, never late: at most one
  minute from the server's batching plus up to 20 s from the page's throttle, so about 80 s in the worst case.
- **Fail closed without the schema.** `SessionSchema` checks for the column and the migration's history row (cached for
  `Auth:Sessions:SchemaRecheckSeconds`, default 60). With the switch on and either missing, sign-in (before the password check, so no failed
  attempt is counted), the second-factor steps, `/api/auth/workspace/*` and every authenticated request answer
  `503 SESSIONS_UNAVAILABLE`; the cookie is kept, so the same browser works again once an operator applies the migration. Sessions are never
  tracked partially and never silently fall back to cookie-only. With the switch off nothing reads the column, and the previous schema keeps
  today's behaviour.
- **Known gap: the browser wording.** The API result is clear (`503 SESSIONS_UNAVAILABLE` with a message). A browser does not show it:
  a page navigation with a kept cookie is redirected by the workspace page guard to the sign-in page as "sign-in required" (never into the
  workspace, so it fails closed), and the sign-in page then shows its generic "Sign-in could not be completed" because
  `account-onboarding.js` maps any 5xx to `reason: "error"`. Fixing it means a new reason in `account-onboarding.js`, English and Arabic
  wording in the sign-in page (Arabic copy follows the owner's review process) and a version bump; it is left as its own small slice and
  must be done before the switch is turned on anywhere. The redirect is pinned by `SessionSchemaTests`.
- **Nothing is migrated or switched on automatically.** The deployment check (`--verify-deployment`) fails on a missing feature migration
  only while its switch is on; with it off it prints `[PASS] All required migrations are applied.` and a `[WARN]` naming the migration. PTW
  readiness ignores feature migrations (`FeatureMigrations`).
- **Installer target unchanged — needs review before any rollout.** `tools/SafePermit.Install` still installs exactly its reviewed chain up to
  `20261204162114_AddIsolationPlanRetentionGuard`. The new migration is declared `BeyondTarget`: the installer never applies it, refuses a
  database that already has it (`UNSUPPORTED_HISTORY`), and accepts the deployment check's new PASS line. Moving the installer's target to
  include it is a separate, reviewed change (with its own forward/rollback pins), not part of this slice.
- **Measured rollback effect, to resolve in that review.** The retention guard's promise ("a rollback below the isolation plan tables is
  refused before anything is reverted") holds for the reviewed chain and is still tested there (`StructuredIsolationRetentionTests` T2/T3,
  now on a database at the installer's target). On a database that also has the session migration, `dotnet ef database update <older>`
  reverts that migration first (EF commits each step separately) and only then hits the guard: the rollback is still refused and everything
  the guard protects is unchanged, but `last_activity_at` is gone (session rows kept). With the switch on, sign-in then answers 503 until
  the migration is applied again; a normal update restores it (pinned by T4). The reviewed rollback procedure must account for this before
  the installer's target moves.
- **Deployment check output.** The `[WARN]` for a switched-off feature migration is printed whether or not required migrations are also
  missing.
- **Poller inventory (browser, switch on).** `tests/server/session-poller-inventory.test.cjs` opens every role page (worker 9, supervisor 9,
  safety 10, admin 16) and every platform-owner page (9). Timers of 2 s or more are shortened 100 times, and each page is left alone,
  visible and then hidden. Every API request sent without input is attributed through the network initiator's async stack, so a poller
  behind a shared helper is still named. Found and reviewed: the SIMOPS notices check (`simops-advisory-notices.js`, `setInterval`) and the
  platform owner's session re-check (`owner.js`, through the helper `owner-access.js`). Both carry the background header, and nothing else
  is sent on its own. The same test proves the activity signal is sent for a trusted click without the header, and not for a synthetic
  event, a hidden page or a second click within 20 s. It also proves every page loads the six changed scripts at the new version.
  Limits: it covers what each page does with the seeded data, not every data state, and an hour-long timer is shortened to 36 s, which is
  beyond the 3.5 s window.
- **Endpoints.** `GET /api/auth/session` (the server's end times; not activity) and `POST /api/auth/session/activity` (antiforgery required),
  both `[Authorize(SignedIn)]`, act only on the presented session, answer 404 while the switch is off and `no-store` otherwise:
  `{ serverNow, idleEndsAt, endsAt, idleMinutes }`, where `idleEndsAt` is never after `endsAt`. These are what the expiry warning will use.
- **Cache versions.** Every page's `shared.js`, `data-adapter.js`, `simops-advisory-notices.js`, `owner.js` and `owner-access.js` (the
  latter was unversioned on 9 owner pages) now carry `?v=13.12.0`, and `ASSET_VERSION` (scripts loaded by `shared.js`) is `13.12.0`.
  Workspace HTML is served `no-store`, so a returning browser gets the new versions. **Old-client effect, tested:** a page still running an
  old cached script sends no background header and no activity signal. Its polls only renew the 8-hour cookie, never activity, so the
  30-minute idle end still holds (`Repeated_polling_with_or_without_the_background_header...`). A person reading such a page without
  navigating or saving is signed out after 30 minutes; the version bump makes that window as short as one page load.

## Proposed design

1. **One row per session.** Created at full sign-in: password, or password plus second factor. The cookie carries the session id as a
   claim. `TokenHash` stores a SHA-256 of a random per-session value that is also in the ticket, so a database copy cannot be turned
   into a cookie. Every authenticated request checks the row (`RevokedAt` null, not past `ExpiresAt`) in the same place as the
   security-stamp check. Signing out sets `RevokedAt`.
2. **Absolute lifetime.** `ExpiresAt` is fixed at sign-in and never extended. Sliding renewal can only move the cookie's own expiry up to
   that point. *Decision A:* the absolute lifetime. Proposal: 12 hours for a normal session, which covers one long shift, and 14 days for
   RememberMe, after which a full sign-in, including the second factor, is needed.
3. **Idle timeout measured on user activity, not on requests.**
   - Background requests (pollers, rechecks, freshness ticks) send a header, `X-SafePermit-Background: 1`. They neither renew the cookie
     nor count as activity.
   - Activity is recorded at most once a minute, in a new `LastActivityAt` column. This needs an **additive migration**, tested only on
     throwaway databases.
   - A session idle longer than the limit is refused like a revoked one.
   - Not using the header (a forgotten poller) only makes the idle timeout longer, never shorter. A test lists every timer in `wwwroot`
     that calls the API and requires the header.
   - *Decision B:* the idle limit. Proposal: 30 minutes for normal sessions. Whether RememberMe sessions are exempt is part of B; the
     proposal is that they are not exempt, with 8 hours.
4. **Expiry warning that protects input.**
   - Two minutes before the idle limit, the page shows a dialog (EN/AR, keyboard-reachable, announced) with "Stay signed in". That
     button is a real activity request.
   - If the session ends anyway, the page keeps typed form content in memory (never in storage) and offers to sign in in a new tab,
     after which "Continue" re-sends nothing automatically. The user resubmits.
   - Passwords, codes and secrets are never kept.
5. **List and revoke one's own sessions.**
   - The profile page (next to Two-step sign-in) lists the account's active sessions: started, last active, "this device", and a coarse
     device description.
   - The user can end any single one, or all others. Ending one revokes its row only; "all others" also works without changing the
     security stamp.
   - Both actions need the CSRF token and are audited (`SESSION_REVOKED`, `SESSIONS_REVOKED_OTHERS`).
   - Cross-account access is impossible by construction: the endpoints work only on the signed-in account, and an id belonging to
     another account answers 404.
   - *Decision C (privacy):* whether to store and show the IP address and user agent. Proposal: store a truncated IP (/24, /48) and a
     parsed browser and OS name only, keep rows 30 days after they end, then delete. This is personal data, and the retention period is
     the owner's call.
6. **Administrators.** This design gives no one the power to see or end another user's sessions. Today, disabling an account or resetting
   a password already ends all its sessions. Any narrower admin power (list or revoke one session of another user) would follow the same
   authority model as the admin factor reset and waits for that policy (`M1-MFA-ADMIN-RECOVERY-POLICY.md`). *Decision D.*
7. **Recent authentication for sensitive operations.**
   - Sensitive operations already reauthenticate per request with the password, plus a code when a factor exists: factor changes,
     recovery codes, password and email change.
   - The proposal adds none silently. *Decision E:* which further operations need it, for example user role changes, admin password
     resets, permit-type configuration or billing.
   - That is an authorization and HSE-adjacent choice, so the list comes from the owner. The mechanism (a `ReauthenticatedAt` claim,
     valid for 5 minutes) is built once the list exists.

## Tests the implementation must carry

- Server, throwaway databases:
  - a revoked or expired row refuses the cookie at once;
  - the absolute lifetime is not extended by activity;
  - background requests neither renew the cookie nor reset idle;
  - idle sessions end;
  - RememberMe follows decisions A and B;
  - list and revoke work only on one's own sessions (a wrong account gets 404, a visitor 401, a missing CSRF token 400);
  - revoking one session leaves the others;
  - audit rows are written;
  - sign-out revokes the row;
  - the existing stamp behaviour is unchanged.
- Browser: the warning dialog in EN/AR, light/dark, keyboard and phone width; typed input survives an expired session; "Stay signed in"
  extends; nothing typed is written to storage.
- Inventory test: every `setInterval` or `setTimeout` API caller in `wwwroot` sends the background header.

## Order of work

1. ~~Measure today's RememberMe and sliding behaviour with a test, without changing it.~~ Done (above).
2. ~~Session rows, absolute lifetime and revocation (server).~~ Done as slice 1, without a migration (above).
3. Idle timeout (additive `LastActivityAt` migration, throwaway databases only), background requests not counted as activity, and the poller inventory test.
4. Expiry warning.
5. List and revoke on the profile page.
6. Recent authentication, once decision E is answered.
