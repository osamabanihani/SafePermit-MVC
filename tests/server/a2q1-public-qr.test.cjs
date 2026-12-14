/* Defect A2-Q1 (report 34): the public QR verification page must not ask for the signed-in permit list, and so must not show a permit-list read error
   beside a correct verification result. Nothing on the server changes: /api/verify/permit stays anonymous and /api/permits stays refused without a session.
   Each case below is observed in a real browser against a real host on a throwaway database. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const LIST = /\/api\/permits(?:[/?]|$)/, VERIFY = /\/api\/verify\/permit\?/;
const READ_ERROR = /Permit statuses could not be loaded|تعذّر تحميل حالات التصاريح/;

test('A2-Q1: public QR verification does not request the private permit list', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5356 }), { b, people, sessions, host } = ui;
  const shots = path.resolve(__dirname, '../../docs/qa/a2-q1/screens'); fs.mkdirSync(shots, { recursive: true });
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.data, 'base64')); };
  const requests = [];
  await b.command('Network.enable');
  const off = b.on('Network.requestWillBeSent', e => requests.push(e.params.request.url));
  const prefer = language => b.eval(l => localStorage.setItem('safePermitLanguage', l), language);
  /** Loads the QR page fresh in a language and returns what a visitor sees and what the page requested. */
  async function scan(query, language, settled) {
    await b.goto('/permit-verify/' + query); await prefer(language);
    requests.length = 0;
    await b.goto('/permit-verify/' + query);
    await b.until(settled, 'verification outcome for ' + (query || '(no token)') + ' in ' + language);
    await ui.delay(600); // anything late (a deferred alert, a second request) has had time to appear
    const page = await b.eval(() => ({ lang: document.documentElement.lang, banner: !!document.getElementById('permitReadError'), alerts: document.querySelectorAll('[role="alert"]').length,
      text: document.body.innerText, heading: document.getElementById('id').textContent, details: document.getElementById('demo-details').textContent,
      mode: window.SafePermitData.mode, available: window.SafePermitData.permitsAvailable, listed: window.SafePermitData.readPermits().length }));
    return { ...page, list: requests.filter(u => LIST.test(u)), verify: requests.filter(u => VERIFY.test(u)) };
  }
  const clean = (seen, label) => {
    assert.equal(seen.mode, 'server', label + ': the page is in server mode');
    assert.equal(seen.banner, false, label + ': no permit-list error banner');
    assert.equal(seen.alerts, 0, label + ': no alert of any kind');
    assert.doesNotMatch(seen.text, READ_ERROR, label + ': no permit-list error wording');
    assert.deepEqual(seen.list, [], label + ': no request to /api/permits');
    assert.equal(seen.verify.length, 1, label + ': exactly one verification request');
    assert.equal(seen.available, false, label + ': the unloaded list is reported as unavailable, not as empty');
    assert.equal(seen.listed, 0, label + ': no permit record reaches the page');
  };
  const verified = () => /Verified by the server|تم التحقق من الخادم/.test(document.getElementById('demo-details').textContent);
  const refused = () => /Not verified|Unavailable|غير متحقق|غير متاح/.test(document.getElementById('id').textContent);
  const anonymous = url => fetch(host.origin + url, { headers: { Accept: 'application/json' } });

  try {
    const made = await ui.permit('ACTIVE', { title: 'A2-Q1 live standing' }), permit = made.permit;
    const token = new URL((await sessions.worker.get('/api/permits/' + permit.id + '/qr')).url).searchParams.get('t');
    const valid = '?t=' + encodeURIComponent(token);

    await t.test('the server boundaries are as before: the list refuses a visitor, verification answers one', async () => {
      assert.equal((await anonymous('/api/permits')).status, 401);
      const answer = await anonymous('/api/verify/permit?t=' + encodeURIComponent(token));
      assert.equal(answer.status, 200);
      const body = await answer.json();
      assert.equal(body.permitNumber, permit.permitNumber); assert.equal(body.status, 'ACTIVE'); assert.equal(body.authorized, true);
    });

    await t.test('requirements 1, 3, 4: a signed-out scan of a genuine code shows the live result and nothing else, in English and Arabic', async () => {
      const en = await scan(valid, 'en', verified);
      clean(en, 'valid/en');
      assert.equal(en.heading, permit.permitNumber);
      assert.match(en.details, /AUTHORIZED — the permit is Active within its time window/);
      await shot('valid-en-signed-out');
      const ar = await scan(valid, 'ar', verified);
      clean(ar, 'valid/ar');
      assert.equal(ar.lang, 'ar'); assert.equal(ar.heading, permit.permitNumber);
      assert.match(ar.details, /مصرّح — التصريح نشط ضمن وقته المحدد/);
      await shot('valid-ar-signed-out');
      // Switching language in place used to redraw the error; it must not bring one back.
      await ui.language('en'); await ui.delay(300);
      assert.equal(await b.eval(() => !!document.getElementById('permitReadError')), false, 'no banner after an in-place language switch');
      assert.deepEqual(requests.filter(u => LIST.test(u)), [], 'no list request after an in-place language switch');
    });

    await t.test('requirement 2: forged, unknown and missing codes keep their refusal, with no list request and no banner', async () => {
      const cases = [['forged', '?t=' + encodeURIComponent(permit.id + '.AAAAAAAAAAAAAAAAAAAAAA')], ['unknown', '?t=00000000-0000-0000-0000-000000000001.invalid'], ['malformed', '?t=x'], ['missing', '']];
      for (const [name, query] of cases) {
        const direct = await anonymous('/api/verify/permit' + (query || '?t='));
        assert.notEqual(direct.status, 200, name + ': the server does not verify it');
        for (const language of ['en', 'ar']) {
          const seen = await scan(query, language, refused), label = name + '/' + language;
          clean(seen, label);
          assert.doesNotMatch(seen.details, /Verified by the server|تم التحقق من الخادم|AUTHORIZED — the permit is Active|مصرّح — التصريح نشط/, label + ': never shown as verified');
          assert.doesNotMatch(seen.text, new RegExp(permit.permitNumber), label + ': no permit detail is shown');
        }
        if (name === 'forged') await shot('forged-ar-signed-out');
      }
    });

    await t.test('requirement 5: a signed-in scan shows the same result, still without the list', async () => {
      await b.signIn(people.worker);
      const seen = await scan(valid, 'en', verified);
      clean(seen, 'valid/signed-in');
      assert.equal(seen.heading, permit.permitNumber);
      assert.match(seen.details, /AUTHORIZED — the permit is Active within its time window/);
      await shot('valid-en-signed-in');
    });

    await t.test('requirement 7: a signed-in workspace page still loads the list and still reports a failed read', async () => {
      requests.length = 0;
      await b.goto('/worker/tasks/');
      await b.until(() => !!window.SafePermitData && document.readyState === 'complete', 'worker tasks page');
      assert.ok(requests.some(u => LIST.test(u)), 'the workspace page requests the permit list');
      assert.equal(await b.eval(() => window.SafePermitData.permitsAvailable), true);
      assert.equal(await b.eval(() => !!document.getElementById('permitReadError')), false);
      const pending = new Set();
      const stop = b.on('Fetch.requestPaused', e => { const p = b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: 500, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') }).catch(() => {}).finally(() => pending.delete(p)); pending.add(p); });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/permits', requestStage: 'Request' }] });
      try {
        await b.goto('/worker/tasks/');
        await b.until(() => !!document.getElementById('permitReadError'), 'the read error on a workspace page');
        assert.match(await b.eval(() => document.getElementById('permitReadError').textContent), READ_ERROR);
        assert.equal(await b.eval(() => window.SafePermitData.permitsAvailable), false);
      } finally { stop(); await Promise.all([...pending]); await b.command('Fetch.disable'); }
      await b.signOut();
    });

    await t.test('requirement 1: the result is the live standing — after a stop-work the same code is no longer authorized', async () => {
      await sessions.safety.call('POST', '/api/safety/stop-work', { permit: permit.permitNumber, title: 'Gas smell near the work', unsafeCondition: 'A gas smell was reported at the work area.' });
      const seen = await scan(valid, 'en', verified);
      clean(seen, 'stopped');
      assert.match(seen.details, /Verified by the server — not authorized/);
      assert.match(seen.details, /NOT AUTHORIZED/);
      assert.doesNotMatch(seen.details, /AUTHORIZED — the permit is Active/);
      await shot('stopped-en-signed-out');
      await ui.expectNoCspViolation('QR verification');
    });
  } finally { off(); await ui.stop(); }
});

test('A2-Q1: only the public QR page carries the mark, and only the server branch of the adapter reads it', () => {
  const www = path.resolve(__dirname, '../../src/SafePermit.Web/wwwroot');
  const marked = [];
  const { pages, pageSource } = require('./mvc-pages.cjs');
  for (const page of pages) if (/data-permit-list/.test(pageSource(page.alias))) marked.push(page.alias.slice(1));
  assert.deepEqual(marked, ['permit-verify/index.html']);
  assert.match(pageSource('permit-verify/index.html'), /<script src="\.\.\/shared\/js\/data-adapter\.js\?v=[\d.]+" data-permit-list="off"><\/script>/);
  const adapter = fs.readFileSync(path.join(www, 'shared/js/data-adapter.js'), 'utf8');
  const start = adapter.indexOf('function serverBindings()'), end = adapter.indexOf('const serverBound =');
  assert.ok(start > 0 && end > start);
  assert.equal(adapter.slice(0, start).includes('data-permit-list') || adapter.slice(end).includes('data-permit-list'), false, 'local mode never reads the mark');
  assert.equal(adapter.slice(start, end).split('data-permit-list').length - 1, 2, 'one comment and one read inside the server branch');
});
