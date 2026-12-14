// Deterministic reproduction of the P7 billing test's DOM-exists/readiness race.
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');
const billingReady = require('../helpers/billing-ready.cjs');

test('billing controls become actionable only after the real billing response and handlers are ready', { timeout: 180000 }, async () => {
  const ui = await serverUi({ port: 5344 });
  const { b } = ui;
  let paused, release;
  const intercepted = new Promise(resolve => { release = resolve; });
  const off = b.on('Fetch.requestPaused', event => {
    const p = event.params;
    if (new URL(p.request.url).pathname === '/api/billing' && p.request.method === 'GET') {
      paused = p.requestId; release();
    } else b.command('Fetch.continueRequest', { requestId: p.requestId });
  });
  try {
    await b.signIn(ui.people.admin);
    await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/billing', requestStage: 'Request' }] });
    await b.goto('/admin/subscription/');
    await intercepted;
    assert.equal(await b.eval(() => !!document.getElementById('billingProfileForm')), true);
    assert.equal(await b.eval(() => document.querySelector('#billingProfileForm [type=submit]').disabled), true);
    let ready = false;
    const waiting = billingReady(b).then(() => { ready = true; });
    // Allow the readiness observation to reach the browser while the response is held.
    await b.eval(() => document.querySelector('#billingProfileForm [type=submit]').disabled);
    assert.equal(ready, false, 'the shared wait must not accept an existing but unready form');
    await b.command('Fetch.continueRequest', { requestId: paused }); paused = null;
    await b.command('Fetch.disable');
    await waiting;
    await b.eval(() => {
      const f = document.getElementById('billingProfileForm');
      f.elements.legalName.value = 'Readiness Fixture'; f.elements.billingEmail.value = 'billing@fixture.test';
      f.querySelector('[type=submit]').click();
    });
    await b.until(() => /Billing details saved/.test(document.getElementById('commercialFeedback').textContent), 'real billing save feedback');
    const stored = await ui.sessions.admin.get('/api/billing');
    assert.equal(stored.profile.legalName, 'Readiness Fixture');
    assert.equal(await b.eval(() => new URL(location.href).searchParams.has('legalName')), false);
    assert.deepEqual(b.errors, []);
  } finally {
    if (paused) await b.command('Fetch.continueRequest', { requestId: paused }).catch(() => {});
    off(); await ui.stop();
  }
});
