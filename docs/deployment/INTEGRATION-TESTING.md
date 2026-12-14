# SafePermit — real-provider integration testing (Stripe test mode, Zoom)

**Status: Stage A is done (mocked tests). Stage B (this document) has NOT been run: nothing here has touched real Stripe or Zoom.**
Mocked tests prove the server's own logic. Only Stage B proves the providers accept the requests, send the events we expect, and that our assumptions about their formats hold.

## What Stage A already proves (with mocks, labelled as such in the test files)
- `CommercialTests.Reliability.cs` (MOCK provider state): missed webhook healed by reconciliation exactly once, delayed webhook, duplicate webhooks, wrong amount or currency (rejected, audited once), expired sessions, late payment on an expired session, provider timeout and error on one session without blocking others, racing checkout requests, racing webhooks + reconciliations + a bank-transfer record, a settled invoice cannot be settled again by any path.
- `GatewayTests.cs` (MOCK HTTP handler, the real gateway classes): what Stripe and Zoom calls contain (Bearer key, Idempotency-Key, amount from the server), error/timeout mapping that leaks nothing, token caching and one refresh on 401 for Zoom, join-link host allow-list, host start link discarded.
- `tests/server/payment-recovery.test.cjs` (real gateway over HTTP to a MOCK Stripe, real browser): customer returns without a webhook and sees Paid.

## Reconciliation design (what Stage B will exercise)
1. A checkout session is stored OPEN when the hosted page is opened (`payment_checkout_sessions`).
2. Settlement sources, all through one rule set (`PaymentService.ApplyPaidAsync`): the signed webhook; the owner action `POST /api/owner/payments/reconcile`; the Admin's `POST /api/billing/invoices/{id}/refresh` (called by the billing page on return from the payment page); and a timer (`PaymentReconciliationService`, every `Payments:ReconcileIntervalSeconds`, default 300, 0 = off, for sessions older than `Payments:ReconcileAfterMinutes`, default 10, and younger than 7 days, 50 per run).
3. Reconciliation asks Stripe `GET /v1/checkout/sessions/{id}`. `complete` + `paid` settles; `expired` closes an OPEN session; anything else is left alone. A provider error on one session is counted and does not stop the rest.
4. Checks before settling (same for webhook and reconciliation): known session, session not already COMPLETED, `client_reference_id` equals the invoice, currency equals the invoice's and the session's, amount equals the invoice's and the session's, invoice still ISSUED, no payment exists for the invoice, provider payment reference not already recorded. Any failure is REJECTED, audited once per reason, and changes nothing.
5. Idempotency and concurrency: webhook event ids are stored once; a session settles once (OPEN → COMPLETED); the database allows one payment per invoice and one provider reference; settlement runs in a serializable transaction; a lost race is treated as "already settled". The checkout call to Stripe carries `Idempotency-Key = checkout-<invoice>-<attempt>`, so two racing clicks get the same session.
6. Transitions: OPEN → COMPLETED | EXPIRED. A COMPLETED session is never reopened or expired. An EXPIRED session that Stripe later reports paid still settles (paid is paid). An invoice goes ISSUED → PAID only.

## Prerequisites (you provide; nothing here is committed)
A staging host (or your own machine) running a **non-production** copy, reachable by you; its configuration set through environment variables or user-secrets, never files in git.

### Stripe test mode
1. In the Stripe dashboard switch to **Test mode**. Developers → API keys: copy the **Secret key** (`sk_test_…`). A restricted key works if it can write Checkout Sessions and read them.
2. Webhook endpoint, choose one:
   - **Stripe CLI (works from your own machine, no public URL):** install the CLI, `stripe login`, then
     `stripe listen --forward-to http://localhost:5000/api/payments/stripe/webhook --events checkout.session.completed,checkout.session.expired,checkout.session.async_payment_succeeded`
     It prints a `whsec_…` signing secret: use that value.
   - **Staging URL:** Developers → Webhooks → Add endpoint `https://<staging-host>/api/payments/stripe/webhook`, events `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`; copy its signing secret.
3. Set on the host (development user-secrets shown; use your secret store on staging):
   ```powershell
   dotnet user-secrets set "Payments:Stripe:SecretKey" "sk_test_..." --project src/SafePermit.Web
   dotnet user-secrets set "Payments:Stripe:WebhookSecret" "whsec_..." --project src/SafePermit.Web
   dotnet user-secrets set "PublicBaseUrl" "https://<host or http://localhost:5000 for local>" --project src/SafePermit.Web   # production-like hosts need https
   dotnet user-secrets set "Qr:SigningKey" "<random 48+ characters>" --project src/SafePermit.Web
   ```
   Keep `Payments:AllowLiveKeys` unset: a live key is refused. Run `dotnet run --project src/SafePermit.Web -- --check-config`.
4. Create the data the script needs through the app: a company Admin, a platform owner (`--create-platform-owner`), and through the owner workspace a customer, accepted USD quotation, agreement and issued invoice for that Admin (billing linked).
5. Run `node tools/integration/verify-stripe-testmode.cjs` (header of the script lists the environment variables) and pay in the hosted page with `4242 4242 4242 4242`.

### Stripe scenarios to run and record (one row each in the evidence log)
| # | Scenario | How | Expected |
|---|---|---|---|
| S1 | Normal payment | pay with 4242 | invoice paid within seconds; owner audit actor `payment-provider:stripe`; one payment |
| S2 | Missed webhook | stop `stripe listen` (or block the endpoint), pay, wait, press refresh/return, or `POST /api/owner/payments/reconcile` | invoice paid; audit actor `payment-reconciliation` |
| S3 | Delayed webhook | pay with the CLI paused, resume with `stripe events resend <evt>` | applied once or ignored if already reconciled; still one payment |
| S4 | Duplicate delivery | `stripe events resend <evt>` after S1 | response status `duplicate` or `ignored`; still one payment |
| S5 | Declined card | pay with `4000 0000 0000 0002` | invoice stays issued; a new checkout can be started |
| S6 | Abandoned checkout | open the page, close it; after expiry (or `stripe checkout sessions expire <cs_id>` in test mode) run reconcile | session EXPIRED, invoice issued |
| S7 | Bad signature | `curl -X POST` the webhook with a wrong `Stripe-Signature` | 400 |
| S8 | Async/other event types | `stripe trigger checkout.session.completed` (a session we did not create) | `rejected` (unknown session), nothing changes |
| S9 | Provider unavailable | set a wrong `Payments:Stripe:ApiBase` or a bad key, start a checkout | clean 502/504 message on the page, nothing stored as paid |

### Zoom Server-to-Server OAuth
1. Zoom App Marketplace → Develop → Build App → **Server-to-Server OAuth App**. Name it, note **Account ID, Client ID, Client Secret**.
2. Scopes: meetings write and delete for the account (granular: `meeting:write:meeting:admin`, `meeting:delete:meeting:admin`; classic: `meeting:write:admin`). Add the minimum, activate the app.
3. Set on the host:
   ```powershell
   dotnet user-secrets set "Zoom:AccountId" "..." --project src/SafePermit.Web
   dotnet user-secrets set "Zoom:ClientId" "..." --project src/SafePermit.Web
   dotnet user-secrets set "Zoom:ClientSecret" "..." --project src/SafePermit.Web
   dotnet user-secrets set "Zoom:UserId" "<a licensed user's email or id that owns the meetings>" --project src/SafePermit.Web   # default "me"
   ```
   Join links on `zoom.us` and `zoomgov.com` are accepted; for another vanity domain set `Zoom:AllowedJoinHosts`.
4. Have a released task owned by a supervisor, with a named worker. Run `node tools/integration/verify-zoom.cjs` (variables in its header).

### Zoom scenarios to run and record
| # | Scenario | Expected |
|---|---|---|
| Z1 | Create | 201, only `topic, startAt, durationMinutes, joinUrl`; a real meeting appears in Zoom with waiting room on |
| Z2 | Worker view | named worker gets the same link; others get 404; no host link anywhere |
| Z3 | Cancel | 204; the meeting disappears from Zoom |
| Z4 | Token expiry | wait past the token lifetime (or revoke in Zoom) and create again: succeeds (one refresh) |
| Z5 | Bad credentials | wrong client secret: 502 `MEETING_PROVIDER_ERROR`, host log shows a category only, no secret |
| Z6 | Zoom unavailable | block outbound to `api.zoom.us`: 502/504 and nothing saved |

## Evidence log (fill in as you run; commit only non-secret notes)
| Date | Host | Scenario | Result | Notes |
|---|---|---|---|---|
| | | | | |

## Safety
Stripe **test mode only**; no live keys; do not test on a production database; use test or synthetic customers; keep secrets in user-secrets or the host's secret store; remove the test keys from the host when finished.
