# 34 — Defect A2-Q1: Signed-out public QR verification shows a permit-loading error beside the result

- **Status:** FIXED and committed locally (the A2-Q1 commit, on top of A2 `9df3ebb`). The correction design was
  approved on 2026-11-11 (section 8); implementation was authorised by the demo owner on 2026-11-15.
  Nothing in QR authorization, signing, server verification or permit-list permissions was changed.
- **Found during:** A2 verification (report 32, section 6). **Not caused by A2.**
- **Dates:** analysis 2026-11-11 (baseline `cfefc6d` plus the then-uncommitted A2 tree); implementation and
  verification 2026-11-15 to 2026-11-20 (baseline `9df3ebb`). Sections 1 to 9 are the original analysis and
  are kept as written; section 10 records what was implemented and how it was verified.

## 1. What happens

A visitor who is not signed in scans a genuine permit QR code and opens `/permit-verify/?t=<token>`. The
page shows, at the top of the content:

> Permit statuses could not be loaded from the server. Retry before taking action. [Retry]

and, below it, the correct server answer ("Verified by the server", status, validity window, work type,
location). The Arabic page shows the Arabic form of the same message. Pressing Retry repeats the failure.

The verification result itself is correct. The defect is the contradictory error above it.

## 2. Evidence

A probe on two throwaway harness hosts (synthetic data, `SafePermit_T_*` databases), with a real signed
token for an Active permit and a browser that had never signed in:

| Host | Error banner | `GET /api/permits` | `GET /api/verify/permit` |
|---|---|---|---|
| Demonstration mode off | shown | 401 | 200 |
| Demonstration mode on | shown | 401 | 200 |

The same two requests made directly without a session returned the same status codes. The probe script
was a temporary file outside the repository and is not kept.

Not observed, inferred from the code:

- The banner does not depend on the token, so a forged or missing token should show it too.
- A signed-in visitor with a role gets 200 from `/api/permits` and should see no banner.
- The page loaded the same script at `cfefc6d` and before A2. Which earlier commit introduced it was not
  traced.

## 3. Root cause

1. `permit-verify/index.html` loads `shared/js/data-adapter.js`. The page needs it only for the legacy
   local test mode, where `permit-verify.js` reads permits from browser storage through `SafePermitData`.
2. The host sets the `safepermit_mode=server` cookie for every visitor, signed in or not. In that mode
   `data-adapter.js` builds its server bindings and, as it loads, calls `syncLoad()`
   (`data-adapter.js:635`): a synchronous `GET /api/permits`.
3. `/api/permits` requires a signed-in account with a role, so an anonymous visitor correctly gets 401.
4. The adapter treats any non-200 as a read failure, stores it, and `showReadError()`
   (`data-adapter.js:485`) puts the `#permitReadError` alert at the top of `<main>` when the page is ready.
5. In server mode `permit-verify.js` never uses `SafePermitData`. It calls `/api/verify/permit` on its
   own and returns before the local-mode code. The permit list it failed to load was never needed.

So a public page asks for a private list it has no use for, is correctly refused, and reports the refusal
as if it mattered to the visitor.

## 4. Authorization boundaries today

These are correct and are not part of the defect.

| Endpoint | Access | What it returns |
|---|---|---|
| `GET /api/verify/permit?t=` (`Permits/PermitQr.cs`) | Anonymous by design; rate-limited (`Auth:VerifyRateLimitPerMinute`, default 60); `no-store` | Only permit number, status, authorized flag, validity window, work type, site, area, check time. No names, no free text. A forged token and a deleted permit get the same 404. Read from the database at scan time. |
| `GET /api/permits` (`Permits/PermitsController.cs`) | Signed-in account with a role (`Policies.AnyRole`), then filtered by role and site scope | The permits that account may see |
| QR token | HMAC-SHA256 over the permit id with the server key `Qr:SigningKey`; compared in constant time | Nothing sensitive inside the code |

No data is exposed by the defect: the 401 carries no permit data. The side effects are the false error on
screen, one blocking request per anonymous scan to an endpoint that will always refuse it, and a 401 in
the server's request log for each scan.

## 5. Impact

- A guard, contractor or visitor checking a genuine permit sees an error telling them not to act, above a
  result that says the permit is authorized (or not). On a safety page that is confusing in both
  directions: it can make a valid result look unreliable, and it trains people to ignore a warning.
- It will be visible in any demonstration that scans a QR code on a phone that is not signed in, which is
  the normal case for a public scan.
- No incorrect authorization result is shown, and no access rule is weakened.

## 6. Recommended narrow correction

Let the QR page say that it does not need the permit list, and have the adapter respect that.

1. In `permit-verify/index.html`, mark the adapter's script tag, for example
   `<script src="../shared/js/data-adapter.js?v=13.10.0" data-permit-list="off">`.
2. In `data-adapter.js` `serverBindings()` (which already reads `document.currentScript`), when that mark
   is present: do not call `syncLoad()` and do not register `showReadError`.

Why this one:

- Browser-side only, about three lines. No server, authorization, signing, verification or permission
  code changes. Both endpoints keep exactly their current access.
- The anonymous request to `/api/permits` stops being made, so the cause is removed, not hidden.
- Local test mode is untouched: the mark is read only inside the server-mode branch.
- Every other page keeps its read-error alert, which is correct there.

Alternatives considered and not recommended:

| Alternative | Why not |
|---|---|
| Allow anonymous access to `/api/permits`, or return an empty list | Weakens a private boundary to silence a message. Excluded by the ticket. |
| Remove the adapter script from the QR page | Breaks the legacy local-mode QR tests, which read through `SafePermitData`. |
| Have `permit-verify.js` delete the alert after it appears | Hides the symptom; the refused request is still made, and the alert can flash. |
| Suppress the alert in the adapter whenever the response is 401 | Changes behaviour on signed-in pages where an expired session should still be reported. |

## 7. Verification a fix would need

- New server/browser test: signed-out browser, real token and forged token, English and Arabic. Assert no
  `#permitReadError`, no request to `/api/permits`, and the verification result unchanged.
- Signed-in scan still shows the correct result.
- Existing QR tests unchanged and passing (`p9b-qr-accessibility`, `lists-reviews-notifications`,
  `post-s3-remediation`, `status-compatibility`, `v12_9_7-safety-regression`, the A2 QR subtest).
- The existing read-error test on a signed-in page (`status-compatibility`) still passes, proving other
  pages keep the alert.
- Because it is a code change, a full acceptance run, with approval.

## 8. Decisions (2026-11-11)

| # | Decision |
|---|---|
| Q1 | The narrow correction in section 6 is approved as a design: stop the unnecessary private permit-list request on the public QR verification page in server mode. |
| Q2 | Anonymous signed verification is preserved. |
| Q3 | The 401 protection on `/api/permits` is preserved. |
| Q4 | Local-mode QR behaviour is preserved. |
| Q5 | Genuine read errors on other pages are not suppressed. |
| Q6 | A2-Q1 is a separate implementation and a separate commit, after A2 has been finalised and committed. None of its code goes into the uncommitted A2 working tree. |
| Q7 | Implementation needs its own authorisation. Approving the design is not that authorisation. |

Not to be done under A2-Q1: weakening any security assertion, or changing QR signing, authorization,
verification or backend policy. No `SafePermit_Dev` access, migrations, infrastructure changes, external
providers, push or deployment.

## 9. Acceptance requirements for the future implementation

Set by the demo owner. Section 7 lists the tests that would prove them.

| # | Requirement |
|---|---|
| 1 | Anonymous verification with a valid token returns the correct live status. |
| 2 | Forged, unknown and missing-token cases keep their existing security behaviour. |
| 3 | The page makes no unnecessary `/api/permits` request in server mode. |
| 4 | No false permit-list loading error is displayed. |
| 5 | Signed-in verification remains correct. |
| 6 | Local test mode remains functional. |
| 7 | Other authenticated pages keep their existing read-error handling. |
| 8 | Existing QR tests and the complete regression suites pass. |

Two of these rest on things this report inferred from the code and did not observe (section 2): the
forged-token and signed-in cases. The implementation's tests must observe both.

## 10. Implementation and verification (2026-11-15 to 2026-11-20)

### 10.1 What changed

Exactly the narrow correction in section 6, in three files:

| File | Change |
|---|---|
| `src/SafePermit.Web/wwwroot/permit-verify/index.html` | The `data-adapter.js` script tag carries `data-permit-list="off"` |
| `src/SafePermit.Web/wwwroot/shared/js/data-adapter.js` | In `serverBindings()` only: when the script carries that mark, the permit list is not requested, the read-error handlers are not registered, and `permitsAvailable` reports `false` (the list was not loaded) instead of `true` |
| `tests/server/a2q1-public-qr.test.cjs` (new) | 8 tests, section 10.2 |

The mark is read inside the server branch only, so local test mode never reads it (asserted by a test). Only
`permit-verify/index.html` carries the mark (asserted by a test). No server, authorization, signing,
verification, permission, schema or policy file changed; both endpoints keep exactly their previous access.

`permitsAvailable` reports `false` on that page because the list was never loaded. Pages that gate on it
treat `false` as "do not act on permit data", which is the safe reading; the QR page does not use it.

### 10.2 Acceptance requirements (section 9), as observed

All observed in a real browser against a real host on a throwaway `SafePermit_T_*` database with synthetic
data; `SafePermit_Dev` was not accessed. Network requests were recorded by the browser, not inferred.

| # | Requirement | Observed |
|---|---|---|
| 1 | Anonymous verification with a valid token returns the correct live status | Active permit shows "AUTHORIZED — the permit is Active within its time window" in English and Arabic; after a stop-work the same code shows "Verified by the server — not authorized" |
| 2 | Forged, unknown and missing-token cases keep their existing security behaviour | Forged, unknown, malformed and missing codes: the server answers non-200 directly; the page shows "Not verified" or "Unavailable", never a verified result and no permit number, in English and Arabic |
| 3 | No unnecessary `/api/permits` request in server mode | Zero requests to `/api/permits` and exactly one to `/api/verify/permit` on every case above, including after an in-place language switch |
| 4 | No false permit-list loading error | No `#permitReadError`, no `role="alert"` element and no error wording in any case |
| 5 | Signed-in verification remains correct | Signed in as the worker: same result, still no list request |
| 6 | Local test mode remains functional | `tests/v12_9_7-safety-regression.test.cjs` and `tests/a2-static-fallbacks.test.cjs` pass unchanged (59 of 59); the new test asserts local mode never reads the mark |
| 7 | Other authenticated pages keep their read-error handling | `/worker/tasks/` still requests the list; with `/api/permits` forced to 500 it still shows the read error and `permitsAvailable` is `false`. The existing `status-compatibility` read-error test passes unchanged |
| 8 | Existing QR tests and the complete regression suites pass | Section 10.3 |

The new test also checks the server boundaries first: `GET /api/permits` without a session is 401, and
`GET /api/verify/permit` without a session is 200 with the permit's number, status and authorized flag.

The new test was confirmed to fail without the fix: with the mark removed from the page, 6 of its 8 tests
fail (banner shown, list requested).

Section 2 listed two inferences. They were not separately observed before the fix; after the fix the forged
and missing-token cases and the signed-in case are observed to behave as described in the table.

### 10.3 Full acceptance, two rounds

Existing P9-A runner, `node tools/test-acceptance.cjs --out <folder> --concurrency 1,1`, Release, 0 automatic
retries. Evidence is under `docs/qa/a2-q1` (git-ignored). Three runs were made; only the third is complete.

| Run | Outcome |
|---|---|
| `acceptance-01` | **Failed.** Frontend 539 of 539, server/browser 224 of 224, backend **3 failed of 703**, runner stopped. The three tests (`OrganizationCreationTests`, `PtwReadinessMigrationTests`, `FirstAdminTests`) each create a throwaway database. They failed within 60 ms of each other; the SQL Server log for that minute shows two "Failed to open the explicitly specified database" login failures for a test database. All three pass when re-run alone on the same binaries. The runner logs this group quietly, so no failure message was recorded, and **the cause is not established**. No C# file had changed. |
| `acceptance-02` | **Incomplete.** Round 1 fully green (all seven groups). Round 2 passed frontend, then the run was cut off partway through server/browser (runner exit 4; the log ends after the 17th test, with no failure). Not counted as a second round. No process or lock was left behind. |
| `acceptance-03` | **Green, both rounds, runner exit 0.** |

`acceptance-03` (22:46 UTC on 2026-11-19 to 00:24 UTC on 2026-11-20), counts read from `results.json` and the
group logs, identical in both rounds:

| Group | Result | Exit |
|---|---|---|
| Frontend | 539 tests, 539 pass, 0 fail, 0 cancelled, 0 skipped | 0 |
| Server and browser | 224 tests, 224 pass, 0 fail, 0 cancelled, 0 skipped | 0 |
| Backend | 703 passed, 0 failed, 0 skipped | 0 |
| Recovery | 126 passed, 0 failed, 0 skipped | 0 |
| E2E tasks / permits / server mode | 13 of 13 / 40 of 40 / 42 of 42 checks | 0 |

Compared with A2: the other groups are unchanged and server/browser rose from 216 to 224 (the 8 new tests).
The three changed files are all older than the run start.

### 10.4 Limitations

- The cause of the three backend failures in `acceptance-01` is not established; the failure did not recur
  in `acceptance-03`, and no test, assertion or timeout was changed.
- Evidence of the fix is Chromium only. Screenshots (signed out English and Arabic, forged, stopped, signed
  in) are in `docs/qa/a2-q1/screens` (git-ignored).
- The QR page in server mode now reports `permitsAvailable === false`. Nothing on that page reads it today;
  a future change that gates on it there would need to account for that.
- The height of the Arabic demonstration notice at 320 px (report 32, section 8) is unchanged. The error
  banner that used to add to it is gone, so the result heading now sits higher than before.
- A3 to A6 are not started.
