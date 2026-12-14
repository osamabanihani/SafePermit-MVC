/* End-to-end check of server mode in a real browser: real Kestrel host, real SQL Server, real installer command.
   Uses a THROWAWAY database (SafePermit_E2E_xxxxxxxx, dropped at the end). Never touches SafePermit_Dev. All accounts are synthetic.
   Usage: node tools/e2e-server-mode.cjs   (needs Node 22+, Chrome or Edge, dotnet, local SQL Server with Windows auth) */
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const repo = path.resolve(__dirname, '..');
const { launch } = require(path.join(repo, 'tests/helpers/browser.cjs'));
const { startAppHost, preflight } = require(path.join(repo, 'tests/helpers/app-host.cjs'));
const database = 'SafePermit_E2E_' + crypto.randomBytes(4).toString('hex');
const server = process.env.SAFEPERMIT_TEST_SERVER || 'localhost';
const connection = `Server=${server};Database=${database};Integrated Security=True;TrustServerCertificate=True`;
const port = 5291, origin = `http://127.0.0.1:${port}`;
const outDir = path.join(repo, 'docs/qa/server-mode'); fs.mkdirSync(outDir, { recursive: true });
const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); };
const delay = ms => new Promise(r => setTimeout(r, ms));
let host, databaseStarted = false;
function run(cmd, args, options = {}) { return spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', ...options }); }

(async () => {
  let b;
  try {
    await preflight({ repo, port, env: process.env });   // an occupied port is refused before anything is built or created
    let r = run('dotnet', ['build', 'src/SafePermit.Web', '-nologo', '-v', 'q']); if (r.status) throw Error('build failed\n' + r.stdout);
    databaseStarted = true;
    r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } });
    if (r.status) throw Error('migrate failed\n' + r.stdout + r.stderr);
    const env = { ...process.env, ConnectionStrings__SafePermit: connection, Auth__Mode: 'server', ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin, Auth__LoginRateLimitPerMinute: '1000', SAFEPERMIT_FIRST_ADMIN_PASSWORD: 'E2e-Admin-Pass-1' };
    r = run('dotnet', ['run', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', '--create-first-admin'], { env, input: 'admin@e2e.test\nE2E Admin\n' });
    check('installer creates the first admin', r.status === 0 && /first administrator was created/.test(r.stdout), r.stdout + r.stderr);
    host = await startAppHost({ repo, port, env, database, attempts: 60, intervalMs: 500 });

    b = await launch(repo);
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    const { go, until } = require('./e2e-browser-waits.cjs').browserWaits(b, origin);
    const where = () => b.eval(() => location.pathname + location.search);
    const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(s.data, 'base64')); };
    async function signInThroughPage(email, password) {
      await go('/auth/login/');
      await b.eval(({ email, password }) => { const e = document.getElementById('email'), p = document.getElementById('password'); e.value = email; p.value = password; e.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('loginForm').requestSubmit(); }, { email, password });
    }

    // anonymous
    await go('/admin/dashboard/');
    let at = await where();
    check('anonymous visitor is redirected from /admin/ to sign-in', /^\/auth\/login\//.test(at) && /sign-in-required/.test(at), at);
    check('the sign-in page has no demo identity, quick role button or demo notice', await b.eval(() => !document.querySelector('[data-demo-role], .auth-demo, [data-sp-demo-only], #demoNotice')), 'demo markup present');
    check('sign-in page explains why', (await b.eval(() => document.getElementById('authMessage').textContent)).length > 5, '');
    await shot('login-server-mode');

    // wrong password then admin
    await signInThroughPage('admin@e2e.test', 'Wrong-Pass-1');
    await until(() => /incorrect/i.test(document.getElementById('authMessage').textContent), 'error message');
    check('wrong password shows the generic error and stays on sign-in', /^\/auth\/login\//.test(await where()), await where());
    await signInThroughPage('admin@e2e.test', 'E2e-Admin-Pass-1');
    await until(() => /\/admin\/dashboard\//.test(location.pathname), 'admin dashboard');
    check('admin signs in and reaches the Admin dashboard', true);
    check('admin cannot open the worker workspace (sent to own dashboard)', await (async () => { await go('/worker/dashboard/'); return /\/admin\/dashboard\//.test(await where()); })(), await where());
    check('server identity cookie shows the signed-in name', await b.eval(() => SafePermitAccounts.sessionAccount()?.name === 'E2E Admin' && SafePermitAccounts.sessionAccount()?.workspaceRole === 'admin'), '');

    // Sites & Areas page backed by the database
    await go('/admin/sites-areas/');
    await until(() => document.getElementById('sitesEmpty') && !document.getElementById('sitesEmpty').hidden, 'empty sites list');
    check('Sites & Areas starts empty in server mode (no sample sites)', await b.eval(() => document.getElementById('totalSites').textContent.trim() === '0' && !/Factory A|Plant B/.test(document.body.textContent)), '');
    const submitSite = (name, code) => b.eval(({ name, code }) => { document.getElementById('addSiteButton').click(); document.getElementById('siteName').value = name; document.getElementById('siteCode').value = code; document.getElementById('siteStatus').value = 'Active'; document.getElementById('siteDescription').value = 'E2E'; document.getElementById('siteForm').requestSubmit(); }, { name, code });
    await submitSite('Factory E2E', 'fac-e2e');
    await until(() => /Factory E2E/.test(document.getElementById('sitesList').textContent) && document.getElementById('siteModal').hidden, 'site saved');
    check('a site added in the page is stored by the server', await b.eval(async () => (await (await fetch('/api/sites?includeInactive=true')).json()).some(s => s.code === 'FAC-E2E')), '');
    await submitSite('Duplicate', 'FAC-E2E');
    await until(() => /already exists/i.test(document.getElementById('siteCodeError').textContent), 'duplicate message');
    check('a duplicate site code is refused by the server and the form stays open', await b.eval(() => !document.getElementById('siteModal').hidden), '');
    await b.eval(() => document.querySelector('[data-close-site-modal]').click());
    const siteId = await b.eval(async () => (await (await fetch('/api/sites?includeInactive=true')).json()).find(s => s.code === 'FAC-E2E').id);
    await b.eval(({ siteId }) => { document.querySelector('.admin-add-area-button').click(); document.getElementById('areaSite').value = siteId; document.getElementById('areaName').value = 'Electrical Room'; document.getElementById('areaCode').value = 'elec-e2e'; document.getElementById('areaStatus').value = 'Active'; document.getElementById('areaForm').requestSubmit(); }, { siteId });
    await until(() => /Electrical Room/.test(document.getElementById('sitesList').textContent) && document.getElementById('areaModal').hidden, 'area saved');
    check('an area added in the page is stored by the server', await b.eval(async () => (await (await fetch('/api/sites?includeInactive=true')).json()).some(s => s.areas.some(a => a.code === 'ELEC-E2E'))), '');
    await b.eval(() => document.querySelector('[data-toggle-site]').click());
    await until(() => document.getElementById('activeSites').textContent.trim() === '0', 'site deactivated');
    check('deactivating a site is stored by the server', await b.eval(async () => (await (await fetch('/api/sites?includeInactive=true')).json()).find(s => s.code === 'FAC-E2E').status === 'INACTIVE'), '');
    await go('/admin/sites-areas/');
    await until(() => /Factory E2E/.test(document.getElementById('sitesList').textContent), 'persisted after reload');
    check('the locations survive a page reload (no browser copy needed)', await b.eval(() => localStorage.getItem('safePermitAdminSitesAreas') === null), 'a browser copy was written');
    await shot('sites-areas-server-mode');

    // Permit types page backed by the database
    await go('/admin/permit-types/');
    await until(() => document.getElementById('permitTypesEmpty') && !document.getElementById('permitTypesEmpty').hidden, 'empty permit types');
    check('Permit types start empty in server mode (no sample types)', await b.eval(() => document.getElementById('totalPermitTypes').textContent.trim() === '0' && !/Electrical Work|Hot Work/.test(document.body.textContent)), '');
    const submitType = (name, code) => b.eval(({ name, code }) => { document.getElementById('addPermitTypeButton').click(); const set = (id, v) => { const n = document.getElementById(id); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); }; set('permitTypeName', name); set('permitTypeCode', code); set('permitTypeStatus', 'Active'); set('permitTypeControl', 'High'); set('permitTypeValidity', '8'); set('permitTypeDescription', 'Pressure testing of vessels and pipework.'); document.getElementById('permitTypeForm').requestSubmit(); }, { name, code });
    await submitType('Pressure Test', 'prs');
    await until(() => /Pressure Test/.test(document.getElementById('permitTypesList').textContent) && document.getElementById('permitTypeModal').hidden, 'permit type saved');
    check('a permit type added in the page is stored by the server', await b.eval(async () => { const t = (await (await fetch('/api/permit-types?includeInactive=true')).json()).find(x => x.code === 'PRS'); return !!t && t.controlLevel === 'HIGH' && t.validityHours === 8; }), '');
    await submitType('Duplicate Code', 'PRS');
    await until(() => /already exists/i.test(document.getElementById('permitTypeCodeError').textContent), 'duplicate type code message');
    check('a duplicate permit type code is refused by the server and the form stays open', await b.eval(() => !document.getElementById('permitTypeModal').hidden), '');
    await b.eval(() => document.querySelector('[data-close-type-modal]').click());
    await b.eval(() => document.querySelector('[data-toggle-type]').click());
    await until(() => document.getElementById('activePermitTypes').textContent.trim() === '0', 'type deactivated');
    check('deactivating a permit type is stored by the server', await b.eval(async () => (await (await fetch('/api/permit-types?includeInactive=true')).json()).find(x => x.code === 'PRS').status === 'INACTIVE'), '');
    await go('/admin/permit-types/');
    await until(() => /Pressure Test/.test(document.getElementById('permitTypesList').textContent), 'permit type after reload');
    check('permit types survive a reload with no browser copy', await b.eval(() => localStorage.getItem('safePermitAdminPermitTypes') === null), '');
    await shot('permit-types-server-mode');

    // Company settings page backed by the database
    await go('/admin/settings/');
    await until(() => /Default settings active/.test(document.getElementById('settingsStatusTitle').textContent), 'default settings');
    await b.eval(() => { const set = (id, v) => { const n = document.getElementById(id); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); }; set('supportEmail', 'help@e2e.test'); set('defaultPermitValidity', '12'); set('maximumPermitDuration', '24'); set('expiryAlertMinutes', '60'); document.getElementById('saveSettingsButton').click(); });
    await until(() => /saved successfully/i.test(document.getElementById('settingsMessage').textContent), 'settings saved');
    check('settings saved in the page are stored by the server', await b.eval(async () => { const v = await (await fetch('/api/settings')).json(); return v.supportEmail === 'help@e2e.test' && v.defaultPermitValidity === 12 && v.notifications.expiryAlertMinutes === 60 && v.isDefault === false; }), '');
    await b.eval(() => { const n = document.getElementById('defaultPermitValidity'); n.value = '24'; document.getElementById('maximumPermitDuration').value = '12'; document.getElementById('saveSettingsButton').click(); });
    await until(() => /cannot be longer/i.test(document.getElementById('settingsMessage').textContent), 'default above maximum');
    check('a default longer than the maximum is refused', true);
    await go('/admin/settings/');
    await until(() => /Custom settings loaded/.test(document.getElementById('settingsStatusTitle').textContent), 'custom settings after reload');
    check('the saved settings are shown after a reload (from the server)', await b.eval(() => document.getElementById('supportEmail').value === 'help@e2e.test' && document.getElementById('defaultPermitValidity').value === '12' && localStorage.getItem('safePermitAdminSettings') === null), '');
    await b.eval(() => { document.getElementById('resetSettingsButton').click(); document.getElementById('confirmResetButton').click(); });
    await until(() => /Default settings active/.test(document.getElementById('settingsStatusTitle').textContent), 'reset to defaults');
    check('resetting the settings removes the stored row', await b.eval(async () => (await (await fetch('/api/settings')).json()).isDefault === true), '');
    await shot('settings-server-mode');

    // Users page backed by the database: create, refuse a duplicate, block, unblock, activate and reset a worker through the page
    await go('/admin/users/');
    await until(() => document.getElementById('usersVisibleCount').textContent.trim() === '1 user shown', 'user list loaded');
    check('Users page shows only the real accounts in server mode (no sample employees)', await b.eval(() => !/Omar Worker|Layla Hassan/.test(document.body.textContent)), '');
    const fillUser = fields => b.eval(f => { for (const [id, value] of Object.entries(f)) { const n = document.getElementById(id); n.value = value; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); } document.getElementById('userForm').requestSubmit(); }, fields);
    const openForm = () => b.eval(() => document.getElementById('addUserButton').click());
    await openForm();
    await until(() => !document.getElementById('userModal').hidden && document.getElementById('initialPasswordField').hidden, 'add-user form without a password field');
    check('the add-user form has no password field: the server generates the temporary password', true);
    await fillUser({ fullName: 'E2E Worker', employeeId: 'WRK-E2E', userEmail: 'worker@e2e.test', userPhone: '0790001111', userRole: 'Worker', userDepartment: 'Maintenance', userSite: 'ALL', userStatus: 'Active' });
    await until(() => !!document.getElementById('tempPasswordValue'), 'temporary password dialog');
    const temporary = await b.eval(() => document.getElementById('tempPasswordValue').textContent);
    check('creating an employee in the page shows a one-time temporary password', temporary.length === 12, temporary);
    await b.eval(() => document.getElementById('tempPasswordDone').click());
    check('the temporary password disappears from the page when dismissed', await b.eval(() => !document.getElementById('tempPasswordModal')), '');
    await until(() => /E2E Worker/.test(document.getElementById('usersTableBody').textContent), 'worker in list');
    check('the new employee comes from the server (employee ID and department shown)', await b.eval(() => /WRK-E2E/.test(document.getElementById('usersTableBody').textContent) && /Maintenance/.test(document.getElementById('usersTableBody').textContent)), '');
    await openForm();
    await fillUser({ fullName: 'Same Employee Id', employeeId: 'WRK-E2E', userEmail: 'third@e2e.test', userPhone: '0790003333', userRole: 'Worker', userDepartment: 'Maintenance', userSite: 'ALL', userStatus: 'Active' });
    await until(() => /already exists/i.test(document.getElementById('userFormMessage').textContent) || /already exists/i.test(document.getElementById('employeeIdError').textContent), 'duplicate employee id refused');
    check('a duplicate employee ID is refused and the form stays open', await b.eval(() => !document.getElementById('userModal').hidden), '');
    await b.eval(() => document.querySelector('[data-close-modal]').click());
    const statusOf = () => b.eval(async () => (await (await fetch('/api/admin/users?q=worker@e2e.test')).json()).items[0].status);
    const clickAction = action => b.eval(a => { const row = [...document.querySelectorAll('#usersTableBody tr')].find(r => /worker@e2e.test/.test(r.textContent)); row.querySelector('[data-status-action="' + a + '"]').click(); }, action);
    const confirmStatus = async () => { await b.eval(() => document.getElementById('confirmStatusButton').click()); await delay(900); };
    await clickAction('block'); await confirmStatus();
    check('blocking an employee in the page is stored by the server', await statusOf() === 'BLOCKED', await statusOf());
    await clickAction('unblock'); await confirmStatus();
    await clickAction('activate'); await confirmStatus();
    check('unblock then activate returns the account to ACTIVE', await statusOf() === 'ACTIVE', await statusOf());
    await clickAction('reset'); await b.eval(() => document.getElementById('confirmStatusButton').click());
    await until(() => !!document.getElementById('tempPasswordValue'), 'reset password dialog');
    const reset = await b.eval(() => document.getElementById('tempPasswordValue').textContent);
    check('resetting a password shows a new one-time temporary password', reset.length === 12 && reset !== temporary, reset);
    await b.eval(() => document.getElementById('tempPasswordDone').click());
    check('the protected installer account has no action buttons', await b.eval(() => { const row = [...document.querySelectorAll('#usersTableBody tr')].find(r => /admin@e2e.test/.test(r.textContent)); return !!row && !row.querySelector('[data-status-action]'); }), '');
    check('no employee list copy is kept in the browser', await b.eval(() => localStorage.getItem('safePermitAdminUsers') === null), 'browser copy exists');
    await shot('users-server-mode');
    const temporaryForLogin = reset;

    await go('/admin/dashboard/');
    await b.eval(() => { const request = new CustomEvent('safepermit:signout', { cancelable: true, detail: { role: 'admin' } }); document.dispatchEvent(request); });
    await until(() => /\/auth\/login\//.test(location.pathname), 'sign-out redirect');
    const meStatus = await b.eval(async () => (await fetch('/api/auth/me')).status);
    check('sign-out ends the server session', /\/auth\/login\//.test(await where()) && meStatus === 401, (await where()) + ' me=' + meStatus);
    await go('/admin/dashboard/');
    check('after sign-out the admin workspace is closed again', /^\/auth\/login\//.test(await where()), await where());

    // worker: first login
    await signInThroughPage('worker@e2e.test', temporaryForLogin);
    await until(() => /reset-password/.test(location.pathname), 'first-login page');
    check('first login is sent to the password page', /mode=first-login/.test(await where()), await where());
    await go('/worker/dashboard/');
    check('the worker workspace stays closed until the password is changed', /reset-password/.test(await where()), await where());
    await go('/auth/reset-password/?mode=first-login');
    await shot('first-login-server-mode');
    await b.eval(() => { const n = document.getElementById('newPassword'), c = document.getElementById('confirmPassword'); n.value = 'Worker-Chosen-77'; c.value = 'Worker-Chosen-77'; n.dispatchEvent(new Event('input', { bubbles: true })); c.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('resetForm').requestSubmit(); });
    await until(() => /\/worker\/dashboard\//.test(location.pathname), 'worker dashboard after password');
    check('worker sets a password and reaches the Worker dashboard', true);
    check('worker is kept out of the admin workspace', await (async () => { await go('/admin/users/'); return /\/worker\/dashboard\//.test(await where()); })(), await where());
    const adminApi = await b.eval(async () => (await fetch('/api/admin/users')).status);
    check('worker cannot call the employee API', adminApi === 403, String(adminApi));
    await shot('worker-dashboard-server-mode');
    check('no page errors', b.errors.length === 0, JSON.stringify(b.errors.slice(0, 3)));
  } catch (error) {
    if (!host && error.record) host = { record: error.record, stop: async () => {} };   // a failed start keeps its evidence record for the database outcome
    check('script completed', false, error.stack || String(error));
  } finally {
    if (b) await b.close();
    if (host) { try { await host.stop(); } catch (error) { check('the application host stayed alive and owned its port until it was stopped', false, error.message); } }
    await delay(800);
    if (databaseStarted && database.startsWith('SafePermit_E2E_')) {   // only the database this run created
      const r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'drop', '--force', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } });
      console.log('dropped ' + database + ': ' + (r.status === 0));
      if (host) host.record({ databaseDropped: r.status === 0 });
      if (r.status !== 0) check('the disposable database was dropped', false, r.stdout + r.stderr);
    }
    const failed = results.filter(x => !x.ok).length;
    console.log(`${results.length - failed}/${results.length} checks passed`);
    process.exit(failed ? 1 : 0);
  }
})();
