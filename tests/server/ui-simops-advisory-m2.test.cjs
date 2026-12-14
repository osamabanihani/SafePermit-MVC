/* Plan 62, M2 (Safety Risk Command Center): advisory re-evaluation against the real server and a real browser. The stored notices are covered by ui-simops-advisory-durable.test.cjs.
   A shown result whose data changed stays visible only marked outdated and is replaced by one coalesced re-evaluation; a failure never leaves an old result looking current; an older response never
   replaces a newer one.
   Evidence screenshots go to the git-ignored docs/qa/simops-m2 folder.
   Run: Configuration=Release node --test tests/server/ui-simops-advisory-m2.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const SHOTS = path.resolve(__dirname, '../../docs/qa/simops-m2');
test('SIMOPS advisory re-evaluation and notices against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5403 });
  const { b, people, sessions, world } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  const panel = () => b.eval(() => {
    const h = document.getElementById('simops-advisory');
    return { text: h.innerText, busy: h.getAttribute('aria-busy'), pairs: h.querySelectorAll('.sp-advisory__pair').length, stale: (h.querySelector('.sp-advisory__stale') || {}).textContent || '', error: (h.querySelector('.sp-advisory__error') || {}).textContent || '',
      state: (h.querySelector('.sp-advisory__state') || {}).textContent || '', disabled: (document.getElementById('simops-advisory-run') || {}).disabled };
  });
  const conflicts = async () => (await sessions.safety.get('/api/safety/records/conflicts')).length;
  const settled = () => until(() => document.getElementById('simops-advisory').getAttribute('aria-busy') === 'false' && !!document.querySelector('#simops-advisory .sp-advisory__state, #simops-advisory .sp-advisory__error'), 'evaluation settled');
  // Counts the advisory and freshness calls and can hold the next advisory response until released.
  const instrument = () => b.eval(() => {
    window.__real = window.__real || window.fetch; window.__calls = { advisory: 0, freshness: 0 }; window.__hold = false; window.__held = [];
    window.fetch = (url, opts) => {
      const u = String(url);
      if (/simops\/advisory\/freshness/.test(u)) { window.__calls.freshness += 1; return window.__real(url, opts); }
      if (/simops\/advisory/.test(u)) {
        window.__calls.advisory += 1;
        if (window.__mode === '503') return Promise.resolve(new Response(JSON.stringify({ code: 'SIMOPS_ADVISORY_UNAVAILABLE', message: 'x' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
        if (window.__mode === '403') return Promise.resolve(new Response(JSON.stringify({ code: 'FORBIDDEN', message: 'x' }), { status: 403, headers: { 'Content-Type': 'application/json' } }));
        if (window.__hold) return new Promise(resolve => window.__held.push(() => resolve(window.__real(url, opts))));
      }
      return window.__real(url, opts);
    };
    window.__release = () => { const h = window.__held.splice(0); h.forEach(f => f()); };
  });
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const a = (await ui.permit('APPROVED', { title: 'M2 A', area: world.areas[0] })).permit;
    const second = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'M2 B', area: world.areas[0] })).permit;

    await b.signIn(people.safety);
    await b.goto('/safety/risk-command-center/#conflicts');
    await until(() => document.getElementById('simops-advisory').hidden === false && !!document.getElementById('simops-advisory-run'), 'panel visible');
    await instrument();

    await t.test('a changed-data signal keeps the old result only marked outdated, disables the button, and one re-evaluation replaces it', async () => {
      await b.eval(() => document.getElementById('simops-advisory-run').click());
      await settled();
      assert.equal((await panel()).pairs, 1);
      await b.eval(() => { window.__hold = true; window.__calls.advisory = 0; });
      await b.eval(() => window.dispatchEvent(new Event('safepermit:safety-updated')));
      await until(() => /Re-evaluating/.test(document.getElementById('simops-advisory').innerText), 'pending shown');
      const pending = await panel();
      assert.match(pending.stale, /data changed.*outdated/i);
      assert.equal(pending.pairs, 1, 'the old result is still visible, but only with the outdated marker');
      assert.equal(pending.busy, 'true'); assert.equal(pending.disabled, true);
      await shot('en-light-desktop-pending');
      await b.eval(() => { window.__hold = false; window.__release(); });
      await settled();
      await until(() => document.getElementById('simops-advisory').getAttribute('aria-busy') === 'false' && !document.querySelector('#simops-advisory .sp-advisory__stale'), 'marker gone after the new result');
      assert.equal((await b.eval(() => window.__calls.advisory)), 1);
    });

    await t.test('a burst of change signals causes exactly one re-evaluation', async () => {
      await b.eval(() => { window.__calls.advisory = 0; for (let i = 0; i < 6; i++) window.dispatchEvent(new Event('safepermit:safety-updated')); });
      await until(() => window.__calls.advisory >= 1, 'a re-evaluation started');
      await settled(); await ui.delay(1200);
      assert.equal((await b.eval(() => window.__calls.advisory)), 1);
    });

    await t.test('the cheap freshness check: unchanged data triggers nothing; changed data (a third live permit) triggers one re-evaluation and the result grows', async () => {
      await b.eval(() => { window.__calls.advisory = 0; window.__calls.freshness = 0; });
      await b.eval(() => window.SafePermitSimopsAdvisory.checkNow());
      await until(() => window.__calls.freshness === 1, 'freshness asked');
      await ui.delay(300);
      assert.equal((await b.eval(() => window.__calls.advisory)), 0, 'unchanged data: no evaluation');
      await until(() => /Data checked and unchanged/.test(document.getElementById('simops-advisory').innerText), 'verified line');
      const before = (await panel()).pairs;
      await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'M2 C', area: world.areas[0] });
      await b.eval(() => window.SafePermitSimopsAdvisory.checkNow());
      await until(() => window.__calls.advisory === 1, 'one re-evaluation started');
      await settled();
      await until(() => document.querySelectorAll('#simops-advisory .sp-advisory__pair').length > 0 && !document.querySelector('#simops-advisory .sp-advisory__stale'), 'fresh result');
      assert.ok((await panel()).pairs > before, 'the new permit adds pairs');
      assert.equal((await b.eval(() => window.__calls.advisory)), 1);
    });

    await t.test('a failed automatic re-evaluation never leaves the old result on screen; retry recovers', async () => {
      await b.eval(() => { window.__mode = '503'; });
      await b.eval(() => window.dispatchEvent(new Event('safepermit:safety-updated')));
      await until(() => !!document.querySelector('#simops-advisory .sp-advisory__error'), 'error shown');
      const s = await panel();
      assert.match(s.error, /could not be completed/); assert.equal(s.pairs, 0); assert.equal(s.state, '');
      await b.eval(() => { window.__mode = ''; });
      await b.eval(() => document.getElementById('simops-advisory-run').click());
      await settled();
      assert.ok((await panel()).pairs > 0); assert.equal((await panel()).error, '');
    });

    await t.test('an older response that arrives after a newer evaluation is dropped, also for automatic runs', async () => {
      await b.eval(() => { window.__hold = true; window.__calls.advisory = 0; });
      await b.eval(() => window.dispatchEvent(new Event('safepermit:safety-updated')));
      await until(() => window.__calls.advisory === 1, 'the automatic run is in flight (held)');
      await b.eval(() => { window.__hold = false; window.SafePermitSimopsAdvisory.run(); });   // a newer manual run completes first
      await settled();
      const afterNew = await panel();
      await b.eval(() => window.__release());                                                     // the older response now arrives
      await ui.delay(600);
      const afterLate = await panel();
      assert.equal(afterLate.pairs, afterNew.pairs); assert.equal(afterLate.stale, ''); assert.equal(afterLate.error, '');
      assert.equal(afterLate.busy, 'false');
    });

    await t.test('the other roles never receive advisory data: freshness and evaluation are refused for worker and supervisor', async () => {
      for (const who of ['worker', 'supervisor']) {
        assert.equal((await sessions[who].raw('GET', '/api/safety/simops/advisory')).status, 403);
        assert.equal((await sessions[who].raw('GET', '/api/safety/simops/advisory/freshness')).status, 403);
      }
    });
  } finally { await ui.stop(); }
});
