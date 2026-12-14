# Sign-in email changes

This change covers the account email workflow in the existing HTML/CSS/JavaScript prototype. It does not deploy a backend, send real mail, or turn browser storage into an authentication boundary.

## Shipped local behavior

All four role profiles display the canonical sign-in email. Ordinary phone/photo saving cannot replace it with a contact preference. The dedicated Change sign-in email form requires the current password, validates the new address, rejects case-insensitive duplicates including inactive accounts, and updates the same account ID and current session. Admin lists read the updated canonical address. Stale Admin forms reject a changed account rather than silently restoring its earlier email.

Password verification and uniqueness are rechecked before saving. Existing role/status/credential metadata, permit ownership, profile keys and other users are preserved. Canonical and session writes are read back; failures retain the form and attempt to restore only this operation's bytes. Email/password changes share a cooperative Web Lock where supported. Browser storage still has no distributed transaction or protection against noncooperating scripts, other devices, eviction or developer tools.

Retired sign-in addresses are recorded on the local account so an old address containing a role word cannot fall through to sample-account sign-in. Other tabs holding the previous email fail the canonical session check. New sign-in uses the new address with the existing password; no password is saved in plaintext. Historical profile contact-email fields are ignored for identity, not copied into the account.

The local form states explicitly that email changes are immediate in this browser and **no verification message is sent**. It never sets a server verification flag.

## Proposed backend contract

The maintained source is `docs/API-CONTRACT-v10.json`. These routes are proposed, not deployed:

| Operation | Result |
| --- | --- |
| GET /api/v1/me | Safe identity DTO without credentials, password verifiers or retired-email history |
| POST /api/v1/me/email-change-requests | 202 pending verification; active email remains unchanged |
| POST /api/v1/me/email-change-requests/{requestId}/confirm | 202 after one address confirms; 200 changed only when both confirm |

The password-only contract requires separate confirmations from the current verified address and the new address. An unverified or inaccessible current address requires the administrator/recovery process. The backend must authenticate the actor from the bearer token, require completed initial password setup and current-password reauthentication, enforce unique normalized email claims in the database, purpose-bind and hash expiring single-use tokens, and recheck uniqueness at the final transaction. Persist mail through a transactional outbox. Failed, expired, superseded or replayed tokens must not change the account. Revoke other sessions after final confirmation; preserve or replace the confirming session through the authentication integration. Keep the immutable account ID so permits and preferences do not move.

Request bodies cannot choose an account ID or supply an emailVerified flag. Do not log passwords or tokens. Rate-limit sensitive operations, honor Retry-After and require HTTPS outside localhost. Same Idempotency-Key and actor/payload must replay the same request; reuse with a different payload returns 409. Verification links should place tokens in a fragment that the future verification screen removes before POSTing, rather than exposing tokens to referrers and access logs. That verification screen and actual email delivery belong to the backend integration; they are not claimed as working in this prototype.

Reference: [OWASP Authentication: registered email changes](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#changing-a-users-registered-email-address). This implementation is not a security certification.

## Integration boundary

`shared/js/account-settings.js` exposes an explicit local adapter and opt-in HTTP adapter. The HTTP client uses bearer authentication with cookies omitted, validates response status/shape, exposes 202 as pending, handles partial dual-address confirmation, bounds requests with AbortController, and returns structured status/code/retry information. It **never** falls back to local mutation after an HTTP failure.

After real backend authentication and the canonical account provider exist, load/configure the adapter before the profile form is used:

```js
SafePermitAccountSettings.configure(
  SafePermitAccountSettings.createHttpAdapter({
    baseUrl: '/api/v1',
    getAccessToken: () => authenticatedSession.getAccessToken()
  })
);
```

`authenticatedSession` above is a backend-auth integration placeholder, not a shipped global or a token saved in this repository. Switch the account/authentication source, Admin user repository, session refresh and identity hydration as a coordinated integration. Enabling HTTP settings alone does not replace the prototype's local login. No HTTP provider is enabled by default. Backend confirmation returns a safe canonical DTO only after persistence; the UI must refresh its authenticated account provider and handle refreshed session credentials before announcing an active email change.

## Verification

- `tests/account-email.test.cjs`: four roles, canonical identity/session preservation, retired-email rejection, existing-password sign-in, protected metadata, unchanged profile key, duplicate/invalid/unchanged address, initial-password restriction, wrong current password, canonical/session/no-op failures, retry, and changes during async verification.
- `tests/account-email-browser.test.cjs`: actual profile and sign-in UI for every role, obsolete contact preference isolation, field errors, retained inputs, canonical write failure/retry, account dropdown/password context, old-email demo fallback prevention, Admin visibility/stale editor protection, and Arabic mobile/light desktop captures.
- `tests/account-email-http.cjs`: optional real HTTP test through the Postman simulation, including initial pending response, both confirmation steps, expiry/replay, idempotency, 401/403/409/429/503, malformed response, timeout/retry, and browser rendering with no local fallback. It uses synthetic example.test accounts and a synthetic bearer token only.

Run the normal suite with the existing Node/Chrome setup. To reproduce the additional Postman HTTP evidence with CLI 1.75+:

```powershell
postman simulation run postman/simulations/account-email/account-email.sim.yaml --port 4917 --no-history
# In another terminal, from this project:
$env:SAFE_PERMIT_EMAIL_API = 'http://127.0.0.1:4917/accounts/api/v1'
node tests/account-email-http.cjs
```

The Postman fixture is a local stateful contract simulation, not a deployed API or mail service. It accepts only synthetic credentials. Its /__qa/reset route and known verification tokens are test fixtures, never production implementations. Unknown API paths return 501. No Postman workspace was published or cloud resource deployed.
