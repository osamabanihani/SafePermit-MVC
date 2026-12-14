# نموذج البيانات وقواعد السيرفر — 2026-11-04

يكمل هذا الملف [BACKEND-HANDOFF-2026-10-30.ar.md](BACKEND-HANDOFF-2026-10-30.ar.md) ويغطي ما أُضيف بعده: المهام (Tasks) والأخطار المخططة وتوصية موظف السلامة، تقرير العمل النهائي، الانتهاء التلقائي، قاعدة LOTO، وإعدادات الأدمن. كل ما هنا مستخرج من كود الواجهة الحالي، وليس من خدمة تعمل.

**الحدود:** لا يوجد سيرفر ولا قاعدة بيانات في هذا المشروع (الحزمة القديمة مؤرشفة خارجه بطلب صاحب المشروع). الجداول أدناه **اقتراح** لبناء السيرفر، وليست مخططًا منشورًا أو مختبَرًا. القواعد في القسم 4 تُنفَّذ اليوم في المتصفح فقط، وأي مستخدم يستطيع تجاوزها منه؛ لذلك يجب أن يعيد السيرفر فرضها كلها.

## 1. من أين تأتي البيانات اليوم (localStorage) وإلى أين تذهب

| مفتاح المتصفح | المحتوى | يقابله في السيرفر |
| --- | --- | --- |
| `safePermitSubmittedPermits` (+ `safePermitSubmittedPermit` و`safePermitPermits` القديمان) | التصاريح المقدّمة | `permits` وجداولها الفرعية |
| `safePermitWorkAssignments:v1` | المهام | `tasks`, `task_workers`, `task_hazards`, `task_recommendations` |
| `safepermit:safety-suite:v1:<type>` | سجلات السلامة العشرة | القسم 2.5 |
| `safePermitAdminLifecycle` | نسخة مساعدة لحالة التصريح | لا تُنقل؛ الحالة من `permits.status` فقط |
| `safePermitAdminUsers` + بيانات الحسابات | المستخدمون | `users` (خدمة هوية) |
| `safePermitAdminSitesAreas`, `safePermitAdminPermitTypes` | المواقع والمناطق وأنواع العمل | `sites`, `areas`, `permit_types` |
| `safePermitAdminSettings` | إعدادات الأدمن | `admin_settings` |
| `safePermitAdminNotifications`, ملفات الإشعارات | الإشعارات | `notifications` |
| `safePermitContactMessages` | رسائل التواصل | `contact_messages` |
| مفاتيح المسودات (`safePermitDraft*`, الاسترجاع والإيصالات) | مسودات واجهة | تبقى في المتصفح أو `permit_drafts` اختياريًا، ولا تُعد سجلات رسمية |

لا ترحّل localStorage كاملًا. اكتب تحويلًا (DTO) صريحًا لكل جدول، واختبره، وتجاهل الحقول المشتقة (مثل `initialScore` و`residualScore`)؛ يحسبها السيرفر.

## 2. الجداول المقترحة

الأنواع تقريبية. كل جدول يحمل `id` وتواريخ الإنشاء والتعديل، والتعديلات تستعمل `version` للتعارض المتفائل. استخدم UTC مع منطقة وقت صريحة للمواقع.

### 2.1 الهوية والتكوين
- **users**: `id` (ثابت وغير قابل لإعادة الاستخدام)، `email` فريد، `name`، `role` (`Worker` | `Supervisor` | `Safety Officer` | `Admin`)، `status` (`Active` | `Disabled`)، `must_change_password`، مرجع بيانات اعتماد مشتقة على السيرفر. الواجهة تخزّن اليوم PBKDF2‑SHA‑256 محليًا؛ لا تنقل ذلك: الاشتقاق والتحقق على السيرفر.
  - الواجهة تستعمل `createdAt` ختمًا لتمييز حساب أُعيد إنشاؤه بنفس الرقم؛ السيرفر يكتفي بـ `id` ثابت لا يُعاد.
- **sites** (`id`, `name`, `active`) و**areas** (`id`, `site_id`, `name`, `active`).
- **permit_types**: `id` (`electrical`, `hot-work`, `height`, `confined`, `excavation`, `general`)، `active`. نوع معطّل لا يُقبل في مهمة جديدة.
- **admin_settings** (صف واحد لكل مؤسسة): `default_permit_validity` (بالساعات، الافتراضي 8)، `maximum_permit_duration` (بالساعات، الافتراضي 24)، اختيارات إشعارات الأدمن (`review_assignment`, `returned_rejected`, `final_approval`, `permit_expiry`)، `expiry_alert_minutes` (الافتراضي 30)، `support_email`. الواجهة تحفظ أيضًا `autoExpirePermits` و`requireDecisionConfirmation` و`requireActivationConfirmation` و`requireClosureComment` و`riskPolicy`، لكنها قواعد ثابتة تُعرض كـ"مفعّلة دائمًا" ولا تُغيّر السلوك؛ لا تجعلها خيارات على السيرفر. هذه الحقول وحدها تؤثر على السلوك؛ الانتهاء التلقائي وإعادة فحص التفعيل وملاحظة الإغلاق قواعد ثابتة لا تُعطَّل بإعداد.

### 2.2 المهام والأخطار المخططة
- **tasks**: `id`، `title` (≤80)، `description` (≤500)، `permit_type`، `site_id`، `area_id`، `start_at`، `end_at`، `supervisor_id`، `stage`، `released_at`، `created_at`، `version`.
  - `stage`: `awaiting-safety` → (`recommended` | `returned`) → `released`. المهمة القديمة بلا `stage` تُعامل كـ `released`.
- **task_workers**: `task_id`, `worker_id` (من 1 إلى 50، كلهم Worker فعّال وقت الإنشاء). لكل عامل تصريح منفصل.
- **task_hazards**: `task_id`, `position`, `hazard` (3–200)، `controls` (10–500)، `initial_likelihood`, `initial_severity`, `residual_likelihood`, `residual_severity` (1–5)، `source = 'baseline'`. من 1 إلى 20 خطرًا. الدرجات `initial_score = L×S` و`residual_score` تُحسب على السيرفر.
- **task_recommendations** (سجل لا يُحذف): `task_id`, `decision` (`recommended` | `returned`), `comment`, `by_id`, `at`, `changed` (هل عدّل الموظف الأخطار)، لقطة الأخطار المرسَلة. التعليق إلزامي عند الإعادة (5 أحرف على الأقل).

### 2.3 التصاريح
- **permits**: `id` (`PTW-…` يخصصه السيرفر؛ `PTW-1000` إلى `PTW-1200` محجوزة للعينات)، `task_id` اختياري، `owner_id` (العامل)، `status`، `revision` (يزيد عند كل تصحيح)، `version`، حقول Basic Info (`permit_type`, `work_title`, `description`, `site_id`, `area_id`, `supervisor_id`, `worker_count` 1–50, `start_at`, `end_at`)، `requires_loto`، `closed_at`, `closed_by`, `closure_note`, `closed_without_report`، `closure_request`.
  - الحالات: `Draft`، `Pending Supervisor Review`، `Pending Safety Review`، `Pending Admin Approval`، `Approved`، `Active`، `Returned for Correction`، `Rejected`، `Stopped`، `Closed`، `Cancelled`، **`Expired`** (جديدة). العقد الحالي لا يذكر `Cancelled` ولا `Expired`؛ صُحّح في هذه النسخة.
- **permit_hazards**: `permit_id`, `position`, `hazard`, `controls`, الدرجات الأربع، `source` (`baseline` للمخطط من المهمة ولا يُحذف، أو `worker`).
- **permit_checklist_answers**: `permit_id`, `item_key`, `answer`, `template_version`. عنصر LOTO له قاعدة خاصة (القسم 4).
- **permit_decisions**: `permit_id`, `cycle`, `role`, `decision` (`approve` | `return` | `reject`), `reviewer_id`, `rationale`, `from_status`, `to_status`, `at`. دورة التصحيح تؤرشف السابقة وتمسح قرارات الدورة الحالية.
- **permit_audit** (إلحاق فقط، غير قابل للتعديل): `permit_id`, `type`, `from_status`, `to_status`, `actor_id`, `system` (منطقي)، `reason`, `at`. الأنواع المستعملة: `PERMIT_ACTIVATED`, `PERMIT_CLOSED`, `PERMIT_CANCELLED`, **`PERMIT_EXPIRED`** (بـ `system = true`)، **`COMPLETION_REPORT_SUBMITTED`**, `_RESUBMITTED`, `_WITHDRAWN`, `_ACKNOWLEDGED`, `_RETURNED`. وقيد `withoutReport` عند الإغلاق بالاستثناء.

### 2.4 تقرير العمل النهائي
- **completion_reports**: `permit_id`, `revision`, `status` (`Submitted` | `Returned` | `Acknowledged`)، `work_completed` (`yes` | `partial`)، `unplanned_had`, `unplanned_description` (≥5 إن وُجد)، `incident_level` (`none` | `near-miss` | `incident`)، `incident_description` (≥10 إن لم يكن `none`)، `site_safe` (يجب `true`)، `notes` (≤500)، `submitted_by`, `submitted_at`. النسخ السابقة تبقى صفوفًا قديمة (`history`).
- **completion_report_hazards**: `report_id`, `hazard`, `controls`, `controls_worked` (`yes` | `partly` | `no`), `comment` (≥5 إن لم تكن `yes`). صف لكل خطر مخطط في التصريح.
- **completion_report_reviews**: `report_id`, `decision` (`acknowledge` | `return`), `comment` (≥5 عند الإعادة)، `reviewer_id`, `at`.

### 2.5 سجلات السلامة (Command Center)
عشرة أنواع: `risks`, `zones`, `gates`, `conflicts`, `indicators`, `isolations`, `passports`, `incidents`, `actions`, `stopworks`. الحقول المشتركة: `id`, `title` إلزامي، `status`, `permit_id`, `area`, `owner`, `controls`, `severity`, `likelihood`, `residual_likelihood` (1–5)، `due`، التواريخ. اقتراح عملي: جدول واحد `safety_records(type, …)` للأنواع العامة، وجداول مستقلة لما له قواعد خاصة:
- **stop_works**: لا يُحذف أبدًا. إغلاقه لا يستأنف التصريح.
- **isolations**: `Verified` يتطلب دليلًا نصيًا.
- **incidents**: `Closed` يتطلب `closure_reviewer` و`closure_evidence` وإجراءً تصحيحيًا واحدًا على الأقل، وكل الإلزامي منها `Verified`.
- **corrective_actions**: `incident_id` اختياري، `mandatory`، `priority`، `verified_by`, `verified_at`, `verification_evidence`, `verification_history`. المرتبط بحادث لا يُحذف ولا يُعاد فتحه من شاشة الامتثال.
- **passports**: `due` بصيغة `YYYY-MM-DD`.
- **resume_requests**: `permit_id`, `requested_by`, `rationale`, `status`, `decision`, `reviewer_id`, `evidence`, `at`.
الواجهة اليوم تسمح بحذف المخاطر والعزل والتعارضات وغيرها؛ على السيرفر استعمل حذفًا ناعمًا ومنع الحذف عمّا يعمل كسجل تدقيق.

### 2.6 غيرها
`notifications` (حالة القراءة لكل مستخدم)، `contact_messages` (للأدمن)، `attachments` (غير منفّذ أصلًا: رفع آمن وفحص وتفويض تنزيل وسياسة احتفاظ).

## 3. آلات الحالة

**التصريح:** `Draft` → `Pending Supervisor Review` → `Pending Safety Review` → `Pending Admin Approval` → `Approved` → `Active` → `Closed`. جانبيًا: `Returned for Correction` (يبدأ دورة جديدة)، `Rejected`، `Stopped` (يحفظ الحالة السابقة؛ الاستئناف عبر قرار HSE وليس بإغلاق سبب التوقف)، `Cancelled`، و`Expired` (قرار نظام فقط). لا يتجاوز دورٌ مرحلةَ دور آخر.

**المهمة:** `awaiting-safety` → `recommended` → `released`، أو `awaiting-safety` → `returned` → (المشرف يصلح ويعيد الإرسال) `awaiting-safety`. تغيير النطاق بعد التوصية يعيدها إلى `awaiting-safety`. بعد الإطلاق يُقفل نوع العمل والموقع والمنطقة.

**تقرير العمل:** (لا شيء) → `Submitted` → `Acknowledged`، أو `Submitted` → `Returned` → العامل يصحح ويقدّم من جديد (`revision` +1، وفي التاريخ). السحب مسموح قبل المراجعة فقط.

## 4. قواعد يجب أن يفرضها السيرفر (لا تكفي الواجهة)

**الهوية والصلاحية**
1. الفاعل من الجلسة/التوكن فقط. لا تثق بـ `role` أو بريد أو مسار URL أو اسم مراجع مكتوب في الطلب.
2. كل مورد مقيّد بالمؤسسة والموقع والتكليف: العامل يرى مهامه المُطلَقة وتصاريحه فقط؛ المشرف المعيَّن على المهمة فقط يراجع تقريرها؛ مستخدم من مؤسسة أخرى لا يرى شيئًا.
3. حساب معطّل أو جلسة منتهية أو `must_change_password` يمنع كل API محمي عدا تغيير كلمة السر.

**التصاريح**
4. العدد 1–50؛ النهاية بعد البداية؛ الجدول الزمني ضمن `maximum_permit_duration`؛ لا مهمة بجدول انتهى.
5. إنشاء التصريح بأمر إنشاء فقط (لا upsert). المعرّف يخصصه السيرفر ولا يتصادم مع محجوز أو موجود. تصريح جديد لا يرث موافقات أو تدقيقًا من سجل Stopped/Active/Approved/Expired/Closed.
6. القرارات: المرحلة الحالية والدور الصحيح والأدلة وسبب القرار، ضمن معاملة واحدة مع `version`. التصحيح يزيد `revision`، يؤرشف الدورة، ويمسح قرارات الدورة الحالية.
7. المخاطر: الدرجات من 1 إلى 25 تحسب على السيرفر. الموافقة تتطلب خطرًا متبقيًا **أقل من 10 وأقل من الأولي**، ودرجة ناقصة لا تُعتبر منخفضة. الأخطار `baseline` لا تُحذف ولا تُعدَّل من العامل، وغيابها يمنع إكمال القائمة والتقديم.
8. **LOTO:** جواب `yes` على بند LOTO يتطلب عزلًا مسجلًا من مرحلة السلامة فصاعدًا (ليس عند المشرف)، وعلم `requires_loto` يعمل كما كان. الإغلاق يتطلب كل العزل المرتبط `Closed` أو `Resolved`.
9. **التفعيل:** يعيد السيرفر القراءة لحظة التنفيذ: `Approved` مع موافقات الأدوار الثلاثة المتسقة، Basic Info صالحة، خطر مقبول، قائمة مكتملة، وكل موانع السلامة مرفوعة (بوابات، عزل، كفاءة، SIMOPS، توقف). **لا تفعيل قبل وقت البداية.** لقطة الشاشة لا تُعتمد.
10. **الانتهاء:** مهمة مجدولة على السيرفر (وليس عند فتح صفحة) تحوّل `Approved` و`Active` و`Stopped` التي مضى وقت نهايتها إلى `Expired`، مع تدقيق `PERMIT_EXPIRED` بـ `system = true`. `Expired` نهائي للعمل، يحرّر المهمة لتصريح جديد، ويُتجاهل في SIMOPS. الأخطاء الوقتية تُحسم بوقت السيرفر لا الجهاز.
11. **الإغلاق:** ملاحظة من 10 أحرف على الأقل دائمًا. التصريح المرتبط بمهمة يُغلق فقط بعد `Acknowledged`، أو باستثناء صريح `without_report` يُسجَّل في التدقيق (`closed_without_report`). التصريح بلا مهمة يتبع المسار القديم.
12. **Stop‑Work والاستئناف:** التوقف يحفظ حالة سابقة وتدقيقًا. إغلاق سبب التوقف لا يستأنف. الاستئناف يتطلب أسباب توقف مغلقة، سببًا، طلبًا قائمًا، وقرار HSE بمراجع وأدلة وموانع مرفوعة؛ لا قرار مسبق التحديد. الرفض يبقي `Stopped`. الموافقة على عمل كان `Active` تعيده إلى `Pending Safety Review`، لا إلى `Active`.

**المهام**
13. إنشاء المهمة: مشرف فعّال، نوع عمل مفعّل، موقع ومنطقة فعّالان، عمال فعّالون، أخطار مخططة صالحة (القسم 2.2) بدرجة متبقية <10 و<الأولية. تبدأ `awaiting-safety`.
14. التوصية والإعادة من موظف السلامة فقط، من حالة `awaiting-safety`؛ الإعادة بتعليق. الإطلاق من المشرف بعد التوصية فقط. العامل لا يرى مهمة غير مُطلَقة.

**التقرير النهائي**
15. التقديم من العامل مالك التصريح فقط، على تصريح `Active` أو `Expired`، وبتقرير غير مقدَّم أو معاد. التحقق الكامل من القسم 2.4.
16. شبه حادث أو حادث يُنشئ سجل حادث واحدًا في سجل السلامة (حالة `Open`)؛ إعادة تقديم تقرير معاد لا تنشئ سجلًا ثانيًا لنفس الحدث. تعذّر إنشاء السجل لا يُسقط التقرير، لكن يجب أن يُنبَّه موظف السلامة.
17. المراجعة: المشرف المعيَّن فقط؛ الإعادة بسبب 5 أحرف على الأقل.

**السلامة**
18. إغلاق الحادث يتطلب مراجع إغلاق ودليلًا وإجراءات إلزامية موثّقة. التحقق من إجراء امتثال يتطلب مراجع HSE ودليلًا بـ 20 حرفًا على الأقل، ولا يتكرر.
19. بيانات سلامة تالفة أو غير قابلة للتحقق تُعامل كحاجز (fail closed)، ولا تُعتبر مجموعة فارغة.

## 5. واجهات HTTP مقترحة (أوامر مستقلة، لا PATCH عام)

مفصّلة في [API-CONTRACT-v10.json](API-CONTRACT-v10.json) (مقترح، غير موصول):
`POST /tasks`, `PATCH /tasks/{id}`, `POST /tasks/{id}/recommendation`, `/return`, `/resend`, `/release`؛ `GET/PUT /admin-settings`؛ `POST /permits/{id}/activate`, `/close`؛ `PUT /permits/{id}/completion-report`, `DELETE` (سحب)، `POST /permits/{id}/completion-report/review`. كلها: 401/403/404، 409 للتعارض، 422 لفشل القواعد، وidempotency للعمليات ذات الأثر.

## 6. ما يبقى خارج هذا الملف

مزوّد الهوية وتقنية السيرفر وأسماء المسارات النهائية لم تُحسم. المرفقات، البريد الفعلي، الإشعارات عبر الشبكة، والاختبارات البشرية (قارئ شاشة، Firefox/Safari، أجهزة حقيقية) وموافقة HSE الخاصة بالمنشأة أعمال قبول منفصلة. لا شيء هنا يثبت جاهزية إنتاج أو سلامة تشغيل صناعي.
