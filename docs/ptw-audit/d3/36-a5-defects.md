# 36 — A5 defects found in the real-browser walkthrough

- **Source:** the A5 walkthrough (report 35), 2026-11-20, build `0ddaac6`, database `SafePermit_Demo_A4Run1`, Google Chrome 157.
- **Scope of this file:** confirmed defects only (D1–D3 from the walkthrough, D4–D6 from the follow-up in report 35, section 9). Observations that are not defects are in report 35, section 7 and at the end of this file. Nothing was fixed in A5; no application code was changed.
- **Evidence:** screenshots are in `docs/qa/a5/screens` (git-ignored); the contrast scan output is `docs/qa/a5/contrast-scan.json`.
- **Method:** text contrast is measured from computed styles (text colour composited over the nearest opaque background) at the time of the scan. WCAG 2.x thresholds: 4.5:1 for normal text, 3:1 for large text. This is an automated measurement, not a conformance audit.

| ID | Summary | Severity | Blocks A6 |
|---|---|---|---|
| D1 | Risk-level text on the Supervisor, Safety and Admin review pages is unreadable in the light theme | High | Was **yes**; **fixed** (section D1, "Fix") |
| D2 | The orange "AI · Advisory" badge and panel eyebrow have very low contrast on light backgrounds | Medium | No. **Deferred** by the demo owner (2026-11-20); the finding stays documented |
| D3 | Muted counters and small badges fall below the contrast minimum | Low | No. **Deferred** by the demo owner (2026-11-20); the finding stays documented |
| D4 | The first save of any Admin setting is rejected until a support email is entered | Low | No. **Fixed** 2026-11-20 |
| D5 | Some interface text stays in English on Arabic pages | Low | No. **Proposals for fluent review** in report 37; two lookup fixes applied separately |
| D6 | The request-a-demo button says "Save preview request" although the request is sent for real | Low | No. **Fixed** 2026-11-20 (the Arabic wording awaits fluent review) |

## D1 — Risk-level pill is unreadable in the light theme (FIXED; blocked A6)

- **Where:** the "RISK LEVEL" pill on the permit review pages: `/supervisor/review-permit/`, `/safety/review-permit/`, `/admin/review-permit/`.
- **Observed:** white text on a pale tinted background.

  | Page | Element | Text | Colour on background | Contrast |
  |---|---|---|---|---|
  | Supervisor review of PTW-1208 | `.review-risk--high` | High | `rgb(255,255,255)` on `rgb(251,232,232)` | **1.18:1** |
  | Safety review of PTW-1208 | `.safety-risk--low` | Low | `rgb(255,255,255)` on `rgb(232,243,237)` | **1.14:1** |
  | Admin review of PTW-1208 | `.admin-risk--low` | Low | `rgb(255,255,255)` on `rgb(232,243,237)` | **1.14:1** |

  In the dark theme the same pill measures 13.68:1 and is readable.
- **Steps to reproduce:** sign in as the demo Supervisor (or Safety Officer, or Admin), keep the light theme, open the review page of any permit that shows a risk level (for example PTW-1208), and read the "Risk level" pill in the dark header panel.
- **Evidence:** `D01-supervisor-risk-level-pill.png`, `D01-safety-risk-pill-low.png`, `D01-admin-risk-pill-low.png`.
- **Why it blocks A6:** the risk level is a decision datum on the pages where reviewers approve, return or reject, and it is effectively invisible in the default light theme. A presenter or an evaluator will see an empty-looking pill. The scan observed only the "High" and "Low" variants (those are the levels the demo data produces); the Medium and Critical variants were not observed and should be checked together with the fix.
- **Root cause:** in each review page's hero panel, a rule for the status boxes (`.review-hero__status > div > strong`, `.safety-review-hero__status strong`, `.admin-review-hero__status strong`) sets `color: white`. It has higher specificity than the pill's own colour (`.review-risk--*`, `.safety-risk--*`, `.admin-risk--*`), so the pill kept its pale tinted background and received white text.
- **Fix (2026-11-20, after the A5 report):** three CSS files only, no HTML, JavaScript or token change: `supervisor/review-permit/review-permit.css`, `safety/review-permit/review-permit.css`, `admin/review-permit/review-permit.css`. A scoped rule per risk level restores the pill's own text colour inside the hero. Light theme uses slightly deeper shades of the status hues (`#276B4B` low, `#8F5017` medium, `#A63F3F` high and critical); the dark theme uses the shared status tokens, as before. The shared tokens were not changed because they give only 3.6:1 to 4.5:1 on these tints and are used across the site (see D3).
- **Verification after the fix (Chrome 157, demo host on `SafePermit_Demo_A4Run1`):** 60 measurements = **48 distinct combinations** (three pages x low, medium, high, critical x English and Arabic x light and dark, using injected pills because the demo data only produces High and Low) **plus 12 real pills** on PTW-1208 (one per page in the four language/theme states; they repeat the injected High and Low values) are all **5.23:1 or better** (an earlier version of this sentence and the commit message called all 60 "combinations"; see report 35, section 9.1) (minimum by level: low 5.61, medium 5.66, high 5.23, critical 5.23). The real pills now read 5.23:1 (High, Supervisor) and 5.61:1 (Low, Safety and Admin) in the light theme, 5.66:1 and 6.33:1 in the dark theme. Screenshots: `D1-fixed-supervisor-review-light.png`, `D1-fixed-safety-review-light.png`, `D1-fixed-admin-review-light.png` and the `-ar-dark` variants; numbers in `docs/qa/a5/d1-after-fix.json`.
- **Tests after the fix:** the complete front-end group, 558 of 558 (0 failed, cancelled or skipped), and the server/browser tests that exercise these pages (`p7-journey`, `p7b-journeys`, `ui-supervisor`, `ui-admin-safety`, `permit-evidence`), 32 of 32. The complete two-round acceptance run was **not** repeated for this three-file CSS change.

## D2 — Orange advisory labels have very low contrast on light backgrounds

- **Where:** the advisory panel on the Admin review page (`/admin/review-permit/`), light theme.
- **Observed:**
  - `.sp-ai-role__badge` "AI · Advisory": `rgb(255,155,81)` on `rgb(255,240,229)`, **1.87:1**.
  - `.sp-ai-role__eyebrow` "Automated final-review checks": `rgb(255,155,81)` on white, **2.09:1**.
- **Evidence:** `D02-admin-ai-advisory-badge.png`.
- **Impact:** these are the labels that tell a reader the panel is advisory and automated. They are hard to read but the panel itself and the page text around it say the same in normal-contrast text. Does not block A6; fix together with D1. The same classes may appear on the other roles' panels; only the Admin page was flagged by the scan.

## D3 — Muted counters and small badges below the minimum

- **Where and observed:**
  - Supervisor dashboard, lane counters (`.spc-num` in `.spf-lane__count`) showing "0": 2.00:1 in the light theme and 2.51:1 in the dark theme (large text: 3:1 required).
  - A numeric badge ("2") on the review pages of all three review roles, light theme: 3.58:1 (4.5:1 required).
  - Worker pages, dark theme: "1 hazard" (`.details-count`) and an information icon, `rgb(255,155,81)` on `rgb(59,77,86)`: 4.22:1 (4.5:1 required).
- **Impact:** low; the values are secondary and the information is repeated elsewhere. Does not block A6.

## D4 — The first save of any Admin setting is blocked until a support email is entered

- **Where:** `/admin/settings/` on an installation that has never saved settings.
- **Observed:** the server returns `supportEmail: null`, so the Support Email field loads empty; the client rule (`admin/settings/settings.js`) requires a valid address, so changing an unrelated setting (default permit validity 8 to 12) and pressing Save is refused with "Enter a valid support email address." and nothing is stored (server value stayed 8). After typing an address the same save worked and the value survived a reload. The static HTML carries a placeholder address, `support@safepermit.com`, that is replaced by the empty server value.
- **Steps to reproduce:** new database, sign in as Admin, open Settings, change "Default permit validity", Save.
- **Evidence:** `AP06-admin-settings-first-save-blocked.png`, `AP06-admin-settings-saved.png` (follow-up folder).
- **Impact:** low; the message is clear and it can be worked around. It will surprise a presenter who only wants to change a rule.
- **Fix (2026-11-20, demo-owner decision):** the support email is optional. `Controllers/SettingsController.cs` no longer requires it: blank or whitespace is stored as none, and an address that is entered must still be a valid email of at most 100 characters (`400 INVALID_REQUEST`, "Enter a valid support email address."). `admin/settings/settings.js` validates the field only when something is typed. Authorization is unchanged.
- **Verification:** new backend test `SettingsApiTests.The_support_email_is_optional_but_an_entered_address_must_still_be_valid` (blank, whitespace and omitted save; invalid, two-@, no-@, leading-@, trailing-@ and over-100-character addresses are refused and change nothing; clearing a saved address works; a worker is still refused), **confirmed to fail without the server change**. New real-browser test `tests/server/a6-d4-d6.test.cjs`: a fresh installation saves an unrelated change with the field empty; "not-an-email" shows the message, marks the field invalid and stores nothing; a valid address saves; clearing it saves as none.
- Tests after the fix (2026-11-20): front-end group 558 of 558; the targeted server/browser files (`ui-owner-commercial`, `commercial-readiness`, `ui-admin-safety`, `a6-d4-d6`, `a2-demo-disclosure`) 31 of 31; backend 704 of 704 (0 failed, cancelled or skipped). The two-round acceptance run is deferred until the release candidate is settled (report 38).

## D5 — Some interface text stays in English on Arabic pages

- **Where and observed:** an automated scan of 13 Arabic pages (the whole lifecycle in Arabic) found 24 distinct English strings still visible. Twelve are synthetic data entered in English (task titles, descriptions, site and area names, hazard text), and one is the key hint "Ctrl K"; none of those is a defect. The other eleven are **interface or server text** that stayed English:
  - the risk-assessment rule text "SafePermit requires the after-control score to be lower than the befor…" (worker wizard, risk step);
  - the raw checklist item keys "isolation", "barricade", "access", "lighting", "emergency", "housekeeping", "toolbox" shown on the Supervisor, Safety and Admin review pages;
  - "Optional" on the Safety and Admin review pages;
  - the Controlled resume page description "Decide whether a stopped permit may go back into the review cycle. Clo…";
  - "Worker reported unsafe conditions", the title the server gives a stop-work case created from the worker's Stop Work form (server-authored text, stored in English).
- **Evidence:** `docs/qa/a5/followup/arabic-leftovers.json`; the Arabic screenshots `AR-*-ar.png`.
- **Impact:** low and cosmetic on a demonstration, but visible to an Arabic-speaking evaluator. It is not a language review; no independent review of the Arabic is on record.
- **Status (2026-11-20):** a wider crawl of every role's pages and of the messages that actions produce, in Arabic, found 167 distinct English strings; 21 rows are interface text. They are listed with proposed Arabic, ordered by what a presenter needs, in [report 37](37-a6-arabic-review-pack.md), section 2. **Nothing there has been applied** except two lookup fixes for Arabic that already existed (recorded in that report); everything else awaits a fluent reviewer.

## D6 — "Save preview request" on the request-a-demo page

- **Where:** `/request-demo/`: the submit button reads "Save preview request" (Arabic "احفظ طلب المعاينة") and the no-script note says "JavaScript is needed to save this preview request. No request has been sent."
- **Observed:** submitting the form (signed out) stores a real request that appears on the Platform Owner's Requests page; the page confirms with "received." The word "preview" suggests a trial or local copy and is the same kind of wording A1 removed elsewhere.
- **Evidence:** `AP08-request-demo-sent.png`, `AP08-owner-requests.png`.
- **Impact:** low.
- **Fix (2026-11-20, demo-owner decision):** `request-demo/index.html`: the button reads "Submit demo request" and the no-script note "JavaScript is needed to submit this demo request. No request has been sent." The Arabic became "إرسال طلب العرض التجريبي" and "يلزم JavaScript لإرسال طلب العرض التجريبي. لم يتم إرسال طلب.", **chosen by Claude and flagged for fluent review** (report 37, section 1.2). The confirmation text was not changed.
- **Verification:** `tests/server/a6-d4-d6.test.cjs`, second test, in a real browser: no "preview request" in the page source; the English button "Submit demo request" and the Arabic button as above; no "preview" on the page; a signed-out submission shows "Request received. Reference: …" and the request appears on the Platform Owner Requests page; no Content-Security-Policy violation.
- Tests after the fix (2026-11-20): front-end group 558 of 558; the targeted server/browser files (`ui-owner-commercial`, `commercial-readiness`, `ui-admin-safety`, `a6-d4-d6`, `a2-demo-disclosure`) 31 of 31; backend 704 of 704 (0 failed, cancelled or skipped). The two-round acceptance run is deferred until the release candidate is settled (report 38).

## Observations from the follow-up (not defects)

- **O5.** With email not configured, as in the demonstration, the sign-in page has no "forgot password" link and no guidance; a user who forgets a password must ask the Admin, who can reset it on the Users page.
- **O6.** The Stop-Work center offers a Delete action on stop-work cases. It asks "Delete this record?" and then refuses: "Safety records are retained for audit and cannot be deleted." The case and the Stopped permit were unchanged, so the safety rule holds, but the button promises something it will never do.
- **L1 (accepted by the demo owner, 2026-11-20, for the small local demonstration dataset; no pagination in this release).** Lists have no paging. At 200 permits the worker list loads in 2.5 to 3.7 s; at 1,000 several pages take 4 to 12 s and the loader's fail-safe fires (report 35, section 9.3). Irrelevant at demonstration size; a limit for anything larger.

## Not confirmed (needs a human or another method)

The scan also flagged text whose computed colour is transparent or that sits on images and gradients, so its contrast could not be judged from styles: the public navigation links (letter-swap animation), the home hero text, and 114 further items on image or gradient backgrounds. These are **not** reported as defects. They need a visual check in both themes by a person.
