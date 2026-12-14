const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('empty owner invoices name the agreement destination in both languages and navigate without writing records', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5363, env: { Demo__Enabled: 'true', Demo__ReleaseReference: 'committee-phase2-owner-copy', Email__DispatchIntervalSeconds: '0', Payments__ReconcileIntervalSeconds: '0' } }), { b, host, sessions } = ui;
  const base = path.resolve('docs/qa/committee-phase2-ui-20261121'); fs.mkdirSync(base, { recursive: true }); const out = fs.mkdtempSync(path.join(base, 'owner-copy-'));
  const rows = [];
  try {
    const owner = host.createOwner(), api = host.session(); await api.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
    const before = await api.get('/api/owner/commercial-snapshot');
    await b.goto('/platform-owner/login/'); await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner login');
    await b.eval(owner => { ownerEmail.value = owner.email; ownerPassword.value = owner.password; ownerSignInForm.requestSubmit(); }, owner);
    await b.until(() => location.pathname.endsWith('/platform-owner/dashboard/'), 'owner dashboard');
    for (const lang of ['en', 'ar']) for (const theme of ['light', 'dark']) {
      await b.eval(theme => localStorage.setItem('safePermitTheme', theme), theme); await ui.language(lang); await b.goto('/platform-owner/invoices/');
      await b.until(() => !!document.querySelector('#ownerContent .sp-owner__empty a'), 'empty invoice prerequisite');
      await b.eval(async () => { await document.fonts.ready; await window.SafePermitPageLoader?.done; });
      for (const width of [1440, 768, 390]) {
        await b.command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
        const state = await b.eval(() => { const link = document.querySelector('#ownerContent .sp-owner__empty a'); return { text: link.textContent.trim(), route: new URL(link.href).pathname, lang: document.documentElement.lang, dir: document.documentElement.dir, theme: document.documentElement.dataset.theme, width: innerWidth, scrollWidth: document.documentElement.scrollWidth }; });
        assert.equal(state.text, lang === 'ar' ? 'الاتفاقات والتجديدات' : 'Agreements and renewals');
        assert.equal(state.route, '/platform-owner/subscriptions/'); assert.equal(state.theme, theme); assert.ok(state.scrollWidth <= width + 1);
        rows.push(state);
        if (width === 390 && lang === 'ar' && theme === 'dark') { const shot = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, 'owner-invoices-clear-action-ar.png'), Buffer.from(shot.data, 'base64')); }
      }
    }
    await b.eval(() => document.querySelector('#ownerContent .sp-owner__empty a').click());
    await b.until(() => location.pathname.endsWith('/platform-owner/subscriptions/') && !!document.querySelector('#ownerContent .sp-owner__empty'), 'actual agreement destination');
    const after = await api.get('/api/owner/commercial-snapshot');
    for (const key of ['companies', 'quotes', 'subscriptions', 'invoices', 'payments']) assert.equal(after[key].length, before[key].length, key + ' unchanged');
    assert.equal((await sessions.admin.raw('GET', '/api/owner/commercial-snapshot')).status, 403);
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation('owner empty prerequisite');
    fs.writeFileSync(path.join(out, 'states.json'), JSON.stringify(rows, null, 2)); console.log('Owner empty-state evidence: ' + out);
  } finally { await ui.stop(); }
});
