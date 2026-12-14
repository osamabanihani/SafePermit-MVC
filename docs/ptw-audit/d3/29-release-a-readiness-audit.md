# P10-A — Release A readiness audit and scope freeze

2026-11-11. Baseline `4824fa4` (P9-B), branch `main`, clean working tree, no Git remote configured. Repository `C:/Users/user/Desktop/SafePermit-Backend-Ready`.

This is an audit, a scope definition and a remediation plan. It changes no source, test, database, permission or safety policy. It authorizes no deployment, provisioning, migration, provider activation or later phase. Release A is an academic/demo release of the LEGACY permit-to-work application. It is **not** an industrial, safety-certified or production-authorized system.

Evidence labels used below:

- **CODE** — read in the source at `4824fa4` during this audit.
- **DOC** — taken from an earlier verification report in this folder; not re-run here.
- **RUN** — executed during this audit. No test suite was run in P10-A; counts come from P9-B `acceptance-04` (DOC).
- **UNVERIFIED** — no evidence either way.

## 1. Verdict

| Delivery model | Verdict |
|---|---|
| Presenter-run demo on one machine (localhost, synthetic database, presenter present) | **CONDITIONAL GO** — after tickets A1–A4 in section 9 and the manual checks in section 8 |
| Hosted demo reachable by other people over a network | **NO-GO** — P1-B recovery acceptance and G1 isolated infrastructure are still NO-GO; no approved environment, TLS, key custody or restore rehearsal exists |
| Any use to authorize real work | **NO-GO** — outside Release A by definition |

**CONDITIONAL GO is not permission to present or deploy.** The demo must not be presented, shared or deployed until tickets A1–A5 are completed and A6 is signed off by the demo owner. Until then the presenter-run model is a plan only.

**Hosted NO-GO applies to the currently proposed infrastructure** (the P1-B/G1 package). An alternative isolated hosting architecture is not ruled out, but it would need its own independent approval and acceptance; nothing in this audit pre-approves one.

Why conditional and not GO: two pages still show false "stored in this browser" notices, no global demonstration disclosure exists in the product, no reproducible synthetic demo dataset exists, and the manual accessibility and device checks have never been executed.

## 2. Actual product baseline (CODE)

- ASP.NET Core `net10.0` host serving a static HTML/CSS/vanilla-JS site from `src/SafePermit.Web/wwwroot`; EF Core 10.0.14 on SQL Server; ASP.NET Identity users with custom role grants.
- One company per installation. LEGACY lifecycle only (`Permits/PermitLifecycle.cs`).
- Server mode is the default (`Security/WorkspacePages.cs:18`). The browser-local mode (`Auth:Mode=local`) is a legacy test harness and is rejected outside Development (`Security/ConfigurationCheck.cs:42`).
- `AGENTS.md`, `BACKEND-READY.md`, `PRODUCT.md` and parts of `README.md` still describe a static browser-only prototype with no server. That is false for this commit.
- `SafePermit_Dev` has 6 of 8 migrations applied (S4/S5 absent), read once on 2026-11-09 and not touched in this audit. It must not be used or copied for the demo.
- Automated evidence (DOC, P9-B `acceptance-04`, two complete rounds at file concurrency 1): frontend 535/535, authenticated server/browser 191/191, backend 677/677, recovery mocks 126/126, E2E 95/95, zero skips. Evidence: `docs/qa/p9-b/acceptance-evidence.json`. All external providers are fakes in these suites.

## 3. Feature inventory

Status: **Server** = server-backed and enforced; **Partial**; **Fake-only** = real code, only ever exercised against a fake provider; **Off**; **Missing**.

| # | Feature | Routes / APIs | Permission | Status | Automated evidence | Demo readiness |
|---|---|---|---|---|---|---|
| 1 | Landing, about, pricing, contact, request-demo, home video | `/`, `/landing/`, `/about/`, `/pricing/`, `/contact/`, `/request-demo/`; `POST /api/contact`, `POST /api/commercial/demo-requests` | Anonymous, rate limited | Server | frontend home/about/contact/page-loader suites | Ready; loader/video timing is load-sensitive (section 6) |
| 2 | Sign-in, first-login password, password recovery, sessions | `/auth/login/`, `/auth/reset-password/`; `/api/auth/*` | Anonymous + `SignedIn` | Server | `AuthTests` (12), `password-recovery` server test | Ready. Recovery email needs a sink in the demo |
| 3 | Role-based access and workspace guard | `Security/Access.cs`, `WorkspacePages.cs`; `/api/auth/workspace/{name}` | Roles read from SQL each request | Server | `AuthTests`, `UsersAndPagesTests`, `PermitsTests.Isolation` (8) | Ready |
| 4 | Worker tasks and permit preparation (basic, risk, checklist, submit, correct) | `/worker/*`; `POST /api/permits`, `PUT …/details|risk|checklist`, `POST …/submit` | Worker named on a released task, site scope | Server | `PermitsTests*`, p9b draft recovery, E2E permits (40) | Ready |
| 5 | Supervisor task creation, hazards, release, review | `/supervisor/*`; `/api/tasks*`, `POST /api/permits/{id}/decision` | Supervisor, site scope | Server | `TasksTests`, E2E tasks (13), P7-A | Ready |
| 6 | Safety recommendation, review, Stop Work | `/safety/*`; `/api/tasks/{id}/recommendation|return`, `/api/safety/stop-work*` | Safety Officer; workers may stop their own | Server | `PermitsTests.WorkflowRules`, P7-B | Ready |
| 7 | Admin approval, activation, closure, cancel | `/admin/pending-permits`, `review-permit`, `active-permits`; `POST …/decision|activate|close|cancel` | Company-wide Admin + permission key; no self-authorization | Server | `PermitsTests.Transitions`, `Lifecycle`, P7-B | Ready |
| 8 | Permit history, risk assessment, checklists | permit-details pages; `GET /api/permits/{id}` | Role + site scope | Server | `PermitsTests`, E2E | Ready with the checklist disclosure in section 4.5 |
| 9 | P2-A Safety Evidence Panel | `GET /api/permits/{id}/safety-evidence`; `shared/js/permit-safety-evidence.js` | Role + site scope, read-only | Server | `PermitsTests.Evidence`, `permit-evidence` server test | Ready; read-only |
| 10 | LOTO/isolations, safety gates, SIMOPS, passports/competence, inspections, incidents, actions | `/safety/risk-command-center`, `risk-overview`; `/api/safety/*`, `/api/safety/records/*` | Safety Officer writes | Server | `PermitsTests.Isolation`, safety record tests | Ready; one false storage notice (A1) |
| 11 | Controlled resume | `/safety/controlled-resume`, `/admin/resume-permit`; `/api/safety/resume/request|decide` | Safety Officer decides | Server | `WorkflowRules`, P7-B | Ready |
| 12 | Signed QR and public verification | `GET /api/permits/{id}/qr`, `/permit-verify/`, `GET /api/verify/permit` | Verify is anonymous, rate limited | Server | `PermitQrTests` (4), p9b QR matrix (28) | Ready; needs `Qr:SigningKey`; tokens have no expiry of their own |
| 13 | Zoom task meetings | `/api/tasks/{id}/meeting` | Task roles | Fake-only | `PermitsTests.Meetings`, `GatewayTests`, `meetings` server test | Demo with fake gateway or leave unconfigured; no live acceptance |
| 14 | Notifications and email outbox | role notification pages; `Email/*`, `/api/admin/email/*` | Admin for summary/test | Fake-only (SMTP) | `EmailTests`, `SmtpSenderTests` | Use a local sink or leave email unconfigured |
| 15 | Reports and audit log | `/admin/reports`, `reports-audit`; `/api/admin/reports*`, `/api/owner/reports*` | Admin / Platform Owner | Server | `ReportsTests`, `reports` server test | Ready |
| 16 | AI suggestions | `GET /api/ai/status`, `POST /api/ai/suggestions`; `Ai/*` | Any role; gated by `AiActivationGate` | Off | `AiActivationTests` (22) and 10 other AI test files, recorded responses only | Keep off; show the honest "unavailable" state |
| 17 | Stripe billing, checkout, webhook | `/admin/subscription`; `/api/billing*`, `POST /api/payments/stripe/webhook` | Admin; webhook signed | Fake-only | `CommercialTests*`, `commercial-payments` server test | Fake gateway only; no real keys (`Payments:AllowLiveKeys` stays off) |
| 18 | Platform Owner commercial workspace | `/platform-owner/*`; `/api/owner/*` | `PlatformOwner`, separate from company Admin | Server (payments fake) | `CommercialTests`, `ui-owner-commercial` server test | Ready as a mock commercial flow |
| 19 | Arabic/English and RTL/LTR | `shared/js/i18n.js`, `shared/locales/{en,ar}.json` | — | Server-independent | frontend + P7/P9 matrices | Ready; some English strings still say "demo/local" in server mode (DOC, report 27 §28) |
| 20 | Light/dark themes, reduced motion | `shared/js/theme.js`, tokens | — | — | theme suites | Ready |
| 21 | PTW policy records and readiness (S4/S5) | `/admin/ptw-readiness`; `/api/ptw-readiness`, policy endpoints | Settings Admin | Partial, inert | `PtwPolicyTests`, `PtwReadinessTests` | Show as "not installed/inert"; do not install on Dev |
| 22 | Attachments / uploads | `Attachment` entity only | — | Missing | none | Disclose as unavailable |
| 23 | Issue, pre-start, briefing, start authorization, extension, handover (D3/S6) | none | — | Missing | none | Deferred to Release B |

## 4. LEGACY safety boundaries and disclosures

1. **What the LEGACY workflow supports.** Task → permit draft → supervisor, safety and admin review in fixed order → Approved → Admin activation → Active → final report → Closed; plus Return, Reject, Cancel, Stop Work, controlled resume and automatic expiry. Each change is role-checked, transactional and audited (CODE).
2. **What it does not certify.** It records that named accounts clicked decisions. It does not verify that controls exist on site, that people are competent or appointed, or that any procedure meets a regulation or site standard. Passing tests and stored signatures are not HSE acceptance.
3. **Approved is not Active.** Approved means three reviews are recorded. Active needs a separate Admin act that re-checks schedule, approvals, risk, checklist and safety blockers (`PermitsController.cs:322`). Only Active inside its time window reads as authorized in QR verification (`PermitQr.cs`).
4. **The evidence panel is read-only.** It displays stored facts and blockers. It writes nothing and grants nothing; "no blocker shown" is not permission to start.
5. **Risk and checklist limits.** Residual score must be below 10 and below the starting score, so a starting score of 1 can never pass. A required checklist item answered "NA" counts as complete with no rationale (`PermitService.cs:96`); a required "No" blocks approval. These are known open HSE decisions (roadmap B06), not defects to patch silently.
6. **D2 missing.** No work-type-specific HSE controls or evidence packs are decided. All work types share one checklist model.
7. **D3 missing.** No issuer identity, issue step, verified pre-start, worker briefing/acknowledgment or separate start authorization. Activation performs issue and start in one act.
8. **Stop Work and resume.** Stop freezes the permit and opens a case. Closing the case does not resume. Resume needs a request and a Safety Officer decision; formerly Active work returns to Pending Safety Review, never straight to Active. No revalidation, extension or shift handover exists.
9. **AI is off.** `Ai:Enabled` defaults to false and operational use is refused without signed activation evidence. AI never approves or activates.
10. **SYSTEM_ADMIN is not an issuer.** It is an installation account created by `--create-first-admin` with company-wide administration. It is not evidence of an appointed, competent permit issuer.

**Proposed demo disclosure (for A2; wording needs the demo owner's sign-off):**

> Demonstration system. SafePermit shows a sample permit-to-work workflow with synthetic data. It is not certified, has not been accepted by any HSE authority, and must not be used to authorize real work. Approvals, QR results and safety panels here are illustrations only.

Arabic text must be written and reviewed by a fluent reviewer, not machine-generated at build time.

**Wording findings (CODE):**

- No global demonstration banner or equivalent exists in server mode.
- `admin/settings/index.html:57` says "Saved in this browser only" although settings are stored in SQL (`settings.js:35`).
- `safety/risk-command-center/index.html:79` says "Demo records are stored only in this browser" although safety records are server-backed. A second note is correctly replaced at runtime (`safety-suite-ui.js:19`); no replacement was found for this one. Needs one browser check to confirm what is rendered.
- "Compliance" appears in navigation and about-page copy as a topic name. No "certified", "OSHA-approved" or similar claim was found in pages. The about and pricing copy still needs a human read for implied readiness.

## 5. UX and accessibility

**Established by automated Chromium evidence (DOC):** keyboard activation and dialog focus containment on tested paths, EN/LTR and AR/RTL, light/dark, widths 320–1440 on the QR matrix and 390/768/1440 on P7 paths, no document overflow, reduced motion, no CSP violations, draft recovery, stale-version handling.

**Not executed — manual acceptance plan (none of these is a confirmed defect):**

| Area | Method | Pass condition |
|---|---|---|
| Screen reader | NVDA + Firefox or Chrome, one full journey per role in EN and AR | Every control named, errors announced, dialogs announced and trapped, status changes announced |
| Physical touch | One Android phone and one iPhone or tablet | All actions reachable, no hover-only control, targets usable, QR dialog readable |
| Other browsers | Firefox and Safari smoke of sign-in, one review, QR | No layout or script failure |
| Zoom/reflow | 200% and 400% browser zoom on review and wizard pages | No lost content or two-way scrolling |
| Session expiry | Let the 8-hour cookie lapse or disable the account mid-task | Clear sign-in prompt, no silent data loss |
| Refresh/history | Refresh and Back inside wizard and review pages | State restored or clearly discarded |
| QR in the field | Print and scan with a phone camera | Opens the verify page; correct live status |

No WCAG conformance claim can be made. Automated checks plus an unexecuted manual plan are not certification.

## 6. Performance and stability

**Established (DOC, report 28):** with many browser test files running at once, the page loader can reach its 5-second fail-safe (`page-loader.js:89`) instead of `page-ready`, and long chained journeys slow down (59.6 s → 100 s for the same 92 page loads). At file concurrency 1 both complete rounds passed. The product timeout and the video were not changed.

**Not established:** real-user load times, behaviour on a slow network or weak device, and whether the loader fail-safe is ever hit by a single real user. The test contention is a property of the test machine, not a measured product defect.

**Bounded plan (single user, synthetic database, local or isolated host only; no load test against Dev or shared infrastructure):**

| Scenario | Measure | Proposed threshold | Reason |
|---|---|---|---|
| Home, cold load, hero video (`assets/video/factory-inspection.mp4`, 1.8 MB) | Loader dismissal reason and time; video start | `page-ready` under 3 s on cable; never `maximum-timeout` | Leaves margin under the 5 s fail-safe |
| Home, warm load | Same | Under 1.5 s | Cached assets |
| Sign-in to dashboard, each role | Time to usable dashboard | Under 3 s cold, 2 s warm | P7-B recorded slowest navigation 1.8 s unloaded |
| Permit lists with 200 and 1,000 synthetic permits | Time to first rows; scrolling | Under 3 s; no frozen UI | Demo data will be far smaller; this finds the cliff |
| QR dialog open | Time to rendered code | Under 1 s | Server-generated SVG |
| Typical navigation (10 page moves) | Median and slowest | Median under 1.5 s, slowest under 3 s | Matches unloaded evidence |
| Slow network (Fast 3G throttle) and 4× CPU throttle | Loader reason; usability | Page usable; fail-safe may trigger but content must appear | Fail-safe exists for this case |

Thresholds are proposals from existing unloaded measurements, not accepted targets. Record the device, browser and network for every measurement.

## 7. Security and data protection

**Confirmed (CODE, with backend tests):**

- Access decided from SQL per request; site scoping; company-wide-only Admin; Platform Owner separate (`Security/Access.cs`).
- No self-review, self-activation or self-closure; one person cannot decide two steps (`PermitsController.cs:279`, `:329`).
- Cookies HttpOnly, SameSite Lax, Secure outside Development, 8-hour sliding; security stamp checked every request; lockout after 5 failures (`Security/AuthSetup.cs`).
- Antiforgery on state-changing controllers; rate limits on login, contact, recovery and QR verification.
- CSP with hashed inline scripts, `frame-ancestors 'none'`, nosniff, HSTS and HTTPS redirect outside Development; `no-store` on `/api` (`Security/Hardening.cs`). `HardeningTests` (16) fails if a page gains an unlisted inline script.
- Production errors return a code and trace id only; logs pass a redacting formatter.
- QR: HMAC-SHA256 over the permit id; verification reads the live status each time, so a stopped, expired, closed or cancelled permit is not shown as authorized; forged and deleted ids get the same answer.
- Startup refuses to run outside Development with configuration errors, including `Auth:Mode=local`.
- No secrets in tracked files (scan on 2026-11-09 found only `deploy/safepermit.env.template`).
- No application code path updates or deletes audit rows.

**Unresolved risks:**

- "One live permit per worker per task" is protected by an in-process lock (`PermitsController.cs:44`), not a database constraint. Safe for a single-instance demo only.
- Audit rows are not protected at database level; a database administrator can alter them.
- QR tokens never expire by themselves and cannot be revoked individually; safety rests on the live status check and on keeping `Qr:SigningKey` secret.
- `style-src 'unsafe-inline'` remains in the CSP.
- Tenant isolation is by installation; organization-level isolation inside one database was not audited end to end.
- Commercial, users, reports and policy controllers were read less deeply than permits and auth.
- 26 old throwaway test databases (`SafePermit_T_*`, `SafePermit_Test_*`, created 2026-11-07/08) were on the local SQL Server on 2026-11-09. They are synthetic but should be reviewed and removed by their owner.

**Manual/security verification required before any hosted demo:** independent review or scan of the deployed host, TLS configuration check, cookie flags observed over HTTPS, confirmation that `/docs`, test helpers and developer endpoints are not published, and a check that demo accounts use unique strong passwords. No attack testing was done or is authorized here.

## 8. Demo environment and recovery

**Model 1 — presenter-run local demo (feasible after A1–A4):**

- A new, empty SQL Server database with a demo-only name on the presenter's machine, created from migrations by the existing tooling, then `--seed-reference-data`, `--seed-standard-permit-types`, `--create-first-admin`, `--create-platform-owner`.
- Synthetic accounts and data only, created by a repeatable script through the real APIs (the server test harness already does this for tests). Never `SafePermit_Dev` or a copy of it.
- AI off; Stripe, Zoom and SMTP unconfigured or pointed at local fakes/sinks; `Payments:AllowLiveKeys` off.
- Recovery is "drop the demo database and re-run the script", and each such drop needs explicit approval (see A4). That is acceptable only because the data is disposable; it is not a backup/restore acceptance.
- **Preferred Release A scope (recorded 2026-11-11):** a fresh synthetic database carrying the six existing LEGACY migrations (`InitialCreate` through `AddEmailOutbox`). S4/S5 (`AddInertPtwPolicies`, `AddPtwReadinessFoundation`) remain excluded unless separately approved after a compatibility review. This is a scope recommendation, not authorization to run any migration, and it does not change the rule against installing S4/S5 on Dev.

**Model 2 — hosted demo (not feasible now on the currently proposed infrastructure):** a different isolated architecture would need its own independent approval and acceptance. Any hosted model needs an approved isolated host and SQL instance, trusted TLS, secrets and data-protection key custody, a rehearsed restore, a named operator, and incident instructions. These are exactly the open P1-B/G1 items. Nothing is to be provisioned under this audit.

## 9. Acceptance matrix

Owners are roles; no names have been assigned yet. Class: **Fix** = must fix before Release A; **Verify** = must verify manually; **Disclose** = acceptable with disclosure; **B** = deferred to Release B.

| Item | Status | Existing tests | Manual tests needed | Security / accessibility note | Demo blocker | Class | Priority | Owner | Acceptance evidence |
|---|---|---|---|---|---|---|---|---|---|
| False "stored in this browser" notices (settings, risk command center) | Confirmed in HTML | None for these two | View both pages in server mode, EN and AR | Misleads users about data location | Yes | Fix | P1 | Engineering | Screenshot + regression test |
| Global demonstration disclosure | Missing | None | Read on every workspace and public page, EN/AR, both themes | Must be announced to screen readers and not block content | Yes | Fix | P1 | Engineering + demo owner | Signed wording, screenshots, test |
| Remaining "demo/local/Frontend QA simulation" strings shown in server mode | Reported (27 §28), extent unknown | Partial | Walk each role in EN/AR | Honesty of copy | Yes, where visible | Fix | P1 | Engineering | String inventory with shown/not shown |
| Stale documentation (`AGENTS.md`, `BACKEND-READY.md`, `PRODUCT.md`, README) | Confirmed | `post-s3-documentation` covers part | Read-through | Wrong run instructions | Yes for hand-over | Fix | P1 | Engineering | Updated docs, doc tests pass |
| Reproducible synthetic demo dataset and reset | Missing | Harness creates data for tests only | Run twice from empty | No real personal data | Yes | Fix | P1 | Engineering | Script, run log, account list without passwords |
| Core journeys, five roles, incl. return/reject/stop/resume/report/close | Server | 535 + 191 + 677 + 95 (DOC) | One scripted walkthrough per role on the demo dataset | — | No | Verify | P1 | QA | Signed walkthrough checklist |
| Screen reader, touch, Firefox/Safari, zoom | Not executed | Chromium only | Section 5 plan | No WCAG claim | Unknown until run | Verify | P1 | QA | Completed plan with findings |
| Performance, single user | Not measured | Loader/video tests | Section 6 plan | — | Unknown until run | Verify | P2 | QA | Measurement table |
| Session expiry, refresh, history | Partly automated | Draft recovery, stale version | Section 5 rows | Data loss risk | Unknown | Verify | P2 | QA | Notes per case |
| Checklist NA and risk-score limits | Known, by design today | `WorkflowRules` | Presenter explains | Safety meaning | No | Disclose | P1 | Demo owner | Disclosure text accepted |
| Activation = issue + start; no D3 | Known | Lifecycle tests | — | Safety meaning | No | Disclose | P1 | Demo owner | Disclosure text accepted |
| AI off | Off | 11 AI test files | Confirm status page text | — | No | Disclose | P2 | Demo owner | Screenshot |
| Stripe, Zoom, email fake or unconfigured | Fake-only | Fake gateways | Confirm no real keys in demo config | No real money or mail | No | Disclose | P1 | Engineering | `--check-config` output without secrets |
| Attachments | Missing | None | — | — | No | Disclose | P3 | Demo owner | Listed as unavailable |
| S4/S5 policy and readiness | Inert | Policy/readiness tests | Confirm page says inert/not installed | — | No | Disclose | P3 | Demo owner | Screenshot |
| In-process create lock | Single instance only | Isolation tests | — | Duplicate permits if scaled out | No (single instance) | B | P3 | Engineering | Database constraint design |
| Audit immutability at database level | App-level only | None | — | Tamper risk | No | B | P3 | Engineering | Design + test |
| QR expiry/revocation | Live status only | `PermitQrTests`, p9b | — | Key custody | No | B | P3 | Engineering | Design decision |
| Hosted environment, TLS, restore rehearsal | NO-GO | Recovery mocks only | P1-B/G1 | Exposure of demo | Yes for hosted | B (or separate approval) | — | Infrastructure owner | P1-B acceptance |
| D2, D3, S6, appointments, live providers | Missing | None | HSE decisions | — | No | B | — | HSE advisor | Out of Release A |

## 10. Follow-up tickets, in dependency order

Blocking for a presenter-run Release A:

1. **A1 — Correct false storage and simulation notices in server mode.** Inventory every "browser/demo/local/simulation" string, record which are visible in server mode, fix only those; keep local-mode text for the legacy harness. Small.
2. **A2 — Add the demonstration disclosure.** One shared, bilingual, accessible notice on public and workspace pages, wording approved by the demo owner. No policy or permission change. Small. Depends on wording sign-off.
3. **A3 — Bring `AGENTS.md`, `BACKEND-READY.md`, `PRODUCT.md` and README in line with the server-backed product,** including how to run and the test runner (`tools/test-acceptance.cjs`). Small.
4. **A4 — Synthetic demo dataset and reset script** against an explicitly named disposable database, refusing any other target, reusing existing installer commands and APIs. Medium. Scope: six LEGACY migrations, S4/S5 excluded (section 8). Reset safety requirements:
   - Never operate on `SafePermit_Dev`, and never on any existing database whose identity and disposable status have not been verified first; an unverified or unexpected target is refused, not guessed.
   - No implicit deletion: the script does not drop, truncate or overwrite anything as a side effect of "create" or "seed".
   - Any cleanup or reset (dropping the demo database, removing old test databases, deleting accounts or data) is a separate step that needs its own explicit approval each time.
   - Writing the ticket does not authorize creating, resetting, migrating, backing up or restoring any database.
5. **A5 — Execute the manual acceptance plans** (sections 5 and 6) on the A4 dataset and record results. Medium. Any confirmed defect becomes its own ticket.
6. **A6 — Demo owner sign-off** of scope, disclosures and evidence; freeze the demo commit.

Not blocking Release A: database constraint for live permits, audit immutability, QR expiry, CSP inline styles, cleanup of old test databases, build warnings, everything in class B.

## 11. Limits of this audit

- No test suite, browser session or performance measurement was run in P10-A. Counts are from P9-B.
- The two notice findings come from static HTML and script reading; rendered output was not observed.
- Commercial, reports, users and policy code were reviewed at route and permission level only.
- No HSE professional reviewed any part of this report. Nothing here is a compliance or safety acceptance.
- The GitHub repository was not compared; no remote is configured locally.
