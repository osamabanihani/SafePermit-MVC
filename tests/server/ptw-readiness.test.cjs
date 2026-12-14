const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { serverUi } = require('./ui-harness.cjs');

test('S5 readiness is read-only, bilingual, scoped, resilient and compatible with the pre-S4 database', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5340 });
  const { b, host, people, sessions } = ui;
  const out = path.join(host.repo, 'docs/qa/s5-ptw-readiness');
  let off;
  async function loaded() { await b.until(() => !document.getElementById('readinessReport').hidden, 'readiness result'); }
  async function shot(name) {
    fs.mkdirSync(out, { recursive: true });
    const dimensions = await b.eval(() => ({ width: innerWidth, height: document.documentElement.scrollHeight }));
    const result = await b.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true,
      clip: { x: 0, y: 0, width: dimensions.width, height: dimensions.height, scale: 1 } });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(result.data, 'base64'));
  }
  try {
    await b.signIn(people.admin);
    await t.test('real schema, zero grants and LEGACY are shown with no activation control', async () => {
      await b.goto('/admin/ptw-readiness/'); await loaded(); await ui.desktop(); await ui.language('en'); await ui.theme('light');
      const result = await sessions.admin.get('/api/ptw-readiness');
      assert.equal(result.lifecycle.effectiveMode, 'LEGACY');
      assert.equal(result.lifecycle.modeChangeAllowed, false);
      assert.equal(result.infrastructure.policiesAvailable, true);
      assert.equal(result.infrastructure.configurationAvailable, true);
      assert.ok(result.referencePermissions.every(row => row.present && row.roleGrantCount === 0));
      assert.equal(await b.eval(() => document.getElementById('effectiveMode').textContent), 'LEGACY');
      assert.equal(await b.eval(() => document.querySelectorAll('#readinessPermissions tr').length), 4);
      assert.equal(await b.eval(() => document.querySelectorAll('#readinessReport input,#readinessReport select,#readinessReport form').length), 0);
      assert.equal(await b.eval(() => document.querySelectorAll('#adminSidebar a[data-sp-nav-id="ptw-readiness"]').length), 1);
      assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await shot('readiness-en-light-desktop');
    });
    await t.test('Arabic RTL and phone layout keep controls and text readable; refresh works by keyboard', async () => {
      await ui.phone(); await ui.theme('dark'); await ui.language('ar');
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      assert.equal(await b.eval(() => document.getElementById('readyHeading').textContent), 'جاهزية دورة التصاريح');
      assert.equal(await b.eval(() => document.getElementById('refreshReadiness').textContent), 'تحديث فحص الجاهزية');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      await b.eval(() => { document.getElementById('sidebarOpen').focus(); document.getElementById('sidebarOpen').click(); });
      await b.until(() => document.getElementById('adminSidebar').classList.contains('is-open'), 'mobile navigation');
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await b.until(() => !document.getElementById('adminSidebar').classList.contains('is-open'), 'close mobile navigation');
      await b.eval(() => { const original = window.fetch; window.__readyCalls = 0; window.fetch = (...args) => { if (String(args[0]).includes('/api/ptw-readiness')) window.__readyCalls++; return original(...args); }; document.getElementById('refreshReadiness').focus(); });
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await b.until(() => window.__readyCalls === 1 && !document.getElementById('readinessReport').hidden, 'keyboard refresh');
      assert.equal(await b.eval(() => document.activeElement.id), 'refreshReadiness');
      await shot('readiness-ar-dark-phone');
    });
    await t.test('API errors and unsupported future DTOs hide the stale result and language switches immediately', async () => {
      let scenario = 'error';
      const real = await sessions.admin.get('/api/ptw-readiness');
      off = b.on('Fetch.requestPaused', async event => {
        const data = scenario === 'future' ? { ...real, lifecycle: { ...real.lifecycle, effectiveMode: 'STAGED', stagedActivationAvailable: true } } : {};
        await b.command('Fetch.fulfillRequest', { requestId: event.params.requestId, responseCode: scenario === 'error' ? 503 : 200,
          responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from(JSON.stringify(data)).toString('base64') });
      });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/ptw-readiness', requestStage: 'Request' }] });
      for (const value of ['error', 'future']) {
        scenario = value;
        await b.eval(() => document.getElementById('refreshReadiness').click());
        await b.until(() => !document.getElementById('readinessError').hidden, 'honest readiness error');
        assert.equal(await b.eval(() => document.getElementById('readinessReport').hidden), true);
        await ui.language('en'); assert.match(await b.eval(() => document.getElementById('readinessError').textContent), /could not be checked/);
        await ui.language('ar'); assert.match(await b.eval(() => document.getElementById('readinessError').textContent), /تعذّر التحقق/);
      }
      off(); off = null; await b.command('Fetch.disable');
      await b.eval(() => document.getElementById('refreshReadiness').click()); await loaded();
    });
    await t.test('missing S4/S5 is reported from actual disposable SQL metadata and LEGACY permits still work', async () => {
      assert.match(host.database, /^SafePermit_T_[0-9a-f]{8}$/);
      const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${host.database};Integrated Security=True;TrustServerCertificate=True`;
      const result = spawnSync('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', '20261106203634_AddEmailOutbox', '--project', 'src/SafePermit.Data', '--configuration', 'Release', '--no-build'],
        { cwd: host.repo, env: { ...process.env, SAFEPERMIT_CONNECTION: connection }, encoding: 'utf8', shell: process.platform === 'win32' });
      assert.equal(result.status, 0, 'only the isolated test database may be downgraded: ' + result.stderr);
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
      await b.eval(() => document.getElementById('refreshReadiness').click()); await loaded();
      const readiness = await sessions.admin.get('/api/ptw-readiness');
      assert.equal(readiness.infrastructure.policiesAvailable, false);
      assert.equal(readiness.infrastructure.configurationAvailable, false);
      assert.equal(readiness.infrastructure.missingMigrations.length, 5);   // S4, S5, the durable SIMOPS advisory tables, the structured isolation plan and its retention guard
      assert.equal(readiness.policies.documentCount, null);
      assert.equal(await b.eval(() => document.getElementById('missingMigrations').children.length), 5);
      assert.equal(await b.eval(() => document.getElementById('effectiveMode').textContent), 'LEGACY');
      await shot('readiness-missing-s4-en-desktop');
      const made = await ui.permit('PENDING_SUPERVISOR_REVIEW');
      assert.equal((await sessions.admin.get('/api/permits/' + made.permit.id)).status, 'PENDING_SUPERVISOR_REVIEW');
      await b.goto('/admin/settings/');
      assert.equal((await sessions.admin.get('/api/settings')).defaultPermitValidity, 8);
      assert.equal((await sessions.worker.raw('GET', '/api/ptw-readiness')).status, 403);
      await b.signIn(people.worker); await b.goto('/worker/tasks/');
      assert.equal(await b.eval(() => !!document.getElementById('taskList')), true);
      assert.equal(await b.eval(() => !!document.querySelector('#workerSidebar a[data-sp-nav-id="ptw-readiness"]')), false);
    });
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation();
  } finally { if (off) { off(); await b.command('Fetch.disable'); } await ui.stop(); }
});
