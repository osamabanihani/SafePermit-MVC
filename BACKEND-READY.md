# SafePermit: server architecture and hand-over

SafePermit is a **server-backed** application: an ASP.NET Core `net10.0` host (`src/SafePermit.Web`), an EF Core 10 / SQL Server data layer (`src/SafePermit.Data`) and a static HTML/CSS/vanilla-JS front end served from `src/SafePermit.Web/wwwroot`. It is being prepared as **Release A**, a presenter-run demonstration of the LEGACY permit-to-work workflow with synthetic data. It is not certified, is not approved for hosting for other people, and **nothing it shows authorizes real work**.

This file replaces the 2026-11-05 hand-over, which described a static browser-only prototype that a backend team would still have to build a server for. That server now exists. Release scope, evidence and the no-go list: [docs/ptw-audit/d3/29-release-a-readiness-audit.md](docs/ptw-audit/d3/29-release-a-readiness-audit.md).

## Read in this order

1. [README.md](README.md): status, prerequisites, build and first run, configuration, the demonstration disclosure, what is unavailable, tests and the acceptance runner.
2. [AGENTS.md](AGENTS.md): engineering rules, safeguards, safety invariants, testing rules.
3. [PRODUCT.md](PRODUCT.md) and [DESIGN.md](DESIGN.md): product decisions and the visual system.
4. [docs/ptw-audit/d3/29-release-a-readiness-audit.md](docs/ptw-audit/d3/29-release-a-readiness-audit.md): the feature inventory with status and evidence, safety boundaries, tickets A1–A6.
5. Implemented APIs: [docs/AUTH-API.md](docs/AUTH-API.md), [docs/SERVER-DATA-API.md](docs/SERVER-DATA-API.md), [docs/COMMERCIAL-SERVER-API.md](docs/COMMERCIAL-SERVER-API.md), [docs/REPORTS.md](docs/REPORTS.md).
6. Lifecycle and authorization: [docs/ptw-audit/d3/01-lifecycle-and-authorization-model.md](docs/ptw-audit/d3/01-lifecycle-and-authorization-model.md) and [02-feature-inventory-and-traceability.md](docs/ptw-audit/d3/02-feature-inventory-and-traceability.md).
7. Database: [docs/database/README.md](docs/database/README.md) (model, ERD, DDL for review; the schema itself is created by the EF Core migrations in `src/SafePermit.Data/Migrations`).
8. Operations: [docs/deployment/](docs/deployment/DEPLOYMENT-GUIDE.md): deployment, [environment settings](docs/deployment/ENVIRONMENT.md), [email](docs/deployment/EMAIL.md), [backup and restore](docs/deployment/BACKUP-RESTORE.md), [production checklist](docs/deployment/PRODUCTION-CHECKLIST.md), [external integrations readiness](docs/deployment/EXTERNAL-INTEGRATIONS-READINESS.md).
9. The Release A ticket reports: [A1](docs/ptw-audit/d3/30-release-a-a1-storage-notices-verification.md), [A2](docs/ptw-audit/d3/32-release-a-a2-disclosure-verification.md) (with its [approval package](docs/ptw-audit/d3/31-release-a-a2-disclosure-approval-package.md) and [Arabic review table](docs/ptw-audit/d3/33-release-a-arabic-review-table.md)) and [A2-Q1](docs/ptw-audit/d3/34-a2-q1-public-qr-status-loading-defect.md).

## Historical material (not the current design)

Kept for traceability; where it disagrees with the code, the code and the documents above win.

- `docs/API-CONTRACT-v10.json`, `docs/PLATFORM-OWNER-API.proposed.json`, `docs/COMMERCIAL-API.proposed.json`: early API proposals.
- `docs/BACKEND-HANDOFF-2026-10-30.ar.md`, `docs/BACKEND-DATA-MODEL-2026-11-04.ar.md`, `docs/MVC-MIGRATION-PLAN.ar.md`, `docs/FRONTEND-RESTORE-2026-11-01.ar.md` and the other dated Arabic reports: earlier stages of the project.
- `docs/backend-reference/`: an older ASP.NET Core MVC / EF Core reference with its own schema, which differs from the current migrations.
- `MANIFEST.md`: describes the 2026-11-05 export copy this repository started from.

## Layout

The whole site lives in `src/SafePermit.Web/wwwroot/`, served by the host (`GET /healthz` is the health check). Paths in the table are relative to that folder, except `docs/`, `tests/`, `tools/`, `deploy/` and `postman/`, which stay at the repository root and are never published.

| Path | Contents |
|---|---|
| `index.html`, `landing/`, `about/`, `contact/`, `pricing/`, `request-demo/`, `errors/` | Public site |
| `auth/` | Sign-in, first-login password setup, password recovery |
| `worker/`, `supervisor/`, `safety/`, `admin/` | Company role workspaces |
| `platform-owner/` | Platform Owner commercial workspace (separate from company Admin) |
| `permit-verify/`, `roles/`, `resources/` | Public QR verification, role overview, guidance pages |
| `shared/` | Shared JS/CSS, components, locales (`en`, `ar`), the data adapter and repositories |
| `assets/` | Bundled fonts, images, vendor files, video |
| `archive/classic-home/` | Frozen compatibility fixture used by tests; keep |

## How the front end uses the server

- The server decides who may see a page (`Security/WorkspacePages.cs`) and sets the `safepermit_mode=server` cookie. With it, `shared/js/data-adapter.js` loads permits from `GET /api/permits`, keeps them in memory, and sends every decision and change to the API; `shared/js/http-repository.js` and `commercial-repository.js` carry the other calls. The server is the authority for numbers, scores, review order, who may decide and every status change; the browser only displays and requests.
- Without that cookie the adapter runs the **legacy browser-local harness**, which exists so the front-end tests keep working. It is rejected outside Development (`Auth:Mode=local`) and is not a supported way to run the product.
- The public QR page does not need the signed-in permit list. Its adapter script is marked `data-permit-list="off"`, so a signed-out visitor only calls the anonymous `GET /api/verify/permit`.
- What remains in the browser by design: language, theme, sidebar and similar preferences, and draft-recovery data. The permits, tasks, safety records, reports, messages and commercial records are server data.

## What the server provides today

One company per installation, ASP.NET Identity accounts with role grants read from SQL Server on every request, and these server-enforced areas (details and evidence in the readiness audit, section 3):

| Area | Where |
|---|---|
| Sign-in, first-login password, password recovery, sessions, CSRF | `Controllers/AuthController.cs`, `PasswordRecoveryController.cs`, `Security/` |
| Users, sites and areas, permit types, settings | `Controllers/` |
| Tasks with hazards, named-worker assignment, release | `Controllers/TasksController.cs` |
| Permits: draft, risk, checklist, submit, ordered review, activation, closure, cancellation, expiry | `Permits/PermitsController.cs`, `PermitService.cs`, `PermitLifecycle.cs`, `PermitExpiryService.cs` |
| Safety: Stop-Work, controlled resume, LOTO/isolations, gates, SIMOPS, passports, incidents, actions, evidence panel | `Permits/SafetyController.cs`, `SafetyRecordsController.cs`, `PermitEvidenceController.cs` |
| Signed QR and anonymous verification | `Permits/PermitQr.cs` (needs `Qr:SigningKey`) |
| Reports and audit log | `Reports/` |
| Platform Owner commercial workspace, billing, Stripe checkout and webhook | `Commercial/` (payment code has only run against a fake gateway) |
| Email outbox and notifications | `Email/` (SMTP has only run against fakes) |
| Zoom task meetings | `Controllers/TaskMeetingsController.cs` (fake gateway only) |
| AI suggestions | `Ai/` (off; refused without signed activation evidence) |
| Demonstration disclosure | `Security/DemoDisclosure.cs` (`Demo:Enabled`, off by default) |

## What is not done (before any use beyond a presenter-run demonstration)

From the readiness audit; none of this is hidden by the demonstration notice.

- **Not built:** attachments and uploads; D2 work-type controls; D3 issuer identity, issue, verified pre-start, briefing, separate start authorization, extension and handover (S6). The S4/S5 policy and readiness foundation is inert and outside the Release A database.
- **Known limits:** "one live permit per worker per task" is protected by an in-process lock rather than a database constraint (safe for a single-instance demonstration only), audit immutability is application-level only, QR tokens have no expiry of their own, and open HSE decisions (for example how an "NA" checklist answer counts).
- **Operations:** no approved hosting environment, TLS, key custody or restore rehearsal exists; recovery acceptance (P1-B/G1) is not signed off; Stripe, SMTP and Zoom have never run against real providers.
- **Release A tickets still to do:** A6 demo-owner sign-off. A5 was executed in a real browser (report 35): all 67 recorded checks pass, defects D1, D4 and D6 are fixed, D2 and D3 are deferred, D5 awaits a fluent Arabic review ([report 36](docs/ptw-audit/d3/36-a5-defects.md), [report 37](docs/ptw-audit/d3/37-a6-arabic-review-pack.md)), the A6 gate and the required manual checks are in [report 38](docs/ptw-audit/d3/38-a6-readiness-gate-and-manual-protocols.md); the screen-reader, physical-device, Firefox/Safari and volume checks are still open. The A4 setup tool exists (`tools/demo-setup.cjs`, [docs/deployment/DEMO-SETUP.md](docs/deployment/DEMO-SETUP.md)); it has no reset, and the demo database for A5 is created by running it.
- **Language and accessibility:** no independent fluent-speaker review of the Arabic is on record; no real screen reader or physical-device testing has been executed.

## Run and verify

The commands, with their prerequisites and cautions, are in [README.md](README.md). In short:

```powershell
dotnet build SafePermit.slnx -c Release
node tools/test-acceptance.cjs --out docs/qa/<name>/acceptance-01 --concurrency 1,1
```

The acceptance runner writes only into a new folder under the git-ignored `docs/qa`, runs the harnesses that own throwaway databases, and never touches `SafePermit_Dev`. How to tell a complete run from a failed or interrupted one is explained in the README section "The acceptance runner".
