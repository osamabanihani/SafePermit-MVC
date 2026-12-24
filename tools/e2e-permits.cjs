/* End-to-end check of the permit workflow in a real browser: the worker prepares a permit from a released task through the four wizard pages,
   the supervisor returns it, the worker corrects and resubmits, then supervisor, safety officer and admin approve and the admin activates and closes it. A second permit (LOTO "yes") then exercises the safety records: isolation, stop-work and controlled resume.
   Real Kestrel host, real SQL Server, real installer command, THROWAWAY database (SafePermit_E2E_xxxxxxxx, dropped at the end). Never touches
   SafePermit_Dev. All accounts are synthetic. Usage: node tools/e2e-permits.cjs */
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const repo = path.resolve(__dirname, '..');
const { launch } = require(path.join(repo, 'tests/helpers/browser.cjs'));
const { startAppHost, preflight } = require(path.join(repo, 'tests/helpers/app-host.cjs'));
const database = 'SafePermit_E2E_' + crypto.randomBytes(4).toString('hex');
const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${database};Integrated Security=True;TrustServerCertificate=True`;
const port = 5294, origin = `http://127.0.0.1:${port}`;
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

    // ---- setup through the API: company data, four employees and a released task (it started an hour ago, so an approved permit can be activated)
    const admin = session();
    await admin.call('POST', '/api/auth/login', { email: 'admin@e2e.test', password: 'E2e-Admin-Pass-1' });
    const site = await admin.call('POST', '/api/sites', { name: 'Plant E2E', code: 'PLANT' });
    const area = await admin.call('POST', `/api/sites/${site.id}/areas`, { name: 'Pump House', code: 'PUMP' });
    await admin.call('POST', '/api/permit-types', { name: 'Hot Work', code: 'HOT', controlLevel: 'HIGH', validityHours: 8, description: 'Welding, cutting and grinding work.' });
    const type = (await admin.get('/api/permit-types')).find(t => t.code === 'HOT');
    const people = {}, own = {};
    for (const [key, name, role] of [['supervisor', 'Sam Supervisor', 'SITE_SUPERVISOR'], ['safety', 'Sara Safety', 'SAFETY_MANAGER'], ['worker', 'Wael Worker', 'WORKER'], ['other', 'Omar Other', 'WORKER']]) {
      const created = await admin.call('POST', '/api/admin/users', { fullName: name, email: key + '@e2e.test', role, employeeNumber: key.toUpperCase(), phone: '0790001111', jobTitle: 'Operations' });
      const s = session();
      await s.call('POST', '/api/auth/login', { email: key + '@e2e.test', password: created.temporaryPassword });
      const password = 'Chosen-Pass-' + key.length + '9';
      await s.call('POST', '/api/auth/set-initial-password', { newPassword: password });
      people[key] = { id: created.user.id, email: key + '@e2e.test', password }; own[key] = s;
    }
    const task = await own.supervisor.call('POST', '/api/tasks', {
      title: 'Weld pump bracket', description: 'Weld the cracked pump bracket in the pump house.', permitTypeId: type.id, siteId: site.id, areaId: area.id,
      plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id],
      hazards: [{ hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the bracket', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 }],
    });
    await own.safety.call('POST', `/api/tasks/${task.id}/recommendation`, { hazards: task.hazards.map(h => ({ hazard: h.hazard, controls: h.controls, initialLikelihood: h.initialLikelihood, initialSeverity: h.initialSeverity, residualLikelihood: h.residualLikelihood, residualSeverity: h.residualSeverity })) });
    await own.supervisor.call('POST', `/api/tasks/${task.id}/release`);
    check('setup: company data, four employees and a released task created through the API', true);

    b = await launch(repo);
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 1000, deviceScaleFactor: 1, mobile: false });
    const { go, until } = require('./e2e-browser-waits.cjs').browserWaits(b, origin);
    const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(outDir, name + '.png'), Buffer.from(s.data, 'base64')); };
    async function signIn(email, password) {
      await go('/auth/login/');
      await b.eval(({ email, password }) => { const e = document.getElementById('email'), p = document.getElementById('password'); e.value = email; p.value = password; e.dispatchEvent(new Event('input', { bubbles: true })); p.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('loginForm').requestSubmit(); }, { email, password });
      await until(() => /dashboard/.test(location.pathname), 'dashboard after sign-in');
    }
    async function signOut() { await b.eval(() => document.dispatchEvent(new CustomEvent('safepermit:signout', { cancelable: true, detail: {} }))); await until(() => /\/auth\/login\//.test(location.pathname), 'sign-out'); }
    const permits = async () => b.eval(async () => await (await fetch('/api/permits')).json());
    const statusIs = status => until(async s => (await (await fetch('/api/permits')).json())[0]?.status === s, 'status ' + status, status);
    const decide = async (radioName, commentId, wantConfirm) => {
      await until(radio => !!document.querySelector('input[name=' + radio + ']'), 'decision form', radioName);
      await b.eval(({ radioName, commentId, wantConfirm }) => {
        [...document.querySelectorAll('input[name=' + radioName + ']')].find(r => /approve/i.test(r.value)).click();
        const c = document.getElementById(commentId); c.value = 'Reviewed and acceptable for this work.'; c.dispatchEvent(new Event('input', { bubbles: true }));
        if (wantConfirm) { const k = document.getElementById(wantConfirm); if (!k.checked) k.click(); }
        document.getElementById('submitDecisionButton').click();
      }, { radioName, commentId, wantConfirm });
    };
    const continueChecklist = () => b.eval(() => {
      for (const n of new Set([...document.querySelectorAll('input[type=radio]')].map(r => r.name))) { const radios = [...document.querySelectorAll('input[type=radio][name=' + n + ']')]; if (!radios.some(x => x.checked)) { const pick = radios.find(x => x.value === (n === 'loto' ? 'na' : 'yes')); pick.click(); if (n === 'loto') { const t = pick.closest('.checklist-item')?.querySelector('textarea'); if (t) { t.value = 'No stored energy on this task (test reason)'; t.dispatchEvent(new Event('input', { bubbles: true })); } } } }
      const c = document.getElementById('workerConfirmation'); if (!c.checked) c.click();
      [...document.querySelectorAll('button')].find(x => /Continue to Review/.test(x.textContent)).click();
    });

    // ---- the worker prepares a permit through the four wizard pages (LOTO is "not applicable": isolation records are not on the server yet)
    await signIn('worker@e2e.test', people.worker.password);
    await go('/worker/tasks/');
    await until(() => !!document.querySelector('#taskList a[href*="create-permit"]'), 'prepare link');
    await b.eval(() => document.querySelector('#taskList a[href*="create-permit"]').click());
    await until(() => /basic-info/.test(location.pathname) && document.getElementById('workTitle')?.value === 'Weld pump bracket', 'basic info prefilled from the task');
    check('the wizard prefills work type, site, area and schedule from the released task (read from the server)', await b.eval(() => document.getElementById('site').value === 'Plant E2E' && /Hot Work/.test(document.getElementById('permitType').selectedOptions[0].textContent)), '');
    await b.eval(() => document.querySelector('form').requestSubmit());
    await until(() => /risk-assessment/.test(location.pathname) && document.querySelectorAll('.hazard-card').length >= 1, 'risk page with the planned hazard');
    check('the supervisor planned hazard appears locked as the baseline', await b.eval(() => document.querySelector('.hazard-card').dataset.baseline === 'true'), '');
    await b.eval(() => [...document.querySelectorAll('button')].find(x => /Continue to Safety/.test(x.textContent)).click());
    await until(() => /safety-checklist/.test(location.pathname) && document.querySelectorAll('input[type=radio]').length === 30 && document.readyState === 'complete', 'checklist page'); await delay(600);
    await continueChecklist();
    await until(() => /review-submit/.test(location.pathname) && !!document.getElementById('submitPermitButton'), 'review page');
    await delay(1500);
    check('the review page shows the work type and supervisor by name, not by id', await b.eval(() => /Hot Work/.test(document.body.innerText) && /Sam Supervisor/.test(document.body.innerText)), '');
    await shot('permits-wizard-review-server-mode');
    await delay(900); // let the review page finish building before submitting
    await b.eval(() => { const c = document.getElementById('submitConfirmation'); if (!c.checked) c.click(); document.getElementById('submitPermitButton').click(); });
    await statusIs('PENDING_SUPERVISOR_REVIEW');
    let list = await permits();
    check('submitting stores the permit on the server with a server-issued number, awaiting the supervisor', list.length === 1 && /^PTW-12\d\d$/.test(list[0].permitNumber) && list[0].status === 'PENDING_SUPERVISOR_REVIEW' && list[0].hazards.length === 1 && list[0].checklist.every(c => c.answer), JSON.stringify(list[0]).slice(0, 300));
    check('no permit copy is kept in the browser storage', await b.eval(() => Object.keys(localStorage).every(k => !/^safePermit(SubmittedPermits?|Permits)$/.test(k))), '');
    const number = list[0].permitNumber;
    await go('/worker/permits/');
    await until(n => document.body.innerText.includes(n), 'permit in the worker list', number);
    check('the worker list shows the server permit', true);
    await signOut();

    // ---- another worker cannot see it
    await signIn('other@e2e.test', people.other.password);
    await go('/worker/permits/');
    await delay(1000);
    check('a worker who does not own the permit does not see it', await b.eval(n => !document.body.innerText.includes(n), number), '');
    await signOut();

    // ---- the supervisor returns it with a reason; the worker corrects and resubmits
    await signIn('supervisor@e2e.test', people.supervisor.password);
    await go('/supervisor/review-queue/');
    await until(n => document.body.innerText.includes(n), 'permit in the supervisor queue', number);
    await go('/supervisor/review-permit/?id=' + number);
    await until(() => !!document.querySelector('input[name=decision]'), 'review form');
    await b.eval(() => {
      [...document.querySelectorAll('input[name=decision]')].find(r => /return/i.test(r.value)).click();
      const c = document.getElementById('reviewComment'); c.value = 'Add the hot work fire watch details.'; c.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('submitDecisionButton').click();
    });
    await statusIs('RETURNED_FOR_CORRECTION');
    check('the supervisor returns the permit with a reason and the server stores it', true);
    await signOut();
    await signIn('worker@e2e.test', people.worker.password);
    await go('/worker/permit-details/?id=' + number);
    await until(() => /Returned for Correction/.test(document.body.innerText), 'returned status shown to the worker');
    check('the worker sees the permit returned for correction with the reason', await b.eval(() => /fire watch details/.test(document.body.innerText)), '');
    check('the page offers the correction flow', await b.eval(() => !!document.getElementById('correctionAction') && !document.getElementById('correctionAction').hidden), '');
    await b.eval(() => document.getElementById('correctionAction').click());
    await until(() => /basic-info/.test(location.pathname), 'correction opens basic info');
    await delay(1200);
    // the page asks the worker to confirm the recovered working copy of the correction before editing
    await b.eval(() => { const panel = document.getElementById('draftRecovery'); if (panel && !panel.hidden) document.getElementById('recoverDraft').click(); });
    await delay(500);
    await b.eval(() => document.querySelector('form').requestSubmit());
    await until(() => /risk-assessment/.test(location.pathname), 'risk page (correction)'); await delay(800);
    await b.eval(() => [...document.querySelectorAll('button')].find(x => /Continue to Safety/.test(x.textContent)).click());
    await until(() => /safety-checklist/.test(location.pathname), 'checklist page (correction)'); await delay(800);
    await continueChecklist();
    await until(() => /review-submit/.test(location.pathname) && !!document.getElementById('submitPermitButton'), 'review page (correction)');
    await delay(900); // let the review page finish building before submitting
    await b.eval(() => { const c = document.getElementById('submitConfirmation'); if (!c.checked) c.click(); document.getElementById('submitPermitButton').click(); });
    await statusIs('PENDING_SUPERVISOR_REVIEW');
    list = await permits();
    check('the resubmission starts review cycle 2, revision 1, and keeps the first decision as history', list[0].reviewCycle === 2 && list[0].revision === 1 && list[0].approvals.length === 6 && list[0].approvals.some(a => a.cycle === 1 && a.decision === 'RETURNED'), JSON.stringify(list[0].approvals));
    await signOut();

    // ---- the three reviews, in order, through the real review pages
    await signIn('supervisor@e2e.test', people.supervisor.password);
    await go('/supervisor/review-permit/?id=' + number);
    await decide('decision', 'reviewComment');
    await statusIs('PENDING_SAFETY_REVIEW');
    check('the supervisor approves and the permit moves to Safety Review', true);
    await signOut();
    await signIn('safety@e2e.test', people.safety.password);
    await go('/safety/review-permit/?id=' + number);
    await decide('safetyDecision', 'safetyComment', 'safetyConfirmation');
    await statusIs('PENDING_ADMIN_APPROVAL');
    check('the safety officer approves and the permit moves to Admin Approval', true);
    await signOut();
    await signIn('admin@e2e.test', 'E2e-Admin-Pass-1');
    await go('/admin/review-permit/?id=' + number);
    await decide('adminDecision', 'adminComment', 'adminConfirmation');
    await statusIs('APPROVED');
    check('the admin approves; the permit is Approved but not active', true);

    // ---- activation and closing on the active-permits page
    await go('/admin/active-permits/');
    await until(n => [...document.querySelectorAll('.active-card')].some(c => c.innerText.includes(n) && c.querySelector('[data-action=activate]') && !/Pending activation checks/.test(c.innerText)), 'approved permit card with activation checks', number);
    await shot('permits-active-card-server-mode');
    check('every activation check passes from the server records', await b.eval(n => { const card = [...document.querySelectorAll('.active-card')].find(c => c.innerText.includes(n)); return card.querySelectorAll('[data-check=blocked]').length === 0 && card.querySelectorAll('[data-check=passed]').length >= 9; }, number), '');
    await b.eval(n => [...document.querySelectorAll('.active-card')].find(c => c.innerText.includes(n)).querySelector('[data-action=activate]').click(), number);
    await statusIs('ACTIVE');
    check('the admin activates the permit and the server records it as Active', true);
    await delay(800);
    await b.eval(n => { const card = [...document.querySelectorAll('.active-card')].find(c => c.innerText.includes(n)); card.querySelector('[data-action=close]').click(); }, number);
    await delay(400);
    await b.eval(n => {
      const card = [...document.querySelectorAll('.active-card')].find(c => c.innerText.includes(n));
      const t = card.querySelector('textarea'); t.value = 'Bracket welded, area cleaned and handed back.'; t.dispatchEvent(new Event('input', { bubbles: true }));
      const x = card.querySelector('input[name=withoutReport]'); if (x && !x.checked) x.click();
      card.querySelector('[data-action=confirm-close]').click();
    }, number);
    await statusIs('CLOSED');
    list = await permits();
    check('the admin closes the permit with a note (explicit no-report exception until reports are on the server)', list[0].status === 'CLOSED' && list[0].closedWithoutReport === true && /Bracket welded/.test(list[0].closureNotes), JSON.stringify(list[0]).slice(0, 200));

    // ================= slice 4f: safety records (LOTO isolation, stop-work, controlled resume) through the real pages =================
    // A second released task; the worker's permit (prepared through the API: the wizard was exercised above) answers LOTO "yes".
    const task2 = await own.supervisor.call('POST', '/api/tasks', {
      title: 'Replace pump valve', description: 'Replace the isolation valve on the pump discharge line.', permitTypeId: type.id, siteId: site.id, areaId: area.id,
      plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id],
      hazards: [{ hazard: 'Stored energy', controls: 'Lock-out and tag-out of the pump feeder', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 }],
    });
    await own.safety.call('POST', `/api/tasks/${task2.id}/recommendation`, { hazards: task2.hazards.map(h => ({ hazard: h.hazard, controls: h.controls, initialLikelihood: h.initialLikelihood, initialSeverity: h.initialSeverity, residualLikelihood: h.residualLikelihood, residualSeverity: h.residualSeverity })) });
    await own.supervisor.call('POST', `/api/tasks/${task2.id}/release`);
    const draft2 = await own.worker.call('POST', '/api/permits', { taskId: task2.id });
    const codes = ['ppe', 'isolation', 'loto', 'barricade', 'tools', 'access', 'lighting', 'emergency', 'housekeeping', 'toolbox'];
    await own.worker.call('PUT', `/api/permits/${draft2.id}/details`, { plannedWorkerCount: 1 });
    await own.worker.call('PUT', `/api/permits/${draft2.id}/risk`, { hazards: [] });
    await own.worker.call('PUT', `/api/permits/${draft2.id}/checklist`, { answers: codes.map(item => ({ item, answer: 'yes', comment: null })) });
    await own.worker.call('POST', `/api/permits/${draft2.id}/submit`);
    await own.supervisor.call('POST', `/api/permits/${draft2.id}/decision`, { decision: 'approve', comment: 'Operationally reviewed.' });
    const number2 = draft2.permitNumber;
    const status2 = status => until(async s => (await (await fetch('/api/permits')).json()).find(p => p.permitNumber === s.n)?.status === s.status, 'permit 2 status ' + status, { n: number2, status });
    const approveAsSafety = () => b.eval(() => {
      [...document.querySelectorAll('input[name=safetyDecision]')].find(r => /approve/i.test(r.value)).click();
      const c = document.getElementById('safetyComment'); c.value = 'Safety controls verified on site.'; c.dispatchEvent(new Event('input', { bubbles: true }));
      const k = document.getElementById('safetyConfirmation'); if (!k.checked) k.click();
      document.getElementById('submitDecisionButton').click();
    });

    await signOut();
    await signIn('safety@e2e.test', people.safety.password);
    await go('/safety/review-permit/?id=' + number2);
    await until(() => !!document.querySelector('input[name=safetyDecision]'), 'safety review form');
    await approveAsSafety();
    await until(() => /LOTO isolation verification required/.test(document.body.innerText), 'LOTO blocker message');
    check('LOTO "yes" without a verified isolation blocks the Safety decision, with the reason shown (decided by the server)', (await permits()).find(p => p.permitNumber === number2).status === 'PENDING_SAFETY_REVIEW', '');

    await go('/safety/risk-command-center/?id=' + number2 + '#isolations');
    await until(() => !!document.getElementById('suite-new') && document.getElementById('suite-title').innerText === 'Digital LOTO', 'command center on isolations');
    await b.eval(() => document.getElementById('suite-new').click()); await delay(500);
    await b.eval(() => {
      const f = document.getElementById('suite-form'), set = (n, v) => { const e = f.elements[n]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
      set('title', 'Pump feeder isolation'); set('area', 'Pump house'); set('owner', 'Sara Safety'); set('controls', 'Electrical lock-out and tag on feeder breaker 7');
      set('evidence', 'Zero energy verified with tester at 09:10'); set('status', 'Verified'); f.requestSubmit();
    });
    await until(async () => { const r = await (await fetch('/api/safety/isolations')).json(); return r.length === 1 && r[0].status === 'VERIFIED' && r[0].decidedByName === 'Sara Safety'; }, 'isolation verified by the safety officer');
    check('the Safety Officer records and verifies the isolation through the command center; the server stores it with the verifier', true);
    await go('/safety/review-permit/?id=' + number2);
    await until(() => !!document.querySelector('input[name=safetyDecision]'), 'safety review form (again)');
    await approveAsSafety();
    await status2('PENDING_ADMIN_APPROVAL');
    check('with the isolation verified the Safety decision is accepted', true);
    await signOut();

    await admin.call('POST', `/api/permits/${draft2.id}/decision`, { decision: 'approve', comment: 'Final approval.' });
    await admin.call('POST', `/api/permits/${draft2.id}/activate`, {});
    check('the Admin approves and activates (the same blockers are checked by the server)', (await admin.get('/api/permits')).find(p => p.permitNumber === number2).status === 'ACTIVE', '');

    await signIn('worker@e2e.test', people.worker.password);
    await go('/worker/permit-details/?id=' + number2);
    await until(() => !!document.querySelector('.sp-worker-stop form'), 'stop-work form for an active permit');
    await b.eval(() => { const f = document.querySelector('.sp-worker-stop form'); f.querySelector('textarea').value = 'Gas smell near the pump'; f.requestSubmit(); });
    await status2('STOPPED');
    check('the worker stops their own active permit; the server suspends it and opens a stop-work case', (await b.eval(async () => (await (await fetch('/api/safety/stop-work')).json())[0].status)) === 'OPEN', '');
    await signOut();

    await signIn('safety@e2e.test', people.safety.password);
    await go('/safety/risk-command-center/#stopworks');
    await until(() => [...document.querySelectorAll('#suite-list button')].some(x => /Edit/.test(x.textContent)), 'stop-work case listed');
    await b.eval(() => [...document.querySelectorAll('#suite-list button')].find(x => /Edit/.test(x.textContent)).click()); await delay(500);
    await b.eval(() => { const f = document.getElementById('suite-form'), set = (n, v) => { const e = f.elements[n]; e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }; set('evidence', 'Leak repaired and gas test clear at 10:05'); set('status', 'Closed'); f.requestSubmit(); });
    await until(async () => (await (await fetch('/api/safety/stop-work')).json())[0].status === 'CLOSED', 'case closed');
    await status2('STOPPED');
    check('the Safety Officer closes the case with evidence; closing the case does not resume the permit', true);

    await go('/safety/controlled-resume/?id=' + number2);
    await until(() => /evidence loaded/i.test(document.getElementById('result').innerText), 'resume page loaded the permit');
    // Optional stress mode (off by default): SP_E2E_SLOW_RESUME_REFRESH_MS slows the page's own evidence refresh, as on a loaded machine, to prove the steps below wait for the page's real readiness.
    if (Number(process.env.SP_E2E_SLOW_RESUME_REFRESH_MS) > 0) await b.eval(ms => { const f = window.fetch; window.fetch = function (u, o) { const url = String(u && u.url || u), p = f.apply(this, arguments); return /\/api\/safety\/(review|stop-work)/.test(url) ? new Promise(res => setTimeout(() => res(p), ms)) : p; }; }, Number(process.env.SP_E2E_SLOW_RESUME_REFRESH_MS));
    await until(() => !document.getElementById('request').disabled && document.getElementById('result').getAttribute('aria-busy') !== 'true', 'resume page ready for the request (its own refresh finished)');
    await b.eval(() => { const r = document.getElementById('reason'); r.value = 'Leak repaired and gas test clear'; r.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('request').click(); });
    await until(async n => (await (await fetch('/api/permits')).json()).find(p => p.permitNumber === n).safety.resumeRequest?.status === 'PENDING', 'resume request stored', number2);
    await until(() => !document.getElementById('submit').disabled && document.getElementById('result').getAttribute('aria-busy') !== 'true', 'resume page ready for the HSE decision (its own refresh after the request finished)');
    await b.eval(() => {
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); };
      set('reviewer', 'Sara Safety'); set('notes', 'Ventilation and gas test verified'); set('decision', 'approve'); document.getElementById('submit').click();
    });
    await status2('PENDING_SAFETY_REVIEW');
    check('the authorized resume sends Active work back to Safety review (re-authorization), never straight to Active', (await permits()).find(p => p.permitNumber === number2).revision === 1, '');
    await shot('permits-resume-server-mode');

    // ================= slice 4f part 2: risk register, passports, incidents and the SIMOPS scan through the command center =================
    const blockersOf = n => b.eval(async n => { const p = (await (await fetch('/api/permits')).json()).find(x => x.permitNumber === n); return (await (await fetch('/api/safety/review/' + p.id)).json()).blockers; }, n);
    const fillForm = async fields => {
      await b.eval(fields => { const f = document.getElementById('suite-form'); for (const [k, v] of Object.entries(fields)) { const e = f.elements[k]; if (!e) throw Error('no field ' + k); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); } f.requestSubmit(); }, fields);
      // SQL may commit before the UI finishes its awaited refresh/close. Do not navigate through an active save/dirty guard.
      await until(() => document.getElementById('suite-editor').hidden, 'record saved and editor closed');
    };
    const openSection = async hash => { await go('/safety/risk-command-center/?id=' + number2 + '#' + hash); await until(h => !!document.getElementById('suite-new') && location.hash === '#' + h, 'command center ' + hash, hash); await delay(600); };

    await openSection('risks');
    await b.eval(() => document.getElementById('suite-new').click()); await delay(500);
    await fillForm({ title: 'Hot surface near the pump', severity: '5', likelihood: '5', residualLikelihood: '3', controls: 'Insulated guarding and a fire watch', status: 'Open' });
    await until(async () => (await (await fetch('/api/safety/records/risks')).json()).length === 1, 'risk stored');
    check('a risk with a high residual score is recorded against the permit and shown as a blocker by the server', (await blockersOf(number2)).includes('High residual risk requires HSE review'), JSON.stringify(await blockersOf(number2)));
    await b.eval(() => [...document.querySelectorAll('#suite-list button')].find(x => /Edit/.test(x.textContent)).click()); await delay(500);
    await fillForm({ residualLikelihood: '1', controls: 'Insulated guarding, fire watch and a barrier', status: 'Controlled' });
    await until(async () => (await (await fetch('/api/safety/records/risks')).json())[0].status === 'Controlled', 'risk controlled');
    check('lowering the residual risk clears the blocker', !(await blockersOf(number2)).includes('High residual risk requires HSE review'), '');

    await openSection('passports');
    await b.eval(() => document.getElementById('suite-new').click()); await delay(500);
    const due = new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10);
    await fillForm({ title: 'Wael Worker', owner: people.worker.email, due, controls: 'Hot work course certificate', status: 'Verified', permitId: number2 });
    await until(async () => (await (await fetch('/api/safety/records/passports')).json()).length === 1, 'passport stored');
    check('a verified, in-date safety passport is linked to the permit by the Safety Officer (the server records who verified it)', (await b.eval(async () => (await (await fetch('/api/safety/records/passports')).json())[0])).verifiedBy === 'Sara Safety', '');

    await openSection('incidents');
    await b.eval(() => document.getElementById('suite-new').click()); await delay(500);
    await fillForm({ title: 'Near miss at the pump', area: 'Pump house', controls: 'A tool fell from the platform', status: 'Open', permitId: number2 });
    await until(async () => (await (await fetch('/api/safety/records/incidents')).json()).length === 1, 'incident stored');
    check('an incident is recorded on the server and linked to the permit', (await b.eval(async () => (await (await fetch('/api/safety/records/incidents')).json())[0])).permitId === number2, '');

    await openSection('conflicts');
    await b.eval(() => document.getElementById('workflow-scan').click());
    await until(() => /Detected \d+ potential conflict/.test(document.getElementById('workflow-result').innerText), 'SIMOPS scan result');
    check('the SIMOPS scan runs on the server', true);
    await shot('safety-records-server-mode');

    // ================= slice 4g: final work report, audit trail and Contact Us / Admin inbox through the real pages =================
    const area3 = await admin.call('POST', `/api/sites/${site.id}/areas`, { name: 'Tank Farm', code: 'TANK' });
    const task3 = await own.supervisor.call('POST', '/api/tasks', {
      title: 'Inspect tank flange', description: 'Inspect and re-torque the tank flange bolts.', permitTypeId: type.id, siteId: site.id, areaId: area3.id,
      plannedStartAt: new Date(Date.now() - 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 5 * 3600000).toISOString(), workerIds: [people.worker.id],
      hazards: [{ hazard: 'Pressurised bolts', controls: 'Depressurise and verify before loosening', initialLikelihood: 3, initialSeverity: 4, residualLikelihood: 1, residualSeverity: 3 }],
    });
    await own.safety.call('POST', `/api/tasks/${task3.id}/recommendation`, { hazards: task3.hazards.map(h => ({ hazard: h.hazard, controls: h.controls, initialLikelihood: h.initialLikelihood, initialSeverity: h.initialSeverity, residualLikelihood: h.residualLikelihood, residualSeverity: h.residualSeverity })) });
    await own.supervisor.call('POST', `/api/tasks/${task3.id}/release`);
    const draft3 = await own.worker.call('POST', '/api/permits', { taskId: task3.id });
    await own.worker.call('PUT', `/api/permits/${draft3.id}/details`, { plannedWorkerCount: 1 });
    await own.worker.call('PUT', `/api/permits/${draft3.id}/risk`, { hazards: [] });
    await own.worker.call('PUT', `/api/permits/${draft3.id}/checklist`, { answers: codes.map(item => ({ item, answer: item === 'loto' ? 'na' : 'yes', comment: item === 'loto' ? 'No stored energy on this task (test reason)' : null })) });
    await own.worker.call('POST', `/api/permits/${draft3.id}/submit`);
    for (const reviewer of [own.supervisor, own.safety, admin]) await reviewer.call('POST', `/api/permits/${draft3.id}/decision`, { decision: 'approve', comment: 'Approved.' });
    await admin.call('POST', `/api/permits/${draft3.id}/activate`, {});
    const number3 = draft3.permitNumber;
    const report3 = async () => (await admin.get('/api/permits')).find(p => p.permitNumber === number3).report;

    await signOut();
    await signIn('worker@e2e.test', people.worker.password);
    await go('/worker/permit-details/?id=' + number3);
    await until(() => !!document.querySelector('#workerCompletionReport form'), 'final report form for an active permit');
    await b.eval(() => {
      const form = document.querySelector('#workerCompletionReport form'), pickRadio = (name, value) => form.querySelector('input[name=' + name + '][value="' + value + '"]').click();
      pickRadio('workCompleted', 'yes');
      for (const group of new Set([...form.querySelectorAll('input[type=radio]')].map(r => r.name).filter(n => /^hazard\d+$/.test(n)))) pickRadio(group, 'yes');
      pickRadio('unplannedHad', 'none'); pickRadio('incidentLevel', 'near-miss');
      const description = form.elements.incidentDescription; description.value = 'A wrench slipped and fell onto the grating below'; description.dispatchEvent(new Event('input', { bubbles: true }));
      form.elements.siteSafe.click();
      form.requestSubmit();
    });
    await until(async n => (await (await fetch('/api/permits')).json()).find(p => p.permitNumber === n).report?.status === 'SUBMITTED', 'report stored by the server', number3);
    check('the worker files the final report through the page and the server stores it (with its incident level)', (await report3()).incidentLevel === 'NEAR_MISS', '');
    check('the near miss reached the Safety Officer register automatically (created by the server, not the browser)', (await admin.get('/api/safety/records/incidents')).some(i => /reported at completion/.test(i.title) && i.permitId === number3), '');
    await signOut();

    await signIn('supervisor@e2e.test', people.supervisor.password);
    await go('/supervisor/permit-details/?id=' + number3);
    await until(() => [...document.querySelectorAll('#supervisorCompletionReport button')].some(x => /Acknowledge report/.test(x.textContent)), 'acknowledge button');
    await b.eval(() => [...document.querySelectorAll('#supervisorCompletionReport button')].find(x => /Acknowledge report/.test(x.textContent)).click());
    await until(async n => (await (await fetch('/api/permits')).json()).find(p => p.permitNumber === n).report?.status === 'ACKNOWLEDGED', 'report acknowledged', number3);
    check('the assigned supervisor acknowledges the report and the server records who and when', (await report3()).review.reviewer === 'Sam Supervisor', '');
    await signOut();

    const closedByAdmin = await admin.call('POST', `/api/permits/${draft3.id}/close`, { note: 'Flange re-torqued, report acknowledged.' });
    check('with an acknowledged report the Admin closes the permit without the no-report exception', closedByAdmin.status === 'CLOSED' && closedByAdmin.closedWithoutReport === false, JSON.stringify(closedByAdmin).slice(0, 160));
    check('the permit audit trail lists the real actions with their actors', closedByAdmin.auditTrail.some(e => e.type === 'COMPLETION_REPORT_ACKNOWLEDGED' && e.actor === 'Sam Supervisor') && closedByAdmin.auditTrail.some(e => e.type === 'PERMIT_ACTIVATED'), JSON.stringify(closedByAdmin.auditTrail.map(e => e.type)));

    // Contact Us (public) and the Admin inbox
    const waitFor = async (fn, label) => { for (let i = 0; i < 60; i++) { if (await fn()) return true; await delay(250); } throw Error('timeout: ' + label); };
    await go('/contact/');
    await until(() => !!document.getElementById('contactForm'), 'contact form');
    await b.eval(() => {
      const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
      set('contactName', 'Ola Visitor'); set('contactEmail', 'ola@example.test');
      const topic = document.getElementById('contactTopic'); topic.value = [...topic.options].map(o => o.value).find(Boolean); topic.dispatchEvent(new Event('change', { bubbles: true }));
      set('contactMessageInput', 'We would like a walkthrough of the permit workflow.');
      document.getElementById('contactForm').requestSubmit();
    });
    await waitFor(async () => (await admin.get('/api/admin/messages')).length === 1, 'message stored by the server');
    check('a visitor message sent from the Contact Us page is stored by the server', (await admin.get('/api/admin/messages'))[0].name === 'Ola Visitor', '');
    await signIn('admin@e2e.test', 'E2e-Admin-Pass-1');
    await go('/admin/messages/');
    await until(() => /Ola Visitor/.test(document.getElementById('inboxList').innerText), 'message in the admin inbox');
    await b.eval(() => document.querySelector('#inboxList button, #inboxList [role=button], #inboxList li')?.click());
    await delay(500);
    await b.eval(() => document.querySelector('[data-mark-read]')?.click());
    await waitFor(async () => (await admin.get('/api/admin/messages'))[0].readAt !== null, 'message marked read on the server');
    check('the Admin reads the message in the inbox and marks it read (stored by the server)', true);
    await shot('messages-server-mode');
    await go('/admin/reports-audit/');
    await until(n => document.body.innerText.includes(n), 'permit in the reports and audit page', number3);
    check('the Admin reports and audit page shows the server permits and their audit trail', await b.eval(n => /PERMIT_ACTIVATED|activated/i.test(document.body.innerText) && document.body.innerText.includes(n), number3), '');
    check('no page errors', b.errors.length === 0, JSON.stringify(b.errors.slice(0, 3)));
  } catch (error) {
    if (!host && error.record) host = { record: error.record, stop: async () => {} };   // a failed start keeps its evidence record for the database outcome
    check('script completed', false, error.stack || String(error));
    try { if (b) console.log('ERRORS: ' + JSON.stringify(b.errors.slice(0, 4))); console.log('PAGE: ' + JSON.stringify(await b.eval(() => location.href + ' :: ' + [...document.querySelectorAll('.wizard-message,[role=alert],[aria-invalid=true],#draftState,#draftRecovery,.review-message')].map(e => (e.id || e.className) + ':' + (e.innerText || e.value)).join(' | ') + ' FORM ' + JSON.stringify(Object.fromEntries([...(document.querySelector('form') || {elements: []}).elements].filter(e => e.name).map(e => [e.name, e.value])))))); } catch (_) {}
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
