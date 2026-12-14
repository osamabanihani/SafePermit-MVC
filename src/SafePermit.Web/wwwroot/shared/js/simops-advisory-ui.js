/* SIMOPS advisory evaluation panel (Plan 62, M1 + M2) for the Safety Risk Command Center.
 * Read-only: it only calls GET /api/safety/simops/advisory and GET /api/safety/simops/advisory/freshness.
 * M2: while a result is on screen the panel checks, cheaply and read-only, whether the data behind it changed; when it did, the old result is shown marked outdated and one coalesced re-evaluation replaces it. It never creates a conflict record, never changes a permit and never decides anything.
 * A result is shown as "potential overlap found / none found in the evaluated data / incomplete data" and is never called safe, approved or authorized.
 * The Arabic wording below is NOT independently reviewed. */
(function () {
  'use strict';
  const root = window, doc = document;
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(doc.cookie || '');
  const host = doc.getElementById('simops-advisory');
  if (!serverMode || !host || !root.SafePermitServerApi) return;

  const STALE_AFTER_MS = 5 * 60 * 1000;
  const FRESHNESS_EVERY_MS = 30 * 1000;      // how often a shown result is checked against the data
  const REFRESH_DEBOUNCE_MS = 800;           // a burst of changes causes one re-evaluation
  const TEXT = {
    en: {
      title: 'SIMOPS advisory evaluation',
      help: 'Explains which live permits in the same work area have overlapping planned schedules. Advisory only: it does not create a conflict record, block a permit or authorize work.',
      run: 'Run advisory evaluation', rerun: 'Evaluate again', retry: 'Retry', loading: 'Evaluating live permits…',
      found: n => n === 1 ? '1 potential overlap found — human review required' : n + ' potential overlaps found — human review required',
      none: 'No potential overlap found in the evaluated data',
      noneNote: 'This is not a safety clearance. Only the data listed under coverage was checked.',
      incomplete: 'Some permit data is incomplete — the check may be unreliable',
      incompleteList: 'Permits with incomplete data', reasons: { NO_WORK_AREA: 'no work area recorded', SCHEDULE_NOT_A_POSITIVE_INTERVAL: 'planned end is not after planned start' },
      evaluatedAt: 'Evaluated', ago: m => m < 1 ? 'less than a minute ago' : m === 1 ? '1 minute ago' : m + ' minutes ago', rule: 'Rule',
      pending: 'The data changed. Re-evaluating — the result below is outdated until this finishes.',
      verified: 'Data checked and unchanged', stale: 'This result may be outdated. Evaluate again before relying on it.',
      staleChanged: 'Safety records changed after this result was produced. Evaluate again.',
      coverage: (a, b, scope) => 'Checked ' + a + ' of ' + b + ' live permit' + (b === 1 ? '' : 's') + ' (' + scope + ').',
      scopeCompany: 'whole company', scopeSites: 'your sites',
      liveStatuses: 'Live statuses: ', liveNames: { PENDING_SUPERVISOR_REVIEW: 'supervisor review', PENDING_SAFETY_REVIEW: 'safety review', PENDING_ADMIN_APPROVAL: 'admin approval', APPROVED: 'approved', ACTIVE: 'active' }, limited: 'Coverage is limited: not every live permit or pair is shown, so other overlaps may exist. Narrow the work or review the permit list directly.',
      pairsShown: (a, b) => 'Showing ' + a + ' of ' + b + ' pairs.',
      overlap: 'Overlap', minutes: m => m + ' min', reasonLabel: 'Why listed', existing: 'Existing review record', existingNone: 'No review record exists for this pair yet.',
      status: { OPEN: 'Open', IN_REVIEW: 'In review', RESOLVED: 'Resolved', CLOSED: 'Closed', CONTROLLED: 'Controlled', VERIFIED: 'Verified', PENDING: 'Pending' },
      basis: { AUTO: 'detected by the scan', MANUAL: 'entered manually' },
      reason: 'Both permits are live in the same work area and their planned schedules overlap.',
      openPermit: n => 'Open permit ' + n, site: 'Site', area: 'Work area', planned: 'Planned',
      next: 'Next step: a Safety Officer reviews each pair and records the decision in the SIMOPS conflicts list below (the existing review). This evaluation creates no record and blocks nothing.',
      errSession: 'Your session ended. Sign in again, then evaluate.', errForbidden: 'Your account is not allowed to read this evaluation.',
      errMissing: 'The evaluation is not available on this server.', errBusy: 'The data changed while evaluating. Try again.',
      errOff: 'The advisory evaluation is switched off on this server.', errDown: 'The evaluation could not be completed. Nothing was changed. Try again.',
      errNetwork: 'The server could not be reached. No result is shown. Check the connection and try again.', errOther: 'The evaluation failed. No result is shown. Try again.'
    },
    ar: {
      title: 'التقييم الاستشاري لتداخل العمليات (SIMOPS)',
      help: 'يبيّن التصاريح الحية في منطقة العمل نفسها التي تتداخل جداولها المخطط لها. استشاري فقط: لا ينشئ سجل تعارض ولا يمنع تصريحًا ولا يجيز عملًا.',
      run: 'تشغيل التقييم الاستشاري', rerun: 'أعد التقييم', retry: 'إعادة المحاولة', loading: 'جارٍ تقييم التصاريح الحية…',
      found: n => n === 1 ? 'وُجد تداخل محتمل واحد — يلزم مراجعة بشرية' : 'وُجد ' + n + ' تداخلات محتملة — يلزم مراجعة بشرية',
      none: 'لم يُعثر على تداخل محتمل ضمن البيانات المقيَّمة',
      noneNote: 'هذه ليست إجازة سلامة. فُحصت فقط البيانات المذكورة في التغطية.',
      incomplete: 'بعض بيانات التصاريح غير مكتملة — قد يكون الفحص غير موثوق',
      incompleteList: 'تصاريح ببيانات غير مكتملة', reasons: { NO_WORK_AREA: 'لا توجد منطقة عمل مسجلة', SCHEDULE_NOT_A_POSITIVE_INTERVAL: 'نهاية العمل المخططة ليست بعد بدايته' },
      evaluatedAt: 'وقت التقييم', ago: m => m < 1 ? 'منذ أقل من دقيقة' : m === 1 ? 'منذ دقيقة' : 'منذ ' + m + ' دقيقة', rule: 'القاعدة',
      pending: 'تغيّرت البيانات. تجري إعادة التقييم — النتيجة أدناه قديمة إلى أن تنتهي.',
      verified: 'فُحصت البيانات ولم تتغير', stale: 'قد تكون هذه النتيجة قديمة. أعد التقييم قبل الاعتماد عليها.',
      staleChanged: 'تغيّرت سجلات السلامة بعد إنتاج هذه النتيجة. أعد التقييم.',
      coverage: (a, b, scope) => 'فُحص ' + a + ' من ' + b + ' تصريحًا حيًا (' + scope + ').',
      scopeCompany: 'الشركة كلها', scopeSites: 'مواقعك',
      liveStatuses: 'الحالات الحية: ', liveNames: { PENDING_SUPERVISOR_REVIEW: 'مراجعة المشرف', PENDING_SAFETY_REVIEW: 'مراجعة السلامة', PENDING_ADMIN_APPROVAL: 'اعتماد المدير', APPROVED: 'معتمد', ACTIVE: 'نشط' }, limited: 'التغطية محدودة: لا تُعرض كل التصاريح أو الأزواج الحية، فقد توجد تداخلات أخرى. راجع قائمة التصاريح مباشرة.',
      pairsShown: (a, b) => 'يُعرض ' + a + ' من ' + b + ' زوجًا.',
      overlap: 'التداخل', minutes: m => m + ' دقيقة', reasonLabel: 'سبب الإدراج', existing: 'سجل المراجعة الحالي', existingNone: 'لا يوجد سجل مراجعة لهذا الزوج بعد.',
      status: { OPEN: 'مفتوح', IN_REVIEW: 'قيد المراجعة', RESOLVED: 'تمت المعالجة', CLOSED: 'مغلق', CONTROLLED: 'تحت السيطرة', VERIFIED: 'تم التحقق', PENDING: 'قيد الانتظار' },
      basis: { AUTO: 'اكتُشف بالفحص', MANUAL: 'أُدخل يدويًا' },
      reason: 'كلا التصريحين حيّ في منطقة العمل نفسها، وتتداخل جداولهما المخطط لها.',
      openPermit: n => 'فتح التصريح ' + n, site: 'الموقع', area: 'منطقة العمل', planned: 'المخطط',
      next: 'الخطوة التالية: يراجع مسؤول السلامة كل زوج ويسجّل قراره في قائمة تعارضات SIMOPS أدناه (المراجعة القائمة). هذا التقييم لا ينشئ سجلًا ولا يمنع شيئًا.',
      errSession: 'انتهت جلستك. سجّل الدخول ثم أعد التقييم.', errForbidden: 'حسابك غير مخوّل بقراءة هذا التقييم.',
      errMissing: 'التقييم غير متاح على هذا الخادم.', errBusy: 'تغيّرت البيانات أثناء التقييم. حاول مرة أخرى.',
      errOff: 'التقييم الاستشاري متوقف على هذا الخادم.', errDown: 'تعذّر إكمال التقييم. لم يتغيّر شيء. حاول مرة أخرى.',
      errNetwork: 'تعذّر الوصول إلى الخادم. لا تُعرض أي نتيجة. تحقق من الاتصال وحاول مرة أخرى.', errOther: 'فشل التقييم. لا تُعرض أي نتيجة. حاول مرة أخرى.'
    }
  };
  const lang = () => (root.SafePermitI18n && root.SafePermitI18n.getLanguage && root.SafePermitI18n.getLanguage()) === 'ar' || doc.documentElement.lang === 'ar' ? 'ar' : 'en';
  const T = () => TEXT[lang()];

  let state = { phase: 'idle' };           // idle | loading | ok | error
  let seq = 0;                             // only the newest request may change the panel
  let timer = 0, refreshTimer = 0, freshSeq = 0, checking = false;

  function el(tag, cls, text) { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fmt(iso) {
    try { return new Intl.DateTimeFormat(lang() === 'ar' ? 'ar' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')); }
    catch (_) { return iso; }
  }
  const ageMinutes = () => Math.floor((Date.now() - state.receivedAt) / 60000);
  function isStale() { return state.phase === 'ok' && (state.changed || state.pending || Date.now() - Math.max(state.receivedAt, state.verifiedAt || 0) > STALE_AFTER_MS); }

  function permitBlock(p) {
    const t = T();
    const box = el('div', 'sp-advisory__permit');
    box.append(el('strong', '', p.permitNumber), el('span', 'sp-advisory__muted', ' · ' + p.title));
    const meta = el('p', 'sp-advisory__meta', t.site + ': ' + p.site + ' · ' + t.area + ': ' + p.workArea);
    const when = el('p', 'sp-advisory__meta', t.planned + ': ' + fmt(p.plannedStartAt) + ' → ' + fmt(p.plannedEndAt));
    const link = el('a', 'sp-advisory__link', t.openPermit(p.permitNumber));
    link.href = '../permit-details/?id=' + encodeURIComponent(p.id);
    box.append(meta, when, link);
    return box;
  }
  function pairCard(pair) {
    const t = T();
    const li = el('li', 'sp-advisory__pair');
    const grid = el('div', 'sp-advisory__pair-grid');
    grid.append(permitBlock(pair.permitA), permitBlock(pair.permitB));
    li.append(grid);
    li.append(el('p', 'sp-advisory__meta', t.overlap + ': ' + fmt(pair.overlap.start) + ' → ' + fmt(pair.overlap.end) + ' (' + t.minutes(pair.overlap.minutes) + ')'));
    li.append(el('p', 'sp-advisory__meta', t.reasonLabel + ': ' + t.reason));
    const rec = pair.existingRecord;
    li.append(el('p', 'sp-advisory__meta', rec ? t.existing + ': ' + (t.status[rec.status] || rec.status) + ' (' + (t.basis[rec.detectionBasis] || rec.detectionBasis) + ')' : t.existingNone));
    return li;
  }

  function renderResult(r) {
    const t = T();
    const wrap = el('div', 'sp-advisory__result');
    const stale = isStale();
    if (stale) wrap.classList.add('is-stale');
    const found = r.state === 'POTENTIAL_OVERLAP_FOUND';
    const incomplete = r.state === 'INCOMPLETE_DATA';
    const head = el('h3', 'sp-advisory__state ' + (found || incomplete ? 'is-attention' : 'is-neutral'),
      found ? t.found(r.coverage.pairsFound) : incomplete ? t.incomplete : t.none);
    head.tabIndex = -1;
    wrap.append(head);
    if (!found && !incomplete) wrap.append(el('p', 'sp-advisory__meta', t.noneNote));
    if (stale) wrap.append(el('p', 'sp-advisory__stale', state.pending ? t.pending : state.changed ? t.staleChanged : t.stale));
    else if (state.verifiedAt) wrap.append(el('p', 'sp-advisory__meta', t.verified + ': ' + fmt(new Date(state.verifiedAt).toISOString())));
    const c = r.coverage;
    wrap.append(el('p', 'sp-advisory__meta', t.coverage(c.evaluatedPermits, c.livePermitsInScope, c.scope === 'COMPANY' ? t.scopeCompany : t.scopeSites) + ' ' + t.liveStatuses + c.liveStatuses.map(x => t.liveNames[x] || x).join(lang() === 'ar' ? '، ' : ', ') + '.'));
    if (c.limited) wrap.append(el('p', 'sp-advisory__warn', t.limited + (c.pairsFound > c.pairsReturned ? ' ' + t.pairsShown(c.pairsReturned, c.pairsFound) : '')));
    if (c.incompletePermits.length) {
      wrap.append(el('h4', 'sp-advisory__sub', t.incompleteList));
      const ul = el('ul', 'sp-advisory__list');
      c.incompletePermits.forEach(p => ul.append(el('li', '', p.permitNumber + ' — ' + p.reasons.map(x => t.reasons[x] || x).join('; '))));
      wrap.append(ul);
    }
    if (r.pairs.length) {
      const list = el('ul', 'sp-advisory__pairs');
      r.pairs.forEach(p => list.append(pairCard(p)));
      wrap.append(list);
    }
    wrap.append(el('p', 'sp-advisory__meta', t.evaluatedAt + ': ' + fmt(r.evaluatedAt) + ' (' + t.ago(ageMinutes()) + ') · ' + t.rule + ': ' + r.ruleVersion));
    wrap.append(el('p', 'sp-advisory__next', t.next));
    return wrap;
  }

  function errorText(e) {
    const t = T();
    if (e.status === 401) return t.errSession;
    if (e.status === 403) return t.errForbidden;
    if (e.status === 404) return t.errMissing;
    if (e.status === 409) return t.errBusy;
    if (e.status === 503) return e.code === 'SIMOPS_ADVISORY_DISABLED' ? t.errOff : t.errDown;
    if (e.status == null) return t.errNetwork;
    return t.errOther;
  }

  function render() {
    const t = T();
    host.replaceChildren();
    host.setAttribute('aria-busy', state.phase === 'loading' || state.pending ? 'true' : 'false');
    host.append(el('h2', '', t.title), el('p', 'sp-advisory__help', t.help));
    const bar = el('div', 'sp-advisory__bar');
    const btn = el('button', 'sp-button', state.phase === 'ok' ? t.rerun : state.phase === 'error' ? t.retry : t.run);
    btn.type = 'button'; btn.id = 'simops-advisory-run'; btn.disabled = state.phase === 'loading' || !!state.pending;
    btn.addEventListener('click', run);
    bar.append(btn);
    host.append(bar);
    const status = el('div', 'sp-advisory__status');
    status.setAttribute('aria-live', 'polite');
    if (state.phase === 'loading') status.append(el('p', 'sp-advisory__meta', t.loading));
    else if (state.phase === 'error') { const p = el('p', 'sp-advisory__error', errorText(state.error)); p.setAttribute('role', 'alert'); status.append(p); }
    else if (state.phase === 'ok') status.append(renderResult(state.result));
    host.append(status);
  }

  async function run(options) {
    const auto = !!(options && options.auto) && state.phase === 'ok';
    const mine = ++seq;
    // A manual run blanks the panel. An automatic one keeps the previous result, but only visibly marked outdated, until the new one arrives.
    if (auto) state = Object.assign({}, state, { changed: true, pending: true }); else state = { phase: 'loading' };
    render();
    try {
      const result = await root.SafePermitServerApi.call('GET', 'safety/simops/advisory');
      if (mine !== seq) return;            // a newer evaluation owns the panel
      state = { phase: 'ok', result, receivedAt: Date.now(), changed: false };
    } catch (error) {
      if (mine !== seq) return;
      state = { phase: 'error', error };   // never a quiet old result after a failure
    }
    render();
    const done = host.querySelector('.sp-advisory__state, .sp-advisory__error, #simops-advisory-run');
    if (done && done.focus && state.phase === 'ok' && !auto) done.focus({ preventScroll: true });
  }

  // One coalesced re-evaluation, whatever number of change signals arrive close together.
  function scheduleRefresh() {
    if (state.phase !== 'ok') return;
    state.changed = true; render();
    root.clearTimeout(refreshTimer);
    refreshTimer = root.setTimeout(() => { if (state.phase === 'ok' && !state.pending) run({ auto: true }); }, REFRESH_DEBOUNCE_MS);
  }

  // Cheap, read-only: does the data behind the shown result still match? Only the newest answer, for the result still on screen, is used.
  async function checkFreshness() {
    if (state.phase !== 'ok' || state.pending || checking || doc.hidden || host.hidden) return;
    const held = state.result.inputFingerprint, mine = ++freshSeq; checking = true;
    try {
      const f = await root.SafePermitServerApi.call('GET', 'safety/simops/advisory/freshness?fingerprint=' + encodeURIComponent(held));
      if (mine !== freshSeq || state.phase !== 'ok' || state.result.inputFingerprint !== held) return;
      if (f.outdated) scheduleRefresh(); else { state.verifiedAt = Date.now(); render(); }
    } catch (_) { /* a failed check changes nothing: the result simply ages and is marked outdated after the stale period */ }
    finally { checking = false; }
  }

  function sync() { host.hidden = location.hash !== '#conflicts'; }
  function tick() { if (state.phase === 'ok' && !host.hidden) { render(); checkFreshness(); } }

  root.addEventListener('hashchange', sync);
  root.addEventListener('safepermit:safety-updated', scheduleRefresh);
  // The operational scan (unchanged, in safety-suite-ui.js) does not announce itself, so a scan that finishes marks the shown result as outdated: it records review records this result predates.
  let scanClicked = false;
  doc.addEventListener('click', e => { if (e.target && e.target.closest && e.target.closest('#workflow-scan')) scanClicked = true; }, true);
  const workflowResult = doc.getElementById('workflow-result');
  if (workflowResult && root.MutationObserver) new MutationObserver(() => { if (scanClicked) { scanClicked = false; scheduleRefresh(); } }).observe(workflowResult, { childList: true, subtree: true });
  doc.addEventListener('safepermit:languagechange', render);
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) tick(); });
  timer = root.setInterval(tick, FRESHNESS_EVERY_MS);
  root.addEventListener('pagehide', () => { root.clearInterval(timer); root.clearTimeout(refreshTimer); });
  sync();
  render();
  root.SafePermitSimopsAdvisory = Object.freeze({ run, checkNow: checkFreshness, state: () => state.phase });
})();
