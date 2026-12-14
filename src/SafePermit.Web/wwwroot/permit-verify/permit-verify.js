(function () {
  'use strict';
  const params = new URLSearchParams(location.search);
  // Server mode: the scan is checked by the server (signature and live status); the page shows only what the server answers.
  if (/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || '')) {
    const idEl = document.getElementById('id'), box = document.getElementById('demo-details');
    const token = params.get('t') || '';
    idEl.textContent = '…';
    const warn = document.querySelector('.warn'); if (warn) warn.remove();
    [...document.querySelectorAll('main > p')].filter(p => /production QR verification endpoint/.test(p.textContent)).forEach(p => p.remove());
    const say = (tag, text, cls) => { const n = document.createElement(tag); n.textContent = text; if (cls) n.className = cls; return n; };
    let result = null, failure = null;
    function renderFailure(){
      if(!failure)return;
      idEl.textContent=failure==='invalid'?pick('Not verified','غير متحقق'):pick('Unavailable','غير متاح');
      box.replaceChildren(say('p',failure==='invalid'?pick('This code is not a genuine SafePermit permit code, or the permit no longer exists. Do not rely on it.','الرمز غير صالح أو التصريح لم يعد موجودًا. لا تعتمد عليه.'):pick('The permit could not be checked. Do not start or continue work on the strength of this page.','تعذّر التحقق من التصريح. لا تبدأ العمل أو تواصله اعتمادًا على هذه الصفحة.')));
    }
    const pick = (en, ar) => document.documentElement.lang === 'ar' ? ar : en;
    function renderResult(v) {
      const authorized = v.authorized === true && v.status === 'ACTIVE';
      const status = window.SafePermitStatusDisplay.label(v.status);
      const when = s => Number.isFinite(Date.parse(s)) ? new Date(s).toLocaleString(document.documentElement.lang === 'ar' ? 'ar-JO' : 'en-GB') : '—';
      idEl.textContent = v.permitNumber;
      const rows = [
        [pick('Result', 'النتيجة'), authorized ? pick('AUTHORIZED — the permit is Active within its time window', 'مصرّح — التصريح نشط ضمن وقته المحدد') : pick('NOT AUTHORIZED — permit status is ', 'غير مصرّح — حالة التصريح ') + status + (v.status === 'ACTIVE' ? pick(' but outside its time window', ' لكن خارج وقته المحدد') : '')],
        [pick('Status', 'الحالة'), status], [pick('Valid from', 'صالح من'), when(v.validFrom)], [pick('Valid until', 'صالح حتى'), when(v.validUntil)],
        [pick('Work type', 'نوع العمل'), v.workType], [pick('Location', 'الموقع'), v.site + ' · ' + v.area], [pick('Checked at', 'وقت التحقق'), when(v.checkedAt)],
      ];
      box.replaceChildren(say('h2', authorized ? pick('Verified by the server', 'تم التحقق من الخادم') : pick('Verified by the server — not authorized', 'تم التحقق من الخادم — غير مصرّح بالعمل')));
      for (const [key, value] of rows) { const p = document.createElement('p'); p.append(say('b', key + ': '), document.createTextNode(String(value))); box.append(p); }
      box.append(say('p', pick('This is the permit standing at the time shown. Check that it matches the permit and the work in front of you.', 'هذه حالة التصريح في الوقت الموضّح. تحقّق من مطابقتها للتصريح والعمل أمامك.')));
    }
    document.addEventListener('safepermit:languagechange', () => { if (result) renderResult(result); else renderFailure(); });
    (async () => {
      try {
        const response = await fetch(new URL('../api/verify/permit?t=' + encodeURIComponent(token), location.href), { credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' } });
        if (response.status === 404 || !token) { failure='invalid';renderFailure();return; }
        if (!response.ok) throw new Error(String(response.status));
        result = await response.json();
        if (result.verified !== true || typeof result.permitNumber !== 'string') throw new Error('Invalid verification response');
        renderResult(result);
      } catch (_) { result=null;failure='unavailable';renderFailure(); }
    })();
    return;
  }
  const id = String(params.get('id') || '').trim().toUpperCase();
  const idEl = document.getElementById('id');
  const details = document.getElementById('demo-details');
  // Local harness only: the page's own text is mode-neutral; this mode adds the browser-demo wording that is true for it.
  const warnTitle = typeof document.querySelector === 'function' ? document.querySelector('.warn strong') : null;
  if (warnTitle) warnTitle.textContent = 'DEMO · UNVERIFIED';
  if (details && typeof details.before === 'function') {
    const production = document.createElement('p'); production.textContent = 'A production QR verification endpoint must authenticate the source and retrieve current permit status from a trusted backend.';
    details.before(production);
  }
  idEl.textContent =/^PTW-[A-Z0-9-]{1,24}$/.test(id) ? id : 'Invalid permit ID';
  if (!/^PTW-[A-Z0-9-]{1,24}$/.test(id)) return;
  function parse(key, fallback) {
    try { const value = JSON.parse(localStorage.getItem(key)); return value == null ? fallback : value; }
    catch (_) { return fallback; }
  }
  // Reuse the canonical adapter so records receive
  // the same metadata hydration as Admin Review. Never invent unknown permits.
  const records = window.SafePermitData && typeof window.SafePermitData.readKnownPermits === 'function'
    ? window.SafePermitData.readKnownPermits() : [];
  const record = records.find(p => p && String(p.id).toUpperCase() === id);
  const states = parse('safePermitAdminLifecycle', {});
  const override = states && typeof states === 'object' && !Array.isArray(states) ? states[id] : null;
  const fixture = null;
  if (!record && !fixture) {
    details.textContent = 'No permit record is available in this browser demo. A QR reference alone does not establish permit existence or validity.';
    return;
  }
  const info = record?.basicInfo || {};
  const canonical = window.SafePermitData?.getPermit(id);
  const status = canonical?.status || (record?.status === 'Stopped' ? 'Stopped' : (override?.status || record?.status || fixture?.status || 'Unknown'));
  // Never conflate a lifecycle field with an authorization decision.
  const fixtureExpiry = {};
  const end = info.endDate && info.endTime ? info.endDate+'T'+info.endTime :
    (info.endDate || info.endTime ? '' : (record?.end || record?.endDateTime || fixtureExpiry[id] || ''));
  const validFormat = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:?\d{2})?$/.test(end);
  const parts = validFormat ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(end) : null;
  const [year,month,day,hour,minute,second] = parts ?
    [+parts[1],+parts[2],+parts[3],+parts[4],+parts[5],+(parts[6]||0)] : [0,0,0,0,0,0];
  const calendar = new Date(Date.UTC(year,month-1,day));
  const validCalendar = !!parts && calendar.getUTCFullYear()===year &&
    calendar.getUTCMonth()===month-1 && calendar.getUTCDate()===day &&
    hour<24 && minute<60 && second<60;
  const expiry = validCalendar ? Date.parse(end) : NaN;
  const hasFutureExpiry = Number.isFinite(expiry) && expiry>Date.now();
  const effective = status !== 'Active' ? 'NOT AUTHORIZED — permit is '+status :
    !hasFutureExpiry ? 'NOT AUTHORIZED — expired or unverifiable expiration' :
    'UNVERIFIED — Active is only a locally stored demo status';
  const rows = [
    ['Stored demo lifecycle status', status],
    ['Effective demo validity', effective],
    ['Recorded end', end || 'Missing / unverifiable'],
    ['Work', info.workTitle || record?.workTitle || record?.permitType || fixture?.type || 'Not recorded'],
    ['Worker', info.workerName || record?.workerName || record?.worker || fixture?.worker || 'Not recorded'],
    ['Location', [info.site,info.area].filter(Boolean).join(' · ') || record?.location || record?.site || fixture?.site || 'Not recorded'],
    ['Source', record ? 'Browser-stored demo permit' : 'Bundled demo fixture']
  ];
  const heading=document.createElement('h2');heading.textContent='Local demo snapshot (UNVERIFIED)';details.append(heading);
  for(const [key,value] of rows){const line=document.createElement('p');const label=document.createElement('b');label.textContent=key+': ';line.append(label,document.createTextNode(String(value)));details.append(line);}
  const caveat=document.createElement('p');caveat.textContent='This is a browser-local snapshot, not a live authorization check. Another device may show different or no demo data. NEVER use this page to authorize work.';details.append(caveat);
})();
