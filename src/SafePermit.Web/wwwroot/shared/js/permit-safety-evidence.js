/* Authoritative read-only evidence. Never changes a permit, grants an action or falls back to browser records. */
(function () {
  'use strict';
  const host = document.querySelector('[data-sp-safety-evidence]');
  if (!host || !/(?:^|;\s*)safepermit_mode=server(?:;|$)/.test(document.cookie)) return;
  const root = new URL('../../', document.currentScript.src);
  const workspace = location.pathname.slice(root.pathname.length).split('/')[0];
  const roleKeys = { worker: ['WORKER'], supervisor: ['SITE_SUPERVISOR'], safety: ['SAFETY_MANAGER'], admin: ['ORG_ADMIN', 'SYSTEM_ADMIN'] };
  if (!roleKeys[workspace]) return;
  host.hidden = false;
  const copy = {
    en: {
      title: 'Safety evidence & next steps', refresh: 'Refresh evidence', loading: 'Reading current permit evidence…',
      notice: 'Read-only record review. Recorded or verified evidence, and no recorded blocker, do not by themselves authorize work.',
      failed: 'Evidence is unavailable. Previous results have been hidden. Refresh to retry; no record has changed.',
      denied: 'This session cannot read this permit. Sign in with the appropriate company account.',
      missing: 'This permit is not available to this account. Check the permit link or return to your workspace.',
      stale: 'This view may be out of date. Refresh evidence before relying on the record.',
      checked: 'Last checked', status: 'Permit status', validity: 'Schedule', next: 'Next responsible role',
      noNext: 'No next transition is offered for this status.', updates: 'View my updates', open: 'View permit details',
      links: { tasks: 'Open work assignments', correction: 'Open correction options', tracking: 'View approval tracking', completion: 'View completion report', review: 'Open permit review', activation: 'View activation checks', resume: 'Open controlled resume', register: 'View linked risk register', gates: 'View safety gates', isolations: 'View LOTO records', passports: 'View competency records', conflicts: 'View SIMOPS conflicts', stopworks: 'View Stop Work cases' },
      owner: 'Responsible role', none: 'No items recorded. Applicability and physical conditions have not been verified by this panel.',
      blockers: 'Current safety blockers', noBlockers: 'No blocker returned by the current safety service. This is not permission to start.',
      checks: 'Existing evidence checks', risk: 'Risk assessment check', checklist: 'Checklist check', met: 'Passes the recorded-data check', notMet: 'Does not pass the recorded-data check',
      configured: 'Type isolation requirement', competency: 'Competency requirement', yes: 'Configured as required', no: 'Not configured as required; applicability is not determined here',
      detail: 'Recorded details / controls', evidence: 'Recorded evidence / comment', at: 'Recorded verification / event time', expiry: 'Valid until', score: 'Initial → residual score',
      released: 'CLOSED means released. The existing LEGACY predicate accepts this record; this panel does not certify an isolation remains applied.',
      expired: 'This competency record is expired.', unconfigured: 'Not configured as required. No competence has been certified by this panel.',
      states: { RECORDED: 'Recorded', VERIFIED: 'Verified under existing rules', PENDING: 'Pending', FAILED: 'Failed', NOT_ASSESSED: 'Not assessed', NOT_CONFIGURED: 'Not configured', UNAVAILABLE: 'Unavailable' },
      roles: { WORKER: 'Worker', SITE_SUPERVISOR: 'Assigned Supervisor', SAFETY_MANAGER: 'Safety Officer', ORG_ADMIN: 'Company Admin', SYSTEM_ADMIN: 'System Admin' },
      sections: { hazards: 'Permit hazards & risk assessment', register: 'Linked risk-register entries', checklist: 'Safety checklist', gates: 'Safety gates', isolations: 'LOTO isolations', passports: 'Competency / passports', conflicts: 'SIMOPS conflicts', stopworks: 'Stop Work cases', suspensions: 'Suspension history', resumes: 'Controlled resume requests' },
      raw: { YES: 'Yes', NO: 'No', NA: 'Not applicable', UNANSWERED: 'Not answered', VERIFIED: 'Verified', PENDING: 'Pending', CLOSED: 'Closed', OPEN: 'Open', APPROVED: 'Approved', REJECTED: 'Rejected', LOW: 'Low', MEDIUM: 'Medium', HIGH: 'High', CRITICAL: 'Critical', RESOLVED: 'Resolved', CONTROLLED: 'Controlled', CANCELLED: 'Cancelled' },
      loto: {
        plan: 'Recorded isolation details (free text — not an approved isolation plan)', execution: 'Physical isolation / lock application', notRecorded: 'Not separately recorded',
        verification: 'Verification', verPending: 'none recorded yet', verDone: 'recorded as VERIFIED', verOther: 'status', evidenceStored: 'Evidence text stored on the record', verifiedAt: 'Verification recorded at', closedAt: 'Last verification time stored on the record',
        verifier: 'Verifier identity', notShown: 'not shown in this view', release: 'Release', relNone: 'not recorded', relDone: 'recorded as CLOSED', relDetail: 'Release time and actor are not shown in this view.',
        next: 'Next', nextPending: 'the Safety Officer records verification evidence (existing action).', nextVerified: 'remains applied until the Safety Officer releases it; the permit cannot close while it is still applied (existing rule).',
        stale: 'Whether earlier evidence is still current after later changes is not tracked on this record.'
      },
      windows: { NOT_STARTED: 'Scheduled start has not been reached', PAST_END: 'Planned end has passed', IN_WINDOW: 'Within the planned window; authorization is separate' },
      reasons: { 'Pending resumption authorization': 'Pending resumption authorization', 'Permit stopped — authorized resume required': 'Permit stopped — authorized resume required', 'Active stop-work case': 'Active stop-work case', 'Unverified safety gates': 'Unverified safety gates', 'LOTO isolation verification required': 'LOTO isolation verification required', 'Safety Passport competency verification required': 'Safety Passport competency verification required', 'High residual risk requires HSE review': 'High residual risk requires HSE review', 'SIMOPS conflict review required': 'SIMOPS conflict review required' }
    },
    ar: {
      title: 'أدلة السلامة والخطوة التالية', refresh: 'تحديث الأدلة', loading: 'جارٍ قراءة أدلة التصريح الحالية…',
      notice: 'مراجعة سجلات للقراءة فقط. تسجيل الأدلة أو التحقق منها، وعدم وجود مانع مسجل، لا يعني وحده السماح ببدء العمل.',
      failed: 'الأدلة غير متاحة. أُخفيت النتائج السابقة. حدّث للمحاولة مجددًا؛ لم يتغير أي سجل.',
      denied: 'لا يمكن لهذه الجلسة قراءة هذا التصريح. سجّل الدخول بحساب الشركة المناسب.',
      missing: 'هذا التصريح غير متاح لحسابك. تحقق من رابط التصريح أو عد إلى مساحة عملك.',
      stale: 'قد تكون هذه البيانات قديمة. حدّث الأدلة قبل الاعتماد على السجل.',
      checked: 'آخر تحقق', status: 'حالة التصريح', validity: 'الجدول الزمني', next: 'الدور المسؤول عن الخطوة التالية',
      noNext: 'لا تُعرض خطوة انتقال تالية لهذه الحالة.', updates: 'عرض تحديثاتي', open: 'عرض تفاصيل التصريح',
      links: { tasks: 'فتح تكليفات العمل', correction: 'فتح خيارات التصحيح', tracking: 'عرض تتبع الموافقات', completion: 'عرض تقرير إنجاز العمل', review: 'فتح مراجعة التصريح', activation: 'عرض فحوص التفعيل', resume: 'فتح الاستئناف المنضبط', register: 'عرض سجل المخاطر المرتبط', gates: 'عرض بوابات السلامة', isolations: 'عرض سجلات العزل وLOTO', passports: 'عرض سجلات الكفاءة', conflicts: 'عرض تعارضات SIMOPS', stopworks: 'عرض حالات إيقاف العمل' },
      owner: 'الدور المسؤول', none: 'لا توجد عناصر مسجلة. لم تتحقق هذه اللوحة من انطباق المتطلبات أو ظروف الموقع الفعلية.',
      blockers: 'موانع السلامة الحالية', noBlockers: 'لم تُرجع خدمة السلامة الحالية أي مانع. هذا لا يمنح إذن بدء العمل.',
      checks: 'فحوص الأدلة الحالية', risk: 'فحص تقييم المخاطر', checklist: 'فحص قائمة التحقق', met: 'يجتاز فحص البيانات المسجلة', notMet: 'لا يجتاز فحص البيانات المسجلة',
      configured: 'اشتراط العزل بحسب نوع العمل', competency: 'اشتراط التحقق من الكفاءة', yes: 'مضبوط كمتطلب إلزامي', no: 'غير مضبوط كمتطلب إلزامي؛ لا يُحسم انطباقه هنا',
      detail: 'التفاصيل أو الضوابط المسجلة', evidence: 'الدليل أو التعليق المسجل', at: 'وقت التحقق أو الحدث المسجل', expiry: 'صالح حتى', score: 'درجة المخاطر الأولية ← المتبقية',
      released: 'CLOSED تعني أن العزل أُطلق. تقبل القاعدة الحالية هذا السجل؛ هذه اللوحة لا تثبت أن العزل ما زال مطبقًا.',
      expired: 'سجل الكفاءة هذا منتهي الصلاحية.', unconfigured: 'لم يُضبط كمتطلب إلزامي. لم تعتمد هذه اللوحة أي كفاءة.',
      states: { RECORDED: 'مسجل', VERIFIED: 'متحقق منه وفق القواعد الحالية', PENDING: 'قيد الانتظار', FAILED: 'غير مستوفى', NOT_ASSESSED: 'لم يُقيّم', NOT_CONFIGURED: 'غير مضبوط', UNAVAILABLE: 'غير متاح' },
      roles: { WORKER: 'العامل', SITE_SUPERVISOR: 'المشرف المعيّن', SAFETY_MANAGER: 'مسؤول السلامة', ORG_ADMIN: 'أدمن الشركة', SYSTEM_ADMIN: 'أدمن النظام' },
      sections: { hazards: 'أخطار التصريح وتقييم المخاطر', register: 'عناصر سجل المخاطر المرتبطة', checklist: 'قائمة التحقق من السلامة', gates: 'بوابات السلامة', isolations: 'العزل وLOTO', passports: 'الكفاءة وجوازات السلامة', conflicts: 'تعارضات SIMOPS', stopworks: 'حالات إيقاف العمل', suspensions: 'سجل تعليق التصريح', resumes: 'طلبات الاستئناف المنضبط' },
      raw: { YES: 'نعم', NO: 'لا', NA: 'لا ينطبق', UNANSWERED: 'دون إجابة', VERIFIED: 'متحقق منه', PENDING: 'قيد الانتظار', CLOSED: 'مغلق', OPEN: 'مفتوح', APPROVED: 'معتمد', REJECTED: 'مرفوض', LOW: 'منخفض', MEDIUM: 'متوسط', HIGH: 'مرتفع', CRITICAL: 'حرج', RESOLVED: 'تمت المعالجة', CONTROLLED: 'تحت السيطرة', CANCELLED: 'ملغى' },
      loto: {
        plan: 'التفاصيل المسجلة للعزل (نص حر — ليست خطة عزل معتمدة)', execution: 'تطبيق العزل والأقفال فعليًا', notRecorded: 'غير مسجّل بشكل منفصل',
        verification: 'التحقق', verPending: 'لا يوجد تحقق مسجل بعد', verDone: 'مسجّل بحالة VERIFIED', verOther: 'الحالة', evidenceStored: 'نص الدليل المخزّن في السجل', verifiedAt: 'وقت تسجيل التحقق', closedAt: 'آخر وقت تحقق مخزّن في السجل',
        verifier: 'هوية المتحقِّق', notShown: 'غير معروضة في هذه الشاشة', release: 'الإطلاق', relNone: 'غير مسجّل', relDone: 'مسجّل بحالة CLOSED', relDetail: 'وقت الإطلاق والجهة التي نفّذته غير معروضين في هذه الشاشة.',
        next: 'الخطوة التالية', nextPending: 'يسجّل مسؤول السلامة دليل التحقق (إجراء قائم).', nextVerified: 'يبقى العزل مطبَّقًا حتى يطلقه مسؤول السلامة؛ ولا يُغلق التصريح ما دام مطبَّقًا (قاعدة قائمة).',
        stale: 'لا يُتتبَّع في هذا السجل ما إذا كان الدليل السابق ما زال سارياً بعد تغييرات لاحقة.'
      },
      windows: { NOT_STARTED: 'لم يحِن موعد البدء المخطط', PAST_END: 'انتهى الوقت المخطط', IN_WINDOW: 'ضمن الوقت المخطط؛ السماح بالعمل قرار منفصل' },
      reasons: { 'Pending resumption authorization': 'بانتظار اعتماد الاستئناف', 'Permit stopped — authorized resume required': 'التصريح موقوف؛ يلزم استئناف معتمد', 'Active stop-work case': 'توجد حالة إيقاف عمل مفتوحة', 'Unverified safety gates': 'بوابات سلامة لم يُتحقق منها', 'LOTO isolation verification required': 'يلزم التحقق من العزل وLOTO', 'Safety Passport competency verification required': 'يلزم التحقق من الكفاءة وجواز السلامة', 'High residual risk requires HSE review': 'المخاطر المتبقية المرتفعة تتطلب مراجعة السلامة', 'SIMOPS conflict review required': 'يلزم مراجعة تعارض الأعمال المتزامنة' }
    }
  };
  const element = (tag, text, className) => { const node = document.createElement(tag); if (text !== undefined) node.textContent = text; if (className) node.className = className; return node; };
  const header = element('header', undefined, 'sp-evidence__header');
  const heading = element('h2'); heading.id = 'safetyEvidenceTitle'; host.setAttribute('aria-labelledby', heading.id);
  const refresh = element('button', '', 'sp-btn sp-btn--secondary'); refresh.type = 'button';
  header.append(heading, refresh);
  const notice = element('p', '', 'sp-evidence__notice');
  const feedback = element('p', '', 'sp-evidence__feedback'); feedback.setAttribute('role', 'status');
  const body = element('div'); body.id = 'safetyEvidenceBody';
  host.append(header, notice, feedback, body);
  let state = 'loading', data, controller, sequence = 0, readAt = 0;
  const identity = () => document.cookie.split(';').map(x => x.trim()).filter(x => /^(safepermit_identity|safepermit_mode)=/.test(x)).sort().join(';');
  let session = identity();
  const lang = () => document.documentElement.lang === 'ar' ? 'ar' : 'en';
  // One date shape on the permit pages: "27 Dec 2026 · 15:30" / "27 ديسمبر 2026 · 15:30".
  const stamp = value => { const d = new Date(value); return d.toLocaleDateString(lang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }); };
  function field(list, label, value) { const row = element('div'); row.append(element('dt', label), element('dd', value)); list.append(row); }
  function href(path) { return new URL(path, root).href; }
  function linkFor(section, p) {
    const id = encodeURIComponent(p.permitNumber);
    if (workspace === 'safety') {
      const kind = { register: 'risks', gates: 'gates', isolations: 'isolations', passports: 'passports', conflicts: 'conflicts', stopworks: 'stopworks' }[section];
      if (kind) return href('safety/risk-command-center/?id=' + id + '#' + kind);
      if (['suspensions', 'resumes'].includes(section) || section === 'next' && p.status === 'STOPPED') return href('safety/controlled-resume/?id=' + id);
      return href('safety/review-permit/?id=' + id);
    }
    if (workspace === 'worker') {
      if (p.status === 'RETURNED_FOR_CORRECTION') return href('worker/permit-details/?id=' + id + '#correctionAction');
      if (p.status === 'ACTIVE') return href('worker/permit-details/?id=' + id + '#workerCompletionReport');
      return href(p.status === 'DRAFT' ? 'worker/tasks/' : 'worker/approval-tracking/?id=' + id);
    }
    if (workspace === 'supervisor') return href((p.status === 'PENDING_SUPERVISOR_REVIEW' ? 'supervisor/review-permit/' : 'supervisor/permit-details/') + '?id=' + id);
    return href(p.status === 'APPROVED' ? 'admin/active-permits/?status=approved&q=' + id : 'admin/review-permit/?id=' + id);
  }
  function linkLabel(section, p, c) {
    if (workspace === 'safety') return c.links[section] || (['suspensions', 'resumes'].includes(section) || p.status === 'STOPPED' && section === 'next' ? c.links.resume : c.links.review);
    if (workspace === 'worker') return p.status === 'RETURNED_FOR_CORRECTION' ? c.links.correction : p.status === 'ACTIVE' ? c.links.completion : p.status === 'DRAFT' ? c.links.tasks : c.links.tracking;
    if (workspace === 'supervisor') return p.status === 'PENDING_SUPERVISOR_REVIEW' ? c.links.review : c.open;
    return p.status === 'APPROVED' ? c.links.activation : c.links.review;
  }
  function render() {
    const c = copy[lang()]; heading.textContent = c.title; refresh.textContent = c.refresh; notice.textContent = c.notice;
    refresh.setAttribute('aria-disabled', String(state === 'loading')); body.hidden = state !== 'loaded'; body.setAttribute('aria-busy', String(state === 'loading'));
    feedback.textContent = state === 'loaded' ? c.checked + ': ' + stamp(data.checkedAt) : c[state];
    feedback.setAttribute('role', ['failed', 'denied', 'missing'].includes(state) ? 'alert' : 'status');
    body.replaceChildren(); if (state !== 'loaded') return;
    const facts = element('dl', undefined, 'sp-evidence__facts');
    field(facts, c.status, window.SafePermitStatusDisplay.label(data.permit.status, lang()));
    field(facts, c.validity, c.windows[data.validity]);
    field(facts, c.next, c.roles[data.nextRole] || c.noNext);
    body.append(facts);
    // Each destination is offered once, and never as a link that only reloads the page the person is on.
    const offered = new Set();
    const offer = (section, holder) => {
      const target = new URL(linkFor(section, data.permit));
      if (offered.has(target.href) || target.pathname === location.pathname && !target.hash) return;
      offered.add(target.href);
      const a = element('a', linkLabel(section, data.permit, c), 'sp-btn sp-btn--secondary'); a.href = target.href; holder.append(a);
    };
    if (data.nextRole && roleKeys[workspace].includes(data.nextRole)) offer('next', body);
    const checks = element('dl', undefined, 'sp-evidence__checks');
    field(checks, c.risk, data.existingChecks.riskAcceptable ? c.met : c.notMet);
    field(checks, c.checklist, data.existingChecks.checklistComplete ? c.met : c.notMet);
    body.append(checks);
    const blockers = element('div', undefined, 'sp-evidence__blockers'); blockers.append(element('h3', c.blockers));
    if (!data.legacySafetyReview.blockers.length) blockers.append(element('p', c.noBlockers));
    else { const ul = element('ul'); data.legacySafetyReview.blockers.forEach(reason => ul.append(element('li', (c.reasons[reason] || reason) + ' — ' + c.roles.SAFETY_MANAGER))); blockers.append(ul); }
    body.append(blockers);
    offer('checklist', body); // the permit's own page, for every section without a page of its own
    const updates = element('a', c.updates, 'sp-btn sp-btn--secondary'); updates.href = href(workspace + '/notifications/'); body.append(updates);
    const records = element('div', undefined, 'sp-evidence__records');
    data.sections.forEach(section => {
      const details = element('details'); details.dataset.evidenceKind = section.key;
      const summary = element('summary'); const state = element('span', undefined, 'sp-evidence__state');
      state.append(element('span', String(section.items.length), 'sp-evidence__count'), ' · ', element('span', c.states[section.state], 'sp-evidence__badge'));
      summary.append(element('span', c.sections[section.key], 'sp-evidence__title'), state); details.dataset.state = section.state; details.append(summary);
      const content = element('div', undefined, 'sp-evidence__content');
      content.append(element('p', c.owner + ': ' + c.roles[section.responsibleRole]));
      if (!section.items.length) content.append(element('p', c.none));
      if (section.key === 'isolations') content.append(element('p', c.configured + ': ' + (data.requirements.typeRequiresIsolation ? c.yes : c.no)));
      if (section.key === 'passports') content.append(element('p', c.competency + ': ' + (data.requirements.competencyCheckRequired ? c.yes : c.unconfigured)));
      const list = element('ul', undefined, 'sp-evidence__items');
      if (section.key === 'isolations' && section.items.length) content.append(element('p', c.loto.stale, 'sp-evidence__hint'));
      section.items.forEach(item => {
        const li = element('li'); li.append(element('h4', item.title));
        if (section.key === 'isolations') {
          // Only what the isolation record stores. Execution, the verifier, and the release actor/time are not shown or inferred.
          const l = c.loto, closed = item.status === 'CLOSED', verified = item.status === 'VERIFIED', pending = item.status === 'PENDING';
          li.append(element('p', c.states[item.state] + ' · ' + (c.raw[item.status] || window.SafePermitStatusDisplay.label(item.status, lang()))));
          const facts = element('dl', undefined, 'sp-evidence__loto');
          if (item.details) field(facts, l.plan, item.details);
          field(facts, l.execution, l.notRecorded);
          field(facts, l.verification, pending ? l.verPending : verified ? l.verDone : closed ? l.notRecorded : l.verOther + ': ' + item.status);
          if (item.evidence) field(facts, l.evidenceStored, item.evidence);
          if (item.at) field(facts, closed ? l.closedAt : l.verifiedAt, stamp(item.at.endsWith('Z') ? item.at : item.at + 'Z'));
          field(facts, l.verifier, l.notShown);
          field(facts, l.release, closed ? l.relDone : l.relNone);
          li.append(facts);
          // M3-b1: the structured plan block exists when the server sent a summary, or told an authorised viewer why there is none; otherwise the legacy panel is unchanged.
          if ((item.structured || item.structuredUnavailable) && window.SafePermitStructuredPlan) { const holder = element('div', undefined, 'sp-plan'); li.append(holder); window.SafePermitStructuredPlan.mount(holder, item); }
          if (closed) { li.append(element('p', l.relDetail)); li.append(element('p', c.released)); }
          else if (pending) li.append(element('p', l.next + ': ' + l.nextPending));
          else if (verified) li.append(element('p', l.next + ': ' + l.nextVerified));
          list.append(li); return;
        }
        li.append(element('p', c.states[item.state] + ' · ' + (c.raw[item.status] || window.SafePermitStatusDisplay.label(item.status, lang()))));
        const fields = element('dl');
        // The checklist question is the title already; its detail is only the internal item code.
        if (item.details && section.key !== 'checklist') field(fields, c.detail, item.details);
        if (item.evidence) field(fields, c.evidence, item.evidence);
        if (item.initialScore !== null) field(fields, c.score, item.initialScore + ' → ' + item.residualScore);
        if (item.at) field(fields, c.at, stamp(item.at.endsWith('Z') ? item.at : item.at + 'Z'));
        if (item.validUntil) { field(fields, c.expiry, item.validUntil); if (item.validUntil < data.checkedAt.slice(0, 10)) li.append(element('p', c.expired)); }
        if (section.key === 'isolations' && item.status === 'CLOSED') li.append(element('p', c.released));
        li.append(fields); list.append(li);
      });
      content.append(list);
      offer(section.key, content);
      details.append(content); records.append(details);
    });
    body.append(records);
  }
  function valid(value) {
    const keys = Object.keys(copy.en.sections), states = Object.keys(copy.en.states);
    return value && value.lifecycleModel === 'LEGACY' && value.isAuthorizationDecision === false
      && Number.isFinite(Date.parse(value.checkedAt)) && typeof value.permit?.status === 'string' && typeof value.permit.permitNumber === 'string'
      && Number.isSafeInteger(value.permit.version) && Array.isArray(value.viewerRoles) && value.viewerRoles.some(role => roleKeys[workspace].includes(role))
      && typeof value.existingChecks?.riskAcceptable === 'boolean' && typeof value.existingChecks.checklistComplete === 'boolean'
      && typeof value.requirements?.typeRequiresIsolation === 'boolean' && typeof value.requirements.competencyCheckRequired === 'boolean'
      && Array.isArray(value.legacySafetyReview?.blockers) && value.legacySafetyReview.blockers.every(r => typeof r === 'string')
      && Object.hasOwn(copy.en.windows, value.validity) && (value.nextRole === null || Object.hasOwn(copy.en.roles, value.nextRole))
      && Array.isArray(value.sections) && value.sections.length === keys.length && new Set(value.sections.map(s => s.key)).size === keys.length
      && value.sections.every(s => keys.includes(s.key) && states.includes(s.state) && Object.hasOwn(copy.en.roles, s.responsibleRole)
        && Array.isArray(s.items) && s.items.every(i => typeof i.title === 'string' && typeof i.status === 'string' && states.includes(i.state)));
  }
  async function load() {
    const request = ++sequence; if (controller) controller.abort(); controller = new AbortController(); const pending = controller, signal = pending.signal;
    data = null; state = 'loading'; render(); const requestIdentity = identity(); session = requestIdentity; const id = new URLSearchParams(location.search).get('id');
    if (!id) { state = 'missing'; render(); return; }
    const timeout = setTimeout(() => pending.abort(), 20000);
    try {
      const response = await fetch(new URL('api/permits/' + encodeURIComponent(id) + '/safety-evidence', root), { credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' }, signal });
      if (request !== sequence) return;
      if ([401, 403].includes(response.status)) state = 'denied';
      else if (response.status === 404) state = 'missing';
      else if (!response.ok) state = 'failed';
      else { const value = await response.json(); if (request !== sequence) return; if (identity() !== requestIdentity) { state = 'stale'; } else if (!valid(value)) { state = 'failed'; } else { data = value; readAt = Date.now(); state = 'loaded'; } }
    } catch (_) { if (request !== sequence) return; state = 'failed'; }
    finally { clearTimeout(timeout); }
    if (request === sequence) render();
  }
  function invalidate() { ++sequence; if (controller) controller.abort(); data = null; state = 'stale'; render(); }
  refresh.addEventListener('click', () => { if (state !== 'loading') load(); });
  document.addEventListener('safepermit:languagechange', render);
  document.addEventListener('visibilitychange', () => { if (document.hidden) invalidate(); });
  window.addEventListener('pageshow', e => { if (e.persisted) { invalidate(); load(); } });
  window.addEventListener('popstate', load);
  window.addEventListener('focus', () => { if (state === 'stale' || Date.now() - readAt > 60000) load(); });
  window.addEventListener('safepermit:permits-updated', invalidate);
  window.addEventListener('safepermit:safety-updated', invalidate);
  document.addEventListener('safepermit:accountsettingschanged', invalidate);
  // Do not leave an old claim visible indefinitely; this timer performs no HTTP or database work.
  setInterval(() => { if (identity() !== session) { session = identity(); invalidate(); } else if (state === 'loaded' && Date.now() - readAt > 60000) invalidate(); }, 5000);
  load();
})();
