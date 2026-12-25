# SafePermit — email delivery, password recovery and notifications (phase 11)

**Status: implemented and tested with MOCKS. Nothing here has been sent through a real mail provider.** Real-provider checks are listed at the end ("Stage B") and are pending.

## What it does
| Feature | Behaviour |
|---|---|
| Password recovery | "Forgot password?" on the sign-in page (shown only when email works) → the user enters their address → always the same answer → a link is mailed if the account exists and is active → the link opens a new-password page → the password changes, other sessions end, a notice is mailed. Works for every account type, including the platform owner, who asks from the owner sign-in page and is sent back to it. Opened while email is off, the page says recovery is not set up instead of promising a link. |
| Account mails | New employee: welcome with the sign-in address. Admin password reset: a notice that an administrator reset it. **No temporary password is ever emailed**; the Admin hands it over in person. |
| Task and permit mails | Task released → each named worker. Permit submitted → the supervisor; supervisor approves → safety officers of the site; safety approves → company Admins; final approval, activation, return, rejection, expiry, closure, cancellation → the worker (and the supervisor for activation/expiry); **work stopped → worker and supervisor, always**. |
| Payment mails | Online payment confirmed → the customer contact (not a tax invoice). |
| Invoice mail | Prepared, not automatic: the platform owner asks for it (`POST /api/owner/invoices/{id}/email`, Idempotency-Key header; a new key is a deliberate resend). The text says **it is not a tax invoice**. |
| Company settings | `reviewAssignment`, `returnedRejected`, `finalApproval`, `permitExpiry` (Admin settings page) switch the matching permit mails off. Stop-work mails cannot be switched off. |
| Admin visibility | `GET /api/admin/email/summary` (is mail on, pending, sent and dead in 24 h; no addresses) and `POST /api/admin/email/test` (a test mail to the Admin's own address, once a minute). |

## How it works (design)
1. **Outbox.** Every mail is a row in `email_outbox`, created in the same database transaction as the event that caused it, unique by an idempotency key (the same event never mails twice). Nothing is sent inside a web request.
2. **Dispatcher** (`EmailDispatchService`, every `Email:DispatchIntervalSeconds`, default 15; works through a burst in batches). A row is claimed by an atomic attempt-counter update (two instances never send one message twice). Failure → retry after 1, 5, 30, 120, 360 minutes; the 6th failed attempt or a permanent refusal (bad address, mailbox refused) → `DEAD`. **The message text is erased as soon as the row is `SENT` or `DEAD`**, so reset links do not stay at rest. Only a short category (`smtp-error`, `timeout`, `recipient-refused`, …) is stored or logged; never the address, text or provider reply.
3. **Reset tokens.** ASP.NET Core Identity data-protection tokens (`GeneratePasswordResetTokenAsync`): they expire (`Auth:ResetTokenMinutes`, default 30), stop working the moment the password changes (the security stamp changes), and a refused weak password does not use the link up. The link puts the token in the URL **fragment** (`/auth/reset-password/#token=…`): it is never sent to a server, written to a log or put in a `Referer`; the page removes it from the address bar at once.
4. **No account enumeration.** `POST /api/auth/forgot-password` answers `202 {status:"accepted"}` for known, unknown, inactive and throttled accounts alike and never sends inside the request; `POST /api/auth/reset-password` answers one generic `INVALID_OR_EXPIRED_LINK` for a bad token, another person's token, an unknown account or a used link. An account gets at most 3 reset mails per hour; the per-address limit is `Auth:RecoveryRateLimitPerMinute` (5). Residual: a request for an existing account does a little more database work than one for an unknown account (the response time can differ by milliseconds).
5. **Link base.** Links are built only from `PublicBaseUrl` (never from the request's Host header, which would allow reset-link poisoning). Without it no reset mail is sent and the sign-in page hides "Forgot password?".
6. **Data-protection keys.** Reset tokens are signed with the ASP.NET key ring. Set `DataProtection:KeysPath` to a persistent, protected folder (shared by all instances); otherwise keys live in the service account's profile and links stop working if they are lost. The configuration check warns about this in production.

## Configuration (server side only; see ENVIRONMENT.md)
```
Email__Smtp__Host=smtp.provider.example
Email__Smtp__Port=587
Email__Smtp__Security=starttls          # "none" is refused in production
Email__Smtp__Username=...               # from your provider
Email__Smtp__Password=...               # secret: user-secrets or the host secret store, never in git
Email__FromAddress=no-reply@yourdomain.example
Email__FromName=SafePermit
PublicBaseUrl=https://permits.yourdomain.example
DataProtection__KeysPath=/var/safepermit/keys
```
Leave `Email__Smtp__Host` and `Email__FromAddress` out and email stays off (everything else works; users ask an Admin to reset a password). Any SMTP provider that supports STARTTLS on port 587 works (a transactional service such as SendGrid, Mailgun, Postmark, Amazon SES SMTP, or Microsoft 365 SMTP AUTH). Implicit TLS on port 465 is not supported by the built-in client.
Deliverability (your DNS, not code): publish **SPF**, **DKIM** (from the provider) and **DMARC** records for the From domain, send from an address on that domain, and use a dedicated sending domain or subdomain.

## Tests (all with mocks)
- `EmailTests` (outbox, retry, reset flow, enumeration, throttle, single use, redaction), `PermitsTests.Emails` (who is mailed, once, settings), `CommercialTests.Email` (invoice and payment mails), `SmtpSenderTests` (the real SMTP client against a local fake SMTP server), `HardeningTests` (email configuration checks).
- `tests/server/password-recovery.test.cjs`: real browser, real outbox and real SMTP client against a local mock SMTP server, and once against the demo mailbox.
- `tests/local-mailbox.test.cjs`: the demo mailbox started by `tools/start-demo.cjs` (see [DATABASE-SETUP.md](../mvc/DATABASE-SETUP.md)). It is a local catcher, not a mail provider.
- **What mocks cannot show:** that a real provider accepts the credentials, that the message reaches an inbox (not spam), SPF/DKIM/DMARC alignment, provider rate limits and bounce behaviour.

## Stage B — real-provider checks (PENDING, needs your mail account)
1. Create a sending account or domain at your provider; add SPF/DKIM/DMARC; create SMTP credentials.
2. Set the variables above on a non-production host; run `dotnet SafePermit.Web.dll --check-config`.
3. Sign in as the company Admin and run `POST /api/admin/email/test` (or `node tools/integration/verify-email.cjs`): the test mail must arrive in the Admin's inbox (check spam; check the headers show `spf=pass dkim=pass dmarc=pass`).
4. Password recovery with a mailbox you control: ask for a reset, receive the mail, open the link, set a new password, sign in; try the link again (must fail); ask for a reset for an unknown address (nothing arrives, same screen).
5. Failure drills: wrong SMTP password → mails go `PENDING` with `smtp-auth` and retry, then `DEAD`; fix the password and send a new test; a non-existent recipient → `DEAD` with `recipient-refused`.
6. Check the application log has no addresses, links or tokens (JSON lines with category words only).

| Date | Host | Check | Result | Notes |
|---|---|---|---|---|
| | | | | |

## Known limits
No per-user opt-out of permit mails (only the company switches above); plain-text only; no bounce or complaint processing; no email-change verification flow (the sign-in email change still has no server flow); dead rows are kept (text erased) and not purged automatically; one dispatcher timer per instance (safe with several instances, work is claimed atomically).
