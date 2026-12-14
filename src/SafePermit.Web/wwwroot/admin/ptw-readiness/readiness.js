(function () {
  'use strict';
  const endpoint = new URL('../../api/ptw-readiness', document.currentScript.src);
  const report = document.getElementById('readinessReport');
  const refresh = document.getElementById('refreshReadiness');
  const status = document.getElementById('readinessStatus');
  const error = document.getElementById('readinessError');
  const sidebar = document.getElementById('adminSidebar');
  const overlay = document.getElementById('adminOverlay');
  function closeNavigation() {
    sidebar.classList.remove('is-open'); overlay.classList.remove('is-open'); document.body.style.overflow = '';
  }
  document.getElementById('sidebarOpen').addEventListener('click', function () {
    sidebar.classList.add('is-open'); overlay.classList.add('is-open'); document.body.style.overflow = 'hidden';
  });
  document.getElementById('sidebarClose').addEventListener('click', closeNavigation);
  overlay.addEventListener('click', closeNavigation);
  window.addEventListener('resize', function () { if (window.innerWidth > 820) closeNavigation(); });
  const words = {
    en: {
      workspace: 'Admin workspace', title: 'PTW readiness',
      intro: "Check the company's lifecycle configuration and the prerequisites for staged PTW. This page cannot change the workflow.",
      readOnly: 'Read-only review. Existing permits continue under LEGACY. No staged activation control is available in this release.',
      refresh: 'Refresh readiness', loading: 'Checking backend readiness…', checked: 'Backend check completed. Staged PTW remains unavailable.',
      failed: 'Readiness could not be checked. No previous result is being shown. Refresh to retry, or ask your administrator to check the backend.',
      forbidden: 'This check requires a company Admin with settings permission. No readiness result is available.',
      signedOut: 'Your session has ended. Sign in again to check readiness.',
      modeTitle: 'Current lifecycle', modeExplanation: 'LEGACY is the only operational model implemented in this release.',
      storedMode: 'Stored setting', modeSource: 'Configuration source', checkedAt: 'Last checked',
      blockersTitle: 'Why staged PTW remains unavailable', blockersIntro: 'Installing tables or recording signatures does not authorize a new workflow.',
      storageTitle: 'Policy and configuration storage', policyStorage: 'Policy infrastructure', modeStorage: 'Lifecycle configuration',
      policyInventory: 'Recorded policy documents / versions', storageNote: 'Infrastructure availability is a technical check, not an HSE approval or a statement of compliance.',
      migrationDetails: 'Migrations and schema checks', missingMigrations: 'Missing migrations', missingObjects: 'Missing or disabled schema protections',
      authorityTitle: 'HSE decisions and issuer authority', authorityIntro: 'Professional approval and issuer competence cannot be inferred from a role, a typed name or a policy signature.',
      hseReview: 'Professional HSE verification', issuerRegister: 'Issuer appointment register', issuerCompetence: 'Issuer competence verification',
      notImplemented: 'Not verified by this release', hseDetails: 'Unresolved HSE decisions', permissionsTitle: 'Reserved permission references',
      permissionsIntro: 'These keys are reference data only. The default is zero role grants, and this release implements none of their operational actions.',
      permissionKey: 'Permission key', registration: 'Registered', roleGrants: 'Role grants', present: 'Present', missing: 'Missing',
      installed: 'Installed; schema protections detected', unavailable: 'Unavailable or incomplete', notChecked: 'Not available to verify',
      noRow: 'No stored row; LEGACY default applies', noMissing: 'None detected by this check', unknown: 'Unsupported value',
      sources: { DATABASE: 'Database (read-only)', DEFAULT_NO_ROW: 'Application default; no stored company row', INFRASTRUCTURE_UNAVAILABLE: 'Configuration storage could not be verified; LEGACY remains in force' },
      blockers: {
        STAGED_IMPLEMENTATION_NOT_ENABLED: 'The staged lifecycle is not enabled in this software release.',
        HSE_APPROVALS_NOT_VERIFIED: 'Professional HSE acceptance has not been verified by the system.',
        ISSUER_APPOINTMENTS_NOT_IMPLEMENTED: 'The approved issuer appointment register is not implemented.',
        ISSUER_COMPETENCE_NOT_VERIFIED: 'Issuer competence and appointment evidence cannot be verified by this release.',
        COMPANY_NOT_CONFIGURED: 'No company ownership record is configured.',
        POLICY_INFRASTRUCTURE_UNAVAILABLE: 'Policy infrastructure or its schema protections are missing.',
        LIFECYCLE_CONFIGURATION_UNAVAILABLE: 'Read-only lifecycle configuration storage is missing or incomplete.',
        MIGRATIONS_PENDING: 'Database migrations are still pending; review the details below.',
        REFERENCE_PERMISSIONS_MISSING: 'Some reserved permission references are not installed.',
        UNEXPECTED_REFERENCE_PERMISSION_GRANTS: 'Reserved permissions have unexpected role grants. An administrator must review them; staged actions remain unavailable.',
        UNSUPPORTED_CONFIGURED_MODE: 'The stored mode is unsupported. It cannot activate a new workflow.'
      },
      decisions: ['Applicable jurisdiction and regulatory references', 'Authorized issuer model and appointment authority', 'Separation of issuer, start-authorizer and reviewers', 'Validity windows and expiry policy', 'Risk tiers and approval chain', 'Stop-work and resume procedure', 'Stop-work authority for named workers', 'Pre-start controls for each work type', 'Cutover of existing approved permits', 'Evidence retention', 'Worker acknowledgement and briefing evidence', 'QR wording for future states']
    },
    ar: {
      workspace: 'مساحة الأدمن', title: 'جاهزية دورة التصاريح',
      intro: 'راجع إعداد دورة العمل ومتطلبات تفعيل الدورة المرحلية للشركة. هذه الصفحة لا تغيّر سير العمل.',
      readOnly: 'مراجعة للقراءة فقط. تستمر التصاريح الحالية بالدورة القائمة LEGACY. لا يتوفر في هذا الإصدار تحكم لتفعيل الدورة المرحلية.',
      refresh: 'تحديث فحص الجاهزية', loading: 'جارٍ التحقق من الباك إند…', checked: 'اكتمل فحص الباك إند. ما زالت الدورة المرحلية غير متاحة.',
      failed: 'تعذّر التحقق من الجاهزية. لا تُعرض نتيجة سابقة. أعد الفحص، أو اطلب من مسؤول النظام التحقق من الباك إند.',
      forbidden: 'يتطلب هذا الفحص أدمن الشركة بصلاحية الإعدادات. لا توجد نتيجة جاهزية متاحة.',
      signedOut: 'انتهت جلسة حسابك. سجّل الدخول مجددًا للتحقق من الجاهزية.',
      modeTitle: 'دورة العمل الحالية', modeExplanation: 'الدورة القائمة LEGACY هي النموذج التشغيلي الوحيد المنفّذ في هذا الإصدار.',
      storedMode: 'الإعداد المحفوظ', modeSource: 'مصدر الإعداد', checkedAt: 'آخر تحقق',
      blockersTitle: 'لماذا لا تزال الدورة المرحلية غير متاحة؟', blockersIntro: 'تثبيت الجداول أو تسجيل التوقيعات لا يمنح اعتمادًا لدورة عمل جديدة.',
      storageTitle: 'حفظ السياسات وإعداد الدورة', policyStorage: 'بنية سجلات السياسات', modeStorage: 'إعداد دورة العمل',
      policyInventory: 'وثائق السياسات المسجلة / نسخها', storageNote: 'توفر البنية فحص تقني؛ لا يعني اعتماد HSE أو إثبات الالتزام بالأنظمة.',
      migrationDetails: 'تفاصيل migrations وفحص البنية', missingMigrations: 'ملفات migrations غير المطبّقة', missingObjects: 'عناصر البنية أو الحماية المفقودة أو المعطلة',
      authorityTitle: 'قرارات HSE وصلاحية مُصدر التصريح', authorityIntro: 'الدور الوظيفي أو كتابة الاسم أو توقيع السياسة لا يثبت الاعتماد المهني أو كفاءة مُصدر التصريح.',
      hseReview: 'التحقق المهني من اعتماد HSE', issuerRegister: 'سجل تعيين مُصدري التصاريح', issuerCompetence: 'التحقق من كفاءة مُصدر التصريح',
      notImplemented: 'لم يتحقق منه هذا الإصدار', hseDetails: 'قرارات HSE التي لم تُحسم', permissionsTitle: 'مراجع الصلاحيات المحجوزة',
      permissionsIntro: 'هذه المفاتيح بيانات مرجعية فقط. المنح الافتراضي للأدوار صفر، ولا ينفّذ هذا الإصدار أيًا من إجراءاتها التشغيلية.',
      permissionKey: 'مفتاح الصلاحية', registration: 'مسجل', roleGrants: 'منح الأدوار', present: 'موجود', missing: 'مفقود',
      installed: 'مثبتة؛ تم رصد حماية البنية', unavailable: 'غير متاحة أو غير مكتملة', notChecked: 'غير متاح للتحقق',
      noRow: 'لا يوجد سجل محفوظ؛ يسري LEGACY الافتراضي', noMissing: 'لم يرصد هذا الفحص عناصر مفقودة', unknown: 'قيمة غير مدعومة',
      sources: { DATABASE: 'قاعدة البيانات (للقراءة فقط)', DEFAULT_NO_ROW: 'الإعداد الافتراضي؛ لا يوجد سجل محفوظ للشركة', INFRASTRUCTURE_UNAVAILABLE: 'لم يمكن التحقق من حفظ الإعداد؛ تستمر الدورة القائمة LEGACY' },
      blockers: {
        STAGED_IMPLEMENTATION_NOT_ENABLED: 'الدورة المرحلية غير مفعّلة في هذا الإصدار من البرنامج.',
        HSE_APPROVALS_NOT_VERIFIED: 'لم يتحقق النظام من اعتماد HSE المهني.',
        ISSUER_APPOINTMENTS_NOT_IMPLEMENTED: 'سجل تعيين مُصدري التصاريح المعتمد غير منفّذ بعد.',
        ISSUER_COMPETENCE_NOT_VERIFIED: 'لا يتحقق هذا الإصدار من كفاءة مُصدر التصريح وأدلة تعيينه.',
        COMPANY_NOT_CONFIGURED: 'لم يُضبط سجل ملكية الشركة.',
        POLICY_INFRASTRUCTURE_UNAVAILABLE: 'بنية سجلات السياسات أو وسائل حمايتها غير مكتملة.',
        LIFECYCLE_CONFIGURATION_UNAVAILABLE: 'حفظ إعداد الدورة للقراءة فقط غير متاح أو غير مكتمل.',
        MIGRATIONS_PENDING: 'توجد migrations غير مطبقة؛ راجع التفاصيل أدناه.',
        REFERENCE_PERMISSIONS_MISSING: 'بعض مراجع الصلاحيات المحجوزة غير مثبتة.',
        UNEXPECTED_REFERENCE_PERMISSION_GRANTS: 'توجد منح غير متوقعة لصلاحيات محجوزة. يلزم أن يراجعها الأدمن؛ وتبقى إجراءات الدورة المرحلية غير متاحة.',
        UNSUPPORTED_CONFIGURED_MODE: 'إعداد الدورة المحفوظ غير مدعوم، ولا يمكنه تفعيل دورة جديدة.'
      },
      decisions: ['الجهة التنظيمية والمراجع المطبقة', 'نموذج مُصدر التصريح وسلطة تعيينه', 'الفصل بين المُصدر ومجيز البدء والمراجعين', 'فترات صلاحية التصريح وانتهاؤه', 'مستويات المخاطر وتسلسل الموافقات', 'إجراء إيقاف العمل واستئنافه', 'سلطة إيقاف العمل للعمال المسمّين', 'ضوابط ما قبل البدء لكل نوع عمل', 'الانتقال بالتصاريح المعتمدة القائمة', 'الاحتفاظ بالأدلة', 'إقرار العمال وأدلة الإحاطة', 'نص QR للحالات المستقبلية']
    }
  };
  let state = { kind: 'loading', value: null };
  let pending;
  let sequence = 0;
  function language() { return document.documentElement.lang === 'ar' ? 'ar' : 'en'; }
  function text(id, value) { document.getElementById(id).textContent = value; }
  function list(id, values, technical) {
    const host = document.getElementById(id);
    host.replaceChildren();
    values.forEach(value => {
      const li = document.createElement('li');
      if (technical) { const code = document.createElement('bdi'); code.dir = 'ltr'; code.textContent = value; li.append(code); }
      else li.textContent = value;
      host.append(li);
    });
  }
  function valid(value) {
    const count = number => number === null || Number.isSafeInteger(number) && number >= 0;
    const strings = values => Array.isArray(values) && values.every(item => typeof item === 'string');
    return value && !Number.isNaN(Date.parse(value.checkedAt)) && value.lifecycle?.effectiveMode === 'LEGACY'
      && value.lifecycle.modeChangeAllowed === false && value.lifecycle.stagedActivationAvailable === false
      && [true, false, null].includes(value.lifecycle.configurationValid)
      && typeof value.infrastructure?.policiesAvailable === 'boolean' && typeof value.infrastructure.configurationAvailable === 'boolean'
      && strings(value.infrastructure.missingMigrations) && strings(value.infrastructure.missingPolicyObjects) && strings(value.infrastructure.missingConfigurationObjects)
      && count(value.policies?.documentCount) && count(value.policies.versionCount) && value.policies.operational === false
      && value.policies.professionalHseValidityVerified === false && value.hse?.verificationImplemented === false
      && strings(value.hse.unresolvedDecisions) && value.issuer?.appointmentRegisterImplemented === false
      && value.issuer.competenceVerificationImplemented === false && value.issuer.verifiedAppointmentCount === null
      && strings(value.blockers) && value.blockers.includes('STAGED_IMPLEMENTATION_NOT_ENABLED')
      && Array.isArray(value.referencePermissions) && value.referencePermissions.length === 4
      && value.referencePermissions.every(row => typeof row.key === 'string' && typeof row.present === 'boolean'
        && Number.isSafeInteger(row.roleGrantCount) && row.roleGrantCount >= 0 && row.operational === false);
  }
  function render() {
    const lang = language(), copy = words[lang];
    document.title = copy.title + ' | SafePermit';
    document.querySelectorAll('[data-ready-text]').forEach(node => { node.textContent = copy[node.dataset.readyText]; });
    document.getElementById('sidebarOpen').setAttribute('aria-label', lang === 'ar' ? 'فتح تنقل الأدمن' : 'Open Admin navigation');
    refresh.setAttribute('aria-disabled', state.kind === 'loading' ? 'true' : 'false');
    report.setAttribute('aria-busy', state.kind === 'loading' ? 'true' : 'false');
    report.hidden = state.kind !== 'loaded';
    error.hidden = !['failed', 'forbidden', 'signedOut'].includes(state.kind);
    error.textContent = error.hidden ? '' : copy[state.kind];
    status.textContent = state.kind === 'loading' ? copy.loading : state.kind === 'loaded' ? copy.checked : '';
    if (state.kind !== 'loaded') return;
    const data = state.value;
    text('effectiveMode', data.lifecycle.effectiveMode);
    text('configuredMode', data.lifecycle.configuredMode === null ? (data.infrastructure.configurationAvailable ? copy.noRow : copy.notChecked)
      : data.lifecycle.configurationValid === true ? data.lifecycle.configuredMode : copy.unknown + ': ' + data.lifecycle.configuredMode);
    text('configurationSource', copy.sources[data.lifecycle.source] || copy.unknown);
    const date = document.getElementById('readinessCheckedAt');
    date.dateTime = data.checkedAt;
    date.textContent = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(data.checkedAt));
    text('policyInfrastructure', data.infrastructure.policiesAvailable ? copy.installed : copy.unavailable);
    text('configurationInfrastructure', data.infrastructure.configurationAvailable ? copy.installed : copy.unavailable);
    text('policyInventory', data.policies.documentCount === null ? copy.notChecked : data.policies.documentCount + ' / ' + data.policies.versionCount);
    list('readinessBlockers', data.blockers.map(code => copy.blockers[code] || copy.unknown + ': ' + code));
    list('missingMigrations', data.infrastructure.missingMigrations.length ? data.infrastructure.missingMigrations : [copy.noMissing], !!data.infrastructure.missingMigrations.length);
    const missing = [...data.infrastructure.missingPolicyObjects, ...data.infrastructure.missingConfigurationObjects];
    list('missingSchemaObjects', missing.length ? missing : [copy.noMissing], !!missing.length);
    list('hseDecisions', data.hse.unresolvedDecisions.map(id => {
      const number = /^D3-(\d+)$/.exec(id);
      return id + ' — ' + (number && copy.decisions[Number(number[1])] || copy.unknown);
    }));
    const permissions = document.getElementById('readinessPermissions');
    permissions.replaceChildren();
    data.referencePermissions.forEach(row => {
      const tr = document.createElement('tr');
      const key = document.createElement('td'), code = document.createElement('bdi');
      code.dir = 'ltr'; code.textContent = row.key; key.append(code);
      const present = document.createElement('td'); present.textContent = row.present ? copy.present : copy.missing;
      const grants = document.createElement('td'); grants.textContent = String(row.roleGrantCount);
      tr.append(key, present, grants); permissions.append(tr);
    });
  }
  async function load() {
    const request = ++sequence;
    if (pending) pending.abort();
    pending = new AbortController();
    state = { kind: 'loading', value: null }; render();
    try {
      const response = await fetch(endpoint, { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal: pending.signal });
      if (request !== sequence) return;
      if (!response.ok) { state = { kind: response.status === 401 ? 'signedOut' : response.status === 403 ? 'forbidden' : 'failed', value: null }; }
      else { const data = await response.json(); if (request !== sequence) return; if (!valid(data)) throw new Error('Unsupported readiness response'); state = { kind: 'loaded', value: data }; }
    } catch (exception) { if (exception.name === 'AbortError' || request !== sequence) return; state = { kind: 'failed', value: null }; }
    if (request === sequence) render();
  }
  refresh.addEventListener('click', function () { if (state.kind !== 'loading') load(); });
  document.addEventListener('safepermit:languagechange', render);
  render();
  load();
})();
