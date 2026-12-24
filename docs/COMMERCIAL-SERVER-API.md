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

## Online payment with PayPal (2026-12-22, sandbox only)
PayPal is a second provider beside Stripe. It is **off** unless `Payments:PayPal:Enabled` is true, and it needs its own migration, `20261221231740_AddPayPalPayments`, which only widens three check constraints (`CK_payment_checkout_sessions_provider` and `CK_payment_webhook_events_provider` accept `PAYPAL`; `CK_payments_method` accepts `ONLINE_PAYPAL`). It is a feature migration (see `FeatureMigrations`): the install tool's reviewed target stops before it, the demo setup never applies it, the deployment check fails only while `Payments:PayPal:Enabled` is on and it is missing, and checkout refuses (`503 PAYMENT_PROVIDER_NOT_READY`) **before PayPal is called** while it is missing. It is never applied automatically.
- Configuration (server only): `Payments:PayPal:Enabled`, `ClientId`, `ClientSecret`, `WebhookId` (all four needed), `Environment` (`Sandbox` default, or `Live`, which is refused unless `Payments:AllowLiveKeys` is true), `Currencies` (default `USD`; PayPal is not offered for other currencies), `TimeoutSeconds` (20), and `ApiBase` (a loopback address only, for the local stand-in). `Payments:ActiveProvider` (`STRIPE` or `PAYPAL`) chooses the provider for **new** checkouts; unset, Stripe is used when it is configured, so adding PayPal changes nothing until it is chosen. Sessions already opened with the other provider are still checked and settled through that provider. Keep the secret in user secrets or the environment.
- Flow (by redirect, no PayPal script in our pages, so the page security policy is unchanged): `POST /api/billing/invoices/{id}/checkout` creates an Orders v2 order (`intent` CAPTURE, amount as a decimal string, `custom_id` and `reference_id` = the invoice id, `PayPal-Request-Id` = invoice and attempt) and returns the approval link (`payer-action`, else `approve`; https only, loopback only for the local stand-in). **Approval is not payment.** The server captures the approved order itself, from the check-status action, the background reconciliation or a verified webhook, and only a capture PayPal reports `COMPLETED` on an order `COMPLETED` settles the invoice. A `PENDING` or declined capture pays nothing.
- Before capturing, the server checks that the invoice is still `ISSUED` with no payment and that the order's invoice reference, amount and currency match what it stored; otherwise the approved order is left uncaptured and no money moves. The capture request id is stable per order; if PayPal refuses a capture, the order is read again and whatever it says is used.
- `POST /api/payments/paypal/webhook` (anonymous; PayPal's own verification is the proof): the five `PAYPAL-*` headers must be present and the certificate address must be a `paypal.com` host; the delivery is posted back to `verify-webhook-signature` with the raw body, and only `SUCCESS` counts. The event id is stored (`payment_webhook_events`, provider `PAYPAL`) so a redelivery changes nothing. An event is only a prompt: the server asks PayPal for the order and settles from that answer through the same rules as every other path, so a forged or replayed body cannot pay an invoice. `CHECKOUT.ORDER.APPROVED` and `PAYMENT.CAPTURE.COMPLETED/PENDING/DENIED` are used; others are recorded as ignored. If PayPal cannot be reached the answer is `503` so PayPal sends the event again.
- A paid invoice shows payment method `online-paypal` ("PayPal, confirmed by PayPal"); the reference is the PayPal capture id. `GET /api/billing` also returns `onlineProvider` (`paypal` or `stripe`) so the page words its notes by the provider.
- A time limit for unapproved orders is not assumed: an order the customer never approves stays `OPEN` and ages out of the seven-day reconciliation window like any other open session.
- Not verified against a live PayPal sandbox: no PayPal account or credential was used. The request and response shapes come from PayPal's published Orders v2 OpenAPI description and webhook guide; the simulator in `tools/commercial-trial.cjs --paypal` follows those shapes. Run one sandbox payment before any real use.

## Subscription journey in the pages (2026-12-24, no API or schema change)

- One path, five steps on the company page: plan, company details, quotation and agreement, invoice and payment, company setup. A step is ticked only from server records; the "What to do now" card holds one main action.
- Payment choice: the panel lists the active online provider (PayPal or card), CliQ when it is set up for a JOD invoice, and bank transfer, which the platform owner checks and records. Only one online provider can be active at a time (`Payments:ActiveProvider`), so PayPal and card are never offered together.
- Returning from the provider only chooses the message. Whether the invoice is paid always comes from `GET /api/billing`.
- Owner pages: an open record shows its state, its next step and its linked request, customer, quotation, agreement and invoice. Collection is listed per currency and separates provider-confirmed from owner-recorded payments.
- Offering PayPal and card together would need: a provider name on the checkout request, a list of available providers with their currencies in `GET /api/billing`, and a rule that closes the other provider's open checkout first. Not implemented.
- A request sent from the public plans page has no account behind it. The company sees its quotations and invoices only after its Admin sends a request from the subscription page and the owner links the two (never matched by email or name). The owner pages say so on the customer and the invoice.
- Known gaps: billing belongs to the Admin account that requested it, so a second Admin of the same company sees an empty page; quotations and agreements do not store the plan name; acceptance is recorded by the owner, not clicked by the company; no invoice or receipt download.
- Test: `tests/server/billing-journey.test.cjs` clicks through the whole journey (Arabic phone, then English desktop) against the simulated provider.

## Local trial with a simulated provider
After `dotnet build src/SafePermit.Web -c Release`, run `node tools/commercial-trial.cjs`. It starts the real host on `http://127.0.0.1:5495` with a throwaway database and a **simulated** payment page on port 5496 (no money, card or provider account), prints sample accounts and drops the database on Enter or Ctrl+C. The sample figures are not prices. Use a private window.

## Tests
PayPal: xUnit `CommercialTests.PayPal.cs` (fake gateway: capture once, pending capture, mismatches, invoice paid another way, webhook verification, migration missing, configuration checks) and `Configuration=Release node --test tests/server/paypal-payments.test.cjs` (browser, simulated PayPal, throwaway database).
xUnit `CommercialTests` and `Configuration=Release node --test tests/server/commercial-payments.test.cjs tests/server/payment-recovery.test.cjs`. The QA pass over the plans, billing page and owner pages is `Configuration=Release node --test tests/server/commercial-qa.test.cjs` (browser, simulated provider, throwaway database).

# Permit QR codes (phase 8)
- `GET /api/permits/{id}/qr` (anyone who may see the permit) returns the QR as SVG plus its link `/permit-verify/?t=<permit id>.<signature>`. The signature is HMAC-SHA256 with the server key `Qr:SigningKey` (32+ characters, server configuration only); without it the feature answers `503 QR_NOT_CONFIGURED`.
- `GET /api/verify/permit?t=` is public and rate limited (`Auth:VerifyRateLimitPerMinute`, 60): it answers the live standing (status, window, work type, site, area, `authorized` only when Active inside its window) and no personal data or free text. A forged, altered or unknown code is `404 NOT_VERIFIED`. Tests: `PermitQrTests` (xUnit) and the QR test in `tests/server/lists-reviews-notifications.test.cjs`.

# Task meetings (Zoom, phase 8)
- `GET /api/tasks/meetings` lists the meetings of the tasks the caller may see (the owning supervisor, or a worker named on the released task), so a list page asks once.
- One meeting per released task. `POST|GET|DELETE /api/tasks/{id}/meeting`: only the supervisor who owns the task creates or cancels it (topic optional, `startAt` between now and the task end, 15 to 240 minutes); the supervisor and the workers named on the released task read the join link. Only the join link is stored (table `task_meetings`); the host start link and every credential stay out of the database and the pages.
- Zoom Server-to-Server OAuth, server configuration only: `Zoom:AccountId`, `Zoom:ClientId`, `Zoom:ClientSecret`, optional `Zoom:UserId` (default `me`), `Zoom:ApiBase`, `Zoom:OAuthBase`. Without them `503 MEETINGS_NOT_CONFIGURED`. A provider failure saves nothing (`502 MEETING_PROVIDER_ERROR`); a lost creation race deletes the extra meeting at Zoom.
- Pages: Create / Join / Cancel on the supervisor assignments page and the worker tasks page. Tests: xUnit (3) and `tests/server/meetings.test.cjs`. Not tested against the real Zoom service.
