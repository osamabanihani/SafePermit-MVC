# SafePermit MVC — النسخة المستقلة

تحديث القبول النهائي: نجحت جولتان كاملتان متتاليتان واختبار الاستعادة المعزول على نفس الجهاز. [النتائج والنطاق وحدود الفحص](docs/mvc/FINAL-ACCEPTANCE-2026-12-15.ar.md).

هذه نسخة مستقلة من `C:/Users/user/Desktop/SafePermit-Backend-Ready` عند commit `f80be38faae44a16802efff3e76e732f9bc803d4`.
النسخة الأصلية لم تتغير. لم يُنسخ تاريخ Git أو أسرار الأصلية. وافق المالك في 15 ديسمبر على نشر هذه النسخة المستقلة في الريبو العام `osamabanihani/SafePermit-MVC`؛ قاعدة العرض المنفصلة وأسرارها خارج المستودع. كود التطبيق المختبر عند `c9da36b`؛ تحديثات وثائق النشر لاحقة له ولا تغيّر ذلك الكود.

اكتملت إصلاحات تدقيق 14 ديسمبر: [النتائج النهائية وما عولج](docs/mvc/FIXES-2026-12-14.ar.md). النسخة الجارية على <http://127.0.0.1:5285> تستعمل runtime خاصًا بإصدار 10.0.16، دون تحديث runtime الأصلية.

[تسليم النسخة ومراجعة الأدوار والدورة الجديدة PTW-1210](docs/mvc/HANDOVER-2026-12-14.ar.md) يتضمن الحسابات وتعليمات التشغيل والاستعادة وملاحظات المراجعة البصرية.

## ما الذي تغير؟

- أصبحت الصفحات الـ74 ملفات Razor في `src/SafePermit.Web/Views`.
- يجمع `_Layout.cshtml` بنية المستند وأقسام Head وScripts، مع الاحتفاظ بتنسيق الصفحات وسلوكها.
- توجد Controllers للصفحات حسب Public وAuth وWorker وSupervisor وSafety وAdmin وPlatformOwner.
- أصبحت أجزاء navbar وfooter وpublic-footer عبارة عن Partial Views. تستمر عناوين جلبها القديمة في العمل.
- بقيت Models وقواعد الأعمال وControllers الخاصة بالـAPI والمصادقة وقواعد البيانات كما كانت.
- تستخدم الواجهات Razor للعرض، وتستمر التفاعلات وقراءة بيانات الأعمال عبر JavaScript والـAPI الموجودين؛ لم تتغير عقود البيانات.
- بقي `wwwroot` للصور والخطوط وCSS وJavaScript. لم تعد صفحات التطبيق HTML ثابتة داخله.
- بقيت عناوين الصفحات السابقة، بما فيها `/index.html`، وتُعرض الآن من MVC.

## فتح المشروع وتشغيله

استعمل اللانشر أدناه لتشغيل قاعدة العرض المعتمدة. أوامر `dotnet` الأخرى في هذا الملف تخص جلسة PowerShell داخل مجلد MVC، مع SDK 10.0.405 الخاصة به:

```powershell
$mvcSdk = "$env:LOCALAPPDATA\SafePermit\mvc-runtime-10.0.16"
$env:PATH = "$mvcSdk;$env:PATH"
$env:DOTNET_ROOT = $mvcSdk
```

هذا الإعداد لهذه الجلسة فقط. طريقة بناء المنشور المستقل لللانشر في [تعليمات قاعدة MVC](docs/mvc/DATABASE-SETUP.md).

### قاعدة MVC المنفصلة الجاهزة — 2026-12-13

أُنشئت بموافقة المستخدم قاعدة `SafePermit_Demo_MVC20261213` على `localhost` بأداة المشروع، حتى `AddEmailOutbox` فقط. فيها 6 حسابات تجريبية و10 مهام و8 تصاريح. قاعدة النسخة الأصلية لم تُستخدم.

لتشغيل MVC بتسجيل الدخول والبيانات التجريبية:

```powershell
node tools/start-mvc-demo.cjs
```

افتح `http://127.0.0.1:5285/auth/login/`. حساب المدير `admin@demo.safepermit.test`. باقي الأدوار تبدأ بـ`worker` و`worker2` و`supervisor` و`safety` على النطاق نفسه. حساب `owner@demo.safepermit.test` يدخل من `/platform-owner/login/`.

كلمات المرور في ملف مستقل خارج المشروع: `%LOCALAPPDATA%/SafePermit/demo/SafePermit_Demo_MVC20261213/LOGIN-ACCOUNTS.txt`. بيانات الاتصال والأسرار تأتي من أداة التجربة؛ لا تحتاج نسخ إعدادات الأصل. السكربت يرفض الاتصال بهدف غير القاعدة المعتمدة، ويترك AI والبريد والدفع وZoom غير مفعلة.

مواعيد التصاريح التجريبية تنتهي بعد 20 ساعة من إنشاء البيانات. لا تعِد إنشاء أو تصفير القاعدة تلقائيًا؛ انتهاء تصريح تجريبي لا يعني تعطل النظام.

### المعاينة بدون قاعدة بيانات

لمشاهدة الرئيسية وصفحة الدخول فقط، بدون أي اتصال بقاعدة بيانات أو تشغيل مهام خلفية:

```powershell
dotnet run --project src/SafePermit.Web -c Release --launch-profile http -- --preview
```

يفتح وضع المعاينة على `http://127.0.0.1:5285`. هذا الوضع متاح في Development فقط، ويتجاهل اتصال قاعدة البيانات حتى لو كان مضبوطًا. لا يتيح تسجيل الدخول أو صفحات العمل أو الـAPI؛ استخدامها يحتاج التشغيل العادي مع قاعدة مستقلة.

افتح `SafePermit.slnx` في Visual Studio مع دعم .NET 10، أو افتح Terminal في هذا المجلد.

هذه النسخة تملك `UserSecretsId` مستقلًا ومنافذ مختلفة. لا تستخدم إعدادات قاعدة البيانات الأصلية تلقائيًا. لتشغيل وظائف تسجيل الدخول والبيانات، جهّز اتصالًا بقاعدة مستقلة وفق تعليمات التثبيت الموجودة؛ لا تنفذ migrations على قاعدة عملك الحالية لمجرد تجربة التحويل.

إعداد الاتصال يكون خارج ملفات المشروع، مثل User Secrets:

```powershell
dotnet user-secrets set "ConnectionStrings:SafePermit" "<connection string for a separate database>" --project src/SafePermit.Web
dotnet run --project src/SafePermit.Web --launch-profile http
```

الرابط الافتراضي هو `http://127.0.0.1:5285`. استخدام هذا العنوان مع المنفذ المستقل يفصل بيانات المتصفح عن النسخة القديمة التي تعمل على localhost. لم تُنشأ قاعدة بيانات تشغيل جديدة أثناء التحويل.

## الفحوصات

```powershell
dotnet build SafePermit.slnx -c Release
dotnet test tests/SafePermit.Web.Tests -c Release --filter FullyQualifiedName~MvcRenderingTests
```

فحوصات MVC تقارن إخراج الصفحات بالنص الأصلي، وتراجع المسارات والملفات المشتركة وCSP وحماية الزائر، وتشغّل Chrome/Edge على Kestrel لفحص الرئيسية وتسجيل الدخول. لا تتصل هذه المجموعة بقاعدة بيانات.

اختبارات تسجيل الدخول والصلاحيات الأصلية تستخدم قواعد مؤقتة يحميها harness المشروع، وليست قاعدة التشغيل الحالية.

اختبارات الفرونت القديمة تفترض وجود HTML ثابت. أبقينا ملفاتها الأصلية في `tests/fixtures/legacy-pages`، وتُشغّل في مجلد مؤقت منفصل مع الأصول الحالية:

```powershell
node tools/test-legacy-frontend.cjs --test-concurrency=1
```

اختبارات الفرونت القديمة تفحص التوافق مع النموذج القديم؛ اختبارات MVC هي التي تفحص Razor والمسارات الفعلية. الـacceptance runner التاريخي يفترض Git وHTML ثابتًا، فلا يُعد تشغيله مباشرة معيار قبول لهذه النسخة قبل تكييف مرحلة الفرونت معه. لا توجد هنا دعوى بإكمال قبول إصدار شامل.

توثيق التحويل والنتائج موجود في `docs/mvc/`. سجل الملفات الأصلية وبصماتها في `docs/mvc/source-manifest.json`، وخريطة الصفحات في `docs/mvc/pages.json`.
