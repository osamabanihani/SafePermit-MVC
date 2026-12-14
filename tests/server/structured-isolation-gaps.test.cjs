/* M3-b1 user-facing gaps: why the structured plan is unavailable (switched off / not installed / unreadable), and opening earlier recorded revisions.
   Real hosts on throwaway SQL databases, real browser with emulated viewports. Failures are injected in the page's fetch; nothing existing is migrated or removed.
   Set SP_SHOTS_DIR to keep a screenshot of each checked screen. Arabic text here is unreviewed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const on = { Safety__StructuredIsolation__Enabled: 'true' };
const WIDTHS = [[1440, 900], [768, 1024], [390, 740], [320, 568]];
const LOOKS = [['en', 'light'], ['ar', 'dark'], ['en', 'dark'], ['ar', 'light']];
const WORDS = { label: 'Approved', equipmentReference: 'Pending', locationText: 'Closed', energyType: 'Electrical', energyDescription: 'Closed', isolationMethod: 'Active', requiredState: 'Verified', lockTagReference: 'Rejected' };
const FIRST = ['Approved', 'Pending', 'Closed', 'Electrical', 'Closed', 'Active', 'Verified', 'Rejected'];
const TEXT = {
  en: { off: 'switched off on this installation', missing: 'not installed on this installation', unchanged: 'The legacy isolation record is unchanged', check: 'Check again', failed: 'could not be read', retry: 'Retry', loading: 'Reading the structured plan', noAccess: 'not available to your account', signedOut: 'Your session has ended',
    none: 'No structured plan recorded', view: 'View revision 1', heading: 'Recorded revision 1', historical: 'Historical record, read-only. Revision 2 replaced it', close: 'Close revision', noRevision: 'no recorded revision with this number', revFailed: 'This revision could not be read', revLoading: 'Reading the revision', note: 'Record note: ' },
  ar: { off: 'متوقفة في هذا التثبيت', missing: 'غير مثبَّتة في هذا التثبيت', unchanged: 'سجل العزل التاريخي لم يتغيّر', check: 'تحقّق مجددًا', failed: 'تعذّرت قراءة الخطة', retry: 'إعادة المحاولة', loading: 'قراءة الخطة', noAccess: 'غير متاحة لحسابك', signedOut: 'انتهت جلستك',
    none: 'لا توجد خطة منظّمة مسجّلة', view: 'عرض النسخة 1', heading: 'النسخة المسجَّلة 1', historical: 'سجل تاريخي للقراءة فقط. حلّت محلها النسخة 2', close: 'إغلاق النسخة', noRevision: 'لا توجد نسخة مسجَّلة بهذا الرقم', revFailed: 'تعذّرت قراءة هذه النسخة', revLoading: 'جارٍ قراءة النسخة', note: 'ملاحظة التسجيل: ' },
};
// Answers chosen requests with a failure, a refusal or a delay, and counts them. Controlled per page through sessionStorage.
const FAULTS = `(() => { const real = window.fetch; window.fetch = async function (u, o) { let f = null; try { f = JSON.parse(sessionStorage.getItem('spFault')); } catch (_) {}
  if (f && new RegExp(f.match).test(String(u && u.url || u)) && (!f.method || (o && o.method) === f.method)) { sessionStorage.setItem('spHits', String(Number(sessionStorage.getItem('spHits') || 0) + 1));
    if (f.delay) await new Promise(r => setTimeout(r, f.delay)); if (f.status === 0) throw new TypeError('offline'); if (f.status) return new Response(JSON.stringify(f.body || {}), { status: f.status, headers: { 'Content-Type': 'application/json' } }); }
  return real.apply(this, arguments); }; })();`;

async function kit(ui) {
  const { b, people, sessions, delay } = ui;
  await b.command('Page.addScriptToEvaluateOnNewDocument', { source: FAULTS });
  const made = await ui.permit('APPROVED'); const id = made.permit.id, number = made.permit.permitNumber;
  const type = (await sessions.admin.get('/api/permit-types')).find(x => x.id === made.permit.permitTypeId);
  await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
  const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'Gap pump isolation', location: 'Pump room 4', energyAndControlDetails: 'Electrical supply locked at panel 4 (synthetic test text)' });
  const api = `/api/safety/isolations/${iso.id}`;
  const k = {
    id, number, iso: iso.id, api,
    fault: f => b.eval(v => { sessionStorage.setItem('spHits', '0'); if (v) sessionStorage.setItem('spFault', JSON.stringify(v)); else sessionStorage.removeItem('spFault'); return true; }, f || null),
    hits: () => b.eval(() => Number(sessionStorage.getItem('spHits') || 0)),
    size: async (width, height) => { await b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 }); await delay(250); },
    evidence: async () => { await b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence'); await b.eval(() => { document.querySelector('[data-evidence-kind="isolations"]').open = true; }); await delay(300); },
    async open(role, query = '') { await b.signIn(people[role]); await b.goto('/' + role + '/permit-details/?id=' + number + query); await ui.desktop(); await k.evidence(); await ui.language('en'); await ui.theme('light'); await delay(300); await k.evidence(); },
    async look(lang, theme) { await ui.language(lang); await ui.theme(theme); await delay(350); await k.evidence(); await delay(600); },
    plan: () => b.eval(() => document.querySelector('.sp-plan')?.textContent || ''),
    revision: () => b.eval(() => { const v = document.querySelector('.sp-plan__revision'); return !v || v.hidden ? null : { title: v.querySelector('h6').textContent, text: v.textContent, values: [...v.querySelectorAll('.sp-plan__points li:first-child dd')].map(n => n.textContent), editable: v.querySelectorAll('input,textarea,select,[contenteditable]').length, buttons: [...v.querySelectorAll('button')].map(n => n.textContent) }; }),
    waitPlan: text => b.until(t => document.querySelector('.sp-plan')?.textContent.includes(t), 'plan shows ' + text, text),
    waitRevision: text => b.until(t => { const v = document.querySelector('.sp-plan__revision'); return v && !v.hidden && v.getAttribute('aria-busy') !== 'true' && v.textContent.includes(t); }, 'revision shows ' + text, text),
    async key(name, code) { const base = { key: name, code: name, windowsVirtualKeyCode: code }; await b.command('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(name === 'Enter' ? { text: '\r' } : {}) }); await b.command('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await delay(200); },
    focusText: () => b.eval(() => document.activeElement?.textContent.trim().slice(0, 200)),
    focusOn: (selector, text) => b.eval(a => { const n = [...document.querySelectorAll(a.s)].find(x => !a.t || x.textContent.trim() === a.t); if (!n) throw Error('missing ' + a.s + ' ' + a.t); n.focus(); return true; }, { s: selector, t: text }),
    /** No sideways page scrolling, and nothing inside the plan block sticks out of the viewport. */
    async fits(label, selector = '.sp-plan') {
      const bad = await b.eval(s => { const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth; const out = [...document.querySelectorAll(s + ', ' + s + ' *')].filter(n => { const r = n.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > document.documentElement.clientWidth + 1); }).map(n => n.tagName + ' ' + n.textContent.slice(0, 30)); return { wide: Math.max(0, wide), out: out.slice(0, 3) }; }, selector);
      assert.deepEqual(bad, { wide: 0, out: [] }, label);
    },
    async shot(name, selector = '.sp-plan') {
      if (!process.env.SP_SHOTS_DIR) return;
      await b.eval(s => document.querySelector(s)?.scrollIntoView({ block: 'start' }), selector); await delay(400);
      const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(process.env.SP_SHOTS_DIR, { recursive: true }); fs.writeFileSync(path.join(process.env.SP_SHOTS_DIR, name + '.png'), Buffer.from(r.data, 'base64'));
    },
  };
  return k;
}

for (const [name, port, options, reason, key] of [
  ['switched off', 5413, {}, 'DISABLED', 'off'],
  ['not installed (database one migration behind)', 5414, { env: on, migrateTo: '20261201113604_AddSimopsAdvisoryNotices' }, 'SCHEMA_MISSING', 'missing'],
]) {
  test(`M3-b1 availability: ${name} - authorised viewers are told, others keep the LEGACY panel, check/failure/retry work and LEGACY actions are unaffected`, { timeout: 900000 }, async t => {
    const ui = await serverUi({ port, ...options });
    const { b, sessions, delay } = ui;
    try {
      const k = await kit(ui);
      await t.test('API: only the site Safety Officer and administrators learn the reason', async () => {
        for (const role of ['safety', 'admin']) assert.deepEqual(await sessions[role].get(k.api + '/structured'), { available: false, reason }, role);
        for (const role of ['worker', 'supervisor']) assert.deepEqual(await sessions[role].get(k.api + '/structured'), { available: false }, role);
        const stranger = await sessions.other.raw('GET', k.api + '/structured');
        assert.equal(stranger.status, 404); assert.doesNotMatch(JSON.stringify(stranger.data), new RegExp(reason));
      });
      await t.test('worker and supervisor: no structured block at all, in either language', async () => {
        for (const role of ['worker', 'supervisor']) {
          await k.open(role);
          for (const lang of ['en', 'ar']) { await k.look(lang, 'light'); assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan').length), 0, role + ' ' + lang); assert.match(await b.eval(() => document.querySelector('[data-evidence-kind="isolations"]').textContent), /Electrical supply locked at panel 4/); }
        }
      });
      await t.test('safety officer: accurate message at every width, language and theme, distinct from an empty plan', async () => {
        await k.open('safety');
        for (const [width, height] of WIDTHS) for (const [lang, theme] of LOOKS) {
          await k.size(width, height); await k.look(lang, theme); const w = TEXT[lang]; await k.waitPlan(w[key]);
          const text = await k.plan();
          assert.ok(text.includes(w.unchanged), text); assert.ok(!text.includes(w.none), 'not presented as an empty plan');
          assert.doesNotMatch(text, /isolation_plan|__EFMigrations|MIGRATION|DISABLED|SCHEMA|Safety:/, 'no infrastructure detail');
          assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan input, .sp-plan textarea, .sp-plan a').length), 0);
          await k.fits(`${name} ${width} ${lang} ${theme}`); await k.shot(`${key}-${width}-${lang}-${theme}`);
        }
      });
      await t.test('check again from the keyboard: loading, then failure, retry and refusal, with focus kept on the message', async () => {
        await k.size(390, 740); await k.look('en', 'light'); const w = TEXT.en;
        await k.fault({ match: 'structured$', delay: 1500, status: 0 });
        await k.focusOn('.sp-plan button', w.check); await k.key('Enter', 13);
        assert.match(await k.focusText(), new RegExp(w.loading)); await k.shot(key + '-loading');
        await k.waitPlan(w.failed); assert.match(await k.focusText(), new RegExp(w.failed)); await k.shot(key + '-failed');
        await delay(1200); assert.equal(await k.hits(), 1, 'no automatic retry');
        await k.fault({ match: 'structured$', status: 403 }); await k.focusOn('.sp-plan button', w.retry); await k.key('Enter', 13);
        await k.waitPlan(w.noAccess); assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan button').length), 0, 'a refusal offers no retry'); await k.shot(key + '-refused');
        await k.evidence(); await b.goto('/safety/permit-details/?id=' + k.number); await k.evidence(); await k.fault({ match: 'structured$', status: 401 });
        await k.focusOn('.sp-plan button', w.check); await k.key('Enter', 13); await k.waitPlan(w.signedOut);
        await k.fault(null); await b.goto('/safety/permit-details/?id=' + k.number); await k.evidence(); await k.focusOn('.sp-plan button', w.check); await k.key('Enter', 13); await k.waitPlan(w[key]);
        assert.match(await k.focusText(), new RegExp(w[key]));
        await k.look('ar', 'dark'); assert.ok((await k.plan()).includes(TEXT.ar[key]), 'language switch after a check');
      });
      await t.test('a link to a revision shows the reason and no revision content', async () => {
        await b.goto(`/safety/permit-details/?id=${k.number}&planIsolation=${k.iso}&planRevision=1`); await k.evidence(); await k.look('en', 'light');
        await b.until(() => document.querySelector('[data-evidence-kind="isolations"]').open, 'section opened'); await k.waitPlan(TEXT.en[key]); assert.equal(await k.revision(), null);
      });
      await t.test('LEGACY verify and release still work', async () => {
        const verified = await sessions.safety.call('POST', k.api + '/verify', { evidence: 'Zero energy confirmed with tester', expectedVersion: 1 });
        const released = await sessions.safety.call('POST', k.api + '/release', { evidence: 'Locks removed and area handed back', expectedVersion: verified.version });
        assert.deepEqual([verified.status, released.status], ['VERIFIED', 'CLOSED']);
      });
      assert.deepEqual(b.errors, []); await ui.expectNoCspViolation(name);
    } finally { await ui.stop(); }
  });
}

test('M3-b1 history: empty state, earlier recorded revisions read exactly and read-only, links, reload, language, keyboard, failures and retained input', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5415, env: on });
  const { b, sessions, people, delay } = ui;
  try {
    const k = await kit(ui);
    const record = async (basedOnRevision, points, recordNote) => {
      const d = await sessions.safety.call('POST', k.api + '/plan/drafts', { basedOnRevision });
      const s = await sessions.safety.call('PUT', `${k.api}/plan/drafts/${d.id}`, { expectedVersion: d.version, points });
      await sessions.safety.call('POST', `${k.api}/plan/drafts/${d.id}/record`, { expectedVersion: s.version, recordNote });
    };
    await t.test('an empty plan list says so, for every width and look, and is not an availability message', async () => {
      await k.open('safety');
      for (const [i, [width, height]] of WIDTHS.entries()) {
        const [lang, theme] = LOOKS[i]; await k.size(width, height); await k.look(lang, theme); await k.waitPlan(TEXT[lang].none);
        const text = await k.plan(); assert.ok(!text.includes(TEXT[lang].off) && !text.includes(TEXT[lang].missing));
        assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan a').length), 0); await k.fits('empty ' + width); await k.shot(`empty-${width}-${lang}-${theme}`);
      }
    });
    await record(null, [WORDS, { ...WORDS, label: 'Second point of the first plan' }], 'Approved');
    await record(1, [{ ...WORDS, label: 'Replacement point', requiredState: 'Racked out' }], 'Second plan note');
    const draft = await sessions.safety.call('POST', k.api + '/plan/drafts', { basedOnRevision: 2 });
    await sessions.safety.call('PUT', `${k.api}/plan/drafts/${draft.id}`, { expectedVersion: draft.version, points: [{ ...WORDS, label: 'Unrecorded draft point' }] });

    await t.test('worker: opens revision 1 from the keyboard; exact stored words, no later or draft points, no names, read-only; focus returns on close', async () => {
      await k.open('worker'); await k.waitPlan('Replacement point');
      assert.equal(await k.revision(), null, 'nothing historical is shown until asked');
      await k.focusOn('.sp-plan__history a', TEXT.en.view); await k.key('Enter', 13); await k.waitRevision(TEXT.en.historical);
      const r = await k.revision();
      assert.equal(r.title, TEXT.en.heading); assert.deepEqual(r.values, FIRST); assert.ok(r.text.includes('Second point of the first plan') && r.text.includes(TEXT.en.note + 'Approved'));
      assert.doesNotMatch(r.text, /Replacement point|Racked out|Unrecorded draft|Second plan note/); assert.ok(!r.text.includes(people.safety.name));
      assert.deepEqual([r.editable, r.buttons], [0, [TEXT.en.close]]); assert.equal(await k.focusText(), TEXT.en.heading);
      assert.match(await b.eval(() => location.search), new RegExp(`planIsolation=${k.iso}&planRevision=1`));
      assert.doesNotMatch(await k.plan(), /Unrecorded draft|draft is open/i, 'no hint of the draft');
      await k.focusOn('.sp-plan__revision button', TEXT.en.close); await k.key('Enter', 13);
      assert.equal(await k.revision(), null); assert.equal(await k.focusText(), TEXT.en.view); assert.doesNotMatch(await b.eval(() => location.search), /planRevision/);
    });

    await t.test('safety officer: the link survives reload and live language switching; every width, language and theme', async () => {
      await k.open('safety', `&planIsolation=${k.iso}&planRevision=1`); await k.waitRevision(TEXT.en.historical);
      assert.equal(await b.eval(() => document.querySelector('[data-evidence-kind="isolations"]').open), true);
      for (const [width, height] of WIDTHS) for (const [lang, theme] of LOOKS) {
        await k.size(width, height); await k.look(lang, theme); await k.waitRevision(TEXT[lang].historical);
        const r = await k.revision(); assert.deepEqual(r.values, FIRST, `${lang} ${width}`); assert.ok(r.text.includes(TEXT[lang].note + 'Approved') && r.text.includes(people.safety.name));
        await k.fits(`revision ${width} ${lang} ${theme}`); await k.shot(`revision-${width}-${lang}-${theme}`, '.sp-plan__revision'); await k.shot(`history-${width}-${lang}-${theme}`);
      }
      await b.goto(`/safety/permit-details/?id=${k.number}&planIsolation=${k.iso}&planRevision=1`); await k.evidence(); await k.look('en', 'light'); await k.waitRevision(TEXT.en.historical);
      assert.deepEqual((await k.revision()).values, FIRST, 'after reload');
    });

    await t.test('bad or foreign numbers show no content; loading, failure and retry never substitute the current points', async () => {
      await k.open('worker');
      for (const number of ['99', '3', 'abc', '99999999999']) {
        await b.goto(`/worker/permit-details/?id=${k.number}&planIsolation=${k.iso}&planRevision=${number}`); await k.evidence(); await k.waitRevision(TEXT.en.noRevision);
        const r = await k.revision(); assert.deepEqual(r.values, [], number); assert.doesNotMatch(r.text, /Replacement point|Unrecorded/);
      }
      await k.shot('revision-not-found', '.sp-plan__revision');
      await b.goto('/worker/permit-details/?id=' + k.number); await k.evidence(); await k.waitPlan('Replacement point');
      await k.fault({ match: 'structured/revisions/', delay: 1500, status: 0 });
      await k.focusOn('.sp-plan__history a', TEXT.en.view); await k.key('Enter', 13);
      let r = await k.revision(); assert.ok(r.text.includes(TEXT.en.revLoading)); assert.deepEqual(r.values, []); await k.shot('revision-loading', '.sp-plan__revision');
      await k.waitRevision(TEXT.en.revFailed); r = await k.revision(); assert.deepEqual(r.values, []); await k.shot('revision-failed', '.sp-plan__revision');
      await delay(1200); assert.equal(await k.hits(), 1, 'no automatic retry');
      await k.fault({ match: 'structured/revisions/', status: 404, body: { code: 'RECORD_NOT_FOUND' } }); await k.focusOn('.sp-plan__revision button', 'Retry'); await k.key('Enter', 13);
      await k.waitRevision(TEXT.en.noAccess); assert.deepEqual((await k.revision()).buttons, [TEXT.en.close], 'a refusal offers no retry');
      await k.fault(null); await k.focusOn('.sp-plan__revision button', TEXT.en.close); await k.key('Enter', 13);
      await k.focusOn('.sp-plan__history a', TEXT.en.view); await k.key('Enter', 13); await k.waitRevision(TEXT.en.historical); assert.deepEqual((await k.revision()).values, FIRST);
    });

    await t.test('another worker following the link gets neither the permit evidence nor the revision', async () => {
      await b.signIn(people.other); await b.goto(`/worker/permit-details/?id=${k.number}&planIsolation=${k.iso}&planRevision=1`); await delay(2500);
      assert.doesNotMatch(await b.eval(() => document.body.textContent), /Second point of the first plan|Replacement point|Gap pump isolation/);
      const refused = await sessions.other.raw('GET', k.api + '/structured/revisions/1'); assert.equal(refused.status, 404);
    });

    await t.test('a save refused because the plan became unavailable keeps the typed entries and note, and nothing is resent', async () => {
      await k.open('safety'); await k.waitPlan('Replacement point');
      await b.eval(() => [...document.querySelectorAll('.sp-plan button')].at(-1).click());
      await b.until(() => !!document.querySelector('[data-field="recordNote"]'), 'editor');
      await b.eval(() => { for (const [s, v] of [['[data-field="points[0].label"]', 'Typed before the outage'], ['[data-field="recordNote"]', 'Keep this note']]) { const n = document.querySelector(s); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); } });
      await k.fault({ match: '/plan/drafts/', method: 'PUT', status: 503, body: { code: 'STRUCTURED_LOTO_UNAVAILABLE' } });
      await k.focusOn('.sp-plan__dialog button', 'Save draft'); await k.key('Enter', 13);
      await b.until(() => /not available/.test(document.querySelector('.sp-plan__banner').textContent), 'refusal beside the actions'); await delay(1200);
      assert.deepEqual(await b.eval(() => [document.querySelector('[data-field="points[0].label"]').value, document.querySelector('[data-field="recordNote"]').value, document.activeElement.id]), ['Typed before the outage', 'Keep this note', 'spPlanBanner']);
      assert.equal(await k.hits(), 1); await k.shot('write-refused', '.sp-plan__dialog'); await k.fault(null);
    });
    assert.deepEqual(b.errors.filter(e => !/status of 40[34]/.test(String(e))), []); await ui.expectNoCspViolation('structured plan history');
  } finally { await ui.stop(); }
});
