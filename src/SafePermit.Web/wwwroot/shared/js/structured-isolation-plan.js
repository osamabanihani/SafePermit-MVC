/* Structured isolation plan (Plan 62 / M3-b1). Everything shown or typed here is a statement recorded by a person: "recorded" is never "approved", and nothing here
   changes an isolation's status, a permit gate or any permit. All authority is decided by the server; this file never infers it and never falls back to browser records. */
(function (root) {
  'use strict';
  const doc = root.document, base = new URL('../../api/', doc.currentScript.src).href;
  const COPY = {
    en: {
      heading: 'Structured plan', loading: 'Reading the structured plan…', failed: 'The structured plan could not be read. Retry; nothing has changed.', retry: 'Retry',
      unavailable: 'Structured plans are not available on this installation.', none: 'No structured plan recorded',
      disabled: 'Structured plans are switched off on this installation. Recorded plans, if there are any, are not shown while they are off. The legacy isolation record is unchanged.',
      notInstalled: 'Structured plans are not installed on this installation. The legacy isolation record is unchanged.', checkAgain: 'Check again',
      signedOut: 'Your session has ended. Sign in again to read the structured plan.', noAccess: 'The structured plan is not available to your account.',
      history: 'Earlier recorded revisions', view: n => 'View revision ' + n, replacedBy: n => 'replaced by revision ' + n, revisionHeading: n => 'Recorded revision ' + n,
      recordedOn: d => 'Recorded ' + d + ' — recorded, not approved', historical: m => 'Historical record, read-only. Revision ' + m + ' replaced it. The points below belong to this revision, not to the current plan.',
      isCurrent: 'This is the current recorded revision. It is read-only here.', revisionLoading: 'Reading the revision…', revisionFailed: 'This revision could not be read. Retry; nothing has changed.',
      noRevision: 'There is no recorded revision with this number for this isolation.', closeRevision: 'Close revision',
      recorded: (n, d) => 'Revision ' + n + ', recorded ' + d + ' — recorded, not approved', officer: 'Safety Officer', roleRule: r => 'Recording requires the ' + r + ' role. The role is not stored with this revision.', recorder: 'Recorder (current account name)', notApproved: 'This plan has not been approved by anyone in SafePermit.',
      decoupled: 'Recording a plan does not change the isolation status or any permit gate.', legacyUnlinked: 'Earlier verification is not linked to a plan revision.',
      note: 'Record note', statedBy: 'Stated by the recorder', notStated: 'Not stated', revisions: 'Revisions', asWritten: 'Entered as written; not checked against any equipment or lock/tag inventory.',
      point: 'Point', label: 'Point name', equipment: 'Equipment reference', location: 'Location', energyType: 'Energy type', energyDescription: 'Energy or hazard', method: 'Isolation method', requiredState: 'Required state', lockTag: 'Planned lock/tag reference',
      edit: 'Edit structured plan', start: 'Start structured plan', draftOpen: 'An open draft exists. Only the Safety Officer can see it.',
      dialog: 'Structured isolation plan', startDraft: 'Start a new draft', copyFrom: 'Start from revision', emptyDraft: 'Start empty', save: 'Save draft', record: 'Record revision', discard: 'Discard draft', close: 'Close',
      addPoint: 'Add point', remove: 'Remove', up: 'Move up', down: 'Move down', recordNote: 'Record note (optional)', saved: 'Draft saved.', busy: 'Working…',
      confirmRecord: 'This records the plan as written. It does not approve it, apply any lock or change the isolation status.', confirmYes: 'Record', confirmNo: 'Keep editing',
      unsaved: 'You have unsaved changes.', keep: 'Keep editing', throwAway: 'Discard changes', recordedAs: n => 'Recorded as revision ' + n + '. Not approved.',
      stale: 'This draft changed while you were editing. Your entries are kept. Review the current version before deciding.', showCurrent: 'Show current version', alreadyRecorded: 'This draft was already recorded; no second revision was made.',
      invalid: 'Check the highlighted fields.', forbidden: 'Only the Safety Officer for this site can change the plan.', closed: 'This isolation is released or the permit is finished; the plan can no longer change.',
      unavailableWrite: 'Structured plans are not available on this installation. Nothing was changed.', failedWrite: 'The request failed. Your entries are kept; nothing was recorded.', needPoint: 'Add at least one isolation point before recording.',
      none2: 'There is no open draft.', discarded: 'Draft discarded.'
    },
    ar: {
      disabled: 'الخطط المنظّمة متوقفة في هذا التثبيت. لا تُعرض الخطط المسجَّلة، إن وجدت، أثناء إيقافها. سجل العزل التاريخي لم يتغيّر.',
      notInstalled: 'الخطط المنظّمة غير مثبَّتة في هذا التثبيت. سجل العزل التاريخي لم يتغيّر.', checkAgain: 'تحقّق مجددًا',
      signedOut: 'انتهت جلستك. سجّل الدخول من جديد لقراءة الخطة المنظّمة.', noAccess: 'الخطة المنظّمة غير متاحة لحسابك.',
      history: 'النسخ المسجَّلة السابقة', view: n => 'عرض النسخة ' + n, replacedBy: n => 'حلّت محلها النسخة ' + n, revisionHeading: n => 'النسخة المسجَّلة ' + n,
      recordedOn: d => 'سُجّلت في ' + d + ' — مسجّلة وليست معتمدة', historical: m => 'سجل تاريخي للقراءة فقط. حلّت محلها النسخة ' + m + '. النقاط أدناه تخص هذه النسخة وليست الخطة الحالية.',
      isCurrent: 'هذه هي النسخة المسجَّلة الحالية، وتُعرض هنا للقراءة فقط.', revisionLoading: 'جارٍ قراءة النسخة…', revisionFailed: 'تعذّرت قراءة هذه النسخة. أعد المحاولة؛ لم يتغيّر شيء.',
      noRevision: 'لا توجد نسخة مسجَّلة بهذا الرقم لهذا العزل.', closeRevision: 'إغلاق النسخة',
      heading: 'الخطة المنظّمة', loading: 'جارٍ قراءة الخطة المنظّمة…', failed: 'تعذّرت قراءة الخطة المنظّمة. أعد المحاولة؛ لم يتغيّر شيء.', retry: 'إعادة المحاولة',
      unavailable: 'الخطط المنظّمة غير متاحة في هذا التثبيت.', none: 'لا توجد خطة منظّمة مسجّلة',
      recorded: (n, d) => 'النسخة ' + n + '، سُجّلت في ' + d + ' — مسجّلة وليست معتمدة', officer: 'مسؤول السلامة', roleRule: r => 'يتطلب التسجيل دور ' + r + ' (قاعدة في النظام). لا يُحفظ الدور مع هذه النسخة.', recorder: 'المسجِّل (اسم الحساب الحالي)', notApproved: 'لم يعتمد أحد هذه الخطة داخل SafePermit.',
      decoupled: 'تسجيل الخطة لا يغيّر حالة العزل ولا أي بوابة للتصريح.', legacyUnlinked: 'التحقق السابق غير مرتبط بنسخة من الخطة.',
      note: 'ملاحظة التسجيل', statedBy: 'بحسب إفادة المسجِّل', notStated: 'غير مذكور', revisions: 'النسخ', asWritten: 'تُدخَل كما كُتبت؛ لا تُطابَق مع أي سجل معدات أو أقفال/بطاقات.',
      point: 'النقطة', label: 'اسم النقطة', equipment: 'مرجع المعدّة', location: 'الموقع', energyType: 'نوع الطاقة', energyDescription: 'الطاقة أو الخطر', method: 'طريقة العزل', requiredState: 'الحالة المطلوبة', lockTag: 'مرجع القفل/البطاقة المخطَّط',
      edit: 'تعديل الخطة المنظّمة', start: 'بدء خطة منظّمة', draftOpen: 'توجد مسودة مفتوحة. يراها مسؤول السلامة فقط.',
      dialog: 'خطة العزل المنظّمة', startDraft: 'بدء مسودة جديدة', copyFrom: 'ابدأ من النسخة', emptyDraft: 'ابدأ فارغة', save: 'حفظ المسودة', record: 'تسجيل نسخة', discard: 'إلغاء المسودة', close: 'إغلاق',
      addPoint: 'إضافة نقطة', remove: 'حذف', up: 'نقل للأعلى', down: 'نقل للأسفل', recordNote: 'ملاحظة التسجيل (اختيارية)', saved: 'حُفظت المسودة.', busy: 'جارٍ التنفيذ…',
      confirmRecord: 'هذا يسجّل الخطة كما كُتبت. لا يعتمدها ولا يطبّق أي قفل ولا يغيّر حالة العزل.', confirmYes: 'تسجيل', confirmNo: 'متابعة التحرير',
      unsaved: 'لديك تغييرات غير محفوظة.', keep: 'متابعة التحرير', throwAway: 'تجاهل التغييرات', recordedAs: n => 'سُجّلت كالنسخة ' + n + '. غير معتمدة.',
      stale: 'تغيّرت هذه المسودة أثناء التحرير. أُبقيت مدخلاتك. راجع النسخة الحالية قبل أي قرار.', showCurrent: 'عرض النسخة الحالية', alreadyRecorded: 'سُجّلت هذه المسودة من قبل؛ لم تُنشأ نسخة ثانية.',
      invalid: 'راجع الحقول المظلّلة.', forbidden: 'يستطيع مسؤول السلامة لهذا الموقع فقط تغيير الخطة.', closed: 'أُطلق هذا العزل أو انتهى التصريح؛ لم يعد بالإمكان تغيير الخطة.',
      unavailableWrite: 'الخطط المنظّمة غير متاحة في هذا التثبيت. لم يتغيّر شيء.', failedWrite: 'فشل الطلب. أُبقيت مدخلاتك؛ لم يُسجَّل شيء.', needPoint: 'أضف نقطة عزل واحدة على الأقل قبل التسجيل.',
      none2: 'لا توجد مسودة مفتوحة.', discarded: 'أُلغيت المسودة.'
    }
  };
  const lang = () => doc.documentElement.lang === 'ar' ? 'ar' : 'en';
  const T = () => COPY[lang()];
  const el = (tag, text, cls) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  const when = v => v ? new Intl.DateTimeFormat(lang(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(v) ? v : v + 'Z')) : '';
  async function call(method, path, body) {
    let headers = { Accept: 'application/json' }, options = { method, credentials: 'same-origin', cache: 'no-store' };
    if (method !== 'GET') {
      const csrf = (await (await fetch(base + 'auth/csrf', { credentials: 'same-origin' })).json()).token;
      headers = Object.assign(headers, { 'X-CSRF-TOKEN': csrf }, body === undefined ? {} : { 'Content-Type': 'application/json' });
      if (body !== undefined) options.body = JSON.stringify(body);
    }
    options.headers = headers;
    const response = await fetch(base + path, options); let data = null;
    try { data = await response.json(); } catch (_) { /* no body */ }
    return { ok: response.ok, status: response.status, data: data || {} };
  }
  const FIELDS = [['label', 'label', 'input'], ['equipmentReference', 'equipment', 'input'], ['locationText', 'location', 'input'], ['energyType', 'energyType', 'input'], ['energyDescription', 'energyDescription', 'textarea'], ['isolationMethod', 'method', 'input'], ['requiredState', 'requiredState', 'input'], ['lockTagReference', 'lockTag', 'input']];

  /** A value a person typed (or an account name): shown exactly as stored. The page translator skips it and everything inside it. */
  const userText = value => { const n = el('bdi', value); n.setAttribute('data-i18n-ignore', ''); return n; };
  const labelled = (label, value, cls) => { const p = el('p', label + ': ', cls); p.append(userText(value)); return p; };

  function pointList(points, c) {
    const list = el('ol', undefined, 'sp-plan__points');
    points.forEach(p => {
      const li = el('li'); const dl = el('dl');
      FIELDS.forEach(([key, copyKey]) => { const row = el('div'), dd = el('dd'); if (p[key]) dd.append(userText(p[key])); else dd.textContent = c.notStated; row.append(el('dt', c[copyKey]), dd); dl.append(row); });
      li.append(dl); list.append(li);
    });
    return list;
  }

  const button2 = (text, onClick) => { const b = el('button', text, 'sp-btn sp-btn--secondary'); b.type = 'button'; b.addEventListener('click', onClick); return b; };
  const message = (text, alert) => { const p = el('p', text, 'sp-plan__status'); p.tabIndex = -1; p.setAttribute('role', alert ? 'alert' : 'status'); return p; };
  const whyUnavailable = (reason, c) => reason === 'DISABLED' ? c.disabled : reason === 'SCHEMA_MISSING' ? c.notInstalled : c.unavailable;
  /** A refused read is never retried as if it were a passing fault. */
  const refusal = (result, c) => result.status === 401 ? c.signedOut : result.status === 403 || result.status === 404 ? c.noAccess : null;
  async function read(path) { try { return await call('GET', path); } catch (_) { return { ok: false, status: 0, data: {} }; } }

  /** The address remembers which recorded revision is open, so a refresh, a copied link or a language switch shows the same one. */
  const linkedRevision = id => { const q = new URL(root.location.href).searchParams; return q.get('planIsolation') === id ? q.get('planRevision') || '' : null; };
  function revisionAddress(id, number) {
    const url = new URL(root.location.href);
    if (number === null) { url.searchParams.delete('planIsolation'); url.searchParams.delete('planRevision'); }
    else { url.searchParams.set('planIsolation', id); url.searchParams.set('planRevision', String(number)); }
    return url.href;
  }
  const unfold = host => { const d = host.closest('details'); if (d) d.open = true; };

  /** Renders the plan block for one isolation item into `host` (read-only for everyone; the Safety Officer also gets the editing button the server allows). */
  function mount(host, item) {
    let alive = true, drawing = 0, reading = 0;
    const route = 'safety/isolations/' + encodeURIComponent(item.id) + '/structured';
    const heading = () => el('h5', T().heading, 'sp-plan__heading');
    function unavailable(reason, focus) {
      const p = message(whyUnavailable(reason, T()), false); host.replaceChildren(heading(), p, button2(T().checkAgain, () => draw(true)));
      if (focus) p.focus();
    }
    async function draw(focus) {
      const mine = ++drawing; item.planRead = true;
      const waiting = message(T().loading, false); host.replaceChildren(heading(), waiting); host.setAttribute('aria-busy', 'true');
      if (focus) waiting.focus();
      const result = await read(route);
      if (!alive || mine !== drawing || !host.isConnected) return;
      host.removeAttribute('aria-busy'); const c = T(), data = result.data;
      if (!result.ok || typeof data.available !== 'boolean') {
        const refused = refusal(result, c), p = message(refused || c.failed, true); host.replaceChildren(heading(), p);
        if (!refused) host.append(button2(c.retry, () => draw(true)));
        if (linkedRevision(item.id) !== null) unfold(host);
        if (focus) p.focus(); return;
      }
      if (linkedRevision(item.id) !== null) unfold(host);
      if (!data.available) { unavailable(data.reason, focus); return; }
      host.replaceChildren(heading());
      const cur = data.currentRevision;
      if (!cur) host.append(message(c.none, false));
      else {
        host.append(message(c.recorded(cur.revisionNumber, when(cur.recordedAt)), false), ...provenance(cur, c), el('p', c.asWritten, 'sp-plan__hint'), pointList(cur.points || [], c));
      }
      host.append(el('p', c.notApproved), el('p', c.decoupled), el('p', c.legacyUnlinked));
      const earlier = (data.revisions || []).filter(r => cur && r.revisionNumber !== cur.revisionNumber).reverse();
      const viewer = el('section', undefined, 'sp-plan__revision'); viewer.hidden = true;
      if (earlier.length) {
        const history = el('div', undefined, 'sp-plan__history'), list = el('ul'); history.append(el('h6', c.history), list);
        earlier.forEach(r => {
          const li = el('li'), a = el('a', c.view(r.revisionNumber), 'sp-btn sp-btn--secondary'); a.href = revisionAddress(item.id, r.revisionNumber); a.dataset.revision = r.revisionNumber;
          a.addEventListener('click', e => {
            if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
            e.preventDefault(); root.history.replaceState(root.history.state, '', revisionAddress(item.id, r.revisionNumber)); showRevision(viewer, String(r.revisionNumber), true);
          });
          li.append(a, el('span', when(r.recordedAt) + (r.supersededBy ? ' — ' + c.replacedBy(r.supersededBy) : ''))); list.append(li);
        });
        host.append(history);
      }
      host.append(viewer);
      if (data.canRecord) {
        if (data.draft) host.append(el('p', c.draftOpen));
        host.append(button2(data.draft || cur ? c.edit : c.start, e => openDialog(item, e.currentTarget, () => draw(false))));
      }
      const wanted = linkedRevision(item.id);
      if (wanted !== null) showRevision(viewer, wanted, false);
      if (focus) { const p = host.querySelector('.sp-plan__status'); if (p) p.focus(); }
    }
    /** Exactly the revision asked for, from its own read; the current points are never shown in its place. */
    async function showRevision(viewer, number, focus) {
      const mine = ++reading, c = T(), valid = /^[1-9]\d{0,8}$/.test(number);
      const title = el('h6', c.revisionHeading(valid ? number : '—'), 'sp-plan__revisiontitle'); title.tabIndex = -1;
      const close = button2(c.closeRevision, () => {
        ++reading; root.history.replaceState(root.history.state, '', revisionAddress(item.id, null)); viewer.hidden = true; viewer.replaceChildren(); mark(null);
        const back = host.querySelector('a[data-revision="' + (valid ? number : '') + '"]') || host.querySelector('a[data-revision], button'); if (back) back.focus();
      });
      const mark = n => host.querySelectorAll('a[data-revision]').forEach(a => { if (a.dataset.revision === n) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      mark(number); viewer.hidden = false; viewer.replaceChildren(title, message(valid ? c.revisionLoading : c.noRevision, !valid), close);
      if (focus) title.focus();
      if (!valid) return;
      viewer.setAttribute('aria-busy', 'true');
      const result = await read(route + '/revisions/' + number);
      if (!alive || mine !== reading || !viewer.isConnected) return;
      viewer.removeAttribute('aria-busy'); const c2 = T(), data = result.data, r = data.revision;
      if (result.ok && data.available === true && r && String(r.revisionNumber) === number) {
        viewer.replaceChildren(title, el('p', data.isCurrent ? c2.isCurrent : c2.historical(data.supersededBy), 'sp-plan__historical'), el('p', c2.recordedOn(when(r.recordedAt))), ...provenance(r, c2),
          el('p', c2.asWritten, 'sp-plan__hint'), pointList(r.points || [], c2), close);
      } else if (result.ok && data.available === false) viewer.replaceChildren(title, message(whyUnavailable(data.reason, c2), false), close);
      else {
        const missing = result.status === 404 && data.code === 'REVISION_NOT_FOUND', refused = missing ? c2.noRevision : refusal(result, c2);
        viewer.replaceChildren(title, message(refused || c2.revisionFailed, true));
        if (!refused) viewer.append(button2(c2.retry, () => showRevision(viewer, number, true)));
        viewer.append(close);
      }
      if (focus) title.focus();
    }
    doc.addEventListener('safepermit:languagechange', onLang); function onLang() { if (alive && host.isConnected) draw(false); else doc.removeEventListener('safepermit:languagechange', onLang); }
    // The evidence read already said why there is no plan: say so without another request until the person asks to check again.
    if (item.structuredUnavailable && !item.planRead) { unavailable(item.structuredUnavailable, false); if (linkedRevision(item.id) !== null) root.setTimeout(() => unfold(host), 0); }
    else draw(false);
    return () => { alive = false; };
  }

  /** The role rule, the recorder account's current name (when the server sends it) and the note. The server's role label is a fixed rule, not a stored fact about the revision. */
  function provenance(revision, c) {
    const lines = [el('p', c.roleRule(revision.recordedByRole === 'Safety Officer' ? c.officer : revision.recordedByRole))];
    if (revision.recordedByName) lines.push(labelled(c.recorder, revision.recordedByName));
    if (revision.recordNote) lines.push(labelled(c.note, revision.recordNote));
    return lines;
  }

  function openDialog(item, opener, done) {
    const overlay = el('div', undefined, 'sp-plan__overlay'); const dialog = el('div', undefined, 'sp-plan__dialog');
    dialog.setAttribute('role', 'dialog'); dialog.setAttribute('aria-modal', 'true');
    const title = el('h2', undefined, 'sp-plan__title'); title.id = 'spPlanTitle'; title.tabIndex = -1; dialog.setAttribute('aria-labelledby', title.id);
    const banner = el('p', '', 'sp-plan__banner'); banner.id = 'spPlanBanner'; banner.setAttribute('role', 'alert'); banner.hidden = true; banner.tabIndex = -1;
    const disclosure = el('p', '', 'sp-plan__disclosure'); disclosure.id = 'spPlanDisclosure'; disclosure.hidden = true;
    const body = el('div', undefined, 'sp-plan__body'); const actions = el('div', undefined, 'sp-plan__actions');
    // Messages sit in the same block as the actions, in the layout (not over it), so whoever can reach Record can see them.
    const footer = el('div', undefined, 'sp-plan__footer'); footer.append(banner, disclosure, actions);
    dialog.append(title, body, footer); overlay.append(dialog); doc.body.append(overlay);
    const st = { draft: null, current: null, revision: null, busy: false, dirty: false, editing: false, rows: [], staleCurrent: null, note: null };
    const sync = () => { const text = T().confirmRecord; disclosure.textContent = text; disclosure.hidden = !st.editing || (!banner.hidden && banner.textContent === text); };
    const show = (text, ok) => { banner.textContent = text || ''; banner.hidden = !text; banner.dataset.kind = ok ? 'ok' : 'error'; sync(); };
    const reveal = () => footer.scrollIntoView({ block: 'end' });
    /** A refusal or conflict: show it beside the actions and move keyboard focus to it. Nothing is sent again. */
    const warn = text => { show(text, false); banner.focus({ preventScroll: true }); reveal(); };
    const trap = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); requestClose(); return; }
      if (e.key !== 'Tab') return;
      const f = Array.from(dialog.querySelectorAll('button:not([disabled]),input,textarea,select,[tabindex="0"]')).filter(n => n.offsetParent !== null);
      if (!f.length) { e.preventDefault(); title.focus(); return; }
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (doc.activeElement === first || doc.activeElement === title)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    const keep = e => { if (!dialog.contains(e.target)) title.focus({ preventScroll: true }); };
    // The browser leaves a half-visible control where it is after Tab; bring it fully into the scrolling area (keyboard only, so a click target never moves under the pointer).
    const follow = e => { if (e.key === 'Tab' && body.contains(doc.activeElement)) doc.activeElement.scrollIntoView({ block: 'nearest' }); };
    doc.addEventListener('keydown', trap, true); doc.addEventListener('focusin', keep); doc.addEventListener('keyup', follow, true);
    function finish() { doc.removeEventListener('keydown', trap, true); doc.removeEventListener('focusin', keep); doc.removeEventListener('keyup', follow, true); overlay.remove(); try { opener.focus({ preventScroll: true }); } catch (_) { /* opener gone */ } done(); }
    function requestClose() {
      if (st.busy) return;
      if (!st.dirty) { finish(); return; }
      const c = T(); show(c.unsaved, false); actions.replaceChildren();
      const k = el('button', c.keep, 'sp-btn sp-btn--secondary'); k.type = 'button'; k.addEventListener('click', () => { const rows = readRows(); show(''); render(rows); });
      const d = el('button', c.throwAway, 'sp-btn sp-btn--secondary'); d.type = 'button'; d.addEventListener('click', finish);
      actions.append(k, d); k.focus(); reveal();
    }
    const button = (text, onClick, disabled) => { const b = el('button', text, 'sp-btn sp-btn--secondary'); b.type = 'button'; b.disabled = !!disabled || st.busy; b.addEventListener('click', onClick); return b; };
    const readRows = () => st.rows.map(r => ({ label: r.label.value, equipmentReference: r.equipmentReference.value, locationText: r.locationText.value, energyType: r.energyType.value, energyDescription: r.energyDescription.value, isolationMethod: r.isolationMethod.value, requiredState: r.requiredState.value, lockTagReference: r.lockTagReference.value }));
    async function load(message) {
      st.editing = false; show(message || '', false); body.replaceChildren(el('p', T().loading)); actions.replaceChildren();
      let r; try { r = await call('GET', 'safety/isolations/' + encodeURIComponent(item.id) + '/structured'); } catch (_) { r = { ok: false, data: {} }; }
      if (!r.ok || !r.data.available) { show(r.ok ? T().unavailableWrite : T().failedWrite, false); body.replaceChildren(); actions.replaceChildren(button(T().retry, () => load()), button(T().close, finish)); return; }
      st.revision = r.data.currentRevision; st.draft = r.data.draft;
      st.current = st.draft ? { id: st.draft.id, version: st.draft.version, points: st.draft.points } : null; st.dirty = false; render(st.current ? st.current.points : null);
    }
    function render(points) {
      const c = T(); title.textContent = c.dialog; actions.replaceChildren(); body.replaceChildren(); st.rows = [];
      st.editing = !!st.current; sync();
      if (!st.current) {
        body.append(el('p', c.none2));
        const copyN = st.revision ? st.revision.revisionNumber : null;
        if (copyN) actions.append(button(c.copyFrom + ' ' + copyN, () => startDraft(copyN)));
        actions.append(button(copyN ? c.emptyDraft : c.startDraft, () => startDraft(null)), button(c.close, requestClose)); title.focus(); return;
      }
      body.append(el('p', c.asWritten, 'sp-plan__hint'));
      const list = el('div', undefined, 'sp-plan__rows'); body.append(list);
      const draw = () => {
        list.replaceChildren(); st.rows.forEach((row, i) => {
          const fs = el('fieldset', undefined, 'sp-plan__row'); fs.append(el('legend', c.point + ' ' + (i + 1)));
          FIELDS.forEach(([key, copyKey]) => {
            const id = 'spPlan' + i + key; const lab = el('label', c[copyKey]); lab.htmlFor = id; row[key].id = id; row[key].dataset.field = 'points[' + i + '].' + key;
            row[key].addEventListener('input', () => { st.dirty = true; row[key].removeAttribute('aria-invalid'); }); fs.append(lab, row[key]);
          });
          const tools = el('div', undefined, 'sp-plan__tools');
          tools.append(button(c.up, () => { move(i, -1); }, i === 0), button(c.down, () => { move(i, 1); }, i === st.rows.length - 1), button(c.remove, () => { st.rows.splice(i, 1); st.dirty = true; draw(); }));
          fs.append(tools); list.append(fs);
        });
      };
      const move = (i, d) => { if (i + d < 0 || i + d >= st.rows.length) return; const [r] = st.rows.splice(i, 1); st.rows.splice(i + d, 0, r); st.dirty = true; draw(); };
      const make = p => { const row = {}; FIELDS.forEach(([key,, kind]) => { const n = el(kind); if (kind === 'textarea') n.rows = 2; n.value = (p && p[key]) || ''; row[key] = n; }); return row; };
      (points && points.length ? points : []).forEach(p => st.rows.push(make(p))); draw();
      const noteLab = el('label', c.recordNote); noteLab.htmlFor = 'spPlanNote'; const note = el('textarea'); note.value = st.note ? st.note.value : ''; note.id = 'spPlanNote'; note.rows = 2; note.dataset.field = 'recordNote'; note.addEventListener('input', () => { st.dirty = true; });
      st.note = note; body.append(noteLab, note);
      const record = button(c.record, confirmRecord); record.setAttribute('aria-describedby', disclosure.id);
      actions.append(button(c.addPoint, () => { st.rows.push(make()); st.dirty = true; draw(); st.rows[st.rows.length - 1].label.focus(); }),
        button(c.save, () => save(false)), record, button(c.discard, discard), button(c.close, requestClose));
      title.focus();
    }
    function fail(r) {
      const c = T(), code = r.data && r.data.code;
      if (r.status === 400 && code === 'INVALID_REQUEST') {
        show(c.invalid, false); reveal(); let first = null;
        (r.data.fields || []).forEach(f => { const n = dialog.querySelector('[data-field="' + f.field + '"]'); if (n) { n.setAttribute('aria-invalid', 'true'); first = first || n; } });
        if (first) first.focus(); return;
      }
      if (code === 'NO_POINTS') return warn(c.needPoint);
      if (code === 'CONCURRENT_UPDATE') {
        st.staleCurrent = r.data.current || null; actions.querySelectorAll('[data-role="current"]').forEach(n => n.remove());
        if (st.staleCurrent) { const current = button(c.showCurrent, () => { st.current = { id: st.staleCurrent.id, version: st.staleCurrent.version, points: st.staleCurrent.points }; st.dirty = !!(st.note && st.note.value); show(''); render(st.current.points); }); current.dataset.role = 'current'; actions.append(current); }
        return warn(c.stale);
      }
      if (code === 'DRAFT_ALREADY_RECORDED') {
        // The typed entries and note stay on screen; only the person decides to load what was recorded.
        st.editing = false; actions.replaceChildren(button(c.showCurrent, () => { st.dirty = false; load(); }), button(c.close, requestClose)); return warn(c.alreadyRecorded);
      }
      if (code === 'DRAFT_EXISTS') { st.dirty = false; setTimeout(() => load(c.stale), 0); return; }
      if (code === 'ISOLATION_CLOSED' || code === 'PERMIT_FINISHED') return warn(c.closed);
      if (code === 'STRUCTURED_LOTO_UNAVAILABLE') return warn(c.unavailableWrite);
      if (r.status === 403) return warn(c.forbidden);
      warn(c.failedWrite);
    }
    async function guarded(work) {
      if (st.busy) return; st.busy = true; show(T().busy, true); dialog.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try { await work(); } catch (_) { warn(T().failedWrite); } finally { st.busy = false; dialog.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
    }
    const route = 'safety/isolations/' + encodeURIComponent(item.id) + '/plan/drafts';
    async function startDraft(basedOn) { await guarded(async () => { const r = await call('POST', route, { basedOnRevision: basedOn }); if (!r.ok) { fail(r); return; } st.current = { id: r.data.id, version: r.data.version, points: r.data.points }; st.dirty = false; show(''); render(st.current.points); }); }
    async function save(then) {
      let saved = false;
      await guarded(async () => {
        const r = await call('PUT', route + '/' + encodeURIComponent(st.current.id), { expectedVersion: st.current.version, points: readRows() });
        if (!r.ok) { fail(r); return; } st.current.version = r.data.version; st.dirty = false; saved = true; show(T().saved, true);
      });
      return saved;
    }
    function confirmRecord() {
      const c = T(); actions.replaceChildren(); show(c.confirmRecord, true);
      const yes = button(c.confirmYes, doRecord); yes.setAttribute('aria-describedby', banner.id);
      const no = button(c.confirmNo, () => { const rows = readRows(); show(''); render(rows); });
      // Focus goes to the harmless choice, so a repeated key press cannot record.
      actions.append(yes, no); no.focus({ preventScroll: true }); reveal();
    }
    async function doRecord() {
      if (st.dirty && !(await save())) { return; }
      await guarded(async () => {
        const r = await call('POST', route + '/' + encodeURIComponent(st.current.id) + '/record', { expectedVersion: st.current.version, recordNote: st.note ? st.note.value : null });
        if (!r.ok) { fail(r); return; } st.dirty = false; finish();
      });
    }
    async function discard() { await guarded(async () => { const r = await call('DELETE', route + '/' + encodeURIComponent(st.current.id) + '?expectedVersion=' + st.current.version); if (!r.ok) { fail(r); return; } st.current = null; st.note = null; st.dirty = false; show(T().discarded, true); render(null); }); }
    load();
  }

  root.SafePermitStructuredPlan = { mount };
})(window);
