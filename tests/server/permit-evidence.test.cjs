const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('P2-A authoritative read-only evidence integrates all workspaces without authorizing work', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5341 });
  const { b, host, sessions, people } = ui;
  let off;
  const out = path.join(host.repo, 'docs/qa/p2-evidence'); fs.mkdirSync(out, { recursive: true });
  const loaded = () => b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence');
  const text = () => b.eval(() => document.querySelector('[data-sp-safety-evidence]').textContent);
  const refresh = async () => { await b.eval(() => document.querySelector('.sp-evidence button').click()); await loaded(); };
  async function shot(name) {
    await b.eval(() => document.querySelector('.sp-evidence').scrollIntoView({ block: 'start' }));
    const result = await b.command('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(result.data, 'base64'));
  }
  try {
    const made = await ui.permit('APPROVED'); const id = made.permit.id, number = made.permit.permitNumber;
    const endpoint = '/api/permits/' + id + '/safety-evidence';
    const baseline = await sessions.safety.get('/api/safety/review/' + id);
    const pages = { worker: 'worker/permit-details/', supervisor: 'supervisor/permit-details/', safety: 'safety/permit-details/', admin: 'admin/review-permit/' };

    await t.test('all four roles see authoritative status, existing checks, honest absence and their own working destinations in both languages', async () => {
      for (const [role, page] of Object.entries(pages)) {
        await b.signIn(people[role]); await b.goto('/' + page + '?id=' + number); await loaded();
        await ui.desktop(); await ui.language('en'); await ui.theme('light');
        assert.match(await text(), /Safety evidence & next steps/); assert.match(await text(), /do not by themselves authorize work/);
        assert.equal(await b.eval(() => document.querySelectorAll('[data-sp-safety-evidence]').length), 1);
        assert.equal(await b.eval(() => document.querySelectorAll('.sp-evidence details').length), 10);
        assert.equal(await b.eval(() => document.querySelectorAll('.sp-evidence input,.sp-evidence textarea,.sp-evidence form').length), 0);
        const projection = await sessions[role].get(endpoint);
        assert.equal(projection.permit.status, 'APPROVED'); assert.equal(projection.isAuthorizationDecision, false);
        assert.deepEqual(projection.legacySafetyReview, baseline);
        const links = await b.eval(() => [...document.querySelectorAll('.sp-evidence a')].map(a => a.href));
        assert.ok(links.every(url => new URL(url).pathname.startsWith('/' + role + '/')), role + ' links stay in workspace');
        for (const url of new Set(links)) {
          const result = await sessions[role].raw('GET', new URL(url).pathname + new URL(url).search);
          assert.equal(result.status, 200, url);
        }
        await shot(role + '-en-light-desktop');
        await ui.phone(); await ui.language('ar'); await ui.theme('dark');
        assert.match(await text(), /أدلة السلامة والخطوة التالية/);
        assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
        assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        await shot(role + '-ar-dark-phone');
        await ui.expectNoCspViolation(role);
      }
      await b.command('Emulation.setDeviceMetricsOverride', { width: 820, height: 1180, deviceScaleFactor: 1, mobile: false });
      assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
    });

    await t.test('missing/pending/verified/released isolation and expired competency match the original service; gates and stop history remain records', async () => {
      await b.signIn(people.safety); await b.goto('/safety/permit-details/?id=' + number); await loaded(); await ui.language('en');
      const type = (await sessions.admin.get('/api/permit-types')).find(t => t.id === made.permit.permitTypeId);
      await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
      let value = await sessions.safety.get(endpoint);
      assert.equal(value.legacySafetyReview.isolationMissing, true);
      await refresh(); assert.match(await text(), /LOTO isolation verification required/);
      const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'P2 isolation record', energyAndControlDetails: 'Equipment energy and locks documented for the test' });
      await refresh();
      value = await sessions.safety.get(endpoint); assert.equal(value.sections.find(s => s.key === 'isolations').items[0].state, 'PENDING');
      await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'Verified using the existing authorized API', expectedVersion: iso.version });
      await refresh(); value = await sessions.safety.get(endpoint); assert.equal(value.sections.find(s => s.key === 'isolations').items[0].state, 'VERIFIED');
      await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/release', { evidence: 'Released using the current authorized API', expectedVersion: iso.version + 1 });
      await refresh(); await b.eval(() => document.querySelector('[data-evidence-kind="isolations"]').open = true);
      assert.match(await text(), /CLOSED means released/);
      value = await sessions.safety.get(endpoint); assert.equal(value.sections.find(s => s.key === 'isolations').items[0].state, 'RECORDED');
      assert.equal(value.legacySafetyReview.eligible, true, 'existing released-record behavior is preserved');
      await sessions.safety.call('POST', '/api/safety/records/passports', { title: 'P2 expired competence', permitId: id, owner: people.worker.email, due: '2020-01-01', controls: 'Synthetic training evidence', status: 'Verified' });
      await sessions.safety.call('POST', '/api/safety/gates', { permit: id, title: 'Existing pending gate', requiredEvidence: 'Current required evidence' });
      const other = await ui.permit('PENDING_SUPERVISOR_REVIEW');
      await sessions.safety.call('POST', '/api/safety/records/conflicts', { title: 'Existing SIMOPS conflict', permitId: id, otherPermitId: other.permit.id, controls: 'Review this documented interface', status: 'Open' });
      await sessions.safety.call('POST', '/api/safety/stop-work', { permit: id, title: 'Existing unsafe condition', unsafeCondition: 'Unsafe conditions recorded for this test' });
      await refresh(); value = await sessions.safety.get(endpoint);
      assert.deepEqual(value.legacySafetyReview, await sessions.safety.get('/api/safety/review/' + id));
      for (const key of ['stopworks', 'suspensions', 'conflicts']) assert.equal(value.sections.find(s => s.key === key).items.length, 1);
      assert.equal(value.sections.find(s => s.key === 'passports').items[0].state, 'FAILED');
      await b.eval(() => document.querySelector('[data-evidence-kind="passports"]').open = true);
      assert.match(await text(), /competency record is expired/);
      await b.eval(() => document.querySelector('.sp-evidence button').focus());
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await loaded(); assert.equal(await b.eval(() => document.activeElement === document.querySelector('.sp-evidence button')), true);
      await b.eval(() => { const summary = document.querySelector('.sp-evidence summary'); summary.focus(); });
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      assert.equal(await b.eval(() => document.querySelector('.sp-evidence details').open), true);
    });

    await t.test('API failure, unknown status, stale refresh and session denial never leave permissive or old evidence visible', async () => {
      let scenario = 'error'; const actual = await sessions.safety.get(endpoint);
      off = b.on('Fetch.requestPaused', async event => {
        const payload = scenario === 'unknown' ? { ...actual, permit: { ...actual.permit, status: 'FUTURE_REVIEW' }, nextRole: null } : {};
        await b.command('Fetch.fulfillRequest', { requestId: event.params.requestId, responseCode: scenario === 'error' ? 503 : scenario === 'denied' ? 403 : 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(payload)).toString('base64') });
      });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/safety-evidence', requestStage: 'Request' }] });
      await b.eval(() => document.querySelector('.sp-evidence button').click());
      await b.until(() => document.querySelector('.sp-evidence__feedback').getAttribute('role') === 'alert', 'unavailable');
      assert.equal(await b.eval(() => document.getElementById('safetyEvidenceBody').hidden), true);
      await ui.language('ar'); assert.match(await text(), /الأدلة غير متاحة/);
      scenario = 'unknown'; await refresh(); assert.match(await text(), /FUTURE_REVIEW/);
      assert.equal(await b.eval(() => [...document.querySelectorAll('.sp-evidence a')].some(a => /activate|start-work/.test(a.href))), false);
      await b.eval(() => window.dispatchEvent(new Event('safepermit:safety-updated')));
      assert.equal(await b.eval(() => document.getElementById('safetyEvidenceBody').hidden), true);
      scenario = 'denied'; await b.eval(() => document.querySelector('.sp-evidence button').click());
      await b.until(() => document.querySelector('.sp-evidence__feedback').getAttribute('role') === 'alert', 'session denied');
      assert.match(await text(), /لا يمكن لهذه الجلسة/);
      off(); off = null; await b.command('Fetch.disable'); await refresh();
      await b.command('Page.reload'); await loaded(); await b.goto('/safety/history/'); await b.eval(() => history.back()); await loaded();
      await b.eval(() => history.forward()); await b.until(() => location.pathname === '/safety/history/', 'forward navigation');
      await b.eval(() => history.back()); await loaded();
    });

    await t.test('returned/rejected detail journeys, both review screens and corrected storage notice keep working', async () => {
      // New task type: the previous type intentionally requires LOTO in this scenario, so restore it through its existing API before creating later fixtures.
      const type = (await sessions.admin.get('/api/permit-types')).find(t => t.id === made.permit.permitTypeId);
      await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: false });
      for (const status of ['RETURNED', 'REJECTED']) {
        const item = await ui.permit(status); await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + item.permit.permitNumber); await loaded();
        const projection = await sessions.worker.get('/api/permits/' + item.permit.id + '/safety-evidence');
        assert.equal(projection.nextRole, status === 'RETURNED' ? 'WORKER' : null);
      }
      const review = await ui.permit('PENDING_SUPERVISOR_REVIEW'); await b.signIn(people.supervisor); await b.goto('/supervisor/review-permit/?id=' + review.permit.permitNumber); await loaded();
      await sessions.supervisor.call('POST', '/api/permits/' + review.permit.id + '/decision', { decision: 'approve', comment: 'Proceed to existing safety review' });
      await b.signIn(people.safety); await b.goto('/safety/review-permit/?id=' + review.permit.permitNumber); await loaded();
      await b.goto('/safety/risk-command-center/#isolations'); await ui.language('en');
      await b.until(() => document.getElementById('suite-record-scope')?.textContent.includes('All ten safety collections'), 'server storage notice');
      await ui.language('ar'); assert.match(await b.eval(() => document.getElementById('suite-record-scope').textContent), /مجموعات السلامة العشر/);
      assert.equal((await sessions.other.raw('GET', endpoint)).status, 404);
      const owner = host.createOwner(); await b.signIn(owner);
      assert.equal(await b.eval(async url => (await fetch(url)).status, endpoint), 403);
      await b.goto('/platform-owner/dashboard/'); assert.equal(await b.eval(() => document.querySelector('[data-sp-safety-evidence]') === null), true);
    });
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation();
  } finally { if (off) { off(); await b.command('Fetch.disable'); } await ui.stop(); }
});
