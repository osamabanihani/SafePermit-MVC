# SafePermit — configuration reference

Every setting can be an environment variable: replace `:` with `__` (for example `Payments:Stripe:SecretKey` → `Payments__Stripe__SecretKey`). Templates: `deploy/safepermit.env.template`, `deploy/appsettings.Production.template.json`. `dotnet SafePermit.Web.dll --check-config` validates them.

| Setting | Required in production | Meaning / rule |
|---|---|---|
| `ASPNETCORE_ENVIRONMENT` | yes | `Production` (turns on HSTS, HTTPS redirect, safe error pages, startup validation) |
| `ConnectionStrings:SafePermit` | yes | SQL Server. Least-privilege login, `Encrypt=True`; `sa` is refused; `TrustServerCertificate=True` warns |
| `PublicBaseUrl` | yes | `https://` origin without path; used in QR links and payment return links |
| `AllowedHosts` | yes | semicolon-separated host names; `*` is refused |
| `Security:TrustedProxies` / `Security:TrustedNetworks` | when behind a proxy | IPs / CIDR ranges whose `X-Forwarded-*` headers are trusted; empty = ignored. `Security:ForwardLimit` (default 1) |
| `Security:HstsDays` (365), `Security:HstsIncludeSubDomains` (false) | no | HSTS policy |
| `Security:CspReportOnly` (false) | no | report CSP violations without blocking (staging aid; warns when on in production) |
| `Auth:Mode` | no | leave unset (server). `local` is refused in production |
| `Auth:LoginRateLimitPerMinute` (10), `Auth:ContactRateLimitPerMinute` (5), `Auth:VerifyRateLimitPerMinute` (60), `Auth:MaxFailedAccessAttempts` (5), `Auth:LockoutMinutes` (15) | no | per-address limits and account lockout |
| `Qr:SigningKey` | for QR | random, at least 32 characters; unset = QR off; shorter = error |
| `Payments:Stripe:SecretKey`, `Payments:Stripe:WebhookSecret` | for online payment | both or neither. `sk_live_…` refused unless `Payments:AllowLiveKeys=true`. Optional: `Payments:Stripe:ToleranceSeconds` (300), `Payments:OnlineCurrencies` (`USD`) |
| `Payments:ReconcileIntervalSeconds` (300; 0 = off), `Payments:ReconcileAfterMinutes` (10), `Payments:Stripe:TimeoutSeconds` (20) | no | payment reconciliation timer for missed or delayed webhooks, and the provider call timeout |
| `Payments:PayPal:Enabled`, `Payments:PayPal:ClientId`, `Payments:PayPal:ClientSecret`, `Payments:PayPal:WebhookId` | for PayPal | all four or none. Needs the optional migration `AddPayPalPayments` (never applied automatically). `Payments:PayPal:Environment` is `Sandbox` unless `Live`, which is refused unless `Payments:AllowLiveKeys` is true. `Payments:ActiveProvider` (`STRIPE`/`PAYPAL`) picks the provider for new checkouts; unset means Stripe when it is configured. Keep the secret in user secrets or the environment. |
| `Safety:PassportRequirements:Enabled` | no | off by default. On, an Admin can mark the work types that need a safety passport. Needs the optional migration `AddPassportRequirements` (never applied automatically); on without it, the safety review blocks every permit past the supervisor stage instead of passing unchecked. |
| `Zoom:AccountId`, `Zoom:ClientId`, `Zoom:ClientSecret` | for meetings | all or none. Optional `Zoom:UserId` (`me`), `Zoom:AllowedJoinHosts` (`zoom.us,zoomgov.com`), `Zoom:TimeoutSeconds` (20) |
| `Email:Smtp:Host`, `Email:FromAddress` | for email | both or neither (neither = email off). Optional `Email:FromName` (`SafePermit`), `Email:Smtp:Port` (587), `Email:Smtp:Security` (`starttls`; `none` refused in production), `Email:Smtp:Username` + `Email:Smtp:Password` (secret, set together), `Email:Smtp:TimeoutSeconds` (20) |
| `Email:DispatchIntervalSeconds` (15; 0 = off), `Email:DispatchBatch` (25) | no | how often and how many queued emails are sent per round |
| `DataProtection:KeysPath` | recommended with email | persistent protected folder for the key ring that signs password-reset links (warns in production when unset) |
| `Auth:ResetTokenMinutes` (30), `Auth:RecoveryRateLimitPerMinute` (5) | no | reset link lifetime; per-address limit on reset requests and uses |
| `Reports:MaxExportRows` (20000, minimum 100) | no | largest CSV export; a bigger one is refused (413) and the user narrows the filters |
| `Permits:ExpiryCheckSeconds` (60) | no | how often overdue permits are expired |
| `SAFEPERMIT_FIRST_ADMIN_PASSWORD`, `SAFEPERMIT_PLATFORM_OWNER_PASSWORD` | installer only | read by the installer commands only; unset them afterwards |
| `SAFEPERMIT_CONNECTION` | migration tooling only | connection string for `dotnet ef`; never set on the running service |

Never in the repository: connection string password, QR key, Stripe and Zoom secrets, installer passwords. `.gitignore` excludes `appsettings.Production.json`, `deploy/*.env` and `*.bak`.

## Permit QR signing configuration

QR issuance and verification require `Qr:SigningKey`; `--check-config` reports its absence as a warning, so exit 0 alone does **not** prove QR is available. A configured key is at least 32 characters. Use a cryptographically random value, keep it stable across ordinary restarts, and never copy the public fixture key from a test harness.

For local Development under the same Windows account, ASP.NET user-secrets keeps the setting outside the repository. This is development secret storage, not an encrypted production vault. First inspect presence without printing values and preserve all other settings. Initialize **only a missing key**; an existing, short, unexpected or externally supplied key requires an explicit repair/rotation decision. Never overwrite it as routine setup: replacing the key invalidates previously issued QR signatures.

The installed .NET CLI accepts JSON on standard input with `dotnet user-secrets set --project src/SafePermit.Web`; it does not use a `--stdin` flag. Generate the value in memory and pipe it to that command rather than passing the key as a command-line argument. Do not print the JSON, use `user-secrets list` in shared logs, or save the key in a report. Confirm that non-QR settings are unchanged, then run `--check-config` in Development without `--verify-deployment` if no database access is authorized.

`PublicBaseUrl` determines the link origin when set; otherwise Development uses the request's scheme and host. Use the intended stable HTTPS origin for deployed installations. A desktop `localhost` URL is not automatically reachable from a phone; no LAN exposure or phone-ready origin should be inferred from a successful desktop scan.

Acceptance must distinguish configuration from live verification: a permitted signed-in user obtains the code, an anonymous scan reads the current server standing, and an altered/missing code is refused. A genuine code for a Stopped, Expired, Closed or Cancelled permit is not work authorization; even an Active permit outside its time window is not authorized. Issuance remains access-controlled and the public response remains limited to the existing non-personal fields. Do not add an automatic key, browser-side signer, unsigned fallback or permissive result to bypass missing configuration.

## AI foundation (off by default)

| Setting | Default | Meaning |
|---|---|---|
| `Ai:Enabled` | `false` | master switch; the feature also needs a provider that can answer and `Ai:EvaluationReference` |
| `Ai:Provider` | `disabled` | `disabled`, `mock` (Development and tests only), `openai`, `anthropic`, `gemini` (adapters exist, never exercised live, idle without key and model) or `selfhosted` (no adapter) |
| `Ai:OpenAI:*`, `Ai:Anthropic:*`, `Ai:Gemini:*` | empty | `ApiKey` (server-side secret), `Model` (no default), `InputPerMillion`/`OutputPerMillion` (your price, USD), and the vendor-specific switches described in docs/ai/PROVIDERS.md |
| `Ai:OpenAI:Api`, `Ai:Anthropic:StructuredMode`, `Ai:Anthropic:ApiVersion`, `Ai:Gemini:SchemaField` | `responses`, `output_config`, `2026-10-21`, `responseJsonSchema` | documented alternatives per vendor (docs/ai/PROVIDER-CONTRACTS.md) |
| `Ai:MaxOutputTokens`, `Ai:MaxRetries`, `Ai:RetryBaseDelayMs`, `Ai:MaxRetryDelayMs`, `Ai:MaxRequestsPerDay`, `Ai:DailyBudgetUsd` | 1500, 2, 500, 5000, 0, 0 | answer cap, bounded retries, installation-wide daily ceilings (0 = none) |
| `Ai:EvaluationReference` | empty | identifier of the signed-off provider evaluation (docs/ai/BENCHMARK-PLAN.md); required to enable |
| `Ai:LibraryPath` | `content/hazard-library.json` | expert-reviewed hazard library; missing file = nothing offered to a model |
| `Ai:TimeoutSeconds`, `Ai:MaxSuggestions`, `Ai:RequestsPerMinute` | 20, 10, 6 | provider timeout, answer size limit, per-user throttle |

`--check-config` fails when AI is enabled without an evaluation reference, without the chosen vendor's key and model, with `selfhosted`, or with a daily budget but no prices; when the provider name is unknown; and when the mock runs in production. Never put a key in a file that is committed; use an environment variable such as `Ai__OpenAI__ApiKey`.

