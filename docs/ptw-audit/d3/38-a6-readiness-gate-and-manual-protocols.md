# 38 â€” A6 readiness gate and manual check protocols

- **Purpose:** the list of what must be true before the demo owner signs off A6, the decisions already made, and step-by-step protocols for the three manual checks that need a person or a device.
- **Status:** **PREPARED, NOT EXECUTED.** The manual checks below have not been done. Nothing here signs off A6.
- **Date:** 2026-11-20.

## 1. Decisions recorded (demo owner, 2026-11-20)

| # | Decision |
|---|---|
| 1 | D1 fixed and accepted (commit `0bf347c`). |
| 2 | **D4** to be fixed: an empty support email must not block saving unrelated Admin settings; an entered address must still be validated. **Done** (section 3). |
| 3 | **D6** to be fixed: the request-a-demo button reads "Submit demo request"; a successful submission must still reach the Platform Owner inbox. **Done** (section 3). The Arabic for the button was chosen by Claude and needs review (report 37, section 1.2). |
| 4 | **D5:** list the remaining English strings from the Arabic walkthrough and propose Arabic for review, instructions first. **Done as proposals, not applied** (report 37). |
| 5 | **D2 and D3 are deferred**, and their contrast findings stay documented in report 36. |
| 6 | **L1 is accepted** for the small local demonstration dataset. No pagination in this release. |
| 7 | Physical-phone walkthrough with an optical QR scan remains required before A6. See decisions 9 and 10 for the deferred checks. |
| 8 | **Unverified for this Chrome-based local demo and left that way:** Firefox, Safari, and the real eight-hour session lapse. |
| 9 | **Decided 2026-11-20:** keep Windows Narrator off, do **not** install NVDA, defer the screen-reader check for this local demo; G6 is recorded as **Not tested**. |
| 10 | Demo owner accepts the current Arabic wording for this local demo and defers independent review. D5-5 remains a known English string. |
| 11 | Keep `SafePermit_Demo_A4Run1` and `SafePermit_Demo_A4Run2`. Propose `SafePermit_Demo_A6` as the fresh database and ask for approval before creating it; prepare it on rehearsal day so the permits are still valid. |
| 12 | After the fixes and the required manual checks, run **two consecutive acceptance rounds on the final candidate**, report the results and remaining limitations, then stop for A6 sign-off. |

## 2. The gate: what stands between now and A6 sign-off

| # | Item | State |
|---|---|---|
| G1 | D4 fixed and tested | Done |
| G2 | D6 fixed and tested | Done |
| G3 | D5 English strings listed with proposals | Done (report 37, section 2) |
| G4 | Disposition of D5 wording | **Current wording accepted by the demo owner for this local demo.** The two existing lookup fixes remain applied. Remaining proposals are deferred, including D5-5, which displays English on the Arabic risk-assessment page. |
| G5 | Independent fluent review of Arabic demonstration copy (protocol C) | **Deferred; not performed.** The demo owner accepted the current wording for this local demo. The [reviewer brief](39-a6-arabic-reviewer-brief.md) remains available for later review. |
| G6 | Screen-reader check of the key flows (protocol A) | **Not tested.** Deferred by the demo owner on 2026-11-20 for this local demo. Narrator was tried and its speech could not be recorded (section 8.1); Narrator stays off and NVDA is **not** to be installed. Listed as a limitation for A6 |
| G7 | Physical-phone walkthrough with an optical QR scan (protocol B) | **Waiting for a person and a phone.** `adb` is present but no device is attached (section 8.2); the Wi-Fi option is not used and needs your approval |
| G8 | Approval to create `SafePermit_Demo_A6` (section 5) | **Waiting for your approval; to be created on rehearsal day** |
| G9 | Any corrections from G4â€“G7 applied and re-verified | Not started (depends on G4â€“G7) |
| G10 | Two consecutive complete acceptance rounds on the final candidate | **Not run**: it must follow G4â€“G9, because any later code or copy change restarts it |
| G11 | A6 sign-off by the demo owner | **Not started; stopped here** |

## 3. What was fixed in this step

**D4 â€” optional support email.** `Controllers/SettingsController.cs`: the support email is no longer required on the server; blank or whitespace is stored as "none"; an address that is entered must still be a valid email address of at most 100 characters (otherwise `400 INVALID_REQUEST`, "Enter a valid support email address."). `wwwroot/admin/settings/settings.js`: the field is validated only when something was typed. Authorization is unchanged.
Tests: `SettingsApiTests.The_support_email_is_optional_but_an_entered_address_must_still_be_valid` (confirmed to fail without the server change); `tests/server/a6-d4-d6.test.cjs`, first test, in a real browser: a fresh installation saves an unrelated change with the field empty; an invalid address is refused with the message and changes nothing; a valid address saves; clearing it saves as none.

**D6 â€” "Submit demo request".** `wwwroot/request-demo/index.html`: the button reads "Submit demo request" (Arabic "Ø¥Ø±Ø³Ø§Ù„ Ø·Ù„Ø¨ Ø§Ù„Ø¹Ø±Ø¶ Ø§Ù„ØªØ¬Ø±ÙŠØ¨ÙŠ") and the no-script note says "submit this demo request". Test: `tests/server/a6-d4-d6.test.cjs`, second test, in a real browser: the English and Arabic button text, no "preview" wording, a signed-out submission shows "Request received. Reference: â€¦" and the request appears on the Platform Owner Requests page.

## 4. Protocols for the manual checks

Common rules: use the fresh `SafePermit_Demo_A6` database on rehearsal day (section 5); synthetic accounts only (list them with `node tools/demo-setup.cjs accounts --database SafePermit_Demo_A6`; passwords are in the per-user folder and are never written in notes or screenshots); AI, Stripe, Zoom and email stay off; do all three checks inside the same day, because the scenario permits expire about 20 hours after setup. Record the date, build commit, browser and version, and device for every result. A failed step is recorded, not worked around.

### Protocol A â€” screen reader on the key flows (audit section 5)

- **Status: DEFERRED, NOT TESTED (decision of 2026-11-20).** The steps below are kept for a later release. Narrator stays off and NVDA is not to be installed for this demo.
- **Who and what:** a person using a screen reader. The audit names NVDA with Firefox or Chrome.
- **Flows, each in English and then in Arabic (RTL):**
  1. Sign in as the Worker; reach the dashboard.
  2. Worker: open an assignment and complete the four-step wizard (Basic Info, Risk Assessment, Safety Checklist, Review & Submit).
  3. Supervisor: open a pending review and record a decision with a comment.
  4. Safety Officer: read the evidence panel; stop a permit; close the stop case; request and decide a controlled resume.
  5. Admin: approve a permit, then activate it; try closing one with the closure note.
  6. Public: open the QR verification page for an Active and for a Stopped permit.
  7. On every page: the demonstration notice at the top.
- **Pass conditions (audit):** every control has a name; errors are announced; dialogs are announced and keep focus; status changes are announced; the reading order is sensible; the demonstration notice is announced and does not get in the way; Arabic text is read as Arabic.
- **Automated evidence to compare against (it is not a substitute):** no unnamed control in Chrome's accessibility tree on 11 sampled pages; the QR dialog traps focus and Escape returns focus; there is no skip link and the sign-in form is 12 Tab stops from the top (observation O1); contrast findings D2 and D3 are deferred.
- **Record:** a table of flow, step, what was expected to be announced, what was heard, pass or fail, notes. Failures become defects in the same format as report 36.

### Protocol B â€” physical phone with an optical QR scan (audit sections 5 and 6)

- **Who and what:** a person with at least one Android phone; the audit also asks for an iPhone or tablet. The phone must reach the demo host.
- **Choose how the phone reaches the host (your decision; I have not done either):**
  - *Android over USB:* run `adb reverse tcp:5213 tcp:5213` with USB debugging on; the host stays on this computer only, and the phone opens `http://localhost:5213`.
  - *Same Wi-Fi:* start the host so it listens on the computer's local-network address for the duration of the check and allow it in the Windows firewall. This exposes the synthetic demonstration to the local network while it runs (HTTP, synthetic data). Needed for an iPhone. **Needs your approval.**
- **Steps:**
  1. Sign in as the Worker on the phone; open an assignment; walk the wizard to the Review step without submitting; check that every action can be reached by touch, nothing needs hover, and targets are comfortable.
  2. Rotate; zoom in; try Arabic and the dark theme; check that the notice stays above the content and does not hide controls.
  3. **QR:** open an Active permit on a computer using **the same address the phone uses** (so the code points at an address the phone can open), display or print its QR code (A4, normal print quality), and scan it with the phone's own camera app. Expect the public verification page: "Verified by the server â€” AUTHORIZED" with the permit's number and the demonstration sentence.
  4. Scan the QR of a Stopped (and then a Closed) permit: expect "NOT AUTHORIZED" with its status. Scan a damaged or altered copy: expect it not to verify.
  5. Check that the QR dialog on the phone is large and clear enough to scan from another phone.
- **Pass conditions (audit):** all actions reachable; no hover-only control; touch targets usable; the QR dialog readable; scanning opens the verify page and shows the correct live status.
- **Record:** device model, OS and browser versions, network method, a photo of each scan result (no credentials in the photo).

**Current disposition:** protocol C is deferred for this local demo. No independent review took place.

### Protocol C â€” fluent review of the Arabic demonstration copy

- **Who and what:** a fluent Arabic reviewer, ideally with some safety or workplace vocabulary.
- **Material:** [report 37](37-a6-arabic-review-pack.md): the applied copy (the demonstration notice, the request-a-demo button, the 17 server-mode notices) and the D5 proposals. The reviewer should also see the pages in context in the browser, in Arabic (right-to-left), because a table cannot show truncation or order.
- **Output:** the review log at the end of report 37, completed by the reviewer. Claude does not fill it in.

## 5. Proposed fresh demonstration database (approval requested, not given)

| Item | Proposal |
|---|---|
| SQL Server instance | `localhost` (this computer, default instance, Windows authentication) |
| New database name | `SafePermit_Demo_A6` (it must not exist; the tool refuses if it does) |
| Migration target | `AddEmailOutbox`: the six LEGACY migrations; `AddInertPtwPolicies` and `AddPtwReadinessFoundation` (S4/S5) are not applied |
| Operations | `node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_A6 --confirm-create SafePermit_Demo_A6`: apply the six migrations, seed reference data and the six standard permit types, create the first Company Admin and the Platform Owner with the installer commands, then create the synthetic company, four accounts and ten scenario records through the application API; demonstration notice on; AI, Stripe, Zoom and email off |
| Not done | nothing is dropped, truncated or reset; `SafePermit_Dev`, `SafePermit_Demo_A4Run1` and `SafePermit_Demo_A4Run2` are not touched; secrets go to a per-user folder outside the repository |
| When | **on rehearsal day**, shortly before the manual checks, so the Approved, Active and Stopped permits (valid about 20 hours) are still valid |
| After | the database is left in place; cleaning it up would need a separate approval |

**No database has been created and nothing is approved until you say so.**

## 6. After the manual checks

1. Apply any corrections from G4â€“G7 and re-verify them.
2. Fix the **final candidate**: a clean working tree at a named commit. No code or copy change after the acceptance rounds start; if one is needed, the rounds restart.
3. Build Release, then run two consecutive complete rounds with the existing runner, a new evidence folder, file concurrency 1,1, no retries: `node tools/test-acceptance.cjs --out docs/qa/a6/acceptance-01 --concurrency 1,1`. A round is complete only if every group exits 0 and the counts show no failures, cancellations or skips (README, "The acceptance runner"). An interrupted or failed run is recorded as such and repeated.
4. Report the results and the remaining limitations, then stop for A6 sign-off.

## 7. Still unverified for the Chrome-based local demo (by decision)

**Screen-reader behaviour (G6, Not tested, deferred)**; Firefox; Safari; the real eight-hour session lapse (simulated only by removing the cookie and by deactivating the account); real-user load times and slow real networks; text on images and gradients (contrast); the two deferred contrast defects D2 and D3; list sizes above a few dozen permits (limitation L1, no pagination); an independent review of the Arabic until protocol C is done; and anything in reports 35 and 36 marked not done.

## 8. Manual-check preparation done on 2026-11-20 (nothing here is a pass)

### 8.1 Narrator (protocol A), attempted, not usable as evidence

- **What was tried:** Windows Narrator (built in, started with `narrator.exe`) beside a headed Chrome with `--force-renderer-accessibility` on a throwaway host with the demonstration notice on (Arabic sign-in page reached; the Narrator cursor box was visible on screen). Keys were injected with `keybd_event`, then Narrator's "copy last spoken phrase" chord (Narrator key + Ctrl + X, with Insert, with Caps Lock, with Shift added, and with hardware scan codes) was used to read the speech through the clipboard.
- **Result:** the clipboard never received a phrase in any variant, on Chrome and on a small neutral test window with named buttons. **No announcement was recorded, in English or Arabic.** Reasons not established: Narrator may ignore synthetic keystrokes, or the chord needs a physical keyboard. Window focus also returns to the Claude app after every tool call, which made reliable driving of Chrome impractical.
- **What this means:** Claude cannot honestly report what Narrator announces. The check stays **open**. The Arabic voice (Microsoft Hoda, ar-EG) is installed, so a person can run Narrator in Arabic.
- **Decision (2026-11-20): option 3 below: deferred, G6 "Not tested".** Narrator was turned off and no further attempt is made; NVDA is not installed. The other options are kept for a later release. (1) a person runs protocol A with Narrator by ear and fills the table (Narrator: Win+Ctrl+Enter; Insert+arrows to read; the page is `/auth/login/`); (2) you approve installing **NVDA** (a download, nothing installed so far; **not done and not assumed**), which has a speech viewer that logs what is spoken and could let Claude record it; (3) leave it unverified and list it as a limitation. Please choose; I will not install anything until you say so.
- **Unchanged automated evidence (not a substitute):** no unnamed control in Chrome's accessibility tree on 11 sampled pages; the QR dialog traps focus and Escape returns focus; observation O1 (no skip link).

### 8.2 Android phone over USB (protocol B), not possible yet

- `adb` is installed (`C:\Program Files (x86)\Android\android-sdk\platform-tools\adb.exe`); `adb devices` shows **no device attached**. Nothing was exposed on any network; the Wi-Fi option is not used.
- **When a phone is attached** (USB debugging on, authorised): start the host on the loopback address only, run `adb reverse tcp:<port> tcp:<port>` for the demo port, open `http://localhost:<port>` on the phone, and **display the QR code from a computer browser opened at the same `localhost:<port>` address**, because the QR encodes the address of the page it was opened on. Scan it with the phone's camera app. An iPhone or tablet cannot use this method and would need the Wi-Fi option (**needs your approval**, not requested).
- The optical scan and all touch checks remain for a person with the phone.

### 8.3 Arabic review (protocol C), ready for a reviewer

[Report 39](39-a6-arabic-reviewer-brief.md): scope, questions, response template and how the answer will be applied. No reviewer is named; no wording was changed.

### 8.4 Rehearsal-day command for `SafePermit_Demo_A6` (presented, **not run**)

Run only after your approval, on the day of the manual checks:

```
node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_A6 --confirm-create SafePermit_Demo_A6
```

It creates the database and applies the six legacy migrations through `AddEmailOutbox`; it excludes S4/S5; nothing is dropped, truncated or reset; `SafePermit_Dev` and the two A4 demo databases are untouched. **Not approved, not run.**

### 8.5 Housekeeping

The throwaway Narrator host was stopped by force, so its cleanup did not run and its database `SafePermit_E2E_194c5423` (created this session by the existing harness) is still present. Two other test-named databases also exist (`SafePermit_T_4aaf8e1d`, `SafePermit_Test_ede968c4`) whose origin is not recorded here. Nothing was dropped; **approval to drop `SafePermit_E2E_194c5423` is requested**.

### 8.6 Phone QR scan: what is ready and what a person needs to do

Nothing needs to be built; the scenario permits already include Active, Stopped and Closed records. To run protocol B on the day, with an Android phone and a USB cable:

1. Phone: enable Developer options, USB debugging; connect; accept the computer's key. Check `adb devices` lists it as `device` (not `unauthorized`).
2. After the approved creation of `SafePermit_Demo_A6` (section 8.4), start the host on loopback: `node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_A6 --port 5213`. Then `adb reverse tcp:5213 tcp:5213`.
3. Computer: open `http://localhost:5213`, sign in as the Admin or Worker (passwords from `accounts --reveal-passwords`, never written in notes), open an Active permit, show its QR code large on screen (or print A4).
4. Phone camera app: scan. Expected: public page "Verified by the server", AUTHORIZED, permit number, demonstration sentence. Then the Stopped and Closed permits: NOT AUTHORIZED with the status. Then a damaged or altered copy: must not verify.
5. On the phone, also sign in as the Worker and walk the wizard to Review without submitting; try rotation, zoom, Arabic and dark theme.

Result template (to be completed by the person; empty now):

| Item | Expected | Result (pass/fail) | Notes |
|---|---|---|---|
| Device, Android and Chrome versions | recorded | | |
| Scan of Active permit | AUTHORIZED | | |
| Scan of Stopped permit | NOT AUTHORIZED, Stopped | | |
| Scan of Closed permit | NOT AUTHORIZED, Closed | | |
| Altered or damaged code | not verified | | |
| Wizard by touch, rotate, zoom | all actions reachable | | |
| Arabic and dark theme | notice above content | | |

Status: **not run; no phone attached.** An iPhone would need the Wi-Fi method, which is not used without your approval.
