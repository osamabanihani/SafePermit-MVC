/* Phase 13, batch 5: server-mode smoke coverage for the pages behind the S-category legacy tests (contact, closure/activation, expiry, completion report, task hazards, settings, assignments...).
   Every destination in every role's navigation is opened as that role against the real server with data present: it must stay on its page, render a heading, raise no script error and no CSP violation.
   A signed-in role must also be refused on another role's workspace pages by the server (not just hidden by the UI).
   Run: Configuration=Release node --test tests/server/ui-smoke.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('every navigation destination opens in server mode for its role', { timeout: 1200000 }, async t => {
  const ui = await serverUi({ port: 5325 });
  const { b, people } = ui;
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    for (const stage of ['ACTIVE', 'STOPPED', 'PENDING_SUPERVISOR_REVIEW', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'APPROVED', 'RETURNED', 'CLOSED']) await ui.permit(stage, { title: 'Smoke ' + stage });
    await ui.task({ title: 'Smoke task' });

    const visited = {};
    for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
      await t.test(role + ': every destination opens, shows a heading, and raises no error or policy violation', async () => {
        await b.signIn(people[role]);
        await b.goto('/' + role.replace('safety', 'safety') + '/dashboard/');
        const routes = await b.eval(r => { const items = (SafePermitNav.roles[r] || {}).items || []; return [...new Set(items.map(i => i.route).filter(x => x && !x.includes('#') && !x.includes('?')))]; }, role);
        assert.ok(routes.length >= 5, 'navigation lists destinations for ' + role + ': ' + routes.length);
        visited[role] = routes.length;
        for (const route of routes) {
          b.errors.length = 0;
          await b.goto('/' + route);
          await ui.delay(250);
          const state = await b.eval(() => ({ path: location.pathname, ready: document.readyState, heading: !!document.querySelector('h1,h2'), bodyLen: document.body.textContent.trim().length }));
          assert.equal(state.path, '/' + route, role + ' stayed on ' + route + ' (was sent to ' + state.path + ')');
          assert.ok(state.heading && state.bodyLen > 50, route + ' rendered content');
          assert.deepEqual(b.errors, [], 'no page errors on ' + route);
          await ui.expectNoCspViolation(route);
        }
        await b.goto('/' + role + '/dashboard/'); await b.signOut();
      });
    }

    await t.test('a role is refused on another role\'s workspace by the server', async () => {
      await b.signIn(people.worker);
      for (const route of ['admin/users/', 'admin/settings/', 'safety/dashboard/', 'supervisor/review-queue/']) {
        await b.goto('/' + route); await ui.delay(300);
        const path = await b.eval(() => location.pathname);
        assert.notEqual(path, '/' + route, 'worker is not allowed on ' + route);
      }
      assert.equal(await b.eval(async () => (await fetch('/api/admin/users', { credentials: 'same-origin' })).status), 403);
      await b.goto('/worker/dashboard/'); await b.signOut();
    });

    assert.ok(Object.values(visited).reduce((a, b) => a + b, 0) >= 20, 'visited ' + JSON.stringify(visited));
  } finally { await ui.stop(); }
});
