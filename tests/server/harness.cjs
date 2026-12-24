/* Server-mode browser test harness: a real Kestrel host on a THROWAWAY SQL Server database (SafePermit_T_xxxxxxxx, dropped at the end), the real
   installer command, API setup through real accounts, and a real browser attached to that host. Nothing here touches SafePermit_Dev.
   Run with Configuration=Release if a Debug host of this project is running (it locks the Debug output):
     node --test tests/server/*.test.cjs */
const path = require('path'), crypto = require('crypto'), fs = require('fs'), os = require('os');
const { spawnSync } = require('child_process');
const repo = path.resolve(__dirname, '../..');
const { launch } = require(path.join(repo, 'tests/helpers/browser.cjs'));
const { startAppHost, preflight } = require(path.join(repo, 'tests/helpers/app-host.cjs'));

const delay = ms => new Promise(r => setTimeout(r, ms));
const run = (cmd, args, options = {}) => spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', ...options });
/** At most SP_SERVER_TEST_SLOTS (default 4) hosts-with-browsers run at once on a machine, however many test files node starts in parallel. Observed on this suite: with a dozen or
 *  more files at once the machine saturates and tests time out or stall; a bounded number of slots keeps `node --test tests/server/*.test.cjs` reliable. A slot belongs to a
 *  process id and is reclaimed if that process has died. */
async function acquireSlot() {
  const slots = Math.max(1, Number(process.env.SP_SERVER_TEST_SLOTS || 4));
  const base = path.join(os.tmpdir(), 'safepermit-server-test-slots');
  fs.mkdirSync(base, { recursive: true });
  for (let i = 0; i < 7200; i++) {
    for (let n = 0; n < slots; n++) {
      const dir = path.join(base, 'slot-' + n);
      try { fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'pid'), String(process.pid)); return dir; }
      catch (error) {
        if (error.code !== 'EEXIST') throw error;
        try { process.kill(Number(fs.readFileSync(path.join(dir, 'pid'), 'utf8')), 0); }
        catch (dead) { if (dead.code === 'ESRCH') { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* raced */ } } }
      }
    }
    await delay(1000);
  }
  throw Error('timed out waiting for a server-test slot');
}

/** Builds the web project under a machine-wide lock. Every test file starts its own host, and node runs the files in parallel: unserialised, up to a dozen `dotnet build` runs
 *  contend for the same bin/obj folders (and for the apphost another test's running host has open). One build at a time keeps that out of the picture; an up-to-date build is quick. */
async function buildOnce() {
  const lock = path.join(os.tmpdir(), 'safepermit-server-tests-build.lock');
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 240000) fs.rmdirSync(lock); } catch (_) { /* someone else cleaned it */ }
      if (i > 1200) throw Error('timed out waiting for the build lock');
      await delay(500);
    }
  }
  try { return run('dotnet', ['build', 'src/SafePermit.Web', '-nologo', '-v', 'q']); }
  finally { try { fs.rmdirSync(lock); } catch (_) { /* already gone */ } }
}

const ADMIN = { email: 'admin@t.test', password: 'T-Admin-Pass-1' };
const CODES = ['ppe', 'isolation', 'loto', 'barricade', 'tools', 'access', 'lighting', 'emergency', 'housekeeping', 'toolbox'];

/** An API client with its own cookie jar (CSRF handled), used for setup and for asserting what the server stored. */
function session(origin) {
  const jar = new Map();
  const keep = response => { for (const c of response.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); if (/expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k); else jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  async function raw(method, url, body, headers = {}) {
    const csrfResponse = await fetch(origin + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(csrfResponse);
    const token = (await csrfResponse.json()).token;
    const response = await fetch(origin + url, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(response);
    let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
    return { status: response.status, data };
  }
  async function call(method, url, body, headers) {
    const result = await raw(method, url, body, headers);
    if (result.status >= 400) throw Error(method + ' ' + url + ' -> ' + result.status + ' ' + JSON.stringify(result.data));
    return result.data;
  }
  return { call, raw, get: url => call('GET', url) };
}

async function startHost({ port = 5301, env: extraEnv = {}, migrateTo } = {}) {   // migrateTo: leave the new throwaway database at that earlier migration (applied forward only)
  const database = 'SafePermit_T_' + crypto.randomBytes(4).toString('hex');
  const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${database};Integrated Security=True;TrustServerCertificate=True`;
  const origin = `http://127.0.0.1:${port}`;
  const slot = await acquireSlot();
  const releaseSlot = () => { try { fs.rmSync(slot, { recursive: true, force: true }); } catch (_) { /* gone */ } };
  process.once('exit', releaseSlot);
  // Only the database named above, created by this call, is ever dropped.
  const dropOwnDatabase = () => run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'drop', '--force', '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } }).status === 0;
  let host, env, databaseStarted = false;
  try {
    await preflight({ repo, port, env: { ...process.env, ...extraEnv } });   // an occupied port is refused before anything is built or created
    let r = await buildOnce();
    if (r.status) throw Error('build failed\n' + r.stdout);
    databaseStarted = true;
    r = run('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', ...(migrateTo ? [migrateTo] : []), '--project', 'src/SafePermit.Data', '--no-build'], { env: { ...process.env, SAFEPERMIT_CONNECTION: connection } });
    if (r.status) throw Error('migrate failed\n' + r.stdout + r.stderr);
    env = { ...process.env, ConnectionStrings__SafePermit: connection, ASPNETCORE_ENVIRONMENT: 'Development', /* The developer's user secrets load in Development: no real payment provider settings reach a test unless the test passes them. */ Payments__ActiveProvider: '', Payments__PayPal__Enabled: 'false', Payments__PayPal__ClientId: '', Payments__PayPal__ClientSecret: '', Payments__PayPal__WebhookId: '', Payments__Stripe__SecretKey: '', Payments__Stripe__WebhookSecret: '', ASPNETCORE_URLS: origin, Qr__SigningKey: 'harness-qr-signing-key-0123456789abcdef', Auth__LoginRateLimitPerMinute: '1000', Auth__ContactRateLimitPerMinute: '1000', SAFEPERMIT_FIRST_ADMIN_PASSWORD: ADMIN.password, ...extraEnv };
    r = run('dotnet', ['run', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', '--create-first-admin'], { env, input: ADMIN.email + '\nT Admin\n' });
    if (r.status) throw Error('installer failed\n' + r.stdout + r.stderr);
    host = await startAppHost({ repo, port, env, database, attempts: 80, intervalMs: 500 });
  } catch (error) {
    if (databaseStarted) {
      const dropped = dropOwnDatabase();
      if (error.record) error.record({ databaseDropped: dropped });
      if (!dropped) error.message += '\nThe disposable database ' + database + ' could not be dropped.';
    }
    releaseSlot();
    throw error;
  }

  const host_ = { origin, database, repo, pid: host.pid, evidenceFile: host.evidenceFile, logFile: host.logFile, child: host.child, session: () => session(origin) };

  /** The platform owner (commercial workspace) through the real installer command. */
  host_.createOwner = ({ email = 'owner@t.test', password = 'Owner-Pass-1', name = 'Pat Owner' } = {}) => {
    const done = run('dotnet', ['run', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', '--create-platform-owner'], { env: { ...env, SAFEPERMIT_PLATFORM_OWNER_PASSWORD: password }, input: email + '\n' + name + '\n' });
    if (done.status) throw Error('owner installer failed\n' + done.stdout + done.stderr);
    return { email, password, name };
  };

  /** A company: one site with two areas, two work types, and one account per role (the first admin plus one of each other role and a second worker). */
  host_.company = async () => {
    const admin = session(origin);
    await admin.call('POST', '/api/auth/login', ADMIN);
    const site = await admin.call('POST', '/api/sites', { name: 'North Plant', code: 'NORTH' });
    const areas = [];
    for (const [name, code] of [['Pump House', 'PUMP'], ['Tank Yard', 'TANK'], ['Workshop', 'WORK'], ['Boiler Room', 'BOIL'], ['Loading Dock', 'DOCK'], ['Yard Gate', 'GATE'], ['Stores', 'STOR'], ['Compressor House', 'COMP'], ['Laboratory', 'LAB'], ['Roof Deck', 'ROOF']]) areas.push(await admin.call('POST', `/api/sites/${site.id}/areas`, { name, code }));
    await admin.call('POST', '/api/permit-types', { name: 'Hot Work', code: 'HOT', controlLevel: 'HIGH', validityHours: 8, description: 'Welding, cutting and grinding work.' });
    const type = (await admin.get('/api/permit-types')).find(t => t.code === 'HOT');
    const people = {}, sessions = { admin };
    for (const [key, name, role] of [['supervisor', 'Sam Supervisor', 'SITE_SUPERVISOR'], ['safety', 'Sara Safety', 'SAFETY_MANAGER'], ['worker', 'Wael Worker', 'WORKER'], ['other', 'Omar Other', 'WORKER']]) {
      const created = await admin.call('POST', '/api/admin/users', { fullName: name, email: key + '@t.test', role, employeeNumber: key.toUpperCase(), phone: '0790001111', jobTitle: 'Operations' });
      const own = session(origin);
      await own.call('POST', '/api/auth/login', { email: key + '@t.test', password: created.temporaryPassword });
      const password = 'Chosen-Pass-' + key.length + '9';
      await own.call('POST', '/api/auth/set-initial-password', { newPassword: password });
      people[key] = { id: created.user.id, name, email: key + '@t.test', password }; sessions[key] = own;
    }
    people.admin = { name: 'T Admin', ...ADMIN };
    return { site, areas, type, people, sessions };
  };

  const hazard = { hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the work', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 };

  /** A released task for the worker (it started an hour ago and ends in five, so approved permits can be activated at once). */
  host_.task = async (world, { title = 'Weld pump bracket', area = world.areas[0], workers = [world.people.worker.id] } = {}) => {
    const task = await world.sessions.supervisor.call('POST', '/api/tasks', {
      title, description: title + ' as planned by the supervisor.', permitTypeId: world.type.id, siteId: world.site.id, areaId: area.id,
      plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: workers, hazards: [hazard],
    });
    await world.sessions.safety.call('POST', `/api/tasks/${task.id}/recommendation`, { hazards: [hazard] });
    await world.sessions.supervisor.call('POST', `/api/tasks/${task.id}/release`);
    return task;
  };

  /** A permit of the worker taken through the real rules up to a stage: DRAFT, PENDING_SUPERVISOR_REVIEW, PENDING_SAFETY_REVIEW, PENDING_ADMIN_APPROVAL, APPROVED, ACTIVE. */
  host_.permitAt = async (world, stage, options = {}) => {
    const task = options.task || await host_.task(world, options);
    const w = world.sessions.worker;
    const permit = await w.call('POST', '/api/permits', { taskId: task.id });
    if (stage === 'DRAFT') return { permit, task };
    await w.call('PUT', `/api/permits/${permit.id}/details`, { plannedWorkerCount: 1 });
    await w.call('PUT', `/api/permits/${permit.id}/risk`, { hazards: [] });
    await w.call('PUT', `/api/permits/${permit.id}/checklist`, { answers: CODES.map(item => ({ item, answer: item === 'loto' ? 'na' : 'yes', comment: item === 'loto' ? 'No stored energy on this task (test reason)' : null })) });
    await w.call('POST', `/api/permits/${permit.id}/submit`);
    const steps = [['PENDING_SAFETY_REVIEW', world.sessions.supervisor], ['PENDING_ADMIN_APPROVAL', world.sessions.safety], ['APPROVED', world.sessions.admin]];
    const target = stage === 'ACTIVE' ? 'APPROVED' : stage;
    if (target !== 'PENDING_SUPERVISOR_REVIEW') for (const [next, reviewer] of steps) {
      await reviewer.call('POST', `/api/permits/${permit.id}/decision`, { decision: 'approve', comment: 'Approved for the test.' });
      if (next === target) break;
    }
    if (stage === 'ACTIVE') await world.sessions.admin.call('POST', `/api/permits/${permit.id}/activate`, {});
    return { permit: await world.sessions.admin.get(`/api/permits/${permit.id}`), task };
  };

  /** A browser attached to this host with sign-in helpers that use the real login page. */
  host_.browser = async () => {
    const b = await launch(repo, { origin });
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    b.until = async (fn, label, arg) => { for (let i = 0; i < 260; i++) { try { if (await b.eval(fn, arg)) return true; } catch (_) { /* page changing */ } await delay(150); } throw Error('timeout: ' + (label || fn)); };
    b.signIn = async (person) => {
      await b.goto('/auth/login/');
      await b.eval(({ email, password }) => { const e = document.getElementById('email'), p = document.getElementById('password'); e.value = email; p.value = password; e.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('loginForm').requestSubmit(); }, { email: person.email, password: person.password });
      await b.until(() => /dashboard/.test(location.pathname), 'dashboard after sign-in');
    };
    // The page's scripts stand at its end: a request sent as soon as the address changes is heard by nobody.
    b.signOut = async () => { await b.until(() => document.readyState === 'complete', 'page loaded before sign-out'); await b.eval(() => document.dispatchEvent(new CustomEvent('safepermit:signout', { cancelable: true, detail: {} }))); await b.until(() => /\/auth\/login\//.test(location.pathname), 'sign-out'); };
    return b;
  };

  /** Ends the host, then drops its database. Fails when the host had already gone, had lost the port, or the database could not be dropped. */
  let stopping = null;
  host_.stop = () => stopping || (stopping = (async () => {
    let problem = null;
    try { await host.stop(); } catch (error) { problem = error; }
    await delay(800);
    const dropped = dropOwnDatabase();
    host.record({ databaseDropped: dropped });
    releaseSlot();
    if (problem) throw problem;
    if (!dropped) throw Error('The disposable database ' + database + ' could not be dropped. Evidence: ' + host.evidenceFile);
    return true;
  })());
  return host_;
}

module.exports = { startHost, session, delay, CODES };
