/* SIMOPS advisory notices (Plan 62, durable M2) for the Safety notifications page.
 * The list is the caller's own notices stored on the server by a background pass; "read" is stored per recipient on the server, never in the browser.
 * When stored notices are not installed or switched off, the page says so and shows a live check that is labelled as not saved (no read marks, no "new"): it never presents browser polling as durable.
 * Advisory only: nothing here creates, resolves or decides anything, and a pair that is no longer listed is never described as safe. The Arabic wording is NOT independently reviewed. */
(function () {
  'use strict';
  const root = window, doc = document;
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(doc.cookie || '');
  const host = doc.getElementById('simops-notices');
  if (!serverMode || !host || !root.SafePermitServerApi) return;

  const CHECK_EVERY_MS = 30 * 1000;
  const TEXT = {
    en: {
      title: 'SIMOPS advisory notices',
      help: 'Live permits in the same work area with overlapping planned schedules. Advisory only: a Safety Officer decides in the SIMOPS review; this page blocks nothing and approves nothing.',
      none: 'No potential overlap found in the evaluated data. This is not a safety clearance.',
      incomplete: 'Some permit data is incomplete, so the check may be unreliable.',
      limited: 'Coverage is limited: other overlaps may exist that are not listed here.',
      count: n => n === 1 ? '1 potential overlap needs human coordination' : n + ' potential overlaps need human coordination',
      isNew: 'New', read: 'Read', markRead: 'Mark as read', markAll: 'Mark all as read', baseline: 'Existing when notices were activated',
      why: 'Why: both permits are live in the same work area and their planned schedules overlap.',
      overlap: 'Overlap', review: 'Review the current advisory', retry: 'Retry', loading: 'Loading your notices…',
      evaluated: 'Last evaluated', errDown: 'Your notices could not be read. Nothing is shown. Try again.', errNetwork: 'The server could not be reached. Nothing is shown.',
      errSession: 'Your session ended. Sign in again.', errMark: 'Could not mark it as read. Try again.',
      history: 'Earlier notices', historyNone: 'No earlier notices.',
      changed: 'One of the two permits changed; the current pair has its own notice.', ended: 'No longer listed as overlapping. This does not mean the work is safe.',
      current: 'Notices are up to date with the last background check.',
      pending: 'Permit data changed and is being checked again. This list may be out of date for a moment.',
      unavailable: 'The background check is not running, so this list may be out of date. Tell your administrator.',
      failing: 'The last background check failed and will be retried. This list may be out of date.',
      notActivated: 'The background check has not run yet. No notices are stored.',
      notInstalled: 'Stored notices are not installed on this server. The list below is a live check that is not saved: nothing is remembered or announced.',
      switchedOff: 'Stored notices are switched off on this server. The list below is a live check that is not saved: nothing is remembered or announced.',
      liveHeading: 'Live check (not saved)'
    },
    ar: {
      title: 'إشعارات SIMOPS الاستشارية',
      help: 'تصاريح حيّة في منطقة العمل نفسها تتداخل جداولها المخطط لها. استشاري فقط: يقرر مسؤول السلامة في مراجعة SIMOPS؛ هذه الصفحة لا تمنع ولا تعتمد شيئًا.',
      none: 'لم يُعثر على تداخل محتمل ضمن البيانات المقيَّمة. هذه ليست إجازة سلامة.',
      incomplete: 'بعض بيانات التصاريح غير مكتملة، فقد يكون الفحص غير موثوق.',
      limited: 'التغطية محدودة: قد توجد تداخلات أخرى غير مدرجة هنا.',
      count: n => n === 1 ? 'تداخل محتمل واحد يحتاج إلى تنسيق بشري' : n + ' تداخلات محتملة تحتاج إلى تنسيق بشري',
      isNew: 'جديد', read: 'مقروء', markRead: 'وضع علامة مقروء', markAll: 'وضع علامة مقروء على الكل', baseline: 'قائم عند تفعيل الإشعارات',
      why: 'السبب: كلا التصريحين حيّ في منطقة العمل نفسها، وتتداخل جداولهما المخطط لها.',
      overlap: 'التداخل', review: 'راجع التقييم الاستشاري الحالي', retry: 'إعادة المحاولة', loading: 'جارٍ تحميل إشعاراتك…',
      evaluated: 'آخر تقييم', errDown: 'تعذّرت قراءة إشعاراتك. لا يُعرض شيء. حاول مرة أخرى.', errNetwork: 'تعذّر الوصول إلى الخادم. لا يُعرض شيء.',
      errSession: 'انتهت جلستك. سجّل الدخول من جديد.', errMark: 'تعذّر وضع علامة مقروء. حاول مرة أخرى.',
      history: 'إشعارات سابقة', historyNone: 'لا توجد إشعارات سابقة.',
      changed: 'تغيّر أحد التصريحين؛ وللزوج الحالي إشعاره الخاص.', ended: 'لم يعد مدرجًا كتداخل. هذا لا يعني أن العمل آمن.',
      current: 'الإشعارات محدّثة حتى آخر فحص في الخلفية.',
      pending: 'تغيّرت بيانات التصاريح وتجري إعادة فحصها. قد تكون هذه القائمة قديمة للحظات.',
      unavailable: 'فحص الخلفية لا يعمل، لذا قد تكون هذه القائمة قديمة. أبلغ المسؤول.',
      failing: 'فشل آخر فحص في الخلفية وستُعاد المحاولة. قد تكون هذه القائمة قديمة.',
      notActivated: 'لم يعمل فحص الخلفية بعد. لا توجد إشعارات محفوظة.',
      notInstalled: 'الإشعارات المحفوظة غير مثبّتة على هذا الخادم. القائمة أدناه فحص حيّ غير محفوظ: لا يُتذكّر شيء ولا يُعلَن عنه.',
      switchedOff: 'الإشعارات المحفوظة متوقفة على هذا الخادم. القائمة أدناه فحص حيّ غير محفوظ: لا يُتذكّر شيء ولا يُعلَن عنه.',
      liveHeading: 'فحص حيّ (غير محفوظ)'
    }
  };
  const lang = () => (root.SafePermitI18n && root.SafePermitI18n.getLanguage && root.SafePermitI18n.getLanguage()) === 'ar' || doc.documentElement.lang === 'ar' ? 'ar' : 'en';
  const T = () => TEXT[lang()];

  let state = { phase: 'loading' };      // loading | ok | live | error | hidden
  let seq = 0, checking = false, markError = null, lastSignature = '';
  const el = (tag, cls, text) => { const n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  function fmt(iso) {
    try { return new Intl.DateTimeFormat(lang() === 'ar' ? 'ar' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z')); }
    catch (_) { return iso; }
  }
  const BANNER = { CURRENT: 'current', PENDING: 'pending', UNAVAILABLE: 'unavailable', FAILING: 'failing', NOT_ACTIVATED: 'notActivated', SCHEMA_MISSING: 'notInstalled', DISABLED: 'switchedOff' };

  function permitLine(n) {
    const a = n.permitA, b = n.permitB;
    return (a ? a.permitNumber : '—') + ' ↔ ' + (b ? b.permitNumber : '—');
  }
  function item(n, past) {
    const t = T(), unread = !past && n.unread;
    const li = el('li', 'sp-notice' + (unread ? ' is-new' : ''));
    li.dataset.id = n.id; li.dataset.pair = n.pairFingerprint;
    const head = el('p', 'sp-notice__head');
    head.append(el('strong', '', permitLine(n)));
    if (!past) head.append(el('span', 'sp-notice__badge' + (unread ? ' is-new' : ''), unread ? t.isNew : n.origin === 'BASELINE' ? t.baseline : t.read));
    li.append(head);
    const site = n.permitA ? n.permitA.site + ' · ' + n.permitA.workArea + ' — ' : '';
    li.append(el('p', 'sp-notice__meta', site + t.overlap + ': ' + fmt(n.overlapStart) + ' → ' + fmt(n.overlapEnd)));
    if (past) li.append(el('p', 'sp-notice__meta', n.supersededReason === 'CHANGED' ? t.changed : t.ended));
    else li.append(el('p', 'sp-notice__meta', t.why));
    if (!past) {
      const actions = el('p', 'sp-notice__actions');
      const link = el('a', 'sp-notice__link', t.review); link.href = '../risk-command-center/#conflicts';
      actions.append(link);
      if (unread) {
        const b = el('button', 'sp-notice__button', t.markRead); b.type = 'button';
        b.addEventListener('click', () => markRead(n.id));
        actions.append(b);
      }
      li.append(actions);
    }
    return li;
  }
  function pairItem(p) {
    const t = T(), li = el('li', 'sp-notice');
    const head = el('p', 'sp-notice__head'); head.append(el('strong', '', p.permitA.permitNumber + ' ↔ ' + p.permitB.permitNumber)); li.append(head);
    li.append(el('p', 'sp-notice__meta', p.permitA.site + ' · ' + p.permitA.workArea + ' — ' + t.overlap + ': ' + fmt(p.overlap.start) + ' → ' + fmt(p.overlap.end)));
    li.append(el('p', 'sp-notice__meta', t.why));
    const link = el('a', 'sp-notice__link', t.review); link.href = '../risk-command-center/#conflicts';
    const actions = el('p', 'sp-notice__actions'); actions.append(link); li.append(actions);
    return li;
  }

  function render() {
    const t = T();
    host.replaceChildren();
    host.hidden = state.phase === 'hidden';
    host.setAttribute('aria-busy', state.phase === 'loading' ? 'true' : 'false');
    if (state.phase === 'hidden') return;
    host.append(el('h2', 'sp-notice__title', t.title), el('p', 'sp-notice__help', t.help));
    const status = el('div', 'sp-notice__status'); status.setAttribute('aria-live', 'polite');
    if (state.phase === 'loading') status.append(el('p', 'sp-notice__meta', t.loading));
    else if (state.phase === 'error') {
      const p = el('p', 'sp-notice__error', state.error.status === 401 ? t.errSession : state.error.status == null ? t.errNetwork : t.errDown); p.setAttribute('role', 'alert');
      const b = el('button', 'sp-notice__button', t.retry); b.type = 'button'; b.id = 'simops-notices-retry'; b.addEventListener('click', () => load());
      status.append(p, b);
    } else if (state.phase === 'live') {
      const code = state.list.status.code;
      const banner = el('p', 'sp-notice__warn', t[BANNER[code]]); banner.dataset.status = code; status.append(banner);
      status.append(el('h3', 'sp-notice__subtitle', t.liveHeading));
      const r = state.live;
      if (r.pairs.length) { status.append(el('p', 'sp-notice__count', t.count(r.pairs.length))); const ul = el('ul', 'sp-notice__list'); r.pairs.forEach(p => ul.append(pairItem(p))); status.append(ul); }
      else status.append(el('p', 'sp-notice__meta', t.none));
      status.append(el('p', 'sp-notice__meta', t.evaluated + ': ' + fmt(r.evaluatedAt)));
    } else {
      const list = state.list, s = list.status;
      const banner = el('p', s.code === 'CURRENT' ? 'sp-notice__meta' : 'sp-notice__warn', t[BANNER[s.code]]); banner.dataset.status = s.code; status.append(banner);
      if (list.notices.length) {
        status.append(el('p', 'sp-notice__count', t.count(list.notices.length) + (list.unread ? ' · ' + list.unread + ' ' + t.isNew : '')));
        const ul = el('ul', 'sp-notice__list'); list.notices.forEach(n => ul.append(item(n, false))); status.append(ul);
        if (list.unread > 1) { const all = el('button', 'sp-notice__button', t.markAll); all.type = 'button'; all.id = 'simops-notices-all'; all.addEventListener('click', markAll); status.append(all); }
      } else if (s.code !== 'NOT_ACTIVATED') status.append(el('p', 'sp-notice__meta', t.none));
      if (markError) { const e = el('p', 'sp-notice__error', t.errMark); e.setAttribute('role', 'alert'); status.append(e); }
      if (s.limited) status.append(el('p', 'sp-notice__warn', t.limited));
      if (s.evaluatedAt) status.append(el('p', 'sp-notice__meta', t.evaluated + ': ' + fmt(s.evaluatedAt)));
      if (list.history && list.history.length) {
        const d = el('details', 'sp-notice__history'); d.append(el('summary', '', t.history));
        const ul = el('ul', 'sp-notice__list'); list.history.forEach(n => ul.append(item(n, true))); d.append(ul); status.append(d);
      }
    }
    host.append(status);
  }

  async function load(silent, background) {
    const opts = background ? { background: true } : undefined;
    const mine = ++seq;
    if (!silent && state.phase !== 'ok' && state.phase !== 'live') { state = { phase: 'loading' }; render(); }
    try {
      const list = await root.SafePermitServerApi.call('GET', 'safety/simops/notices?history=true', undefined, opts);
      if (mine !== seq) return;                       // an older answer never replaces a newer one
      let next;
      if (list.status.durable) next = { phase: 'ok', list };
      else {
        const live = await root.SafePermitServerApi.call('GET', 'safety/simops/advisory', undefined, opts);
        if (mine !== seq) return;
        next = { phase: 'live', list, live };
      }
      const signature = JSON.stringify(next);
      if (silent && signature === lastSignature) return;   // nothing changed: keep what is on screen (and the reader's focus)
      lastSignature = signature; state = next; markError = null;
    } catch (error) {
      if (mine !== seq) return;
      if (silent && state.phase !== 'error') return;       // a failed background refresh keeps the last list; its evaluated time stays visible
      state = error && error.status === 403 ? { phase: 'hidden' } : { phase: 'error', error }; lastSignature = '';
    }
    render();
  }

  async function markRead(id) {
    try { await root.SafePermitServerApi.call('POST', 'safety/simops/notices/' + encodeURIComponent(id) + '/read', {}); markError = null; }
    catch (_) { markError = true; render(); return; }
    await load(true);
  }
  async function markAll() {
    try { await root.SafePermitServerApi.call('POST', 'safety/simops/notices/read-all', {}); markError = null; }
    catch (_) { markError = true; render(); return; }
    await load(true);
  }

  async function check() {
    if (doc.hidden || checking || state.phase === 'loading') return;
    checking = true;
    try { await load(true, true); } finally { checking = false; }   // a background check: it never extends the session
  }

  doc.addEventListener('safepermit:languagechange', render);
  doc.addEventListener('visibilitychange', () => { if (!doc.hidden) check(); });
  const timer = root.setInterval(check, CHECK_EVERY_MS);
  root.addEventListener('pagehide', () => root.clearInterval(timer));
  render(); load();
  root.SafePermitSimopsNotices = Object.freeze({ refresh: load, checkNow: check, state: () => state.phase });
})();
