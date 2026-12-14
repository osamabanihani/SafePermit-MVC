# SafePermit — Deployment guide (controlled staging first)

Status of this guide: every command that needs only this repository and a local SQL Server was run; everything that needs your hosting, DNS, certificate, proxy, Stripe or Zoom accounts is marked **PENDING (needs infrastructure)** and has not been done.
One company per installation: deploy one instance and one database per company.

## 1. Prerequisites
- Windows or Linux host with the .NET 10 ASP.NET Core runtime (to build: .NET 10 SDK, Node 20+ only for the test tools).
- SQL Server 2019 or newer reachable from the host, with TLS (`Encrypt=True` and a certificate the host trusts).
- A DNS name and a TLS certificate for it, and a reverse proxy (nginx template: `deploy/nginx.conf.template`; IIS with URL Rewrite/ARR or any proxy that sets `X-Forwarded-For` and `X-Forwarded-Proto` works the same way).
- A secret store or a protected environment file. Nothing secret lives in the repository.

## 2. Build and publish
```bash
dotnet publish src/SafePermit.Web -c Release -o /srv/safepermit/app
dotnet tool restore            # gives `dotnet ef` for migration scripts
```
Keep the previous publish folder until the new version is verified (rollback, section 10).

## 3. SQL Server
1. Create an empty database `SafePermit` (collation: default case-insensitive; the model relies on case-insensitive comparisons).
2. Create the least-privilege login with `deploy/sql/least-privilege-login.sql` (data read/write only; no `sa`, no `db_owner`).
3. Use a separate temporary migration login (also in that file) for schema changes, and disable it afterwards.

## 4. Secrets and configuration
Copy `deploy/safepermit.env.template` to a protected file outside the repository and fill it; the full list with meanings is in `docs/deployment/ENVIRONMENT.md`.
- Generate the QR signing key: `openssl rand -base64 48` (at least 32 characters). Changing it later invalidates every printed QR code.
- Leave the Stripe and Zoom variables out until you are ready to test them: the features then stay off.
- Stripe: test keys only. A live key is refused at startup unless `Payments__AllowLiveKeys=true` is set on purpose.
- `PublicBaseUrl` must be the real `https://` origin; `AllowedHosts` must list the real host names (never `*`).

Validate before starting (read-only; prints setting names, never values):
```bash
dotnet /srv/safepermit/app/SafePermit.Web.dll --check-config
```
In a non-Development environment the same checks run at startup and the host refuses to start while any error remains.

## 5. Apply the database schema
Review the script, then apply it with the migration login. The script is idempotent: it only applies migrations the database lacks.
```bash
dotnet tool run dotnet-ef migrations script --idempotent --project src/SafePermit.Data -o migrate.sql
# review migrate.sql, take a backup (section 9), then:
sqlcmd -S <server> -d SafePermit -U safepermit_migrator -P <password> -C -b -I -i migrate.sql
```
Alternatively `dotnet ef database update` with `SAFEPERMIT_CONNECTION` set to the migration login. The only `Drop*` statements that remove data are in the `Down` methods, which are never run by an update to the newest migration; naming an **earlier** migration is a rollback and runs them. Never run `database drop` against a real database.

`-I` (quoted identifiers) is required: without it the script stops at the structured isolation plan tables, whose filtered indexes cannot be created.

**Structured isolation plans (document 74; installing them needs its own approval, including DBA acceptance).** The retention guard creates a database-level DDL trigger, so the migration login also needs `ALTER ANY DATABASE DDL TRIGGER` (`db_owner` includes it). The application treats the feature as unavailable unless it can read the guard and its text; a runtime login with only data read and write rights cannot, and granting it that visibility (for example `VIEW DEFINITION` on the database) is a DBA decision that has not been made or tested. `--verify-deployment` reports the guard's state. The normal rollback is to switch `Safety:StructuredIsolation:Enabled` off, which keeps every row. A database rollback below these migrations is refused while any plan revision or point exists; there is no override. If an empty rollback stops between the two migrations, the tables stay sealed against inserts and the feature stays unavailable until the update is applied again or the rollback is finished. The guard does not protect rows from `DELETE`, `UPDATE` or `TRUNCATE`, and cannot stop anyone allowed to alter the tables, disable triggers, or drop or restore the database.

For installing these migrations, `tools/SafePermit.Install` ([document 77](../ptw-audit/d3/77-m3b1-slice-s-installation.md)) checks the target, the starting history, the artifact and both switches (`Safety:StructuredIsolation:Enabled` and `SimopsAdvisory:Durable:Enabled`, each explicitly `false`) before running the script, and verifies the result. It has been exercised on disposable databases only and replaces none of the approvals.

## 6. First-time accounts (no default or demo accounts exist)
Run on the server, with the environment of the service loaded:
```bash
dotnet SafePermit.Web.dll --seed-reference-data          # roles and permissions (idempotent)
SAFEPERMIT_FIRST_ADMIN_PASSWORD=...  dotnet SafePermit.Web.dll --create-first-admin       # company Admin; prompts for email and name
SAFEPERMIT_PLATFORM_OWNER_PASSWORD=... dotnet SafePermit.Web.dll --create-platform-owner  # only if the commercial workspace is used
```
Without the environment variable the commands prompt for the password (hidden). `--create-first-admin` refuses when other users exist. The platform owner must use a different email than the Admin. Then the Admin adds employees; each gets a temporary password that must be changed at first sign-in.

## 7. Run, HTTPS and the proxy
- Run Kestrel on `127.0.0.1:5000` behind the proxy (systemd unit or IIS out-of-process), with the environment file loaded and `ASPNETCORE_ENVIRONMENT=Production`.
- The proxy terminates TLS, redirects port 80 to 443, and sets `X-Forwarded-For` (replacing, not appending) and `X-Forwarded-Proto`. Set `Security__TrustedProxies` to the address the proxy connects from; forwarded headers from any other address are ignored.
- The application sends HSTS (`Security__HstsDays`, default 365), a Content Security Policy, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. Do not add conflicting headers in the proxy.
- First staging run: set `Security__CspReportOnly=true` to log instead of block, then turn it off (the check warns while it is on).
- Payments webhook (Stripe, when enabled): register `https://<host>/api/payments/stripe/webhook` in the Stripe dashboard and copy the signing secret into `Payments__Stripe__WebhookSecret`. **PENDING (needs a Stripe account).**

## 8. Verify the deployment
```bash
dotnet SafePermit.Web.dll --verify-deployment
```
Checks configuration, database reachability, that all migrations are applied, reference data, a company Admin, a platform owner, and that no demo or test accounts exist. Exit code 0 means no failure (warnings, such as features left off, do not fail).
Then from outside: `curl -I https://<host>/` (check headers and HTTPS redirect from `http://`), `curl https://<host>/healthz`, `curl https://<host>/healthz/db`, and sign in as the Admin.

## 9. Monitoring, logging and health
- Logs: one JSON object per line on stdout (`time, level, category, eventId, message, exception, traceId`). Secrets, key patterns, bearer tokens, cookie values, token query parameters and email addresses are masked before writing; stack traces are not written. Ship stdout to your log collector (journald, Docker logging, Azure/ELK).
- Users who see an error get `{code:"SERVER_ERROR", traceId}`; search the log for that trace id.
- Health: `/healthz` (process up) and `/healthz/db` (database reachable) answer only `{"status": "ok"|…}`; point the monitor at them from inside your network, and alert on 5xx rates and on `Level=Error|Critical` lines.
- Background job: the permit-expiry job logs `Expired N overdue permit(s)` and warns on failure; alert on its failure warning.
- **PENDING (needs infrastructure):** the monitor, alert rules and log shipping are yours to set up.

## 10. Backup, restore, rollback
See `docs/deployment/BACKUP-RESTORE.md`. The old SQL entry points are disabled because they could overwrite/delete existing resources. Use the independent `tools/SafePermit.Recovery` explicit-instance, signed-plan workflow only after reviewing its preconditions and obtaining separate operation approval. Backup, new-target restore rehearsal and verification are distinct; actual rehearsal/production acceptance remains required. Keep the previous publish folder and prefer compatible code rollback. Never automatically replace a populated database after a migration failure; preserve new permits/audit/payments and obtain a separately reviewed repair/recovery decision. No automated database cleanup is provided.

## 11. Troubleshooting
| Symptom | Likely cause and action |
|---|---|
| Host exits at startup | read the `Configuration …` error lines (setting names only); fix; run `--check-config` |
| Every `/api` call returns 503 `DATABASE_NOT_CONFIGURED` | connection string missing |
| Sign-in loop or "not signed in" behind the proxy | proxy not sending `X-Forwarded-Proto`, or `TrustedProxies` wrong: the auth cookie is `Secure` and the app thinks the request is HTTP |
| 400 "Invalid Hostname" | host name not in `AllowedHosts` |
| Pages load but a script or image is missing | check the browser console for a Content Security Policy message; use `Security__CspReportOnly=true` while investigating and report the blocked URL |
| QR codes answer 503 `QR_NOT_CONFIGURED` | `Qr__SigningKey` missing |
| Pay online answers 503 | Stripe keys not set (intended while off) |
| Stripe events not arriving | webhook URL or signing secret wrong; check the `payment_webhook_events` table and the log for `Payment webhook … rejected` |
| Meeting creation answers 502 | Zoom credentials or account permissions; check the app logs |
| Everyone gets rate limited | proxy address not trusted, so all clients appear as the proxy |
| No "Forgot password?" link on the sign-in page | email or `PublicBaseUrl` not configured (the page asks `/api/auth/capabilities`) |
| Mails stay pending or go dead | check `GET /api/admin/email/summary` and the log categories (`smtp-auth`, `smtp-error`, `timeout`, `recipient-refused`); fix the SMTP settings, then send a test with `POST /api/admin/email/test` |
| Reset links stop working after a restart | `DataProtection__KeysPath` not set: the signing keys were lost |
