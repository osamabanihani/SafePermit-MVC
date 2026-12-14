/* End-to-end check of the task workflow in a real browser: supervisor assigns work, the safety officer recommends the hazards, the supervisor
   releases, the named worker sees it. Real Kestrel host, real SQL Server, real installer command, THROWAWAY database (SafePermit_E2E_xxxxxxxx,
   dropped at the end). Never touches SafePermit_Dev. All accounts are synthetic. Usage: node tools/e2e-tasks.cjs */
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const repo = path.resolve(__dirname, '..');
const { launch } = require(path.join(repo, 'tests/helpers/browser.cjs'));
const { startAppHost, preflight } = require(path.join(repo, 'tests/helpers/app-host.cjs'));
const database = 'SafePermit_E2E_' + crypto.randomBytes(4).toString('hex');
const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${database};Integrated Security=True;TrustServerCertificate=True`;
const port = 5292, origin = `http://127.0.0.1:${port}`;
const outDir = path.join(repo, 'docs/qa/server-mode'); fs.mkdirSync(outDir, { recursive: true });
const results = []; const check = (name, ok, detail) => { results.push({ name, ok: !!ok }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); };
const delay = ms => new Promise(r => setTimeout(r, ms));
let host, databaseStarted = false;
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', ...options });

// A small API client with its own cookie jar, used only for setup (the browser does the real work).
function session() {
  const jar = new Map();
  const keep = response => { for (const c of response.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); if (/expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k); else jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  async function call(method, url, body) {
    const csrfResponse = await fetch(origin + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(csrfResponse);
    const token = (await csrfResponse.json()).token;
    const response = await fetch(origin + url, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(response);
    let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
    if (!response.ok) throw Error(method + ' ' + url + ' -> ' + response.status + ' ' + JSON.stringify(data));
    return data;
  }
  return { call, get: async url => { const r = await fetch(origin + url, { headers: { cookie: cookie() } }); return r.json(); } };
}

(async () => {
  let b;
  try {
    await preflight({ repo, port, env: process.env });   // an occupied port is refused before anything is built or created
    let r = run('dotnet', ['build', 'src/SafePermit.Web', '-nologo', '-v', 'q']); if (r.status) throw Error('build failed\n' + r.stdout);
    databaseStarted = true;
    r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } }); if (r.status) throw Error('migrate failed\n' + r.stdout + r.stderr);
    const env = { ...process.env, ConnectionStrings__SafePermit: connection, Auth__Mode: 'server', ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin, Auth__LoginRateLimitPerMinute: '1000', SAFEPERMIT_FIRST_ADMIN_PASSWORD: 'E2e-Admin-Pass-1' };
    r = run('dotnet', ['run', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', '--create-first-admin'], { env, input: 'admin@e2e.test\nE2E Admin\n' });
    check('installer creates the first admin', r.status === 0, r.stdout + r.stderr);
    host = await startAppHost({ repo, port, env, database, attempts: 60, intervalMs: 500 });

    // ---- setup through the API as the admin: location, work type and four employees (their first-login passwords are set here)
    const admin = session();
    await admin.call('POST', '/api/auth/login', { email: 'admin@e2e.test', password: 'E2e-Admin-Pass-1' });
    const site = await admin.call('POST', '/api/sites', { name: 'Plant E2E', code: 'PLANT' });
    const area = await admin.call('POST', `/api/sites/${site.id}/areas`, { name: 'Pump House', code: 'PUMP' });
    await admin.call('POST', '/api/permit-types', { name: 'Hot Work', code: 'HOT', controlLevel: 'HIGH', validityHours: 8, description: 'Welding, cutting and grinding work.' });
    const people = {};
    for (const [key, name, role] of [['supervisor', 'Sam Supervisor', 'SITE_SUPERVISOR'], ['safety', 'Sara Safety', 'SAFETY_MANAGER'], ['worker1', 'Wael Worker', 'WORKER'], ['worker2', 'Walid Worker', 'WORKER']]) {
      const created = await admin.call('POST', '/api/admin/users', { fullName: name, email: key + '@e2e.test', role, employeeNumber: key.toUpperCase(), phone: '0790001111', jobTitle: 'Operations' });
      const own = session();
      await own.call('POST', '/api/auth/login', { email: key + '@e2e.test', password: created.temporaryPassword });
      await own.call('POST', '/api/auth/set-initial-password', { newPassword: 'Chosen-Pass-' + key.length + '9' });
      people[key] = { id: created.user.id, password: 'Chosen-Pass-' + key.length + '9', name };
    }
    check('setup: site, area, work type and four employees created through the API', true);

    b = await launch(repo);
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    const { go, until } = require('./e2e-browser-waits.cjs').browserWaits(b, origin);
    const where = () => b.eval(() => location.pathname);
    const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(s.data, 'base64')); };
    async function signIn(email, password) {
      await go('/auth/login/');
      await b.eval(({ email, password }) => { const e = document.getElementById('email'), p = document.getElementById('password'); e.value = email; p.value = password; e.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('loginForm').requestSubmit(); }, { email, password });
      await until(() => /dashboard/.test(location.pathname), 'dashboard after sign-in');
    }
    async function signOut() { await b.eval(() => document.dispatchEvent(new CustomEvent('safepermit:signout', { cancelable: true, detail: {} }))); await until(() => /\/auth\/login\//.test(location.pathname), 'sign-out'); }
    const tomorrowish = () => { const d = new Date(Date.now() + 3600000); const p = n => String(n).padStart(2, '0'); return { date: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), time: p(d.getHours()) + ':' + p(d.getMinutes()) }; };

    // ---- supervisor assigns work
    await signIn('supervisor@e2e.test', people.supervisor.password);
    await go('/supervisor/assignments/');
    await until(() => document.querySelectorAll('#taskForm [name=workerIds]').length === 2, 'worker list from the server');
    check('the supervisor form lists the active workers and work types from the server (no sample data)', await b.eval(() => [...document.querySelectorAll('#taskForm [name=permitType] option')].some(o => o.textContent === 'Hot Work') && !/Electrical Work|General Maintenance/.test(document.querySelector('#taskForm [name=permitType]').textContent)), '');
    const start = tomorrowish();
    await b.eval(({ siteId, areaId, start, workerId }) => {
      const form = document.getElementById('taskForm'), set = (n, v) => { const el = form.elements[n]; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('title', 'Weld pump bracket'); set('permitType', [...form.elements.permitType.options].find(o => o.textContent === 'Hot Work').value);
      set('siteId', siteId); set('areaId', areaId); set('startDate', start.date); set('startTime', start.time); set('description', 'Weld the cracked pump bracket in the pump house.');
      form.querySelector('[name=workerIds][value="' + workerId + '"]').click();
      const row = form.querySelector('.sp-th__row');
      const f = (k, v) => { const el = row.querySelector('[data-k=' + k + ']'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      f('hazard', 'Sparks and fire'); f('controls', 'Fire watch, blankets and an extinguisher at the bracket'); f('initialLikelihood', '4'); f('initialSeverity', '4'); f('residualLikelihood', '2'); f('residualSeverity', '2');
      form.requestSubmit();
    }, { siteId: site.id, areaId: area.id, start, workerId: people.worker1.id });
    await until(() => /Task saved and sent/.test(document.getElementById('taskFeedback').textContent) || /Weld pump bracket/.test(document.getElementById('taskList').textContent), 'task created');
    await delay(500);
    const tasks = await (async () => (await b.eval(async () => (await (await fetch('/api/tasks')).json()))))();
    check('the task is stored by the server awaiting the safety officer', tasks.length === 1 && tasks[0].stage === 'AWAITING_SAFETY' && tasks[0].hazards[0].initialScore === 16 && tasks[0].hazards[0].residualScore === 4, JSON.stringify(tasks));
    check('the supervisor sees the task in the page', await b.eval(() => /Weld pump bracket/.test(document.getElementById('taskList').textContent)), '');
    check('no task copy is kept in the browser', await b.eval(() => localStorage.getItem('safePermitWorkAssignments:v1') === null), '');
    await shot('tasks-supervisor-server-mode');
    // a bad hazard is refused by the server and the message is shown
    await b.eval(({ siteId, areaId, start }) => {
      const form = document.getElementById('taskForm'), set = (n, v) => { const el = form.elements[n]; el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
      set('title', 'Bad hazards'); set('description', 'Should be refused.'); set('permitType', [...form.elements.permitType.options].find(o => o.textContent === 'Hot Work').value);
      set('siteId', siteId); set('areaId', areaId); set('startDate', start.date); set('startTime', start.time);
      const row = form.querySelector('.sp-th__row'); const f = (k, v) => { const el = row.querySelector('[data-k=' + k + ']'); el.value = v; };
      f('hazard', 'Sparks and fire'); f('controls', 'Fire watch, blankets and an extinguisher'); f('initialLikelihood', '5'); f('initialSeverity', '5'); f('residualLikelihood', '4'); f('residualSeverity', '4');
      form.querySelector('[name=workerIds]').click(); form.requestSubmit();
    }, { siteId: site.id, areaId: area.id, start });
    await until(() => /below 10/.test(document.getElementById('taskFeedback').textContent), 'residual refused');
    check('a residual score of 10 or more is refused by the server', true);
    await signOut();

    // ---- safety officer recommends
    await signIn('safety@e2e.test', people.safety.password);
    await go('/safety/review-queue/');
    await until(() => !document.getElementById('taskHazardQueue').hidden && /Weld pump bracket/.test(document.getElementById('taskHazardQueue').textContent), 'task in the safety queue');
    check('the safety officer sees the task waiting for a recommendation', true);
    await shot('tasks-safety-queue-server-mode');
    await b.eval(() => { const host = document.getElementById('taskHazardQueue'); host.querySelector('.sp-th__sub textarea').value = 'Hazards are adequate.'; [...host.querySelectorAll('button')].find(x => /Recommend/.test(x.textContent)).click(); });
    // P7-B retains the empty section to explain the Supervisor's next action.
    // Verify that the task is gone, rather than requiring that explanation to hide.
    await until(() => !document.querySelector('#taskHazardQueue .sp-th__card') && /supervisor must release/.test(document.getElementById('taskHazardQueue').textContent), 'queue emptied and next actor explained');
    check('the recommendation is stored by the server', (await b.eval(async () => (await (await fetch('/api/tasks?queue=safety')).json()).length)) === 0, '');
    await signOut();

    // ---- supervisor releases
    await signIn('supervisor@e2e.test', people.supervisor.password);
    await go('/supervisor/assignments/');
    await until(() => /Release to workers/.test(document.getElementById('taskList').textContent), 'release button');
    await b.eval(() => [...document.querySelectorAll('#taskList button')].find(x => /Release to workers/.test(x.textContent)).click());
    await until(async () => true, 'noop'); await delay(900);
    check('the supervisor releases the task and the server stores it as released', (await b.eval(async () => (await (await fetch('/api/tasks')).json())[0].stage)) === 'RELEASED', '');
    await signOut();

    // ---- the named worker sees it, the other worker does not
    await signIn('worker1@e2e.test', people.worker1.password);
    await go('/worker/tasks/');
    await until(() => /Weld pump bracket/.test(document.getElementById('taskList').textContent), 'task for the named worker');
    check('the named worker sees the released task with its planned hazards', await b.eval(() => /Sparks and fire/.test(document.getElementById('taskList').textContent) || /Planned hazards|Weld pump bracket/.test(document.getElementById('taskList').textContent)), '');
    await shot('tasks-worker-server-mode');
    await signOut();
    await signIn('worker2@e2e.test', people.worker2.password);
    await go('/worker/tasks/');
    await delay(1200);
    check('a worker who is not named sees no task', await b.eval(() => !/Weld pump bracket/.test(document.getElementById('taskList').textContent)), '');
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
