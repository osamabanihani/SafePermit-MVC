# SafePermit — architecture and security review (phase 9 baseline)

## Architecture today
- ASP.NET Core (net10.0) single web app: static pages from `wwwroot` plus JSON controllers (`/api/*`). EF Core 10 on SQL Server (`SafePermit.Data`, 78 tables, 5 migrations). ASP.NET Identity users, role grants in `user_roles` and `membership_roles`. Access is decided per request from SQL (`AccessContext`), never from browser data.
- **One company per installation** (`OrganizationProvider`): kept. Site-level scoping exists and is tested; there is no multi-company isolation.
- Workspaces: worker, supervisor, safety, admin (company roles), and the platform owner (`PLATFORM_OWNER`, created only from the console; hidden from the employee admin). Pages of each workspace are served only to the matching role; the data is guarded again by the API policies.
- Background: `PermitExpiryService` expires overdue permits every minute.
- Integrations (server-side secrets only): Stripe Checkout + signed webhook, Zoom Server-to-Server OAuth, HMAC-signed permit QR.

## Findings and what phase 9 changed
| # | Finding | Severity | Status |
|---|---|---|---|
| 1 | No security headers or CSP | High | Fixed: headers on every response; CSP verified in a real browser |
| 2 | `AllowedHosts: *` | High | Production now refuses `*` |
| 3 | No forwarded-header handling (behind a proxy the app sees HTTP and the proxy's IP: cookie `Secure` mismatch, rate limit on the wrong address) | High | Fixed: trusted proxies/networks, ignored otherwise |
| 4 | Default exception behaviour in Production not controlled | Medium | Fixed: code + trace id only |
| 5 | No startup validation; a mistake (http base URL, partial Stripe/Zoom, short QR key, `local` mode, `sa`) would run silently | High | Fixed: errors stop startup, warnings logged; `--check-config` |
| 6 | A live Stripe key could be activated by accident | High | Refused unless `Payments:AllowLiveKeys=true` |
| 7 | Logs could carry secrets, tokens, emails (e.g. QR token in request URLs) | Medium | Fixed: redacting JSON formatter; request logging stays at Warning |
| 8 | No deployment verification, backup or restore procedure | High | Added; restore drill passed on a throwaway database |
| 9 | Installer order: creating a platform owner first would have blocked the first Admin | Medium | Fixed in phase 7 (platform owners do not count as existing users) |
| 10 | API responses cacheable | Low | `Cache-Control: no-store` on `/api` |

## Reviewed and left as is
- Auth cookie: HttpOnly, SameSite=Lax, `Secure` outside Development, 8 h sliding, security stamp checked on every request. The display cookie `safepermit_identity` and `safepermit_mode` are deliberately readable (no secrets, decide nothing).
- CSRF: `AutoValidateAntiforgeryToken` on every API controller (header `X-CSRF-TOKEN`); the only controller without it is the public read-only QR verification (GET). Stripe's webhook is exempt and authenticated by its signature.
- CORS: none configured, so cross-origin browsers get no permission; tested.
- Rate limiting: login, contact/demo form, QR verification (per client address; correct only when forwarded headers are configured).
- CSP keeps `style-src 'unsafe-inline'` because the pages use inline style attributes; scripts are `'self'` plus three hashed inline scripts. Removing inline styles would allow a stricter policy (future work).

## Residual risks
- No third-party penetration test or dependency vulnerability scan has been done.
- No email, so no self-service password reset (admin reset only).
- Stripe and Zoom have only run against fakes; the webhook has no reconciliation job for a missed delivery.
- Single point of failure: one app instance, one database; scale-out (rate limiter and expiry job are per instance) is not designed.
