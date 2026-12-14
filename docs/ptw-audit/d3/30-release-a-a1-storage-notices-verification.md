# 30 — Release A Ticket A1: Storage and Simulation Notices — Verification

- **Ticket:** A1 "Correct Storage and Simulation Notices" (defined in report 29).
- **Baseline:** `33e7b19` (documentation-only P10-A commit). Branch `main`, no remote.
- **Date:** 2026-11-11.
- **Scope delivered:** A1 only. A2 (global demo disclosure) and A3–A6 are not implemented.

## 1. Result

In the server-backed application, no signed-in page and no corrected public page now says that server-held
records are kept "in this browser", are "local demo data" or are a "simulation". Each corrected notice
chooses its wording by the existing server-mode cookie (`safepermit_mode=server`), so the legacy local test
mode still shows its original, truthful browser-storage wording. No banner was added and no layout changed:
every correction replaces the text of an element that already existed.

| Check | Result |
|---|---|
| Focused server-mode test (`tests/server/a1-storage-notices.test.cjs`) | 10 of 10 subtests pass |
| Focused local-mode test (`tests/a1-storage-notices-local.test.cjs`) | 2 of 2 pass |
| Full acceptance runner, two rounds, concurrency `1,1` | every group exit 0, both rounds; 0 failed, 0 cancelled, 0 skipped |
| Rendered probe after the change (all role pages, EN and AR) | no false storage or simulation wording remains |

## 2. Inventory of notices and the real storage source

Method: a read-only probe signed in as each synthetic role on a throwaway harness database, opened every
role page and nine public pages in English and Arabic, and recorded every visible text node that mentions
browser storage, demo, simulation, prototype or "not connected". Before the change it recorded 99 rows
(44 distinct visible texts). The source was then searched for the same wording in states the probe cannot
reach (missing-permit messages, confirm dialogs, sidebar search).

### 2.1 Corrected (false in server mode)

| # | Where | Actual source of the data in server mode |
|---|---|---|
| 1 | Dashboard cockpit badge and note, all four roles | `GET /api/permits`, filtered by the server to what the account may see |
| 2 | Dashboard chart empty states (journey, operational pulse, review flow) | same |
| 3 | Role dashboard metrics note | same |
| 4 | Profile: sign-in email note | Server; `changeEmail` is rejected as not available in this version |
| 5 | Profile: password note | `POST /api/auth/change-password` (ASP.NET Identity, SQL Server) |
| 6 | Permit not found — permit details, approval tracking (two places), permit status, Admin review | Server lookup; a missing or unauthorised permit is not returned |
| 7 | Admin settings intro | `GET`/`PUT /api/settings` (SQL Server); no browser copy is kept |
| 8 | Safety risk command center: storage notice, save button, delete confirm, corrective-action notice, workflow help | `/api/safety/*` (SQL Server) |
| 9 | Controlled resume: review heading | Server-recorded HSE review |
| 10 | Session sidebar search: section heading and note | Records already loaded from the server for this account |
| 11 | Admin active permits: activation-check note | Server records |
| 12 | Contact form: saved confirmation | `POST` to the server; appears in `/api/admin/messages` |
| 13 | Pricing: online-collection sentence; request-demo: "after delivery is connected" | Requests are delivered to the server; no payment provider is configured |

### 2.2 Left unchanged because they are true

| Notice | Why it is true |
|---|---|
| Permit wizard draft status ("Saved on this browser only…") and the basic-info draft sentence | The wizard keeps its working copy in browser storage until the final submit. The test confirms that opening the wizard creates no server permit. |
| Notification "Read state saved on this browser." | Read marks are per-browser. |
| Profile picture "too large for browser storage" | The picture is kept in the browser. |
| Home page AI section ("Simulation with predefined scenarios…") and the workflow illustration | No live AI runs; the text says so. This is the A2 area and was not touched. |
| Admin settings second notice ("…fixed system policy in the current frontend…") | Describes fixed thresholds, not storage. |
| Reset-password demo note | Hidden by existing CSS in server mode; visible only in local mode, where it is true. |
| "Request a demonstration" wording on pricing and request-demo | A sales demonstration, not a storage claim. |

## 3. Exact changes

24 source files under `src/SafePermit.Web/wwwroot` (81 insertions, 31 deletions), plus two new test files
and this report. No C#, schema, migration, permission, workflow or safety-rule file was changed.

| File | Server-mode wording (local wording retained in the other branch) |
|---|---|
| `shared/js/cockpit/cockpit-core.js` | Badge "Server records". Note: worker "Your permits, read from the SafePermit server for your signed-in account."; other roles "Permits your account is allowed to see, read from the SafePermit server." Exposes `server` to the charts. |
| `shared/js/cockpit/viz-journey.js`, `viz-operational-pulse.js`, `viz-review-flow.js` | "No permits to show yet." |
| `shared/js/role-dashboard.js` | "Computed from the permits your account can see on the SafePermit server." |
| `shared/js/profile-email.js` | "Changing the sign-in email is not available in this version." |
| `shared/js/profile-password.js` | "Your password is checked and changed on the SafePermit server." |
| `shared/js/permit-state.js`, `worker/approval-tracking/approval-tracking.js` | "No permit with this ID is available to your account." |
| `shared/js/permit-status.js` | "No record for this permit is available to your account. Status, validity, approvals and blockers cannot be verified." |
| `admin/review-permit/review-permit.js` | "The requested permit is not available to your account. No decision can be recorded." |
| `admin/settings/settings.js` | Intro begins "Saved on the SafePermit server." (rest of the sentence unchanged). |
| `safety/risk-command-center/index.html`, `shared/js/safety-suite-ui.js` | Notice (now `id="suite-storage-notice"`): "Safety records on this page are saved on the SafePermit server. No IoT feed is connected, and a recorded item does not authorize work." Button "Save record". Confirm "Delete this record?". Corrective-action and workflow-help sentences reworded without "Demo only". |
| `safety/controlled-resume/index.html`, `resume.js` | Heading (now `id="resumeReviewHeading"`): "HSE review". |
| `shared/js/session-sidebar.js` | Heading "Permits"; note "From the records your account can see. The server checks again when you open one." |
| `admin/active-permits/active-permits.js` | "These checks do not authorize site work. Correct evidence through its existing review workflow." |
| `contact/contact.js` | "Sent to the company administrators." |
| `pricing/index.html`, `request-demo/index.html`, `shared/js/commercial.js` | New `data-commercial-server-en/-ar` attributes, used in server mode: "Invoices are issued through SafePermit. Online card payment is offered only where a hosted payment provider has been set up." / "We will use your site count, team size and needs to prepare the scope of a demonstration and quotation." |
| `shared/locales/en.json`, `shared/locales/ar.json` | 17 new runtime entries each. |

## 4. Before and after, English and Arabic

"Before" is what the probe rendered at `33e7b19`. "After" is what the same probe and the focused test
rendered with the change.

| Page | Before (EN) | After (EN) |
|---|---|---|
| All dashboards | Local demo data | Server records |
| Worker dashboard | Your permits stored in this browser. Server authorization is not connected. | Your permits, read from the SafePermit server for your signed-in account. |
| Supervisor, Safety, Admin dashboards | Shared workspace records stored in this browser, not this account's personal activity. Site and assignment authorization must be enforced by the server. | Permits your account is allowed to see, read from the SafePermit server. |
| Dashboard charts | No permits stored in this browser yet. | No permits to show yet. |
| Profile, email | Local demo: this browser updates the sign-in email immediately. No verification email is sent. | Changing the sign-in email is not available in this version. |
| Profile, password | Local demonstration: password verification is limited to this browser. Production access requires a backend. | Your password is checked and changed on the SafePermit server. |
| Admin settings | Saved in this browser only. Permit rules are fixed (…) | Saved on the SafePermit server. Permit rules are fixed (…) |
| Risk command center | Demo records are stored only in this browser. No real work permits, authorization, IoT feed or employee credentials are validated here. | Safety records on this page are saved on the SafePermit server. No IoT feed is connected, and a recorded item does not authorize work. |
| Controlled resume | HSE review (demo simulation) | HSE review |
| Pricing | Online collection is not connected. Invoices and a hosted payment provider will be enabled through the backend. | Invoices are issued through SafePermit. Online card payment is offered only where a hosted payment provider has been set up. |
| Request demo | …to prepare the scope of a demonstration and quotation after delivery is connected. | …to prepare the scope of a demonstration and quotation. |

| Page | Before (AR) | After (AR) |
|---|---|---|
| All dashboards | بيانات تجريبية محلية | سجلات الخادم |
| Worker dashboard | تصاريحك المحفوظة في هذا المتصفح. لم يتم ربط التحقق من الصلاحيات بالخادم. | تصاريحك كما تُقرأ من خادم SafePermit لحسابك المسجَّل دخوله. |
| Supervisor, Safety, Admin dashboards | سجلات عمل مشتركة محفوظة في هذا المتصفح، وليست نشاطاً شخصياً لهذا الحساب. يجب فرض صلاحيات الموقع والتكليف على الخادم. | التصاريح التي يُسمح لحسابك برؤيتها، مقروءة من خادم SafePermit. |
| Dashboard charts | لا توجد تصاريح مخزنة في هذا المتصفح بعد. | لا توجد تصاريح لعرضها بعد. |
| Profile, email | عرض محلي: يتغير بريد الدخول في هذا المتصفح مباشرة. لا تُرسل رسالة تحقق عبر البريد. | تغيير بريد الدخول غير متاح في هذا الإصدار. |
| Profile, password | عرض تجريبي محلي: التحقق من كلمة المرور محدود بهذا المتصفح. يتطلب الاستخدام الفعلي باك إند. | يتم التحقق من كلمة المرور وتغييرها على خادم SafePermit. |
| Admin settings | تُحفظ في هذا المتصفح فقط. قواعد التصاريح ثابتة (…) | تُحفظ على خادم SafePermit. قواعد التصاريح ثابتة (…) |
| Risk command center | تُحفظ السجلات التجريبية في هذا المتصفح فقط. لا يتم هنا التحقق من تصاريح عمل حقيقية أو تفويض أو بيانات مستشعرات أو هويات موظفين. | تُحفظ سجلات السلامة في هذه الصفحة على خادم SafePermit. لا يوجد ربط ببيانات مستشعرات، ووجود السجل لا يعني السماح ببدء العمل. |
| Controlled resume | مراجعة الصحة والسلامة والبيئة (محاكاة) | مراجعة الصحة والسلامة والبيئة |
| Request demo | بعد ربط الإرسال، تُستخدم معلومات المواقع والفريق والاحتياجات لتحديد نطاق العرض التجريبي وعرض السعر. | تُستخدم معلومات المواقع والفريق والاحتياجات لتحديد نطاق العرض التجريبي وعرض السعر. |

After the change the probe recorded 32 rows (25 distinct visible texts). All of them are in the
"left unchanged" list of section 2.2, or are matches on unrelated words (the Arabic word for "model" on the
Admin PTW readiness page).

## 5. Focused regression tests

`tests/server/a1-storage-notices.test.cjs` — real host, authenticated synthetic sessions, throwaway
`SafePermit_T_*` database through the guarded harness. 10 of 10 pass.

| Required proof | Subtest |
|---|---|
| 1. Admin settings do not claim browser-only persistence | Settings intro in EN and AR, after refresh and switching back; `localStorage` holds no settings copy; `/api/settings` readable |
| 2. Server-backed safety records do not claim it | Command center notice and save button; controlled-resume heading; dashboards, profile panels, missing-permit messages |
| 3. Browser-local draft and preference wording stays truthful | Wizard draft status never claims server storage; opening the wizard creates no server permit; allow-list for draft, read-mark and picture wording |
| 5. Arabic and English accurate | Every assertion above is made in both languages against the locale file |
| 6. No misleading text after init, refresh or language switch | Four per-role sweeps of every role page: English load, switch to Arabic, Arabic refresh, switch back to English |
| Contact and commercial pages | Contact confirmation reaches `/api/admin/messages`; pricing and request-demo carry no "not connected" claim |

`tests/a1-storage-notices-local.test.cjs` — local test-only mode. 2 of 2 pass.

| Required proof | Test |
|---|---|
| 4. Local-mode wording stays correct | Rendered settings, dashboard badge and note, password note, command center notice and button, resume heading and pricing sentence all show the original local wording |
| Both wordings remain in source | Nine files keep the local phrase and the server phrase behind the cookie check; draft and read-mark wording unchanged; every new phrase has an English and an Arabic entry |

## 6. Full regression

Command: `node tools/test-acceptance.cjs --out docs/qa/a1/acceptance-01 --concurrency 1,1`, Release
configuration, no automatic retries. Evidence is in `docs/qa/a1/acceptance-01` (git-ignored, as all of
`docs/qa`).

| Group | Round 1 | Round 2 | P9-B baseline |
|---|---|---|---|
| Frontend | 537 pass, 0 fail, 0 cancelled, 0 skipped | 537 pass, 0 fail, 0 cancelled, 0 skipped | 535 |
| Server and browser | 201 pass, 0 fail, 0 cancelled, 0 skipped | 201 pass, 0 fail, 0 cancelled, 0 skipped | 191 |
| Backend | 677 pass, 0 fail, 0 skipped | 677 pass, 0 fail, 0 skipped | 677 |
| Recovery | 126 pass, 0 fail, 0 skipped | 126 pass, 0 fail, 0 skipped | 126 |
| E2E tasks | 13 of 13 | 13 of 13 | 13 |
| E2E permits | 40 of 40 | 40 of 40 | 40 |
| E2E server mode | 42 of 42 | 42 of 42 | 42 |

The frontend count rose by 2 and the server and browser count by 10. Those are exactly the new A1 tests;
no existing test was changed, removed or skipped.

## 7. Failures and limitations, recorded as they happened

1. **First acceptance start failed before any test ran.** The runner could not create its output folder
   because the parent `docs/qa/a1` did not exist (`ENOENT`). The folder was created and the run restarted;
   the results in section 6 are from that single complete run.
2. **Two focused-test failures during development, both in the new test, both fixed.** One assertion
   expected the basic-info draft sentence to be rendered in server mode; it is not, so the test now asserts
   that the draft status never claims server storage. One language switch raced the page load after sign-in;
   the test now waits for the dashboard before switching.
3. **Verified in source only, not rendered:** the sidebar search heading and note, the Admin
   active-permits activation note, the corrective-action notice, the delete confirm and the workflow help
   sentence. The per-role sweeps would catch the old wording if those elements were visible, but no test
   opens those specific states.
4. **Static HTML fallback text.** The command center notice, resume heading and settings intro still carry
   the local wording in the HTML and are replaced by script at start-up, behind the existing page loader.
   With scripts blocked the local wording would show.
5. **Arabic was written by the assistant** and has not been reviewed by a fluent speaker.
6. **The sweeps cover the four role areas**, not the worker wizard steps beyond basic info, and not every
   public page.
7. **Throwaway databases.** The harness created and dropped its own `SafePermit_T_*` databases. The 26
   older throwaway databases noted during discovery were not touched. `SafePermit_Dev` was never accessed.

## 8. Not done, by instruction

No A2–A6 work. No change to PTW workflow, safety rules, permissions, schemas or migrations. No G1
provisioning, backup, restore or cleanup. No live AI, Zoom, Stripe or email provider. No push or deployment.
