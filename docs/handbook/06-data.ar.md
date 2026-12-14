# قاعدة البيانات والهجرات وحفظ السجلات

## حدود النموذج

قاعدة البيانات SQL Server، و`SafePermitDbContext` يعرّف DbSets ويطبق إعدادات EF. نموذج التشغيل الحالي شركة واحدة في التثبيت، مع مواقع ومناطق ومنح صلاحيات مقيدة. وجود OrganizationId لا يثبت جاهزية SaaS متعدد الشركات في قاعدة واحدة؛ الاختبارات والنطاقات التجارية لا تُستبدل بادعاء tenant isolation شامل.

المخططات HTML القديمة تحت docs/database قد تجمع مصادر تاريخية ومقترحات. [قاموس البيانات الحالي](11-data-dictionary.ar.md) مشتق من Entities/configuration لهذه اللقطة، ويحتوي أسماء الجداول والحقول ونوع C# والروابط إلى القيود. عدد الكيانات ليس عدد الجداول المثبتة في قاعدة موجودة، والـcomputed rollback seal عنصر ترحيل وليس خاصية مجال عادية.

## المجموعات والعلاقات الرئيسية

| المجموعة | أمثلة | العلاقة الوظيفية |
| --- | --- | --- |
| الشركة والهوية | Organization، User، Role، UserRole، Permission، RolePermission، Site، WorkArea | المستخدم يحمل منحًا قد يكون نطاقها موقعًا؛ لا يثق الخادم بالدور القادم من المتصفح |
| التكليف | WorkTask، TaskWorker، TaskHazard، TaskRecommendation، TaskMeeting | مهمة واحدة لعدة عمال ومخاطر وتوصية، ولكل عامل تصريحه |
| التصريح | Permit، PermitType، RiskAssessment، PermitChecklistResponse، PermitApproval، PermitReviewCycle | التصريح مرتبط بالمهمة والموقع والنوع والطالب والمشرف، وله دورات وقرارات وأدلة |
| الإيقاف والنهاية | PermitSuspension، StopWorkCase، PermitResumeRequest، PermitCompletionReport، PermitCompletionReportHazard | الإيقاف منفصل عن طلب الاستئناف، والتقرير له مراجعات وإقرار |
| سجل السلامة | PermitIsolation، PermitSafetyGate، RiskRegisterEntry، SafetyPassport، Incident، CorrectiveAction | الأدلة والسجلات تضيف موانع حيث ينص الكود، لا تصبح كل قيمة مخزنة gate تلقائيًا |
| الاستشاري | SimopsAdvisoryNotice، SimopsAdvisoryScopeState | إشعارات لكل مستلم وبصمة زوج، وحالة تشغيل/lease |
| خطة العزل | IsolationPlanRevision، IsolationPlanPoint | نسخة مرتبطة بالعزل والتصريح والمنظمة، والنقاط مرتبطة بالنسخة |
| التجارة | CommercialRequest، CommercialCustomer، Quotation، Agreement، Invoix، Payment، PaymentCheckoutSession | دورة بيع وفاتورة ودفع منفصلة عن تشغيل التصاريح؛ اسم الكيان `Invoix` كما في المصدر |
| البنية المساندة | Notification، EmailOutbox، AuditLog، OrganizationSetting | إشعار وتسليم بريد وتدقيق وإعدادات؛ لا تخزن الأسرار داخل إعدادات عامة قابلة للعرض |
| الحوكمة المستقبلية | PtwPolicyDocument/Version/Attestation/Event، OrganizationLifecycleSetting | سياسة وإثباتات وجاهزية، لا تفعيل D3 |

```text
Organization -> Site -> WorkArea
User -> WorkTask -> TaskWorker -> Permit
Permit -> RiskAssessment / ChecklistResponse / Approval / ReviewCycle
Permit -> Isolation -> IsolationPlanRevision -> IsolationPlanPoint
Permit -> StopWorkCase / ResumeRequest / CompletionReport
CommercialCustomer -> Quotation -> Agreement -> Invoix -> Payment
```

الرسم وظيفي مختصر؛ لا يزعم أن كل سهم foreign key بالصياغة نفسها، ولا يضيف علاقة بين تجاري وتشغيلي غير موجودة.

## سلسلة migrations في المصدر

| الترتيب | الاسم | الغرض |
| --- | --- | --- |
| 1 | InitialCreate | المخطط الأساسي |
| 2 | AddPermitTypeControlLevel | مستوى التحكم لنوع التصريح |
| 3 | AddCompletionReportNotes | ملاحظات التقرير |
| 4 | AddOnlinePayments | جلسات الدفع وwebhook |
| 5 | AddTaskMeetings | اجتماعات المهام |
| 6 | AddEmailOutbox | البريد المؤجل؛ هدف قاعدة العرض LEGACY الجديدة |
| 7 | AddInertPtwPolicies | أساس S4 غير التشغيلي |
| 8 | AddPtwReadinessFoundation | جاهزية S5 وإعداد LEGACY |
| 9 | AddSimopsAdvisoryNotices | M2 الدائم |
| 10 | AddIsolationPlanRevisions | M3-b1 |
| 11 | AddIsolationPlanRetentionGuard | حماية الاحتفاظ وختم التراجع المصحح |

وجود11 migration بالمصدر لا يثبت وجود11 في قاعدة المالك. تحديث EF إلى الأحدث يطبق الناقص بالتسلسل، ولا يتجاوز7 و8 و9 عند طلب10 أو11. توجيه EF إلى AddEmailOutbox على قاعدة أحدث قد ينفذ Down؛ ليس أمر تحقق أو إصلاح عام.

## ثبات السجلات والقيود

الفهارس الفريدة وCHECK وFK تمنع بعض التناقضات، والخادم يفحص المعنى والصلاحيات والتزامن. قيود DB وحدها لا تثبت السلامة الميدانية، والكود وحده لا يثبت أن كل trigger مثبت وسليم. مخطط خطط العزل يستخدم رفض cascade غير المقصود وتحقق الحارس، لكن الحارس ليس نظام احتفاظ شاملًا لكل صفوف النظام.

خطط Recorded لا تُحرر عبر API؛ المسودة لها Version. النص القديم لا يُحول إلى سجل تنفيذ. Attachment وPermitExtension وحقول الإصدار لا تبرر وصف الرفع والتمديد والإصدار كميزات مكتملة. التحقق من الاستخدام الفعلي يتطلب ربط controller وservice وUI، لا قراءة أسماء الجداول فقط.

## حفظ البيانات والاسترداد

لا إسقاط قاعدة أو حذف جداول أو تشغيل Down على قاعدة ثمينة لإزالة «التكرار». بيانات الحسابات والتصاريح والقرارات والتدقيق والمدفوعات أدلة مترابطة. الاسترداد يحتاج SQL backup صالحًا، وفحصًا واستعادة معزولة وتجهيز مفاتيح QR وDataProtection والإعدادات خارج Git.

أداة recovery تفصل العمليات وتتحقق من الأهداف، لكن قبول SQL الحقيقي/TLS والبنية المعزولة مسار منفصل لم يكتمل اعتماده هنا. لا تحويل لقاعدة Dev إلى READ_ONLY أو تغيير حساباتها لأجل تنفيذ مثال في وثيقة. [دليل التشغيل](07-operations.ar.md) و[BACKUP-RESTORE](../deployment/BACKUP-RESTORE.md) يحددان الحدود.
