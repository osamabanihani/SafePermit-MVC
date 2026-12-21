# Commercial workspace and online payment (phase 7)

## Who
- **Platform owner**: role `PLATFORM_OWNER`, created only from the console: `dotnet run --project src/SafePermit.Web -- --create-platform-owner` (password from `SAFEPERMIT_PLATFORM_OWNER_PASSWORD` or a prompt). It has no company role, no access to company data, and is never listed or editable from the employee admin. A company Admin is never an owner.
- Owner pages live under `/platform-owner/` (sign-in at `/platform-owner/login/`); the pages are guarded server-side, their scripts and styles are public, and every record comes from the API.

## Owner API (`/api/owner/*`, policy PlatformOwner)
Shapes follow `docs/PLATFORM-OWNER-API.proposed.json`. Every write needs the `X-CSRF-TOKEN` header and an `Idempotency-Key` (16–100 chars `[A-Za-z0-9-]`): the same key and payload returns the first result, a different payload is `409 IDEMPOTENCY_CONFLICT`.
`GET session`, `DELETE session`, `PATCH profile`, `POST password`, `GET commercial-snapshot`, `POST lead-events | companies | company-billing-links | quotes | quote-decisions | agreements | invoices | manual-transfers | setup-confirmations`.
Transitions, dates and money (exact minor units, JOD 3 decimals, USD 2) are validated on the server; every change writes `commercial_audit_events`.

## Company side
`POST /api/commercial/demo-requests` (public, rate limited, idempotent). Company Admin: `GET /api/billing`, `PUT /api/billing/profile`, `POST /api/billing/requests` (quotation or renewal), `POST /api/billing/invoices/{id}/checkout`. The billing key is `account:<admin user id>` and is linked to a customer only by the owner.

## Online payment (Stripe hosted checkout)
- Configuration (server only, never in a page): `Payments:Stripe:SecretKey`, `Payments:Stripe:WebhookSecret`, optional `Payments:Stripe:ApiBase`, `Payments:Stripe:ToleranceSeconds` (300), `Payments:OnlineCurrencies` (default `USD`), `PublicBaseUrl`. Without keys online payment is off (`503 PAYMENTS_NOT_CONFIGURED`).
- The site never handles card data. `checkout` creates a Stripe Checkout session for an `ISSUED` invoice of the Admin's own customer and returns its URL.
- `POST /api/payments/stripe/webhook` (anonymous; the signature is the proof): verifies `Stripe-Signature` (`t=…,v1=HMAC-SHA256(secret, t.body)`, 5-minute window), stores the event id (a redelivery changes nothing), and for `checkout.session.completed` marks the invoice paid and the agreement `paid-awaiting-setup` only if session, invoice reference, amount, currency and status all match. Mismatches are stored as `REJECTED` and audited; the return page proves nothing.
- A bank transfer recorded for an invoice that was also paid online (or the reverse) is refused or rejected and needs a manual refund review.

## Reconciliation and reliability (phase 10, stage A)
- A missed or delayed webhook is healed by asking the provider: `POST /api/owner/payments/reconcile` (platform owner), `POST /api/billing/invoices/{id}/refresh` (the invoice owner; the billing page calls it when the customer returns from the payment page) and a timer (`PaymentReconciliationService`). All use the same settlement rules as the webhook; see docs/deployment/INTEGRATION-TESTING.md for the design and the checks.
- Provider failures: 502 `PAYMENT_PROVIDER_ERROR`, 504 `PAYMENT_PROVIDER_TIMEOUT` (Zoom: `MEETING_PROVIDER_ERROR`, `MEETING_PROVIDER_TIMEOUT`); a concurrent conflicting change answers 409 `CONCURRENT_UPDATE`. Nothing is saved on these.
- Tested with mocks only (stage A); not yet against real Stripe test mode or Zoom (stage B).

## Email (phase 11)
Invoice records are mailed only when the platform owner asks (`POST /api/owner/invoices/{id}/email`, Idempotency-Key) and the text states they are not tax invoices; a confirmed online payment mails the customer contact. See docs/deployment/EMAIL.md.

## Not done
Tax invoices, refund policy, JOD online payment, real Stripe keys and a live end-to-end test against Stripe.

## Plans, billing view and payment states (2026-12-21)
- Three plan keys, `essential`, `business`, `enterprise`, are optional on `POST /api/commercial/demo-requests` (`plan`) and `POST /api/billing/requests` (`plan`). An unknown key is `400 INVALID_INPUT`. No new column: the key is stored as a first line `Plan: <key>` of the request's `needs` text and returned as `plan`. A plan has no price, limit or permission in the system; price, sites, users and scope are written in the quotation. A note that itself begins with `Plan: ` and was sent without a plan is stored behind a `Plan: none` line, so typed text is never read as the chosen package. The longest note that always fits with a plan line is 1180 characters (the form limits it to that; a longer one with a plan is `400 INVALID_INPUT`).
- `GET /api/billing` also returns `subscription` (the agreement running today, else the most recently ended one, else the nearest future one; included sites and users, start and renewal date, status, total, scope), `upcoming`, `quotes` (drafts excluded), `requests` (last five), `usage` (active sites and accounts counted now; shown beside the limits, nothing is enforced) and, on each invoice, the term, limits, scope, recorded payment, `overdue`, `review` and `paymentState`.
- `paymentState`: `paid`, `under-review` (a provider notice did not match), `awaiting-confirmation` (an open checkout under 24 hours), `transfer-requested` (CliQ), `not-completed`, `awaiting`. It describes payment only; company setup and activation are separate, later records.
- `checkout.session.async_payment_failed` closes the checkout like `checkout.session.expired`.
- The checkout URL must be HTTPS. Plain HTTP is accepted only for a loopback page when `Payments:Stripe:ApiBase` is itself loopback (tests and the local trial).
- Editing or re-quoting never changes an issued quotation, agreement or invoice.
- Not supported: instalments or monthly billing, refunds, cancellation, grace period, automatic renewal or charging, receipt upload, invoice document download.

## Local trial with a simulated provider
After `dotnet build src/SafePermit.Web -c Release`, run `node tools/commercial-trial.cjs`. It starts the real host on `http://127.0.0.1:5495` with a throwaway database and a **simulated** payment page on port 5496 (no money, card or provider account), prints sample accounts and drops the database on Enter or Ctrl+C. The sample figures are not prices. Use a private window.

## Tests
xUnit `CommercialTests` and `Configuration=Release node --test tests/server/commercial-payments.test.cjs tests/server/payment-recovery.test.cjs`. The QA pass over the plans, billing page and owner pages is `Configuration=Release node --test tests/server/commercial-qa.test.cjs` (browser, simulated provider, throwaway database).

# Permit QR codes (phase 8)
- `GET /api/permits/{id}/qr` (anyone who may see the permit) returns the QR as SVG plus its link `/permit-verify/?t=<permit id>.<signature>`. The signature is HMAC-SHA256 with the server key `Qr:SigningKey` (32+ characters, server configuration only); without it the feature answers `503 QR_NOT_CONFIGURED`.
- `GET /api/verify/permit?t=` is public and rate limited (`Auth:VerifyRateLimitPerMinute`, 60): it answers the live standing (status, window, work type, site, area, `authorized` only when Active inside its window) and no personal data or free text. A forged, altered or unknown code is `404 NOT_VERIFIED`. Tests: `PermitQrTests` (xUnit) and the QR test in `tests/server/lists-reviews-notifications.test.cjs`.

# Task meetings (Zoom, phase 8)
- One meeting per released task. `POST|GET|DELETE /api/tasks/{id}/meeting`: only the supervisor who owns the task creates or cancels it (topic optional, `startAt` between now and the task end, 15 to 240 minutes); the supervisor and the workers named on the released task read the join link. Only the join link is stored (table `task_meetings`); the host start link and every credential stay out of the database and the pages.
- Zoom Server-to-Server OAuth, server configuration only: `Zoom:AccountId`, `Zoom:ClientId`, `Zoom:ClientSecret`, optional `Zoom:UserId` (default `me`), `Zoom:ApiBase`, `Zoom:OAuthBase`. Without them `503 MEETINGS_NOT_CONFIGURED`. A provider failure saves nothing (`502 MEETING_PROVIDER_ERROR`); a lost creation race deletes the extra meeting at Zoom.
- Pages: Create / Join / Cancel on the supervisor assignments page and the worker tasks page. Tests: xUnit (3) and `tests/server/meetings.test.cjs`. Not tested against the real Zoom service.
