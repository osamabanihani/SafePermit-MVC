/* Phase 13, batch 6: workspace-navigation-browser.test.cjs and the list-context part of worker-cycle-acceptance-browser.test.cjs against the real server.
   Not carried over from worker-cycle-acceptance: the browser draft shelf, stale-draft and quota-failure cases (drafts are a legitimate browser-local convenience and stay tested by the legacy test).
   Run: Configuration=Release node --test tests/server/ui-navigation.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('workspace navigation and list context against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5326 });
  const { b, people } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const me = () => b.eval(async () => (await fetch('/api/auth/me', { credentials: 'same-origin' })).status);
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await ui.permit('ACTIVE', { title: 'Navigation active' });

    for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
      await t.test(role + ': public information pages keep the session and offer the way back to the workspace', async () => {
        await b.signIn(people[role]);
        for (const route of ['/resources/safety-review/', '/resources/risk-assessment/', '/resources/approval-tracking/', '/about/', '/contact/', '/']) {
          await b.goto(route);
          await until(() => !!window.SafePermitWorkspaceNavigation && !!SafePermitWorkspaceNavigation.destination(), 'workspace navigation on ' + route);
          assert.equal(await me(), 200, role + ' still signed in on ' + route);
          assert.equal(await b.eval(() => [...document.querySelectorAll('a[href]')].some(a => new URL(a.href).pathname === '/auth/login/')), false, role + ' ' + route + ' offers no redundant sign-in');
        }
        await b.goto('/resources/safety-review/');
        await until(() => !!document.querySelector('.public-actions a[data-sp-workspace-entry]'), 'workspace entry');
        await b.eval(() => document.querySelector('.public-actions a[data-sp-workspace-entry]').click());
        await until(r => location.pathname.endsWith('/' + r + '/dashboard/'), 'back in the ' + role + ' workspace', role);
        if (role === 'worker') {
          await until(() => !!document.querySelector('[data-sp-nav-id="guidance"]'), 'guidance link');
          await b.eval(() => document.querySelector('[data-sp-nav-id="guidance"]').click());
          await until(() => location.pathname.endsWith('/worker/safety-guidance/') && !!document.querySelector('.sp-session-account'), 'guidance inside the workspace');
          assert.equal(await b.eval(() => document.querySelector('[data-sp-nav-id="guidance"]').getAttribute('aria-current')), 'page');
          assert.equal(await me(), 200);
        }
        assert.deepEqual(b.errors, []);
        await b.goto('/' + role + '/dashboard/'); await b.signOut();
      });
    }

    await t.test('a signed-out visitor sees the sign-in entries, and a lingering role preference does not sign anyone in', async () => {
      await b.goto('/auth/login/');
      await b.eval(() => localStorage.setItem('safePermitCurrentRole', 'admin'));
      await b.goto('/resources/safety-review/');
      await until(() => !!window.SafePermitWorkspaceNavigation && document.querySelectorAll('[data-sp-login-link]').length >= 2, 'login links');
      assert.equal(await me(), 401, 'the preference did not create a session');
      assert.equal(await b.eval(() => [...document.querySelectorAll('[data-sp-login-link]')].every(a => new URL(a.href).pathname === '/auth/login/')), true);
      await b.eval(() => localStorage.removeItem('safePermitCurrentRole'));
    });

    await t.test('a deactivated account loses the workspace entry and the server session', async () => {
      await b.signIn(people.worker);
      await b.goto('/resources/safety-review/');
      await until(() => !!document.querySelector('[data-sp-workspace-entry]'), 'workspace entry while active');
      await ui.sessions.admin.call('PUT', `/api/admin/users/${people.worker.id}/status`, { status: 'INACTIVE' });
      assert.equal(await me(), 401, 'the server refuses the disabled account on the next request');
      await b.goto('/worker/dashboard/');
      await until(() => /\/auth\/login\//.test(location.pathname), 'sent to sign in');
    });

    await t.test('worker lists keep their context: a search with no match offers to clear it and stays on the chosen status; phone Arabic dark no overflow', async () => {
      await ui.sessions.admin.call('PUT', `/api/admin/users/${people.worker.id}/status`, { status: 'ACTIVE' });
      await b.signIn(people.worker);
      await b.goto('/worker/permits/?status=active&q=missing');
      await until(() => !!document.querySelector('.sp-list-feedback button'), 'no-match feedback');
      assert.equal(await b.eval(() => document.querySelector('.permits-header h1').textContent), 'Active work');
      await b.eval(() => document.querySelector('.sp-list-feedback button').click());
      assert.equal(await b.eval(() => new URLSearchParams(location.search).get('status')), 'active');
      await ui.delay(150);
      assert.equal(await b.eval(() => document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)').length), 1, 'clearing the search shows the active permit');
      await ui.phone(); await ui.theme('dark'); await ui.language('ar'); await ui.delay(200);
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await b.goto('/worker/tasks/');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('navigation');
    });
  } finally { await ui.stop(); }
});
