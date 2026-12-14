/* Server-mode UI harness (phase 13). A migrated legacy browser test no longer seeds localStorage: it asks this harness for a real host on a throwaway database, a company with one
   account per role, a real browser, and permits/tasks/safety records created through the supported APIs. Everything a test needs is on the object returned by `serverUi`:
     ui.world            company, people (admin, supervisor, safety, worker, other) and their API sessions
     ui.b                the browser (b.goto, b.eval, b.until, b.signIn(person), b.signOut())
     ui.task(options)    a released task for the worker
     ui.permit(stage)    a permit of the worker at DRAFT, PENDING_SUPERVISOR_REVIEW, PENDING_SAFETY_REVIEW, PENDING_ADMIN_APPROVAL, APPROVED, ACTIVE,
                         RETURNED, REJECTED, STOPPED or CLOSED (each in its own work area, through the real rules)
     ui.desktop() / ui.phone() / ui.language('ar') / ui.theme('dark')   viewport and preference helpers (preferences stay in the browser by design)
   Run a suite with: Configuration=Release node --test tests/server/<file>.test.cjs */
const { startHost, delay } = require('./harness.cjs');

async function serverUi({ port, env = {}, migrateTo }) {
  const host = await startHost({ port, env, migrateTo });
  let world, b;
  try { world = await host.company(); b = await host.browser(); }
  catch (error) { await host.stop().catch(stopError => console.error(stopError.message)); throw error; }   // the owned host and database do not outlive a failed set-up
  let areaIndex = 0;
  const csp = [];
  await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });

  const ui = {
    host, world, b, delay,
    people: world.people, sessions: world.sessions,
    /** A released task for the worker in the next free work area. */
    async task(options = {}) {
      const area = world.areas[areaIndex++ % world.areas.length];
      return host.task(world, { area, ...options });
    },
    /** A permit of the worker at the stage, created through the real API rules. Returns { permit, task }. */
    async permit(stage, options = {}) {
      const direct = ['DRAFT', 'PENDING_SUPERVISOR_REVIEW', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'APPROVED', 'ACTIVE'];
      const area = world.areas[areaIndex++ % world.areas.length];
      if (direct.includes(stage)) return host.permitAt(world, stage, { area, ...options });
      if (stage === 'RETURNED' || stage === 'REJECTED') {
        const made = await host.permitAt(world, 'PENDING_SUPERVISOR_REVIEW', { area, ...options });
        await world.sessions.supervisor.call('POST', `/api/permits/${made.permit.id}/decision`, { decision: stage === 'RETURNED' ? 'return' : 'reject', comment: options.comment || (stage === 'RETURNED' ? 'Clarify the isolation verification' : 'The work cannot go ahead as planned.') });
        return { ...made, permit: await world.sessions.admin.get(`/api/permits/${made.permit.id}`) };
      }
      if (stage === 'STOPPED') {
        const made = await host.permitAt(world, 'ACTIVE', { area, ...options });
        await world.sessions.safety.call('POST', '/api/safety/stop-work', { permit: made.permit.permitNumber, title: 'Gas smell near the work', unsafeCondition: 'A gas smell was reported at the work area.' });
        return { ...made, permit: await world.sessions.admin.get(`/api/permits/${made.permit.id}`) };
      }
      if (stage === 'CLOSED') {
        const made = await host.permitAt(world, 'ACTIVE', { area, ...options });
        await world.sessions.admin.call('POST', `/api/permits/${made.permit.id}/close`, { note: 'Closed for the test.', withoutReport: true });
        return { ...made, permit: await world.sessions.admin.get(`/api/permits/${made.permit.id}`) };
      }
      throw Error('unknown stage ' + stage);
    },
    async desktop() { await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false }); },
    async phone() { await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false }); },
    // b.signIn can return while the page is still loading its scripts, so wait until the language / theme library exists instead of calling it blind.
    async language(code) { await b.until(() => !!(window.SafePermitI18n && window.SafePermitI18n.setLanguage), 'language library ready'); await b.eval(c => window.SafePermitI18n.setLanguage(c), code); await delay(150); },
    async theme(name) { await b.until(() => !!(window.SafePermitTheme && window.SafePermitTheme.setTheme), 'theme library ready'); await b.eval(n => window.SafePermitTheme.setTheme(n), name); await delay(100); },
    /** Fails when the page reported a Content Security Policy violation. */
    async expectNoCspViolation(label = '') { const v = await b.eval(() => window.__csp || []); if (v.length) throw Error('CSP violations ' + label + ': ' + v.join('; ')); },
    async stop() { try { await b.close(); } finally { await host.stop(); } },
  };
  return ui;
}

module.exports = { serverUi };
