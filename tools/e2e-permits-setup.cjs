/* Starts the real host on a THROWAWAY database (SafePermit_E2E_xxxxxxxx) with a company, a released task and one account for every role, then
   keeps running so a person (or a browser driver) can use the permit pages. Stop it with Ctrl+C; the database is dropped on exit.
   All accounts are synthetic. Usage: node tools/e2e-permits-setup.cjs  (prints the address and the accounts) */
const path = require('path'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const repo = path.resolve(__dirname, '..');
const { startAppHost, preflight } = require(path.join(repo, 'tests/helpers/app-host.cjs'));
const database = 'SafePermit_E2E_' + crypto.randomBytes(4).toString('hex');
const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${database};Integrated Security=True;TrustServerCertificate=True`;
const port = Number(process.env.E2E_PORT || 5293), origin = `http://127.0.0.1:${port}`;
const delay = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', ...options });
let host, failedStart, databaseStarted = false, cleaned = false;

function session() {
  const jar = new Map();
  const keep = response => { for (const c of response.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); if (/expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k); else jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  return async function call(method, url, body) {
    const csrfResponse = await fetch(origin + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(csrfResponse);
    const token = (await csrfResponse.json()).token;
    const response = await fetch(origin + url, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(response);
    let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
    if (!response.ok) throw Error(method + ' ' + url + ' -> ' + response.status + ' ' + JSON.stringify(data));
    return data;
  };
}

/** Ends the host launched here (synchronously, so it works from a signal handler) and drops only the database this run created. */
function cleanup() {
  if (cleaned) return;
  cleaned = true;
  if (host) host.kill();
  if (!databaseStarted) return;
  const r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'drop', '--force', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } });
  console.log('dropped ' + database + ': ' + (r.status === 0));
  const record = host ? host.record : failedStart;
  if (record) record({ databaseDropped: r.status === 0 });
}
process.on('SIGINT', () => { cleanup(); process.exit(0); });
process.on('SIGTERM', () => { cleanup(); process.exit(0); });

(async () => {
  try {
    await preflight({ repo, port, env: process.env });   // an occupied port is refused before anything is built or created
    let r = run('dotnet', ['build', 'src/SafePermit.Web', '-nologo', '-v', 'q']); if (r.status) throw Error('build failed\n' + r.stdout);
    databaseStarted = true;
    r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } }); if (r.status) throw Error('migrate failed\n' + r.stdout + r.stderr);
    const env = { ...process.env, ConnectionStrings__SafePermit: connection, Auth__Mode: 'server', ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin, Auth__LoginRateLimitPerMinute: '1000', SAFEPERMIT_FIRST_ADMIN_PASSWORD: 'E2e-Admin-Pass-1' };
    r = run('dotnet', ['run', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', '--create-first-admin'], { env, input: 'admin@e2e.test\nE2E Admin\n' });
    if (r.status) throw Error('installer failed\n' + r.stdout + r.stderr);
    host = await startAppHost({ repo, port, env, database, attempts: 60, intervalMs: 500 });
    host.child.once('exit', code => { if (!cleaned) { console.error('The application host exited unexpectedly (exit code ' + code + '). Evidence: ' + host.evidenceFile); cleanup(); process.exit(1); } });

    const admin = session();
    await admin('POST', '/api/auth/login', { email: 'admin@e2e.test', password: 'E2e-Admin-Pass-1' });
    const site = await admin('POST', '/api/sites', { name: 'Plant E2E', code: 'PLANT' });
    const area = await admin('POST', `/api/sites/${site.id}/areas`, { name: 'Pump House', code: 'PUMP' });
    await admin('POST', '/api/permit-types', { name: 'Hot Work', code: 'HOT', controlLevel: 'HIGH', validityHours: 8, description: 'Welding, cutting and grinding work.' });
    const type = (await admin('GET', '/api/permit-types')).find(t => t.code === 'HOT');
    const people = {}, calls = {};
    for (const [key, name, role] of [['supervisor', 'Sam Supervisor', 'SITE_SUPERVISOR'], ['safety', 'Sara Safety', 'SAFETY_MANAGER'], ['worker', 'Wael Worker', 'WORKER']]) {
      const created = await admin('POST', '/api/admin/users', { fullName: name, email: key + '@e2e.test', role, employeeNumber: key.toUpperCase(), phone: '0790001111', jobTitle: 'Operations' });
      const own = session();
      await own('POST', '/api/auth/login', { email: key + '@e2e.test', password: created.temporaryPassword });
      const password = 'Chosen-Pass-' + key.length + '9';
      await own('POST', '/api/auth/set-initial-password', { newPassword: password });
      people[key] = { id: created.user.id, email: key + '@e2e.test', password }; calls[key] = own;
    }
    // a released task: started an hour ago and ending in five hours, so an approved permit can be activated at once
    const task = await calls.supervisor('POST', '/api/tasks', {
      title: 'Weld pump bracket', description: 'Weld the cracked pump bracket in the pump house.', permitTypeId: type.id, siteId: site.id, areaId: area.id,
      plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id],
      hazards: [{ hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the bracket', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 }],
    });
    await calls.safety('POST', `/api/tasks/${task.id}/recommendation`, { hazards: task.hazards.map(h => ({ hazard: h.hazard, controls: h.controls, initialLikelihood: h.initialLikelihood, initialSeverity: h.initialSeverity, residualLikelihood: h.residualLikelihood, residualSeverity: h.residualSeverity })) });
    await calls.supervisor('POST', `/api/tasks/${task.id}/release`);
    // E2E_PERMIT=1 also prepares a submitted permit whose checklist answers LOTO "yes", already approved by the supervisor, so the Safety Officer stage can be tried at once
    if (process.env.E2E_PERMIT) {
      const permit = await calls.worker('POST', '/api/permits', { taskId: task.id });
      const codes = ['ppe', 'isolation', 'loto', 'barricade', 'tools', 'access', 'lighting', 'emergency', 'housekeeping', 'toolbox'];
      await calls.worker('PUT', `/api/permits/${permit.id}/details`, { plannedWorkerCount: 1 });
      await calls.worker('PUT', `/api/permits/${permit.id}/risk`, { hazards: [] });
      await calls.worker('PUT', `/api/permits/${permit.id}/checklist`, { answers: codes.map(item => ({ item, answer: 'yes', comment: null })) });
      await calls.worker('POST', `/api/permits/${permit.id}/submit`);
      await calls.supervisor('POST', `/api/permits/${permit.id}/decision`, { decision: 'approve', comment: 'Operationally reviewed.' });
      console.log('permit ' + permit.permitNumber + ' is waiting for the Safety Officer (LOTO yes)');
    }
    const admins = { email: 'admin@e2e.test', password: 'E2e-Admin-Pass-1' };
    console.log(JSON.stringify({ ready: true, origin, database, taskId: task.id, admin: admins, ...people }, null, 1));
    setInterval(() => {}, 1 << 30);
  } catch (error) { failedStart = error.record; console.error(error.stack || String(error)); cleanup(); process.exit(1); }
})();
