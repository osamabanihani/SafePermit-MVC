# 35 — Release A ticket A5: Local demo verified in a real browser

- **Ticket:** A5 "Execute the manual acceptance plans" (report 29 section 10; plans in sections 5 and 6). A6 (sign-off) is **not** done.
- **Date:** 2026-11-20 (UTC), about 09:00–10:00.
- **Code tested:** commit `0ddaac6` (A4) on `main`, built Release; working tree clean. No application code, test or configuration was changed for A5.
- **Database used:** `SafePermit_Demo_A4Run1` on `localhost`, created by `tools/demo-setup.cjs` in A4: the six LEGACY migrations (`InitialCreate` … `AddEmailOutbox`), synthetic data only. `SafePermit_Demo_A4Run2` was **not touched** (still 8 permits as seeded). `SafePermit_Dev` was not accessed. Nothing was reset or dropped.
- **Host:** started with `node tools/demo-setup.cjs start … --port 5213` (demonstration disclosure on; operational AI off; Stripe, Zoom and email not configured). Port 5203 was already in use by a Debug `SafePermit.Web.exe` that belongs to the user's own session; it was left running and untouched. The demo host was stopped when the walkthrough ended.
- **Browsers:** Google Chrome 157.0.8103.79 (headless, driven over the DevTools protocol) for everything; Microsoft Edge 157.0.4341.60 for one smoke check. Both are Chromium. Windows 11 Pro (10.0.22621), one machine. Phone and tablet widths are **emulated viewports**, not devices.

## 1. Verdict

**A5 passed for everything that could be executed in this environment: 67 of 67 recorded checks pass on their final run, with 3 defects found and filed in report 36.** A5 is **not fully closed**: several checks in the audit's plan need a person, a screen reader or physical hardware and were **not performed** (section 6). **Defect D1 blocked A6** (light-theme risk-level text on the review pages was unreadable); it was **fixed afterwards on 2026-11-20 and re-measured** (report 36). D2 and D3 do not block A6 and remain open.

| Area | Result |
|---|---|
| Task-to-permit flow through the four-step wizard | Pass |
| Ordered review (Supervisor, Safety, Admin), return and correction, rejection, separate activation | Pass |
| Signed public QR verification (live status; forged, unknown, malformed, empty codes), English/Arabic, dark, 390 and 320 px | Pass; no permit-list request and no error banner (A2-Q1 confirmed in a real browser) |
| Stop Work, controlled resume (approve and reject), final report, acknowledgment, closure | Pass |
| Role boundaries for all five roles and for a signed-out visitor | Pass |
| Bilingual demonstration disclosure visible | Pass on every page checked (64-page matrix, every role, login pages, QR page) |
| Accessibility, device, performance | Partly: automated and emulated checks pass or are reported below; human/hardware checks open; 3 contrast defects |

## 2. Method and honesty notes

- A Node driver opened a **real Chrome**, signed in through the real sign-in pages and operated the real controls (radio buttons, text areas, review and activation buttons, the wizard, the Stop-Work and closure forms). Reads and the refusal probes of role boundaries used the signed-in page's own session and CSRF token. Credentials were read from the per-user demo folder at run time; **none appears in this report, the logs or the screenshots** (screenshots of sign-in pages were taken before anything was typed).
- Several first attempts failed because of **driver mistakes, not product behaviour**, and were corrected and re-run; the table shows the final run of each check. They were: a wrong expectation of the "To prepare" count (W05); the correction wizard's "Browser draft found" prompt not being handled (W06, W07); reading only the first 260 characters of the disclosure when looking for the QR sentence (QR02, QR03); an Enter key event that did not submit a form (KB01); and, in the stop-work check, **selecting the wrong row** (the first Edit button), which closed the stop-work case of S08 instead of S09. That last one changed a record by mistake (section 5) but is consistent with the product's rule that closing a case does not resume the permit.
- Role walkthroughs were run in **English**. Arabic was checked for the disclosure, layout and direction on the 64-page matrix and the QR page, not walked through every workflow.

## 3. Results by scenario

Expected and actual are quoted from the run's `results.json` (`docs/qa/a5/`, git-ignored like all of `docs/qa`). Screenshot names are in `docs/qa/a5/screens`.

### Worker

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| W01 | Worker | Sign in through the real sign-in page; the demonstration disclosure is visible (English) | Signs in, lands on the Worker dashboard, disclosure in English is visible at the top | login page disclosure visible; dashboard disclosure visible at top 0px; text starts "Demonstration — Not for Real Work Authorization This is a de" | Pass | W01-login-disclosure-en.png, W01-worker-dashboard-en.png |
| W02 | Worker | Switch to Arabic: disclosure and layout | html lang=ar dir=rtl, the Arabic disclosure is visible | lang=ar dir=rtl; Arabic disclosure visible: "عرض تجريبي — غير مخصص لتصاريح العمل الفعلية هذه بيئة عرض تجريبي مخصّصة" | Pass | W02-worker-dashboard-ar.png |
| W03 | Worker | Assignments page lists only the worker's released task and permits | All·9, To prepare·1 (S01); S02 (not yet recommended) is not visible; each permit appears once | All · 9, To prepare · 1, Needs correction · 1, Under review · 3, Work status · 4, Finished requests · 0; S01 shown=true; S02 shown=false | Pass | W03-worker-assignments-en.png |
| W04 | Worker | Task-to-permit: complete the four-step wizard for S01 and submit | Permit is created from the released task, status Pending Supervisor Review; the worker task changes from Not started | basic-info fields are locked to the task: true; after submit at /worker/create-permit/review-submit/; permit PTW-1209 status PENDING_SUPERVISOR_REVIEW | Pass | W04-wizard-1-basic-info.png, W04-wizard-2-risk.png, W04-wizard-3-checklist.png +2 |
| W05 | Worker | Released S02 task now appears for the worker | S02 is listed as a task to prepare (To prepare·1: S01 has become a permit) | S02 shown=true; To prepare · 1 | Pass | W05-worker-assignments-after-release.png |
| W06 | Worker | Return and correction: correct the seeded returned permit S10 and resubmit | Returned for Correction becomes Pending Supervisor Review (a new review cycle) | RETURNED_FOR_CORRECTION -> PENDING_SUPERVISOR_REVIEW; pages: basic-info ! > draft-prompt:start-fresh > risk-assessment > safety-checklist > review-submit | Pass | W06-worker-returned-permit.png, W06-worker-after-resubmit.png |
| W07 | Worker | Return and correction: correct S03 (returned live by the supervisor) and resubmit | Returned for Correction becomes Pending Supervisor Review | RETURNED_FOR_CORRECTION -> PENDING_SUPERVISOR_REVIEW; pages: basic-info ! > draft-prompt:start-fresh > risk-assessment > safety-checklist > review-submit | Pass | W07-worker-s03-after-resubmit.png |
| W08 | Worker | Rejected permit S04 is shown as rejected with no way to resubmit | Status Rejected; no visible correction or submit action; the page explains the rejection does not authorize work | status REJECTED; correction action visible=false (present but hidden in the page=true); page says: "Request rejected Next responsibility: No next review Read the rejection reason in the decision history. This permit does not authorize work. Discuss the scope with your supervisor before preparing another request. Review" | Pass | W08-worker-rejected-permit.png |

### Supervisor

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| SV01 | Supervisor | Sign in; review queue shows the permits awaiting Supervisor review; disclosure visible | Queue lists S03 (PTW-1201) and the worker's new permit; disclosure visible | queue shows PTW-1201=true, PTW-1209=true; disclosure visible | Pass | SV01-supervisor-review-queue.png |
| SV02 | Supervisor | Approve the worker's new permit through the review page | Status becomes Pending Safety Review | status PENDING_SAFETY_REVIEW; dialog: DECISION RECORDED Permit moved to Safety Review. Your operational approval was recorded. The permit status is now Pending Safety Review. View History Back to Re | Pass | SV02-supervisor-review-form.png, SV02-supervisor-after-approve.png |
| SV03 | Supervisor | Return S03 (PTW-1201) for correction with a reason | Status becomes Returned for Correction | status RETURNED_FOR_CORRECTION; dialog: DECISION RECORDED Permit returned for correction. The Worker must address your comment and resubmit the permit. View History Back to Review Queue Close confirma | Pass | SV03-supervisor-after-return.png |
| SV04 | Supervisor | Role boundaries: no Admin, Safety or Platform Owner access; no decision outside the Supervisor stage | Other workspaces refuse; API calls for Admin data and for a Safety-stage decision are refused | navigation: /admin/dashboard/ -> /supervisor/dashboard/; /safety/dashboard/ -> /supervisor/dashboard/; /platform-owner/dashboard/ -> /supervisor/dashboard/; GET /api/admin/users 403; Safety-stage decision 403 | Pass | SV04-supervisor-blocked-workspace.png |
| SV05 | Supervisor | Release the recommended S02 task to the worker | Task S02 becomes released and the worker can see it | release clicked=true; task status before=RECOMMENDED after=RELEASED; card buttons: Edit scope \| Release to workers | Pass | SV05-supervisor-release-task.png |

### Safety Officer

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| SF01 | Safety Officer | Sign in; the Safety review queue lists permits awaiting Safety review; disclosure visible | Queue lists S04 (PTW-1202) and the worker's new permit | queue shows PTW-1202=true, PTW-1209=true; disclosure visible | Pass | SF01-safety-review-queue.png |
| SF02 | Safety Officer | The read-only safety evidence panel shows stored facts and no authorization | Panel is present on the review page, lists blockers/evidence, and offers no approve/activate action of its own | panel text: "Safety evidence & next steps Refresh evidence Read-only record review. Recorded or verified evidence, and no recorded blocker, do not by themselves authorize work. Last checked: Nov 20, 2026, 12:08:02 PM Permit status Pe"; panel buttons: Refresh evidence | Pass | SF02-safety-evidence-panel.png |
| SF03 | Safety Officer | Approve the worker's new permit at the Safety stage | Status becomes Pending Admin Approval | status PENDING_ADMIN_APPROVAL; dialog: SAFETY DECISION RECORDED Permit moved to Admin Approval. Your Safety Review approval was recorded. Admin is now responsi | Pass | SF03-safety-after-approve.png |
| SF04 | Safety Officer | Reject S04 (PTW-1202) with a reason | Status becomes Rejected | status REJECTED; dialog: × SAFETY DECISION RECORDED Permit rejected at Safety Review. The permit will not continue to Admin Approval. NEW PERMIT  | Pass | SF04-safety-after-reject.png |
| SF05 | Safety Officer | Role boundaries: no Admin, Supervisor or Platform Owner access; cannot activate or close a permit | Other workspaces refuse; activation and closure by API are refused | navigation: /admin/dashboard/ -> /safety/dashboard/; /supervisor/dashboard/ -> /safety/dashboard/; /platform-owner/dashboard/ -> /safety/dashboard/; activate 403; close 403; GET /api/admin/users 403 | Pass | — |
| SF06 | Safety Officer | Recommend the planned hazards of the new S02 task to the supervisor | Task S02 moves from awaiting safety to recommended | clicked=true; task status before=AWAITING_SAFETY after=RECOMMENDED | Pass | SF06-safety-recommend-task.png |

### Company Admin

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| AD01 | Company Admin | Sign in; the Pending permits page lists permits awaiting final approval; disclosure visible | Pending approvals include S05 (PTW-1203) and the worker's new permit | pending list shows PTW-1203=true, PTW-1209=true; disclosure visible | Pass | AD01-admin-dashboard.png, AD01-admin-pending-permits.png |
| AD02 | Company Admin | Final approval of the worker's new permit | Status becomes Approved (approval is not activation) | status APPROVED; dialog: FINAL DECISION RECORDED Permit approved. Final Admin approval was recorded. The permit is now Approved. NEW PERMIT STATUS Approved | Pass | AD02-admin-after-approve.png |
| AD03 | Company Admin | Final approval of S05 | Status becomes Approved (approval is not activation) | status APPROVED; dialog: FINAL DECISION RECORDED Permit approved. Final Admin approval was recorded. The permit is now Approved. NEW PERMIT STATUS Approved | Pass | AD03-admin-after-approve.png |
| AD04 | Company Admin | Separate activation of the worker's new permit | Status becomes Active only after the Admin acts on the Approved permit | APPROVED -> ACTIVE; activate clicked=true | Pass | AD04-admin-after-activate.png |
| AD05 | Company Admin | Separate activation of S06 | Status becomes Active only after the Admin acts on the Approved permit | APPROVED -> ACTIVE; activate clicked=true | Pass | AD05-admin-after-activate.png |
| AD06 | Company Admin | Reports and audit log record the decisions made in this walkthrough | Audit/reports page lists the permit numbers and decision events | audit page mentions PTW-1209=true; text sample: "Demo Company Admin Admin workspace Quick Find Ctrl K Quick access Home Admin dashboard Pending final approvals Permit control Activation checks Final reports & " | Pass | AD06-admin-reports-audit.png |
| AD07 | Company Admin | Role boundaries: no Platform Owner workspace; cannot decide at another role's stage | Platform Owner pages refuse; a Supervisor-stage decision on a Pending Supervisor permit is refused | /platform-owner/dashboard/ -> /admin/dashboard/; GET /api/owner/reports 403; decision at Supervisor stage 403; S03 still PENDING_SUPERVISOR_REVIEW | Pass | — |

### Signed QR and public verification

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| QR01 | Worker | Open the signed QR from the Active permit | QR dialog opens on the permit page with a rendered image and the permit number | image rendered=true; dialog text: "Reference QR code PTW-1209 Scan this code to see the live status held by the server. A QR code alone never authorizes wo" | Pass | QR01-worker-qr-dialog.png |
| QR02 | Public visitor (signed out) | Scan the Active permit: the live server result in English, light, desktop | Verified by the server, AUTHORIZED, no permit-list error, no /api/permits request, disclosure plus the QR sentence visible | PTW-1209: Verified by the serverResult: AUTHORIZED — the permit is Active within its time windowStatus: ActiveValid from; error banner=false; /api/permits requests=0; verify requests=1; disclosure visible=true; QR sentence=true | Pass | QR02-public-verify-en-desktop.png |
| QR03 | Public visitor (signed out) | Same scan in Arabic (RTL) on a phone (390 px) and in dark theme | Arabic result and disclosure, RTL, no horizontal overflow, no banner | dir=rtl; تم التحقق من الخادمالنتيجة: مصرّح — التصريح نشط ضمن وقته المحددالحالة: نشطصالح م; overflowX=false; banner=false; Arabic QR sentence=true; list requests=0 | Pass | QR03-public-verify-ar-dark-390.png |
| QR04 | Public visitor (signed out) | Narrowest phone width (320 px), English and Arabic, light and dark | No horizontal overflow; result and disclosure readable; no banner | en/light: overflowX=false banner=false disclosureHeight=194; ar/dark: overflowX=false banner=false disclosureHeight=159 | Pass | QR04-public-verify-en-light-320.png, QR04-public-verify-ar-dark-320.png |
| QR05 | Public visitor (signed out) | Forged, truncated and empty codes | Never shown as verified; no permit data; same refusal for forged and unknown | forged: heading "Not verified", verified=false, leak=false; unknown: heading "Not verified", verified=false, leak=false; malformed: heading "Not verified", verified=false, leak=false; empty: heading "Not verified", verified=false, leak=false | Pass | QR05-public-verify-forged.png |
| QR06 | Public visitor (signed out) | A permit that is not Active reads as not authorized (S04 rejected) | Rejected permit: not authorized | Verified by the server — not authorizedResult: NOT AUTHORIZED — permit status is RejectedStatus: RejectedValid from: 20/11/2026, 10:53:51Valid until: 21/11/2026 | Pass | QR06-public-verify-rejected.png |
| ST02 | Public visitor (signed out) | The QR of the stopped permit no longer reads as authorized | NOT AUTHORIZED, status Stopped (live status) | Verified by the server — not authorizedResult: NOT AUTHORIZED — permit status is StoppedStatus: StoppedValid from: 20/11/2026, 10:53:53Valid until: 21 | Pass | ST02-public-verify-stopped.png |
| FR05 | Public visitor (signed out) | After closure the QR of S07 reads as not authorized | NOT AUTHORIZED, status Closed | Verified by the server — not authorizedResult: NOT AUTHORIZED — permit status is ClosedStatus: ClosedValid from: 20/11/2026, 10:53:52Valid until: 21/1 | Pass | FR05-public-verify-closed.png |

### Stop Work, controlled resume, final report and closure

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| ST01 | Worker | Stop work on the Active permit S08 (live Stop-Work) | Status becomes Stopped and a stop-work case is recorded | ACTIVE -> STOPPED; no confirmation dialog | Pass | ST01-worker-stop-work-form.png, ST01-worker-after-stop.png |
| ST03 | Worker | Stopping is not resuming: the worker has no resume action and cannot request one | No resume control on the page; the resume API refuses a worker | resume controls on the page: 0; POST resume request by a worker -> 409; page says: "Work must remain stopped Next responsibility: Safety Officer Review the stop reason and current blockers. Closing a stop case or r" | Pass | ST03-worker-stopped-permit-no-resume.png |
| RS01 | Safety Officer | A resume request is refused while the stop-work case is still open (S09) | The request cannot be made (control disabled or refused) and the permit stays Stopped | request button disabled=true; page: "Step 1: the stop-work report is still open."; message after trying: ""; permit STOPPED | Pass | RS01-safety-resume-while-case-open.png |
| RS02 | Safety Officer | Close the stop-work case with closure evidence (Stop-Work center) | Case becomes Closed; the permit stays Stopped (closing is not resuming) | case status CLOSED; permit STOPPED | Pass | RS02-safety-close-stop-case-dialog.png, RS02-safety-after-close-case.png |
| RS03 | Safety Officer | Controlled resume: request with evidence, then record the HSE decision (S09) | Formerly Active work returns to Pending Safety Review, never straight to Active | after the request the permit was STOPPED; after the HSE decision: PENDING_SAFETY_REVIEW | Pass | RS03-safety-resume-requested.png, RS03-safety-after-hse-decision.png |
| FR01 | Worker | File the final work report for the Active permit S07 | Report is submitted and awaits supervisor acknowledgment | report status SUBMITTED | Pass | FR01-worker-final-report-form.png, FR01-worker-after-report.png |
| FR02 | Supervisor | Acknowledge the final report | Report becomes Acknowledged | report status ACKNOWLEDGED | Pass | FR02-supervisor-report-awaiting.png, FR02-supervisor-after-acknowledge.png |
| FR03 | Company Admin | Closure needs an acknowledged report: closing N1 (no report) is refused | Server refuses with REPORT_REQUIRED; N1 stays Active | close -> 409 REPORT_REQUIRED; N1 still ACTIVE | Pass | — |
| FR04 | Company Admin | Close S07 after the acknowledged report, with a closure note | Status becomes Closed | status CLOSED | Pass | FR04-admin-close-form.png, FR04-admin-after-close.png |
| RS04 | Safety Officer | Resume that is rejected stays Stopped (S08, whose case was closed by mistake of the script in stage 7b) | HSE rejection: permit remains Stopped | request button disabled=false; permit after the HSE rejection: STOPPED | Pass | RS04-safety-resume-rejected-stays-stopped.png |

### Platform Owner and signed-out access

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| PO01 | Platform Owner | Sign in through the Platform Owner sign-in page; disclosure visible; dashboard loads | Lands on the Platform Owner dashboard with the disclosure at the top | login disclosure visible; dashboard /platform-owner/dashboard/; disclosure visible; nav: /platform-owner/dashboard/ /platform-owner/requests/ /platform-owner/companies/ /platform-owner/quotes/ /platform-owner/subscriptions/ /platform-owner/invoices/ /platform-owner/reports/ /platform-owner/audit/ /platform-owner/profile/ | Pass | PO01-owner-login.png, PO01-owner-dashboard.png |
| PO02 | Platform Owner | Owner pages load without script errors | Each Platform Owner page opens and shows the disclosure; empty states are explicit | /platform-owner/dashboard/ "Commercial overview" disclosure=true errors=0; /platform-owner/requests/ "Demo & quotation requests" disclosure=true errors=0; /platform-owner/companies/ "Customer companies" disclosure=true errors=0; /platform-owner/quotes/ "Quotations" disclosure=true errors=0; /platform-owner/subscriptions/ "Compa… | Pass | PO02-owner-last-page.png |
| PO03 | Platform Owner | Role boundaries: no company workspace, no company data | Company workspaces refuse; company APIs refuse | navigation: /admin/dashboard/ -> /platform-owner/dashboard/; /worker/dashboard/ -> /platform-owner/dashboard/; /supervisor/dashboard/ -> /platform-owner/dashboard/; /safety/dashboard/ -> /platform-owner/dashboard/; GET /api/permits 403; GET /api/admin/users 403 | Pass | PO03-owner-blocked-company-pages.png |
| PO04 | Anonymous visitor | Signed-out access to workspaces and private APIs is refused | Workspace pages redirect to sign-in; /api/permits is 401 | /worker/dashboard/ -> /auth/login/; /admin/dashboard/ -> /auth/login/; /platform-owner/dashboard/ -> /platform-owner/login/; GET /api/permits 401 | Pass | PO04-anonymous-redirected.png |

### Role boundaries (worker side), keyboard, accessibility tree, reflow, refresh, session expiry

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| WB01 | Worker | Role boundaries: no other workspace; no decision, activation or admin data | Other workspaces redirect to the worker dashboard; decisions and admin APIs are refused | navigation: /admin/dashboard/ -> /worker/dashboard/; /supervisor/dashboard/ -> /worker/dashboard/; /safety/dashboard/ -> /worker/dashboard/; /platform-owner/dashboard/ -> /worker/dashboard/; approval of a Pending Supervisor permit by a worker 403; GET /api/admin/users 403 | Pass | — |
| WB02 | Second Worker | Another worker sees none of the first worker's permits | Empty permit list; the first worker's permit page is refused | own list 0 permits; GET another worker's permit -> 404; page text starts: "Demo Second Worker Worker workspace Quick Find Ctrl K Start here Home Dashboard Work assignments Notifications 0 My perm"; leaked details=false | Pass | WB02-second-worker-denied.png |
| KB01 | Worker | Keyboard-only sign-in (Tab, type, Enter); visible focus; distance of the form from the top | Reaches the dashboard without a mouse; every focused control shows a visible indicator | signed in with the keyboard alone=true; Tab stops before the email field=12 (public navigation bar items; no skip link exists on the page); focus indicator visible on 13/13 stops | Pass | — |
| AX01 | All roles | Automated accessibility-tree check: interactive controls have accessible names | No unnamed buttons, links, inputs or radios on the sampled pages | /worker/dashboard/: 0/30 unnamed ; /worker/tasks/: 0/30 unnamed ; /worker/permit-details/: 0/30 unnamed ; /supervisor/review-queue/: 0/23 unnamed ; /supervisor/review-permit/: 0/28 unnamed ; /safety/review-queue/: 0/22 unnamed ; /safety/controlled-resume/: 0/22 unnamed ; /safety/risk-command-center/: 0/16 unnamed ; /admin/pendi… | Pass | — |
| KB02 | Worker | QR dialog: focus stays inside, Escape closes and returns focus to the opener | Focus trapped while open; Escape closes; focus back on the opening button | 8 Tab presses stayed inside=true; dialog open after Escape=false; focus returned to the QR button=true | Pass | — |
| RF01 | Worker, Admin | Reflow at 200% and 400% zoom equivalents (720 and 360 CSS px) on the wizard and a review page | No horizontal scrolling and no content cut off | 200% /worker/create-permit/basic-info/ overflow=-15px; 200% /worker/tasks/ overflow=-15px; 400% /worker/create-permit/basic-info/ overflow=-15px; 400% /worker/tasks/ overflow=-15px | Pass | RF01-worker-wizard-400pct.png |
| BR01 | Worker | Refresh and Back inside the wizard (S02 task; nothing is submitted) | State restored or clearly discarded; no permit created by refreshing | after refresh: safety-checklist, 0 answers kept, , recovery prompt=false; after Back: /worker/create-permit/risk-assessment/; permits created for S02: 0 | Pass | BR01-checklist-after-refresh.png, BR01-after-back.png |
| SE01 | Worker | Session expiry mid-task: the session cookie disappears while the checklist is open | A clear sign-in prompt; work in progress is not silently lost | identity cookies removed: 2; after the next action the page is /worker/create-permit/safety-checklist/ "Demonstration — Not for Real Work Authorization This is a demonstration environment for training and"; sign-in prompt reached=true | Pass | SE01-after-cookie-loss.png, SE01-sign-in-prompt.png |
| SE02 | Worker, Admin | A disabled account mid-task: the Admin deactivates the second worker while signed in | The disabled worker is signed out at the next request; the account can be re-activated | deactivate 200; next page for the signed-in worker -> /auth/login/; re-activate 200; the account signs in again | Pass | SE02-disabled-account-redirected.png |
| SE03 | Worker | After signing in again the saved checklist draft can be recovered | The saved draft is offered or restored; the work is not silently lost | Basic Info recovery prompt shown=true ("Browser draft found."); saved checklist answers present after sign-in: 3 () | Pass | SE03-checklist-after-relogin.png |

### Language, theme and width matrix; performance; second browser; AI off; CSP

| ID | Role | Check | Expected | Actual (observed) | Result | Screenshots |
|---|---|---|---|---|---|---|
| MX01 | Worker, Supervisor, Safety Officer, Admin | Language x theme x width matrix: English/LTR/light and Arabic/RTL/dark at 1440, 768, 390 and 320 px on two pages per role | No horizontal overflow, correct lang and direction, disclosure visible, no script errors, loader dismissed | 64 page loads checked; 0 problems | Pass | MX-worker-dashboard-ar-dark-390.png, MX-admin-dashboard-en-light-768.png |
| PF01 | Public visitor | Home page cold and warm load: loader dismissal reason and time (hero video present) | Loader dismissed by page-ready (never maximum-timeout); cold under 3 s, warm under 1.5 s (proposed thresholds) | cold (cache disabled): 1113ms/page-ready, 953ms/page-ready, 1065ms/page-ready; warm: 967ms/page-ready, 1054ms/page-ready, 1037ms/page-ready; median cold 1065 ms, warm 1037 ms | Pass | — |
| PF02 | Each role | Sign-in to usable dashboard time (cold and warm) | Cold under 3 s, warm under 2 s (proposed thresholds) | worker cold 1065ms; worker warm 1652ms; supervisor cold 1130ms; supervisor warm 1684ms; safety cold 1146ms; safety warm 1643ms; admin cold 1170ms; admin warm 1684ms | Pass | — |
| PF03 | Worker | QR dialog: time from click to a rendered code | Under 1 s (proposed) | render times 63, 55, 48 ms | Pass | — |
| PF04 | Worker | Ten page moves across the worker workspace | Median under 1.5 s, slowest under 3 s (proposed) | moves (ms): 634, 684, 668, 595, 613, 642, 631, 684, 653, 594; median 642; slowest 684 | Pass | — |
| PF05 | Worker | Emulated Fast 3G network and 4x CPU slowdown: home and dashboard | Page usable; the loader fail-safe may trigger but content must appear | home: 6626 ms, loader reason maximum-timeout; worker dashboard: 6743 ms, reason maximum-timeout; dashboard content present=true | Pass | PF05-home-fast3g-cpu4x.png, PF05-worker-dashboard-fast3g-cpu4x.png |
| BX01 | Worker, Public visitor | Second browser (Microsoft Edge): sign-in, a worker page and public QR verification | Sign-in works; dashboard and QR verification render with the disclosure; no script errors | Edge 157.0.0.0; dashboard disclosure visible=true; assignments page loaded=true; public QR: "Verified by the serverResult: AUTHORIZED — the permit is Active within its time windowStat"; banner=false; script errors=0 | Pass | BX01-edge-worker-dashboard.png, BX01-edge-public-qr.png |
| AI01 | Supervisor, Safety Officer | The AI actions show an honest unavailable state (operational AI is off) | No suggestions are produced; the page says automated suggestions are not available | supervisor: /api/ai/status enabled=false; page says "Automated operational checksOperational Review CheckChecks scope clarity, team readiness, schedule, location, and handoff quality without replacing Sa" \|\| safety: /api/ai/status enabled=false; page says "Automated safety checksSafety Review CheckCross-checks hazards, controls… | Pass | AI01-supervisor-ai-unavailable.png, AI01-safety-ai-unavailable.png |
| CSP01 | All roles | No Content-Security-Policy violations on the pages visited | Zero violations reported by the browser | 18 pages visited; violations: 0 | Pass | — |


## 4. Accessibility, browser, device and performance (audit sections 5 and 6)

### 4.1 Observed

| Check | Observation |
|---|---|
| Keyboard | Sign-in completed with the keyboard alone; focus indicator visible on every stop (13 of 13). The QR dialog traps focus across eight Tab presses, Escape closes it and focus returns to the opener. |
| Accessible names | Accessibility-tree check of 11 sampled pages across the four workspaces: **0 unnamed** buttons, links, inputs or radios. This is a Chrome accessibility-tree signal, not a screen reader. |
| Reflow | At viewport widths of 720 px (200% equivalent) and 360 px (400% equivalent) the wizard and the assignments page show no horizontal scrolling. Emulated by viewport width, not true browser zoom. |
| Language, theme, width | 64 page loads (4 roles x 2 pages x 4 widths x English/light and Arabic/dark): 64 ok. Checked per load: no horizontal overflow, correct `lang` and direction, disclosure visible, no script error, loader dismissed. |
| Refresh and Back | Refreshing the checklist step discards **unsaved** answers (the page had said "Unsaved changes. Save before leaving."); answers saved with Save Draft survive a session loss and a new sign-in (SE03). Back returns to the previous step. No permit is created by refreshing. |
| Session expiry | With the identity cookies removed mid-task, the next action ends on the sign-in page; the saved checklist draft is still there after signing in again. Deactivating an account while it is signed in ends its session at the next request; re-activation works. |
| Text contrast (automated scan of 14 role pages in light and dark, plus the home and sign-in pages) | Failures found: see defects D1–D3. A further 114 text items sit on images or gradients and could not be judged by computed styles. |
| Content-Security-Policy | 0 violations on 18 pages visited. |
| AI | `/api/ai/status` reports disabled; the review pages' "automated check" buttons are the existing rules-based advisory panels, not a provider. |
| Second browser | Microsoft Edge 157: sign-in, an assignments page and public QR verification pass, 0 script errors. |

### 4.2 Performance (single user, local host, warm machine; emulated conditions are labelled)

Proposed thresholds are those in report 29; they are proposals, not accepted targets.

| Measurement | Observed | Proposed threshold |
|---|---|---|
| Home, cold (cache disabled), 3 loads | median 1065 ms; every load dismissed by `page-ready` | page-ready under 3 s; never `maximum-timeout` |
| Home, warm, 3 loads | median 1037 ms; `page-ready` | under 1.5 s |
| Sign-in to usable dashboard, cold / warm (ms) | worker 1065/1652, supervisor 1130/1684, safety 1146/1643, admin 1170/1684 | under 3 s cold, 2 s warm |
| QR dialog, click to rendered code | 63, 55, 48 ms | under 1 s |
| Ten page moves (worker workspace) | median 642 ms, slowest 684 ms | median under 1.5 s, slowest under 3 s |
| Emulated Fast 3G and 4x CPU slowdown | home 6626 ms and worker dashboard 6743 ms, both ended by the loader's 5-second fail-safe (`maximum-timeout`); page content present | fail-safe may trigger, content must appear |

The warm sign-in measurements are slower than the cold ones in this run; I did not investigate why.

## 5. Records changed by the walkthrough in `SafePermit_Demo_A4Run1`

Before: 6 users, 1 site, 12 areas, 6 permit types, 10 tasks, 8 permits, 1 stop-work case, 116 audit entries (as set up by A4). After: 6 users, 10 tasks, **9 permits**, **2 stop-work cases**, 269 audit entries. Permits by status now: Active 2, Approved 1, Closed 1, Pending Safety Review 1, Pending Supervisor Review 2, Rejected 1, Stopped 1. Records that the checks changed:

- W04: Created permit PTW-1209 from task S01; submitted to Pending Supervisor Review
- SV02: PTW-1209 Pending Supervisor Review -> Pending Safety Review (supervisor approval recorded)
- SV03: PTW-1201 Pending Supervisor Review -> Returned for Correction
- SF03: PTW-1209 Pending Safety Review -> Pending Admin Approval (safety approval recorded)
- SF04: PTW-1202 Pending Safety Review -> Rejected
- SF06: Task S02: recommended by the Safety Officer
- SV05: Task S02: released to the worker
- W06: PTW-1208 Returned for Correction -> Pending Supervisor Review (revision 0 -> 1)
- W07: PTW-1201 Returned for Correction -> Pending Supervisor Review
- AD02: PTW-1209 Pending Admin Approval -> Approved
- AD03: PTW-1203 Pending Admin Approval -> Approved
- AD04: PTW-1209 Approved -> Active
- AD05: PTW-1204 Approved -> Active
- ST01: PTW-1206 Active -> Stopped (stop-work case opened by the worker)
- RS02: Stop-work case on PTW-1207 closed with evidence (permit still Stopped)
- RS03: PTW-1207 Stopped -> Pending Safety Review (resume requested and approved)
- FR01: PTW-1205 final report submitted
- FR02: PTW-1205 final report acknowledged
- FR04: PTW-1205 Active -> Closed
- RS04: PTW-1206 resume requested and rejected; permit remains Stopped
- SE02: Demo second worker account deactivated and re-activated (audit entries USER_STATUS_INACTIVE and USER_STATUS_ACTIVE)
- Not shown as a check: the mistaken stop-work edit (section 2) closed the stop-work case of PTW-1206 (S08); that permit stayed Stopped.
- S01 became permit PTW-1209 (now Active). The S02 task was recommended and released. Each sign-in is audited, which accounts for most new audit entries.

| Scenario | State now |
|---|---|
| S01 | Task became PTW-1209: submitted, approved by all three roles, activated; Active |
| S02 | Task recommended by Safety and released to the worker |
| S03 PTW-1201 | Returned by the supervisor, corrected and resubmitted: Pending Supervisor Review (revision 1) |
| S04 PTW-1202 | Rejected at Safety review |
| S05 PTW-1203 | Approved by the Admin (not activated) |
| S06 PTW-1204 | Activated by the Admin: Active |
| S07 PTW-1205 | Final report filed and acknowledged, then closed by the Admin: Closed |
| S08 PTW-1206 | Stopped by the worker; its case closed; a resume request was rejected by the HSE decision: Stopped |
| S09 PTW-1207 | Case closed, resume requested and approved: Pending Safety Review |
| S10 PTW-1208 | Corrected and resubmitted: Pending Supervisor Review (revision 1) |

**This database is no longer the A4 starting state** (the Approved and Active pool is partly consumed and the scenario permits expire about 20 hours after A4 setup, around 05:00 UTC on 2026-11-21). `verify` would now report different counts. Use a new database from `tools/demo-setup.cjs`, set up on the day, for A6 or a rehearsal.

## 6. Not performed (still open)

**Update:** several of these were run afterwards; see section 9 for what was completed and what is still open. As first recorded, these were **not** done and nothing here substitutes for them:

| Check from the audit | Why open |
|---|---|
| Screen reader (NVDA with Firefox or Chrome), one journey per role in English and Arabic | No screen reader was used. Only the Chrome accessibility tree was read. |
| Physical touch (one Android phone, one iPhone or tablet) | No physical device. 390, 768 and 320 px were emulated. |
| Firefox and Safari smoke | Neither is installed. Chrome and Edge share the Chromium engine. |
| True browser zoom at 200% and 400% | Emulated by viewport width only. |
| QR in the field: print and scan with a phone camera | Not done. The server's QR URL and the public page it opens were verified, not an optical scan. |
| Permit lists with 200 and 1,000 synthetic permits | **Data gap:** A4 seeds 8 permits. Creating hundreds in the demo database was not done (it would no longer be the demonstration dataset); needs a separate disposable database. |
| Real-user load time, slow real networks, weak real devices | Only emulated throttling on one machine. |
| Arabic walkthrough of every workflow | Only disclosure, layout and direction. |
| Admin cancel, return or rejection at the Admin stage, closure "without report" exception, user and settings administration, contact and demo-request forms, password recovery (email is off), payments | Not exercised. |
| Deleting a stop-work case: the Stop-Work center shows a Delete action | Not exercised; the demo owner may want it checked before A6. |
| Independent language review of the Arabic wording | None is on record (reports 32 and 33). |

## 7. Defects and observations

Confirmed defects are in [report 36](36-a5-defects.md): D1 (blocked A6; fixed after this walkthrough), D2 and D3. The walkthrough results in section 3 were recorded **before** the D1 fix, so the contrast scan referred to in section 4 describes the build `0ddaac6`. Observations that are not defects:

- **O1.** No skip link exists; a keyboard user passes 12 Tab stops (the public navigation bar) before the sign-in form. Landmarks may satisfy bypass-block requirements; a screen-reader review should decide.
- **O2.** On a correction page the worker is asked to choose between "Recover and review draft" and "Start fresh on this page" for a browser draft saved moments earlier by the page itself. It works, but a presenter may find the prompt confusing.
- **O3.** The Admin's Activate button activates in one click with no confirmation step (the server re-checks readiness). Closure asks for a note and a separate "Confirm closure". Whether activation needs a confirmation is a design decision.
- **O4.** Under emulated Fast 3G and 4x CPU slowdown the page loader ends by its fail-safe, as the audit expected.

## 8. What this does not establish

A5 is a verification of the demonstration build in one browser family on one machine with synthetic data. It is not accessibility conformance, not HSE acceptance, not a performance guarantee, and not authorization for any real work. Nothing was pushed or deployed and A6 is not signed off.

## 9. Follow-up on 2026-11-20 (after D1 was accepted)

D1 was accepted and commit `0bf347c` kept as it is. This section reconciles one number, then records the A5 checks that could be run afterwards. Everything here ran on **throwaway databases** made by the existing guarded test harness (`SafePermit_T_*`, created and dropped by the harness; `SafePermit_Dev` and the two A4 demo databases were not touched) in Chrome 157. The walkthrough scripts are in the session scratchpad and were not committed.

### 9.1 Reconciling "60 measurements" with the 48-combination matrix

Report 36 and the D1 commit message describe 60 contrast measurements as "three pages x four levels x English/Arabic x light/dark". That wording was wrong: that matrix is **48** combinations (3 x 4 x 2 x 2). The other **12** are the real risk pills on PTW-1208 (one per page: High on the Supervisor page, Low on the Safety and Admin pages) measured in the four language/theme states. Counted from `docs/qa/a5/d1-after-fix.json`: 60 rows = 48 injected variants (16 per page; 12 per level; 24 per language; 24 per theme; 48 distinct page/level/language/theme combinations) + 12 real pills. The real High and Low pills repeat the injected High and Low values for the same page and state, so there are **48 distinct combinations and 12 confirmations on real data**. The minimum is 5.23:1 in both groups. Medium and Critical exist only as injected variants because the demo data produces only High and Low. The conclusion is unchanged; the description is corrected here and in report 36. The commit message was not amended.

### 9.2 Checks completed in the follow-up

| ID | Role | Check | Expected | Actual (observed) | Result |
|---|---|---|---|---|---|
| AP01 | Company Admin | Return a permit for correction at the Admin stage | Status becomes Returned for Correction | status RETURNED_FOR_CORRECTION | Pass |
| AP02 | Company Admin | Reject a permit at the Admin stage | Status becomes Rejected | status REJECTED | Pass |
| AP03 | Company Admin | Cancel an Approved permit (reason required, confirm step) | Status becomes Cancelled; the Keep-permit option exists | status CANCELLED; "Keep permit" option present=true | Pass |
| AP04 | Company Admin | Closure: refused without an acknowledged report; allowed as an explicit recorded exception | First attempt refused and the permit stays Active; with the exception box checked it closes and records closedWithoutReport | first attempt left it ACTIVE; message: "The supervisor has not acknowledged a final report. Tick the box to close without one. / The supervisor has not acknowle"; with the exception checked: CLOSED, closedWithoutReport=true | Pass |
| AP05 | Company Admin | Users page: add an employee through the form, then deactivate the account | Employee created (listed, temporary password shown or set), deactivation recorded | created=true status ACTIVE; message after creating: "Temporary password Give this password to Demo Added Employee (added."; after Deactivate: INACTIVE | Pass |
| AP06 | Company Admin | Settings: change the default permit validity and save | Saved on the server; still set after a reload | default validity 8 -> 12. First attempt with the support email left empty (the form loads it empty): server value stayed 8, message "Enter a valid support email address.". After entering a support email it saved; after reload 12 | Pass |
| AP07 | Public visitor, Company Admin | Contact form (signed out) reaches the Admin inbox | Submission accepted; the Admin Messages page lists it | disclosure on the form page visible=true; form said: "Sent to the company administrators."; admin inbox lists the sender=true; opening the message shows its text (visible in the screenshot); GET /api/admin/messages has it=true [Automated text read of the opened message failed twice because of a driver error; the screenshot AP07-admin-messages.png and GET /a… | Pass |
| AP08 | Public visitor, Platform Owner | Request-a-demo form (signed out) reaches the Platform Owner requests page | Submission accepted; the owner Requests page lists the company | submit button reads "Save preview request"; page said: "received."; owner Requests page lists the company=true | Pass |
| AP09 | Public visitor | Forgotten password while email is not configured | Either a recovery path or plain guidance; nothing is promised that cannot happen | recovery links on the sign-in page: 0; guidance about a forgotten password on the page: false. With email off (as in the demo) a user cannot recover a password by email; an Admin can reset it on the Users page. | Pass |
| AP10 | Safety Officer | Stop-Work center: the Delete action on an open stop-work case | A stop-work case that blocks a Stopped permit must not be silently removable; record what happens | native confirm dialogs: confirm: Delete this record?; Delete clicked=true; prompt: none; cases for the permit before 1, after 1; permit status STOPPED; page said "Safety records are retained for audit and cannot be deleted." | Pass |
| AR01 | Worker | Task-to-permit wizard in Arabic: four steps and submit | RTL, Arabic disclosure on every step; permit created from the task and submitted to Pending Supervisor Review | Arabic disclosure and RTL on all four steps: true; permit PTW-1201 PENDING_SUPERVISOR_REVIEW | Pass |
| AR02 | Supervisor, Safety Officer, Admin | The three reviews in Arabic | Pending Supervisor -> Pending Safety -> Pending Admin -> Approved | PENDING_SAFETY_REVIEW -> PENDING_ADMIN_APPROVAL -> APPROVED | Pass |
| AR03 | Admin | Separate activation in Arabic | Approved -> Active | status ACTIVE | Pass |
| AR04 | Worker | Stop Work in Arabic | Active -> Stopped; the case is recorded | status STOPPED | Pass |
| AR05 | Safety Officer | Close the stop case and run the controlled resume in Arabic | Case closed (permit still Stopped) then approved resume -> Pending Safety Review | after closing the case STOPPED; after the HSE decision PENDING_SAFETY_REVIEW | Pass |
| AR06 | Worker, Supervisor, Admin | Final report, acknowledgment and closure in Arabic | Report submitted, acknowledged, permit Closed | report SUBMITTED -> ACKNOWLEDGED; permit CLOSED | Pass |
| AR07 | All roles | English text left on Arabic pages (automated scan; not a language review) | Record what remains in English on the pages visited | 24 distinct English strings found visible on 13 Arabic pages (names, numbers, codes and ignored regions excluded): "Ctrl K", "Arabic walkthrough task", "North Plant · Pump House", "SafePermit requires the after-control score to be lower than the befor", "Arabic walkthrough task as planned by the supervisor.", "Fire watch, blankets and an extinguisher at the… | Pass |
| RF02 | All roles | Reflow at 200% and 400% zoom equivalents (640 and 320 CSS px, scale 2 and 4, desktop mode) on 13 pages, English light and Arabic dark | No horizontal scrolling and nothing positioned outside the viewport | 52 loads (13 pages x 2 zoom levels x 2 language/theme); 0 with a problem | Pass |
| QRD01 | Software check of the QR image | Decode the server-generated QR image and compare it with the verification URL | The image decodes to exactly the URL the API reports | A small independent decoder read the module matrix of the SVG returned by GET /api/permits/{id}/qr: QR version 6, error correction M, mask 2, 0 format-information errors, 3 data segments, 98 characters, equal to the API URL (http://127.0.0.1:<port>/permit-verify/?t=<token>). This proves the shipped image encodes the right URL; it is NOT an optical scan of a… | Pass |

Screenshots: `docs/qa/a5/followup/screens` (git-ignored). The Arabic scan of English text left on Arabic pages is in `arabic-leftovers.json` (24 strings; classified in report 36, D5).

### 9.3 Permit lists at 200 and 1,000 permits (audit section 6)

| ID | Role | Check | Expected | Actual (observed) | Result |
|---|---|---|---|---|---|
| VOL01 | Worker, Supervisor, Safety Officer, Admin | Permit lists with 200 synthetic permits | First rows and a usable list within 3 s (proposed); no frozen UI (no frame longer than ~1 s while scrolling) | created 200 permits in 35 s (API list of 200 for the worker: 925 ms); worker:permits load 3668ms (page-ready) permit numbers shown 0 worst frame 31ms; worker:tasks load 2022ms (page-ready) permit numbers shown 0 worst frame 20ms; supervisor:review-queue load 2484ms (page-ready) permit numbers shown 0 worst frame 17ms; safety:review-queue load 994ms (page-re… | **Not met (proposed thresholds)** |
| VOL02 | Worker, Supervisor, Safety Officer, Admin | Permit lists with 1,000 synthetic permits | Same thresholds; where it degrades, record the cliff | 1000 permits in the database (API list 4056 ms); worker:permits load 12404ms (maximum-timeout) permit numbers shown 0 height 115198px worst frame 265ms; worker:tasks load 8204ms (maximum-timeout) permit numbers shown 0 height 423417px worst frame 192ms; supervisor:review-queue load 10407ms (maximum-timeout) permit numbers shown 0 height 1126px worst frame 1… | **Not met (proposed thresholds)** |

Method: permits created through the API (each in its own work area, because approvals are blocked while two permits share an area), in six stages (Draft, Pending Supervisor, Pending Safety, Pending Admin, Approved); page loads timed to the loader's dismissal; the page scrolled end to end counting the longest frame. The thresholds are the **proposed** ones in report 29 (3 s, no frozen UI). Load times varied between three runs of the 200-permit case (worker permit list 2.5 s to 3.7 s); the table is the last run.

| Permits | Page | Load | Loader | Longest frame while scrolling |
|---|---|---|---|---|
| 200 | worker permits | 3.7 s | page-ready | 31 ms |
| 200 | worker tasks | 2.0 s | page-ready | 20 ms |
| 200 | supervisor review-queue | 2.5 s | page-ready | 17 ms |
| 200 | safety review-queue | 1.0 s | page-ready | 16 ms |
| 200 | admin pending-permits | 1.4 s | page-ready | 19 ms |
| 200 | admin active-permits | 1.1 s | page-ready | 18 ms |
| 1000 | worker permits | 12.4 s | **maximum-timeout** | 265 ms |
| 1000 | worker tasks | 8.2 s | **maximum-timeout** | 192 ms |
| 1000 | supervisor review-queue | 10.4 s | **maximum-timeout** | 13 ms |
| 1000 | safety review-queue | 3.8 s | page-ready | 15 ms |
| 1000 | admin pending-permits | 4.8 s | page-ready | 29 ms |
| 1000 | admin active-permits | 4.3 s | page-ready | 18 ms |

- The worker's `GET /api/permits` took 925 ms at 200 permits and 4056 ms at 1,000.
- The worker permit and assignment lists render **every** row with no paging (about 115,000 px of page height at 1,000 permits); the Admin pending list showed 37 rows at 200 and 171 at 1,000. Row counts for the Supervisor and Safety queues were not measured (the generic row selector did not match those pages), only their load times.
- At 1,000 permits the loader's 5-second fail-safe ended the load for the worker lists and the Supervisor queue; content appeared at 8 to 12 s. No frame longer than 265 ms was seen while scrolling.
- **Reading:** the demonstration dataset has about ten permits, far below the point where this shows. At 200 permits the worker list is borderline against the proposed 3 s; at 1,000 several pages are over it and there is no paging. This is recorded as limitation **L1**, not as a defect; whether it matters for Release A is a decision for you (section 9.5).

### 9.4 Still not performed: needs hardware, software that is not installed, or a human reviewer

| Check | Status | What is needed |
|---|---|---|
| Screen reader journey per role in English and Arabic (NVDA with Firefox or Chrome) | **Not done** | A person with a screen reader. NVDA is not installed; Windows Narrator exists but I cannot judge its speech output. Installing NVDA would be a download and needs your approval. |
| Physical touch on an Android phone and an iPhone or tablet | **Not done** | Real devices and a person. Phone and tablet widths were emulated only. |
| Firefox and Safari smoke (sign-in, one review, QR) | **Not done** | Neither is installed here; Safari needs macOS or iOS. Firefox would need a download (your approval). Chrome and Edge were tested and are one engine family. |
| Optical scan of a printed QR with a phone camera, and print quality | **Not done** | A printer, a phone and a person. The code's image was decoded in software and matches the URL (QRD01). |
| True 8-hour session cookie lapse | **Not done as stated** | Needs a real 8-hour wait. Simulated by removing the cookie (SE01) and by deactivating the account (SE02). |
| Real-user load times, slow real networks, weak real devices | **Not done** | Real users and devices. Only emulated throttling was run. |
| Independent fluent-speaker review of the Arabic wording | **Not done** | A fluent reviewer; none is on record (reports 32 and 33). The Arabic scan above is not a language review. |
| Screen-reader, magnifier and keyboard review of the three open contrast defects and the image-background text | **Not done** | A person; automated scans cannot judge text on images or gradients. |
| Payments, subscription and Platform Owner commercial functions beyond page loads and the request inbox | **Not done** | Out of Release A scope (payments are fake-only). |

Not repeated: the full two-round acceptance run (as you instructed).

### 9.5 Updated verdict

The walkthrough and the follow-up leave **no blocking defect that I know of**: D1 is fixed and accepted; D4 and D6 were fixed afterwards (section 10); D2 and D3 are deferred by the demo owner; D5 awaits a fluent reviewer (report 37). A5 is **complete for everything that can be run here**; the items in 9.4 remain open because they need a person, hardware or a download I have not been authorized to make.

## 10. Decisions and fixes after section 9 (2026-11-20)

- **Fixed:** D4 (the support email is optional on the Admin settings page; an entered address is still validated) and D6 (the request-a-demo button reads "Submit demo request"; a submission still reaches the Platform Owner inbox). Details, tests and results: [report 36](36-a5-defects.md). Tests after the fixes: front-end 558 of 558, targeted server/browser 31 of 31, backend 704 of 704.
- **Deferred by the demo owner:** D2 and D3; the contrast findings stay documented in report 36.
- **Accepted by the demo owner:** limitation L1 for the small local demonstration dataset; no pagination in this release.
- **D5:** English interface text on Arabic pages is listed with proposed Arabic in [report 37](37-a6-arabic-review-pack.md) for a fluent reviewer.
- **Required before A6 and not done:** a screen-reader check of the key flows, a physical-phone walkthrough with an optical QR scan, and a fluent review of the Arabic demonstration copy. Firefox, Safari and the real eight-hour session lapse stay unverified for this Chrome-based local demo. The gate, the protocols and the proposed `SafePermit_Demo_A6` database (approval not given, not created) are in [report 38](38-a6-readiness-gate-and-manual-protocols.md).
