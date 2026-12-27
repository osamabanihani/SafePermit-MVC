/* Read-only LEGACY journey vocabulary. Links navigate; only existing server actions authorize changes. */
(function (root) {
  'use strict';
  const pick = (en, ar) => root.document?.documentElement.lang === 'ar' ? ar : en;
  const roles = { worker: ['Worker', 'العامل'], supervisor: ['Assigned supervisor', 'المشرف المعيّن'], safety: ['Safety Officer', 'مسؤول السلامة'], admin: ['Company Admin', 'أدمن الشركة'] };
  const states = {
    DRAFT: ['worker', 'Complete your permit', 'أكمل تجهيز تصريحك', 'Review the four preparation steps, then submit. A saved draft does not authorize work.', 'راجع خطوات التجهيز الأربع ثم أرسل الطلب. حفظ المسودة لا يسمح بالعمل.'],
    PENDING_SUPERVISOR_REVIEW: ['supervisor', 'Supervisor review', 'مراجعة المشرف', 'The assigned supervisor reviews this individual request before Safety review.', 'يراجع المشرف المعيّن هذا الطلب الفردي قبل مراجعة السلامة.'],
    PENDING_SAFETY_REVIEW: ['safety', 'Safety review', 'مراجعة السلامة', 'Safety reviews the recorded controls and evidence. Work is not authorized.', 'يراجع مسؤول السلامة الضوابط والأدلة المسجلة. لم يُسمح بالعمل.'],
    PENDING_ADMIN_APPROVAL: ['admin', 'Final approval review', 'مراجعة الاعتماد النهائي', 'Admin reviews the request. Approval and activation are separate steps.', 'يراجع الأدمن الطلب. الاعتماد والتفعيل خطوتان منفصلتان.'],
    APPROVED: ['admin', 'Awaiting activation', 'بانتظار التفعيل', 'Approved is not Active. Admin must check the current requirements and activate the permit before work starts.', 'المعتمد ليس نشطًا. يفحص الأدمن المتطلبات الحالية ويفعّل التصريح قبل بدء العمل.'],
    ACTIVE: ['worker', 'Follow the active permit', 'التزم بالتصريح النشط', 'This permit is recorded as Active. Check validity and current safety evidence below. Stop and report unsafe conditions; file the final report when work ends.', 'هذا التصريح مسجل كنشط. راجع الصلاحية وأدلة السلامة أدناه. أوقف العمل وبلّغ عن الظروف غير الآمنة، وقدّم التقرير النهائي عند انتهاء العمل.'],
    RETURNED_FOR_CORRECTION: ['worker', 'Read comments and correct', 'اقرأ الملاحظات وصحّح الطلب', 'Read the reviewer’s reason, correct the existing request and resubmit through the same review sequence. Do not create a replacement request for this correction.', 'اقرأ سبب الإعادة، وصحّح الطلب نفسه ثم أعد إرساله عبر تسلسل المراجعة ذاته. لا تنشئ طلبًا بديلًا لهذا التصحيح.'],
    STOPPED: ['safety', 'Work must remain stopped', 'يجب أن يبقى العمل متوقفًا', 'Review the stop reason and current blockers. Closing a stop case or requesting resume does not authorize restarting work; the existing controlled review is required.', 'راجع سبب الإيقاف والموانع الحالية. إغلاق حالة الإيقاف أو طلب الاستئناف لا يسمح باستئناف العمل؛ تلزم المراجعة المضبوطة الحالية.'],
    EXPIRED: ['worker', 'Permit expired', 'انتهت صلاحية التصريح', 'Do not continue work on this permit. You can complete the final report for work already performed; any further work needs a valid permit.', 'لا تواصل العمل بهذا التصريح. يمكنك تقديم التقرير النهائي للعمل المنفذ؛ وأي عمل لاحق يحتاج تصريحًا صالحًا.'],
    REJECTED: [null, 'Request rejected', 'رُفض الطلب', 'Read the rejection reason in the decision history. This permit does not authorize work. Discuss the scope with your supervisor before preparing another request.', 'اقرأ سبب الرفض في سجل القرارات. هذا التصريح لا يسمح بالعمل. ناقش نطاق المهمة مع المشرف قبل تجهيز طلب آخر.'],
    CANCELLED: [null, 'Request cancelled', 'أُلغي الطلب', 'This permit does not authorize work. Read its history and return to your assignments for any remaining work.', 'هذا التصريح لا يسمح بالعمل. راجع سجله وارجع إلى التكليفات لأي عمل متبقٍ.'],
    CLOSED: [null, 'Permit closed', 'أُغلق التصريح', 'The record is retained for history. A closed permit cannot be used to start or resume work.', 'يُحتفظ بالتصريح في السجل. التصريح المغلق لا يُستخدم لبدء العمل أو استئنافه.']
  };
  function describe(permit, workspace) {
    const p = permit || {}, display = root.SafePermitStatusDisplay?.describe(p.serverStatus || p.status);
    const conflict = p.serverStatus && p.status && display?.code !== root.SafePermitStatusDisplay?.describe(p.status).code;
    const code = display?.legacy && !conflict ? display.code : '', row = states[code];
    if (!row) return { code: conflict ? 'CONFLICTING_RECORDS' : display?.code || '', known: false, title: pick('Status needs verification', 'الحالة تحتاج تحققًا'), actor: pick('Not determined', 'غير محدد'), body: pick('No next action is available for this status. Refresh the record or contact your administrator. Do not start or resume work.', 'لا يتوفر إجراء تالٍ لهذه الحالة. حدّث السجل أو راجع الأدمن. لا تبدأ العمل أو تستأنفه.'), path: null };
    let [actor, en, ar, bodyEn, bodyAr] = row;
    const report = String(p.completionReport?.status || '').toLowerCase();
    if (['ACTIVE', 'EXPIRED'].includes(code) && ['submitted', 'acknowledged', 'returned'].includes(report)) {
      [actor, en, ar, bodyEn, bodyAr] = report === 'submitted'
        ? ['supervisor', 'Final report awaiting acknowledgment', 'التقرير النهائي بانتظار تأكيد الاستلام', 'The supervisor reads the worker’s report and acknowledges it or returns it with comments. This report is separate from permit approval.', 'يقرأ المشرف تقرير العامل ويؤكد استلامه أو يعيده بملاحظات. هذا التقرير منفصل عن اعتماد التصريح.']
        : report === 'acknowledged'
          ? ['admin', 'Final report acknowledged', 'تم تأكيد استلام التقرير النهائي', 'Admin handles permit closure through the existing closure checks. Report acknowledgment is not permission to resume work.', 'يتولى الأدمن إغلاق التصريح وفق فحوص الإغلاق الحالية. تأكيد استلام التقرير لا يسمح باستئناف العمل.']
          : ['worker', 'Correct the final report', 'صحّح التقرير النهائي', 'Read the supervisor’s comments in the final report, correct it and send it again. This does not reopen the permit approval process.', 'اقرأ ملاحظات المشرف في التقرير النهائي، وصحّحه وأرسله مجددًا. هذا لا يعيد فتح اعتماد التصريح.'];
    }
    const id = encodeURIComponent(p.permitNumber || p.id || ''), task = p.assignmentId || p.basicInfo?.assignmentId;
    let path = null, action = null;
    if (workspace === 'worker' && code === 'DRAFT' && task) { path = 'worker/create-permit/basic-info/?task=' + encodeURIComponent(task); action = pick('Continue permit preparation', 'متابعة تجهيز التصريح'); }
    if (workspace === 'worker' && code === 'RETURNED_FOR_CORRECTION') { path = 'worker/permit-details/?id=' + id + '#correctionAction'; action = pick('Read correction instructions', 'قراءة تعليمات التصحيح'); }
    if (workspace === 'worker' && ['ACTIVE', 'EXPIRED'].includes(code)) { path = 'worker/permit-details/?id=' + id + '#workerCompletionReport'; action = pick(report ? 'View final report' : 'Open final work report', report ? 'عرض التقرير النهائي' : 'فتح تقرير إنجاز العمل'); }
    if (workspace === 'supervisor' && code === 'PENDING_SUPERVISOR_REVIEW') { path = 'supervisor/review-permit/?id=' + id; action = pick('Review this permit', 'مراجعة هذا التصريح'); }
    if (workspace === 'supervisor' && report && ['ACTIVE', 'EXPIRED'].includes(code)) { path = 'supervisor/permit-details/?id=' + id + '#supervisorCompletionReport'; action = pick('Read final work report', 'قراءة تقرير إنجاز العمل'); }
    if (workspace === 'safety' && code === 'PENDING_SAFETY_REVIEW') { path = 'safety/review-permit/?id=' + id; action = pick('Review safety evidence', 'مراجعة أدلة السلامة'); }
    if (workspace === 'safety' && code === 'STOPPED') { path = 'safety/controlled-resume/?id=' + id; action = pick('Review stop and resume steps', 'مراجعة خطوات الإيقاف والاستئناف'); }
    if (workspace === 'admin' && code === 'PENDING_ADMIN_APPROVAL') { path = 'admin/review-permit/?id=' + id; action = pick('Review final approval', 'مراجعة الاعتماد النهائي'); }
    if (workspace === 'admin' && code === 'APPROVED') { path = 'admin/active-permits/?status=approved&q=' + id; action = pick('Open activation checks', 'فتح فحوص التفعيل'); }
    if (workspace === 'admin' && code === 'ACTIVE' && report) { path = 'admin/active-permits/?view=closure&q=' + id; action = pick('Review report and closure checks', 'مراجعة التقرير وفحوص الإغلاق'); }
    if (workspace === 'admin' && code === 'EXPIRED') {
      bodyEn = 'This permit is expired and cannot authorize work. Review any final report and history. The current closure action is available for Active permits only; expiry is not permission to reopen or close it.';
      bodyAr = 'انتهت صلاحية التصريح ولا يجيز العمل. راجع التقرير النهائي والسجل إن وُجدا. إجراء الإغلاق الحالي متاح للتصاريح النشطة فقط؛ انتهاء الصلاحية لا يسمح بإعادة الفتح أو الإغلاق.';
      path = null;
    }
    return { code, known: true, title: pick(en, ar), actor: actor ? pick(...roles[actor]) : pick('No next review', 'لا توجد مراجعة تالية'), body: pick(bodyEn, bodyAr), path: id ? path : null, action };
  }
  function requestError(error) {
    const messages = {
      403: ['Your account cannot perform this action. Your inputs are kept; refresh or contact your administrator.', 'لا يملك حسابك صلاحية هذا الإجراء. احتُفظ بمدخلاتك؛ حدّث الحالة أو راجع الأدمن.'],
      404: ['This record is unavailable to your account. Refresh the current list.', 'هذا السجل غير متاح لحسابك. حدّث القائمة الحالية.'],
      409: ['The record changed or this action is no longer available. Refresh and review the current state before trying again.', 'تغير السجل أو لم يعد الإجراء متاحًا. حدّث الحالة وراجعها قبل إعادة المحاولة.'],
      401: ['Your session has ended. Sign in again, then check the current state before repeating the action.', 'انتهت جلستك. أعد تسجيل الدخول، ثم راجع الحالة الحالية قبل تكرار الإجراء.'],
      503: ['The service is unavailable. The outcome is not confirmed; refresh before repeating an action.', 'الخدمة غير متاحة. لم تُؤكد النتيجة؛ حدّث الحالة قبل تكرار الإجراء.']
    };
    // No response at all (offline, or the connection dropped): the browser's own text ("Failed to fetch") is not shown.
    const unreachable = !Number.isInteger(error?.status) && (root.navigator?.onLine === false || (error?.name === 'TypeError' && /fetch|network|load failed/i.test(error?.message || '')));
    if (unreachable) return pick('Could not reach the server. The outcome is not confirmed; check the connection and refresh before trying again.', 'تعذّر الاتصال بالخادم. لم تُؤكد النتيجة؛ تحقق من الاتصال وحدّث الحالة قبل إعادة المحاولة.');
    return messages[error?.status] ? pick(...messages[error.status]) : (error?.message && (root.SafePermitI18n?.translateValue?.(error.message) || error.message)) || pick('Could not confirm the operation. Refresh before trying again.', 'تعذر تأكيد العملية. حدّث الحالة قبل إعادة المحاولة.');
  }
  const element = (tag, text, cls) => { const el = root.document.createElement(tag); if (text) el.textContent = text; if (cls) el.className = cls; return el; };
  function summary(permit, role) {
    const model = describe(permit, role), box = element('div', null, 'sp-journey-summary');
    box.dataset.status = model.code; box.append(element('strong', model.title));
    box.append(element('span', pick('Next responsibility: ', 'مسؤولية الخطوة التالية: ') + model.actor), element('p', model.body));
    return box;
  }
  root.SafePermitJourney = Object.freeze({ describe, summary, requestError });
  if (!root.document?.querySelector) return;
  function mount() {
    const workspace = root.location.pathname.split('/').filter(Boolean).find(x => ['worker', 'supervisor', 'safety', 'admin'].includes(x));
    const anchor = root.document.getElementById('permitStatusLayers') || root.document.querySelector('[data-sp-safety-evidence]');
    if (!workspace || !anchor || !/\/(permit-details|review-permit)\//.test(root.location.pathname)) return;
    const id = new URLSearchParams(root.location.search).get('id');
    let host = root.document.getElementById('permitJourney');
    if (!host) { host = element('section', null, 'sp-journey'); host.id = 'permitJourney'; host.setAttribute('aria-label', pick('Current next step', 'الخطوة التالية الحالية')); ((workspace === 'worker' && root.document.getElementById('workerCompletionReport')) || anchor).before(host); }
    host.setAttribute('aria-label', pick('Current next step', 'الخطوة التالية الحالية'));
    host.hidden = false; host.replaceChildren();
    if (root.SafePermitData?.permitsAvailable === false) {
      host.append(element('p', pick('The current permit state is unavailable. Refresh before acting.', 'حالة التصريح الحالية غير متاحة. حدّث السجل قبل اتخاذ إجراء.'))); return;
    }
    const permit = root.SafePermitData?.getPermit(id); if (!permit) { host.hidden = true; return; }
    host.hidden = false; host.append(summary(permit, workspace));
    const model = describe(permit, workspace), actions = element('div', null, 'sp-journey__actions');
    const target = model.path && new URL(model.path, root.SafePermitPaths.projectRoot);
    const sameReview = ['safety', 'admin'].includes(workspace) && target?.pathname === root.location.pathname && /\/review-permit\//.test(root.location.pathname);
    if (model.path && !sameReview) { const a = element('a', model.action, 'sp-btn sp-btn--primary'); a.href = target.href; actions.append(a); }
    if (sameReview) {
      const decision = root.document.getElementById('submitDecisionButton')?.closest('section');
      if (decision) { decision.id = 'permitDecision'; decision.tabIndex = -1; const a = element('a', pick('Go to review decision', 'الانتقال إلى قرار المراجعة'), 'sp-btn sp-btn--secondary'); a.href = '#permitDecision'; actions.append(a); }
    }
    const evidence = root.document.querySelector('[data-sp-safety-evidence]');
    if (evidence) { const a = element('a', pick('Review safety evidence & blockers', 'مراجعة أدلة السلامة والموانع'), 'sp-btn sp-btn--secondary'); a.href = '#safetyEvidenceTitle'; actions.append(a); }
    if (actions.childElementCount) host.append(actions);
  }
  ['DOMContentLoaded', 'safepermit:languagechange', 'safepermit:permits-updated'].forEach(event => root.document.addEventListener(event, mount));
  root.addEventListener('safepermit:permits-updated', mount); root.addEventListener('pageshow', mount);
  if (root.document.readyState !== 'loading') mount();
})(typeof window !== 'undefined' ? window : globalThis);
