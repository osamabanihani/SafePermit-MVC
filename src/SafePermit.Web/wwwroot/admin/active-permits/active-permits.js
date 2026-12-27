(function () {
  'use strict';
  const listEl = document.getElementById('activePermitList');
  const search = document.getElementById('permitSearch');
  const filter = document.getElementById('statusFilter');
  const demo = [];
  const visibleStatuses = new Set(['Approved','Active','Closed','Stopped','Cancelled','Expired']);
  let entries = [];
  let operationPending = false;
  let readinessRun = 0, listGeneration = 0, needsReadRefresh = false;
  const reasonDrafts = new Map();
  const requestedView = new URLSearchParams(location.search).get('view');
  const closureView = requestedView === 'closure', endedView = requestedView === 'ended';
  // Work that has a final report or a closure request is a worklist, not a status: such a permit is also counted under Active or Expired.
  const awaitsClosure = p => ['Active','Expired'].includes(p.status) && !!(p.report||p.closureRequest);
  const hasEnded = p => ['Closed','Cancelled'].includes(p.status);
  // The states of this page, in the order of the work. Each is a link to its own address, so opening one reads the records again and Back returns to the last.
  // "All permits" also holds a permit whose status this page does not know.
  const stateLinks = [
    {key:'all',label:['All permits','كل التصاريح'],query:'',has:()=>true},
    {key:'approved',label:['Awaiting activation','بانتظار التفعيل'],query:'status=approved',has:p=>p.status==='Approved'},
    {key:'active',label:['Active','نشطة'],query:'status=active',has:p=>p.status==='Active'},
    {key:'closure',label:['Reports & closure','تقارير وإغلاق'],query:'view=closure',has:awaitsClosure},
    {key:'stopped',label:['Stopped','موقوفة'],query:'status=stopped',has:p=>p.status==='Stopped'},
    {key:'expired',label:['Expired','منتهية'],query:'status=expired',has:p=>p.status==='Expired'},
    {key:'ended',label:['Closed & cancelled','مغلقة وملغاة'],query:'view=ended',has:hasEnded}
  ];
  let stateNav = null, summary = null;
  let shownFor = ''; // a permit number this page typed into the search itself, to show an unsent reason: it is not the user's search
  search.value = new URLSearchParams(location.search).get('q') || '';
  function readJson(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return value === null ? fallback : value; }
    catch (_) { return fallback; }
  }
  function normalize(p) {
    const b = p.basicInfo || {};
    const raw = window.SafePermitStatusDisplay.describe(p.serverStatus || p.status);
    const conflict = p.serverStatus && p.status && raw.code !== window.SafePermitStatusDisplay.describe(p.status).code;
    return {id:String(p.id),worker:b.workerName||p.workerName||b.requestedBy||p.worker||'Worker',
      type:b.workTitle||p.workTitle||b.workType||b.permitType||p.permitType||p.type||'General Work',
      site:[b.site,b.area].filter(Boolean).join(' · ')||p.site||p.area||p.location||'Site',
      status:conflict ? "Unknown permit status (conflicting records)" : p.status || "Unknown permit status",end:(b.endDate||b.endTime ? (b.endDate&&b.endTime ? b.endDate+'T'+b.endTime : '') : (p.end||p.endDateTime||'')),
      start:(b.startDate&&b.startTime ? b.startDate+'T'+b.startTime : ''),
      closureRequest:p.closureRequest&&typeof p.closureRequest==='object'?p.closureRequest:null,
      report:p.completionReport&&typeof p.completionReport==='object'?p.completionReport:null,needsReport:!!b.assignmentId,
      completionReport:p.completionReport,serverStatus:conflict ? 'CONFLICTING_RECORDS' : p.serverStatus,
      previousStatusBeforeStop:p.previousStatusBeforeStop||'',expiredAt:p.expiredAt||'',stopWorkCaseId:p.stopWorkCaseId||''};
  }
  // Work may not be activated before its scheduled start. A record with no start time (old demo rows) is not blocked here;
  // new permits cannot be submitted without one.
  function startCheck(value, now = Date.now()) {
    if (typeof value !== 'string' || !value.trim()) return {valid:true};
    const startsAt = Date.parse(value.trim());
    if (!Number.isFinite(startsAt) || startsAt <= now) return {valid:true};
    return {valid:false,reason:activationMessage('Work is scheduled to start on '+stamp(startsAt)+'. Activation is blocked until then.','العمل مجدول أن يبدأ في '+stamp(startsAt,'ar')+'. التفعيل ممنوع قبل ذلك الوقت.')};
  }
  function escapeText(value) {
    return String(value ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function lifecycleMap() { const map=readJson('safePermitAdminLifecycle',{}); return map && typeof map==='object'&&!Array.isArray(map)?map:{}; }
  async function loadEntries() {
    // Bundled sample rows are for the signed-out demo only; a signed-in account sees its own records.
    const samples = window.SafePermitAccountData?.samplesAllowed ? window.SafePermitAccountData.samplesAllowed() : true;
    const map = new Map((samples ? demo : []).map(item=>[item.id,normalize(item)]));
    // Canonical submitted records override fixture and archived records.
    const repo = window.SafePermitData && window.SafePermitData.repository;
    let known = [];
    if (repo && typeof repo.listKnownPermits === 'function') known = await repo.listKnownPermits();
    else known = readJson('safePermitSubmittedPermits',[]);
    if (window.SafePermitData?.permitsAvailable === false) throw Error(activationMessage('Permit records are unavailable. Refresh before acting.','سجلات التصاريح غير متاحة. حدّث الحالة قبل اتخاذ إجراء.'));
    if (!Array.isArray(known)) known = [];
    known.forEach(p=>{if(p&&p.id)map.set(String(p.id),normalize(p));});
    const canonicalIds=new Set(window.SafePermitData?.mode === 'server' ? known.map(p=>String(p.id)) : repo && typeof repo.listPermits==='function' ?
      (await repo.listPermits()).filter(p=>p&&p.id).map(p=>String(p.id)) : []);
    const states=lifecycleMap();
    return [...map.values()].map(p => {
      const override=states[p.id];
      // Never override a canonical stopped permit with an older lifecycle cache.
      if(!canonicalIds.has(p.id) && p.status!=='Stopped' && override && override.status && p.status!=='Rejected') return {...p,status:override.status};
      return p;
    }).filter(p=>visibleStatuses.has(p.status)||!window.SafePermitStatusDisplay.isLegacy(p.status));
  }
  // Fail closed on absent, malformed, or date-only expiration values for activation.
  function expirationCheck(value, now = Date.now()) {
    if (typeof value !== 'string' || !value.trim()) return {valid:false,reason:'Permit end date and time are missing.'};
    const text = value.trim();
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(text)) {
      return {valid:false,reason:'A complete permit end date and time are required.'};
    }
    const parts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(text);
    const [year,month,day,hour,minute,second]=[+parts[1],+parts[2],+parts[3],+parts[4],+parts[5],+(parts[6]||0)];
    const calendar = new Date(Date.UTC(year,month-1,day));
    if (calendar.getUTCFullYear()!==year || calendar.getUTCMonth()!==month-1 ||
        calendar.getUTCDate()!==day || hour>23 || minute>59 || second>59) {
      return {valid:false,reason:'Invalid permit expiration date or time.'};
    }
    const expiresAt = new Date(text).getTime();
    if (!Number.isFinite(expiresAt)) return {valid:false,reason:'Permit expiration is invalid.'};
    if (expiresAt <= now) return {valid:false,reason:'Permit expired on '+stamp(expiresAt)+'. Activation is blocked.'};
    return {valid:true,expiresAt};
  }
  // Frontend demo defense-in-depth: never activate without documented safety evidence.
  function activationMessage(en, ar) {
    return (document.documentElement.lang || '').toLowerCase().startsWith('ar') ? ar : en;
  }
  function activationEvidenceCheck(permit) {
    if (!permit || permit.status !== 'Approved') return {valid:false,reason:activationMessage('Permit is not Approved.','التصريح غير معتمد.')};
    const data=window.SafePermitData;
    if (!data || typeof data.hasApprovalEvidence !== 'function' ||
        !['supervisor','safety','admin'].every(role=>data.hasApprovalEvidence(permit,role)) ||
        typeof data.hasCoherentApprovalTrail !== 'function' ||
        !data.hasCoherentApprovalTrail(permit,['supervisor','safety','admin'])) {
      return {valid:false,reason:activationMessage('Documented Supervisor, Safety and Admin approvals are required.','يلزم توثيق موافقات المشرف ومسؤول السلامة والإدارة.')};
    }
    if (typeof data.hasCompleteChecklist !== 'function' || !data.hasCompleteChecklist(permit)) {
      return {valid:false,reason:activationMessage('A complete, confirmed safety checklist linked to this permit is required.','يلزم وجود قائمة تحقق سلامة مكتملة ومؤكدة ومرتبطة بهذا التصريح.')};
    }
    if (typeof data.hasAcceptableRisk !== 'function' || !data.hasAcceptableRisk(permit)) {
      return {valid:false,reason:activationMessage('Risk assessment is missing, invalid, or has unacceptable residual risk.','تقييم المخاطر مفقود أو غير صالح أو يحتوي على خطر متبقٍ غير مقبول.')};
    }
    if (typeof data.validateBasicInfo !== 'function' || Object.keys(data.validateBasicInfo(permit.basicInfo)).length) {
      return {valid:false,reason:activationMessage('Basic Info is invalid. Review required fields, schedule and worker count (1–50) through correction before activation.','المعلومات الأساسية غير صالحة. راجع الحقول المطلوبة والجدول وعدد العمال (١–٥٠) عبر مسار التصحيح قبل التفعيل.')};
    }
    return {valid:true};
  }
  async function activationSafetyCheck(id, permit) {
    const evidence = activationEvidenceCheck(permit);
    if (!evidence.valid) throw new Error(evidence.reason);
    if (!window.SafePermitWorkflow || typeof window.SafePermitWorkflow.getReview !== 'function') {
      throw new Error(activationMessage('Integrated safety review is unavailable. Activation blocked.','مراجعة السلامة المتكاملة غير متاحة. تم منع التفعيل.'));
    }
    const review = await window.SafePermitWorkflow.getReview(id);
    if (!review || !Array.isArray(review.blockers)) {
      throw new Error(activationMessage('Integrated safety review could not confirm clearance.','تعذّر تأكيد اجتياز مراجعة السلامة المتكاملة.'));
    }
    // English source text; the alert is localized (prefix and each blocker) via SafePermitI18n.
    if (review.blockers.length) throw new Error('Safety blockers: '+review.blockers.join('; '));
    if (review.eligibleForDemoApproval !== true) throw new Error(activationMessage('Integrated safety review has not cleared activation.','لم تسمح مراجعة السلامة المتكاملة بالتفعيل.'));
  }
  // Closing and cancelling record who acted and when; activation keeps its existing record shape.
  function transitionFields(status, existing, extra) {
    if (status !== 'Closed' && status !== 'Cancelled' && status !== 'Active') return {};
    const actor = window.SafePermitAccounts?.sessionAccount?.() || null;
    const at = new Date().toISOString();
    const entry = {type: status === 'Active' ? 'PERMIT_ACTIVATED' : status === 'Closed' ? 'PERMIT_CLOSED' : 'PERMIT_CANCELLED', from: existing.status, to: status, at,
      ...(actor ? {actorId: String(actor.id), actor: String(actor.name || '')} : {}),
      ...(extra && extra.reason ? {reason: extra.reason} : {}),
      ...(extra && extra.withoutReport ? {withoutReport: true} : {})};
    const trail = [...(Array.isArray(existing.auditTrail) ? existing.auditTrail : []), entry];
    if (status === 'Active') return {auditTrail: trail, activatedAt: at, ...(actor ? {activatedById: String(actor.id), activatedBy: String(actor.name || '')} : {})};
    if (status === 'Closed') return {auditTrail: trail, closedAt: at, closureNote: extra.reason, ...(extra.withoutReport ? {closedWithoutReport: true} : {}), ...(actor ? {closedById: String(actor.id), closedBy: String(actor.name || '')} : {})};
    return {auditTrail: trail, cancelledAt: at, cancelReason: extra.reason, previousStatusBeforeCancel: existing.status,
      ...(actor ? {cancelledById: String(actor.id), cancelledBy: String(actor.name || '')} : {})};
  }
  // Work cannot be closed while a stop-work case for it is still open.
  async function closureCheck(id) {
    const safety = window.SafePermitSafety;
    if (!safety || typeof safety.list !== 'function') throw new Error(activationMessage('Safety records are unavailable. Closure blocked.','سجلات السلامة غير متاحة. تم منع الإغلاق.'));
    const wanted = String(id).trim().toUpperCase();
    const open = (await safety.list('stopworks')).filter(s => String(s.permitId ?? '').trim().toUpperCase() === wanted &&
      !['resolved','closed','released'].includes(String(s.status ?? '').trim().toLowerCase()));
    if (open.length) throw new Error(activationMessage('An open stop-work case is linked to this permit. Resolve it before closing the permit.','توجد حالة إيقاف عمل مفتوحة مرتبطة بهذا التصريح. عالجها قبل إغلاق التصريح.'));
    // Isolation applied for the work (Verified) must be released (Closed or Resolved) before the permit ends.
    const applied = (await safety.list('isolations')).filter(x => String(x.permitId ?? '').trim().toUpperCase() === wanted &&
      !['closed','resolved'].includes(String(x.status ?? '').trim().toLowerCase()));
    if (applied.length) throw new Error(activationMessage('Isolation is still applied: '+applied.map(x=>x.title||x.id).join(', ')+'. The safety officer must release it (status Closed) before the permit can be closed.','العزل ما زال مطبقًا: '+applied.map(x=>x.title||x.id).join('، ')+'. يجب أن يفكّه مسؤول السلامة (الحالة Closed) قبل إغلاق التصريح.'));
  }
  // One date shape on the permit pages: "27 Dec 2026 · 15:30" ("27 ديسمبر 2026 · 15:30" in a message written in Arabic).
  // It sits just before isExpiring so the checks above it keep it when they are read on their own.
  function stamp(value, language) {
    const d = new Date(value);
    if (!Number.isFinite(d.getTime())) return '—';
    return d.toLocaleDateString(language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {day:'numeric',month:'short',year:'numeric'})+' · '+d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});
  }
  function isExpiring(p) {
    if(p.status!=='Active'||!p.end)return false;
    const duration=new Date(p.end)-new Date();
    return Number.isFinite(duration)&&duration>0&&duration<=14400000;
  }
  // One bounded page of permit cards at a time; the counts above and the search and status filters cover every permit (client-pager.js).
  const PAGE_SIZE=50;
  const pager=window.SafePermitPager?window.SafePermitPager.mount({host:listEl.parentElement,after:listEl,size:PAGE_SIZE,nounEn:"permits",scrollTo:listEl,onPage:function(){render();}}):null;
  function render() {
    const query=search.value.trim().toLowerCase(),state=filter.value;
    const matching=entries.filter(p=>(!query||[p.id,p.worker,p.site,p.type].join(' ').toLowerCase().includes(query))&&(!state||p.status===state)&&(!closureView||awaitsClosure(p))&&(!endedView||hasEnded(p)));
    for(const [id,status] of [['approvedCount','Approved'],['activeCount','Active'],['closedCount','Closed'],['stoppedCount','Stopped']]) {
      const el=document.getElementById(id);if(el)el.textContent=entries.filter(p=>p.status===status).length;
    }
    document.getElementById('expiringCount').textContent=entries.filter(isExpiring).length;
    paintStateLinks();
    if (listEl.dataset.listState === 'error' || listEl.dataset.listState === 'loading') {if(pager)pager.hide();return;}
    if(pager)pager.sync([query,state,requestedView].join('|'));
    const slice=pager?pager.update(matching.length):{start:0,end:matching.length};
    const filtered=matching.slice(slice.start,slice.end);
    if(!matching.length){listEl.innerHTML='<div class="active-empty" data-i18n-ignore>'+activationMessage(closureView?'No final reports or closure requests in this view. Reports appear here after the worker submits them.':'No permits match the current filters.',closureView?'لا توجد تقارير نهائية أو طلبات إغلاق في هذا العرض. تظهر التقارير هنا بعد أن يرسلها العامل.':'لا تطابق أي تصاريح المرشحات الحالية.')+'</div>';return;}
    listEl.innerHTML=filtered.map(p=>{
      const validity=expirationCheck(p.end);
      const notStarted=startCheck(p.start);
      const activateBlock=!validity.valid?validity:!notStarted.valid?notStarted:null;
      const reportState=p.report?String(p.report.status||'').toLowerCase():'none';
      const reportText={submitted:activationMessage('Final report submitted — waiting for the supervisor to acknowledge it','التقرير النهائي مُرسل — بانتظار تأكيد المشرف'),
        acknowledged:activationMessage('Final report acknowledged — review the remaining closure checks','تم تأكيد التقرير النهائي — راجع فحوص الإغلاق المتبقية'),
        returned:activationMessage('Final report sent back to the worker for clarification','أُعيد التقرير النهائي للعامل للتوضيح')}[reportState];
      const request=!(p.status==='Active'||p.status==='Expired')?'':p.report?'<section class="active-closure-request active-report" data-report-for="'+escapeText(p.id)+'" data-state="'+escapeText(reportState)+'" data-i18n-ignore><strong>'+escapeText(reportText||'')+'</strong></section>'
        :p.status==='Active'&&p.closureRequest?'<section class="active-closure-request" data-i18n-ignore><strong>'+activationMessage('The worker asked to close this permit','طلب العامل إغلاق هذا التصريح')+'</strong>'+(p.closureRequest.requestedAt&&Number.isFinite(Date.parse(p.closureRequest.requestedAt))?' <small>'+escapeText(stamp(p.closureRequest.requestedAt,document.documentElement.lang))+'</small>':'')+'<p>'+escapeText(p.closureRequest.note||'')+'</p></section>'
        :p.status==='Active'&&p.needsReport?'<section class="active-closure-request" data-i18n-ignore><strong>'+activationMessage('No final report yet. The normal path requires supervisor acknowledgment; any supported exception must be explicitly recorded at closure','لا يوجد تقرير نهائي بعد. يتطلب المسار المعتاد تأكيد المشرف؛ وأي استثناء مدعوم يجب تسجيله صراحةً عند الإغلاق')+'</strong></section>':'';
      const expiredActive=p.status==='Active' && !validity.valid;
      const note=p.status==='Stopped' ? '<p class="active-stop-note">On hold — previous status: '+escapeText(p.previousStatusBeforeStop||'Unknown')+'. Resumption requires authorized review.</p>' : p.status==='Expired' ? '<p class="active-stop-note">'+activationMessage('Ended automatically when its scheduled end time passed'+(p.expiredAt?' ('+stamp(p.expiredAt)+')':'')+'. It cannot be activated or used for work.','انتهى تلقائيًا عند مرور وقت الانتهاء المحدد'+(p.expiredAt?' ('+stamp(p.expiredAt,'ar')+')':'')+'. لا يمكن تفعيله أو استعماله للعمل.')+'</p>' : '';
      return '<article class="active-card"><div><h3>'+escapeText(p.id)+'</h3><p>'+escapeText(p.type)+' · '+escapeText(p.worker)+'</p>'+note+'</div>'+
      '<div class="active-meta"><span>Site / Area</span><strong>'+escapeText(p.site)+'</strong></div>'+
      '<div class="active-meta"><span>Status</span><strong><span class="active-status" data-status-other="'+String(!window.SafePermitStatusDisplay.isLegacy(p.status))+'" data-status="'+escapeText(p.status)+'">'+escapeText(p.status)+'</span></strong></div>'+
      '<div class="active-meta"><span>End / validity</span><strong>'+escapeText(p.end&&Number.isFinite(new Date(p.end).getTime())?stamp(p.end):'—')+'</strong>'+(expiredActive?'<small>Expired or unverified validity — do not rely on this Active status for work.</small>':'')+'</div>'+ 
      '<div class="active-actions"><a class="sp-btn sp-btn--secondary" href="../review-permit/?id='+encodeURIComponent(p.id)+'">'+activationMessage('View permit & evidence','عرض التصريح والأدلة')+'</a>'+
      (p.status==='Approved'?'<button class="sp-btn sp-btn--primary" data-action="activate" data-id="'+escapeText(p.id)+'"'+' disabled title="'+escapeText(activateBlock?activateBlock.reason:activationMessage('Wait for current activation checks.','انتظر فحوص التفعيل الحالية.'))+'"'+'>Activate</button>':'')+
      (p.status==='Active'?'<button class="sp-btn sp-btn--primary" data-action="close" data-id="'+escapeText(p.id)+'">Close Permit</button>':'')+
      (p.status==='Approved'||p.status==='Stopped'?'<button class="sp-btn sp-btn--secondary" data-action="cancel" data-id="'+escapeText(p.id)+'" data-i18n-ignore>'+activationMessage('Cancel permit','إلغاء التصريح')+'</button>':'')+
      (p.status==='Approved'||p.status==='Active'?'<button class="sp-btn sp-btn--secondary" data-action="stop" data-id="'+escapeText(p.id)+'" data-i18n-ignore>'+activationMessage('Stop work','إيقاف العمل')+'</button>':'')+'</div>'+(p.status==='Approved'?'<section class="activation-readiness" data-readiness="'+escapeText(p.id)+'" aria-label="Activation checks" data-i18n-ignore><p role="status">'+activationMessage('Pending activation checks…','فحوص التفعيل قيد الانتظار…')+'</p></section>':'')+request+'</article>';
    }).join('');
    fillReports();
    if (window.SafePermitJourney) listEl.querySelectorAll('.active-card').forEach((card,index)=>{const entry=filtered[index];card.append(window.SafePermitJourney.summary(entry,'admin'));});
    reasonDrafts.forEach((draft,id)=>{const button=listEl.querySelector('[data-action="'+draft.kind+'"][data-id="'+CSS.escape(id)+'"]');if(button){openReasonForm(button,draft.kind,false);const form=button.closest('.active-card').querySelector('.active-cancel');form.querySelector('textarea').value=draft.value;const box=form.querySelector('[name=withoutReport]');if(box)box.checked=draft.withoutReport;}});
    if(needsReadRefresh)listEl.querySelectorAll('[data-action]').forEach(button=>{button.disabled=true;});
    window.SafePermitI18n?.apply(listEl);
    updateReadiness();
  }
  // The exact status filter behind "?status=" stays in the page (hidden): the current button follows it, also after Reset.
  function currentState() {
    if (closureView) return 'closure';
    if (endedView || hasEnded({status:filter.value})) return 'ended';
    return stateLinks.find(item=>item.query==='status='+filter.value.toLowerCase())?.key || 'all';
  }
  function paintStateLinks() {
    if (!stateNav) return;
    const lang=document.documentElement.lang==='ar'?1:0,current=currentState(),query=search.value.trim();
    // Without a completed read there is no count to state: a zero would say that nothing is stopped or waiting.
    const known=listEl.dataset.listState==='ready';
    stateNav.setAttribute('aria-label',activationMessage('Permit states','حالات التصاريح'));
    stateLinks.forEach(item=>{
      const link=item.link,params=new URLSearchParams(item.query);
      if(query&&query!==shownFor)params.set('q',query);
      link.href=location.pathname+(String(params)&&'?'+params);
      if(item.key===current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
      link.querySelector('.active-view__label').textContent=item.label[lang];
      link.querySelector('strong').textContent=known?String(entries.filter(item.has).length):'–';
    });
    // Expiring soon is an alert about active work, not a state of its own.
    summary.hidden=!known||!['all','active'].includes(current)||!entries.some(isExpiring);
  }
  // Opening another state leaves the page, so a reason that is being written is shown again instead of being dropped.
  function keepUnsentReason(event) {
    if (event.ctrlKey||event.metaKey||event.shiftKey||!event.target.closest('a')) return;
    if (operationPending) { event.preventDefault(); return; }
    const [id]=[...reasonDrafts].find(([,draft])=>draft.value.trim())||[];
    if (!id) return;
    event.preventDefault();
    // While the list is loading, or when it could not be read, the form is not on the page; it returns with the next successful read.
    if (listEl.dataset.listState!=='ready') { operationFeedback(activationMessage('Your reason for '+id+' is still here. Reload the permits, then confirm it or dismiss it.','السبب الذي كتبته للتصريح '+id+' ما زال موجودًا. أعد تحميل التصاريح ثم أكّده أو تراجع عنه.'),true); return; }
    const field=()=>listEl.querySelector('[data-permit="'+CSS.escape(id)+'"] textarea');
    if (!field()) { shownFor=id; search.value=id; search.dispatchEvent(new Event('input',{bubbles:true})); }
    operationFeedback(activationMessage('You are still writing a reason for '+id+'. Confirm it or dismiss it before you open another list.','ما زلت تكتب سببًا للتصريح '+id+'. أكّده أو تراجع عنه قبل فتح قائمة أخرى.'),true);
    field()?.focus();
  }
  // Each report opens in place so the admin reads what the worker said before closing.
  function fillReports() {
    const completion=window.SafePermitCompletion;if(!completion)return;
    listEl.querySelectorAll('[data-report-for]').forEach(section=>{
      const entry=entries.find(p=>p.id===section.dataset.reportFor);if(!entry||!entry.report)return;
      const details=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent=activationMessage('Read the report','قراءة التقرير');details.append(summary,completion.summaryNode(entry.report));section.append(details);
    });
  }
  async function updateReadiness() {
    const run = ++readinessRun;
    if (!listEl.querySelectorAll) return;
    const boxes = [...listEl.querySelectorAll('[data-readiness]')];
    await Promise.all(boxes.map(async box => {
      const id = box.dataset.readiness;
      const restoreFocus = box.contains(document.activeElement);
      box.dataset.state = 'pending'; box.setAttribute('aria-busy','true');
      const progress = box.querySelector('[role=status]');
      if (progress) progress.textContent = activationMessage('Pending activation checks…','فحوص التفعيل قيد الانتظار…');
      const retry = box.querySelector('[data-action=recheck]'); if (retry) retry.disabled = true;
      const activate = listEl.querySelector('[data-action=activate][data-id="'+CSS.escape(id)+'"]'); if (activate) activate.disabled = true;
      const checks = [];
      let failed = false;
      try {
        const p = await window.SafePermitData?.repository?.getPermit(id);
        if (!p) throw Error(activationMessage('Canonical permit record unavailable.','سجل التصريح الأساسي غير متاح.'));
        const displayed = entries.find(item=>item.id===id);
        if (!displayed || window.SafePermitStatusDisplay.describe(p.serverStatus||p.status).code !== window.SafePermitStatusDisplay.describe(displayed.serverStatus||displayed.status).code) throw Error(activationMessage('Permit snapshots disagree. Refresh the list before acting.','تختلف لقطات حالة التصريح. حدّث القائمة قبل اتخاذ إجراء.'));
        checks.push([p.status === 'Approved', activationMessage('Approved lifecycle recorded; approval alone does not activate work.','حالة الاعتماد مسجلة؛ الاعتماد وحده لا يفعّل العمل.')]);
        const validity = expirationCheck(normalize(p).end);
        checks.push([validity.valid, validity.valid ? activationMessage('End date and time are current.','تاريخ ووقت الانتهاء صالحان حاليًا.') : validity.reason]);
        const started = startCheck(normalize(p).start);
        checks.push([started.valid, started.valid ? activationMessage('Scheduled start time has been reached.','حان موعد البدء المجدول.') : started.reason]);
        for (const role of ['supervisor','safety','admin']) checks.push([
          window.SafePermitData.hasApprovalEvidence(p,role),
          activationMessage('Documented approval: ','الموافقة الموثقة: ') + activationMessage(role, {supervisor:'المشرف',safety:'السلامة',admin:'الإدارة'}[role])
        ]);
        checks.push([window.SafePermitData.hasCoherentApprovalTrail(p,['supervisor','safety','admin']),activationMessage('Approval sequence and evidence chronology.','تسلسل الموافقات والترتيب الزمني للأدلة.')]);
        checks.push([window.SafePermitData.hasCompleteChecklist(p),activationMessage('Complete confirmed safety checklist.','قائمة تحقق سلامة مكتملة ومؤكدة.')]);
        checks.push([window.SafePermitData.hasAcceptableRisk(p),activationMessage('Acceptable residual risk assessment.','تقييم المخاطر المتبقية مقبول.')]);
        checks.push([Object.keys(window.SafePermitData.validateBasicInfo(p.basicInfo)).length === 0,
          activationMessage('Valid Basic Info, schedule and worker count (1–50).','المعلومات الأساسية والجدول وعدد العمال (١–٥٠) صالحة.')]);
        const review = await window.SafePermitWorkflow?.getReview(id);
        if (!review || !Array.isArray(review.blockers)) throw Error(activationMessage('Integrated safety checks unavailable.','فحوص السلامة المتكاملة غير متاحة.'));
        // The third value only splits the open blockers into one row each on screen; the check itself stays one condition.
        checks.push([review.eligibleForDemoApproval === true && !review.blockers.length,
          review.blockers.length ? review.blockers.join('; ') : activationMessage('Integrated safety checks cleared.','تم اجتياز فحوص السلامة المتكاملة.'), review.blockers.length ? review.blockers : null]);
      } catch (e) { failed = true; checks.push([false,String(e.message || e)]); }
      if (run !== readinessRun || !box.isConnected) return;
      const ready = !failed && checks.every(([ok]) => ok);
      box.dataset.state = failed ? 'error' : ready ? 'ready' : 'blocked';
      box.setAttribute('aria-busy','false');
      if (activate && activate.isConnected) { activate.disabled = !ready || operationPending || needsReadRefresh; activate.title = ready ? activationMessage('Current checks passed; activation rereads the server.','اجتازت اللقطة الفحوص؛ يعيد التفعيل القراءة من الخادم.') : checks.filter(([ok])=>!ok).map(([,text])=>text).join('; '); }
      const tr = text => window.SafePermitI18n?.translateValue ? window.SafePermitI18n.translateValue(text) : text;
      box.setAttribute('aria-label', activationMessage('Activation checks','فحوص التفعيل'));
      // One look tells the state: a pill and a count in the header, the unmet conditions first (one row each),
      // and the met ones folded into a short two-column list. "Passed:" / "Blocked:" stay as hidden words for screen readers.
      // After a failure the checks stopped partway, so no count and no met list are shown.
      const row = (ok, text) => '<li data-check="'+(ok?'passed':'blocked')+'"><span class="readiness-sr">'+escapeText(activationMessage(ok?'Passed: ':'Blocked: ',ok?'مستوفى: ':'غير مستوفى: '))+'</span>'+escapeText(tr(text))+'</li>';
      const unmet = checks.filter(([ok])=>!ok), met = failed ? [] : checks.filter(([ok])=>ok);
      const unmetRows = unmet.flatMap(([, text, parts]) => (parts || [text]).map(part => row(false, part)));
      const count = unmetRows.length;
      const pill = failed ? activationMessage('Checks failed','فشلت الفحوص') : ready ? activationMessage('Ready to activate','جاهز للتفعيل')
        : activationMessage(count === 1 ? '1 condition not met' : count+' conditions not met', count === 1 ? 'شرط واحد غير مستوفى' : count === 2 ? 'شرطان غير مستوفيين' : count <= 10 ? count+' شروط غير مستوفاة' : count+' شرطًا غير مستوفى');
      box.innerHTML = '<div class="readiness-head"><h4>'+activationMessage('Activation checks','فحوص التفعيل')+'</h4>'+
        '<span class="readiness-pill">'+escapeText(pill)+'</span>'+
        // The count and the pill count the same rows: each blocker is its own unmet condition.
        (failed ? '' : '<span class="readiness-count">'+escapeText(activationMessage(met.length+' of '+(met.length+count)+' met', met.length+' من '+(met.length+count)+' مستوفاة'))+'</span>')+
        '<button type="button" class="sp-btn sp-btn--secondary" data-action="recheck">'+activationMessage('Recheck readiness','إعادة فحص الجاهزية')+'</button></div>'+
        '<p role="status" class="readiness-summary">'+
        activationMessage(failed?'Checks failed. Retry before attempting activation.':ready?'Checks passed for this snapshot. Activate rechecks immediately before saving.':'Activation blocked. Review the failed conditions below.',
          failed?'فشلت الفحوص. أعد المحاولة قبل التفعيل.':ready?'اجتازت هذه اللقطة الفحوص. يعاد التحقق فورًا قبل حفظ التفعيل.':'التفعيل محظور. راجع الشروط غير المستوفاة أدناه.')+'</p>'+
        (unmetRows.length ? '<ul class="readiness-unmet">'+unmetRows.join('')+'</ul>' : '')+
        (met.length ? '<details class="readiness-met"><summary>'+escapeText(activationMessage('Met conditions ('+met.length+')','الشروط المستوفاة ('+met.length+')'))+'</summary><ul>'+met.map(([ok,text])=>row(ok,text)).join('')+'</ul></details>' : '')+
        '<p class="readiness-note">'+(/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "") ? activationMessage('These checks do not authorize site work. Correct evidence through its existing review workflow.','هذه الفحوص لا تجيز العمل في الموقع. صحح الأدلة عبر مسار المراجعة المعتمد.') : activationMessage('Prototype checks do not authorize site work. Correct evidence through its existing review workflow.','فحوص النموذج لا تجيز العمل في الموقع. صحح الأدلة عبر مسار المراجعة المعتمد.'))+'</p>';
      if (restoreFocus) box.querySelector('[data-action=recheck]').focus({preventScroll:true});
    }));
  }
  function operationFeedback(text, error) {
    const node = document.getElementById('activationFeedback');
    if (!node) return;
    // In server mode the change is stored by the server, not in this browser.
    if (window.SafePermitData && window.SafePermitData.mode === 'server') text = String(text).replace(' The change is saved locally.', ' The change is saved on the server.').replace('Permit update saved locally.', 'Permit update saved.').replace('التغيير محفوظ محليًا', 'التغيير محفوظ على الخادم').replace('تم حفظ تحديث التصريح محليًا.', 'تم حفظ تحديث التصريح.');
    node.dataset.state = error ? 'error' : 'success';
    node.textContent = window.SafePermitI18n?.translateValue ? window.SafePermitI18n.translateValue(text) : text;
  }
  async function refresh() {
    const token = ++listGeneration;
    listEl.querySelectorAll('.active-cancel').forEach(form=>{const area=form.querySelector('textarea');if(area)reasonDrafts.set(form.dataset.permit,{kind:form.dataset.kind,value:area.value,withoutReport:!!form.querySelector('[name=withoutReport]:checked')});});
    entries=[];listEl.dataset.listState='loading';render();listEl.replaceChildren();listEl.setAttribute('aria-busy','true');
    const loading=document.createElement('p');loading.textContent=activationMessage('Loading current permit records…','جارٍ تحميل سجلات التصاريح الحالية…');loading.setAttribute('role','status');listEl.append(loading);
    try {
      const current = await loadEntries(); if(token!==listGeneration)return false;
      entries=current;needsReadRefresh=false;listEl.dataset.listState='ready';render();
      reasonDrafts.forEach((draft,id)=>{const button=listEl.querySelector('[data-action="'+draft.kind+'"][data-id="'+CSS.escape(id)+'"]');if(button){openReasonForm(button,draft.kind,false);const form=button.closest('.active-card').querySelector('.active-cancel');form.querySelector('textarea').value=draft.value;const box=form.querySelector('[name=withoutReport]');if(box)box.checked=draft.withoutReport;}else reasonDrafts.delete(id);});
      return true;
    } catch(error) {
      if(token!==listGeneration)return false;
      entries=[];needsReadRefresh=true;listEl.dataset.listState='error';render();listEl.replaceChildren();
      const message=document.createElement('p');message.setAttribute('role','alert');message.textContent=activationMessage('Permit records could not be loaded. Refresh to retry; no current action is available.','تعذر تحميل سجلات التصاريح. حدّث لإعادة المحاولة؛ لا يتوفر إجراء حالي.');
      const retry=document.createElement('button');retry.type='button';retry.className='sp-btn sp-btn--secondary';retry.textContent=activationMessage('Retry permit loading','إعادة تحميل التصاريح');retry.onclick=()=>refresh();listEl.append(message,retry);return false;
    } finally { if(token===listGeneration)listEl.setAttribute('aria-busy','false'); }
  }

  // One inline form for the actions that need a written reason: cancelling, closing and stopping.
  const reasonForms = {
    cancel: {action:'confirm-cancel', min:3, danger:true,
      label:['Reason for cancelling this permit','سبب إلغاء هذا التصريح'],
      note:['Cancelling is final. The permit cannot be activated afterwards.','الإلغاء نهائي ولا يمكن تفعيل التصريح بعده.'],
      missing:['Enter the reason for cancelling this permit.','أدخل سبب إلغاء التصريح.'],
      confirm:['Confirm cancellation','تأكيد الإلغاء'], keep:['Keep permit','إبقاء التصريح']},
    close: {action:'confirm-close', min:10, danger:false,
      label:['Closure note: what was completed and the state the site was left in','ملاحظة الإغلاق: ما أُنجز وحالة الموقع عند التسليم'],
      note:['Closing is final. Stop-work cases must be resolved and isolation released first.','الإغلاق نهائي. يجب معالجة حالات إيقاف العمل وفكّ العزل أولًا.'],
      missing:['Enter a closure note of at least 10 characters.','أدخل ملاحظة إغلاق لا تقل عن 10 أحرف.'],
      confirm:['Confirm closure','تأكيد الإغلاق'], keep:['Keep permit active','إبقاء التصريح فعّالًا']},
    stop: {action:'confirm-stop', min:3, danger:true,
      label:['Reason for stopping work: what is unsafe','سبب إيقاف العمل: ما الخطر'],
      note:['Stop the work on site first. This freezes the permit and opens a case for the Safety Officer. Only an authorized review can resume it.','أوقف العمل في الموقع أولًا. يتجمّد التصريح وتُفتح حالة لدى مسؤول السلامة، ولا يُستأنف العمل إلا بمراجعة معتمدة.'],
      missing:['Enter the reason for stopping work.','أدخل سبب إيقاف العمل.'],
      confirm:['Stop work and report','إيقاف العمل وتسجيل بلاغ'], keep:['Go back','تراجع']}
  };
  function openReasonForm(button, kind, focus = true) {
    const cfg = reasonForms[kind];
    const card = button.closest('.active-card');
    if (!card || !cfg) return;
    const open = card.querySelector('.active-cancel');
    if (open) {
      const area = open.querySelector('textarea'), other = open.dataset.kind !== kind;
      if (!other || area.value.trim()) {
        // A reason written for one action must not be sent as the reason of another, and must not be dropped either.
        if (other) operationFeedback(activationMessage('Another form is open on this permit and holds your text (“'+reasonForms[open.dataset.kind].label[0]+'”). Confirm it or dismiss it first.','يوجد نموذج آخر مفتوح على هذا التصريح وفيه نص كتبته («'+reasonForms[open.dataset.kind].label[1]+'»). أكّده أو تراجع عنه أولًا.'),true);
        area.focus(); return;
      }
      open.remove();
    }
    const make = (tag, text, props) => Object.assign(document.createElement(tag), props || {}, text == null ? {} : {textContent: text});
    const form = make('section', null, {className: 'active-cancel'});
    form.dataset.permit=button.dataset.id;form.dataset.kind=kind;
    form.setAttribute('role', 'group'); form.setAttribute('data-i18n-ignore', '');
    const fieldId = kind + 'Reason-' + button.dataset.id;
    form.setAttribute('aria-labelledby', fieldId + '-label');
    const label = make('label', activationMessage(...cfg.label), {id: fieldId + '-label', htmlFor: fieldId});
    const area = make('textarea', null, {id: fieldId, rows: 3, maxLength: 500, required: true});
    const note = make('p', activationMessage(...cfg.note));
    const actions = make('div', null, {className: 'active-cancel__actions'});
    const confirm = make('button', activationMessage(...cfg.confirm), {type: 'button', className: 'sp-btn ' + (cfg.danger ? 'sp-btn--danger' : 'sp-btn--primary')});
    confirm.dataset.action = cfg.action; confirm.dataset.id = button.dataset.id;
    const dismiss = make('button', activationMessage(...cfg.keep), {type: 'button', className: 'sp-btn sp-btn--secondary'});
    dismiss.dataset.action = 'dismiss-cancel'; dismiss.dataset.kind = kind;
    actions.append(confirm, dismiss);
    const record = entries.find(p => p.id === button.dataset.id);
    const missingReport = kind === 'close' && record && record.needsReport && !(record.report && String(record.report.status).toLowerCase() === 'acknowledged');
    if (missingReport) {
      // The supervisor has not acknowledged a final report: closing is still possible, but only as a deliberate, recorded exception.
      const wrap = make('label', null, {className: 'active-cancel__exception'}), box = make('input', null, {type: 'checkbox', name: 'withoutReport'});
      wrap.append(box, document.createTextNode(' ' + activationMessage('Close without an acknowledged final report (recorded in the audit trail)','الإغلاق بدون تقرير نهائي مؤكَّد (يُسجَّل في سجل التدقيق)')));
      form.append(label, area, wrap, note, actions);
    } else form.append(label, area, note, actions);
    const remember=()=>reasonDrafts.set(button.dataset.id,{kind,value:area.value,withoutReport:!!form.querySelector('[name=withoutReport]:checked')});
    form.addEventListener('input',remember);form.addEventListener('change',remember);
    card.append(form);
    if(focus)area.focus();
  }
  // Stopping is not a status change made here: the server freezes the permit and opens the stop-work case together.
  async function stopWork(id,reason) {
    await window.SafePermitWorkflow.recordStopWork({permitId:id,title:'Admin stopped the work',area:entries.find(p=>p.id===id)?.site,controls:reason,reason});
    listEl.querySelector('[data-permit="'+CSS.escape(id)+'"]')?.remove();reasonDrafts.delete(id);
    return refresh();
  }
  // A stop that was not stored must never look recorded, and without a clear refusal the record may exist: do not claim either way.
  function stopFailure(error) {
    const refused=error.status>=400&&error.status<500;
    return (refused?activationMessage('Stop-Work was NOT recorded.','لم يُسجَّل إيقاف العمل.'):activationMessage('Stop-Work is NOT confirmed.','لم يتأكد تسجيل إيقاف العمل.'))+' '+
      activationMessage('Keep the work stopped on site and tell the Safety Officer directly. ','أبقِ العمل متوقفًا في الموقع وأبلغ مسؤول السلامة مباشرة. ')+
      (error.status===401?activationMessage('Your session has ended: sign in from a new tab, then press the button again. Your reason is still here.','انتهت جلستك: سجّل الدخول من تبويب جديد ثم اضغط الزر مرة أخرى. السبب الذي كتبته باقٍ هنا.')
        :activationMessage('Your reason is still here; try again, or refresh the permits to see the current status.','السبب الذي كتبته باقٍ هنا؛ حاول مرة أخرى، أو حدّث التصاريح لترى الحالة الحالية.'));
  }
  async function saveStatus(id,status,extra) {
    const record=entries.find(p=>p.id===id);
    if(!record || !((status==='Active'&&record.status==='Approved')||(status==='Closed'&&record.status==='Active')||
      (status==='Cancelled'&&(record.status==='Approved'||record.status==='Stopped'))))throw Error(activationMessage('This action is no longer available. Refresh the current record.','لم يعد هذا الإجراء متاحًا. حدّث السجل الحالي.'));
    if(status==='Active'&&!expirationCheck(record.end).valid) throw new Error(expirationCheck(record.end).reason);
    // Legacy demo lifecycle operations. Never activate a stopped permit from this view.
    const repository=window.SafePermitData?.repository;
    const existing=repository&&await repository.getPermit(id);
    if (status==='Active') {
      // Re-read canonical permit and expiration immediately before attempting the write.
      const latest=existing?normalize(existing):record;
      const validity=expirationCheck(latest.end);
      if (!validity.valid) throw new Error(validity.reason);
      const started=startCheck(latest.start);
      if (!started.valid) throw new Error(started.reason);
      if (!existing) throw new Error(activationMessage('Canonical permit record is unavailable. Activation blocked.','سجل التصريح الأساسي غير متاح. تم منع التفعيل.'));
      if (existing.status!=='Approved') throw new Error('Permit is no longer Approved. Reload before activation.');
      await activationSafetyCheck(id, existing);
    }
    if(status==='Cancelled'&&!existing) throw new Error(activationMessage('Canonical permit record is unavailable. Cancellation blocked.','سجل التصريح الأساسي غير متاح. تم منع الإلغاء.'));
    if(existing){
      if (existing.status !== record.status) throw new Error('Permit state changed; reload before updating.');
      if (status==='Closed') {
        if (String(extra&&extra.reason||'').trim().length<10) throw new Error(activationMessage('A closure note of at least 10 characters is required.','ملاحظة إغلاق لا تقل عن 10 أحرف مطلوبة.'));
        if (window.SafePermitCompletion && !window.SafePermitCompletion.canClose(existing) && !(extra && extra.withoutReport)) throw new Error(activationMessage('The supervisor has not acknowledged the final work report. Ask for it, or close with the recorded exception.','لم يؤكد المشرف التقرير النهائي للعمل. اطلبه، أو أغلق بالاستثناء المسجَّل.'));
        await closureCheck(id);
      }
      await repository.savePermit({...existing,...transitionFields(status,existing,extra),status,updatedAt:new Date().toISOString()});
    }
    else {
      const states=lifecycleMap();states[id]={status,updatedAt:new Date().toISOString()};
      localStorage.setItem('safePermitAdminLifecycle',JSON.stringify(states));
    }
    listEl.querySelector('[data-permit="'+CSS.escape(id)+'"]')?.remove();reasonDrafts.delete(id);
    return refresh();
  }
  listEl.addEventListener('click',async e=>{
    const button=e.target.closest('[data-action]');if(!button || button.disabled || operationPending)return;
    const action=button.dataset.action;
    if(needsReadRefresh && !['recheck','dismiss-cancel'].includes(action))return;
    if(action==='recheck') { await updateReadiness(); return; }
    if(action==='cancel' || action==='close' || action==='stop') { openReasonForm(button, action); return; }
    if(action==='dismiss-cancel') {
      const card=button.closest('.active-card');
      reasonDrafts.delete(card?.querySelector('[data-id]')?.dataset.id);button.closest('.active-cancel')?.remove();
      card?.querySelector('[data-action='+(button.dataset.kind||'cancel')+']')?.focus();
      return;
    }
    let extra;
    const kind={'confirm-cancel':'cancel','confirm-close':'close','confirm-stop':'stop'}[action];
    if(kind) {
      const closing=kind==='close';
      const area=button.closest('.active-cancel')?.querySelector('textarea');
      const reason=(area?.value||'').trim();
      if(reason.length<reasonForms[kind].min) {
        const message=activationMessage(...reasonForms[kind].missing);
        operationFeedback(message,true);
        // Say it where the admin is looking: the page-level message can be off screen.
        const hint=button.closest('.active-cancel')?.querySelector('p');
        if(hint&&hint.setAttribute){hint.textContent=message;hint.setAttribute('role','alert');hint.style.color='var(--sp-danger)';}
        area?.focus();
        return;
      }
      const exception=closing?button.closest('.active-cancel')?.querySelector('input[name=withoutReport]'):null;
      if(exception&&typeof exception.checked==='boolean'&&!exception.checked) {
        const warning=activationMessage('The supervisor has not acknowledged a final report. Tick the box to close without one.','لم يؤكد المشرف تقريرًا نهائيًا. علّم الخانة للإغلاق بدونه.');
        operationFeedback(warning,true);
        const hint=button.closest('.active-cancel')?.querySelector('p');if(hint&&hint.setAttribute){hint.textContent=warning;hint.setAttribute('role','alert');hint.style.color='var(--sp-danger)';}
        exception.focus();return;
      }
      extra={reason,withoutReport:!!(exception&&exception.checked===true)};
    }
    operationPending=true; button.disabled=true;
    listEl.setAttribute('aria-busy','true');
    operationFeedback(activationMessage('Checking and saving permit update…','جارٍ التحقق وحفظ تحديث التصريح…'),false);
    try {
      const refreshed = action==='confirm-stop' ? await stopWork(button.dataset.id,extra.reason) : await saveStatus(button.dataset.id,{activate:'Active','confirm-close':'Closed','confirm-cancel':'Cancelled'}[action],extra);
      if(refreshed === false){operationFeedback(activationMessage('Update recorded, but the current list could not be refreshed. Reload before another action.','سُجل التحديث، لكن تعذر تحديث القائمة الحالية. أعد التحميل قبل إجراء آخر.'),true);return;}
      // Only activation needs the "check before work" reminder; closing and cancelling end the permit.
      operationFeedback(action==='confirm-stop' ? activationMessage('Work stopped. The permit is frozen and a stop-work case is open for the Safety Officer. Authorized review is required before resumption.','تم إيقاف العمل. تجمّد التصريح وفُتحت حالة إيقاف لدى مسؤول السلامة. يلزم استكمال المراجعة قبل الاستئناف.')
        : action==='confirm-close' ? activationMessage(window.SafePermitData.mode==='server'?'Permit closed. The change is recorded on the server.':'Permit closed. The change is saved locally.',window.SafePermitData.mode==='server'?'تم إغلاق التصريح. سُجل التغيير على الخادم.':'تم إغلاق التصريح. التغيير محفوظ محليًا.')
        : action==='confirm-cancel' ? activationMessage(window.SafePermitData.mode==='server'?'Permit cancelled. The change is recorded on the server.':'Permit cancelled. The change is saved locally.',window.SafePermitData.mode==='server'?'تم إلغاء التصريح. سُجل التغيير على الخادم.':'تم إلغاء التصريح. التغيير محفوظ محليًا.')
        : activationMessage(window.SafePermitData.mode==='server'?'Permit update recorded on the server. Verify current validity and safety controls before work.':'Permit update saved locally. Verify current validity and safety controls before work.',window.SafePermitData.mode==='server'?'سُجل تحديث التصريح على الخادم. تحقق من الصلاحية الحالية وضوابط السلامة قبل العمل.':'تم حفظ تحديث التصريح محليًا. تحقق من الصلاحية الحالية وضوابط السلامة قبل العمل.'),false);
      document.getElementById('activationFeedback')?.focus({preventScroll:true});
    } catch(error) {
      operationFeedback(action==='confirm-stop' ? stopFailure(error) : activationMessage('Unable to update permit: ','تعذر تحديث التصريح: ')+(window.SafePermitJourney?.requestError(error) || error.message),true);
      button.disabled=false;
      // An urgent stop can be repeated at once: the server refuses a second open case.
      if(action!=='confirm-stop'&&(!Number.isInteger(error.status)||[403,404,409,503].includes(error.status))){needsReadRefresh=true;listEl.querySelectorAll('[data-action]').forEach(control=>{control.disabled=true;});}
      // A refusal must be seen: bring the message into view instead of leaving it above the fold.
      document.getElementById('activationFeedback')?.focus();
    } finally { operationPending=false; listEl.setAttribute('aria-busy','false'); }
  });
  document.addEventListener?.('safepermit:languagechange',()=>{refreshButton.textContent=activationMessage('Refresh permits','تحديث التصاريح');paintView();render();});
  search.addEventListener('input',render);
  filter.addEventListener('change',render);
  document.getElementById('resetFilters').addEventListener('click',()=>{search.value='';filter.value=view?.status||'';render();});
  const sidebar=document.getElementById('adminSidebar'),overlay=document.getElementById('adminOverlay');
  document.getElementById('sidebarOpen')?.addEventListener('click',()=>{sidebar.classList.add('is-open');overlay.classList.add('is-open');});
  document.getElementById('sidebarClose')?.addEventListener('click',()=>{sidebar.classList.remove('is-open');overlay.classList.remove('is-open');});
  overlay?.addEventListener('click',()=>{sidebar.classList.remove('is-open');overlay.classList.remove('is-open');});
  window.addEventListener('safepermit:permits-updated',()=>{if(!operationPending)refresh();});
  window.addEventListener('storage',()=>{if(!operationPending)refresh();});
  let requestedStatus='';
  try{requestedStatus=(new URLSearchParams(location.search).get('status')||'').toLowerCase();}catch(_){/* no URL context: show all */}
  const option=requestedStatus&&filter.options?Array.from(filter.options).find(o=>o.value&&o.value.toLowerCase()===requestedStatus):null;
  if(option)filter.value=option.value;
  // The states that call for different work have their own heading; the others keep the heading of the page.
  const views={
    approved:{status:'Approved',kicker:['ACTIVATION CHECKS','فحوص التفعيل'],title:['Approved — activation checks','المعتمدة — فحوص التفعيل'],
      lede:['Every Approved permit with the checks that must pass before it can be activated. Approval alone never starts work.','كل التصاريح المعتمدة مع الفحوص التي يجب أن تنجح قبل تفعيلها. الاعتماد وحده لا يبدأ العمل.']},
    stopped:{status:'Stopped',kicker:['ON HOLD','قيد الإيقاف'],title:['Stopped / on hold','الموقوفة / المعلّقة'],
      lede:['Permits stopped on site. The Safety Officer decides if work may resume; the Admin can only cancel a stopped permit.','تصاريح أُوقف العمل بها في الموقع. موظف السلامة يقرر هل يُستأنف العمل؛ والأدمن يستطيع إلغاء التصريح الموقوف فقط.']},
    ended:{kicker:['CLOSED WORK','أعمال انتهت'],title:['Closed & cancelled permits','التصاريح المغلقة والملغاة'],
      lede:['Permits closed after the work or cancelled before it finished. They are kept as a record and cannot be activated again.','تصاريح أُغلقت بعد انتهاء العمل أو أُلغيت قبل ذلك. تبقى للسجل ولا يمكن تفعيلها من جديد.']}
  };
  if(closureView)views.closure={kicker:['FINAL REPORTS','التقارير النهائية'],title:['Final reports & closure review','التقارير النهائية ومراجعة الإغلاق'],lede:['Read submitted reports, identify the next responsible person, and review acknowledged reports before closure. All existing closure checks and explicit exceptions remain.','اقرأ التقارير المرسلة وحدد المسؤول التالي، وراجع التقارير المؤكدة قبل الإغلاق. تبقى فحوص الإغلاق والاستثناءات الصريحة الحالية مطلوبة.']};
  const view=views[closureView||endedView?requestedView:requestedStatus];
  function paintView(){if(!view)return;const lang=document.documentElement.lang==='ar'?1:0;document.querySelector('.admin-active-kicker').textContent=view.kicker[lang];document.querySelector('.admin-active-header h1').textContent=view.title[lang];document.querySelector('.admin-active-header p').textContent=view.lede[lang];document.title=view.title[lang]+' | SafePermit';}
  if(typeof document.querySelector==='function'){
  if(view){
    const language=window.document.documentElement.lang==='ar'?1:0;
    document.querySelector('.admin-active-kicker').textContent=view.kicker[language];
    document.querySelector('.admin-active-header h1').textContent=view.title[language];
    document.querySelector('.admin-active-header p').textContent=view.lede[language];
    document.title=view.title[language]+' | SafePermit';
    if(view.status){filter.value=view.status;filter.dataset.spFixedStatus=view.status;}
  }
  // The buttons take the place of the status list and the number cards. The list stays in the page as the filter itself; of the cards only the expiry alert is shown.
  filter.hidden=true;
  summary=document.querySelector('.active-summary');
  if(summary){
    summary.querySelectorAll('article').forEach(card=>{card.hidden=!card.querySelector('#expiringCount');});
    stateNav=document.createElement('nav');stateNav.className='active-views';stateNav.setAttribute('data-i18n-ignore','');
    stateLinks.forEach(item=>{
      const link=item.link=document.createElement('a'),label=document.createElement('span');
      link.className='active-view';link.dataset.viewKey=item.key;label.className='active-view__label';
      link.append(label,document.createElement('strong'));stateNav.append(link);
    });
    stateNav.addEventListener('click',keepUnsentReason);
    summary.before(stateNav);
  }
  // The old shortcut to the stopped list is one of the state buttons.
  document.querySelector('p[style*="margin:14px 0"] a[href="?status=Stopped"]')?.parentElement.remove();
  }
  const refreshButton=document.createElement('button');refreshButton.type='button';refreshButton.className='sp-btn sp-btn--secondary';refreshButton.textContent=activationMessage('Refresh permits','تحديث التصاريح');refreshButton.onclick=()=>{if(!operationPending)refresh();};document.querySelector('.admin-active-header').append(refreshButton);
  refresh();
})();
