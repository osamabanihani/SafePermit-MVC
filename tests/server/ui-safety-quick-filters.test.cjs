/* The Safety Command Center lists records under one row of quick filters instead of lone summary cards and a risk matrix.
   Each button counts exactly the rows it shows; "still open" follows the section's own finished states, and a controlled
   critical risk is not counted as open. Each risk row names its level with a dot in the level colour beside the words.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-safety-quick-filters.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('safety command center: quick filters replace the summary cards and the risk matrix', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5375 });
  const { b, people, sessions } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const size = (width, height = 900) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const key = async name => {
    const code = { Enter: 13, Tab: 9 }[name];
    await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, text: name === 'Enter' ? '\r' : undefined });
    await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
  };
  const open = async section => {
    await b.goto('/safety/risk-command-center/#' + section);
    await until(() => document.getElementById('suite-loading').hidden && document.querySelectorAll('#suite-list tr.record, #suite-list .empty').length > 0, section);
  };
  const buttons = () => b.eval(() => [...document.querySelectorAll('#suite-insights button')].map(x => [x.dataset.quick, x.querySelector('span').textContent, Number(x.querySelector('strong').textContent), x.getAttribute('aria-pressed')]));
  const rows = () => b.eval(() => document.querySelectorAll('#suite-list tr.record').length);
  const press = name => b.eval(n => document.querySelector(`#suite-insights button[data-quick="${n}"]`).click(), name);
  try {
    await ui.desktop();
    const a = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Weld pump bracket' })).permit;
    const c = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Cut corroded flange' })).permit;
    const d = (await ui.permit('ACTIVE', { title: 'Replace guard rail' })).permit;
    const s = sessions.safety;
    await s.call('POST', '/api/safety/gates', { permit: a.id, title: 'Gas test before hot work', requiredEvidence: 'Gas reading signed by the tester' });
    await s.call('POST', '/api/safety/gates', { permit: c.id, title: 'Fire watch named', requiredEvidence: 'Name of the fire watch' });
    const done = await s.call('POST', '/api/safety/gates', { permit: d.id, title: 'Edge protection checked', requiredEvidence: 'Photo of the barrier' });
    await s.call('POST', `/api/safety/gates/${done.id}/verify`, { evidence: 'Barrier photo taken and checked.' });
    const risk = (title, permit, severity, likelihood, residualLikelihood, status) => s.call('POST', '/api/safety/records/risks', { title, permitId: permit.permitNumber, controls: 'Fire blanket and a trained fire watch', severity, likelihood, residualLikelihood, status });
    await risk('Sparks reach stored solvent', a, 5, 4, 1, 'Open');          // 20, critical, open
    await risk('Hot surface contact', a, 4, 3, 2, 'In Review');             // 12, high, still open
    await risk('Trip over hoses', c, 2, 3, 1, 'Open');                      // 6, medium, open
    await risk('Fall from the mezzanine edge', d, 4, 4, 1, 'Controlled');   // 16 controlled to 4: finished, not counted as open
    await risk('Manual handling of flange', c, 3, 2, 1, 'Controlled');      // 6, finished
    await b.signIn(people.safety);

    await t.test('no lone summary card or risk matrix is left on any section', async () => {
      for (const section of ['gates', 'risks', 'isolations', 'stopworks', 'passports', 'conflicts']) {
        await open(section);
        assert.deepEqual(await b.eval(() => [document.querySelectorAll('.stat,.insights,.matrix,.matrix-cell,.matrix-box').length, document.getElementById('suite-visual').children.length]), [0, 0], section);
        // The filters belong to the records panel, at its top.
        assert.equal(await b.eval(() => document.getElementById('suite-insights').parentElement === document.getElementById('suite-list').closest('.panel')), true, section);
      }
    });

    await t.test('gates: each button counts the rows it shows; a verified gate is not still open', async () => {
      await open('gates'); await ui.language('en');
      assert.deepEqual(await buttons(), [['all', 'All', 3, 'true'], ['open', 'Still open', 2, 'false']]);
      await press('open');
      assert.deepEqual([await rows(), (await buttons()).map(x => x[3])], [2, ['false', 'true']]);
      assert.equal(await b.eval(() => document.getElementById('suite-list').innerText.includes('Edge protection checked')), false);
      await press('all'); assert.equal(await rows(), 3);
    });

    await t.test('risks: still open includes In Review; open high or critical leaves out a controlled 16', async () => {
      await open('risks'); await ui.language('en');
      assert.deepEqual(await buttons(), [['all', 'All', 5, 'true'], ['open', 'Still open', 3, 'false'], ['serious', 'Open, high or critical', 2, 'false']]);
      for (const [name, count] of [['open', 3], ['serious', 2], ['all', 5]]) { await press(name); assert.equal(await rows(), count, name); }
      await press('serious');
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#suite-list tr.record .cell-title')].map(x => x.innerText.split('\n')[0]).sort()), ['Hot surface contact', 'Sparks reach stored solvent']);
      // Each row names its level in words, with a dot in the level colour beside them.
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#suite-list .risk-label')].map(x => [/— (Critical|High)/.test(x.textContent), getComputedStyle(x, '::before').width])), [[true, '10px'], [true, '10px']]);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#suite-list .risk-label')].map(x => x.className).sort()), ['risk-label lvl-critical', 'risk-label lvl-high']);
      // A status from the list resets the quick filter, so the two never combine into an empty list.
      await b.eval(() => { const f = document.getElementById('suite-filter'); f.value = 'Controlled'; f.dispatchEvent(new Event('change')); });
      assert.deepEqual([await rows(), (await buttons()).map(x => x[3])], [2, ['true', 'false', 'false']]);
      // A quick filter resets the status.
      await press('open');
      assert.deepEqual([await b.eval(() => document.getElementById('suite-filter').value), await rows()], ['', 3]);
      // The choice is kept after the records refresh, and reset when the section changes.
      await b.eval(() => window.dispatchEvent(new CustomEvent('safepermit:safety-updated')));
      await until(() => document.getElementById('suite-loading').hidden && document.querySelectorAll('#suite-insights button').length === 3, 'refreshed');
      assert.deepEqual([(await buttons()).map(x => x[3]), await rows()], [['false', 'true', 'false'], 3]);
      await open('gates');
      assert.deepEqual((await buttons()).map(x => x[3]), ['true', 'false']);
    });

    await t.test('keyboard, Arabic labels and every width without sideways scrolling', async () => {
      await open('risks'); await ui.language('ar');
      assert.deepEqual((await buttons()).map(x => x[1]), ['الكل', 'ما زالت مفتوحة', 'مفتوحة وعالية أو حرجة']);
      assert.equal(await b.eval(() => document.getElementById('suite-insights').getAttribute('aria-label')), 'تصفية سريعة');
      await b.eval(() => document.querySelector('#suite-insights button[data-quick="all"]').focus());
      await key('Tab'); await key('Enter');
      assert.deepEqual([(await buttons()).map(x => x[3]), await rows(), await b.eval(() => document.activeElement.dataset.quick)], [['false', 'true', 'false'], 3, 'open']);
      assert.equal(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'solid', 'focus is visible');
      for (const lang of ['ar', 'en']) for (const theme of ['light', 'dark']) for (const width of [1440, 768, 390, 320]) {
        await size(width); await open('risks'); await ui.language(lang); await ui.theme(theme); await ui.delay(150);
        const m = await b.eval(() => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, low: [...document.querySelectorAll('#suite-insights button')].some(x => x.getBoundingClientRect().height < 43.5),
          out: [...document.querySelectorAll('#suite-insights button')].some(x => { const r = x.getBoundingClientRect(); return r.left < -1 || r.right > innerWidth + 1; }),
          pressed: (() => { const x = document.querySelector('#suite-insights button[aria-pressed="true"]'); const s = getComputedStyle(x); return s.color !== s.backgroundColor; })() }));
        assert.deepEqual(m, { wide: false, low: false, out: false, pressed: true }, `${lang} ${theme} ${width}`);
      }
    });
    await ui.desktop();
    assert.deepEqual(b.errors, []);
    await ui.expectNoCspViolation();
  } finally { await ui.stop(); }
});
