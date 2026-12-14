/* Plan 62, durable M2 (Safety notifications page): stored SIMOPS advisory notices against the real server, its real background worker (1 second interval) and a real browser.
   The notices are produced while no browser shows them, read state lives on the server (not in localStorage), an unavailable or switched-off store is reported honestly with a live check that is labelled as not saved,
   and the page works in Arabic RTL, dark theme and on a phone. Evidence screenshots go to the git-ignored docs/qa/simops-m2 folder.
   Run: Configuration=Release node --test tests/server/ui-simops-advisory-durable.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const SHOTS = path.resolve(__dirname, '../../docs/qa/simops-m2');
const WORKER_ENV = { SimopsAdvisory__Durable__IntervalSeconds: '1' };

test('stored SIMOPS advisory notices against the real server and its background worker', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5404, env: WORKER_ENV });
  const { b, people, sessions, world } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  const conflicts = async () => (await sessions.safety.get('/api/safety/records/conflicts')).length;
  const apiList = history => sessions.safety.get('/api/safety/simops/notices' + (history ? '?history=true' : ''));
  // The server-side worker runs without any browser; the test only observes it through the API.
  const apiUntil = async (check, label) => {
    for (let i = 0; i < 100; i++) { const list = await apiList(true); if (check(list)) return list; await ui.delay(300); }
    throw Error('timed out waiting for ' + label + ': ' + JSON.stringify((await apiList(true)).status));
  };
  const view = () => b.eval(() => {
    const h = document.getElementById('simops-notices');
    return { text: h.innerText, hidden: h.hidden, busy: h.getAttribute('aria-busy'), status: (h.querySelector('[data-status]') || { dataset: {} }).dataset.status || '',
      items: [...h.querySelectorAll('.sp-notice__list > .sp-notice')].map(n => ({ id: n.dataset.id, isNew: n.classList.contains('is-new'), text: n.innerText })),
      buttons: [...h.querySelectorAll('.sp-notice__button')].map(x => x.textContent), links: [...h.querySelectorAll('a')].map(x => x.getAttribute('href')),
      overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
  });
  const openPage = async () => { await b.goto('/safety/notifications/'); await until(() => { const h = document.getElementById('simops-notices'); return h && h.getAttribute('aria-busy') === 'false' && !!h.querySelector('[data-status], .sp-notice__error'); }, 'notices page settled'); };
  // Rewrites or fails the notice calls so every status the server can report is rendered without waiting for it to happen.
  const instrument = () => b.eval(() => {
    window.__real = window.__real || window.fetch; window.__mode = ''; window.__failRead = false;
    window.fetch = async (url, opts) => {
      const u = String(url), method = (opts && opts.method) || 'GET';
      if (/simops\/notices\/[^?]+\/read/.test(u) && window.__failRead) return new Response(JSON.stringify({ code: 'SIMOPS_NOTICES_UNAVAILABLE', message: 'x' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      if (/simops\/notices(\?|$)/.test(u) && method === 'GET') {
        if (window.__mode === '503') return new Response(JSON.stringify({ code: 'SIMOPS_NOTICES_UNAVAILABLE', message: 'x' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
        if (window.__mode === '403') return new Response(JSON.stringify({ code: 'FORBIDDEN', message: 'x' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
        const response = await window.__real(url, opts);
        if (window.__mode.startsWith('status:')) { const body = await response.json(); const code = window.__mode.slice(7); body.status.code = code; body.status.durable = !/SCHEMA_MISSING|DISABLED/.test(code); if (!body.status.durable) body.notices = []; return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }); }
        return response;
      }
      return window.__real(url, opts);
    };
  });
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await b.signIn(people.safety);
    await apiUntil(l => l.status.code === 'CURRENT', 'the worker to activate the evaluator');                 // first activation: nothing existed, nothing is announced
    assert.equal((await apiList()).notices.length, 0);

    // Two live permits in one area are created while the browser shows some other page: the worker stores a notice on its own.
    await b.goto('/safety/risk-command-center/');
    const a = (await ui.permit('APPROVED', { title: 'D1 A', area: world.areas[0] })).permit;
    const second = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'D1 B', area: world.areas[0] })).permit;
    const stored = await apiUntil(l => l.notices.length === 1 && l.status.code === 'CURRENT', 'a stored notice');
    assert.equal(stored.unread, 1);
    assert.equal(stored.notices[0].origin, 'NEW');
    const before = await conflicts();

    await t.test('the notice is already there when the page opens; it is explained, linked, advisory, and not kept in the browser', async () => {
      await openPage();
      const v = await view();
      assert.equal(v.status, 'CURRENT');
      assert.match(v.text, /1 potential overlap needs human coordination · 1 New/);
      assert.ok(v.text.includes(a.permitNumber) && v.text.includes(second.permitNumber), 'the permits are named');
      assert.match(v.text, /Why: both permits are live in the same work area/);
      assert.match(v.text, /Last evaluated/);
      assert.doesNotMatch(v.text, /\b(safe to work|approved to work|authorized to work|cleared)\b/i);
      assert.ok(v.links.every(h => h === '../risk-command-center/#conflicts'));
      assert.equal(v.items.length, 1); assert.equal(v.items[0].isNew, true);
      assert.deepEqual(await b.eval(() => Object.keys(localStorage).filter(k => /simops/i.test(k))), [], 'no read mark is kept in the browser');
      await shot('en-light-desktop-notices');
      assert.equal(await conflicts(), before, 'showing notices created no conflict record');
    });

    await t.test('marking read is stored on the server per recipient and survives a new browser session and cleared storage', async () => {
      await b.eval(() => document.querySelector('#simops-notices .sp-notice__button').click());
      await until(() => document.querySelectorAll('#simops-notices .sp-notice.is-new').length === 0, 'marked read');
      assert.equal((await apiList()).unread, 0, 'the server holds the read mark');
      await b.eval(() => { localStorage.clear(); sessionStorage.clear(); });
      await openPage();
      const v = await view();
      assert.equal(v.items[0].isNew, false); assert.match(v.items[0].text, /Read/);
      const own = await sessions.safety.get('/api/safety/simops/notices');                                    // a different session of the same person
      assert.equal(own.unread, 0);
    });

    await t.test('a failed mark-as-read keeps the notice unread and says so', async () => {
      // A second pair makes a fresh unread notice.
      const third = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'D1 C', area: world.areas[0] })).permit;
      await apiUntil(l => l.unread >= 1 && l.status.code === 'CURRENT', 'notices for the third permit');
      await openPage();
      await instrument();
      await b.eval(() => { window.__failRead = true; document.querySelector('#simops-notices .sp-notice.is-new .sp-notice__button').click(); });
      await until(() => !!document.querySelector('#simops-notices .sp-notice__error'), 'mark failure shown');
      const v = await view();
      assert.match(v.text, /Could not mark it as read/); assert.ok(v.items.some(i => i.isNew), 'still unread');
      assert.ok((await apiList()).unread >= 1, 'the server was not changed');
      await b.eval(() => { window.__failRead = false; });
      await b.eval(() => document.getElementById('simops-notices-all') ? document.getElementById('simops-notices-all').click() : document.querySelector('#simops-notices .sp-notice.is-new .sp-notice__button').click());
      await until(() => document.querySelectorAll('#simops-notices .sp-notice.is-new').length === 0, 'all read after recovery');
      assert.equal((await apiList()).unread, 0);
      assert.ok(third.id);
    });

    await t.test('an ended pair moves to the history with neutral wording, never "safe"', async () => {
      const area = world.areas[world.areas.length > 1 ? 1 : 0];
      const e1 = (await ui.permit('ACTIVE', { title: 'D1 E1', area })).permit;
      const e2 = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'D1 E2', area })).permit;
      const has = n => [n.permitA.id, n.permitB.id].includes(e1.id) && [n.permitA.id, n.permitB.id].includes(e2.id);
      await apiUntil(l => l.notices.some(has) && l.status.code === 'CURRENT', 'a stored notice for the new pair');
      await sessions.admin.call('POST', `/api/permits/${e1.id}/close`, { note: 'Closed for the test.', withoutReport: true });
      const l = await apiUntil(x => x.history.some(n => has(n) && n.supersededReason === 'ENDED'), 'the pair to end');
      assert.ok(!l.notices.some(has), 'the ended pair is no longer an active notice');
      await openPage();
      await b.eval(() => { const d = document.querySelector('#simops-notices details'); if (d) d.open = true; });
      const v = await view();
      assert.match(v.text, /No longer listed as overlapping\. This does not mean the work is safe\./);
      assert.doesNotMatch(v.text, /(safe to work|approved to work|authorized to work|cleared)/i);
    });

    await t.test('every state the server can report is shown honestly, including a live check that is labelled as not saved', async () => {
      await openPage();
      await instrument();
      const expect = { PENDING: /may be out of date for a moment/, UNAVAILABLE: /background check is not running/, FAILING: /last background check failed/, NOT_ACTIVATED: /has not run yet/ };
      for (const [code, pattern] of Object.entries(expect)) {
        await b.eval(c => { window.__mode = 'status:' + c; return window.SafePermitSimopsNotices.refresh(); }, code);
        await until(c => { const h = document.getElementById('simops-notices'); const s = h.querySelector('[data-status]'); return s && s.dataset.status === c; }, 'status ' + code, code);
        assert.match((await view()).text, pattern, code);
      }
      for (const [code, pattern] of [['SCHEMA_MISSING', /not installed on this server/], ['DISABLED', /switched off on this server/]]) {
        await b.eval(c => { window.__mode = 'status:' + c; return window.SafePermitSimopsNotices.refresh(); }, code);
        await until(c => { const s = document.querySelector('#simops-notices [data-status]'); return s && s.dataset.status === c && !!document.querySelector('#simops-notices .sp-notice__subtitle'); }, 'live check for ' + code, code);
        const v = await view();
        assert.match(v.text, pattern); assert.match(v.text, /Live check \(not saved\)/);
        assert.equal(v.buttons.filter(x => /read/i.test(x)).length, 0, 'no read marks on a list that is not stored');
        assert.equal(v.items.filter(i => i.isNew).length, 0);
      }
      await b.eval(() => { window.__mode = ''; return window.SafePermitSimopsNotices.refresh(); });
    });

    await t.test('errors: a refused role sees nothing, a failure shows no notice, and retry recovers', async () => {
      await instrument();
      await b.eval(() => { window.__mode = '403'; return window.SafePermitSimopsNotices.refresh(); });
      await until(() => document.getElementById('simops-notices').hidden === true, 'hidden for a refused role');
      await b.eval(() => { window.__mode = '503'; return window.SafePermitSimopsNotices.refresh(); });
      await until(() => !!document.getElementById('simops-notices-retry'), 'error with retry');
      const err = await b.eval(() => ({ items: document.querySelectorAll('#simops-notices .sp-notice').length, text: document.getElementById('simops-notices').innerText }));
      assert.equal(err.items, 0); assert.match(err.text, /could not be read\. Nothing is shown/);
      await b.eval(() => { window.__mode = ''; document.getElementById('simops-notices-retry').click(); });
      await until(() => !!document.querySelector('#simops-notices [data-status]'), 'recovered');
    });

    await t.test('Arabic RTL, dark theme and phone: translated notices, mirrored, no horizontal overflow', async () => {
      await openPage();
      await ui.language('ar'); await ui.theme('dark');
      await until(() => /إشعارات/.test(document.getElementById('simops-notices').innerText), 'Arabic notices');
      let s = await view();
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl'); assert.match(s.text, /تداخل/); assert.equal(s.overflow, false);
      assert.doesNotMatch(s.text, /Mark as read|Review the current advisory|Why:|Last evaluated|Notices are up to date/, 'no English left in the notices');
      await b.eval(() => document.getElementById('simops-notices').scrollIntoView());
      await shot('ar-dark-desktop-notices');
      await ui.phone(); await ui.delay(300);
      s = await view(); assert.equal(s.overflow, false, 'no horizontal scroll at 390px in Arabic');
      await b.eval(() => document.getElementById('simops-notices').scrollIntoView());
      await shot('ar-dark-phone-notices');
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
    });

    await t.test('keyboard: the notice controls are reachable and show a focus ring', async () => {
      await openPage();
      await b.eval(() => document.querySelector('#simops-notices .sp-notice__link').focus());
      const ring = await b.eval(() => { const c = getComputedStyle(document.activeElement); return { outline: c.outlineStyle, shadow: c.boxShadow, tag: document.activeElement.tagName }; });
      assert.equal(ring.tag, 'A'); assert.ok(ring.outline !== 'none' || ring.shadow !== 'none', 'visible focus indicator');
      assert.deepEqual(b.errors, []);
    });

    await t.test('only a Safety Officer receives stored notices: admin, supervisor and worker are refused and no notice is addressed to them', async () => {
      for (const who of ['admin', 'worker', 'supervisor']) {
        assert.equal((await sessions[who].raw('GET', '/api/safety/simops/notices')).status, 403, who);
        assert.equal((await sessions[who].raw('POST', '/api/safety/simops/notices/read-all', {})).status, 403, who);
      }
    });
  } finally { await ui.stop(); }
});

test('with stored notices switched off the page says so and shows only a live check that is not saved', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5405, env: { SimopsAdvisory__Durable__Enabled: 'false' } });
  const { b, people, sessions, world } = ui;
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  try {
    await ui.desktop();
    await ui.permit('APPROVED', { title: 'D2 A', area: world.areas[0] });
    await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'D2 B', area: world.areas[0] });
    await b.signIn(people.safety);
    await t.test('real server, real switch: live check labelled as not saved, no read marks, stored endpoint reports it', async () => {
      assert.equal((await sessions.safety.get('/api/safety/simops/notices')).status.code, 'DISABLED');
      await b.goto('/safety/notifications/');
      await b.until(() => !!document.querySelector('#simops-notices .sp-notice__subtitle') && document.querySelectorAll('#simops-notices .sp-notice').length > 0, 'live check shown');
      const text = await b.eval(() => document.getElementById('simops-notices').innerText);
      assert.match(text, /switched off on this server/); assert.match(text, /Live check \(not saved\)/);
      assert.equal(await b.eval(() => [...document.querySelectorAll('#simops-notices button')].length), 0, 'no read buttons');
      assert.equal((await sessions.safety.raw('POST', '/api/safety/simops/notices/read-all', {})).status, 503);
      await shot('en-light-desktop-notices-switched-off');
    });
  } finally { await ui.stop(); }
});
