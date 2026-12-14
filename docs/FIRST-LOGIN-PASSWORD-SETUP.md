# First sign-in password setup

The existing HTML/CSS/JavaScript application now connects Admin user creation to the first-sign-in password page for Worker, Supervisor, Safety Officer and Admin accounts.

## Flow

1. Admin → Users → Add User. An initial password is generated automatically; Admin may reveal, regenerate or replace it and share it with the user. A successful save stores a salted verifier plus `createdByAdmin:true`, `mustChangePassword:true` and `passwordSetupCompletedAt:null` in `safePermitAdminUsers`. The plaintext initial password is cleared from the form when it closes.
2. Sign in using that account's email and initial password on the same browser origin. Incorrect credentials do not proceed. The stored account determines the role; the address does not need to contain a role word. Inactive/Blocked accounts do not proceed.
3. A pending account goes to `auth/reset-password/?mode=first-login`. The page obtains the account and role from `safePermitAccountSession:v1`, not URL role/email parameters.
4. Choose a different password with 8–128 characters, an uppercase letter and a number, and confirm it. Only a successful credential update clears that account's requirement and records the completion timestamp. The initial password then stops working.
5. Continue to the account's own dashboard. Subsequent sign-ins open that dashboard directly. Another account with the same role still requires its own setup.

Changing an account's details or status preserves its setup metadata. If storage fails, the form retains its values and does not claim completion. During a pending account session, direct workspace navigation, refresh and browser restoration route back to setup. Sign out clears this browser-tab account context. Quick-role buttons remain separate sample identities and do not complete any created account's setup.

Bundled sample accounts without credentials retain their existing demo behavior. Previously created local accounts without a verifier require Admin to edit the account and set an initial password; no arbitrary password is accepted for these accounts. The old role-wide `safePermitPasswordReady:<role>` compatibility flag cannot complete a created account's setup.

## Profile password changes

All four role profiles include a separate Change password form bound to the current account. It requires the current password, a different new password and matching confirmation. Success rotates the verifier, keeps the first-login requirement cleared, clears the fields and keeps the current tab session usable. Other tab sessions bound to the old credential version become stale. A wrong current password, policy mismatch or failed save does not replace the verifier. Sample profiles display a sign-in notice instead of letting an arbitrary profile choose a credential.

## Implementation

### Account identity and profile isolation

Created-account sessions now hydrate sidebar names/initials, account-menu email and profile identity/official fields from the selected canonical account. The prefilled sample names remain only for separate sample-role sessions. Personal values are excluded from translation replacement so a language switch cannot restore a sample identity. A created account visiting another role workspace is redirected to its own workspace; server-side authorization is still required.

Profile contact preferences and photos use `safePermitProfile:v1:<account-id>:<creation-time>` instead of the old role-wide profile keys. No role-wide photo/contact data is copied into a created account. Existing sample data is preserved for sample-role use. The profile email now always displays the canonical sign-in address. Phone/photo preferences remain separate. Sign-in email changes use the dedicated reauthenticated Change sign-in email form, which updates the account, current session, sign-in lookup and Admin list together. Historical contact-email preferences are preserved but never used as the signed-in address. See ACCOUNT-EMAIL.md for local guarantees and the proposed backend verification flow. A restored browser page reloads when its account identity changes, preventing cached profile handlers from writing under another account's profile key.

- `shared/js/account-onboarding.js`: strict user/session reading, canonical role lookup, per-account setup lifecycle, workspace redirect guard.
- `admin/users/users.js`: creation requirement and preservation of live metadata on edits/status changes.
- `auth/login/demo-auth.js` and `login.js`: created-account lookup and required-setup destination.
- `auth/reset-password/`: the existing localized password form and scene, with account-bound completion.
- `shared/js/shared.js`: loads the shared guard for all role workspaces.
- `shared/js/profile-password.js` and `shared/css/profile-password.css`: shared account-bound profile password form.

## Prototype boundary and future backend

This is a local frontend workflow, **not server-enforced authentication**. Created accounts now verify passwords against a browser-local PBKDF2-SHA-256 verifier with a random 16-byte salt and 210,000 iterations, using Web Crypto. Only the verifier, salt, parameters and a random credential version are stored; plaintext passwords are not saved or sent. The crypto API requires HTTPS or localhost. API reference: [SubtleCrypto derivation](https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveBits).

These account records are not shared across devices, browser profiles or origins. Client storage and redirects can be modified and a local verifier can be attacked offline. This is not an authorization boundary, encryption of local user data or a production password system. Canonical/session writes have best-effort rollback rather than a database transaction.

A backend must authenticate an initial/temporary credential or invitation, return the canonical account's password-change requirement, restrict the session until a successful server-side change, hash passwords securely, invalidate the initial credential and enforce this condition on every protected API. Never trust this frontend flag as an authorization check. Account role, status and identity must come from the authenticated backend, and the requirement must clear only after its password-change transaction succeeds.

## Tests

`tests/first-login-onboarding.test.cjs` checks all roles, per-account isolation, credential checks/rotation, rejection of reused passwords, role-wide-flag bypass prevention, stale/mismatched sessions, blocked accounts, damaged storage and failure/rollback. `tests/first-login-browser.test.cjs` creates accounts through the actual Admin form and exercises initial credentials, login/setup/dashboard, profile changes in all four roles, rejection of the old password, retry, metadata preservation and Arabic mobile layout. Historical auth tests retain their sample-account coverage and now assert the updated local-credential disclosures.


## Worker permit ownership and local account data

`shared/js/account-data.js` is loaded synchronously after `account-onboarding.js` and before role page data consumers. Worker submissions receive `ownerAccountId` and `ownerAccountCreatedAt` at the canonical create boundary. Caller-supplied owner fields are discarded. Updates/resubmission preserve ownership; changing it or updating an unavailable worker record rejects. Canonical write snapshots, ID collision checks and reviewer persistence continue to use the complete shared collection, preserving other accounts and unattributed legacy records.

Worker lists, selected permit details/tracking, profile totals, cockpit/search and dashboard events use the signed-in worker's records. New worker accounts have no bundled list rows, notifications or inherited demo statistics; explicit `demo=1` does not expose samples to a bound account. Unattributed existing permits remain in storage and are not automatically assigned to any new user. Reviewer workspaces continue to use the shared operational collection for the ordered review chain; account creation does not imply site/assignment authorization.

Wizard Basic/Risk/Checklist drafts, recovery envelopes, correction context, submission receipts, AI scratch state, notification read state, navigation history/favorites and saved cockpit views use per-account keys containing the account ID and creation timestamp. Legacy sample keys are preserved. Saved unsubmitted Basic Info appears as a separate draft with a Continue link and no fabricated permit ID. Consumed drafts do not reappear after submission. No migration deletes or overwrites a user's browser data. There is still no server authorization or cross-device database persistence.

`tests/account-permits-browser.test.cjs` exercises two workers, fresh empty state, isolated saved drafts, ownership stamping and transfer rejection, cross-account detail/tracking denial (including explicit demo URLs), immutable ownership under reviewer updates, shared review visibility, scoped dashboard event history, deletion/recreation identity separation, malformed sessions and preservation of legacy and other-user storage.


## Guidance and return navigation

The Worker sidebar opens `worker/safety-guidance/`, which reuses the normal role shell, account identity, guarded workspace routing and mobile drawer. The guidance content preserves the existing public safety review explanation; reading it neither signs out the account nor modifies a permit. Its Back to workspace link stays within the Worker workspace.

Public pages loaded through `shared.js` use `workspace-navigation.js` outside the authentication routes. Existing same-origin sign-in entry links in the navbar, landing page, information pages and footer become Back to workspace links for a valid local account. The canonical role chooses the dashboard; a pending initial password setup chooses the setup page. Unavailable, disabled or malformed sessions keep the sign-in destination. Locale changes, async navbar/footer injection and restored pages refresh these links. Authentication pages remain available for explicitly switching accounts.

Sample sign-in and quick role selection create an explicit tab-local `safePermitDemoSession:v1` marker; the persistent `safePermitCurrentRole` preference alone is insufficient to treat a visitor as signed in. Real account sign-in removes this sample marker, and explicit sign-out clears both local session types. These are navigation conveniences, not server authorization.

`tests/workspace-navigation-browser.test.cjs` checks the actual Worker guidance round trip, session byte preservation, four-role return routes through all six public information/landing pages, Arabic/light/dark desktop/mobile behavior, sample sign-in, explicit sign-out, stale role preferences, required password setup and disabled sessions. Captures are written under ignored `docs/qa/workspace-navigation/`.
