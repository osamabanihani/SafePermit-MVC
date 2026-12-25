# SafePermit MVC — النسخة المستقلة

تحديث الواجهة المحلي: [تبسيط التنقل والقراءة — 15 ديسمبر](docs/mvc/USABILITY-2026-12-15.ar.md). يتضمن نتائج الفحص وطريقة مشاهدة التعديلات؛ تقرير قبول النسخة المجمدة أدناه يخص الكود عند `c9da36b`.

تحديث القبول النهائي: نجحت جولتان كاملتان متتاليتان واختبار الاستعادة المعزول على نفس الجهاز. [النتائج والنطاق وحدود الفحص](docs/mvc/FINAL-ACCEPTANCE-2026-12-15.ar.md).

هذه نسخة مستقلة من `C:/Users/user/Desktop/SafePermit-Backend-Ready` عند commit `f80be38faae44a16802efff3e76e732f9bc803d4`.
النسخة الأصلية لم تتغير. لم يُنسخ تاريخ Git أو أسرار الأصلية. وافق المالك في 15 ديسمبر على نشر هذه النسخة المستقلة في الريبو العام `osamabanihani/SafePermit-MVC`؛ قاعدة العرض المنفصلة وأسرارها خارج المستودع. كود التطبيق المختبر عند `c9da36b`؛ تحديثات وثائق النشر لاحقة له ولا تغيّر ذلك الكود.

اكتملت إصلاحات تدقيق 14 ديسمبر: [النتائج النهائية وما عولج](docs/mvc/FIXES-2026-12-14.ar.md). كانت النسخة الجارية وقتها على <http://127.0.0.1:5285> تستعمل runtime خاصًا بإصدار 10.0.16، دون تحديث runtime الأصلية.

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

اختر القسم المناسب: **جهاز جديد** إذا استلمت المشروع من GitHub، أو **جهاز المالك** إذا كانت قاعدة العرض موجودة عندك.

### على جهاز جديد

تحتاج إلى:

- Windows مع PowerShell.
- [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0).
- Node.js 22 أو أحدث.
- SQL Server محلي (2019 أو أحدث) يسمح لحسابك في Windows بإنشاء قاعدة. إن لم يكن اسمه `localhost`، فاكتب اسمه بدلًا منه في الأوامر، مثل `localhost\SQLEXPRESS`.

افتح PowerShell داخل مجلد المشروع ونفّذ الأوامر بالترتيب.

1. ابنِ المشروع:

   ```powershell
   dotnet build SafePermit.slnx -c Release
   ```

2. أنشئ قاعدة عرض جديدة ببيانات وهمية وستة حسابات. يستغرق هذا بضع دقائق، والأداة ترفض أي قاعدة موجودة مسبقًا:

   ```powershell
   node tools/demo-setup.cjs setup --server localhost --database SafePermit_Demo_ReleaseA --confirm-create SafePermit_Demo_ReleaseA
   ```

3. اعرض الحسابات وكلمات مرورها. تُولَّد على جهازك وتُحفظ خارج المشروع:

   ```powershell
   node tools/demo-setup.cjs accounts --database SafePermit_Demo_ReleaseA --reveal-passwords
   ```

4. شغّل النظام، ثم افتح <http://localhost:5203/auth/login/>. مالك المنصة يدخل من <http://localhost:5203/platform-owner/login/>. للإيقاف اضغط Ctrl+C:

   ```powershell
   node tools/demo-setup.cjs start --server localhost --database SafePermit_Demo_ReleaseA
   ```

في المرات التالية نفّذ الخطوة 4 فقط. بعد تحديث الكود أوقف النظام وأعد الخطوة 1 أولًا؛ البناء يفشل والنظام شغال.

- يظهر شريط أعلى الصفحات يوضح أن النظام للعرض، والدفع والبريد وZoom غير مفعلة.
- تنتهي مواعيد التصاريح التجريبية بعد نحو 20 ساعة من إنشاء القاعدة، وهذا طبيعي.
- المساعد «سيف» مطفأ افتراضيًا. لتشغيله ثبّت Ollama ونماذجه كما في [README](README.md#usage-assistant-local-ollama--المساعد-الذكي)، ثم نفّذ هذا الأمر في النافذة نفسها قبل الخطوة 4:

  ```powershell
  $env:Assistant__Enabled = "true"
  ```

إذا توقف الإعداد قبل أن يكتمل، راجع [دليل إعداد العرض](docs/deployment/DEMO-SETUP.md).

### على جهاز المالك — قاعدة MVC الجاهزة

أُنشئت بموافقة المستخدم قاعدة `SafePermit_Demo_MVC20261213` على `localhost` بأداة المشروع في 2026-12-13، ثم وُسّعت في 2026-12-22 إلى 13 ترحيلة ([السجل](docs/mvc/DATABASE-SETUP.md)). أُنشئت وفيها 6 حسابات تجريبية و10 مهام و8 تصاريح. قاعدة النسخة الأصلية لم تُستخدم.

لتشغيل MVC بتسجيل الدخول والبيانات التجريبية:

```powershell
dotnet run --project src/SafePermit.Web -c Release --launch-profile "MVC Demo"
```

هذا الملف التعريفي يعمل مع هذه القاعدة فقط، ويشغّل «سيف». اللانشر `tools/start-mvc-demo.cjs` بديل اختياري، ويحتاج runtime خاصًا ومنشورًا مبنيًا مسبقًا؛ إن لم يكونا موجودين يتوقف برسالة. [التفاصيل](docs/mvc/DATABASE-SETUP.md).

افتح `http://safepermit.localhost:5285/auth/login/`. العنوان الرقمي `127.0.0.1:5285` يعمل أيضًا، لكن المتصفح لا يسمح عليه بالدخول ببصمة الجهاز أو الوجه. لتفعيل البصمة: ادخل بكلمة المرور، ثم «إضافة هذا الجهاز» من الملف الشخصي. حساب المدير `admin@demo.safepermit.test`. باقي الأدوار تبدأ بـ`worker` و`worker2` و`supervisor` و`safety` على النطاق نفسه. حساب `owner@demo.safepermit.test` يدخل من `/platform-owner/login/`.

لتجربة «نسيت كلمة المرور» شغّل الموقع مع صندوق بريد محلي بهذا الأمر بدل الأمر السابق:

```powershell
node tools/start-demo.cjs
```

اطلب الرابط من صفحة الدخول، ثم افتحه من الصندوق على `http://127.0.0.1:5287`. لا تخرج أي رسالة من الجهاز. إعادة التعيين تغيّر كلمة مرور الحساب فعلًا، فلا تعود كلمته في `LOGIN-ACCOUNTS.txt` صالحة. [التفاصيل](docs/mvc/DATABASE-SETUP.md).

كلمات المرور لا تُحفظ داخل المشروع. كتبتها أداة الإعداد في `%LOCALAPPDATA%/SafePermit/demo/SafePermit_Demo_MVC20261213/LOGIN-ACCOUNTS.txt`. الملف التعريفي يترك AI الخاص بالسلامة وStripe والبريد وZoom غير مفعلة. يعمل PayPal التجريبي (Sandbox) فقط إذا ضبط المالك مفاتيحه في user-secrets على هذا الجهاز.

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
