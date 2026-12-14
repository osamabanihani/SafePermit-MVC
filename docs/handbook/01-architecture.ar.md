# المعمارية والتقنيات

## طبقات التطبيق

```text
Browser: HTML + CSS + vanilla JavaScript, Arabic/English
    -> HTTPS / same-origin HTTP API + authentication cookie + CSRF
ASP.NET Core: workspace guard + controllers + application services
    -> Entity Framework Core
SQL Server: Identity + operational records + commercial records + audit

Background services -> expiry / email outbox / payment reconciliation / SIMOPS
Optional providers -> Stripe / SMTP / Zoom / AI
```

الواجهة تعرض وتجمع الإدخال، لكن الخادم يقرر إن كان المستخدم يستطيع القراءة أو الكتابة أو الانتقال إلى الحالة المطلوبة. البيانات التشغيلية في server mode ليست نسخة يكتبها المتصفح ثم يعلن نجاحها؛ التحديث يصبح مؤكدًا بعد جواب الخادم وحفظ المعاملة.

## التقنيات المثبتة في المصدر

| الجزء | التقنية |
| --- | --- |
| الخادم | ASP.NET Core، مشاريع تستهدف `net10.0` |
| البيانات | SQL Server عبر EF Core؛ حزم البيانات بالمصدر `10.0.14` |
| الحسابات | ASP.NET Core Identity فوق نموذج المستخدم والصلاحيات الحالي |
| العرض | HTML وCSS وVanilla JavaScript داخل wwwroot؛ لا React أو Angular مطلوبان |
| QR | QRCoder `1.8.1` للتوليد، وتوقيع خادمي للرمز |
| الخلفية | Hosted services ضمن التطبيق؛ تشغيلها تحكمه الإعدادات والبنية المتاحة |
| الاختبارات | Node test runner، متصفح Chromium، xUnit وASP.NET integration harnesses |

لا يوجد `global.json` في جذر هذه اللقطة، فلا نفترض SDK patch محددًا من اسم المشروع. افحص `dotnet --info` وملفات csproj عند نقل البيئة. لا يحتاج الفرونت bundler أو npm build للتشغيل المعتاد.

## هل المشروع MVC

يستخدم Controllers وModels، لكن الواجهات الأساسية ملفات ثابتة تتواصل مع APIs وليست Razor Views بامتداد cshtml. الوصف الأدق: **ASP.NET Core Web API مع واجهة Vanilla JavaScript**. تحويل العرض إلى Razor MVC مشروع مستقل؛ لا يلزم لتشغيل البنية الحالية ولا يجوز تغيير المسارات لمجرد تحقيق ترتيب مجلدات شكلي.

## خريطة المجلدات

| المسار من الجذر | المسؤولية |
| --- | --- |
| `src/SafePermit.Web/Program.cs` | أوامر CLI، تهيئة الطلبات، static files، health checks وربط Controllers |
| `src/SafePermit.Web/Security` | الجلسات، السياسات، حارس الصفحات، CSRF، الإعدادات والرؤوس الأمنية |
| `src/SafePermit.Web/Controllers` | الحسابات والمستخدمون والمواقع والمهام والأنواع والإعدادات والاجتماعات |
| `src/SafePermit.Web/Permits` | التصاريح، الانتقالات، التقرير، الأدلة، العزل، SIMOPS والمهام الخلفية المتعلقة بها |
| `src/SafePermit.Web/Commercial` | العملاء التجاريون والفواتير والدفع والتسوية |
| `src/SafePermit.Web/Email` | طابور الإرسال وSMTP والإشعارات البريدية |
| `src/SafePermit.Web/Reports` | كتالوج التقارير والترشيح وتصدير CSV |
| `src/SafePermit.Web/Ai` | المزودون وتقييم المخرجات وحوكمة التفعيل |
| `src/SafePermit.Web/Policies` | أساس سياسات PTW والجاهزية، وليس تفعيل D3؛ namespace المستعمل PolicyRecords |
| `src/SafePermit.Web/wwwroot` | صفحات الأدوار والصفحات العامة والمكتبات والهوية والترجمات |
| `src/SafePermit.Data` | الكيانات والسياق وإعداد EF والبيانات المرجعية وmigrations |
| `tools/SafePermit.Install` | أداة تركيب مخطط خطط العزل والتحقق من متطلباته |
| `tools/SafePermit.Recovery` | أدوات الاسترداد الآمن؛ قبول التشغيل الحقيقي منفصل |
| `tests` | اختبارات الواجهة والخادم والخلفية والاسترداد |
| `prototypes/d2-elec-evidence` | نموذج كهربائي معزول وغير تشغيلي، خارج wwwroot |
| `docs/ptw-audit/d3` | قرارات التصميم والتدقيق والفجوات والأدلة التاريخية |

## حركة البيانات في الواجهة

`shared/js/data-adapter.js` يكتشف server mode من cookie يضبطها الخادم. يقرأ `/api/permits` ويحوّل الردود إلى الأشكال التي تستخدمها الواجهات. مفاتيح التخزين القديمة تُقدَّم من النسخة الخادمية في الذاكرة ولا تصبح مصدر الصلاحيات. تبقى تفضيلات اللغة والثيم وبعض مسودات الاسترجاع في المتصفح.

الوضع المحلي القديم موجود لاختبارات الفرونت، وليس تشغيلًا تجاريًا بديلًا. عند تحديث API يجب مراجعة adapter والصفحات والعدادات والفلاتر معًا. API paging موجودة، لكن اعتماد الصفحات على القائمة الكاملة لم يُزل بالكامل؛ لا تضع صفحة واحدة مكان البيانات الكاملة ثم تحسب منها KPIs.

## المعاملات والتزامن

`PermitLifecycle` يحرس انتقالات الحالة المعروفة، وخدمات التصريح تنفذ شروط الدور والمرحلة والسلامة. Version والتحديث الشرطي يمنعان بعض القرارات المبنية على سجل قديم، والمعاملة تربط التغيير بالتدقيق حيث نُفذت. لا يساوي وجود حارس مركزي أن كل سجل آخر يستخدم الآلية نفسها؛ مثال البوابات ما زال بند تحقيق مستقلًا.

لا يوجد اتصال تحكم بمضخات أو PLC أو حساسات بالمصدر المقبول. الخدمة الخلفية التي تغيّر تصريحًا منتهيًا أو ترسل تنبيهًا ليست نظام تحكم صناعيًا. تفاصيل المعمارية مرتبطة بـ[المصدر](../../src/SafePermit.Web/Program.cs) و[السياق](../../src/SafePermit.Data/SafePermitDbContext.cs).
