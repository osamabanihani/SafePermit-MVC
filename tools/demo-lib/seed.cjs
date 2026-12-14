/* Release A demo setup (A4): the synthetic company, the accounts and the scenario records for the A5 walkthroughs.
   Everything goes through the application's HTTP API (the same rules as a real user), nothing is written to the database directly, and nothing is deleted.
   Progress is recorded in `state.seed` after every write, so an interrupted run can continue without creating anything twice. */
'use strict';
const { session } = require('./api.cjs');

const CHECKLIST_CODES = ['ppe', 'isolation', 'loto', 'barricade', 'tools', 'access', 'lighting', 'emergency', 'housekeeping', 'toolbox'];
const HAZARD = { hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the work', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 };

const SITE = { name: 'Demo Plant', code: 'DEMO' };
const AREAS = [['Pump House', 'PUMP'], ['Tank Yard', 'TANK'], ['Workshop', 'WORK'], ['Boiler Room', 'BOIL'], ['Loading Dock', 'DOCK'], ['Yard Gate', 'GATE'], ['Stores', 'STOR'], ['Compressor House', 'COMP'], ['Laboratory', 'LAB'], ['Roof Deck', 'ROOF'], ['Control Room', 'CTRL'], ['Water Treatment', 'WATR']];

/** Company accounts created through the Admin API (the first Admin and the Platform Owner come from the installer commands). All synthetic, on the reserved .test domain. */
const PEOPLE = [
  { key: 'supervisor', name: 'Demo Supervisor', role: 'SITE_SUPERVISOR', label: 'Supervisor' },
  { key: 'safety', name: 'Demo Safety Officer', role: 'SAFETY_MANAGER', label: 'Safety Officer' },
  { key: 'worker', name: 'Demo Worker', role: 'WORKER', label: 'Worker' },
  { key: 'worker2', name: 'Demo Second Worker', role: 'WORKER', label: 'Worker (second account)' },
];
const emailFor = key => `${key}@demo.safepermit.test`;

/** What each scenario leaves behind, for the presenter and for the A5 walkthroughs. `to` is the stage the permit is taken to; null means "task only". */
const SCENARIOS = [
  { id: 'S01', title: 'Demo S01 - Released task, no permit yet', task: 'released', to: null, walkthrough: 'Worker: create a permit from the released task through the four-step wizard; draft recovery, refresh and Back.' },
  { id: 'S02', title: 'Demo S02 - Task awaiting the Safety recommendation', task: 'created', to: null, walkthrough: 'Safety Officer: recommend or return the planned hazards (the worker cannot see this task yet).' },
  { id: 'S03', title: 'Demo S03 - Permit pending Supervisor review', task: 'released', to: 'PENDING_SUPERVISOR_REVIEW', walkthrough: 'Supervisor: review and decide; Return, Reject or Approve.' },
  { id: 'S04', title: 'Demo S04 - Permit pending Safety review', task: 'released', to: 'PENDING_SAFETY_REVIEW', walkthrough: 'Safety Officer: review the evidence panel and decide.' },
  { id: 'S05', title: 'Demo S05 - Permit pending Admin approval', task: 'released', to: 'PENDING_ADMIN_APPROVAL', walkthrough: 'Admin: final approval (approval is not activation).' },
  { id: 'S06', title: 'Demo S06 - Approved permit waiting for activation', task: 'released', to: 'APPROVED', walkthrough: 'Admin: separate activation and its re-checks.' },
  { id: 'S07', title: 'Demo S07 - Active permit for QR and closure', task: 'released', to: 'ACTIVE', walkthrough: 'Worker: signed QR; anyone: public QR verification; worker report then Admin closure.' },
  { id: 'S08', title: 'Demo S08 - Active permit for a live Stop-Work', task: 'released', to: 'ACTIVE', walkthrough: 'Worker or Safety Officer: stop work live and show that stopping is not closing or resuming.' },
  { id: 'S09', title: 'Demo S09 - Stopped permit for controlled resume', task: 'released', to: 'STOPPED', walkthrough: 'Safety Officer: close the stop case, request and decide a controlled resume (returns to Pending Safety Review).' },
  { id: 'S10', title: 'Demo S10 - Permit returned for correction', task: 'released', to: 'RETURNED', walkthrough: 'Worker: correct and resubmit a returned permit.' },
];

/** Timing: started an hour ago, ends in 20 hours (21 hours, under the default 24-hour maximum). Approved, Active and Stopped permits expire at their end, so set up the demo the day it is used. */
const WINDOW = { startHoursAgo: 1, endHoursAhead: 20 };

function freshSeedState() { return { site: null, areas: {}, people: {}, scenarios: {} }; }

async function login(origin, email, password) {
  const s = session(origin);
  await s.call('POST', '/api/auth/login', { email, password });
  return s;
}

/**
 * @param {object} o
 * @param {string} o.origin       the running host
 * @param {{email:string,password:string}} o.admin  the first Admin (created by the installer command)
 * @param {Record<string,string>} o.passwords       chosen password per person key (supervisor, safety, worker, worker2)
 * @param {object} o.state        the persisted state object (state.seed is created here)
 * @param {(note:string)=>void} o.save   persists the state after every write
 * @param {(line:string)=>void} o.log
 */
async function seedCompany({ origin, admin, passwords, state, save, log, clock = () => Date.now() }) {
  const seed = state.seed || (state.seed = freshSeedState());
  const remember = () => save(state);
  const adminSession = await login(origin, admin.email, admin.password);

  if (!seed.site) { const site = await adminSession.call('POST', '/api/sites', SITE); seed.site = site.id; remember(); log('site ' + SITE.code); }
  for (const [name, code] of AREAS) {
    if (seed.areas[code]) continue;
    const area = await adminSession.call('POST', `/api/sites/${seed.site}/areas`, { name, code }); seed.areas[code] = area.id; remember();
  }
  log(`areas ${Object.keys(seed.areas).length}`);

  const types = await adminSession.get('/api/permit-types');
  const type = types.find(t => t.code === 'HOT');
  if (!type) throw Error('The standard Hot Work permit type is missing. Run the permit-types step first.');

  const sessions = { admin: adminSession };
  for (const p of PEOPLE) {
    const known = seed.people[p.key] || (seed.people[p.key] = {});
    const password = passwords[p.key];
    if (!known.id) {
      const created = await adminSession.call('POST', '/api/admin/users', { fullName: p.name, email: emailFor(p.key), role: p.role, employeeNumber: 'DEMO-' + p.key.toUpperCase(), phone: '0790001111', jobTitle: 'Demonstration account' });
      known.id = created.user.id; known.temporaryPassword = created.temporaryPassword; remember();
    }
    if (!known.passwordSet) {
      const own = await login(origin, emailFor(p.key), known.temporaryPassword);
      await own.call('POST', '/api/auth/set-initial-password', { newPassword: password });
      known.passwordSet = true; delete known.temporaryPassword; remember(); sessions[p.key] = own;
    } else sessions[p.key] = await login(origin, emailFor(p.key), password);
    log('account ' + p.key);
  }

  const areaCodes = AREAS.map(a => a[1]);
  for (const [i, sc] of SCENARIOS.entries()) {
    const rec = seed.scenarios[sc.id] || (seed.scenarios[sc.id] = { area: areaCodes[i], steps: [] });
    const done = step => rec.steps.includes(step), mark = step => { rec.steps.push(step); remember(); };
    if (!done('task')) {
      const now = clock();
      const task = await sessions.supervisor.call('POST', '/api/tasks', {
        title: sc.title, description: sc.title + '. Synthetic demonstration data for the A5 walkthroughs.', permitTypeId: type.id, siteId: seed.site, areaId: seed.areas[rec.area],
        plannedStartAt: new Date(now - WINDOW.startHoursAgo * 3600000).toISOString(), plannedEndAt: new Date(now + WINDOW.endHoursAhead * 3600000).toISOString(),
        workerIds: [seed.people.worker.id], hazards: [HAZARD],
      });
      rec.taskId = task.id; mark('task');
    }
    if (sc.task === 'released') {
      if (!done('recommended')) { await sessions.safety.call('POST', `/api/tasks/${rec.taskId}/recommendation`, { hazards: [HAZARD] }); mark('recommended'); }
      if (!done('released')) { await sessions.supervisor.call('POST', `/api/tasks/${rec.taskId}/release`); mark('released'); }
    }
    if (!sc.to) { log(`scenario ${sc.id}`); continue; }

    if (!done('permit')) { const permit = await sessions.worker.call('POST', '/api/permits', { taskId: rec.taskId }); rec.permitId = permit.id; rec.permitNumber = permit.permitNumber; mark('permit'); }
    if (!done('filled')) {
      await sessions.worker.call('PUT', `/api/permits/${rec.permitId}/details`, { plannedWorkerCount: 1 });
      await sessions.worker.call('PUT', `/api/permits/${rec.permitId}/risk`, { hazards: [] });
      await sessions.worker.call('PUT', `/api/permits/${rec.permitId}/checklist`, { answers: CHECKLIST_CODES.map(item => ({ item, answer: item === 'loto' ? 'na' : 'yes', comment: item === 'loto' ? 'No stored energy on this task (test reason)' : null })) });
      mark('filled');
    }
    if (!done('submitted')) { await sessions.worker.call('POST', `/api/permits/${rec.permitId}/submit`); mark('submitted'); }
    const decide = async (step, who, decision) => { if (!done(step)) { await sessions[who].call('POST', `/api/permits/${rec.permitId}/decision`, { decision, comment: decision === 'approve' ? 'Approved for the demonstration.' : 'Please clarify the isolation verification before resubmitting.' }); mark(step); } };
    const ladder = [['supervisor-approved', 'supervisor'], ['safety-approved', 'safety'], ['admin-approved', 'admin']];
    const through = { PENDING_SUPERVISOR_REVIEW: 0, PENDING_SAFETY_REVIEW: 1, PENDING_ADMIN_APPROVAL: 2, APPROVED: 3, ACTIVE: 3, STOPPED: 3 }[sc.to];
    if (sc.to === 'RETURNED') await decide('supervisor-returned', 'supervisor', 'return');
    else for (const [step, who] of ladder.slice(0, through)) await decide(step, who, 'approve');
    if (sc.to === 'ACTIVE' || sc.to === 'STOPPED') if (!done('activated')) { await sessions.admin.call('POST', `/api/permits/${rec.permitId}/activate`, {}); mark('activated'); }
    if (sc.to === 'STOPPED' && !done('stopped')) {
      await sessions.safety.call('POST', '/api/safety/stop-work', { permit: rec.permitNumber, title: 'Gas smell near the work', unsafeCondition: 'A gas smell was reported at the work area (synthetic demonstration).' }); mark('stopped');
    }
    log(`scenario ${sc.id}`);
  }
  return seed;
}

/** Permits by status the scenarios above must produce, and the other counts a complete setup must show. */
const EXPECTED = Object.freeze({
  users: 6, tasks: SCENARIOS.length, permits: SCENARIOS.filter(s => s.to).length, sites: 1, areas: AREAS.length,
  permitsByStatus: { PENDING_SUPERVISOR_REVIEW: 1, PENDING_SAFETY_REVIEW: 1, PENDING_ADMIN_APPROVAL: 1, APPROVED: 1, ACTIVE: 2, STOPPED: 1, RETURNED_FOR_CORRECTION: 1 },
});

module.exports = { seedCompany, freshSeedState, PEOPLE, SCENARIOS, AREAS, SITE, WINDOW, EXPECTED, emailFor, CHECKLIST_CODES };
