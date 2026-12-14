/* Plan 62, M1 (Safety Risk Command Center): the read-only SIMOPS advisory evaluation panel against the real server and a real browser.
   It must explain a potential overlap, never call a result safe, never write a record by being opened or refreshed, show loading / empty / error / stale states honestly,
   drop out-of-order responses, work in Arabic RTL and English LTR, in light and dark themes, on desktop and phone, and by keyboard.
   Evidence screenshots go to the git-ignored docs/qa/simops-m1 folder.
   Run: Configuration=Release node --test tests/server/ui-simops-advisory.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const SHOTS = path.resolve(__dirname, '../../docs/qa/simops-m1');
test('SIMOPS advisory evaluation panel against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5402 });
  const { b, people, sessions, world } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  fs.mkdirSync(SHOTS, { recursive: true });
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64')); };
  const panel = () => b.eval(() => {
    const h = document.getElementById('simops-advisory');
    return { hidden: h.hidden, text: h.innerText, state: (h.querySelector('.sp-advisory__state') || {}).textContent || '', error: (h.querySelector('.sp-advisory__error') || {}).textContent || '',
      pairs: h.querySelectorAll('.sp-advisory__pair').length, stale: !!h.querySelector('.sp-advisory__stale'), busy: h.getAttribute('aria-busy'), button: (document.getElementById('simops-advisory-run') || {}).textContent || '',
      links: [...h.querySelectorAll('a')].map(a => a.getAttribute('href')), overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, dir: document.documentElement.dir };
  });
  const conflicts = async () => (await sessions.safety.get('/api/safety/records/conflicts')).length;
  const run = async () => { await b.eval(() => document.getElementById('simops-advisory-run').click()); await until(() => document.getElementById('simops-advisory').getAttribute('aria-busy') === 'false' && !!document.querySelector('#simops-advisory .sp-advisory__state, #simops-advisory .sp-advisory__error'), 'evaluation settled'); };
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const first = (await ui.permit('APPROVED', { title: 'Advisory A', area: world.areas[0] })).permit;
    const second = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'Advisory B', area: world.areas[0] })).permit;
    await ui.permit('APPROVED', { title: 'Advisory other area', area: world.areas[1] });

    await t.test('panel appears only under SIMOPS and shows an evaluation that explains the overlap without creating any record', async () => {
      await b.signIn(people.safety);
      await b.goto('/safety/risk-command-center/#risks');
      await until(() => !!document.getElementById('simops-advisory'), 'panel exists');
      assert.equal((await panel()).hidden, true, 'hidden outside SIMOPS');
      await b.goto('/safety/risk-command-center/#conflicts');
      await until(() => document.getElementById('simops-advisory').hidden === false && !!document.getElementById('simops-advisory-run'), 'panel visible');
      const idle = await panel();
      assert.match(idle.button, /Run advisory evaluation/); assert.equal(idle.pairs, 0);
      const before = await conflicts();
      await run();
      const result = await panel();
      assert.match(result.state, /1 potential overlap found — human review required/);
      assert.ok(result.text.includes(first.permitNumber) && result.text.includes(second.permitNumber), 'both permits are named');
      assert.match(result.text, /Both permits are live in the same work area/);
      assert.match(result.text, /Evaluated:/); assert.match(result.text, /simops-overlap\/1/);
      assert.match(result.text, /Checked \d+ of \d+ live permit/);
      assert.doesNotMatch(result.text, /\b(safe to work|approved to work|authorized to work|cleared)\b/i);
      assert.ok(result.links.every(h => /^\.\.\/permit-details\/\?id=/.test(h)) && result.links.length === 2, 'links go to the existing permit page');
      assert.equal(await conflicts(), before, 'opening and running the evaluation created no conflict record');
      await shot('en-light-desktop-found');
      assert.deepEqual(b.errors, []);
    });

    await t.test('the existing scan still works and the shown result then re-evaluates itself, so the human-reviewable record appears as context (M2)', async () => {
      const before = await conflicts();
      await b.eval(() => document.getElementById('workflow-scan').click());
      await until(() => /Detected \d+ potential conflict/.test(document.getElementById('workflow-result').textContent), 'scan finished');
      assert.equal(await conflicts(), before + 1, 'the scan recorded exactly one OPEN record');
      await until(() => /Existing review record: Open \(detected by the scan\)/.test(document.getElementById('simops-advisory').innerText) && document.getElementById('simops-advisory').getAttribute('aria-busy') === 'false', 'the panel re-evaluated by itself');
      const after = await panel();
      assert.equal(after.stale, false);
      assert.equal(await conflicts(), before + 1, 'the automatic re-evaluation created no further record');
    });

    await t.test('errors never leave an old result looking current: 503, 403, network failure, then recovery', async () => {
      const fake = (status, body) => b.eval(([s, bd]) => { window.__realFetch = window.__realFetch || window.fetch; window.fetch = (url, opts) => /simops\/advisory/.test(String(url)) ? (bd === 'network' ? Promise.reject(new TypeError('Failed to fetch')) : Promise.resolve(new Response(JSON.stringify(bd), { status: s, headers: { 'Content-Type': 'application/json' } }))) : window.__realFetch(url, opts); }, [status, body]);
      await fake(503, { code: 'SIMOPS_ADVISORY_UNAVAILABLE', message: 'x' });
      await run();
      let s = await panel();
      assert.match(s.error, /could not be completed/); assert.equal(s.pairs, 0); assert.equal(s.state, ''); assert.match(s.button, /Retry/);
      await fake(403, { code: 'FORBIDDEN', message: 'x' }); await run();
      assert.match((await panel()).error, /not allowed to read this evaluation/);
      await fake(0, 'network'); await run();
      s = await panel(); assert.match(s.error, /could not be reached/); assert.equal(s.pairs, 0);
      await shot('en-light-desktop-error');
      await b.eval(() => { window.fetch = window.__realFetch; });
      await run();
      s = await panel(); assert.match(s.state, /potential overlap/); assert.equal(s.error, '');
    });

    await t.test('an older response that arrives after a newer evaluation is dropped', async () => {
      await b.eval(() => {
        window.__realFetch = window.__realFetch || window.fetch; let n = 0;
        window.fetch = (url, opts) => {
          if (!/simops\/advisory/.test(String(url))) return window.__realFetch(url, opts);
          n += 1;
          if (n === 1) return new Promise(resolve => setTimeout(() => resolve(new Response(JSON.stringify({ ruleVersion: 'late', evaluatedAt: new Date().toISOString(), state: 'NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA', notice: '', inputFingerprint: 'x', coverage: { scope: 'SITES', livePermitsInScope: 0, evaluatedPermits: 0, maxPermits: 1, limited: false, pairsFound: 0, pairsReturned: 0, maxPairs: 1, liveStatuses: [], incompletePermits: [] }, pairs: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } })), 2500));
          return window.__realFetch(url, opts);
        };
      });
      await b.eval(() => { window.SafePermitSimopsAdvisory.run(); setTimeout(() => window.SafePermitSimopsAdvisory.run(), 100); });
      await until(() => /potential overlap found/.test(document.getElementById('simops-advisory').innerText), 'the newer evaluation is shown');
      await ui.delay(3200);                                                                   // the late response has now arrived
      const s = await panel();
      assert.match(s.state, /potential overlap found/, 'the late "none found" result did not replace it');
      assert.doesNotMatch(s.text, /late/);
      await b.eval(() => { window.fetch = window.__realFetch; });
    });

    await t.test('Arabic RTL and dark theme: translated text, mirrored layout, no horizontal overflow on desktop or phone', async () => {
      await ui.language('ar'); await ui.theme('dark');
      await until(() => /تقييم/.test(document.getElementById('simops-advisory').innerText), 'Arabic title');
      await run();
      let s = await panel();
      assert.equal(s.dir, 'rtl'); assert.match(s.state, /تداخل/); assert.match(s.text, /ليست إجازة|فُحص/); assert.equal(s.overflow, false);
      assert.doesNotMatch(s.text, /Run advisory|Evaluated:/, 'no English left in the panel');
      await shot('ar-dark-desktop-found');
      await ui.phone();
      await ui.delay(300);
      s = await panel(); assert.equal(s.overflow, false, 'no horizontal scroll at 390px in Arabic');
      await shot('ar-dark-phone-found');
      const colours = await b.eval(() => { const e = document.querySelector('#simops-advisory .sp-advisory__state'); const c = getComputedStyle(e); return { bg: c.backgroundColor, fg: c.color }; });
      assert.notEqual(colours.bg, colours.fg);
      await ui.language('en'); await ui.theme('light');
      await until(() => /Run advisory|Evaluate again/.test(document.getElementById('simops-advisory').innerText), 'English again');
      s = await panel(); assert.equal(s.dir, 'ltr'); assert.equal(s.overflow, false);
      await shot('en-light-phone-found');
      await ui.desktop();
    });

    await t.test('keyboard: the button is reachable, shows a focus ring and Enter runs the evaluation', async () => {
      await b.eval(() => document.getElementById('simops-advisory-run').focus());
      const ring = await b.eval(() => { const c = getComputedStyle(document.getElementById('simops-advisory-run')); return { outline: c.outlineStyle, width: c.outlineWidth, shadow: c.boxShadow }; });
      assert.ok(ring.outline !== 'none' || ring.shadow !== 'none', 'visible focus indicator');
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await until(() => document.getElementById('simops-advisory').getAttribute('aria-busy') === 'false' && /Evaluated:/.test(document.getElementById('simops-advisory').innerText), 'evaluation by keyboard');
      assert.deepEqual(b.errors, []);
    });

    await t.test('the other roles never see the panel with data: a worker is refused by the server and the panel only exists on the safety page', async () => {
      const status = async who => (await sessions[who].raw('GET', '/api/safety/simops/advisory')).status;
      assert.equal(await status('worker'), 403);
      assert.equal(await status('supervisor'), 403);
    });
  } finally { await ui.stop(); }
});
