# 33 — Release A: Arabic Review Table (A1 entries and A2 notice)

- **Purpose:** material for the fluent-speaker review of the Arabic added by tickets A1 and A2.
- **Status:** FINAL OUTCOME RECORDED in section 5: the wording applied to the application on 2026-11-11.
  Sections 0–4 are the review history that led to it and were written before anything was applied.
- **Updated 2026-11-11** with the demo owner's review decisions (section 0). The current-text columns and
  the original A1 wording are unchanged.
- **Date:** 2026-11-11. Baseline `cfefc6d` (A1) plus the uncommitted A2 working tree.
- **Who wrote the recommendations:** Claude (an AI model), not a fluent human reviewer. They are
  suggestions for the reviewer to accept, change or reject. They do not satisfy the ticket's requirement
  for a fluent-speaker review.

## 0. Review decisions (2026-11-11)

| # | Decision | Effect on this document |
|---|---|---|
| R1 | A2 stays uncommitted until the final Arabic wording has had a fluent-speaker review. | None of the wording below is applied. |
| R2 | The proposed bilingual wording is the candidate for final review, with equivalent English and Arabic meaning. | Section 1.1 gives the candidate with English rewritten to match. |
| R3 | No separate QR notice title unless an accessibility or design need is demonstrated. | The proposed QR title is not carried forward. No such need has been shown. |
| R4 | No wording may imply that an indirect IoT or sensor integration exists. | "اتصال مباشر" is dropped from the safety-centre sentence (section 2, entry 12). |
| R5 | A2-Q1 is a separate change and commit after A2. | See report 34. |

What the fluent reviewer is asked to do: confirm or correct the candidate text in sections 1.1 and 2.1,
and accept, change or reject each recommendation in section 3.

## 1. A2 notice: current text and the demo owner's proposal

| Part | English (current) | Arabic (current, implemented) | Arabic (demo owner's proposal) |
|---|---|---|---|
| Main title | Demonstration | عرض تجريبي | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Main body | Demonstration environment for training and evaluation only. All data is synthetic. Nothing here authorizes real work. | بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط. جميع البيانات غير حقيقية. لا شيء هنا يُعدّ تصريحًا بتنفيذ عمل فعلي. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقّق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR title | (none: the QR sentence follows the main body in the same line) | (none) | نتيجة تحقق من نظام تجريبي |
| QR body | This verification result comes from a demonstration system. Do not start or resume work based on it. | نتيجة التحقق هذه صادرة عن نظام عرض تجريبي. لا تبدأ العمل ولا تستأنفه بناءً عليها. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

### 1.1 Candidate for final review

Arabic as proposed by the demo owner; English rewritten so both say the same thing (R2); no QR title (R3).

| Part | English (candidate) | Arabic (candidate) |
|---|---|---|
| Title | Demonstration — not for real work permits | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here is authorization to start or resume real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقّق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence (after the body, QR verification only) | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

How the earlier points were settled:

| Point raised | Outcome |
|---|---|
| English and Arabic would differ | Settled by R2: the English candidate above now carries the same clauses. |
| QR title is a structural change | Settled by R3: not introduced. |
| "بيئة" vs "نظام" for the same thing | Settled: with the QR title gone, only "بيئة عرض تجريبي" remains. The English says "environment" in both places. |
| "اصطناعية" vs "غير حقيقية" for synthetic | Candidate uses "اصطناعية". Reviewer to confirm. |
| Spelling "تحقّق" / "التحقق" | Open. Reviewer to choose one form. |
| Length on phones | Open. The candidate is longer than the implemented text; not measured. To be checked when applied. |

Applying the candidate would touch the six wording constants in `Security/DemoDisclosure.cs` and the same
strings in the A2 tests. No markup change is needed. The A2 server test and the full acceptance run would
be repeated at A2 final verification.

## 2. Safety-centre sentence: current text and the demo owner's proposal

This sentence appears in two forms: on its own as the page's static text (A2 working tree), and as the
second half of entry 12 below (A1, committed).

| English | Arabic (current) | Arabic (demo owner's proposal) |
|---|---|---|
| No IoT feed is connected, and a recorded item does not authorize work. | لا يوجد ربط ببيانات مستشعرات، ووجود السجل لا يعني السماح ببدء العمل. | لا يوجد اتصال مباشر ببيانات المستشعرات، ولا يُعدّ تسجيل معلومات السلامة إذنًا ببدء العمل. |

### 2.1 Candidate for final review

"مباشر" is removed (R4): "direct connection" could be read as implying an indirect one exists.

| | English | Arabic (candidate) |
|---|---|---|
| As committed | No IoT feed is connected, and a recorded item does not authorize work. | لا يوجد اتصال ببيانات المستشعرات، ولا يُعدّ تسجيل معلومات السلامة إذنًا ببدء العمل. |
| English alternative, if exact equivalence is wanted | No IoT or sensor data feed is connected, and recording safety information is not authorization to start work. | (same Arabic) |

One equivalence gap remains for the reviewer and demo owner: the committed English says "a recorded item"
and the Arabic candidate says "recording safety information". Either the Arabic is accepted as a fair
rendering, or the English alternative is adopted. The English alternative would change A1's committed
English text (the page, entry 12's key and the A1 tests), so it is a wording decision, not a translation
fix.

"لا يُعدّ … إذنًا" now matches the A2 notice candidate. Entry 16 below uses the same phrase.

## 3. The 17 A1 translation entries

All 17 are `runtime` entries in `wwwroot/shared/locales/ar.json`, added by commit `cfefc6d`. The English
column is the source key and the text shown in English. "No change" means I found nothing to correct, not
that a fluent reviewer has approved it.

| # | Where it appears | English source | Current Arabic | Recommended correction | Reason |
|---|---|---|---|---|---|
| 1 | Dashboard badge, all roles | Server records | سجلات الخادم | No change | |
| 2 | Worker dashboard note | Your permits, read from the SafePermit server for your signed-in account. | تصاريحك كما تُقرأ من خادم SafePermit لحسابك المسجَّل دخوله. | هذه تصاريحك كما وردت من خادم SafePermit للحساب الذي سجّلت الدخول به. | "لحسابك المسجَّل دخوله" is a stiff literal rendering of "signed-in account". |
| 3 | Reviewer dashboard note | Permits your account is allowed to see, read from the SafePermit server. | التصاريح التي يُسمح لحسابك برؤيتها، مقروءة من خادم SafePermit. | التصاريح المسموح لحسابك بالاطّلاع عليها، كما وردت من خادم SafePermit. | "مقروءة من" is a literal rendering of "read from". Optional. |
| 4 | Dashboard chart empty state | No permits to show yet. | لا توجد تصاريح لعرضها بعد. | No change | |
| 5 | Dashboard metrics note | Computed from the permits your account can see on the SafePermit server. | محسوبة من التصاريح التي يستطيع حسابك رؤيتها على خادم SafePermit. | محسوبة من التصاريح المسموح لحسابك بالاطّلاع عليها على خادم SafePermit. | Same phrase as entry 3 for the same idea; "can see" here means permitted, not able. |
| 6 | Profile, email note | Changing the sign-in email is not available in this version. | تغيير بريد الدخول غير متاح في هذا الإصدار. | تغيير بريد تسجيل الدخول غير متاح في هذا الإصدار. | The field label on the same page is "بريد تسجيل الدخول". |
| 7 | Profile, password note | Your password is checked and changed on the SafePermit server. | يتم التحقق من كلمة المرور وتغييرها على خادم SafePermit. | يجري التحقق من كلمة المرور وتغييرها على خادم SafePermit. | Style only ("يتم" is often avoided in formal copy). Optional. |
| 8 | Permit not found | No permit with this ID is available to your account. | لا يوجد تصريح بهذا الرقم متاح لحسابك. | No change | Matches the existing "رقم التصريح". |
| 9 | Permit status not found | No record for this permit is available to your account. Status, validity, approvals and blockers cannot be verified. | لا يوجد سجل لهذا التصريح متاح لحسابك. لا يمكن التحقق من الحالة أو الصلاحية أو الاعتمادات أو الموانع. | لا يوجد سجل لهذا التصريح متاح لحسابك. لا يمكن التحقق من حالته أو مدة سريانه أو الموافقات عليه أو موانعه. | **Substantive.** "الصلاحية" also means "permission/privilege" in this application ("صلاحيات"), so "validity" is ambiguous. "الموافقات" is the existing label for "Approvals". |
| 10 | Admin review, permit not found | The requested permit is not available to your account. No decision can be recorded. | التصريح المطلوب غير متاح لحسابك. لا يمكن تسجيل أي قرار. | No change | |
| 11 | Admin settings intro (server mode) | Saved on the SafePermit server. Permit rules are fixed (approval order, risk limits, automatic expiry, a note on every decision). These settings change: the default and maximum length of new tasks, which Admin notifications you receive and when an expiry alert appears, and the support contact shown in the account menu. | تُحفظ على خادم SafePermit. قواعد التصاريح ثابتة (ترتيب الاعتماد وحدود المخاطر والانتهاء التلقائي وملاحظة لكل قرار). ما تغيّره هنا: المدة الافتراضية والقصوى للمهام الجديدة، وأي إشعارات أدمن تصلك ومتى يظهر تنبيه الانتهاء، وجهة الدعم المعروضة في قائمة الحساب. | تُحفظ على خادم SafePermit. قواعد التصاريح ثابتة (ترتيب الموافقات، وحدود المخاطر، والانتهاء التلقائي، وملاحظة مع كل قرار). ما يمكنك تغييره هنا: المدة الافتراضية والقصوى للمهام الجديدة، وإشعارات المسؤول الإداري التي تصلك، وموعد ظهور تنبيه الانتهاء، وجهة الاتصال بالدعم المعروضة في قائمة الحساب. | "أدمن" is a colloquial transliteration; the application's label for Admin is "المسؤول الإداري". "ترتيب الموافقات" is the term used elsewhere on the same settings page. "وجهة الدعم" reads as "support destination". See note A. |
| 12 | Safety risk command centre (server mode) | Safety records on this page are saved on the SafePermit server. No IoT feed is connected, and a recorded item does not authorize work. | تُحفظ سجلات السلامة في هذه الصفحة على خادم SafePermit. لا يوجد ربط ببيانات مستشعرات، ووجود السجل لا يعني السماح ببدء العمل. | تُحفظ سجلات السلامة في هذه الصفحة على خادم SafePermit. لا يوجد اتصال ببيانات المستشعرات، ولا يُعدّ تسجيل معلومات السلامة إذنًا ببدء العمل. | Second sentence is the candidate in section 2.1 (R4: no "مباشر"). |
| 13 | Safety suite button | Save record | حفظ السجل | No change | |
| 14 | Safety suite confirm dialog | Delete this record? | حذف هذا السجل؟ | هل تريد حذف هذا السجل؟ | A confirmation question reads more naturally as a full question. Optional. |
| 15 | Corrective-action verification | Review the documented corrective-action evidence before you verify. The verification is recorded on the server under your account; it is not an independent audit. | راجع الأدلة الموثقة للإجراء التصحيحي قبل التحقق. يُسجَّل التحقق على الخادم باسم حسابك، وهو ليس تدقيقًا مستقلًا. | No change | |
| 16 | Permit safety gate check | Check a submitted permit against open safety gates, stop-work, isolation, residual risks and SIMOPS. This check is guidance only and does not authorize work. | افحص تصريحًا مُرسلًا مقابل بوابات السلامة المفتوحة وإيقاف العمل والعزل والمخاطر المتبقية وتعارض الأعمال المتزامنة. هذا الفحص إرشادي فقط ولا يعني السماح ببدء العمل. | تحقّق من تصريح مقدَّم في ضوء بوابات السلامة المفتوحة، وأوامر إيقاف العمل، والعزل، والمخاطر المتبقية، وتعارض العمليات المتزامنة (SIMOPS). هذا الفحص إرشادي فقط، ولا يُعدّ إذنًا ببدء العمل. | "مقابل" is a literal "against". "مُرسلًا" means "sent"; a permit is "مقدَّم". The application's existing term is "تعارض العمليات المتزامنة (SIMOPS)". Last clause aligned with entry 12. |
| 17 | Controlled resume heading (server mode) | HSE review | مراجعة الصحة والسلامة والبيئة | No change | Matches the existing term. |

Summary of the 17:

- No recommended change: 7 entries (1, 4, 8, 10, 13, 15, 17).
- Optional style changes: 3 entries (3, 7, 14).
- Recommended changes: 6 entries (2, 5, 6, 9, 11, 16).
- Follows the demo owner's proposal: 1 entry (12).

Entry 9 is the only one where the current Arabic could be misread.

### Notes

**A. Entry 11 has two siblings.** The "Permit rules are fixed (…" sentence also exists as the page's
neutral static text (`strings` entry `admin.settings.configure_safepermit_defaults_…`) and as the
local-mode sentence beginning "تُحفظ في هذا المتصفح فقط" (A2 working tree). Any correction to entry 11
should be made to all three so the modes do not drift apart.

**B. Terminology the reviewer should settle once.** The locale file uses both "اعتماد" (79 strings) and
"موافقة" (322) for approval, and both "بريد الدخول" (6) and "بريد تسجيل الدخول" (5). These predate A1. My
recommendations follow the more common form; a project-wide choice is outside A1 and A2.

**C. Not in this table.** A1 also changed English wording on the pricing, request-demo and contact pages
and in several scripts. The ticket asked for the 17 locale entries; Arabic outside the locale file was
not reviewed here.

## 4. What applying any of this would involve

Nothing here is authorised to be applied. If corrections are approved:

- Entries 1–17 are committed (`cfefc6d`), so corrections are a new change to `ar.json`, and to the tests
  that assert Arabic text (`tests/server/a1-storage-notices.test.cjs`,
  `tests/a1-storage-notices-local.test.cjs`, `tests/a2-static-fallbacks.test.cjs`).
- A2 wording changes are described at the end of section 1.1.
- Either is a code change, so the complete acceptance suite would need to be run again, with approval.

## 5. Final outcome (2026-11-11): what was applied

The demo owner supplied the final wording for the A2 notice and the safety-centre sentence, and instructed
that the 17 A1 entries be corrected where clearly justified. This section records what is now in the
application. Sections 0–4 above are kept as the review history; where they differ from this section, this
section is what was applied.

**Who reviewed what.** The final A2 notice wording and the Arabic safety-centre sentence are the demo
owner's text, applied verbatim. The corrections to the A1 entries were chosen by Claude (an AI model)
from the recommendations in section 3. **No independent fluent-speaker or professional-translator review
of any of this Arabic is on record.** If one took place outside this repository, it is not documented
here.

### 5.1 A2 notice, as applied

| Part | English | Arabic |
|---|---|---|
| Title | Demonstration — Not for Real Work Authorization | عرض تجريبي — غير مخصص لتصاريح العمل الفعلية |
| Body | This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work. | هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه. |
| QR sentence (after the body, QR verification only, no title) | This verification result comes from a demonstration environment. Do not rely on it to start or resume real work. | نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه. |

Notes on equivalence, recorded and not changed:

- The English title says "Not for Real Work Authorization"; the Arabic title says "not intended for real
  work permits". The sense is the same, the wording is not word-for-word.
- "تحقق" is now written without shadda in both the body and the QR sentence, which settles the spelling
  point raised in section 1.1.

### 5.2 Safety-centre sentence, as applied

| English (unchanged) | Arabic |
|---|---|
| No IoT feed is connected, and a recorded item does not authorize work. | لا توجد تغذية بيانات متصلة من أجهزة إنترنت الأشياء (IoT)، ولا يُعدّ أي سجل إذنًا بتنفيذ العمل. |

Applied in both places it occurs: the neutral sentence on its own, and the second sentence of entry 12.
It names no "direct" connection, so it does not suggest an indirect one. It replaces the candidate in
section 2.1, and its "any record" matches the English "a recorded item", which closes the equivalence gap
noted there.

### 5.3 The 17 A1 entries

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

Eight entries corrected (2, 3, 5, 6, 9, 11, 12, 16); nine unchanged. Entry 16 differs slightly from the
recommendation in section 3: "إيقاف العمل" was kept as in the English ("stop-work") without adding
"أوامر", and the last clause uses "إذنًا بتنفيذ العمل" to match the demo owner's safety-centre sentence.

No English text was changed by any of these corrections. The original A1 Arabic remains in commit
`cfefc6d` and in the "Current Arabic" column of section 3.

### 5.4 Still outstanding

- An independent fluent-speaker review of the applied Arabic (5.1–5.3), if the project requires one on
  record.
- The project-wide terminology choices in note B (اعتماد / موافقة, بريد الدخول / بريد تسجيل الدخول) outside
  these entries.
- Arabic outside the locale file (note C).
