/* Q02: rating labels agree across roles; numeric task evidence is never remapped. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('task and permit rating scales agree without changing numeric evidence', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5366 }), { b, sessions, people, world } = ui;
  const base = path.resolve('docs/qa/committee-risk-scale-20261122'); fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'run-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const language = async lang => {
    await b.until(() => !!window.SafePermitI18n, 'locale service');
    await b.eval(async value => { await SafePermitI18n.ready(); SafePermitI18n.setLanguage(value); }, lang);
  };
  const taskOptions = () => b.eval(() => Object.fromEntries(['likelihood', 'severity'].map((kind, i) => {
    const select = document.querySelector('select[data-k="' + (i ? 'initialSeverity' : 'initialLikelihood') + '"]');
    return [kind, [...select.options].filter(o => o.value).map(o => ({ value: o.value, text: o.textContent.replace(/\s*[-–—]\s*/, ' - ') }))];
  })));
  const shot = async name => {
    await b.eval(() => document.querySelector('.sp-th__row,.hazard-card')?.scrollIntoView({ block: 'center' }));
    const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64'));
  };
  const expected = {};
  try {
    // Read the live Worker choices rather than duplicating their labels in this test.
    await b.signIn(people.worker);
    for (const lang of ['en', 'ar']) {
      await b.goto('/worker/create-permit/risk-assessment/'); await language(lang);
      await b.eval(() => { if (!document.querySelector('.hazard-card')) document.getElementById('addHazardButton').click(); });
      expected[lang] = await b.eval(() => Object.fromEntries(['likelihood', 'severity'].map(kind => [kind,
        [...document.querySelector('.initial-' + kind).options].filter(o => o.value).map(o => ({ value: o.value, text: o.textContent.replace(/\s*[-–—]\s*/, ' - ') }))])));
    }
    for (const lang of ['en', 'ar']) await t.test('Supervisor before/after options match the Worker in ' + lang, async () => {
      await b.signIn(people.supervisor); await b.goto('/supervisor/assignments/'); await language(lang);
      await b.until(() => !!document.querySelector('select[data-k=initialSeverity]'), 'task editor');
      assert.deepEqual(await taskOptions(), expected[lang]);
      const after = await b.eval(() => [...document.querySelector('select[data-k=residualSeverity]').options].filter(o => o.value).map(o => o.value));
      assert.deepEqual(after, ['1', '2', '3', '4', '5']);
      await shot('supervisor-scale-' + lang);
    });
    const hazards = [1, 2, 3, 4, 5].map(value => ({ hazard: 'Synthetic harm ' + value, controls: 'Synthetic isolated fixture only; inspect and record verification',
      initialLikelihood: 5, initialSeverity: value, residualLikelihood: 1, residualSeverity: 1 }));
    const task = await sessions.supervisor.call('POST', '/api/tasks', {
      title: 'Synthetic Q02 scale preservation', description: 'Not actual work or HSE acceptance', permitTypeId: world.type.id,
      siteId: world.site.id, areaId: world.areas[0].id, plannedStartAt: new Date(Date.now() - 3600000).toISOString(),
      plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id], hazards
    });
    const before = await sessions.supervisor.get('/api/tasks/' + task.id);
    await t.test('Safety recommendation uses the same labels and submits unchanged numbers', async () => {
      await b.signIn(people.safety); await b.goto('/safety/review-queue/'); await language('ar'); await ui.theme('dark'); await ui.phone();
      await b.until(() => document.querySelectorAll('#taskHazardQueue .sp-th__row').length === 5, 'five task hazards');
      assert.deepEqual(await taskOptions(), expected.ar);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#taskHazardQueue select[data-k=initialSeverity]')].map(s => Number(s.value))), [1, 2, 3, 4, 5]);
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot('safety-scale-ar-dark-phone');
      await b.eval(() => document.querySelector('#taskHazardQueue .sp-th__actions .sp-btn--primary').click());
      await b.until(async id => (await (await fetch('/api/tasks/' + id)).json()).stage === 'RECOMMENDED', 'recommendation saved', task.id);
      const after = await sessions.supervisor.get('/api/tasks/' + task.id);
      const values = rows => rows.map(h => [h.initialLikelihood, h.initialSeverity, h.residualLikelihood, h.residualSeverity]);
      assert.deepEqual(values(after.hazards), values(before.hazards));
    });
    await sessions.supervisor.call('POST', '/api/tasks/' + task.id + '/release');
    await t.test('Worker inherits all five ratings locked, with unchanged scores and labels', async () => {
      await b.signIn(people.worker); await b.goto('/worker/create-permit/basic-info/?task=' + task.id); await language('ar');
      await b.until(() => !!document.getElementById('workTitle').value, 'assignment basic info');
      await b.eval(() => document.getElementById('basicInfoForm').requestSubmit());
      await b.until(() => location.pathname.includes('/risk-assessment/') && document.querySelectorAll('.hazard-card[data-baseline]').length === 5, 'inherited hazards');
      await b.eval(async () => { await SafePermitI18n.ready(); });
      const inherited = await b.eval(() => [...document.querySelectorAll('.hazard-card[data-baseline]')].map(card => ({
        severity: Number(card.querySelector('.initial-severity').value), likelihood: Number(card.querySelector('.initial-likelihood').value),
        label: card.querySelector('.initial-severity').selectedOptions[0].textContent,
        locked: [...card.querySelectorAll('select')].every(s => s.disabled)
      })));
      assert.deepEqual(inherited.map(h => h.severity), [1, 2, 3, 4, 5]);
      assert.deepEqual(inherited.map(h => h.likelihood * h.severity), [5, 10, 15, 20, 25]);
      assert.ok(inherited.every(h => h.locked));
      assert.deepEqual(inherited.map(h => h.label), expected.ar.severity.map(o => o.text));
      await shot('worker-inherited-scale-ar');
      await ui.expectNoCspViolation('risk scale');
    });
    assert.deepEqual(errors, []); console.log('Q02 evidence: ' + out);
  } finally { off(); await ui.stop(); }
});
