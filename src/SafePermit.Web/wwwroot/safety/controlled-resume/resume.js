(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const pick = (en, ar) => document.documentElement.lang === 'ar' ? ar : en;
  const tr = value => window.SafePermitI18n?.translateValue ? window.SafePermitI18n.translateValue(String(value)) : String(value);
  let current = null, snapshot = null, stops = [], busy = false, generation = 0;
  let lastFeedback = null, stoppedGeneration = 0;
  const query = new URLSearchParams(location.search).get('id');
  if (query) $('permit').value = query;
  // The local harness simulates this review; in server mode the decision is recorded by the server.
  if ($('resumeReviewHeading')) $('resumeReviewHeading').textContent = /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "") ? 'HSE review' : 'HSE review (demo simulation)';
  function node(tag, text) { const el = document.createElement(tag); if (text !== undefined) el.textContent = text; return el; }
  function feedback(en, ar, error = false) {
    // In server mode the record is stored by the server, not in this browser.
    if (window.SafePermitData && window.SafePermitData.mode === 'server') { en = String(en).replace(' saved locally.', ' saved.'); ar = String(ar).replace(' محليًا', ''); }
    lastFeedback = [en, ar];
    $('result').dataset.state = error ? 'error' : 'success';
    $('result').textContent = pick(en, ar);
  }
  const labels = {
    type:['Event','الحدث'], action:['Decision','القرار'], reviewer:['Reviewer','المراجع'],
    notes:['Evidence / rationale','الأدلة / المبرر'], from:['From stage','من المرحلة'], to:['To stage','إلى المرحلة'],
    at:['Recorded at','وقت التسجيل'], reviewedAt:['Reviewed at','وقت المراجعة'], comment:['Rationale','المبرر'],
    previousStatus:['Previous stage','المرحلة السابقة'], newStatus:['Resulting stage','المرحلة الناتجة'],
    decision:['Decision','القرار'], permitId:['Permit ID','رقم التصريح'], role:['Role','الدور'],
    status:['Recorded state','الحالة المسجلة'], reason:['Mitigation evidence','أدلة المعالجة'],
    gates:['Unverified gates','بوابات غير متحقق منها'], stopworks:['Open stop-work cases','حالات إيقاف عمل مفتوحة'],
    risks:['Linked risk records','سجلات مخاطر مرتبطة'], highRisks:['High residual risks','مخاطر متبقية عالية'],
    isolations:['Unverified isolations','عزل غير متحقق منه'], missingIsolation:['Missing isolation','عزل مفقود'],
    passportsLinked:['Linked safety passports','جوازات سلامة مرتبطة'], competencyIssues:['Competency issues','مشكلات الكفاءة'],
    missingPassport:['Missing passport','جواز سلامة مفقود'], simops:['SIMOPS conflicts','تعارضات العمليات المتزامنة'],
    incidents:['Linked incidents','حوادث مرتبطة'], actions:['Linked actions','إجراءات مرتبطة'], passports:['All passport records','جميع سجلات جوازات السلامة'],
    createdAt:['Created at','وقت الإنشاء'], id:['Record ID','رقم السجل'],
    updatedAt:['Updated at','وقت آخر تحديث'], title:['Title','العنوان'], owner:['Owner','المسؤول'], area:['Area','المنطقة'], controls:['Controls','الضوابط'],
    verificationEvidence:['Verification evidence','أدلة التحقق'], evidence:['Evidence','الأدلة'], version:['Record version','إصدار السجل'],
    reviewerAccountId:['Reviewer account','حساب المراجع'], reviewerAccountCreatedAt:['Reviewer account created at','وقت إنشاء حساب المراجع'], server:['Stored by the server','محفوظ على الخادم'],
    permitNumber:['Permit number','رقم التصريح'], taskId:['Task ID','رقم المهمة'], caseId:['Case ID','رقم الحالة'], actor:['Recorded by','سجّله'],
    cycle:['Review cycle','دورة المراجعة'], revision:['Revision','المراجعة'], step:['Review step','خطوة المراجعة'], note:['Note','ملاحظة'], due:['Due','الاستحقاق']
  };
  // The stored codes stay as they are in the record; the officer reads them in words.
  const codes = {
    PERMIT_CREATED:['Permit created','أُنشئ التصريح'], PERMIT_DETAILS_SAVED:['Work details saved','حُفظت تفاصيل العمل'], PERMIT_RISK_SAVED:['Risk assessment saved','حُفظ تقييم المخاطر'],
    PERMIT_CHECKLIST_SAVED:['Safety checklist saved','حُفظت قائمة تحقق السلامة'], PERMIT_SUBMITTED:['Submitted for review','أُرسل للمراجعة'], PERMIT_RESUBMITTED:['Submitted again after correction','أُعيد إرساله بعد التصحيح'],
    PERMIT_APPROVE:['Approved at a review step','اعتُمد في خطوة مراجعة'], PERMIT_RETURN:['Returned for correction','أُعيد للتصحيح'], PERMIT_REJECT:['Rejected','رُفض'],
    PERMIT_ACTIVATED:['Permit activated','فُعّل التصريح'], PERMIT_STOPPED:['Work stopped','أُوقف العمل'], PERMIT_EXPIRED:['Permit expired','انتهى التصريح'], PERMIT_CANCELLED:['Permit cancelled','أُلغي التصريح'],
    PERMIT_CLOSED:['Permit closed','أُغلق التصريح'], PERMIT_CLOSED_WITHOUT_REPORT:['Closed without a final report','أُغلق دون تقرير نهائي'],
    RESUME_REQUESTED:['Resumption requested','طُلب استئناف العمل'], RESUME_APPROVE:['Resumption approved','وُوفق على الاستئناف'], RESUME_REJECT:['Resumption refused','رُفض الاستئناف'], STOP_WORK_CLOSED:['Stop-work case closed','أُغلقت حالة إيقاف العمل'],
    COMPLETION_REPORT_SUBMITTED:['Final report submitted','أُرسل التقرير النهائي'], COMPLETION_REPORT_RESUBMITTED:['Final report submitted again','أُعيد إرسال التقرير النهائي'], COMPLETION_REPORT_WITHDRAWN:['Final report withdrawn','سُحب التقرير النهائي'],
    COMPLETION_REPORT_ACKNOWLEDGED:['Final report acknowledged','أُكّد التقرير النهائي'], COMPLETION_REPORT_RETURNED:['Final report returned','أُعيد التقرير النهائي'],
    DRAFT:['Draft','مسودة'], PENDING_SUPERVISOR_REVIEW:['Pending Supervisor Review','بانتظار مراجعة المشرف'], PENDING_SAFETY_REVIEW:['Pending Safety Review','بانتظار مراجعة السلامة'], PENDING_ADMIN_APPROVAL:['Pending Admin Approval','بانتظار موافقة المسؤول'],
    APPROVED:['Approved','معتمد'], ACTIVE:['Active','نشط'], STOPPED:['Stopped','موقوف'], REJECTED:['Rejected','مرفوض'], RETURNED_FOR_CORRECTION:['Returned for correction','مُعاد للتصحيح']
  };
  function valueText(value) {
    if (value === null || value === undefined || value === '') return pick('Not recorded','غير مسجل');
    if (value === 'RESUME_REVIEW') return pick('HSE resumption review','مراجعة استئناف العمل من السلامة');
    if (value === 'approve') return pick('Approve','موافقة');
    if (value === 'reject') return pick('Reject','رفض');
    if (value === true || value === false) return value ? pick('Yes','نعم') : pick('No','لا');
    if (Object.hasOwn(codes, value)) return pick(...codes[value]);
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)))
      return new Date(value).toLocaleString(pick('en-GB','ar-JO'));
    return tr(value);
  }
  // Preserve all stored fields, including unfamiliar audit fields, as semantic key/value evidence.
  function record(value) {
    if (!value || typeof value !== 'object') return node('span', valueText(value));
    if (Array.isArray(value)) {
      const list = node('ol'); value.forEach(item => { const li = node('li'); li.append(record(item)); list.append(li); }); return list;
    }
    const dl = node('dl');
    for (const [key, item] of Object.entries(value)) {
      dl.append(node('dt', labels[key] ? pick(...labels[key]) : key.replace(/([A-Z])/g,' $1')));
      const dd = node('dd'); dd.append(record(item)); dl.append(dd);
    }
    return dl;
  }
  // Worklist of stopped permits: the officer picks one instead of typing its ID, and sees which step comes next.
  const openStop = item => !['resolved', 'closed', 'released'].includes(String(item.status ?? '').trim().toLowerCase());
  async function renderStopped() {
    $('stoppedTitle').textContent = pick('Stopped permits', 'التصاريح الموقوفة');
    $('stoppedHelp').textContent = pick('Three steps: 1) close the stop-work report once controls are verified, 2) request resumption with evidence, 3) record the HSE decision. Pick a permit to continue.', 'ثلاث خطوات: 1) أغلق بلاغ الإيقاف بعد التحقق من الضوابط، 2) اطلب الاستئناف مع الأدلة، 3) سجّل قرار السلامة. اختر تصريحًا للمتابعة.');
    const token = ++stoppedGeneration;
    const list = $('stoppedList'); list.replaceChildren();list.setAttribute('aria-busy','true');
    list.append(node('li',pick('Loading stopped permits…','جارٍ تحميل التصاريح الموقوفة…')));
    let permits, cases;
    try { [permits, cases] = await Promise.all([SafePermitSafety.permits(), SafePermitSafety.list('stopworks')]); if(window.SafePermitData.permitsAvailable===false)throw Error('Unavailable'); }
    catch (_) { if(token!==stoppedGeneration)return;list.replaceChildren(node('li',pick('Stopped permits are unavailable. Refresh the worklist before selecting a record.','التصاريح الموقوفة غير متاحة. حدّث القائمة قبل اختيار سجل.')));list.setAttribute('aria-busy','false');return; }
    if(token!==stoppedGeneration)return;list.replaceChildren();list.setAttribute('aria-busy','false');
    const stopped = permits.filter(p => String(p.status ?? '').trim().toLowerCase() === 'stopped');
    if (!stopped.length) { list.append(node('li', pick('No permit is stopped right now.', 'لا يوجد تصريح موقوف حاليًا.'))); return; }
    for (const p of stopped) {
      const id = String(p.id), mine = cases.filter(c => String(c.permitId).trim().toUpperCase() === id.toUpperCase());
      const next = mine.some(openStop) ? 'close' : p.resumeRequest?.status === 'Pending HSE Review' ? 'decide' : 'request';
      const li = node('li'); li.className = 'resume-queue__row'; li.dataset.next = next;
      const who = node('div'); who.className = 'resume-queue__who';
      who.append(node('strong', id + ' · ' + (p.basicInfo?.workTitle || p.workTitle || pick('Untitled permit', 'تصريح بلا عنوان'))));
      const reason = mine.find(openStop)?.title || mine[mine.length - 1]?.title;
      if (reason) who.append(node('small', pick('Stop reason: ', 'سبب الإيقاف: ') + reason));
      const hint = node('span', next === 'close' ? pick('Step 1: the stop-work report is still open. Close it first.', 'الخطوة 1: بلاغ الإيقاف ما زال مفتوحًا. أغلقه أولًا.')
        : next === 'request' ? pick('Step 2: ready for a resume request with evidence.', 'الخطوة 2: جاهز لطلب استئناف مع الأدلة.')
        : pick('Step 3: waiting for your HSE decision.', 'الخطوة 3: بانتظار قرار السلامة.'));
      hint.className = 'resume-queue__next';
      const actions = node('div'); actions.className = 'resume-queue__actions';
      if (next === 'close') {
        const a = node('a', pick('Open Stop-Work center', 'فتح مركز إيقاف العمل')); a.className = 'sp-btn sp-btn--primary'; a.href = '../risk-command-center/?id=' + encodeURIComponent(id) + '#stopworks'; actions.append(a);
      } else {
        const b = node('button', next === 'request' ? pick('Request resumption', 'طلب الاستئناف') : pick('Review and decide', 'مراجعة وقرار')); b.type = 'button'; b.className = 'sp-btn sp-btn--primary';
        b.onclick = () => { if(busy)return; $('permit').value = id; run(inspect).then(() => $('resumeEvidenceTitle').scrollIntoView({ block: 'start' })); };
        actions.append(b);
      }
      li.append(who, hint, actions); list.append(li);
    }
  }
  function lockReviewer() {
    const account = window.SafePermitAccounts?.sessionAccount?.();
    if (account?.name) { $('reviewer').value = account.name; $('reviewer').readOnly = true; }
  }
  function section(parent, title, content) { parent.append(node('h3',title),content); }
  function details(title, content) {
    const disclosure = node('details'); disclosure.append(node('summary',title),content); return disclosure;
  }
  function controls() {
    const same = current && String(current.id) === $('permit').value.trim() && current.status === 'Stopped' && window.SafePermitStatusDisplay.describe(current.serverStatus||current.status).code === 'STOPPED';
    const recordsReady = !!snapshot && Array.isArray(stops), openCases = recordsReady && stops.some(openStop), pending = current?.resumeRequest?.status === 'Pending HSE Review';
    $('request').disabled = busy || !same || !recordsReady || openCases || pending;
    $('submit').disabled = busy || !same || !recordsReady || openCases || !pending;
    actionHelp.textContent = !same ? pick('Select and refresh a Stopped permit before taking a resume action.','اختر تصريحًا موقوفًا وحدّث حالته قبل إجراء الاستئناف.') : !recordsReady ? pick('Evidence is unavailable. Refresh before deciding.','الأدلة غير متاحة. حدّث الحالة قبل القرار.') : openCases ? pick('Close the stop-work cases with evidence first. Closing a case does not resume work.','أغلق حالات الإيقاف مع الأدلة أولًا. إغلاق الحالة لا يستأنف العمل.') : pending ? pick('A request is pending. Review its evidence and explicitly approve or reject; approval still follows the existing review stages.','يوجد طلب معلق. راجع أدلته واختر الموافقة أو الرفض صراحةً؛ تبقى الموافقة خاضعة لمراحل المراجعة الحالية.') : pick('Record a resume request with rationale first. The permit remains Stopped until an authorized decision.','سجّل طلب استئناف مع المبرر أولًا. يبقى التصريح موقوفًا حتى قرار مخوّل.');
    $('inspect').disabled = busy;
    document.querySelectorAll('#stoppedList button').forEach(button=>{button.disabled=busy;});
    if($('refreshStopped'))$('refreshStopped').disabled=busy;
    for (const id of ['permit','reason','reviewer','notes','decision']) $(id).disabled = busy;
    $('result').setAttribute('aria-busy',String(busy));
  }
  function render() {
    $('resumeEvidenceTitle').textContent = pick('Permit state and safety evidence','حالة التصريح وأدلة السلامة');
    $('timelineTitle').textContent = pick('Recorded audit timeline','التسلسل الزمني المسجل للتدقيق');
    $('inspect').textContent = pick('Refresh permit status','تحديث حالة التصريح');
    $('decision').options[0].textContent = pick('Choose a decision','اختر قرارًا');
    $('decisionHelp').textContent = pick('Choose explicitly. Approval returns the permit to its previous review stage. Previously Active permits return to Pending Safety Review. This screen does not authorize site work.', 'اختر صراحةً. تعيد الموافقة التصريح إلى مرحلة المراجعة السابقة. التصاريح النشطة سابقًا تعود إلى انتظار مراجعة السلامة. هذه الشاشة لا تجيز العمل في الموقع.');
    if (lastFeedback) $('result').textContent = pick(...lastFeedback);
    const evidence = $('resumeEvidence'), timeline = $('resumeTimeline');
    evidence.replaceChildren(); timeline.replaceChildren();
    if (!current) { controls(); return; }
    evidence.append(node('h3',String(current.id)+' · '+(current.basicInfo?.workTitle || current.workTitle || pick('Untitled permit','تصريح بلا عنوان'))));
    const state = node('p',pick('Current recorded state: ','الحالة المسجلة الحالية: ')+tr(current.status));
    state.className = 'resume-current-state'; state.dataset.status = current.status; evidence.append(state);
    evidence.append(node('p',pick('Stage before stop: ','المرحلة قبل الإيقاف: ')+valueText(current.previousStatusBeforeStop)));
    evidence.append(node('p',pick('Stopping remains effective until the existing HSE workflow records a permitted transition. Closed reports or visual readiness do not authorize resumption.', 'يبقى الإيقاف نافذًا حتى يسجل مسار السلامة المعتمد انتقالًا مسموحًا. إغلاق البلاغات أو الجاهزية المرئية لا يجيز الاستئناف.')));
    const list = node('ul');
    for (const blocker of snapshot?.blockers || []) list.append(node('li',tr(blocker)));
    if (!snapshot) list.append(node('li',pick('Safety checks unavailable. Refresh and investigate before deciding.','فحوص السلامة غير متاحة. أعد التحديث والتحقيق قبل القرار.')));
    else if (!snapshot.blockers.length) list.append(node('li',window.SafePermitData.mode==='server'?pick('No blockers returned by the current recorded check. This is not work authorization.','لم يُرجع الفحص المسجل الحالي موانع. هذا ليس إذنًا بالعمل.'):pick('No blockers returned by this prototype snapshot. This is not work authorization.','لم تُرجع لقطة النموذج موانع. هذا ليس إذنًا بالعمل.')));
    section(evidence,pick('Current safety blockers','موانع السلامة الحالية'),list);
    if (snapshot?.counts) evidence.append(details(pick('Inspect linked safety evidence counts','فحص أعداد أدلة السلامة المرتبطة'),record(snapshot.counts)));
    const link = node('a',pick('Open linked safety controls','فتح ضوابط السلامة المرتبطة'));
    link.className = 'sp-btn sp-btn--secondary';
    link.href = '../risk-command-center/?id='+encodeURIComponent(current.id)+'#stopworks'; evidence.append(link);
    const stopList = node('ul');
    if (stops?.length) stops.forEach(item => {
      const li = node('li',String(item.id)+' · '+valueText(item.title)+' · '+valueText(item.status));
      li.append(details(pick('Inspect stop-work evidence','فحص أدلة إيقاف العمل'),record(item))); stopList.append(li);
    });
    section(evidence,pick('Linked stop-work records','سجلات إيقاف العمل المرتبطة'),
      stops === null ? node('p',pick('Stop-work records unavailable. Refresh before deciding.','سجلات إيقاف العمل غير متاحة. أعد التحديث قبل القرار.')) :
      stops.length ? stopList : node('p',pick('No linked stop-work records returned.','لم يتم إرجاع سجلات إيقاف عمل مرتبطة.')));
    const approvals = node('ol');
    for (const [role,en,ar] of [['supervisor','Supervisor','المشرف'],['safety','Safety','السلامة'],['admin','Admin','الإدارة']]) {
      const li = node('li');
      li.append(node('h4',pick(en,ar)),node('p',window.SafePermitData.hasApprovalEvidence(current,role)
        ? pick('Documented approval shape present; sequence and current-cycle validity remain subject to existing checks.','شكل الموافقة الموثقة موجود؛ يظل التسلسل وصلاحية الدورة الحالية خاضعين للفحوص المعتمدة.')
        : pick('No valid documented approval for this stage.','لا توجد موافقة موثقة صالحة لهذه المرحلة.')),
        node('p',valueText(current[role+'Decision']?.reviewer)+' · '+valueText(current[role+'Decision']?.reviewedAt)),
        details(pick('Inspect recorded approval evidence','فحص أدلة الموافقة المسجلة'),record(current[role+'Decision']))); approvals.append(li);
    }
    section(evidence,pick('Previous recorded approval stages','مراحل الموافقة المسجلة السابقة'),approvals);
    if (current.resumeRequest) section(evidence,pick('Current resume request','طلب الاستئناف الحالي'),record(current.resumeRequest));
    if (current.resumeReview) evidence.append(details(pick('Latest HSE decision snapshot','لقطة قرار السلامة الأخير'),record(current.resumeReview)));
    const audit = Array.isArray(current.auditTrail) ? current.auditTrail : [];
    audit.forEach((event,index) => {
      const li = node('li'); li.dataset.auditIndex = index;
      li.append(node('h3',valueText(event?.type || pick('Recorded event','حدث مسجل'))),record(event)); timeline.append(li);
    });
    if (!audit.length) timeline.append(node('li',pick('No audit events recorded. Approval snapshots above are not invented audit events.','لم تُسجل أحداث تدقيق. لقطات الموافقات أعلاه ليست أحداث تدقيق مستحدثة.')));
    controls();
  }
  async function inspect() {
    const token = ++generation, id = $('permit').value.trim();
    $('decision').value = '';
    current = null; snapshot = null; stops = []; render();
    feedback('Loading permit and safety evidence…','جارٍ تحميل التصريح وأدلة السلامة…');
    const p = await SafePermitData.repository.getPermit(id);
    if (token !== generation || id !== $('permit').value.trim()) return;
    if (!p || SafePermitData.permitsAvailable===false) { feedback(SafePermitData.permitsAvailable===false?'Permit data is unavailable. Refresh before an action.':'No accessible permit record was found.',SafePermitData.permitsAvailable===false?'بيانات التصريح غير متاحة. حدّثها قبل أي إجراء.':'لم يُعثر على سجل تصريح متاح لحسابك.',true); return; }
    const [review, records] = await Promise.allSettled([SafePermitWorkflow.getReview(id),SafePermitSafety.list('stopworks')]);
    if (token !== generation || id !== $('permit').value.trim()) return;
    current = p;
    snapshot = review.status === 'fulfilled' && Array.isArray(review.value?.blockers) ? review.value : null;
    stops = records.status === 'fulfilled' ? records.value.filter(item => String(item.permitId) === id) : null;
    render();
    if (!snapshot || records.status === 'rejected') feedback('Evidence could not be fully loaded. Refresh before deciding.','تعذر تحميل الأدلة بالكامل. أعد التحديث قبل القرار.',true);
    else feedback('Permit and safety evidence loaded. Review before recording a decision.','تم تحميل التصريح وأدلة السلامة. راجعها قبل تسجيل القرار.');
  }
  async function run(action) {
    if (busy) return;
    busy = true; controls();
    try { await action(); }
    catch (error) { if(!Number.isInteger(error.status)||[403,404,409,503].includes(error.status)){current=null;snapshot=null;render();}const message=window.SafePermitJourney?.requestError(error)||tr(error.message);feedback('Action rejected: '+message,'تم رفض الإجراء: '+message,true); $('result').focus({preventScroll:true}); }
    finally { busy = false; controls(); }
  }
  async function refreshAfterSave(en, ar) {
    try { await inspect(); feedback(en, ar); }
    catch (_) {
      current = null; snapshot = null; render();
      feedback(en+' Evidence refresh failed; reload before another action.', ar+' فشل تحديث الأدلة؛ أعد التحميل قبل إجراء آخر.',true);
    }
    $('result').focus({preventScroll:true});
    renderStopped();
  }
  function required(ids) {
    ids.forEach(id => $(id).setAttribute('aria-invalid',String(!$(id).value.trim())));
    const invalid = ids.find(id => !$(id).value.trim());
    if (!invalid) return true;
    feedback('Complete the required fields and explicitly choose a decision where requested.','أكمل الحقول المطلوبة واختر القرار صراحةً عند طلبه.',true);
    for (const id of ids) $(id).setAttribute('aria-describedby', id === 'decision' ? 'decisionHelp result' : 'result');
    $(invalid).focus(); return false;
  }
  $('request').onclick = () => {
    if (!required(['permit','reason'])) return;
    run(async () => {
      await SafePermitWorkflow.requestResume($('permit').value,$('reason').value);
      $('decision').value = '';
      await refreshAfterSave(SafePermitData.mode==='server'?'Resume request recorded on the server. The permit remains Stopped pending HSE review.':'Resume request saved locally. The permit remains Stopped pending HSE review.',SafePermitData.mode==='server'?'سُجل طلب الاستئناف على الخادم. يظل التصريح موقوفًا بانتظار مراجعة السلامة.':'تم حفظ طلب الاستئناف محليًا. يظل التصريح موقوفًا بانتظار مراجعة السلامة.');
    });
  };
  $('submit').onclick = () => {
    if (!required(['permit','reviewer','notes','decision'])) return;
    run(async () => {
      const updated = await SafePermitWorkflow.decideResume($('permit').value,$('decision').value,$('reviewer').value,$('notes').value);
      $('decision').value = '';
      await refreshAfterSave((SafePermitData.mode==='server'?'HSE decision recorded on the server. Resulting stage: ':'HSE decision saved locally. Resulting stage: ')+tr(updated.status)+'. Check the existing workflow before any work.', (SafePermitData.mode==='server'?'سُجل قرار السلامة على الخادم. المرحلة الناتجة: ':'تم حفظ قرار السلامة محليًا. المرحلة الناتجة: ')+tr(updated.status)+'. تحقق من المسار المعتمد قبل أي عمل.');
    });
  };
  $('inspect').onclick = () => run(inspect);
  $('permit').addEventListener('input',() => { ++generation; current = null; snapshot = null; $('decision').value = ''; render(); });
  $('permit').addEventListener('change',() => run(inspect));
  document.addEventListener('safepermit:languagechange',() => { render(); renderStopped(); });
  document.addEventListener('safepermit:i18nready',render);
  const actionHelp=node('p',undefined,'resume-action-help');actionHelp.id='resumeActionHelp';$('request').before(actionHelp);$('request').setAttribute('aria-describedby',actionHelp.id);$('submit').setAttribute('aria-describedby','decisionHelp '+actionHelp.id);
  const refreshList=node('button',pick('Refresh stopped permits','تحديث التصاريح الموقوفة'));refreshList.id='refreshStopped';refreshList.type='button';refreshList.className='sp-btn sp-btn--secondary';refreshList.onclick=()=>renderStopped();$('stoppedHelp').after(refreshList);document.addEventListener('safepermit:languagechange',()=>{refreshList.textContent=pick('Refresh stopped permits','تحديث التصاريح الموقوفة');});
  render(); lockReviewer(); renderStopped();
  if (query) run(inspect); else feedback('Pick a stopped permit above, or enter its ID, to load its evidence.','اختر تصريحًا موقوفًا من القائمة أعلاه أو أدخل رقمه لتحميل أدلته.');
})();
