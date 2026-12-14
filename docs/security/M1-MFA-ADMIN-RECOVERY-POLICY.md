# M1 — Admin recovery of a lost second factor: policy draft

Status: **draft for the owner's decision. Nothing here is built.** No endpoint, page or migration exists for it. Items marked
**Decision** must be answered by the owner (and, where noted, the HSE / security policy holder) before implementation starts. Code
will not settle them.

## What exists today (facts from the code, 2026-12-08)

- User administration (`UsersController`, policy `UserAdmin`) is open to `Admin` and `SystemAdmin` holders with the `user.manage`
  permission and a company-wide grant.
- `GuardTargetAsync` already refuses three targets:
  - the actor's own account (`OWN_ACCOUNT`);
  - any Platform Owner account, which answers 404 because those accounts are not visible to the company;
  - the installer `SystemAdmin` account (`INSTALLER_ACCOUNT`, 403).
- `POST /api/users/{id}/reset-password`:
  - issues a temporary password and **shows it to the acting admin**;
  - sets `MustChangePassword`, clears the lockout, writes `USER_PASSWORD_RESET` and mails the account.
  - Identity's `ResetPasswordAsync` changes the security stamp, so the account's sessions end.
- The second factor survives a password reset. Today an admin who resets a password cannot sign in as that user without the user's
  phone or recovery codes.
- With `Auth:Mfa:Enabled=true`, an account that has lost both its phone and its recovery codes has no way back in. This is why the switch
  stays off.

## Threats this policy must address

1. **Admin takeover.** An admin resets a password (and sees the temporary password), then resets the factor and enrols their own phone.
   The account is now fully theirs, and the audit shows only routine actions.
2. **Help-desk social engineering.** Someone claims to be the user ("lost my phone") and talks an admin into a reset.
3. **Lock-out of the people who would perform the reset.** These are the last company `Admin` accounts, the installer `SystemAdmin` and
   the Platform Owner.

## Proposed rules

| # | Rule | Proposal | Owner decision needed |
|---|---|---|---|
| 1 | Who may reset | Same authority as password reset: `UserAdmin` policy, company-wide, never the actor's own account. | **Decision A:** may an `Admin` reset another `Admin`'s factor alone, or only with a second admin's approval? |
| 2 | Platform Owner and installer `SystemAdmin` accounts | Out of scope: they cannot be reset by this feature (same guard as today). No recovery path for them is proposed here. | **Decision B:** recovery for these accounts. One option to consider: a host-side installer command similar to first-admin creation, which needs access to the server rather than to a browser session. The rules for using it would be the owner's. |
| 3 | Actor's own assurance | The actor must be enrolled in MFA and must enter their password and a current code **in the reset request itself**. This uses the same reauthentication as `recovery-codes`. A recent sign-in is not enough. | Confirm. |
| 4 | Verifying the account owner | Software cannot verify a person. The actor must record how they verified identity: a method chosen from an owner-approved list and a reference (for example, a ticket or call-back number). Both are required and stored in the audit record. | **Decision C (HSE / security policy):** the list of acceptable methods, for example in person with photo ID, call-back to a number on file, or confirmation by the line manager. |
| 5 | Takeover guard | The same actor cannot reset both the password and the factor of one account within 24 hours. Doing both needs two different admins. | **Decision D:** accept, change the window, or require two admins for every factor reset. |
| 6 | Effect (one transaction, with its audit record or not at all) | Remove the factor key, last-step record, pending setup and all recovery codes. Change the security stamp, which ends every session and any partial sign-in of the account. The password is unchanged; resetting it stays a separate action. | Confirm. **Decision E:** should a factor reset also clear an active second-factor lockout? Proposal: yes, because the reset is the remedy for that state. |
| 7 | Forced re-enrolment | At the next sign-in, the correct password leads to `SETUP_REQUIRED`. This is existing behaviour when MFA is required and no factor exists. | Confirm. |
| 8 | Audit | `MFA_RESET_BY_ADMIN`, recording the actor, the target, the verification method and reference, and the time. No secrets are recorded. The record is written in the same transaction (contract item 10). | Confirm. |
| 9 | Notice to the user | The account's email address receives a notice that the factor was reset and by whom, with "if this was not you, contact …". This uses the existing notifier pattern. | **Decision F:** the contact line to show. |
| 10 | Abuse limit | Each actor may make a limited number of factor resets per hour, enforced by the rate limiter and tested at a reachable limit. | Confirm the number (proposal: 5 per hour). |
| 11 | Unknown outcome | `500 MFA_CHANGE_UNCONFIRMED`. The page re-reads the account's MFA status instead of repeating the reset. | — |

## Tests required before it ships (per AGENTS.md)

- Refusals:
  - a visitor gets 401 and a wrong role gets 403;
  - the actor's own account is refused;
  - a Platform Owner target gets 404 and an installer target gets 403;
  - an actor who is not enrolled, or gives a wrong code or password, is refused;
  - the takeover guard refuses the second action.
- Effect:
  - the target's sessions and partial sign-ins end;
  - the next sign-in requires setup;
  - old codes and recovery codes no longer work.
- Audit failure leaves the factor in place (failure injection, as in `MfaTests`).
- The rate limiter is tested at a configured, reachable limit.

## Not covered here

- A signed-in security panel where users replace their own factor and regenerate their recovery codes. The API exists; no page does yet.
  This is the self-service path that keeps admin resets rare.
- Turning MFA off for an account or the company.
