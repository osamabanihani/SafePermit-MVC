/* Q03: confirmed Stop Work must update Worker details without a reload. Synthetic harness only. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('Worker details reflect confirmed stop and preserve input on refusal', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5365 }), { b, people, sessions } = ui;
  const base = path.resolve('docs/qa/committee-worker-stop-refresh-20261122');
  fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'run-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const shot = async name => {
    await b.eval(() => document.querySelector('.details-hero').scrollIntoView());
    const s = await b.command('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64'));
  };
  async function open(lang) {
    const { permit: p } = await ui.permit('ACTIVE');
    await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + p.permitNumber);
    await ui.language(lang); await ui.theme('light');
    await b.until(() => !!document.querySelector('#workerCompletionReport form') && !!document.querySelector('.sp-worker-stop textarea'), 'active controls');
    await b.eval(() => { window.__stopPageIdentity = 'same-document'; });
    return p;
  }
  const stop = () => b.eval(() => {
    const form = document.querySelector('.sp-worker-stop form');
    form.querySelector('textarea').value = 'Synthetic unsafe condition: stop this test only';
    form.requestSubmit(); form.requestSubmit();
  });
  try {
    await ui.desktop();
    await t.test('unrelated refresh leaves the report text, focus and selection intact', async () => {
      await open('en');
      const value = await b.eval(() => {
        document.querySelector('#workerNow a[href$="#workerCompletionReport"]').click();   // the report is folded; the worker opens it first
        const field = document.querySelector('#workerCompletionReport textarea[name=notes]');
        field.value = 'Unsent handback notes'; field.focus(); field.setSelectionRange(2, 8);
        window.dispatchEvent(new CustomEvent('safepermit:permits-updated'));
        return { text: field.value, connected: field.isConnected, focused: document.activeElement === field, start: field.selectionStart, end: field.selectionEnd };
      });
      assert.deepEqual(value, { text: 'Unsent handback notes', connected: true, focused: true, start: 2, end: 8 });
    });
    for (const lang of ['en', 'ar']) await t.test('confirmed stop updates all details without navigation: ' + lang, async () => {
      const p = await open(lang);
      if (lang === 'ar') { await ui.phone(); await ui.theme('dark'); }
      await shot('before-stop-' + lang);
      await stop();
      await b.until(() => document.querySelector('.sp-worker-stop textarea').disabled, 'stop confirmed');
      assert.equal((await sessions.admin.get('/api/permits/' + p.id)).status, 'STOPPED');
      assert.equal(await b.eval(() => window.__stopPageIdentity), 'same-document');
      assert.match(await b.eval(() => permitStatus.textContent), /Stopped|موقوف|إيقاف|متوقف/);
      assert.match(await b.eval(() => recordStatus.textContent), /Stopped|موقوف|إيقاف|متوقف/);
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport').hidden), true);
      assert.match(await b.eval(() => workerNextStep.textContent), /Do not resume|لا تستأنف/);
      assert.equal(await b.eval(() => document.querySelector('.sp-worker-stop button').disabled), true);
      await ui.language(lang === 'en' ? 'ar' : 'en'); await ui.language(lang);
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport').hidden), true);
      assert.equal(await b.eval(() => document.documentElement.dir), lang === 'ar' ? 'rtl' : 'ltr');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot('after-stop-' + lang);
      await ui.expectNoCspViolation('stop ' + lang);
    });
    for (const status of [403, 409, 503]) await t.test('HTTP ' + status + ' preserves Active state and reason, then allows retry', async () => {
      const p = await open('en');
      let calls = 0; const pending = [], failures = [];
      const unlisten = b.on('Fetch.requestPaused', e => {
        calls++;
        pending.push(b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: status,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
          body: Buffer.from(JSON.stringify({ code: 'FIXTURE_REFUSAL', message: 'Synthetic refusal' })).toString('base64') }).catch(e => failures.push(e.message)));
      });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/safety/stop-work', requestStage: 'Request' }] });
      try {
        await stop();
        await b.until(() => !!document.querySelector('.sp-worker-stop [role=alert]') && !document.querySelector('.sp-worker-stop button').disabled, 'refusal displayed');
        assert.equal(calls, 1); assert.deepEqual(failures, []);
        assert.equal((await sessions.admin.get('/api/permits/' + p.id)).status, 'ACTIVE');
        assert.equal(await b.eval(() => document.querySelector('.sp-worker-stop textarea').value), 'Synthetic unsafe condition: stop this test only');
        assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport').hidden), false);
        assert.match(await b.eval(() => permitStatus.textContent), /Active/);
      } finally { await Promise.all(pending); unlisten(); await b.command('Fetch.disable'); }
      await stop(); await b.until(() => document.querySelector('.sp-worker-stop textarea').disabled, 'retry confirmed');
      assert.equal((await sessions.admin.get('/api/permits/' + p.id)).status, 'STOPPED');
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport').hidden), true);
    });
    assert.deepEqual(errors, []);
    console.log('Q03 browser evidence: ' + out);
  } finally { off(); await ui.stop(); }
});
