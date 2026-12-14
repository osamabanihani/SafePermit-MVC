# 37 — Arabic review pack for A6 (demonstration copy)

- **Purpose:** one place for a **fluent Arabic reviewer** to read and approve the Arabic that a presenter or evaluator will see in the Release A demonstration, before A6.
- **Status:** The demo owner accepted the current Arabic wording for this local demo and deferred independent review. The two existing D5 lookup fixes remain applied. Other proposals remain unapplied. D5-5 is a known English string on the Arabic risk-assessment page.
- **Date:** 2026-11-20. Build: the commit that contains this file.
- **How to use it:** for each row, write "accept", or the corrected Arabic, and sign the log in section 4. Corrections are then applied in a separate change and re-verified.

## 1. Already applied, awaiting review

### 1.1 The demonstration notice (A2) — demo owner's wording

| Part | English | Arabic |
|---|---|---|
| Title | Demonstration — Not for Real Work Authorization | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence (QR page only) | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |
| Safety-centre sentence | No IoT feed is connected, and a recorded item does not authorize work. | لا توجد تغذية بيانات متصلة من أجهزة إنترنت الأشياء (IoT)، ولا يُعدّ أي سجل إذنًا بتنفيذ العمل. |

Known point: the English title says "Not for Real Work Authorization" and the Arabic says "not intended for real work permits"; the sense is the same, the wording is not word-for-word.

### 1.2 The request-a-demo button (D6, applied 2026-11-20)

| Where | English | Arabic as applied | Previous Arabic |
|---|---|---|---|
| Submit button on `/request-demo/` | Submit demo request | إرسال طلب العرض التجريبي | احفظ طلب المعاينة |
| Note shown when scripts are off | JavaScript is needed to submit this demo request. No request has been sent. | يلزم JavaScript لإرسال طلب العرض التجريبي. لم يتم إرسال طلب. | يلزم JavaScript لحفظ طلب المعاينة. لم يتم إرسال طلب. |

The English was specified by the demo owner. The Arabic was chosen by Claude to match; it needs review. The confirmation after sending ("تم استلام الطلب. المرجع: …") was not changed.

### 1.3 The 17 server-mode notices (A1), as applied

Taken from report 33, section 5.3 (eight were corrected by Claude, nine unchanged). English is unchanged; the Arabic below is what the application shows now.

| # | Outcome | Arabic now in `ar.json` |
|---|---|---|
| 1 | Unchanged | سجلات الخادم |
| 2 | Corrected (stiff literal phrasing) | هذه تصاريحك كما وردت من خادم SafePermit للحساب الذي سجّلت الدخول به. |
| 3 | Corrected (literal "read from"; kept in step with 5) | التصاريح المسموح لحسابك بالاطّلاع عليها، كما وردت من خادم SafePermit. |
| 4 | Unchanged | لا توجد تصاريح لعرضها بعد. |
| 5 | Corrected (meaning: permitted, not able) | محسوبة من التصاريح المسموح لحسابك بالاطّلاع عليها على خادم SafePermit. |
| 6 | Corrected (terminology: matches the field label) | تغيير بريد تسجيل الدخول غير متاح في هذا الإصدار. |
| 7 | Unchanged. The recommendation was style only. | يتم التحقق من كلمة المرور وتغييرها على خادم SafePermit. |
| 8 | Unchanged | لا يوجد تصريح بهذا الرقم متاح لحسابك. |
| 9 | Corrected (meaning: "الصلاحية" was ambiguous; terminology: "الموافقات") | لا يوجد سجل لهذا التصريح متاح لحسابك. لا يمكن التحقق من حالته أو مدة سريانه أو الموافقات عليه أو موانعه. |
| 10 | Unchanged | التصريح المطلوب غير متاح لحسابك. لا يمكن تسجيل أي قرار. |
| 11 | Corrected (terminology: "المسؤول الإداري", "ترتيب الموافقات"; "وجهة الدعم"). The same sentence was corrected in its two siblings (note A), so the three stay identical apart from the first sentence. | تُحفظ على خادم SafePermit. قواعد التصاريح ثابتة (ترتيب الموافقات، وحدود المخاطر، والانتهاء التلقائي، وملاحظة مع كل قرار). ما يمكنك تغييره هنا: المدة الافتراضية والقصوى للمهام الجديدة، وإشعارات المسؤول الإداري التي تصلك، وموعد ظهور تنبيه الانتهاء، وجهة الاتصال بالدعم المعروضة في قائمة الحساب. |
| 12 | Corrected: second sentence is the demo owner's (5.2) | تُحفظ سجلات السلامة في هذه الصفحة على خادم SafePermit. لا توجد تغذية بيانات متصلة من أجهزة إنترنت الأشياء (IoT)، ولا يُعدّ أي سجل إذنًا بتنفيذ العمل. |
| 13 | Unchanged | حفظ السجل |
| 14 | Unchanged. The recommendation was style only. | حذف هذا السجل؟ |
| 15 | Unchanged | راجع الأدلة الموثقة للإجراء التصحيحي قبل التحقق. يُسجَّل التحقق على الخادم باسم حسابك، وهو ليس تدقيقًا مستقلًا. |
| 16 | Corrected (literal "مقابل"; "مُرسلًا"; existing SIMOPS term; closing clause aligned with 5.2) | تحقّق من تصريح مقدَّم في ضوء بوابات السلامة المفتوحة، وإيقاف العمل، والعزل، والمخاطر المتبقية، وتعارض العمليات المتزامنة (SIMOPS). هذا الفحص إرشادي فقط، ولا يُعدّ إذنًا بتنفيذ العمل. |
| 17 | Unchanged | مراجعة الصحة والسلامة والبيئة |

## 2. D5: English text still shown on Arabic pages — proposals for review

**Source.** The whole lifecycle was walked in Arabic (worker wizard, three reviews, activation, Stop Work, controlled resume, final report, closure), then every page of every role, the public pages, the Platform Owner pages, and the messages produced by actions and by empty or wrong input (167 distinct English strings collected, `docs/qa/a5/followup/arabic-all-english.json`). Names, permit numbers, site and area names, codes and the text of sample records are data entered in English and are **not** listed. Strings are **ordered by what the presenter or user needs to complete a workflow**: P1 instructions and fields needed to finish a flow, P2 explanations, notices and labels, P3 cosmetic or heard only with a screen reader.

**Proposals are Claude's.** Where an Arabic text already exists in the locale it is quoted in the "Existing Arabic" column. Terms follow the Arabic already used in the application (نعم، لا، غير منطبق، التصريح، السلامة، موقوف، نشط، معتمد).

| # | Priority | Where | English as shown | Why it is English | Existing Arabic | Proposed Arabic | Notes |
|---|---|---|---|---|---|---|---|
| 1 | P1 | Worker wizard, step 3 (Safety Checklist): error when an item is unanswered | Answer Yes, No or Not applicable for every checklist item. | Hard-coded English, no Arabic entry (`safety-checklist.js:270`) | — | أجب بـ«نعم» أو «لا» أو «غير منطبق» عن كل بند في قائمة التحقق. | Uses the wizard's existing answer labels نعم / لا / غير منطبق. |
| 2 | P1 | Controlled resume page: the field where the permit number is typed (placeholder) | PTW number | Placeholder not translated; no Arabic entry | — | رقم التصريح (PTW) | The presenter must type this to start a resume. |
| 3 | P1 | Controlled resume page: the evidence box (placeholder) | Describe verified corrective measures | Placeholder not translated; no Arabic entry | — | صف الإجراءات التصحيحية التي تم التحقق منها |  |
| 4 | P1 | Controlled resume page: introduction | Decide whether a stopped permit may go back into the review cycle. Closing the stop-work report is not enough on its own; this page records the HSE decision. | An Arabic text exists but is filed under the older English wording that ended "Demo only.", so it no longer matches the page | قرّر ما إذا كان يمكن إعادة تصريح موقوف إلى دورة المراجعة. إغلاق بلاغ الإيقاف وحده لا يكفي؛ هذه الصفحة تسجّل قرار السلامة. للعرض التجريبي فقط. | قرّر ما إذا كان يمكن إعادة تصريح موقوف إلى دورة المراجعة. إغلاق بلاغ الإيقاف وحده لا يكفي؛ هذه الصفحة تسجّل قرار السلامة. | The existing Arabic minus its last sentence ("للعرض التجريبي فقط"). **Applied 2026-11-20 (section 2.1).** |
| 5 | P1 | Worker wizard, step 2 (Risk Assessment): the rule the scores must satisfy | SafePermit requires the after-control score to be lower than the before-control score and below 10. These checks do not approve work or verify that controls are in place. | The page says "SafePermit requires…" but the English locale entry still says "This prototype requires…", so the page treats it as changed text and does not apply the Arabic | **Unused translation in `ar.json`; not shown on screen (the Arabic page displays the English sentence, verified in the Arabic UI on 2026-11-20):** يشترط هذا النموذج أن تكون النتيجة بعد إجراءات التحكم أقل من النتيجة قبلها وأقل من 10. اجتياز التحقق لا يُعدّ موافقة على العمل ولا يثبت تنفيذ الإجراءات. | يشترط SafePermit أن تكون النتيجة بعد إجراءات التحكم أقل من النتيجة قبلها وأقل من 10. اجتياز هذه الفحوص لا يُعدّ موافقة على العمل ولا يثبت تنفيذ الإجراءات. | The existing Arabic says "هذا النموذج" (this model/prototype); changed to name SafePermit, matching the English page. |
| 6 | P1 | Admin users page: the button that gives a user a new password | Reset password | Hard-coded English in `users.js:259` | — | إعادة تعيين كلمة المرور | The only way to recover a password in the demo (email is off). |
| 7 | P2 | Admin active-permits: note on a stopped permit | On hold — previous status: Active. Resumption requires authorized review. | Hard-coded English, and the status inside it is not translated (`active-permits.js:177`) | — | موقوف مؤقتًا — الحالة السابقة: نشط. يتطلب الاستئناف مراجعة مخوّلة. | The previous status word should come from the status translation (نشط، معتمد…). |
| 8 | P2 | Safety notifications: heading of a stopped-work notice | Work stopped — resume needs HSE review | Hard-coded English (`notifications.js:194`) | — | تم إيقاف العمل — يلزم أن تراجع السلامة طلب الاستئناف |  |
| 9 | P2 | Safety notifications: the button on a stopped-work notice | Open Controlled Resume → | Hard-coded English (`notifications.js:205`) | — | فتح الاستئناف المنضبط ← | Follows the existing "مراجعة التصريح ←". See note C below about المنضبط / المضبوط. |
| 10 | P2 | Safety notifications: sentence "permit · type from worker" | PTW-1205 · Hot Work from Wael Worker | The word "from" is hard-coded English (`notifications.js:199`) | — | PTW-1205 · الأعمال الساخنة من العامل Wael Worker | Only the word «من» is new; names and numbers stay as entered. |
| 11 | P2 | Review pages (Supervisor, Safety, Admin) and permit details: the ten checklist items are listed by their raw codes | ppe, isolation, loto, barricade, tools, access, lighting, emergency, housekeeping, toolbox | The code is shown instead of the item name | ppe is already translated elsewhere (معدات الوقاية الشخصية) | معدات الوقاية الشخصية · عزل الطاقة · القفل ووضع البطاقات (LOTO) · تحديد منطقة العمل وتطويقها · الأدوات والمعدات · الدخول والإخلاء الآمن · الإضاءة · ترتيبات الطوارئ · ترتيب موقع العمل · اجتماع السلامة | In the same order as the English codes. Short forms of the full checklist sentences already in the Arabic wizard. |
| 12 | P2 | Review pages (Safety, Admin): tag beside each checklist item | Optional | "Mandatory" has an Arabic entry (إلزامي) but "Optional" has none (`review-permit.js`) | — | اختياري | Pairs with the existing إلزامي. |
| 13 | P2 | Admin review page: labels in the header and the pending list | Worker: —  /  Approved by —  /  Final approval priority: — | Static text marked "do not translate", so it stays English | — | العامل: —  /  تمت الموافقة بواسطة —  /  أولوية الموافقة النهائية: — | The dash is shown until a value exists. |
| 14 | P2 | Server-created stop-work case: its title when a worker stops work | Worker reported unsafe conditions | Written by the server in English when the worker presses Stop work; shown in the Stop-Work center | — | أبلغ العامل عن ظروف غير آمنة | Needs a server or display-time change, not only a locale entry. The case details are what the worker typed and stay as typed. |
| 15 | P3 | Supervisor dashboard and Admin users page: relative times | 1 min  /  Just now | Hard-coded English; the locale has fixed phrases like "10 min ago" but not a general rule | — | منذ دقيقة  /  الآن | Arabic plural forms (دقيقتان، 3 دقائق…) need a rule, not one phrase. |
| 16 | P3 | Admin users page: placeholder in the add-employee form | e.g. Full name | The page text and the locale entry have drifted (the entry is a different example name) | مثال: أحمد خليل (the older example) | مثال: الاسم الكامل | Or keep the older example name if preferred. |
| 17 | P3 | Sign-in page: password placeholder | Initial or current password | An Arabic entry exists (كلمة المرور الأولية أو الحالية) but is not wired to this placeholder | كلمة المرور الأولية أو الحالية | كلمة المرور الأولية أو الحالية | No new wording; needs wiring only. **Applied 2026-11-20 (section 2.1).** |
| 18 | P3 | Public home page navigation | Plans | An Arabic entry exists (الاشتراك, "Subscription") but the English label is "Plans" | الاشتراك | الخطط | The existing Arabic is a different word; choose one. |
| 19 | P3 | Platform Owner pages: screen-reader labels | Platform owner navigation  /  Breadcrumb | Accessible names left in English | — | التنقل في مساحة مالك المنصة  /  مسار التنقل | Heard only with a screen reader. |
| 20 | P3 | Worker wizard checklist: item badges | TLS, ACC, LGT, EMG, TBT; HSE on profile | The Arabic entries are the same Latin abbreviations | TLS, ACC, LGT, EMG, TBT | أدوات · دخول · إضاءة · طوارئ · اجتماع؛ والصحة والسلامة (HSE) | Optional; they are abbreviations. |
| 21 | — | Key hint beside Quick Find | Ctrl K | A keyboard shortcut | — | (leave as is) | Not a defect. |

### 2.1 Applied on 2026-11-20: two lookup fixes for Arabic that already existed

Scope, as decided by the demo owner: only the priority workflow strings whose Arabic **already exists and matches** were fixed, in a separate commit. Nothing was newly translated, and no existing translation was materially changed.

| Row | Change | Arabic shown | Result |
|---|---|---|---|
| 4, controlled-resume introduction | A lookup entry for the **current** English was added to both locale files (`runtime` map; English identity entry and the Arabic). The Arabic is the existing text **without its last sentence**, "للعرض التجريبي فقط" ("for demonstration only"), which the page no longer says in English. The older entry was kept. | قرّر ما إذا كان يمكن إعادة تصريح موقوف إلى دورة المراجعة. إغلاق بلاغ الإيقاف وحده لا يكفي؛ هذه الصفحة تسجّل قرار السلامة. | Shown in the Arabic UI; English unchanged |
| 17, sign-in password placeholder | The input was connected to its existing key with `data-i18n-placeholder="auth.login.demo_password_placeholder"`. No new wording. | كلمة المرور الأولية أو الحالية | Shown in the Arabic UI; English unchanged |

**Verification.** `tests/server/a6-d5-lookups.test.cjs` (2 tests), confirmed to fail without the change (0 of 2 pass) and to pass with it (2 of 2): the locale entries match the existing Arabic; in a real browser on a throwaway database, the sign-in placeholder reads "Initial or current password" in English and the Arabic above in Arabic, switching in place and after a fresh load, with right-to-left direction; the controlled-resume introduction, opened as the Safety Officer, reads exactly the English in English and exactly the Arabic above in Arabic (no English word left in it), in place and after a fresh load, and returns to the English when switched back; no Content-Security-Policy violation. Screenshots (git-ignored folder `docs/qa/a5/followup/screens`): `D5-login-placeholder-en.png`, `D5-login-placeholder-ar.png`, `D5-resume-intro-en.png`, `D5-resume-intro-ar.png`. Regression after the change: the complete front-end group 558 of 558, and the related server/browser files (`a6-d5-lookups`, `a6-d4-d6`, `a1-storage-notices`, `a2-demo-disclosure`, `password-recovery`) 34 of 34, with no failures, cancellations or skips. On the Arabic resume page the two entry fields still show the English placeholders "PTW number" and "Describe verified corrective measures" (rows 2 and 3, no Arabic yet, pending review).

**Deliberately not fixed** (they need new or materially changed Arabic, so they wait for the reviewer): row 5, the risk-step rule — its existing Arabic says "هذا النموذج" ("this prototype") while the page now says "SafePermit", so applying it as it stands would show wording that no longer matches the English; and every other row, including the Arabic of the D6 button (section 1.2).

**Notes for the reviewer**

- **A.** Rows 4 and 5 are *wiring* problems: an Arabic text exists but is not used, because the English on the page no longer matches the English the Arabic is filed under. The fix changes a locale key, not the page design.
- **B.** Rows 17 and 18 have Arabic that is not wired, or that is a different word from the English label; they need a choice, not a translation.
- **C.** The locale uses two Arabic renderings for "Controlled resume": الاستئناف المنضبط and الاستئناف المضبوط. **The running pages use المضبوط** (the page title and the navigation entry, seen in `D5-resume-intro-ar.png`), while the proposal in row 9 was written with **المنضبط**. Please choose one for the whole product; the proposals follow your choice.
- **D.** Row 14 (the stop-work case title) is written by the server. Translating it needs a code change in addition to the wording.
- **E.** A static search also found English-only error messages in code that were **not reached** in the walkthrough (for example "Permit is no longer Approved. Reload before activation." in `active-permits.js`). They are not listed here because they did not appear; a reviewer exercising error cases may meet more.
- **F.** The `/resources/` address returned "not found" on the demonstration host; no page was reached there.

## 3. What is needed from the reviewer

1. Read section 1 (already applied) and section 2 (proposed) and mark each row.
2. Say whether the Arabic title wording of the notice should match the English word for word.
3. Choose المنضبط or المضبوط (note C) and the words in rows 17 and 18.
4. Say whether the proposals in P3 should be applied or left.

## 4. Review log (to be completed by the reviewer — Claude has not filled and will not fill this)

| Reviewer name and qualification | Date | Scope reviewed (sections) | Decision (accepted / changes listed) | Signature or confirmation |
|---|---|---|---|---|
| | | | | |
