/* P7-B: real authenticated browser actions; harness owns only guarded disposable synthetic SQL. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('P7-B Safety and Admin journeys preserve LEGACY gates and recover safely', { timeout: 900000 }, async t => {
  const runs = path.resolve(__dirname, '../../docs/qa/p7-b/runs'); fs.mkdirSync(runs, { recursive: true });
  const out = fs.mkdtempSync(path.join(runs, 'run-'));
  const ui = await serverUi({ port: 5346 }), { b, sessions, people, world } = ui;
  const until = (fn, name, arg) => b.until(fn, name, arg);
  const exceptions = [], interceptionErrors = [], cancelledInterceptions = [], offErrors = b.on('Runtime.exceptionThrown', e => exceptions.push(e.params.exceptionDetails.text));
  const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64')); };
  const fault = async (pattern, status) => {
    let calls = 0; const pending = new Set();
    const off = b.on('Fetch.requestPaused', e => {
      calls++;
      const work = Promise.resolve().then(async () => {
        if (typeof status === 'function') return status(e.params);
        await b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify({ code: 'FIXTURE_REFUSAL', message: 'Synthetic refusal' })).toString('base64') });
      }).catch(error => {
        // Navigation/Fetch.disable can cancel a paused request. This protocol
        // event is not a delivered HTTP refusal and never counts as a pass.
        if (error.message === 'Invalid InterceptionId.') cancelledInterceptions.push('Browser cancelled a paused request');
        else interceptionErrors.push(error.message);
      }).finally(() => pending.delete(work));
      pending.add(work);
    });
    await b.command('Fetch.enable', { patterns: [{ urlPattern: pattern, requestStage: 'Request' }] });
    return { calls: () => calls, stop: async () => { off(); await Promise.all([...pending]); await b.command('Fetch.disable'); } };
  };
  let interception;
  try {
    await ui.desktop();
    const safety = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Inspect the pump isolation' })).permit;
    const pending = (await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'Final review of planned maintenance' })).permit;
    const approved = (await ui.permit('APPROVED', { title: 'Activation with a pending safety gate' })).permit;
    const gate = await sessions.safety.call('POST', '/api/safety/gates', { permit: approved.permitNumber, title: 'Confirm access barrier', requiredEvidence: 'Record barrier verification before activation.' });
    const active = (await ui.permit('ACTIVE', { title: 'Completed maintenance awaiting closure' })).permit;
    await sessions.worker.call('POST', `/api/permits/${active.id}/report`, { workCompleted: 'yes', hazards: active.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true, notes: 'Synthetic completion report.' });
    await sessions.supervisor.call('POST', `/api/permits/${active.id}/report/review`, { decision: 'acknowledge', comment: 'Reviewed completion evidence.' });
    const stopped = (await ui.permit('STOPPED', { title: 'Stop-work evidence awaiting review' })).permit;
    const task = await sessions.supervisor.call('POST', '/api/tasks', { title: 'Planned tank-area inspection', description: 'Review the proposed hazards before release to named workers.', permitTypeId: world.type.id, siteId: world.site.id, areaId: world.areas[6].id, plannedStartAt: new Date(Date.now() + 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 7200000).toISOString(), workerIds: [people.worker.id], hazards: [{ hazard: 'Uncontrolled access to the work area', controls: 'Supervisor checks barrier and access before the job.', initialLikelihood: 4, initialSeverity: 3, residualLikelihood: 1, residualSeverity: 3 }] });

    await t.test('EN/light desktop and AR/dark phone render review, evidence, controls, and native navigation without overflow', async () => {
      for (const role of ['safety', 'admin']) {
        await b.signIn(people[role]);
        for (const [lang, theme, width] of [['en', 'light', 1440], ['ar', 'dark', 390]]) {
          await b.command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
          await b.eval(([lang, theme]) => { localStorage.setItem('safePermitLanguage', lang); localStorage.setItem('safePermitTheme', theme); }, [lang, theme]);
          const routes = role === 'safety' ? [['queue', '/safety/review-queue/', '#taskHazardQueue [data-task-id]'], ['review', `/safety/review-permit/?id=${safety.permitNumber}`, '#permitJourney']] : [['control', '/admin/active-permits/', '.active-card'], ['review', `/admin/review-permit/?id=${pending.permitNumber}`, '#permitJourney']];
          for (const [name, route, selector] of routes) {
            await b.goto(route); await until(s => !!document.querySelector(s), 'current surface', selector);
            assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false, role + name + lang);
            assert.equal(await b.eval(() => document.documentElement.dir), lang === 'ar' ? 'rtl' : 'ltr');
            if(name==='review')await until(() => document.querySelector('.sp-evidence button')?.getAttribute('aria-disabled') === 'false', 'evidence settled');
            await shot(`after-${role}-${name}-${lang}`); await ui.expectNoCspViolation(role + name);
            if (name === 'review') {
              assert.ok(await b.eval(() => !!document.querySelector('#permitJourney a[href$="#permitDecision"]')));
              await b.eval(() => document.querySelector('#permitJourney a[href$="#permitDecision"]').focus());
              await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
              await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
              assert.equal(await b.eval(() => location.hash), '#permitDecision');
              assert.equal(await b.eval(() => document.activeElement.id), 'permitDecision', 'native fragment destination receives keyboard focus');
              await shot(`after-${role}-decision-${lang}`);
            }
          }
        }
      }
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
    });

    await t.test('task recommendation rejects repeated writes, retains inputs on 403/404/409/503 and refreshes before retry', async () => {
      await b.signIn(people.safety);
      for (const status of [403, 404, 409, 503]) {
        await b.goto('/safety/review-queue/'); await until(() => !!document.querySelector('#taskHazardQueue [data-task-id]'), 'task recommendation');
        await b.eval(() => { document.querySelector('#taskHazardQueue .sp-th__sub textarea').value = 'Review the planned access controls carefully.'; });
        interception = await fault('*/api/tasks/*/recommendation', status);
        await b.eval(() => { const button = document.querySelector('#taskHazardQueue .sp-btn--primary'); button.dispatchEvent(new MouseEvent('click', { bubbles: true })); button.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
        await until(() => !!document.querySelector('#taskHazardQueue [role="alert"]'), 'refusal feedback');
        assert.equal(interception.calls(), 1); assert.equal(await b.eval(() => document.querySelector('#taskHazardQueue .sp-th__sub textarea').value), 'Review the planned access controls carefully.');
        assert.equal(await b.eval(() => document.querySelector('#taskHazardQueue .sp-btn--primary').disabled), true);
        await interception.stop(); interception = null;
        await b.eval(() => document.querySelector('#taskHazardQueue [role="alert"] button').click());
        await until(() => !!document.querySelector('#taskHazardQueue .sp-btn--primary:not(:disabled)'), 'retry enabled after canonical refresh');
        assert.equal(await b.eval(() => document.querySelector('#taskHazardQueue .sp-th__sub textarea').value), 'Review the planned access controls carefully.');
      }
      await b.eval(() => document.querySelector('#taskHazardQueue .sp-btn--primary').click());
      await until(() => !document.querySelector('#taskHazardQueue [data-task-id]'), 'recommendation recorded');
      const taskNow = await sessions.supervisor.get('/api/tasks/' + task.id); assert.equal(taskNow.stage, 'RECOMMENDED');
      assert.equal((await sessions.worker.get('/api/tasks')).some(x => x.id === task.id), false, 'recommendation is not release');
      assert.match(await b.eval(() => taskHazardQueue.textContent), /supervisor must release/);
    });

    await t.test('Safety review conflict keeps rationale and requires reread; successful existing decision advances only to Admin review', async () => {
      await b.goto('/safety/review-permit/?id=' + safety.permitNumber);
      await until(() => !!document.querySelector('#permitJourney'), 'safety guidance');
      await b.eval(() => { document.querySelector('input[name=safetyDecision][value=approve]').click(); safetyComment.value = 'Recorded controls and evidence reviewed for this synthetic job.'; safetyConfirmation.click(); });
      interception = await fault('*/api/permits/*/decision', 409);
      await b.eval(() => { submitDecisionButton.click(); submitDecisionButton.dispatchEvent(new MouseEvent('click', { bubbles: true })); });
      await until(() => !!document.querySelector('#reviewMessage button'), 'stale review retry');
      assert.equal(interception.calls(), 1); assert.equal(await b.eval(() => submitDecisionButton.disabled), true);
      assert.match(await b.eval(() => safetyComment.value), /Recorded controls/);
      await interception.stop(); interception = null;
      await b.eval(() => document.querySelector('#reviewMessage button').click());
      await until(() => !document.querySelector('#submitDecisionButton').disabled, 'review refreshed');
      await b.eval(() => submitDecisionButton.click());
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).status === 'PENDING_ADMIN_APPROVAL', 'Safety advances to Admin only', safety.id);
    });

    await t.test('unavailable task reads are not empty; retry and return hand responsibility back to the assigned supervisor', async () => {
      const returned = await sessions.supervisor.call('POST', '/api/tasks', { title: 'Revise access planning', description: 'Inspect the proposed work area before releasing work.', permitTypeId: world.type.id, siteId: world.site.id, areaId: world.areas[7].id, plannedStartAt: new Date(Date.now() + 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 7200000).toISOString(), workerIds: [people.worker.id], hazards: [{ hazard: 'Uncontrolled access', controls: 'Supervisor inspects barriers before release.', initialLikelihood: 4, initialSeverity: 3, residualLikelihood: 1, residualSeverity: 3 }] });
      interception = await fault('*/api/tasks*', 503);
      await b.goto('/safety/review-queue/'); await until(() => !!document.querySelector('#taskHazardQueue [role=alert]'), 'task read unavailable');
      assert.equal(await b.eval(() => document.querySelectorAll('#taskHazardQueue [data-task-id]').length), 0);
      assert.match(await b.eval(() => taskHazardQueue.textContent), /not an empty queue/);
      await interception.stop(); interception = null;
      await b.eval(() => document.querySelector('#taskHazardQueue button').click());
      await until(() => !!document.querySelector('#taskHazardQueue [data-task-id]'), 'task read retry');
      await b.eval(() => { document.querySelector('#taskHazardQueue .sp-th__sub textarea').value = 'Clarify who verifies the access barriers before release.'; document.querySelector('#taskHazardQueue .sp-th__actions .sp-btn--secondary').click(); });
      await until(() => !document.querySelector('#taskHazardQueue [data-task-id]'), 'returned to supervisor');
      assert.equal((await sessions.supervisor.get('/api/tasks/' + returned.id)).stage, 'RETURNED');
      assert.match(await b.eval(() => taskHazardQueue.textContent), /assigned supervisor/);
    });

    await t.test('Admin approval is separate from activation; pending safety gates disable activation until authoritative recheck', async () => {
      await b.signIn(people.admin); await b.goto('/admin/review-permit/?id=' + pending.permitNumber);
      await until(() => !!document.querySelector('#permitJourney'), 'admin next step');
      await b.eval(() => { document.querySelector('input[name=adminDecision][value=approve]').click(); adminComment.value = 'Final review completed with recorded evidence.'; adminConfirmation.click(); submitDecisionButton.click(); });
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).status === 'APPROVED', 'approved not active', pending.id);
      await b.goto('/admin/active-permits/?status=approved&q=' + approved.permitNumber);
      await until(() => document.querySelector('[data-readiness][data-state="blocked"]'), 'pending safety gate blocks activation');
      assert.equal(await b.eval(() => document.querySelector('[data-action=activate]').disabled), true);
      await sessions.safety.call('POST', '/api/safety/gates/' + gate.id + '/verify', { evidence: 'Access barrier inspected and recorded.' });
      await b.eval(() => document.querySelector('[data-action=recheck]').click());
      await until(() => !!document.querySelector('[data-readiness][data-state="ready"]'), 'current checks ready');
      await b.eval(() => document.querySelector('[data-action=activate]').click());
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).status === 'ACTIVE', 'activated by existing endpoint', approved.id);
    });

    await t.test('closure inbox locates acknowledged report, records note and closes only through existing endpoint', async () => {
      await b.goto('/admin/active-permits/?view=closure');
      await until(() => !!document.querySelector('[data-action=close]'), 'closure worklist');
      assert.match(await b.eval(() => document.querySelector('.admin-active-header h1').textContent), /report|closure/i);
      assert.match(await b.eval(() => activePermitList.textContent), /remaining closure checks/);
      assert.equal(await b.eval(() => document.querySelector('[data-sp-nav-id=closure]')?.getAttribute('aria-current')), 'page');
      await shot('after-admin-closure-en');
      await b.eval(() => { document.querySelector('[data-action=close]').click(); const field = document.querySelector('.active-cancel textarea'); field.value = 'Work complete; site left safe after handback inspection.'; field.dispatchEvent(new Event('input', { bubbles: true })); });
      await ui.language('ar');
      assert.equal(await b.eval(() => document.querySelector('.active-cancel textarea').value), 'Work complete; site left safe after handback inspection.');
      await shot('after-admin-closure-ar'); await ui.language('en');
      await b.eval(() => document.querySelector('[data-action=confirm-close]').click());
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).status === 'CLOSED', 'closure persisted', active.id);
      await until(() => activePermitList.dataset.listState === 'ready' && activationFeedback.dataset.state === 'success', 'closure UI read completed');
      assert.equal((await sessions.worker.raw('POST', '/api/permits/' + active.id + '/close', { note: 'Unauthorized request' })).status, 403);
    });

    await t.test('failed permit reads have retry, never redraw cached actions through filtering; controlled resume preserves existing sequence', async () => {
      interception = await fault('*/api/permits', 503);
      await b.goto('/admin/active-permits/');
      await until(() => document.querySelector('#activePermitList')?.dataset.listState === 'error', 'unavailable list');
      await b.eval(() => { permitSearch.value = ''; permitSearch.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.equal(await b.eval(() => document.querySelectorAll('#activePermitList [data-action]').length), 0);
      await interception.stop(); interception = null;
      await b.eval(() => document.querySelector('#activePermitList button').click());
      await until(() => document.querySelector('#activePermitList')?.dataset.listState === 'ready', 'read retry');
      await b.signIn(people.safety); await b.goto('/safety/controlled-resume/');
      await until(() => !!document.querySelector('#stoppedList [data-next=close]'), 'stop remains effective');
      const stops = await sessions.safety.get('/api/safety/stop-work');
      for (const stop of stops) await sessions.safety.call('POST', '/api/safety/stop-work/' + stop.id + '/close', { evidence: 'Unsafe condition removed and inspected.', resumptionConditions: 'Revalidate safety before any restart.' });
      await b.goto('/safety/controlled-resume/?id=' + stopped.permitNumber);
      await until(() => !!document.querySelector('#stoppedList [data-next=request]'), 'request step');
      await b.eval(() => document.querySelector('#stoppedList button').click());
      await until(() => !document.querySelector('#request').disabled, 'eligible request');
      await shot('after-safety-resume-en');
      await b.eval(() => { reason.value = 'Condition resolved; request controlled revalidation.'; document.querySelector('#request').click(); });
      await until(() => !document.querySelector('#submit').disabled, 'pending HSE decision');
      await b.eval(() => { decision.value = 'approve'; notes.value = 'Evidence reviewed; return to existing safety review.'; document.querySelector('#submit').click(); });
      await until(async id => (await (await fetch('/api/permits/' + id)).json()).status === 'PENDING_SAFETY_REVIEW', 'formerly Active never resumes directly Active', stopped.id);
      await b.command('Emulation.setDeviceMetricsOverride', { width: 768, height: 1000, deviceScaleFactor: 1, mobile: false });
      await ui.language('ar'); await ui.theme('dark');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot('after-safety-resume-ar-tablet');
      await ui.expectNoCspViolation('resume');
    });
    await t.test('a completed recommendation stays completed while a second independent task write is pending', async () => {
      const tasks = [];
      for (const area of [world.areas[8], world.areas[9]]) tasks.push(await sessions.supervisor.call('POST', '/api/tasks', { title: 'Parallel recommendation ' + tasks.length, description: 'Inspect assigned access controls before releasing this task.', permitTypeId: world.type.id, siteId: world.site.id, areaId: area.id, plannedStartAt: new Date(Date.now() + 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 7200000).toISOString(), workerIds: [people.worker.id], hazards: [{ hazard: 'Uncontrolled access', controls: 'Supervisor verifies the barriers before work.', initialLikelihood: 4, initialSeverity: 3, residualLikelihood: 1, residualSeverity: 3 }] }));
      await b.signIn(people.safety); await ui.desktop(); await b.goto('/safety/review-queue/'); await ui.language('en');
      await until(() => document.querySelectorAll('#taskHazardQueue [data-task-id]').length === 2, 'two independent recommendations');
      let release; const held = new Promise(resolve => { release = resolve; }); let firstCalls = 0;
      interception = await fault('*/api/tasks/*/recommendation', async request => {
        if (request.request.url.includes(tasks[1].id)) await held;
        if (request.request.url.includes(tasks[0].id)) firstCalls++;
        await b.command('Fetch.continueRequest', { requestId: request.requestId });
      });
      try {
        await b.eval(ids => ids.forEach(id => document.querySelector('[data-task-id="' + id + '"] .sp-th__actions .sp-btn--primary').click()), tasks.map(x => x.id));
        await until(ids => document.querySelector('[data-task-id="' + ids[0] + '"]')?.getAttribute('aria-busy') === 'false' && document.querySelector('[data-task-id="' + ids[1] + '"]')?.getAttribute('aria-busy') === 'true', 'first persisted, second pending', tasks.map(x => x.id));
        assert.equal(await b.eval(id => document.querySelector('[data-task-id="' + id + '"] .sp-th__actions .sp-btn--primary').disabled, tasks[0].id), true, 'persisted task must not become actionable again');
        await b.eval(id => document.querySelector('[data-task-id="' + id + '"] .sp-th__actions .sp-btn--primary').dispatchEvent(new MouseEvent('click', { bubbles: true })), tasks[0].id);
        release(); await until(() => !document.querySelector('#taskHazardQueue [data-task-id]'), 'both recommendations persisted');
        assert.equal(firstCalls, 1);
        for (const task of tasks) assert.equal((await sessions.supervisor.get('/api/tasks/' + task.id)).stage, 'RECOMMENDED');
      } finally { release(); await interception.stop(); interception = null; }
    });
    assert.deepEqual(exceptions, []); assert.deepEqual(interceptionErrors, []); fs.writeFileSync(path.join(out, 'verification.json'), JSON.stringify({ syntheticOnly: true, runtimeExceptions: exceptions, interceptionErrors, cancelledInterceptions, realProviders: false, tests: 'See TAP for authoritative results' }, null, 2));
    console.log('P7-B screenshots: ' + out);
  } finally { if (interception) await interception.stop(); offErrors(); await ui.stop(); }
});
