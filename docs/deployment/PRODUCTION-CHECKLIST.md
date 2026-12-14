# SafePermit — production readiness checklist

Legend: **[x]** done and verified in this repository · **[ ]** pending, needs your infrastructure or a decision · **[~]** partly done.

## Application (done in phase 9)
- [x] HTTPS redirect and HSTS outside Development (`Program.cs`); HSTS length configurable
- [x] Trusted hosts (`AllowedHosts`), wildcard refused in production (`ConfigurationCheck`)
- [x] Forwarded headers trusted only from named proxies (`Hardening.ConfigureForwardedHeaders`; unit-tested)
- [x] Security headers + Content Security Policy that fits the pages (browser-tested on public pages, all roles, QR and owner pages: `tests/server/csp.test.cjs`; inline scripts guarded by hash test)
- [x] Auth cookie HttpOnly, SameSite=Lax, Secure outside Development; CSRF on every state-changing controller; verified by tests
- [x] No CORS policy (same-origin only), tested
- [x] Production-safe error responses (code + trace id, no details); tested
- [x] Configuration validation at startup and `--check-config`; secrets never printed; tested
- [x] Live Stripe key refused unless explicitly allowed
- [x] Log redaction (keys, passwords, tokens, cookies, emails); JSON logs; tested
- [x] Health endpoints reveal only a status word; tested
- [x] `--verify-deployment` (config, DB, migrations, reference data, Admin/owner, no demo accounts)
- [x] Installer commands (first Admin, platform owner): no default accounts, passwords from prompt or env, refuse on misuse; tested
- [x] Schema matches model (`tools/verify-migration.cjs`: 78 tables); idempotent migration script generates
- [x] Backup, restore-verify scripts exercised against a throwaway database

- [x] Reports and CSV export for the company Admin and the platform owner, server-side authorization, formula-injection-safe CSV, export limit, exports audited (phase 12; docs/REPORTS.md)
- [~] Browser-local business mode: retained and refused in production; removal plan with evidence in docs/legacy/LEGACY-REMOVAL-PLAN.md

## Needs you / infrastructure
- [ ] Hosting, DNS, TLS certificate, reverse proxy configured from the templates; HTTP→HTTPS and headers checked from outside
- [ ] SQL Server for staging: least-privilege login created, TLS certificate trusted, `Encrypt=True`
- [ ] Secrets generated and stored (QR key, SQL password); installer run on the staging database
- [ ] `--verify-deployment` run on staging and passing
- [ ] Scheduled backups copied off-server; restore-verify run on a real backup (date: ____)
- [ ] Monitoring and alerts on `/healthz`, `/healthz/db`, 5xx rate, error log lines, expiry-job failures
- [ ] Log shipping and retention decided
- [x] Payment reconciliation, idempotency and state guards (mocked tests, phase 10 stage A)
- [ ] Stripe test-mode account: keys, webhook endpoint, scenarios S1-S9 in docs/deployment/INTEGRATION-TESTING.md (script: tools/integration/verify-stripe-testmode.cjs, prepared, not run)
- [x] Zoom token handling, join-host allow-list, no host link (mocked tests, phase 10 stage A)
- [ ] Zoom app and scenarios Z1-Z6 (script: tools/integration/verify-zoom.cjs, prepared, not run)
- [x] Email outbox, password recovery, notification and invoice mails (mocked provider, phase 11); see docs/deployment/EMAIL.md
- [ ] Real email provider: SMTP account, SPF/DKIM/DMARC, test mail received, reset flow by hand, failure drills (script: tools/integration/verify-email.cjs, prepared, not run)
- [ ] `DataProtection:KeysPath` set to a persistent protected folder (password reset links)

## Not ready for real money or many companies
- [ ] Tax/legal invoices, refund policy, JOD provider
- [~] Multi-company hosting: not supported (one company per installation by design)
- [ ] Penetration test / dependency vulnerability scan (`dotnet list package --vulnerable` was not part of this phase's evidence)
- [ ] Load test; browser-local legacy mode removal (production refuses `Auth:Mode=local`)
