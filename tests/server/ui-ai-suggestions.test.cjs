/* Phase 14: the worker risk page must never present fixed text as an AI result, must keep working without AI, and must show clearly labelled proposals only when the server
   reports that AI is enabled (here: the deterministic mock, enabled through server settings; no vendor is contacted).
   Run: Configuration=Release node --test tests/server/ui-ai-suggestions.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

async function riskPage(ui, task) {
  const { b } = ui;
  await b.signIn(ui.people.worker);
  await b.goto('/worker/create-permit/basic-info/?task=' + task.id);
  await b.until(() => document.getElementById('workTitle') && document.getElementById('workTitle').value.length > 0, 'basic info from the task');
  await b.eval(() => SafePermitAccountData.storage.setItem('safePermitDraftBasicInfo', JSON.stringify({ workTitle: document.getElementById('workTitle').value, description: 'Replace a faulty contactor in the pump 3 panel.', permitType: 'elec' })));
  await b.goto('/worker/create-permit/risk-assessment/?task=' + task.id);
  await b.until(() => !!document.getElementById('aiAssistant') && !!document.getElementById('generateSuggestions'), 'risk page with suggestions card');
}

test('risk page suggestions are honest when AI is off', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5331 });
  const { b } = ui;
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const task = await ui.task({ title: 'Contactor replacement' });
    await riskPage(ui, task);

    await t.test('the card says suggestions are not enabled, never calls fixed text AI, and offers no request button', async () => {
      const card = await b.eval(() => ({ badge: document.getElementById('aiStatusBadge').textContent.trim(), heading: document.querySelector('#aiAssistant h2').textContent.trim(), off: !document.getElementById('aiOffNote').hidden, liveHidden: document.getElementById('aiLive').hidden, text: document.getElementById('aiAssistant').textContent }));
      assert.equal(card.badge, 'Not enabled'); assert.equal(card.heading, 'Hazard suggestions'); assert.equal(card.off, true); assert.equal(card.liveHidden, true);
      assert.doesNotMatch(card.text, /\bAI\b|Generated|Generating/i, 'no claim of AI or of a generated result on the card');
      assert.match(card.text, /not an analysis of this permit/);
      assert.equal(await b.eval(async () => (await (await fetch('/api/ai/status', { credentials: 'same-origin' })).json()).enabled), false);
    });

    await t.test('the general reminders appear at once (no fake analysis), are labelled as reminders and add editable hazards marked as reminders', async () => {
      const start = Date.now();
      await b.eval(() => document.getElementById('generateSuggestions').click());
      assert.equal(await b.eval(() => document.getElementById('aiSuggestions').hidden), false);
      assert.ok(Date.now() - start < 1500, 'revealed without an artificial delay');
      assert.equal(await b.eval(() => document.getElementById('generateSuggestions').getAttribute('aria-busy')), null);
      const types = await b.eval(() => [...document.querySelectorAll('#aiSuggestions .risk-ai-suggestion__type')].map(x => x.textContent.trim()));
      assert.deepEqual(types, ['General reminder: hazard', 'General reminder: hazard', 'General reminder: control']);
      const before = await b.eval(() => document.querySelectorAll('.hazard-card').length);
      await b.eval(() => document.querySelector('[data-add-suggestion]').click());
      await b.until(n => document.querySelectorAll('.hazard-card').length === n + 1, 'a hazard card was added', before);
      assert.equal(await b.eval(() => [...document.querySelectorAll('.hazard-card')].pop().dataset.source), 'reminder');
      assert.equal(await b.eval(() => document.querySelectorAll('.hazard-card.is-ai-added').length), 0, 'a reminder never gets the AI highlight');
    });

    await t.test('Arabic keeps right-to-left layout and the honest wording; phone and dark mode do not overflow', async () => {
      await ui.language('ar');
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      assert.equal(await b.eval(() => document.getElementById('aiStatusBadge').textContent.trim()), 'غير مفعّلة');
      assert.equal(await b.eval(() => document.querySelector('#aiAssistant h2').textContent.trim()), 'اقتراحات المخاطر');
      assert.doesNotMatch(await b.eval(() => document.getElementById('aiAssistant').textContent), /الذكاء الاصطناعي/);
      await ui.phone(); await ui.theme('dark');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
    });

    await t.test('the other pages no longer call fixed rules AI, and the manual workflow still works', async () => {
      await b.goto('/worker/dashboard/');
      await b.until(() => !!document.querySelector('[data-sp-nav-id]'), 'dashboard');
      assert.doesNotMatch(await b.eval(() => document.body.textContent), /AI Assistant|AI Pre-Submission|AI Safety Review/);
      await b.goto('/worker/create-permit/review-submit/?task=' + task.id);
      await b.until(() => !!document.getElementById('aiSafetyReviewCard'), 'review page');
      const text = await b.eval(() => document.getElementById('aiSafetyReviewCard').textContent);
      assert.doesNotMatch(text, /AI Safety Review|Run AI|\bAI\b/);
      assert.match(text, /Automated Permit Check/);
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('risk page with AI off');
    });
  } finally { await ui.stop(); }
});

test('risk page proposals appear, labelled, only when the server enables AI (mock provider)', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5332, env: { Ai__Enabled: 'true', Ai__Provider: 'mock', Ai__EvaluationReference: 'HARNESS-TEST' } });
  const { b, sessions } = ui;
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const task = await ui.task({ title: 'Contactor replacement' });
    await riskPage(ui, task);

    await t.test('the request control appears and proposals are labelled "Not verified" and added only on click', async () => {
      await b.until(() => !document.getElementById('aiLive').hidden, 'live block shown');
      assert.equal(await b.eval(() => document.getElementById('aiStatusBadge').textContent.trim()), 'Available');
      assert.equal(await b.eval(() => document.getElementById('aiOffNote').hidden), true);
      const hazardsBefore = await b.eval(() => document.querySelectorAll('.hazard-card').length);
      await b.eval(() => document.getElementById('requestAiSuggestions').click());
      await b.until(() => document.querySelectorAll('#aiLiveResults .risk-ai-suggestion').length >= 2, 'proposals listed');
      assert.equal(await b.eval(() => document.querySelectorAll('.hazard-card').length), hazardsBefore, 'nothing is added without a click');
      const labels = await b.eval(() => [...document.querySelectorAll('#aiLiveResults .risk-ai-suggestion__type')].map(x => x.textContent));
      assert.ok(labels.every(l => /Not verified/.test(l)), labels.join(' | '));
      await b.eval(() => document.querySelector('#aiLiveResults .risk-ai-suggestion button').click());
      await b.until(n => document.querySelectorAll('.hazard-card').length === n + 1, 'added as an editable hazard', hazardsBefore);
      assert.equal(await b.eval(() => [...document.querySelectorAll('.hazard-card')].pop().dataset.source), 'ai-unreviewed');
    });

    await t.test('asking changed no permit, and the server recorded the request without its content', async () => {
      const permits = await sessions.admin.get('/api/permits');
      assert.equal((permits.items || permits).length, 0, 'no permit was created or changed by asking');
      const audit = await sessions.admin.get('/api/admin/reports/audit?action=AI_SUGGESTIONS_REQUESTED&pageSize=10');
      assert.ok(audit.total >= 1);
      assert.doesNotMatch(JSON.stringify(audit.rows), /contactor|MOCK FIXTURE/i);
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('risk page with AI on');
    });
  } finally { await ui.stop(); }
});
