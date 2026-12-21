/* The permit check in the assistant panel, on permits taken through the real rules. No model is used.
   Run: Configuration=Release node --test tests/server/ui-assistant-check.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const CODES = ['ppe', 'isolation', 'loto', 'barricade', 'tools', 'access', 'lighting', 'emergency', 'housekeeping', 'toolbox'];
const FULL = { plannedWorkerCount: 2, workDetails: 'Replace the seal of the feed pump and test it.', toolsAndEquipment: 'Spanners and a torque wrench',
  requiredPpe: 'Helmet, gloves, goggles', emergencyInstructions: 'Stop, leave by the east gate and call the control room.' };

test('the permit check', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5355, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1', Assistant__RequestsPerMinute: '100' } });
  const { b } = ui;
  const s = ui.sessions;
  const ask = (who, question, extra = {}) => s[who].call('POST', '/api/assistant/chat', { question, language: 'en', ...extra });
  const text = a => (a.records || []).flatMap(r => (r.events || []).map(e => e.label + ': ' + (e.note || ''))).join('\n');
  const draft = a => (a.actions || []).find(x => x.form === 'return');
  const get = id => s.admin.get('/api/permits/' + id);
  const status = async (who, id, body) => { try { await s[who].call('POST', `/api/permits/${id}/decision`, body); return 200; } catch (e) { return Number(/-> (\d{3})/.exec(e.message)?.[1]) || e.message; } };
  /** A permit of the worker sent for review with these details and this LOTO answer. */
  const submitted = async (details, loto, area) => {
    const { permit } = await ui.permit('DRAFT', { area });
    await s.worker.call('PUT', `/api/permits/${permit.id}/details`, details);
    await s.worker.call('PUT', `/api/permits/${permit.id}/risk`, { hazards: [] });
    await s.worker.call('PUT', `/api/permits/${permit.id}/checklist`, { answers: CODES.map(item => ({ item, answer: item === 'loto' ? loto : 'yes', comment: loto === 'na' && item === 'loto' ? 'No stored energy on this task' : null })) });
    await s.worker.call('POST', `/api/permits/${permit.id}/submit`);
    return get(permit.id);
  };
  try {
    const thin = await submitted({ plannedWorkerCount: 1 }, 'na', ui.world.areas[0]);
    const clean = await submitted(FULL, 'yes', ui.world.areas[5]);

    await t.test('the reviewer of the step gets the findings and a return draft that the server accepts', async () => {
      const a = await ask('supervisor', 'check permit ' + thin.permitNumber);
      for (const word of ['Work details', 'Tools', 'PPE', 'Emergency']) assert.match(text(a), new RegExp(word));
      const card = draft(a);
      assert.ok(card, 'a return draft');
      assert.equal(card.url, '/supervisor/review-permit/?id=' + thin.permitNumber);
      const comment = card.fields[0].value;
      assert.ok(comment.length >= 5 && comment.length <= 500, String(comment.length));
      assert.doesNotMatch(a.answer, /\bsafe to|is safe\b/i);
    });

    await t.test('nobody else gets a return draft', async () => {
      for (const who of ['worker', 'safety', 'admin']) {
        const a = await ask(who, 'check permit ' + thin.permitNumber);
        assert.match(text(a), /Emergency/, who);
        assert.equal(draft(a), undefined, who);
      }
      assert.equal((await get(thin.id)).status, 'PENDING_SUPERVISOR_REVIEW');   // checking changes nothing
    });

    await t.test('what the check calls blocking is what the decision endpoint refuses', async () => {
      const first = await ask('supervisor', 'check permit ' + clean.permitNumber);
      assert.doesNotMatch(text(first), /Blocks approval/);
      assert.equal(await status('supervisor', clean.id, { decision: 'approve', comment: 'Checked for the test.' }), 200);
      // At the safety stage a LOTO answered "yes" needs a verified isolation, and there is none.
      const second = await ask('safety', 'check permit ' + clean.permitNumber);
      assert.match(text(second), /Blocks approval[\s\S]*LOTO/);
      assert.equal(await status('safety', clean.id, { decision: 'approve', comment: 'Checked for the test.' }), 409);
    });

    await t.test('the drafted reason returns the permit, and then the worker sees the notes before resending', async () => {
      const card = draft(await ask('supervisor', 'check permit ' + thin.permitNumber));
      assert.equal(await status('supervisor', thin.id, { decision: 'return', comment: card.fields[0].value }), 200);
      const a = await ask('worker', 'check my permit');
      assert.match(text(a), /Emergency/);
      // Several of one's own permits: nobody is told the decisions are theirs.
      assert.match(a.answer, /stay with the reviewers/);
      assert.equal(draft(a), undefined);
    });

    await t.test('two jobs in one area at one time are pointed out to the reviewer', async () => {
      const one = await submitted(FULL, 'na', ui.world.areas[7]);
      const two = await submitted(FULL, 'na', ui.world.areas[7]);
      assert.match(text(await ask('supervisor', 'check permit ' + one.permitNumber)), new RegExp(two.permitNumber));
    });

    await t.test('on the review page: one button, the return is chosen and written, nothing is sent', async () => {
      const permit = await submitted({ plannedWorkerCount: 1 }, 'na', ui.world.areas[9]);
      await ui.desktop();
      await b.signIn(ui.people.supervisor);
      // The link the assistant gives must be one the page accepts.
      const listed = (await ask('supervisor', 'what is waiting for me?')).records.find(r => r.number === permit.permitNumber);
      assert.ok(listed?.url, 'a link to the review page');
      await b.goto(listed.url);
      await b.until(number => document.querySelector('main')?.textContent.includes(number) && !document.querySelector('#reviewComment').disabled, 'permit shown', permit.permitNumber);
      await b.until(() => !!document.querySelector('.sp-assistant-check'), 'check button');
      await b.eval(() => document.querySelector('.sp-assistant-check').click());
      await b.until(() => !!document.querySelector('.sp-assistant__action .sp-assistant__go'), 'draft card');
      await b.eval(() => { window.__same = true; });
      await b.eval(() => document.querySelector('.sp-assistant__action .sp-assistant__go').click());
      await b.until(() => !!document.querySelector('#reviewComment').value, 'comment written');
      const seen = () => b.eval(() => ({ value: document.querySelector('#reviewComment').value, decision: document.querySelector('input[name=decision]:checked')?.value || null,
        count: document.querySelector('#commentCount').textContent }));
      const first = await seen();
      assert.equal(await b.eval(() => window.__same === true), true, 'the page was not reloaded');
      assert.equal(first.decision, 'return');
      assert.match(first.value, /Emergency/);
      assert.equal(first.count, String(first.value.length));
      assert.equal((await get(permit.id)).status, 'PENDING_SUPERVISOR_REVIEW');
      // Choosing to approve must not turn the drafted return reason into an approval note.
      await b.eval(() => document.querySelector('input[name=decision][value=approve]').click());
      assert.equal((await seen()).value, '');
      // Text the reviewer typed is left alone.
      await b.eval(() => { const c = document.querySelector('#reviewComment'); c.value = 'My own words'; c.dispatchEvent(new Event('input', { bubbles: true })); });
      await b.eval(() => document.querySelector('.sp-assistant-check').click());
      await b.until(() => document.querySelectorAll('.sp-assistant__action .sp-assistant__go').length > 1, 'second card');
      await b.eval(() => [...document.querySelectorAll('.sp-assistant__action .sp-assistant__go')].pop().click());
      await b.until(() => !!document.querySelector('.sp-assistant-filled'), 'note');
      assert.equal((await seen()).value, 'My own words');
      await ui.expectNoCspViolation('review page check');
    });

    await t.test('a draft is told what stops it going forward, and sending it is refused too', async () => {
      const { permit } = await ui.permit('DRAFT', { area: ui.world.areas[2] });
      await s.worker.call('PUT', `/api/permits/${permit.id}/details`, FULL);
      await s.worker.call('PUT', `/api/permits/${permit.id}/risk`, { hazards: [] });
      const a = await ask('worker', 'check permit ' + (await get(permit.id)).permitNumber);
      assert.match(text(a), /To fix before it can be approved[\s\S]*checklist/i);
      assert.doesNotMatch(text(a), /Blocks approval now/);
      await assert.rejects(s.worker.call('POST', `/api/permits/${permit.id}/submit`), /CHECKLIST_INCOMPLETE/);
    });

    await t.test('the safety and admin review pages take the draft the same way', async () => {
      const short = { ...FULL, emergencyInstructions: 'Run' };
      const permit = await submitted(short, 'na', ui.world.areas[4]);
      const stages = [
        { decider: 'supervisor', who: 'safety', page: '/safety/review-permit/', box: '#safetyComment', radio: 'safetyDecision', status: 'PENDING_SAFETY_REVIEW' },
        { decider: 'safety', who: 'admin', page: '/admin/review-permit/', box: '#adminComment', radio: 'adminDecision', status: 'PENDING_ADMIN_APPROVAL' },
      ];
      for (const stage of stages) {
        assert.equal(await status(stage.decider, permit.id, { decision: 'approve', comment: 'Checked for the test.' }), 200, stage.who);
        await b.signIn(ui.people[stage.who]);
        await b.goto(stage.page + '?id=' + permit.permitNumber);
        await b.until(([number, box]) => document.querySelector('main')?.textContent.includes(number) && document.querySelector(box) && !document.querySelector(box).disabled, 'permit shown', [permit.permitNumber, stage.box]);
        await b.until(() => !!document.querySelector('.sp-assistant-check'), 'check button');
        await b.eval(() => { window.__same = true; document.querySelector('.sp-assistant-check').click(); });
        await b.until(() => !!document.querySelector('.sp-assistant__action .sp-assistant__go'), stage.who + ' draft card');
        await b.eval(() => document.querySelector('.sp-assistant__action .sp-assistant__go').click());
        await b.until(box => !!document.querySelector(box).value, stage.who + ' comment written', stage.box);
        await b.until(box => !!document.querySelector(box).value, stage.who + ' comment written', stage.box);
        // The button sits with the box the reviewer writes in.
        assert.equal(await b.eval(box => document.querySelector('.sp-assistant-check').nextElementSibling?.contains(document.querySelector(box)), stage.box), true, stage.who);
        const seen = () => b.eval(([box, radio]) => ({ value: document.querySelector(box).value, decision: document.querySelector('input[name=' + radio + ']:checked')?.value || null,
          count: document.querySelector('#commentCount').textContent, same: window.__same === true }), [stage.box, stage.radio]);
        const first = await seen();
        assert.equal(first.decision, 'return', stage.who);
        assert.match(first.value, /Emergency/, stage.who);
        assert.equal(first.count, String(first.value.length), stage.who);
        assert.equal(first.same, true, stage.who);
        assert.equal((await get(permit.id)).status, stage.status);
        await ui.delay(600);
        const shot = await b.command('Page.captureScreenshot', { format: 'png' });
        if (process.env.SHOTS) require('node:fs').writeFileSync(process.env.SHOTS + '/check-' + stage.who + '.png', Buffer.from(shot.data, 'base64'));
        await b.eval(radio => document.querySelector('input[name=' + radio + '][value=approve]').click(), stage.radio);
        assert.equal((await seen()).value, '', stage.who);
      }
    });

    await t.test('a draft that cannot be placed says so', async () => {
      const permit = await submitted(FULL, 'na', ui.world.areas[1]);
      assert.equal(await status('supervisor', permit.id, { decision: 'approve', comment: 'Checked for the test.' }), 200);
      await b.signIn(ui.people.supervisor);
      await b.goto('/supervisor/review-permit/?id=' + permit.permitNumber);
      await b.until(() => document.querySelector('#reviewComment')?.disabled === true, 'read only');
      await b.eval(number => {
        sessionStorage.setItem('sp-assistant-prefill', JSON.stringify({ form: 'return', path: location.pathname, values: { comment: 'Old draft', number }, at: Date.now() }));
        document.dispatchEvent(new CustomEvent('safepermit:assistant-prefill'));
      }, permit.permitNumber);
      await b.until(() => /could not place the draft/.test(document.querySelector('.sp-assistant-filled')?.textContent || ''), 'note');
      assert.equal(await b.eval(() => document.querySelector('#reviewComment').value), '');
    });

    await t.test('the worker\'s link opens the permit too', async () => {
      const own = await submitted(FULL, 'na', ui.world.areas[6]);
      const link = (await ask('worker', 'check permit ' + own.permitNumber)).records[0].url;
      await b.signIn(ui.people.worker);
      await b.goto(link);
      await b.until(number => document.querySelector('main')?.textContent.includes(number), 'own permit shown', own.permitNumber);
      assert.equal(await b.eval(() => /permit not found/i.test(document.querySelector('main').textContent)), false);
    });
  } finally { await ui.stop(); }
});
