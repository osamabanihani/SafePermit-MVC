# 65 — Plan 62 / M0 + M1: تقييم SIMOPS استشاري (للقراءة فقط)

> الحالة: منفّذ ومُختبر محليًا (2026-12-01). **لم يُشغَّل قبول كامل (two-round acceptance) على هذا الكود**؛ دليل القبول الكامل على `edcc8aa` يسبق هذا العمل ولا يُوصف بأنه قبول له. النص العربي الجديد في اللوحة **غير مراجَع لغويًا**. التقييم استشاري ولا يمثّل موافقة HSE أو قرار سلامة.

## 1. M0 — خط الأساس والعقد (مؤكد من المصدر على HEAD `0f6d174`)

| البند | الوضع الحالي (لم يُغيَّر) |
|---|---|
| كشف التداخل | `SafetyService.OverlappingPairs(IReadOnlyList<Permit>)`: تداخل صارم `x.start < y.end && y.start < x.end`، نفس `WorkAreaId`، استثناء الأذونات ذات نفس `TaskId`، الطرف A هو الأصغر رقمًا. |
| الحالات الحيّة | `SafetyService.LiveStatuses`: PENDING_SUPERVISOR_REVIEW، PENDING_SAFETY_REVIEW، PENDING_ADMIN_APPROVAL، APPROVED، ACTIVE. |
| المنع | `ReviewAsync` يضيف blocker "SIMOPS conflict review required" عند وجود تعارض مسجّل غير منتهٍ أو تداخل مكتشف غير مسجّل. لم يُمس. |
| الفحص التشغيلي | `POST api/safety/records/conflicts/scan` يكتب `SimopsConflicts` (OPEN/AUTO) وتدقيق `SIMOPS_SCAN`. لم يُمس ويبقى المسار الوحيد الذي يكتب. |
| القراءة الحالية | `GET api/safety/records/conflicts` (VisibleAsync). |
| النطاق | `AccessContext.SiteScopeAsync(userId, role)`: null = شركة كاملة، مجموعة فارغة = لا يملك الدور، وإلا معرّفات المواقع. PLATFORM_OWNER بلا صلاحيات Admin/SafetyOfficer. |

### التغيير (delta) المقترح والمنفّذ
- **API**: `GET api/safety/simops/advisory` (قراءة فقط، `Cache-Control: no-store`).
- **النطاق**: Admin/SystemAdmin على مستوى الشركة أو SafetyOfficer على مستوى الشركة ← كل الشركة؛ SafetyOfficer محدد المواقع ← مواقعه فقط؛ كل الأدوار الأخرى (عامل، مشرف، مالك المنصة، مجهول) ← 403/401. لا تُقرأ أي معرّفات منظمة/موقع من العميل (تُتجاهل معاملات query).
- **التقييم**: تُجلب أذونات النطاق الحيّة أولًا (استعلام واحد محدود + CountAsync، AsNoTracking)، ثم يُطبَّق نفس المسند عبر `SafetyService.OverlappingPairs`، فلا اختلاف في الدلالات. لا يوجد N+1 ولا مقارنة كل-الأزواج غير محدودة.
- **الاستجابة**: `ruleVersion` (`simops-overlap/1`)، `evaluatedAt`، `state`، `notice`، `inputFingerprint`، `coverage` (النطاق، عدد الأذونات الحيّة في النطاق، عدد المقيَّم، الحدود، `limited`، الأزواج، الحالات الحيّة، الأذونات ذات البيانات الناقصة)، و`pairs[]` (الإذنان بإصدارهما وحالتهما ومنطقة العمل، فترة التداخل، السبب الدقيق، وسجل التعارض القائم كسياق فقط).
- **الحالات**: `POTENTIAL_OVERLAP_FOUND`، `NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA`، `INCOMPLETE_DATA` (NO_WORK_AREA، SCHEDULE_NOT_A_POSITIVE_INTERVAL)، وعدم التوفر = HTTP 503 (`SIMOPS_ADVISORY_UNAVAILABLE` أو `SIMOPS_ADVISORY_DISABLED` عبر `SimopsAdvisory:Enabled`، الافتراضي true)، وقِدَم النتيجة يحسبه العميل من `inputFingerprint` والزمن. لا تُستخدم عبارة "آمن/معتمد/مصرّح".
- **الحدود**: `DefaultMaxPermits=1000`، `DefaultMaxPairs=200`، ويُعلَن `coverage.limited`.
- **الواجهة**: لوحة `#simops-advisory` داخل Safety Risk Command Center تظهر فقط عند `#conflicts` في وضع الخادم؛ زر بتسمية استشارية؛ روابط إلى `permit-details`؛ حالات loading/empty/incomplete/error/retry؛ حماية من الاستجابات المتأخرة (`seq`)؛ تُعلَّم النتيجة "قديمة" بعد 5 دقائق أو بعد `safepermit:safety-updated` أو بعد انتهاء الفحص التشغيلي. EN LTR وAR RTL (غير مراجَع)، فاتح/داكن، مكتب/هاتف.

## 2. الملفات
- جديد: `src/SafePermit.Web/Permits/SimopsAdvisory.cs`، `src/SafePermit.Web/wwwroot/shared/js/simops-advisory-ui.js`، `tests/SafePermit.Web.Tests/PermitsTests.SimopsAdvisory.cs`، `tests/server/ui-simops-advisory.test.cjs`.
- معدَّل: `Security/AuthSetup.cs` (تسجيل الخدمة)، `safety/risk-command-center/index.html` (قسم + سكربت)، `suite.css` (أنماط `.sp-advisory*`).
- لم يُغيَّر: الفحص التشغيلي، blockers، LOTO، Stop Work، الإغلاق، قاعدة البيانات (لا migrations).

## 3. نتائج الاختبار الفعلية (Release، 2026-12-01)
| المجموعة | النتيجة |
|---|---|
| Backend (`SafePermit.Web.Tests`) | 744/744 ناجح (منها 10 اختبارات advisory جديدة) |
| Frontend (`tests/*.test.cjs`) | 570/570 |
| Server UI (`tests/server/*.test.cjs`) | 291/291 (يشمل الملف الجديد) |
| `tools/e2e-permits.cjs` | 40/40 |
| `ui-simops-advisory.test.cjs` بعد تعديل CSS الأخير | 8/8 |

تغطية الاختبارات: تداخل/عدم تداخل، الحدود (touching لا يُعدّ تداخلًا)، مناطق مختلفة، نفس المهمة، ترتيب الأزواج وعدم التكرار، الحالات الحيّة مقابل غير المدعومة، أدوار مرفوضة، موقع/منظمة أخرى، البيانات الناقصة، الفشل والتعطيل → 503، اكتمال الحدود، واجهة: نتيجة قديمة/متأخرة، 403/503/شبكة ثم التعافي، لوحة المفاتيح، RTL/داكن/هاتف بلا overflow، **عدم الكتابة** (لقطة حالة للأذونات والتعارضات والبوابات والعزل والموافقات والتدقيق قبل/بعد تقييمين متتاليين)، وبقاء الفحص التشغيلي والـ blockers كما هي.

الأدلة: `docs/qa/simops-m1/` (git-ignored): لقطات EN فاتح مكتب (نتيجة وخطأ)، AR داكن مكتب وهاتف، EN فاتح هاتف، وسجلات التشغيل.

## 4. القيود المعروفة (صريحة)
- M1 يقتصر على Admin/SystemAdmin وSafetyOfficer؛ لا عرض محدود للعامل/المشرف بعد.
- كيانات بلا `WorkAreaId` أو بفترة غير موجبة تُقيَّم بالمسند نفسه لكن تُبلَّغ كـ INCOMPLETE.
- مسارا التعطيل والفشل مختبران على مستوى instantiation للـ controller وليس عبر مضيف ثانٍ.
- اختبارات API كُتبت بعد الخدمة (لم يُرصد red أولًا).
- تحذير تصميم قديم (`.risk-warning`، commit `fb39eac`) لم يمس؛ أُصلح ما أضفناه فقط (حدود الإشعارات) دون أي suppression.
- النص العربي غير مراجَع؛ لا قبول كامل على الكود الجديد؛ لا M2 (إعادة تقييم خلفية/إشعارات) ولا M3 (LOTO).
