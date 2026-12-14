# M1 — Account and session security: implementation contract

Scope: milestone 1 of the next release (account and session security). Keeps the existing browser architecture: ASP.NET Core Identity over
`SafePermitDbContext`, the HttpOnly `safepermit.auth` cookie, the `X-CSRF-TOKEN` antiforgery header, per-request access from SQL
(`AccessContext`). No JWT, no new store, no new infrastructure.

## Contract

1. **Second factor (TOTP, RFC 6238, SHA-1, 6 digits, 30 s).** Behind `Auth:Mfa:Enabled` (default `false`). Off, nothing changes and the
   MFA endpoints answer 404. On, it is required for the roles in `Auth:Mfa:RequiredRoles` (default `ORG_ADMIN,SYSTEM_ADMIN,PLATFORM_OWNER`)
   and for any account that has enrolled.
2. **No session before the factor.** A correct password for such an account issues only `safepermit.mfa` (5 min, HttpOnly, SameSite=Strict,
   not sliding). It is not the session cookie: every policy-protected API answers 401. `LastLoginAt` and `LOGIN_SUCCEEDED` are written only
   when the full session starts. RememberMe chosen at the password step is carried through.
3. **Enrolment proves possession.** The secret is pending (time-limited Data Protection, 15 min) until a code from it is confirmed. No silent
   enrolment: the account itself completes it at sign-in, or from a signed-in session after re-entering the password (and the current code
   if a factor exists).
4. **Codes are single-use.** The last accepted time step is advanced by one conditional SQL update; a replayed or older code is refused, the
   enrolment code included. ±1 step of clock drift.
5. **Recovery codes.** 10 per enrolment, 16 symbols each (80 random bits), shown once (`Cache-Control: no-store`), stored only as
   SHA-256(userId:code), redeemed by a single delete (two parallel uses: exactly one succeeds). Regeneration needs the password and the current code and replaces all old codes.
6. **Attempts are bounded.** Every wrong code counts towards the Identity lockout (5 → 15 min, configurable), counted in SQL so parallel
   guesses all count; plus a per-IP limiter `mfa` (`Auth:MfaRateLimitPerMinute`, default 10).
7. **Stamp changes end things.** A password reset, disabled account or other security-stamp change ends a waiting partial sign-in. Replacing
   the factor changes the stamp, so every other session of the account ends.
8. **Secrets.** Authenticator secrets are Data Protection–protected in `AspNetUserTokens` (existing table; no migration). No code, secret or
   hash appears in a response, log or audit record.
9. **No privilege from MFA.** The factor grants no role and bypasses no lifecycle, status or first-login rule.
10. **Changes and their audit records are one transaction.** Enrolment, factor replacement and new recovery codes commit together with
   `MFA_ENROLLED` / `MFA_FACTOR_REPLACED` / `MFA_RECOVERY_CODES_REPLACED`, or not at all. A confirmation claims exactly the pending secret
   it validated; a newer start in between makes it fail without installing anything.
11. **Unknown outcomes are reported as unknown.** `500 MFA_CHANGE_UNCONFIRMED` means "do not repeat blindly". For a factor change the
   client checks instead: a saved change ends the current sign-in or session (stamp changed, next request 401 or `MFA_SIGN_IN_EXPIRED`),
   an unsaved one leaves it working. Repeating a recovery-code regeneration is harmless (it replaces all codes again).

12. **Second sign-in step in the browser.** Both sign-in pages (`/auth/login/`, `/platform-owner/login/`) handle the `mfa` answer with
   one shared component (`shared/js/mfa-step.js`), in English and Arabic, light and dark: enrolment (server-drawn QR, key, `otpauth` link),
   code entry, recovery-code entry, and the one-time recovery-code display (copy / download; Continue only after "I have saved them";
   leaving the page asks first). No session or workspace exists before the step succeeds. The secret, codes and recovery codes stay in
   memory and the page: never in a URL, web storage, cookie readable by script, analytics or logs; the panel is wiped when it closes.
   A request in flight ignores further submits. A wrong or replayed code shows a message; an expired step, a lockout and
   `MFA_CHANGE_UNCONFIRMED` return to the password form with an explanation (never "try again" on an unknown factor change). A network
   failure after a confirmation checks `/api/auth/me` before saying anything: signed in means saved. RememberMe from the password form is
   sent to the server and kept through the step.

13. **Account security page.** Every role profile page and the platform owner's profile show "Two-step sign-in"
   (`shared/js/account-security.js`): status, whether it is required, when the app was added, recovery codes left and when they were
   made. The user can add or replace the authenticator and create new recovery codes, each after the password and current code; the
   page says beforehand what stops working. The current secret is never shown (the server never returns it). New codes are shown once,
   with the same save-and-acknowledge display as at sign-in. The panel hides itself where the switch is off.
14. **Outcome of a lost answer is read, not guessed.** `GET /api/auth/mfa` returns `factorSetAt` and `recoveryCodesSetAt`, written in the
   same transaction as the change. When the answer to a change is lost or is `MFA_CHANGE_UNCONFIRMED`, the page never sends the change
   again: it compares those values with the ones read just before sending. A lost answer does not mean the request has finished, so an
   unchanged value means only "not confirmed yet": the page says so, tells the user to keep the current app and saved codes, and offers
   "Check again" (a read), never a resend. A changed value proves the account's factor or code set changed after the request was sent;
   because another signed-in device could have made that change, the page says "unless you did this on another device, this was your
   change". Everything it then states (codes not shown here are gone, earlier codes no longer work) is true whoever made the change, and
   it offers a new set that the user must start. A 401 after a replacement means the session ended, which usually but not provably means
   it was saved; the page says exactly that. If the state cannot be read, the page says so and offers only "Check again". At sign-in, a lost confirmation counts as saved only when a
   session exists and the status reports an enrolled factor.

Still to be specified and built in later M1 slices (not done): admin reset of a lost factor (policy draft awaiting owner decisions:
`M1-MFA-ADMIN-RECOVERY-POLICY.md`); turning MFA off; session management (design and open decisions A–E: `M1-SESSION-MANAGEMENT-DESIGN.md`): session registry on the existing
`sessions` table (list and revoke, absolute lifetime); idle timeout that polling cannot keep alive, with an expiry warning that protects
typed input; recent-authentication for other sensitive operations.

**Do not set `Auth:Mfa:Enabled=true` on any installation before the admin factor reset exists.** An account that loses both its phone and
its recovery codes has no way back in.

## Why the factor is not built on Identity's authenticator and recovery-code APIs

This is a fit-to-requirements decision, not a finding against ASP.NET Core Identity (10.0, as referenced by this project). We reuse
Identity for the password, lockout, security stamp, the `TwoFactorUserIdScheme` partial cookie and the `AspNetUserTokens` table. We do not
use `AuthenticatorTokenProvider` / `IUserTwoFactorRecoveryCodeStore` because the contract needs things their API does not expose:
- **Replay refusal (item 4)** needs the time step that matched. The provider's validation answers only true/false, so a last-used-step
  record cannot be kept on top of it.
- **Per-code, single-statement redemption (item 5)** independent of the user row: the recovery-code store keeps the code set as one token
  value, redeemed through a user update. We did not measure how that behaves under parallel use and make no claim about it.
- **Our own at-rest protection (item 8)** with a purpose-specific Data Protection key, regardless of the store's personal-data options.
We did not review Identity's implementation in depth; these are differences in contract, not established vulnerabilities.

## Recovery codes: threat model and decision

Online guessing is bounded by the lockout and the per-address limiter. The case the storage format matters for is someone holding a copy
of `AspNetUserTokens` (backup, leaked database). A hash does not stop that person from trying every possible code; only the size of the
code space does. Decision: 16 symbols from a 32-symbol alphabet (80 bits, no 0/o/1/l), hashed with SHA-256 over user id and code (the user
id stops one precomputed table from serving all accounts). 2^80 candidates per account is out of reach for offline guessing at current
hardware speeds; the earlier 10-symbol format (50 bits) was not, so it was replaced before any installation used it. Not claimed: that
hashing alone protects the codes, or that a database copy is otherwise harmless (it also holds password hashes and protected secrets
whose keys may be stored elsewhere). A keyed hash would add protection only if its key is kept apart from the database; not done.

## Progress

| Date | Slice | Commit | Evidence |
|---|---|---|---|
| 2026-12-07 | MFA server core (contract items 1–9; API only, switch off by default) | see `git log -- docs/security/M1-ACCOUNT-SESSION-CONTRACT.md` | Release, throwaway databases: full web project 944/944 (before the last test was added); then `TotpTests`, `MfaTests`, `MfaSwitchedOffTests` 22/22 in two rounds, including parallel use of one code and one recovery code, and parallel wrong codes |
| 2026-12-08 | Core hardening (items 10–11, 80-bit recovery codes) | 9ba2104 | MFA 28/28 in two rounds with audit-failure injection, start/confirm races and the per-address limiter at a reachable limit; auth/email regressions 55/55; the audit-failure tests fail against the previous ordering |
| 2026-12-08 | Browser sign-in step (item 12) | see `git log -- src/SafePermit.Web/wwwroot/shared/js/mfa-step.js` | Release, throwaway databases, real headless browser: `tests/server/mfa-signin-ui.test.cjs` (both pages, EN/AR, light/dark, wrong/replayed code, triple submit = 1 request, expired step, lockout, offline then retry, RememberMe persistent vs session cookie, no secret in URL or storage, 403 on the workspace before setup); with CSP, first-login, owner/commercial and access-UX suites 19/19; C# MFA 28/28; affected static front-end tests pass |
| 2026-12-08 | Account security page (items 13–14) | see `git log -- src/SafePermit.Web/wwwroot/shared/js/account-security.js` | Release, throwaway databases: C# MFA 32/32 (new: status markers and no secret, cross-account, CSRF and session, signed-in limiter); real browser `tests/server/account-security-ui.test.cjs` 1/1 (regeneration, replacement ending another session, wrong password/code, triple submit = 1 request, expired session, locked/limited answers, five unknown-outcome cases by request interception with no repeated change, switch-off, EN/AR, light/dark, Tab order, 375 px, owner re-render, no secret in URL, storage or server log); affected static 66/66 and server UI 22/22 |
| 2026-12-08 | Server-side sessions, slice 1 (switch `Auth:Sessions:Enabled`, off by default; no migration) | see `git log -- src/SafePermit.Web/Security/SessionService.cs` | Release, throwaway databases: switch on `SessionServerSideTests` 12/12 and `SessionWithMfaTests` 2/2 (row only after full sign-in incl. second factor, hash only, logout revokes copies, logout racing a held in-flight renewal, burst of renewals with logout, 12 h / 14 d absolute limits under activity, no RememberMe for ORG_ADMIN/SYSTEM_ADMIN/PLATFORM_OWNER incl. by membership, background header never renews, token bound to its user, stamp changes unchanged, owner sign-out, re-sign-in revokes the replaced session); switch off `SessionBehaviourTests` 7/7 (old behaviour pinned, incl. the same race still reviving the session); mutation ignoring `revoked_at` fails 6 tests; affected C# 138/138, static 219/219, server browser `logout-inflight` 1/1, `ui-simops-advisory-durable` 12/12, `ui-owner-commercial` 8/8, new `session-background-ui` 1/1 (switch on) |
| 2026-12-08 | Server-side sessions, idle timeout (same switch, off by default; additive migration `20261208105619_AddSessionLastActivity`, never applied automatically; install tool's target unchanged) | see `git log -- src/SafePermit.Web/Security/SessionService.cs` | Release, throwaway databases: targeted session tests 33/33 (`SessionIdleTests`, `SessionSchemaTests`, `SessionServerSideTests`, `SessionWithMfaTests`, `SessionBehaviourTests`); migration-pinned groups 82/82 (incl. new retention T4); affected C# 302/302; browser poller inventory 1/1 (third run: run 1 failed on an over-strict cache check, run 2 on a mislabelled reviewed poller; both kept); server JS logout-inflight 1/1, ui-simops-advisory-durable 12/12, ui-owner-commercial 8/8, session-background-ui 1/1, account-security-ui 1/1; mutation: 4 of 5 idle mutants caught (forward-only SQL guard not reachable by the tests) | Not an M1 completion: expiry warning, session list, installer target review (incl. the measured rollback effect), owner activation decision, E open |

Residual risks (current):
- The password step uses Identity's `CheckPasswordSignInAsync`, which stores the failure count through a user update guarded by the
  concurrency stamp. Whether parallel wrong passwords are all counted was not measured; the per-address login limiter still applies.
  (The second-factor failure count is stored in SQL and was measured: 5 parallel wrong codes lock the account.)
- A password reset clears the shared lockout counter, so it also clears second-factor failures. Accepted: reset mails are limited to 3 per hour per account.
- The unknown-outcome path after a retried commit is reviewed in code, not provoked by a test (it needs a transient failure during commit).
- After a saved enrolment whose `LOGIN_SUCCEEDED` write then fails, the factor is kept (with its audit record) but no session starts; the next sign-in asks for a code.
- A used code or recovery code stays used if the session cannot then be created (fails safe, costs the user one code).
