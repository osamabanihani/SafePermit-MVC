# Account email simulation

Authoritative contract: `docs/API-CONTRACT-v10.json`, /me and email-change operations. The CLI generated the original mock from an extracted copy of those operations; `postman/mocks/account-email/default.js` adds the documented state transitions and failure scenarios. Do not regenerate over this handler without retaining the stateful checks.

Run from the project root:

```powershell
postman simulation run postman/simulations/account-email/account-email.sim.yaml --port 4917 --no-history
$env:SAFE_PERMIT_EMAIL_API = 'http://127.0.0.1:4917/accounts/api/v1'
node tests/account-email-http.cjs
```

The path routeKey is accounts; mock operations retain /api/v1. The mock has interceptRequests enabled and all state keys use the account-email: prefix. Every run starts fresh; POST /accounts/__qa/reset clears synthetic state. No workspace, sign-in, publication or deployment is required. Logs/evidence belong under ignored docs/qa/current-audit/. Leave verbose body logging disabled.

The fixture supports: synthetic bearer validation; GET identity; password and duplicate checks; request-key replay/payload conflict; independent current/new email confirmations; expiry, invalid token and replay rejection; mail unavailable, rate limited, malformed response and slow/timeout variants. Unimplemented routes return 501. Known tokens and the reset path are test-only. This does not prove real email delivery, database atomicity, rate-limit enforcement, server session revocation or production authentication.

See docs/ACCOUNT-EMAIL.md for the application integration boundary and all fixture inputs in tests/account-email-http.cjs.
