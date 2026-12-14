# External integrations: readiness overview (Stripe, Zoom, SMTP)

**None of these has been activated or tested with real credentials.** Everything below is mocked or prepared. The detailed procedures and scenario tables are in `INTEGRATION-TESTING.md`; settings are in `ENVIRONMENT.md`; the release checklist is `PRODUCTION-CHECKLIST.md`. No live key is accepted by default: `Payments:AllowLiveKeys` must be set explicitly for an `sk_live_` key.

| | Stripe (online payment) | Zoom (meetings) | SMTP (e-mail) |
|---|---|---|---|
| Code status | Done: hosted checkout, signed webhook, idempotency, reconciliation by timer, owner and admin refresh, amount/currency checks | Done: Server-to-Server OAuth token handling, create and cancel, join-host allow-list, host link never stored or shown | Done: queued outbox, dispatcher, password-reset and test mail, STARTTLS default, `none` refused in production |
| Verified with | Mocked HTTP and mock provider (unit, integration, browser) | Mocked HTTP | Test mail sink in automated tests (no real SMTP) |
| Verified with the real service | **No** | **No** | **No** |
| Prepared script | `tools/integration/verify-stripe-testmode.cjs` (scenarios S1 to S9) | `tools/integration/verify-zoom.cjs` (Z1 to Z6) | `tools/integration/verify-email.cjs` |
| Settings | `Payments:Stripe:SecretKey` (`sk_test_`), `Payments:Stripe:WebhookSecret`, `PublicBaseUrl`, `Qr:SigningKey` | `Zoom:AccountId`, `ClientId`, `ClientSecret`, optional `UserId`, `AllowedJoinHosts` | `Email:Smtp:Host`, `Email:FromAddress`, optional port, security, username and password, `DataProtection:KeysPath` |
| What I can prepare | Settings list, scripts, evidence log (done) | same (done) | same (done) |
| What needs you | A Stripe account in **test mode**, test secret key, webhook secret (Stripe CLI `stripe listen` or a staging endpoint), a non-production host, confirmation that live keys stay off | A Zoom account with a Server-to-Server OAuth app (minimum meeting scopes, activated), a licensed meeting owner, a non-production host | A mailbox or SMTP service you control, sending address, SPF, DKIM and DMARC for the sending domain, a mailbox to receive tests, a non-production host |
| Main risks to confirm live | Webhook event shapes and timing, signature handling, reconciliation against real session states, declines and abandonment | Token lifetime and refresh, exact response fields, waiting-room default, error shapes | Deliverability (spam placement), TLS and auth compatibility, bounces, reset link flow end to end |
| Blocks production | Yes, for any customer paying online (without it payments stay manual) | Yes, for scheduled meetings (the rest of the product works without it) | Yes, for password reset, notifications and account e-mail |

## Order I suggest (when you decide to do them)

1. **SMTP first**: lowest risk, no money, and password recovery depends on it.
2. **Stripe test mode**: no real money moves; keep live keys refused until S1 to S9 are recorded and a production webhook is configured.
3. **Zoom**: needs a licensed user; independent of the others.

Each needs a non-production host (a local machine is enough for Stripe with the Stripe CLI) and credentials supplied by you through user-secrets or environment variables, never files in git. I will run a script only after you confirm the account, that it is a test or non-production setup, and that I may use the credentials in that run.

## Before any production activation (all three)

Move secrets to the host's secret store, run `--check-config`, record the evidence log, confirm backups and monitoring, and make a separate decision for live Stripe keys.
