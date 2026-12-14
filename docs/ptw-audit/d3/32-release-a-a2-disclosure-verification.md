# 32 — Release A Ticket A2: Bilingual Demonstration Disclosure — Verification

- **Ticket:** A2 "Bilingual Demonstration Disclosure" (defined in report 29; approval package in report 31).
- **Baseline:** `cfefc6d` (A1). Branch `main`, no remote.
- **Report date:** 2026-11-15. It replaces the 2026-11-11 version of this report, which described results
  obtained with the original wording (report 31 section 1). Every result below was obtained with the
  final applied wording.
- **State:** implemented and verified; committed locally as the A2 commit that contains this report.
  Not pushed, not deployed. A2-Q1 (report 34) and A3–A6 are not implemented.

**Approval history, in order**

1. 2026-11-11: the demo owner replied "Approve as proposed" to package 31 (wording in its section 1,
   activation design, decisions D1–D9).
2. 2026-11-11: provisional technical acceptance; A2 held uncommitted pending Arabic review (report 31
   section 8, decision R1; report 33 sections 0–4).
3. 2026-11-11: the demo owner supplied the final wording in both languages and instructed that it be
   applied and A2 finalised and committed (report 31 section 9; report 33 section 5). This lifted R1.

**Language review.** The notice wording and the Arabic safety-centre sentence are the demo owner's own
text, applied verbatim. The corrections to eight of the 17 A1 Arabic entries were chosen by Claude (an AI
model). **No independent fluent-speaker or professional-translator review is on record** (report 33
section 5).

## 1. Final applied wording

In `src/SafePermit.Web/Security/DemoDisclosure.cs`, and asserted character-for-character by the tests.

| Part | English | Arabic |
|---|---|---|
| Title | Demonstration — Not for Real Work Authorization | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence (QR verification page only, after the body, no separate title) | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

Safety-centre static sentence: English unchanged, "No IoT feed is connected, and a recorded item does not
authorize work."; Arabic now "لا توجد تغذية بيانات متصلة من أجهزة إنترنت الأشياء (IoT)، ولا يُعدّ أي سجل
إذنًا بتنفيذ العمل." The 17 A1 entries as applied are listed in report 33 section 5.3. The application was
compared with report 33 section 5 on 2026-11-14: the six constants, the safety sentence (both occurrences)
and all 17 entries match.

## 2. Result

With `Demo:Enabled=true` and a `Demo:ReleaseReference`, the server places one bilingual notice at the top
of every HTML page it serves: all role workspaces, the Platform Owner workspace, public and sign-in pages,
error pages and public QR verification. With the setting absent or false (the default) the notice code is
not registered and pages are served byte-for-byte as before. Nothing a browser sends can turn it on.

### 2.1 Targeted checks (2026-11-14, final wording)

| Check | Result |
|---|---|
| Release build | 0 errors |
| Unit tests (`DemoDisclosureTests.cs`) | 26 of 26 |
| Local-mode run (`tests/a2-static-fallbacks.test.cjs` with the A1 local-mode file) | 4 of 4, of which 2 are A2 |
| Server/browser run (A1 storage notices, A2 demo on with 13 subtests, A2 demo off with start-up refusal, password recovery) | 30 of 30; 0 failed, 0 cancelled, 0 skipped |

### 2.2 Full acceptance, two rounds (`docs/qa/a2/acceptance-04`)

Existing P9-A runner, `node tools/test-acceptance.cjs --out docs/qa/a2/acceptance-04 --concurrency 1,1`,
Release configuration, 0 automatic retries. Started 2026-11-14 21:04:04 UTC, last group finished about
22:43 UTC. Runner exit code 0. Counts read from `results.json` and the group logs, not carried over from
earlier reports.

| Group | Round 1 | Round 2 | Exit codes |
|---|---|---|---|
| Frontend (`tests/*.test.cjs`) | 539 tests, 539 pass, 0 fail, 0 cancelled, 0 skipped | same | 0 / 0 |
| Server and browser (`tests/server/*.test.cjs`) | 216 tests, 216 pass, 0 fail, 0 cancelled, 0 skipped | same | 0 / 0 |
| Backend (`SafePermit.Web.Tests`) | 703 passed, 0 failed, 0 skipped | same | 0 / 0 |
| Recovery (`SafePermit.Recovery.Tests`) | 126 passed, 0 failed, 0 skipped | same | 0 / 0 |
| E2E tasks | 13 of 13 checks | same | 0 / 0 |
| E2E permits | 40 of 40 checks | same | 0 / 0 |
| E2E server mode | 42 of 42 checks | same | 0 / 0 |

A1 baseline for comparison: 537 / 201 / 677 / 126 / 13 / 40 / 42. The newest source file is dated
2026-11-11 12:02 UTC, the Release assemblies 12:03 UTC, and the newest test file 2026-11-14 20:50 UTC, all
before the run started, so the run covers the committed state. The backend and recovery groups run with
`--no-build` against those assemblies.

## 3. Run history

Recorded because it happened. Evidence for every run is kept under `docs/qa/a2` (git-ignored).

| Run | Wording | Outcome |
|---|---|---|
| `acceptance-01` | original | **Failed.** Frontend 534 of 539, runner stopped. Five existing QR tests in `tests/v12_9_7-safety-regression.test.cjs` failed because my change to `permit-verify.js` called `document.querySelector` and `Element.before`, which those tests' stand-in document lacks. The script now checks for both first. The tests were not edited. |
| `acceptance-02` | original | Green, both rounds. Superseded: the wording changed afterwards. |
| `acceptance-03` | final | **Incomplete.** Runner exit 4. Round 1 frontend 539 of 539; in round 1 server/browser, 12 files passed and then `password-recovery.test.cjs` reported "test timed out after 600000ms" with a recorded duration of about 5 hours. A machine pause is suspected but not proven. That test passes on its own in 27 seconds and passed in both rounds of `acceptance-04`. No timeout limit was changed. |
| `acceptance-04` | final | Green, both rounds (section 2.2). |

The interrupted `acceptance-03` run left its lock file behind, so the first attempt to start
`acceptance-04` was refused ("Acceptance lock unavailable (EEXIST)") and ran nothing. The lock's owner
process no longer existed (its process number had been reused by an unrelated program) and no acceptance
or test-host process was running. The lock was moved, not deleted, to
`docs/qa/a2/acceptance-03/stale-acceptance-lock.json`.

Other corrections made on the way, none open:

1. First server run of the notice, 12 of 15: the public navigation bar covered the notice (the bar's host
   is now the sticky element when the notice is present); error pages centred the notice mid-screen (grid
   row, using CSS `:has()`); the label was upper-cased by CSS and read as "DEMONSTRATION" (transform
   removed).
2. The Arabic line was right-aligned on desktop while the English was centred; both are centred.
3. New overlap check, first run 23 of 25: it flagged the home page's factory image on `/` and
   `/home-preview.html`. Screenshots showed the notice clear; the image is clipped by its
   `overflow: hidden` container and sits behind the page. The measurement was corrected to clip each
   element's rectangle by its overflow-clipping ancestors. The assertion itself was not loosened.

## 4. What was implemented

Exact files in the A2 commit.

| File | Change |
|---|---|
| `src/SafePermit.Web/Security/DemoDisclosure.cs` (new) | Settings reader, the wording as constants, the notice markup, the page middleware |
| `src/SafePermit.Web/Program.cs` | Reads the setting at start-up; refuses to start on a bad setting; registers the middleware only when on; logs a warning with the release reference |
| `src/SafePermit.Web/Security/ConfigurationCheck.cs` | Same rules in the configuration check; warning when on in Production |
| `src/SafePermit.Web/wwwroot/shared/css/demo-disclosure.css` (new) | Notice appearance: dark theme, narrow widths, sticky-bar and error-page rules, print |
| `src/SafePermit.Web/wwwroot/safety/risk-command-center/index.html` | Mode-neutral static sentence |
| `src/SafePermit.Web/wwwroot/safety/controlled-resume/index.html`, `resume.js` | Mode-neutral static label; local mode restores "(demo simulation)" |
| `src/SafePermit.Web/wwwroot/admin/settings/index.html`, `settings.js` | Mode-neutral static intro; script sets the sentence for its mode |
| `src/SafePermit.Web/wwwroot/permit-verify/index.html`, `permit-verify.js` | Static "UNVERIFIED"; local mode restores its demo wording, guarded for documents without `querySelector` |
| `src/SafePermit.Web/wwwroot/shared/js/safety-suite-ui.js` | Uses the neutral sentence key |
| `src/SafePermit.Web/wwwroot/shared/locales/en.json` | Settings intro key now holds the mode-neutral sentence; the local-mode sentence and the neutral safety sentence added as keys. The Arabic corrections changed no English |
| `src/SafePermit.Web/wwwroot/shared/locales/ar.json` | New neutral keys; safety sentence; eight A1 corrections (report 33 section 5.3) |
| `tests/SafePermit.Web.Tests/DemoDisclosureTests.cs` (new) | 26 unit cases |
| `tests/server/a2-demo-disclosure.test.cjs` (new) | Demo on, demo off, start-up refusal, against real hosts and a real browser |
| `tests/a2-static-fallbacks.test.cjs` (new) | Static fallbacks and local-mode wording |
| `docs/ptw-audit/d3/31`, `32`, `33`, `34` (new) | Approval package, this report, Arabic review table, defect A2-Q1 |

Activation rules, as approved and as tested:

- `Demo:Enabled` is read from server configuration only, at start-up. Default is off.
- It is independent of `safepermit_mode=server`. No cookie, query string, header or stored browser value
  is read. The demo-off test sends `?demo=1&Demo:Enabled=true&Demo__Enabled=true` and a forged cookie and
  gets untouched pages.
- When on, `Demo:ReleaseReference` is required. Enabled without a reference, or a non-boolean value, stops
  the host at start-up with exit code 1 in every environment. Tested against a real host.
- Production is allowed, with a start-up warning (decision D8). The reference appears in the log only,
  not on the page (decision D9).
- Pages carrying the notice are sent with `Cache-Control: no-store`.

No authorization rule, PTW lifecycle rule, safety policy, permission, QR signing or verification code,
schema or migration was changed. The middleware runs after the existing workspace guard, so a page a
visitor may not open is still refused before the notice code is reached. The existing authorization tests
are part of the 703 backend and 216 server/browser tests and pass unchanged.

## 5. Verification coverage

All on throwaway `SafePermit_T_*` databases through the existing guarded harness, with synthetic accounts.
`SafePermit_Dev` was not accessed.

| Requirement | How it was checked |
|---|---|
| Demo on / demo off | Separate hosts. Off: pages compared byte-for-byte with the files on disk |
| Configuration safeguards | Bad setting stops a real host with exit 1; browser-supplied values ignored; Production warning by unit test |
| All roles | Every page under worker, supervisor, safety, admin and platform-owner, signed in as that role |
| Public and QR | 17 public URLs; QR verification with a real signed token and a forged one, including the QR sentence |
| Arabic and English | Each page in both; `lang` and direction (RTL/LTR) asserted per line; title and body both required |
| Light and dark | Both; text contrast computed in the page and asserted |
| Desktop, tablet, mobile | 1440, 768, 390 and 320 px. No horizontal page overflow at any width |
| No overlap | No link, button, input, form, navigation bar, sidebar, QR detail block or image intersects the notice, measured after overflow clipping |
| Keyboard | The notice contains no focusable element and is never a tab stop |
| Disclosure visibility | In normal flow, not fixed, not animated; nothing covers it at three sample points; still above a pinned navigation bar after scrolling |
| Screen-reader semantics | Region role and accessible name read from Chrome's accessibility tree |
| Refresh and navigation | Every state is a fresh load; in-place language switch, cleared storage and navigation also covered |
| JavaScript failure | Scripts disabled in the browser: the notice shows, in both languages |
| A1 preservation | With the notice on, the A1 sweep finds no false storage or simulation wording outside the notice; the A1 tests pass unchanged |

**Screenshots:** 58 PNG files in `docs/qa/a2/screens` (git-ignored, like all of `docs/qa`), rewritten by
the last acceptance round. 16 are at 320 px (`*-320.png`) and 12 at 768 px (`*-768.png`); the rest are at
1440 and 390 px.

## 6. Static fallbacks (A1 follow-up)

The text written in four pages' own HTML no longer names a storage place or a demo, so a page whose script
has not run says nothing false in either mode. The script then sets the wording that is true for its mode.

| Page | Static text now | Local mode after script | Server mode after script |
|---|---|---|---|
| Safety risk command centre | "No IoT feed is connected, and a recorded item does not authorize work." | "Demo records are stored only in this browser. …" | as A1 |
| Controlled resume | "HSE review" | "HSE review (demo simulation)" | "HSE review" |
| Admin settings intro | "Permit rules are fixed (…" | "Saved in this browser only. …" | "Saved on the SafePermit server. …" |
| Permit QR page | "UNVERIFIED"; the "production QR verification endpoint" paragraph removed | both restored | warning removed, server result shown (unchanged) |

## 7. Open defect A2-Q1 (not part of A2)

On `/permit-verify/` with a valid token and a signed-out visitor, the page shows "Permit statuses could
not be loaded from the server. Retry before taking action." above the correct "Verified by the server"
result. It is not caused by A2: it reproduces with demonstration mode off, and the page loaded
`shared/js/data-adapter.js` at `cfefc6d` too. Root cause, boundaries, the approved design and the
acceptance requirements are in report 34. It is **open and not implemented**; it needs its own
authorization and its own commit.

## 8. Limitations

- **No independent fluent-speaker review of the Arabic is on record** (notice, QR sentence, safety
  sentence, the 17 A1 entries). See the language-review note at the top and report 33 section 5.4.
- The English title says "Not for Real Work Authorization"; the Arabic says "not intended for real work
  permits". Same sense, not word-for-word. Recorded, not changed: it is the demo owner's text.
- No real screen reader (NVDA, JAWS, VoiceOver, TalkBack) was used. Only Chrome's accessibility tree.
- One browser engine only (Chromium). The error-page rule depends on `:has()`.
- At 320 px the Arabic notice on the QR page is about 155 px tall. Together with the A2-Q1 banner it
  pushes the verification result heading well down the first screen.
- Print was not tested; the print rules are untested CSS.
- While the mobile navigation overlay is open it may cover the notice. Not tested.
- Responses the host writes itself rather than from a file in `wwwroot` (for example a bare status-code
  body) are not HTML pages and carry no notice. Not surveyed.
- Production environment behaviour was verified by unit test of the configuration check only; every host
  in these tests ran as Development.
- In report 34, the forged-token and signed-in cases of A2-Q1 are inferred from the code, not observed.
- The cause of the `acceptance-03` interruption was not established.

## 9. Not done

No push, no deployment. No database created, reset, migrated, backed up or restored outside the harness's
own throwaway test databases. No live AI, Zoom, Stripe or email provider. No A2-Q1 change. No A3–A6 work.
