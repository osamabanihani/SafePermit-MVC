# 39 — Brief for the independent fluent Arabic reviewer

- **Purpose:** hand this to a fluent Arabic reader who did not write the copy. Their answers are the only thing that may change the Arabic. Claude does not fill in the review log and does not claim a review that has not happened.
- **Status:** **PREPARED, NOT REVIEWED.** No reviewer has been named; no reviewed wording exists; nothing was applied from this brief.
- **Date:** 2026-11-20.

## 1. What the reviewer is looking at

SafePermit is a permit-to-work application. The release A demonstration uses synthetic data only. The Arabic is shown right-to-left. Readers are site workers, supervisors, safety officers and administrators; a mistaken word on a safety page matters more than on a marketing page.

Material, in this order:

1. [Report 37, section 1](37-a6-arabic-review-pack.md): the **applied** copy: the demonstration notice (1.1), the request-a-demo button and its no-script note (1.2), the 17 server-mode notices (1.3). Applied means it is already in the product and should be confirmed or corrected.
2. [Report 37, section 2](37-a6-arabic-review-pack.md): the **D5 table** of 21 English strings still shown in English in the Arabic UI, with proposed Arabic (P1–P3) where one exists. Proposed means **not applied**.
3. Report 37, section 2.1: two Arabic texts that already existed and were wired up on 2026-11-20 (resume introduction, sign-in password placeholder). Please confirm these too.
4. The pages in context (a table cannot show truncation or order). A person with the demonstration running can show the Arabic pages: sign-in, request a demonstration, worker wizard, supervisor review, safety stop and controlled resume, admin approval, public QR verification page.

## 2. Questions for the reviewer

For each text, one of **Accept**, **Change to: …**, or **Reject (and why)**. Also answer:

- **A.** Is "تصريح" the right everyday word for "permit" (not "ترخيص" or "إذن")?
- **B.** Choose one rendering of "Controlled resume" for the whole product: **الاستئناف المنضبط** or **الاستئناف المضبوط** (the running pages use المضبوط; the proposals use المنضبط).
- **C.** Is the tone of the demonstration notice clear that nothing here is a real permit, without sounding alarming?
- **D.** Gender, number and plural agreement in the button, notices and counts.
- **E.** Are Western digits (0–9) or Arabic-Indic digits expected by the intended users? (The product currently shows whichever the source text uses.)
- **F.** Anything truncated, reversed or misordered when mixed with English words such as "PTW", "QR", permit numbers, in the screenshots or live pages.
- **G.** Dialect: the copy aims at Modern Standard Arabic. Flag anything that reads as dialect or machine translation.

## 3. Response template (copy this block into the review log at the end of report 37)

| Ref (report 37 row or section) | Verdict (Accept / Change / Reject) | Reviewed wording (if Change) | Notes |
|---|---|---|---|
| | | | |

Reviewer name or role: ____________  Date: ____________  Fluency (native / professional / other): ____________  Saw the pages in context (yes / no): ____

## 4. How Claude will use the answer

1. Apply **only** the wording the reviewer wrote or accepted, one commit for the copy, with the matching locale entries and tests (en/ar runtime parity).
2. Record the reviewer's role and date in report 37; no claim of independent review without that entry.
3. Anything rejected or unanswered stays English or as-is and is listed as a limitation for A6.
4. Any copy change restarts the two acceptance rounds (report 38, section 6).
