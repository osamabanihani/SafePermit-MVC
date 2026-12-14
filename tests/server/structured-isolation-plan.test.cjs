/* M3-b1: the structured isolation plan in the evidence panel and its Safety Officer dialog. Real host (feature switched on), real browser, throwaway SQL database.
   Recorded is never approved; names only for Safety Officers and administrators; drafts only for the Safety Officer. Arabic text here is unreviewed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const point = (label, energy = 'Electrical supply 400 V at panel 7') => ({ label, equipmentReference: 'MCC-4', locationText: 'Pump room', energyType: 'Electrical', energyDescription: energy, isolationMethod: null, requiredState: null, lockTagReference: null });
const on = { Safety__StructuredIsolation__Enabled: 'true' };

async function setup(ui) {
  const { sessions } = ui;
  const made = await ui.permit('APPROVED'); const id = made.permit.id, number = made.permit.permitNumber;
  const type = (await sessions.admin.get('/api/permit-types')).find(x => x.id === made.permit.permitTypeId);
  await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
  const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'M3b1 pump isolation', location: 'Pump room 4', energyAndControlDetails: 'Electrical supply locked at panel 4 (synthetic test text)' });
  return { id, number, iso };
}
const recordPlan = async (sessions, iso, points, note) => {
  const draft = await sessions.safety.call('POST', `/api/safety/isolations/${iso}/plan/drafts`, { basedOnRevision: null });
  const saved = await sessions.safety.call('PUT', `/api/safety/isolations/${iso}/plan/drafts/${draft.id}`, { expectedVersion: draft.version, points });
  return sessions.safety.call('POST', `/api/safety/isolations/${iso}/plan/drafts/${draft.id}/record`, { expectedVersion: saved.version, recordNote: note });
};

test('M3-b1 evidence panel: recorded plan for every role, names and drafts only where decided (EN/AR, phone widths)', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5393, env: on });
  const { b, sessions, people } = ui;
  const planText = () => b.eval(() => { const d = document.querySelector('[data-evidence-kind="isolations"]'); d.open = true; const p = d.querySelector('.sp-plan'); return p ? p.innerText.replace(/\s+/g, ' ') : ''; });
  const show = async (role, number) => {
    await b.signIn(people[role]); await b.goto('/' + role + (role === 'admin' ? '/review-permit/' : '/permit-details/') + '?id=' + number);
    await b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence');
    await b.until(() => { const p = document.querySelector('.sp-plan'); return p && p.getAttribute('aria-busy') !== 'true' && !/Reading the structured plan|جارٍ قراءة/.test(p.textContent); }, 'plan block read');
  };
  try {
    const { id, number, iso } = await setup(ui);
    await t.test('before anything is recorded: honest empty state, and only the Safety Officer is offered the action', async () => {
      for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
        await show(role, number); await ui.desktop(); await ui.language('en');
        const text = await planText();
        assert.match(text, /Structured plan No structured plan recorded/, role);
        assert.match(text, /This plan has not been approved by anyone in SafePermit/, role);
        assert.match(text, /does not change the isolation status or any permit gate/, role);
        const offered = await b.eval(() => [...document.querySelectorAll('.sp-plan button')].map(x => x.textContent.trim()));
        assert.deepEqual(offered, role === 'safety' ? ['Start structured plan'] : [], role);
      }
    });
    const plan = await recordPlan(sessions, iso.id, [point('Breaker 4A'), point('Valve V-12', 'Pressurized steam line')], 'Initial plan for the pump job');
    assert.equal(plan.revisionNumber, 1);
    await sessions.safety.call('POST', `/api/safety/isolations/${iso.id}/plan/drafts`, { basedOnRevision: 1 }).then(d => sessions.safety.call('PUT', `/api/safety/isolations/${iso.id}/plan/drafts/${d.id}`, { expectedVersion: d.version, points: [point('SECRET DRAFT POINT')] }));
    await t.test('recorded: revision, points, role; names for the officer and the administrator only; the draft only for the officer', async () => {
      const before = { review: await sessions.safety.get('/api/safety/review/' + id), status: (await sessions.safety.get('/api/permits/' + id)).status };
      for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
        await show(role, number); await ui.desktop(); await ui.language('en');
        const text = await planText();
        assert.match(text, /Revision 1, recorded .+ — recorded, not approved/, role);
        assert.match(text, /Recording requires the Safety Officer role\. The role is not stored with this revision\./, role);
        assert.match(text, /Breaker 4A/, role); assert.match(text, /Pressurized steam line/, role); assert.match(text, /Initial plan for the pump job/, role);
        assert.match(text, /Earlier verification is not linked to a plan revision/, role);
        assert.match(text, /not checked against any equipment or lock\/tag inventory/, role);
        assert.doesNotMatch(text.replace(/not approved|has not been approved by anyone in SafePermit/g, ''), /approv/i, role + ': never claims approval');
        if (role === 'safety' || role === 'admin') assert.ok(text.includes(people.safety.name), role + ' sees the recorder name'); else assert.ok(!text.includes(people.safety.name), role + ' must not see the name');
        assert.equal(text.includes('SECRET DRAFT POINT'), false, role + ': the draft is not shown in the panel');
        assert.equal(text.includes('An open draft exists'), role === 'safety', role);
        const offered = await b.eval(() => [...document.querySelectorAll('.sp-plan button')].map(x => x.textContent.trim()));
        assert.deepEqual(offered, role === 'safety' ? ['Edit structured plan'] : [], role);
        assert.equal(await b.eval(() => document.documentElement.innerText.includes('SECRET DRAFT POINT')), false, role + ': nowhere on the page');
      }
      assert.deepEqual(await sessions.safety.get('/api/safety/review/' + id), before.review, 'reading changes no review result');
      assert.equal((await sessions.safety.get('/api/permits/' + id)).status, before.status, 'nor the permit status');
    });
    await t.test('Arabic (unreviewed), RTL, dark and phone widths without horizontal scroll', async () => {
      for (const role of ['worker', 'safety', 'admin']) {
        await show(role, number); await ui.phone(); await ui.language('ar'); await ui.theme('dark');
        const text = await planText();
        assert.match(text, /الخطة المنظّمة/, role); assert.match(text, /مسجّلة وليست معتمدة/, role); assert.match(text, /لم يعتمد أحد هذه الخطة داخل SafePermit/, role);
        assert.match(text, /التحقق السابق غير مرتبط بنسخة من الخطة/, role);
        assert.equal(await b.eval(() => document.documentElement.dir), 'rtl', role);
        for (const width of [320, 390, 768]) {
          await b.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
          assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true, role + ' ' + width);
        }
        await ui.theme('light'); await ui.language('en'); await ui.desktop();
      }
      await ui.expectNoCspViolation('structured plan panel');
    });
  } finally { await ui.stop(); }
});

test('M3-b1 evidence panel with the feature OFF (the default): the legacy panel is unchanged; only an authorised viewer is told the plan is switched off', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5394 });
  const { b, sessions, people } = ui;
  try {
    const { id, number, iso } = await setup(ui);
    assert.equal((await sessions.safety.get(`/api/safety/isolations/${iso.id}/structured`)).available, false);
    for (const role of ['worker', 'safety']) {
      await b.signIn(people[role]); await b.goto('/' + role + '/permit-details/?id=' + number);
      await b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence');
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan').length), role === 'safety' ? 1 : 0, role);
    }
    assert.match(await b.eval(() => document.querySelector('.sp-plan').textContent), /switched off on this installation/);
    assert.equal(await b.eval(() => document.querySelectorAll('.sp-plan a, .sp-plan input, .sp-plan__points').length), 0, 'no plan content or editing while off');
    const itemFor = async role => (await sessions[role].get('/api/permits/' + id + '/safety-evidence')).sections.find(x => x.key === 'isolations').items[0];
    const item = await itemFor('safety'), legacy = await itemFor('worker');
    assert.equal('structured' in item, false, 'no plan summary while off');
    assert.equal('structuredUnavailable' in legacy, false, 'the worker keeps exactly the legacy shape');
    assert.deepEqual(item, { ...legacy, structuredUnavailable: 'DISABLED' }, 'the only difference for an authorised viewer is the reason');
    const write = await sessions.safety.raw('POST', `/api/safety/isolations/${iso.id}/plan/drafts`, { basedOnRevision: null });
    assert.equal(write.status, 503);
  } finally { await ui.stop(); }
});

test('M3-b1 Safety Officer dialog: draft, save, record with confirmation, retained input after 400 and 409, no duplicate record, keyboard and unsaved handling', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5395, env: on });
  const { b, sessions, people } = ui;
  const click = text => b.eval(t2 => { const n = [...document.querySelectorAll('.sp-plan__dialog button, .sp-plan button')].find(x => x.textContent.trim() === t2 && !x.disabled); if (!n) throw Error('no button ' + t2); n.click(); return true; }, text);
  const dialogText = () => b.eval(() => (document.querySelector('.sp-plan__dialog')?.innerText || '').replace(/\s+/g, ' '));
  const set = (selector, value) => b.eval(a => { const n = document.querySelector(a.s); n.value = a.v; n.dispatchEvent(new Event('input', { bubbles: true })); return true; }, { s: selector, v: value });
  try {
    const { id, number, iso } = await setup(ui);
    await b.signIn(people.safety); await b.goto('/safety/permit-details/?id=' + number); await ui.language('en'); await ui.desktop();
    await b.until(() => [...document.querySelectorAll('.sp-plan button')].some(x => x.textContent.trim() === 'Start structured plan'), 'start button');
    await click('Start structured plan');
    await b.until(() => /Start a new draft/.test(document.querySelector('.sp-plan__dialog')?.innerText || ''), 'dialog');
    assert.equal(await b.eval(() => document.querySelector('.sp-plan__dialog').getAttribute('aria-modal')), 'true');
    assert.equal(await b.eval(() => document.activeElement && document.querySelector('.sp-plan__dialog').contains(document.activeElement)), true, 'focus is inside the dialog');
    await click('Start a new draft');
    await b.until(() => !!document.querySelector('[data-field="recordNote"]'), 'draft editor');
    await click('Add point');
    await t.test('a too-short label is refused, the form stays open with every value retained and the first invalid field focused', async () => {
      await set('[data-field="points[0].label"]', 'ab'); await set('[data-field="points[0].energyDescription"]', 'Electrical supply 400 V at panel 7');
      await click('Save draft');
      await b.until(() => /Check the highlighted fields/.test(document.querySelector('.sp-plan__banner')?.textContent || ''), 'invalid banner');
      assert.equal(await b.eval(() => document.querySelector('[data-field="points[0].label"]').getAttribute('aria-invalid')), 'true');
      assert.equal(await b.eval(() => document.activeElement.getAttribute('data-field')), 'points[0].label');
      assert.equal(await b.eval(() => document.querySelector('[data-field="points[0].energyDescription"]').value), 'Electrical supply 400 V at panel 7');
    });
    await t.test('save, then another session changes the draft: the page keeps the entries, shows the stale banner and does not retry on its own', async () => {
      await set('[data-field="points[0].label"]', 'Breaker 4A'); await click('Save draft');
      await b.until(() => /Draft saved/.test(document.querySelector('.sp-plan__banner')?.textContent || ''), 'saved');
      const read = await sessions.safety.get(`/api/safety/isolations/${iso.id}/structured`);
      await sessions.safety.call('PUT', `/api/safety/isolations/${iso.id}/plan/drafts/${read.draft.id}`, { expectedVersion: read.draft.version, points: [point('Changed by someone else')] });
      await set('[data-field="points[0].label"]', 'My unsaved change'); await click('Save draft');
      await b.until(() => /changed while you were editing/.test(document.querySelector('.sp-plan__banner')?.textContent || ''), 'stale banner');
      assert.equal(await b.eval(() => document.querySelector('[data-field="points[0].label"]').value), 'My unsaved change', 'entries retained');
      const after = await sessions.safety.get(`/api/safety/isolations/${iso.id}/structured`);
      assert.equal(after.draft.points[0].label, 'Changed by someone else', 'nothing was overwritten or resent');
      await click('Show current version');
      assert.equal(await b.eval(() => document.querySelector('[data-field="points[0].label"]').value), 'Changed by someone else');
    });
    await t.test('Escape with unsaved changes asks first; keeping returns to the form', async () => {
      await set('[data-field="points[0].label"]', 'Edited again');
      await b.eval(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await b.until(() => /unsaved changes/.test(document.querySelector('.sp-plan__banner')?.textContent || ''), 'unsaved prompt');
      await click('Keep editing');
      assert.equal(await b.eval(() => document.querySelector('[data-field="points[0].label"]').value), 'Edited again');
    });
    await t.test('record asks for confirmation that says it is not an approval, records once even if clicked twice, and never changes the legacy isolation', async () => {
      const legacy = (await sessions.safety.get('/api/safety/isolations')).find(x => x.id === iso.id);
      await click('Record revision');
      await b.until(() => /does not approve it, apply any lock or change the isolation status/.test(document.querySelector('.sp-plan__banner')?.textContent || ''), 'confirmation');
      await b.eval(() => { const n = [...document.querySelectorAll('.sp-plan__dialog button')].find(x => x.textContent.trim() === 'Record'); n.click(); n.click(); return true; });
      await b.until(() => !document.querySelector('.sp-plan__dialog') && /Revision 1, recorded/.test(document.querySelector('.sp-plan')?.textContent || ''), 'recorded and the block refreshed').catch(async e => { throw Error(e.message + ' | dialog: ' + await dialogText() + ' | plan: ' + await b.eval(() => JSON.stringify([...document.querySelectorAll('.sp-plan')].map(x => x.innerText))) + ' | server: ' + JSON.stringify((await sessions.safety.get(`/api/safety/isolations/${iso.id}/structured`)).draft)); });
      const read = await sessions.safety.get(`/api/safety/isolations/${iso.id}/structured`);
      assert.equal(read.revisions.length, 1, 'exactly one revision despite the double click');
      assert.equal(read.currentRevision.points[0].label, 'Edited again');
      assert.deepEqual((await sessions.safety.get('/api/safety/isolations')).find(x => x.id === iso.id), legacy, 'the legacy isolation row is untouched');
      assert.equal(await b.eval(() => [...document.querySelectorAll('.sp-plan button')].map(x => x.textContent.trim()).join('|')), 'Edit structured plan');
      await ui.expectNoCspViolation('structured plan dialog');
    });
  } finally { await ui.stop(); }
});
