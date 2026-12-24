'use strict';
/* Findings of the full permit cycle walked through the pages on 2026-12-24: a correction keeps the worker's own hazards and checklist answers
   and opens without a draft prompt, a dashboard names the task that waits for its reader, returning a task without a comment says what is
   missing, the confirmation of a sent task or report is on the screen, a returned permit is not called ready, the evidence panel does not
   link to the page it is on, and a stop-work case names who reported it. Real host, real browser, a throwaway database.
   Run: Configuration=Release node --test tests/server/ui-full-cycle.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');
const { CODES } = require('./harness.cjs');

test('the permit cycle as the people see it', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5455 });
  const { b, people, sessions, world } = ui;
  const open = async (url, ready) => { await b.goto(url); await b.until(() => !!(window.SafePermitI18n && window.SafePermitI18n.isReady()), 'dictionary'); if (ready) await b.until(ready, 'page content of ' + url); };
  // Each part signs in on its own, so one failed part does not decide the next.
  const enter = async person => { await b.command('Network.clearBrowserCookies'); await b.signIn(person); };
  const onScreen = text => b.eval(t => [...document.querySelectorAll('main *')].some(e => { if (e.children.length || !e.textContent.includes(t)) return false; const r = e.getBoundingClientRect(); return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight; }), text);
  const extra = { hazard: 'Smouldering after the work ends', controls: 'Omar keeps the fire watch for one hour', initialLikelihood: 3, initialSeverity: 4, residualLikelihood: 1, residualSeverity: 4 };
  const answers = CODES.map(item => ({ item, answer: item === 'loto' ? 'na' : 'yes', comment: item === 'loto' ? 'No stored energy on this task' : null }));
  /** A submitted permit with a hazard the worker added, returned by the supervisor. */
  const returned = async title => {
    const task = await ui.task({ title }), w = sessions.worker, permit = await w.call('POST', '/api/permits', { taskId: task.id });
    await w.call('PUT', `/api/permits/${permit.id}/details`, { plannedWorkerCount: 1 });
    await w.call('PUT', `/api/permits/${permit.id}/risk`, { hazards: [extra] });
    await w.call('PUT', `/api/permits/${permit.id}/checklist`, { answers });
    await w.call('POST', `/api/permits/${permit.id}/submit`);
    await sessions.supervisor.call('POST', `/api/permits/${permit.id}/decision`, { decision: 'return', comment: 'Name the extinguisher.' });
    return { task, permit: await w.get(`/api/permits/${permit.id}`) };
  };
  const hazard = { hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the work', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 };
  const plan = title => sessions.supervisor.call('POST', '/api/tasks', { title, description: title + ' as planned.', permitTypeId: world.type.id, siteId: world.site.id, areaId: world.areas[7].id,
    plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id], hazards: [hazard] });
  const needs = () => b.eval(() => { const c = document.querySelector('.spc-focus__col--needs'); return { figure: c.querySelector('.spc-focus__figure').textContent.trim(), text: c.innerText.replace(/\s+/g, ' '), links: [...c.querySelectorAll('a')].map(a => a.getAttribute('href')) }; });
  const deck = () => !!document.querySelector('.spc-focus__col--needs');
  try {
    await ui.desktop();
    const first = await returned('Weld pump bracket');

    await t.test('a correction opens ready to use and keeps the hazards and answers of the worker', async () => {
      await enter(people.worker);
      await open('/worker/permit-details/?id=' + first.permit.permitNumber, () => !!document.getElementById('correctionAction') && !document.getElementById('correctionAction').hidden);
      await b.eval(() => document.getElementById('correctionAction').click());
      await b.until(() => location.pathname.includes('basic-info') && !!window.SafePermitDraft && !!document.getElementById('basicInfoForm'), 'correction form');
      await ui.delay(500);
      assert.deepEqual(await b.eval(() => ({ locked: document.getElementById('basicInfoForm').inert, prompt: !document.getElementById('draftRecovery').hidden })), { locked: false, prompt: false });
      await b.eval(() => document.getElementById('basicInfoForm').requestSubmit());
      await b.until(() => location.pathname.includes('risk-assessment') && !!document.querySelector('.hazard-card'), 'risk step');
      await ui.delay(400);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('main input[id$=hazard-name]')].map(e => e.value)), ['Sparks and fire', extra.hazard]);
      await b.eval(() => [...document.querySelectorAll('main button')].find(x => /Continue to Safety Checklist/.test(x.textContent)).click());
      await b.until(() => location.pathname.includes('safety-checklist') && !!document.querySelector('main input[name=ppe]'), 'checklist step');
      await ui.delay(400);
      const list = await b.eval(() => ({ answered: document.querySelectorAll('main input[type=radio]:checked').length, confirmed: document.getElementById('workerConfirmation').checked }));
      assert.deepEqual(list, { answered: CODES.length, confirmed: false }, 'the answers are kept; the confirmation is given again');
      await b.eval(() => document.getElementById('workerConfirmation').click());
      await b.eval(() => [...document.querySelectorAll('main button')].find(x => /Continue to Review/.test(x.textContent)).click());
      await b.until(() => location.pathname.includes('review-submit') && !!document.getElementById('submitConfirmation'), 'review step');
      await ui.delay(400);
      await b.eval(() => { document.getElementById('submitConfirmation').click(); document.getElementById('submitPermitButton').click(); });
      for (let i = 0; i < 40 && (await sessions.worker.get(`/api/permits/${first.permit.id}`)).status === 'RETURNED_FOR_CORRECTION'; i++) await ui.delay(200);
      const saved = await sessions.worker.get(`/api/permits/${first.permit.id}`);
      assert.equal(saved.status, 'PENDING_SUPERVISOR_REVIEW');
      assert.deepEqual(saved.hazards.map(h => h.hazard).sort(), ['Smouldering after the work ends', 'Sparks and fire']);
    });

    await t.test('when the work details changed, earlier hazards are offered and the empty checklist is explained', async () => {
      const second = await returned('Grind flange');
      await enter(people.worker);
      await open('/worker/permit-details/?id=' + second.permit.permitNumber, () => !!document.getElementById('correctionAction') && !document.getElementById('correctionAction').hidden);
      await b.eval(() => document.getElementById('correctionAction').click());
      await b.until(() => location.pathname.includes('basic-info') && !!window.SafePermitDraft && !!document.getElementById('basicInfoForm'), 'correction form');
      // The evidence was given for other work details than the ones now in the form.
      await b.eval(() => { for (const key of ['safePermitDraftRiskAssessment', 'safePermitDraftSafetyChecklist']) { const s = window.SafePermitAccountData.storage, v = JSON.parse(s.getItem(key)); v.basicFingerprint = 'other details'; s.setItem(key, JSON.stringify(v)); } });
      await b.eval(() => document.getElementById('basicInfoForm').requestSubmit());
      await b.until(() => location.pathname.includes('risk-assessment') && !!document.querySelector('.hazard-card'), 'risk step');
      await b.until(() => /Add my earlier hazards/.test(document.querySelector('main').innerText), 'the offer of the earlier hazards');
      await b.eval(() => [...document.querySelectorAll('main button')].find(x => /Add my earlier hazards/.test(x.textContent)).click());
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('main input[id$=hazard-name]')].map(e => e.value)), ['Sparks and fire', extra.hazard]);
      await b.eval(() => [...document.querySelectorAll('main button')].find(x => /Continue to Safety Checklist/.test(x.textContent)).click());
      await b.until(() => location.pathname.includes('safety-checklist') && !!document.querySelector('main input[name=ppe]'), 'checklist step');
      assert.equal(await b.eval(() => document.querySelectorAll('main input[type=radio]:checked').length), 0);
      assert.match(await b.eval(() => document.querySelector('main').innerText), /work details changed.*answer every item again/i);
      assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'the notice does not push the page apart');
    });

    const task = await plan('Replace compressor valve');
    await t.test('the safety dashboard names a task that waits for a recommendation', async () => {
      await enter(people.safety); await open('/safety/dashboard/', deck);
      const seen = await needs();
      assert.equal(seen.figure, '1', seen.text); assert.doesNotMatch(seen.text, /Nothing needs your action/);
      assert.match(seen.text, /Recommend/); assert.ok(seen.links.some(h => /\/safety\/review-queue\//.test(h)), seen.links.join(' '));
      await ui.language('ar'); assert.match((await needs()).text, /توصي/); await ui.language('en');
    });

    await t.test('returning a task without a comment says what is missing and locks nothing', async () => {
      await open('/safety/review-queue/', () => !!document.querySelector('#taskHazardQueue article button'));
      const press = label => b.eval(l => [...document.querySelectorAll('#taskHazardQueue article button')].find(x => x.textContent.trim() === l).click(), label);
      await press('Return to supervisor'); await ui.delay(500);
      const seen = await b.eval(() => { const c = document.querySelector('#taskHazardQueue article'), f = c.querySelector('.sp-th__feedback'); return { message: f.textContent.trim(), role: f.getAttribute('role'), focus: document.activeElement.tagName, invalid: document.activeElement.getAttribute('aria-invalid'), locked: [...c.querySelectorAll('.sp-th__actions button')].some(x => x.disabled) }; });
      assert.match(seen.message, /comment/i); assert.doesNotMatch(seen.message, /could not be completed/);
      assert.deepEqual([seen.role, seen.focus, seen.invalid, seen.locked], ['alert', 'TEXTAREA', 'true', false]);
      await press('Recommend to supervisor');
      await b.until(() => /Recommended: Replace compressor valve/.test(document.getElementById('taskHazardQueue').textContent), 'recommended');
    });

    await t.test('the supervisor dashboard names a task to release, the worker dashboard a permit to prepare', async () => {
      await enter(people.supervisor); await open('/supervisor/dashboard/', deck);
      const seen = await needs();
      assert.match(seen.text, /Release/); assert.doesNotMatch(seen.text, /Nothing needs your action/); assert.ok(seen.links.some(h => /\/supervisor\/assignments\//.test(h)), seen.links.join(' '));
      await sessions.supervisor.call('POST', `/api/tasks/${task.id}/release`);
      await enter(people.worker); await open('/worker/dashboard/', deck);
      const mine = await needs();
      // Two tasks already have a permit; only the one just released still needs one.
      assert.match(mine.text, /Prepare your permit for a task ?1(\D|$)/, mine.text); assert.ok(mine.links.some(h => /\/worker\/tasks\//.test(h)), mine.links.join(' '));
      // "Grind flange" is still returned for correction: the worker's move, not a permit that is ready.
      assert.match(mine.text, /Your move/); assert.doesNotMatch(await b.eval(() => document.querySelector('main').innerText), /(^|\s)Ready(\s|$)/);
    });

    await t.test('the confirmation of a planned task is on the screen', async () => {
      await enter(people.supervisor); await open('/supervisor/assignments/#taskEditorTitle', () => !!document.querySelector('[name=workerIds]'));
      await b.eval(async v => {
        const f = document.querySelector('[name=workerIds]').closest('form'), set = (e, x) => { e.value = x; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
        const pick = (n, text) => set(f.elements[n], [...f.elements[n].options].find(o => o.textContent.trim() === text).value);
        set(f.elements.title, 'Paint the tank rail'); pick('permitType', 'Hot Work'); pick('siteId', 'North Plant'); pick('areaId', 'Stores');
        for (const k of ['startDate', 'startTime', 'endDate', 'endTime']) set(f.elements[k], v[k]);
        set(f.elements.description, 'Paint the rail of the tank.');
        const by = t => [...f.querySelectorAll('input,textarea,select')].find(e => (e.labels?.[0]?.textContent || '').trim().startsWith(t));
        set(by('Hazard and possible harm'), 'Fumes in the store'); set(by('Specific controls'), 'Open both doors and use a respirator');
        for (const [l, x] of [['Likelihood before', 3], ['Severity before', 3], ['Likelihood with', 1], ['Severity with', 3]]) set(by(l), x);
        f.querySelector('[name=workerIds]').click(); const send = f.querySelector('[type=submit]'); send.scrollIntoView({ block: 'end' }); send.click();
      }, (() => { const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10); return { startDate: day(2), startTime: '08:00', endDate: day(2), endTime: '12:00' }; })());
      await b.until(() => /Task saved and sent to the safety officer/.test(document.querySelector('main').innerText), 'task saved'); await ui.delay(900);
      assert.equal(await onScreen('Task saved and sent to the safety officer'), true);
    });

    const active = (await ui.permit('ACTIVE', { title: 'Weld tank ladder' })).permit;
    await t.test('the confirmation of a sent and of an acknowledged report is on the screen', async () => {
      await enter(people.worker);
      await open('/worker/permit-details/?id=' + active.permitNumber, () => !!document.querySelector('#workerCompletionReport form'));
      await b.eval(() => { const f = document.querySelector('#workerCompletionReport form'); for (const [n, v] of [['workCompleted', 'yes'], ['hazard0', 'yes'], ['unplannedHad', 'none'], ['incidentLevel', 'none']]) f.querySelector(`[name=${n}][value=${v}]`).click(); f.elements.siteSafe.click(); const s = f.querySelector('[type=submit]'); s.scrollIntoView({ block: 'center' }); s.click(); });
      await b.until(() => /Sent to your supervisor/.test(document.getElementById('workerCompletionReport').textContent), 'report sent'); await ui.delay(1500);
      assert.equal(await onScreen('Sent to your supervisor'), true, 'worker');
      await enter(people.supervisor);
      await open('/supervisor/permit-details/?id=' + active.permitNumber, () => /Acknowledge report/.test(document.getElementById('supervisorCompletionReport')?.textContent || ''));
      await b.eval(() => { const x = [...document.querySelectorAll('#supervisorCompletionReport button')].find(e => e.textContent === 'Acknowledge report'); x.scrollIntoView({ block: 'center' }); x.click(); });
      await b.until(() => /You acknowledged this report/.test(document.getElementById('supervisorCompletionReport').textContent), 'acknowledged'); await ui.delay(1500);
      assert.equal(await onScreen('You acknowledged this report'), true, 'supervisor');
    });

    await t.test('the evidence panel offers no link to the page it is on', async () => {
      const waiting = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'Cut old pipe' })).permit;
      await enter(people.supervisor);
      await open('/supervisor/review-permit/?id=' + waiting.permitNumber, () => document.querySelectorAll('.sp-evidence details').length > 0);
      const here = await b.eval(() => [...document.querySelectorAll('.sp-evidence a')].filter(a => new URL(a.href).pathname === location.pathname).length);
      assert.equal(here, 0);
      assert.ok(await b.eval(() => document.querySelectorAll('.sp-evidence a').length) > 0, 'the other links stay');
    });

    await t.test('a stop-work case names who reported it, not as its reviewer', async () => {
      await ui.permit('STOPPED', { title: 'Lift the motor' });
      await enter(people.safety); await open('/safety/risk-command-center/#stopworks', () => /Gas smell near the work/.test(document.querySelector('main').innerText));
      const row = await b.eval(() => { const table = [...document.querySelectorAll('main table')].find(x => /Gas smell near the work/.test(x.textContent)), heads = [...table.querySelectorAll('thead th')].map(h => h.textContent.trim()), cells = [...[...table.querySelectorAll('tbody tr')].find(r => /Gas smell/.test(r.textContent)).cells].map(c => (c.querySelector('strong') || c).textContent.trim()); return Object.fromEntries(heads.map((h, i) => [h, cells[i]])); });
      assert.match(row['Reported by'] || '', /Sara Safety/, JSON.stringify(row)); assert.doesNotMatch(row.Reviewer || '', /Sara Safety/, JSON.stringify(row));
    });
  } finally { await ui.stop(); }
});
