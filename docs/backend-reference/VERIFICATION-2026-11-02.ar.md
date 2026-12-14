# متابعة فحص المشروع — 2026-11-02

## النتيجة

نجح تشغيل MVC واتصاله بقاعدة SQL Server المحلية من نفس إعدادات المشروع المستخدمة في Visual Studio.
هذا فحص للتطبيق عبر Kestrel؛ لم يُشغّل المصحح F5 داخل Visual Studio خلال هذه الجولة.
**الربط التشغيلي للنماذج والمستخدمين والتصاريح بالقاعدة لم يكتمل بعد.** لا يمكن اختبار دورة تصريح
SQL كاملة أو حساب حقيقي حتى تنفيذ endpoints والخدمات وربط الواجهة؛ لم أنشئ مستخدمًا وهميًا لإخفاء ذلك.

## إصلاح فعلي

- `Data/ApplicationDbContext.cs`: توحيد حماية الحفظ عبر SaveChanges وSaveChanges(bool)
  وSaveChangesAsync(token) وSaveChangesAsync(bool, token).
- منع تجاوز حماية الأدلة عند تعطيل AutoDetectChanges، وفحص المنع قبل تعديل timestamps/version
  لسجلات أخرى في الدفعة. تبقى قيمة Version الأصلية للمقارنة ويحسب الإصدار الجديد منها مرة واحدة.
- لم تتغير سياسة منع تعديل review cycles الحالية؛ إغلاق الدورة المشروع يحتاج خدمة صريحة لاحقًا.
- أضيف مشروع `tests/SafePermit.PersistenceChecks` للحل: 52 سيناريو ناجحًا دون اتصال أو كتابة SQL،
  باستخدام interception لمنع persistence. هذا executable regression runner وليس مشروع dotnet test.
- أضيف `Data/LocalReadinessVerifier.cs` وأمر `--verify-local-readiness` لفحص القاعدة المحلية
  بأوامر SELECT فقط. لا يهيئ أو يصلح أو يرحّل القاعدة، ولا يعرض محتوى المستخدمين أو رسائل الاتصال.

## الفحوص الفعلية

| الفحص | النتيجة |
|---|---|
| البناء النهائي | صفر أخطاء وصفر تحذيرات |
| سيناريوهات حماية الحفظ والاتصال المسموح | 52 ناجحة؛ بدون اتصال SQL |
| اتصال التطبيق | القاعدة المحلية SafePermitMvc_Sandbox_20261101، Windows Authentication |
| جداول النموذج | 58، إضافة إلى جدول migrations |
| علاقات FK | 178؛ لا علاقة معطلة أو غير موثوقة |
| فحص السجلات اليتيمة | 178 علاقة، صفر مخالفات حاليًا |
| وجود الأعمدة وإلزاميتها | لا اختلاف مقابل نموذج EF الحالي |
| migrations | migration الأول مطبق، ولا migrations معلقة |
| المستخدمون والتصاريح | صفر مستخدمين، صفر تصاريح |
| المرجعيات | 9 أدوار و57 صلاحية |
| المسارات والمتصفح | 55 مسارًا و106 زيارات: desktop EN/light وmobile AR/dark |
| الملفات الأصلية | 498 hash مطابقًا؛ لم يتغير Frontend الأصلي |
| حدود HTTP | status يؤكد prototype-local؛ business API وsystem/login غير موجودين بعد |

فحص وجود الأعمدة/nullability ليس مقارنة كاملة لأنواع SQL والقيم الافتراضية وكل القيود.
فحص orphan في جداول تشغيلية فارغة لا يثبت قواعد الاعتماد أو المعاملات المتزامنة.

## إعادة الفحص

من مجلد الحل:

```powershell
dotnet build
dotnet run --project tests/SafePermit.PersistenceChecks
dotnet run --no-build --project src/SafePermit.Web --no-launch-profile -- --verify-local-readiness --Logging:LogLevel:Default=Warning
dotnet ef migrations has-pending-model-changes --project src/SafePermit.Web --no-build
```

للمتصفح، شغّل مشروع الويب بملف التشغيل http ثم `node tools/verify-mvc.cjs`.
الأدلة الجديدة في `docs/qa/local-readiness-2026-11-02.json` و`docs/qa/mvc-verification.json`.

## ما يزال يمنع الجاهزية

يبقى تقرير `READINESS-AUDIT-2026-11-02.ar.md` مرجعًا للنواقص، مع تحديث بند حماية SaveChanges
بالإصلاح أعلاه وإضافة regression runner. لا توجد بعد اختبارات أعمال/HTTP لدورة خلفية مكتملة.

1. دخول Identity فعلي، إعداد أول مسؤول، تغيير السر أول مرة، والتحقق من الصلاحيات/العضوية/الموقع من السيرفر.
2. endpoints وخدمات تحفظ بيانات الفورمات في SQL بدل LocalStorage.
3. ضمانات uniqueness المشروطة الخمسة وقواعد الأعمال ومعاملات المراجعات والتفعيل والإيقاف.
4. حماية التاريخ من التعديل المباشر أو bulk SQL، وimmutability للقرارات المكتملة، وإغلاق الدورة مرة واحدة.
5. اختبارات متزامنة وحفظ حقيقي وتفويض ورفض العمليات غير المسموحة؛ تنفيذها يتطلب الخدمات غير الموجودة بعد.

لم أطبّق migration أو أغيّر بيانات أو أنشئ حسابًا. توقفت نسخة الويب المؤقتة بعد الفحص لتجنب
تعارض المنفذ عند تشغيل المشروع من Visual Studio؛ خدمة SQL Server بقيت كما هي.
