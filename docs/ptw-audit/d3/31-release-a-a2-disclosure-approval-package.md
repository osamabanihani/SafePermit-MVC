# 31 — Release A Ticket A2: Bilingual Demonstration Disclosure — Approval Package

- **Status:** APPROVED by the demo owner on 2026-11-11 ("Approve as proposed"): the wording, the
  activation design and the recommended answer to each decision in section 6. The Arabic still has no
  fluent-speaker review. Implementation and results are in report 32. The text below is the package as
  it was approved; when it was written nothing was implemented and no source file had been changed.
  Later review decisions are in section 8. **The final approved wording, now applied, is in section 9.**
- **Baseline:** `cfefc6d` (A1). Branch `main`, no remote.
- **Date:** 2026-11-11.
- **Gate:** implementation starts only after the demo owner approves the wording (section 1) and the
  activation design (section 2), and answers the decisions in section 6.
- **How this was prepared:** read-only inspection of the source. No host was started, no database was
  touched, and no layout was rendered for this package. Layout statements in section 4 are design intent
  to be proven by the tests in section 5, not observed results.

## 1. Proposed disclosure wording

### 1.1 Every page

| | Text |
|---|---|
| Label (EN) | Demonstration |
| Body (EN) | Demonstration environment for training and evaluation only. All data is synthetic. Nothing here authorizes real work. |
| Label (AR) | عرض تجريبي |
| Body (AR) | بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط. جميع البيانات غير حقيقية. لا شيء هنا يُعدّ تصريحًا بتنفيذ عمل فعلي. |
| Accessible name of the region | "Demonstration notice" / "إشعار العرض التجريبي" |

### 1.2 Additional sentence on public QR verification only

| | Text |
|---|---|
| EN | This verification result comes from a demonstration system. Do not start or resume work based on it. |
| AR | نتيجة التحقق هذه صادرة عن نظام عرض تجريبي. لا تبدأ العمل ولا تستأنفه بناءً عليها. |

### 1.3 Wording notes for the reviewer

- "Synthetic" is rendered as **غير حقيقية** ("not real") because it is plainer than اصطناعية or افتراضية.
  A fluent reviewer should choose between the three.
- **عرض تجريبي** is already the application's Arabic for "demonstration" (pricing and request-demo pages),
  so the notice stays consistent with it.
- "Authorizes real work" is rendered as **تصريحًا بتنفيذ عمل فعلي**, reusing تصريح, the application's word
  for a permit.
- The Arabic was written by the assistant. **It has not been reviewed by a fluent speaker.** The 17 Arabic
  strings added in A1 are in the same position and should go to the same reviewer.

## 2. Activation design

### 2.1 The setting

| Key | Type | Default | Meaning |
|---|---|---|---|
| `Demo:Enabled` | boolean | `false` | Turns the disclosure on. |
| `Demo:ReleaseReference` | string | empty | Identifier of the approved Release A demo configuration (for example the A6 sign-off reference). Required when `Demo:Enabled` is true. |

This follows the pattern the host already uses for AI (`Ai:Enabled` with `Ai:EvaluationReference`).

### 2.2 Rules

1. The setting is read from server configuration once at start-up. It is not stored in the database, so
   no migration is needed.
2. Nothing in the browser can turn it on or off: no cookie, query string, local storage, Admin setting or
   API call.
3. It is independent of `Auth:Mode` and of the `safepermit_mode` cookie. A server-mode host with
   `Demo:Enabled` unset behaves exactly as today.
4. `Demo:Enabled=true` with an empty `Demo:ReleaseReference` is a configuration error. `ConfigurationCheck`
   reports it, and outside Development the host refuses to start, as it does for other configuration
   errors.
5. The host logs one start-up line stating that the demonstration disclosure is active and under which
   reference.
6. When the setting is off, the disclosure middleware is not registered and every response is unchanged.
7. No authorization, PTW lifecycle or safety-policy code is touched.

### 2.3 Delivery mechanism

A small middleware, `UseDemoDisclosure`, registered after the existing workspace page guard and before
`UseDefaultFiles` / `UseStaticFiles` in `Program.cs`:

- Applies to `GET` and `HEAD` requests that resolve to an HTML page under the web root (a path ending in
  `/` that has an `index.html`, or a path ending in `.html`).
- Reads the static file, inserts one stylesheet link in `<head>` and one disclosure fragment immediately
  after the opening `<body>` tag, and sends the page with `Cache-Control: no-store`.
- Skips `/shared/` (the navbar and footer fragments there are fetched and inserted into pages and must not
  receive a second notice), `/assets/`, and everything under `/api`.
- Runs after the workspace guard, so a page that would have been refused is still refused.

Why server-side insertion and not a script:

| Reason | Evidence from the inspection |
|---|---|
| Works when JavaScript fails | The notice is in the HTML the server sends. |
| One implementation, not 73 edits | 73 `index.html` pages plus `home-preview.html`; no shared server layout exists. |
| Covers pages outside the shared script set | `platform-owner/index.html` and `admin/resume-permit/index.html` do not load `i18n.js`; Platform Owner pages use their own chrome scripts. |
| Compatible with the content security policy | `script-src 'self'` forbids inline script; the fragment needs none. A same-origin stylesheet is allowed. |
| Authoritative | The browser cannot remove the server's decision to send it. |

## 3. Affected components and routes

### 3.1 Files the implementation would add or change

| File | Change |
|---|---|
| `src/SafePermit.Web/Security/DemoDisclosure.cs` (new) | Options, middleware, the fragment text in both languages. |
| `src/SafePermit.Web/Program.cs` | Register the middleware when the setting is active; one start-up log line. |
| `src/SafePermit.Web/Security/ConfigurationCheck.cs` | The rule in 2.2 item 4. |
| `src/SafePermit.Web/wwwroot/shared/css/demo-disclosure.css` (new) | Styles for both themes, both directions, print. |
| Tests (new) | Section 5. |
| A1 fallback files | Only if decision D6 is approved; see 3.3. |

No page markup is edited for the disclosure itself.

### 3.2 Routes that receive the notice when the setting is active

| Area | Pages | Shared mechanism found |
|---|---|---|
| Public landing and information | `/`, `/about/`, `/pricing/`, `/request-demo/`, `/contact/`, `/roles/`, `/resources/*` (3), `/archive/classic-home/`, `/home-preview.html` | `#shared-navbar` filled from `shared/components/navbar.html` by `shared.js` |
| Authentication | `/auth/login/`, `/auth/reset-password/` | same navbar host |
| Worker | 12 pages | per-role sidebar markup in each page |
| Supervisor | 9 pages | same |
| Safety Officer | 10 pages | same |
| Company Admin | 16 pages | same |
| Platform Owner | 11 pages including `/platform-owner/login/` | `owner-chrome.js` |
| Public QR verification | `/permit-verify/` | none; a single minimal page |
| Error pages | `/errors/403/`, `/errors/404/` | none |

Not covered, and why: JSON from `/api` (data, not a page); email (no provider is active in Release A); any
error text the host writes directly instead of serving an error page. The last item is to be checked
during implementation.

### 3.3 A1 static fallbacks

A1 left three notices whose HTML still carries local-mode wording until a script replaces it. This
inspection found a fourth of the same kind on the QR page.

| Element | Current static text | Proposed mode-neutral static text |
|---|---|---|
| Command center `#suite-storage-notice` | Demo records are stored only in this browser. No real work permits, authorization, IoT feed or employee credentials are validated here. | No IoT feed is connected, and a recorded item does not authorize work. |
| Controlled resume `#resumeReviewHeading` | HSE review (demo simulation) | HSE review |
| Admin settings intro | Saved in this browser only. Permit rules are fixed (…) | Permit rules are fixed (…) |
| QR page warning (new finding) | DEMO · UNVERIFIED, plus "A production QR verification endpoint must…" | UNVERIFIED; the second paragraph removed from the static page |

In each case the script would then set the full wording for the mode it detects, local or server, so the
A1 local-mode and server-mode tests keep passing with the same assertions. The QR page's current fallback
is already safe in effect (it tells the reader not to work); only the word "DEMO" is inaccurate there.

## 4. Accessibility and visual behaviour

### 4.1 Markup

```html
<aside class="sp-demo-disclosure" role="region" aria-labelledby="sp-demo-disclosure-label" data-i18n-ignore>
  <p lang="en" dir="ltr"><strong id="sp-demo-disclosure-label">Demonstration</strong> …English body…</p>
  <p lang="ar" dir="rtl"><strong>عرض تجريبي</strong> …Arabic body…</p>
</aside>
```

| Requirement | Design |
|---|---|
| Screen readers | A labelled region landmark, first in the document, reachable by landmark navigation. Each paragraph carries its own `lang` and `dir`, so it is pronounced correctly whatever the page language. |
| No focus trapping | The notice contains no link, button or other focusable element. Tab order is unchanged and existing skip links stay the first stop. |
| No repeated interruption | Not a dialog, not an alert, not a live region. Nothing is announced on navigation beyond normal reading order. |
| No obstruction | In normal document flow at the top of the page. It is not fixed or sticky, so it cannot cover a form, button, sidebar or the navbar. |
| Not dismissible | No close control, so there is no state to store and no way to hide it for a session. |
| Language | The paragraph matching the page language is shown; the other is hidden with CSS keyed on `html[lang]`. If the language script has not run, both paragraphs are shown. The exact CSS hook for "script has run" is to be confirmed in implementation. |
| RTL and LTR | Logical properties only (`padding-inline`, `border-inline-start`). |
| Light and dark | Existing theme tokens (`--color-line`, `--color-accent`, surface and text tokens) under the existing `data-theme` attribute. Text contrast target 4.5:1 or better in both themes, to be measured. |
| Responsive | One line on desktop, wraps on tablet and mobile; no horizontal scroll at 320 px width. |
| Motion | None. |
| Print | Stays visible in print, so a printed demo permit carries the notice. The application has no print stylesheet today. |
| Page loader | The existing loader overlay covers the page, including the notice, until the page is ready, as it does for all content. |
| QR verification | The page is short, so the top notice stays in view with the result. The extra sentence in 1.2 is added on that route only. |

### 4.2 Known design risks to prove before acceptance

- Workspace pages have sidebars with fixed or sticky positioning. A new block above `<main>` may shift or
  overlap them at some widths. This needs screenshots at desktop, tablet and mobile for each role.
- Existing tests that depend on the first child of `<body>` could be affected only when the setting is on;
  with it off the pages are byte-identical.

## 5. Acceptance plan

### 5.1 Automated

All on throwaway `SafePermit_T_*` databases through the existing guarded harness, which already accepts
per-host environment settings. Synthetic accounts only.

| Area | Test |
|---|---|
| Disabled by default | Host without the setting: no page contains the notice; responses for a sample of pages are byte-identical to the static files. |
| Enabled | Host with both keys: every page listed in 3.2 contains exactly one notice. |
| Configuration | Enabled without a reference is reported as an error by `ConfigurationCheck` (unit test). |
| Not client-controlled | With the setting off, setting any cookie, query string or local-storage value does not produce the notice. With it on, clearing cookies and storage does not remove it. |
| Independence from server mode | Server-mode host with the setting off shows no notice. |
| Roles | Worker, Supervisor, Safety Officer, Company Admin, Platform Owner: every page of the role, notice present and visible. |
| Access control unchanged | With the setting on, a signed-out request for a workspace page is still redirected, and a wrong-role request is still refused. |
| Public and QR | Public pages, both authentication pages, error pages; QR page with a valid synthetic token and with an invalid one, including the extra sentence. |
| Language | English and Arabic: correct paragraph visible, correct `lang` and `dir`, after load, after a switch and after a refresh. |
| Theme | Light and dark: computed text and background colours meet the contrast target. |
| Viewport | Desktop, tablet and mobile: no horizontal overflow; the notice does not intersect the navbar, sidebar, or the first form control or button of the page. |
| Keyboard and semantics | Region role and accessible name present; no focusable descendant; first Tab stop unchanged from the same page with the setting off. |
| Navigation | Notice present after in-app navigation and browser back and forward. |
| JavaScript failure | Raw HTML fetched without a browser contains the notice in both languages; a browser run with scripts blocked shows both paragraphs. |
| Fragments | `/shared/components/*.html` never contain the notice; no page ends up with two. |
| A1 preservation | Both A1 test files pass unchanged with the setting off and with it on. The false-wording sweep allows only the approved disclosure text. |
| Full regression | P9-A acceptance runner, two rounds, concurrency `1,1`, setting off: counts equal to A1 plus the new tests, zero failures, cancellations or skips. |

### 5.2 Manual

| Check | By whom |
|---|---|
| Arabic wording, including the A1 strings | Fluent Arabic reviewer |
| Screen-reader pass (NVDA on Windows; VoiceOver if a phone is available) in both languages | Tester |
| Visual review of screenshots: each role, public, authentication, QR; both themes; three widths; both directions | Demo owner |
| Printed permit carries the notice | Tester |
| Final wording as rendered | Demo owner sign-off, recorded for A6 |

## 6. Decisions needed from the demo owner

| # | Decision | Recommendation |
|---|---|---|
| D1 | Approve the English wording in 1.1 and 1.2. | Approve or edit. |
| D2 | Approve the Arabic wording after fluent review, including the choice for "synthetic". | Name the reviewer; approve after review. |
| D3 | Approve the setting names and rules in section 2, including "refuse to start when enabled without a reference". | Approve. |
| D4 | Notice position: in page flow at the top (scrolls away on long pages) or pinned to the top of the window. | In page flow. Pinned costs permanent screen height on phones and risks covering controls. |
| D5 | With scripts unavailable, show both languages together. | Yes. |
| D6 | Replace the four static fallbacks in 3.3 with mode-neutral text as part of A2. | Yes; it closes the A1 limitation. |
| D7 | Keep the notice in print. | Yes. |
| D8 | May a host running as Production enable demonstration mode, or should that be refused or warned? | Allow with a logged warning, since a hosted demo would run with production hardening. Hosted demo itself remains NO-GO under report 29. |
| D9 | Should the approved reference be shown in the notice, or kept in the log only? | Log only. |

## 7. Out of scope

No implementation of A2 until approval. No A3–A6. No change to `SafePermit_Dev`, migrations, database
provisioning, permissions, safety policy, operational AI or live providers. No push or deployment.

## 8. Review decisions of 2026-11-11 and candidate final wording

Added after implementation. Sections 1–7 above are kept as they were approved and implemented; this
section records what the demo owner decided next. **Nothing in this section has been applied to the
application.** The implemented wording is still the wording in section 1.

### 8.1 Decisions

| # | Decision |
|---|---|
| R1 | A2 stays uncommitted until the final Arabic wording has had a fluent-speaker review. |
| R2 | The wording in 8.2 is the candidate for that final review. English and Arabic must carry the same meaning. |
| R3 | No separate title for the QR sentence unless an accessibility or design need is demonstrated. None has been, so the QR sentence stays a sentence after the main body, as implemented. |
| R4 | No wording may suggest that an indirect IoT or sensor integration exists. |
| R5 | Defect A2-Q1 (report 34) is corrected separately, in its own change and commit, after A2 is committed. None of its code goes into the A2 working tree. |

### 8.2 Candidate wording for final review

The Arabic is the demo owner's proposal. The English was rewritten to say the same thing (R2).

| Part | English (candidate) | Arabic (candidate) |
|---|---|---|
| Title | Demonstration — not for real work permits | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here is authorization to start or resume real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقّق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence (public QR verification only, after the body, no title) | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

The proposed QR title "نتيجة تحقق من نظام تجريبي" is not used (R3).

Still open for the fluent reviewer:

- Whether each Arabic sentence means what its English sentence means, clause for clause.
- Spelling: the body writes "تحقّق" with shadda and the QR sentence writes "التحقق" without. Choose one.
- "اصطناعية" for "synthetic" (section 1.3 listed the alternatives).
- Length on a phone: the candidate title and body are longer than the implemented ones. Not measured.

### 8.3 What happens after the review

1. The reviewer's final text is recorded here and in report 33.
2. Only then, and with the demo owner's go-ahead, the wording is applied: the six constants in
   `Security/DemoDisclosure.cs` and the same strings in the A2 tests. No markup change is needed, because
   no QR title is added.
3. A2 final verification is repeated (A2 tests and the full acceptance run), report 32 is updated, and A2
   gets its own commit.
4. A2-Q1 follows as a separate change.

## 9. Final approved wording (2026-11-11), applied

The demo owner supplied the final wording below and instructed that it be applied and A2 finalised. It
supersedes the wording in section 1 and the candidate in section 8.2. It is now the wording in
`Security/DemoDisclosure.cs` and the tests. The activation design in section 2 is unchanged.

| Part | English | Arabic |
|---|---|---|
| Title | Demonstration — Not for Real Work Authorization | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

- No separate QR title (decision R3). The markup is as implemented: one title and one line per language.
- Decision R1 ("uncommitted until fluent-speaker review") was lifted by the demo owner's instruction to
  finalise and commit. The wording is the demo owner's own; no independent fluent-speaker review is on
  record (report 33, section 5).
- Verification of this wording is in report 32. Defect A2-Q1 (report 34) remains separate and open.
