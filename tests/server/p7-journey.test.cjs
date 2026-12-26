const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('P7-A real Worker/Supervisor journeys on guarded disposable SQL', { timeout: 900000 }, async t => {
  // New runs must not overwrite the committed P7 delivery's historical evidence.
  // Prepare artifacts before starting SQL/browser fixtures, so an output error cannot leak them.
  const runs = path.resolve(__dirname, '../../docs/qa/p7-a/runs'); fs.mkdirSync(runs, { recursive: true });
  const out = fs.mkdtempSync(path.join(runs, 'run-'));
  const ui = await serverUi({ port: 5343 }), { b, sessions, people } = ui;
  const until = (fn, name, arg) => b.until(fn, name, arg);
  const cardText = () => b.eval(() => document.getElementById('taskList').textContent);
  const pageErrors = [], offErrors = b.on('Runtime.exceptionThrown', e => pageErrors.push(e.params.exceptionDetails.text));
  const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64')); };
  let off;
  try {
    const draft = await ui.permit('DRAFT', { title: 'Inspect the pump seal' });
    const returned = await ui.permit('RETURNED', { title: 'Repair the pump guard' });
    const active = await ui.permit('ACTIVE', { title: 'Maintain the cooling pump' });
    await ui.permit('APPROVED', { title: 'Awaiting activation only' });
    await ui.permit('STOPPED', { title: 'Unsafe conditions reported' });

    await t.test('worker filters, server drafts, correction and activation guidance remain distinct after refresh and relogin', async () => {
      await b.signIn(people.worker); await b.goto('/worker/tasks/');
      await until(() => document.querySelectorAll('.sp-worker-task').length === 5, 'five assignments');
      assert.match(await cardText(), /Awaiting activation/); assert.match(await cardText(), /Work must remain stopped/);
      // The row says it in two words; the task's own page explains it.
      await b.goto(await b.eval(() => { const a = [...document.querySelectorAll('.sp-worker-task')].find(x => x.textContent.includes('Awaiting activation only')).querySelector('[data-task-details]'); return a.pathname + a.search; }));
      await until(() => document.querySelectorAll('.sp-worker-task').length === 1, 'the approved task on its own page');
      assert.match(await cardText(), /Approved is not Active/);
      await b.goto('/worker/tasks/'); await until(() => document.querySelectorAll('.sp-worker-task').length === 5, 'five assignments again');
      const link = await b.eval(id => [...document.querySelectorAll('.sp-worker-task')].find(x => x.textContent.includes(id)).querySelector('.sp-worker-task__actions a').getAttribute('href'), draft.permit.permitNumber);
      assert.match(link, /create-permit\/basic-info\/\?task=/);
      await shot('after-worker-assignments');
      await b.goto('/worker/tasks/?view=returned'); assert.match(await cardText(), /Repair the pump guard/); assert.doesNotMatch(await cardText(), /Maintain the cooling pump/);
      await b.eval(() => { const s = document.querySelector('#taskSearch'); s.value = 'nothing-matches'; s.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.match(await cardText(), /No assignments match/);
      await b.eval(() => document.querySelector('#taskList button').click()); assert.equal(await b.eval(() => document.querySelectorAll('.sp-worker-task').length), 5);
      await b.goto('/worker/permit-details/?id=' + draft.permit.permitNumber);
      await until(() => !!document.querySelector('#permitJourney a'), 'draft next step');
      assert.match(await b.eval(() => permitJourney.textContent), /Complete your permit/); await shot('after-worker-draft');
      await b.goto('/worker/permit-details/?id=' + returned.permit.permitNumber); assert.match(await b.eval(() => permitJourney.textContent), /same review sequence/);
      await b.signOut(); await b.signIn(people.worker); await b.goto('/worker/tasks/?view=returned'); assert.match(await cardText(), /Repair the pump guard/);
      assert.equal((await sessions.worker.get('/api/permits/' + draft.permit.id)).status, 'DRAFT');
    });

    await t.test('worker report → supervisor queue/acknowledgment → Admin closure uses existing authenticated actions', async () => {
      await b.goto('/worker/permit-details/?id=' + active.permit.permitNumber);
      await until(() => !!document.querySelector('#workerCompletionReport form'), 'completion form');
      assert.match(await b.eval(() => document.querySelector('#permitJourney a').href), /#workerCompletionReport$/);
      await b.eval(() => document.getElementById('workerCompletionReport').scrollIntoView({ block: 'start' })); await shot('after-worker-final-report');
      await b.eval(() => {
        const f = document.querySelector('#workerCompletionReport form');
        const pick = (n, v) => f.querySelector('input[name="' + n + '"][value="' + v + '"]').click();
        pick('workCompleted', 'yes'); for (const n of new Set([...f.querySelectorAll('input[type=radio]')].map(x => x.name).filter(n => /^hazard\d+$/.test(n)))) pick(n, 'yes');
        pick('unplannedHad', 'none'); pick('incidentLevel', 'none'); f.elements.siteSafe.click(); f.requestSubmit();
      });
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).report?.status === 'SUBMITTED', 'report persisted', active.permit.id);
      await b.signIn(people.supervisor); await b.goto('/supervisor/assignments/?view=reports');
      await until(() => !!document.querySelector('a[href*="#supervisorCompletionReport"]'), 'report review destination');
      assert.match(await cardText(), /Maintain the cooling pump/); assert.doesNotMatch(await cardText(), /Inspect the pump seal/);
      assert.ok(await b.eval(() => !!document.querySelector('[data-sp-nav-id="completion"]')));
      assert.equal(await b.eval(() => document.querySelector('[data-sp-nav-id="completion"]').getAttribute('aria-current')), 'page');
      await b.eval(() => document.getElementById('taskListTitle').scrollIntoView({ block: 'start' })); await shot('after-supervisor-report-queue');
      await b.goto('/supervisor/permit-details/?id=' + active.permit.permitNumber);
      await until(() => [...document.querySelectorAll('#supervisorCompletionReport button')].some(x => /Acknowledge report/.test(x.textContent)), 'acknowledgment');
      assert.match(await b.eval(() => permitJourney.textContent), /Final report awaiting acknowledgment/);
      await b.eval(() => [...document.querySelectorAll('#supervisorCompletionReport button')].find(x => /Acknowledge report/.test(x.textContent)).click());
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).report?.status === 'ACKNOWLEDGED', 'acknowledged in SQL', active.permit.id);
      const refused = await sessions.supervisor.raw('POST', '/api/permits/' + active.permit.id + '/close', { note: 'Supervisor cannot close this permit.' }); assert.equal(refused.status, 403);
      const closed = await sessions.admin.call('POST', '/api/permits/' + active.permit.id + '/close', { note: 'Report acknowledged; site handback recorded.' }); assert.equal(closed.status, 'CLOSED'); assert.equal(closed.closedWithoutReport, false);
    });

    await t.test('failed release preserves scope inputs, blocks double clicks and never announces a rejected write as success', async () => {
      const hazards = [{ hazard: 'Sharp edges', controls: 'Guard sharp edges and verify gloves before inspection', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 }];
      const made = await sessions.supervisor.call('POST', '/api/tasks', { title: 'Release after verified recommendation', description: 'Inspect only the assigned pump with the planned controls.', permitTypeId: ui.world.type.id, siteId: ui.world.site.id, areaId: ui.world.areas[8].id, plannedStartAt: new Date(Date.now() + 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id], hazards });
      await sessions.safety.call('POST', '/api/tasks/' + made.id + '/recommendation', { hazards });
      await b.goto('/supervisor/assignments/'); await until(() => !!document.querySelector('.sp-task-hazards-field'), 'editor ready');
      await b.eval(() => { document.querySelector('#taskForm [name=title]').value = 'Unsaved scope retained'; });
      let writes = 0, fault = 403;
      off = b.on('Fetch.requestPaused', async e => {
        writes++; await b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: fault, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ code: 'FIXTURE_REFUSAL', message: 'Rejected fixture request' })).toString('base64') });
      });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/tasks/*/release', requestStage: 'Request' }] });
      for (fault of [403, 404, 409, 503]) {
        const before = writes;
        await b.eval(title => { const card = [...document.querySelectorAll('.sp-supervisor-task')].find(x => x.querySelector('h3').textContent === title); const button = [...card.querySelectorAll('button')].find(x => x.textContent === 'Release to workers'); button.dispatchEvent(new MouseEvent('click')); button.dispatchEvent(new MouseEvent('click')); }, made.title);
        await until(() => taskFeedback.getAttribute('role') === 'alert' && !document.querySelector('.sp-task-baseline [aria-busy="true"]'), 'refused release');
        assert.equal(writes, before + 1); assert.doesNotMatch(await b.eval(() => taskFeedback.textContent), /Task released\./);
        assert.equal(await b.eval(() => document.querySelector('#taskForm [name=title]').value), 'Unsaved scope retained');
        assert.equal((await sessions.supervisor.get('/api/tasks')).find(x => x.id === made.id).stage, 'RECOMMENDED');
      }
      await b.command('Fetch.disable'); off(); off = null;
    });

    await t.test('supervisor navigation, truthful draft counts, keyboard focus and responsive bilingual/themed views', async () => {
      await b.goto('/supervisor/assignments/'); await until(() => !!document.querySelector('.sp-task-hazards-field'), 'task editor');
      assert.match(await cardText(), /individual permits recorded/); assert.doesNotMatch(await cardText(), /permits submitted/);
      await b.eval(() => document.querySelector('.sp-task-page-actions button').focus()); await b.key('Tab');
      assert.equal(await b.eval(() => document.activeElement.hash), '#taskListTitle');
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      assert.equal(await b.eval(() => location.hash), '#taskListTitle');
      await shot('after-supervisor-assignments');
      for (const [role, route] of [['worker', '/worker/tasks/'], ['supervisor', '/supervisor/assignments/']]) {
        await b.signIn(people[role]); await b.goto(route);
        for (const [width, lang, theme] of [[390, 'ar', 'dark'], [768, 'en', 'light'], [1440, 'en', 'dark'], [390, 'en', 'light']]) {
          await b.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false }); await ui.language(lang); await ui.theme(theme);
          assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true, role + '/' + width + '/' + lang);
          assert.equal(await b.eval(() => document.documentElement.dir), lang === 'ar' ? 'rtl' : 'ltr');
          assert.ok(await b.eval(() => document.querySelector('.sp-task-page-actions button').getBoundingClientRect().height >= 44));
          if (width === 390 && lang === 'ar') await shot('after-' + role + '-ar-dark-phone');
        }
      }
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
    });

    await t.test('unavailable task/permit reads never look empty; retry and unknown-state display fail closed', async () => {
      await b.signIn(people.worker);
      let scenario = 'tasks', fault = 503;
      const tasks = await sessions.worker.get('/api/tasks');
      off = b.on('Fetch.requestPaused', async e => {
        const event = e.params, isTasks = new URL(event.request.url).pathname === '/api/tasks';
        if (!isTasks) return b.command('Fetch.continueRequest', { requestId: event.requestId });
        const injected = ['unknown', 'conflict'].includes(scenario);
        const payload = injected ? tasks.map(t => ({ ...t, permits: t.permits.map(p => ({ ...p, status: scenario === 'unknown' ? 'FUTURE_REVIEW' : 'DRAFT' })) })) : { code: 'UNAVAILABLE', message: 'Test fault' };
        await b.command('Fetch.fulfillRequest', { requestId: event.requestId, responseCode: injected ? 200 : fault, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(payload)).toString('base64') });
      });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/tasks', requestStage: 'Request' }] });
      for (fault of [403, 404, 409, 503]) {
        await b.goto('/worker/tasks/'); assert.equal(await b.eval(() => taskFeedback.getAttribute('role')), 'alert');
        assert.equal(await b.eval(() => document.querySelectorAll('#taskList a').length), 0); assert.ok(await b.eval(() => !!taskFeedback.querySelector('button')));
      }
      scenario = 'unknown'; await b.goto('/worker/tasks/');
      assert.match(await cardText(), /Unknown permit status/); assert.match(await cardText(), /No next action is available/);
      assert.equal(await b.eval(() => [...document.querySelectorAll('#taskList a')].some(a => /create-permit|review-permit|activate|resume/.test(a.href))), false);
      scenario = 'conflict'; await b.goto('/worker/tasks/');
      assert.equal(await b.eval(() => [...document.querySelectorAll('#taskList a')].filter(a => /create-permit/.test(a.href)).length), 1, 'only the matching real draft can be prepared; conflicting known states are not a fallback');
      await b.command('Fetch.disable'); off(); off = null;
      await b.eval(() => document.querySelector('.sp-task-page-actions button').click());
      await until(() => taskFeedback.dataset.state === 'ready', 'retry restores authoritative list');
      assert.doesNotMatch(await cardText(), /FUTURE_REVIEW/);
      await b.goto('/worker/tasks/?view=prepare');
      const history = await b.command('Page.getNavigationHistory'), prepareEntry = history.entries[history.currentIndex];
      assert.match(prepareEntry.url, /view=prepare/);
      await b.goto('/worker/tasks/?view=returned');
      const forwardHistory = await b.command('Page.getNavigationHistory'), returnedEntry = forwardHistory.entries[forwardHistory.currentIndex];
      await b.command('Page.navigateToHistoryEntry', { entryId: prepareEntry.id });
      await until(() => new URLSearchParams(location.search).get('view') === 'prepare' && document.querySelector('#taskList')?.textContent.includes('Inspect the pump seal'), 'back navigation and rendered draft'); assert.match(await cardText(), /Inspect the pump seal/);
      await b.command('Page.navigateToHistoryEntry', { entryId: returnedEntry.id });
      await until(() => new URLSearchParams(location.search).get('view') === 'returned' && document.querySelector('#taskList')?.textContent.includes('Repair the pump guard'), 'forward navigation and rendered correction'); assert.match(await cardText(), /Repair the pump guard/);
      assert.deepEqual(b.errors, []); assert.deepEqual(pageErrors, []); await ui.expectNoCspViolation('P7-A');
    });
  } finally { if (off) off(); offErrors(); await ui.stop(); }
});
