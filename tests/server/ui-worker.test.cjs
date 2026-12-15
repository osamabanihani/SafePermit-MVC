/* Phase 13, batch 1 (Worker workspace): the production-relevant assertions of three legacy browser tests, re-run against the real server with data created through the APIs.
     worker-navigation-states-browser.test.cjs  -> "navigation states and status filters"
     worker-sidebar-clarity-browser.test.cjs    -> "sidebar"
     worker-nine-findings-browser.test.cjs      -> "updates", "task scope", "outcomes" (parts that are server-mode behaviour; see docs/legacy/TRACEABILITY.md for what was retired and why)
   Run: Configuration=Release node --test tests/server/ui-worker.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('worker workspace against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5321 });
  const { b, people } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    await t.test('navigation states: signed-out visitors are sent to sign in, an account without tasks sees an honest empty state', async () => {
      await b.goto('/auth/login/');
      await b.eval(() => localStorage.setItem('safePermitLanguage', 'en'));
      await b.goto('/worker/tasks/');
      await until(() => /\/auth\/login\//.test(location.pathname), 'signed-out visitor sent to the sign-in page');
      await b.signIn(people.other);                                                       // a worker with no task
      await b.goto('/worker/tasks/');
      await until(() => !!document.getElementById('taskFeedback') && document.getElementById('taskFeedback').dataset.state === 'empty', 'empty state');
      assert.match(await b.eval(() => document.getElementById('taskList').textContent), new RegExp(people.other.name));
      assert.equal(await b.eval(() => document.querySelector('#taskList a[href*="login"]')), null, 'no sign-in prompt for a signed-in account');
      assert.equal(await b.eval(() => document.querySelectorAll('#taskList a[href*="create-permit"]').length), 0, 'no invented task');
      await b.goto('/worker/dashboard/'); await b.signOut();
    });

    // One permit of the worker in every stage (each in its own area), created through the real rules.
    const stages = ['DRAFT', 'PENDING_SUPERVISOR_REVIEW', 'APPROVED', 'ACTIVE', 'STOPPED', 'RETURNED', 'REJECTED', 'CLOSED'];
    const made = {};
    for (const stage of stages) made[stage] = (await ui.permit(stage, { title: 'Navigation ' + stage })).permit;

    await t.test('navigation states: every status filter shows exactly its permits and the counters follow', async () => {
      await b.signIn(people.worker);
      const lifecycle = { active: ['Active'], stopped: ['Stopped'], returned: ['Returned for Correction'], draft: ['Draft'], pending: ['Pending Supervisor Review'] };
      for (const [filter, expected] of Object.entries(lifecycle)) {
        await b.goto('/worker/permits/?status=' + filter);
        await until(() => Number(document.getElementById('permitTableBody').dataset.listTotal) >= 8, 'permit list loaded (' + filter + ')'); // the list states its total; only the rows that pass the filter are in the page
        assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)')].map(row => row.dataset.lifecycle || 'Draft')), expected, filter);
        if (filter === 'pending') assert.equal(await b.eval(() => document.querySelector('[data-status-filter=pending] strong').textContent), '1');
      }
      await b.goto('/worker/permits/');
      await until(() => !!document.querySelector('[data-lifecycle=Rejected]'), 'rejected row');
      assert.equal(await b.eval(() => document.querySelector('[data-lifecycle=Rejected]').dataset.status), 'rejected');
      await b.goto('/worker/approval-tracking/');
      assert.equal(await b.eval(() => document.querySelector('.sp-permit-state--missing h1').textContent), 'Choose a permit to track');
      assert.equal(await b.eval(async () => (await fetch('/api/auth/me', { credentials: 'same-origin' })).status), 200, 'the visit did not end the session');
      await b.goto('/worker/safety-guidance/');
      assert.equal(await b.eval(async () => (await fetch('/api/auth/me', { credentials: 'same-origin' })).status), 200);
    });

    await t.test('sidebar: every destination once, the cycle first, status shortcuts mark the right item, phone layout in Arabic and dark mode', async () => {
      await ui.task();                                                                    // a released task to prepare a permit for
      await b.goto('/worker/tasks/');
      await until(() => !!document.querySelector('#workerSidebar .sp-session-nav a') && !!document.querySelector('.sp-worker-task__actions .sp-btn'), 'tasks page with a task');
      const state = await b.eval(() => { const links = [...document.querySelectorAll('#workerSidebar .sp-session-nav a')]; return { ids: links.map(a => a.dataset.spNavId).sort(), routes: links.map(a => a.pathname + a.search + a.hash), sections: document.querySelectorAll('.sp-worker-nav-section').length, memory: document.querySelectorAll('#workerSidebar .sp-session-memory a').length }; });
      assert.deepEqual(state.ids, ['home', ...await b.eval(() => SafePermitNav.roles.worker.items.map(e => e.id))].sort());
      assert.equal(new Set(state.routes).size, state.routes.length, 'no destination twice'); assert.equal(state.sections, 2); assert.equal(state.memory, 0);
      for (const id of ['dashboard', 'create', 'notifications', 'permits', 'drafts', 'returned', 'rejected', 'ready', 'active', 'stopped']) assert.equal(await b.eval(x => !!document.querySelector('.sp-worker-navigation [data-sp-nav-id="' + x + '"]'), id), true, id);
      assert.equal(await b.eval(() => !!document.querySelector('.sp-worker-navigation [data-sp-nav-id=tracking]')), true);
      assert.equal(await b.eval(() => { const icon = id => (document.querySelector('#workerSidebar [data-sp-nav-id="' + id + '"] svg') || {}).innerHTML || ''; return !!icon('ready') && icon('ready') !== icon('tracking'); }), true, 'awaiting activation has its own icon');
      assert.deepEqual(await b.eval(() => { const first = document.querySelector('.sp-worker-navigation .sp-worker-nav-section a'); return [first.dataset.spNavId, first.textContent.trim(), !!document.querySelector('.sp-worker-support [data-sp-nav-id=home]')]; }), ['dashboard', 'Dashboard', true]);
      assert.equal(await b.eval(() => document.querySelector('.sp-worker-task__actions .sp-btn').getBoundingClientRect().height >= 44), true, 'touch-sized primary action');
      assert.equal(await b.eval(() => document.querySelector('.sp-worker-task__actions .sp-btn').textContent), 'Prepare my permit');
      for (const [id, status] of [['ready', 'ready'], ['active', 'active'], ['stopped', 'stopped'], ['returned', 'returned']]) {
        await b.goto('/worker/permits/?status=' + status);
        await until(() => !!document.querySelector('#workerSidebar a[aria-current=page]'), 'current item (' + status + ')');
        assert.equal(await b.eval(() => document.querySelector('#workerSidebar a[aria-current=page]').dataset.spNavId), id, status);
        assert.equal(await b.eval(() => document.getElementById('workerStatusShortcuts')), null);
      }
      await b.goto('/worker/tasks/'); await ui.phone(); await ui.language('ar'); await ui.theme('dark');
      await b.eval(() => document.getElementById('sidebarOpen').click()); await ui.delay(150);
      assert.equal(await b.eval(() => document.getElementById('workerSidebar').inert), false, 'the opened sidebar is reachable');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll on a phone');
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-worker-nav-section .sp-session-nav-heading').length), 2);
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      await b.goto('/worker/dashboard/'); await b.signOut();
      await b.signIn(people.supervisor); await b.goto('/supervisor/dashboard/');                // other roles keep their own navigation
      assert.equal(await b.eval(() => document.getElementById('supervisorSidebar').hasAttribute('data-sp-worker-nav')), false);
      assert.equal(await b.eval(() => !!document.querySelector('.sp-session-priority [data-sp-nav-id=pending]')), true);
      await b.goto('/supervisor/dashboard/'); await b.signOut();
    });

    await t.test('updates: each assignment is an update, one can be marked read and the state survives a reload; other people\'s records never appear', async () => {
      await b.signIn(people.worker);
      await b.goto('/worker/notifications/');
      await until(() => document.querySelectorAll('[data-event-id]').length >= 2, 'update feed');
      const total = await b.eval(() => document.querySelectorAll('[data-event-id]').length);
      assert.equal(await b.eval(() => document.getElementById('unreadCount').textContent), String(total), 'everything starts unread');
      const event = await b.eval(() => document.querySelector('[data-event-id]').dataset.eventId);
      await b.eval(() => document.querySelector('[data-event-id] button').click());
      await b.goto('/worker/notifications/');
      await until(() => document.querySelectorAll('[data-event-id]').length >= 2, 'feed after reload');
      assert.equal(await b.eval(id => document.querySelector('[data-event-id="' + id + '"]').dataset.read, event), 'true');
      assert.equal(await b.eval(() => document.getElementById('unreadCount').textContent), String(total - 1));
      assert.equal(await b.eval(n => [...document.querySelectorAll('[data-event-id]')].some(e => e.textContent.includes(n)), 'Other site job'), false);
    });

    await t.test('task scope: a task-driven wizard locks the scope the supervisor set, and a returned or approved permit says what happens next', async () => {
      const task = await ui.task({ title: 'Scope check job' });
      await b.goto('/worker/create-permit/basic-info/?task=' + task.id);
      await until(() => document.getElementById('workTitle') && document.getElementById('workTitle').value === 'Scope check job', 'basic info from the task');
      assert.equal(await b.eval(() => document.querySelector('.sp-task-switch')), null, 'no switching between tasks inside the wizard');
      assert.equal(await b.eval(() => document.getElementById('basicInfoForm').hidden), false);
      assert.equal(await b.eval(() => document.getElementById('description').readOnly), true, 'the description comes from the supervisor and is read-only');
      await b.goto('/worker/permit-details/?id=' + made.RETURNED.permitNumber);
      await until(() => !!document.getElementById('workerNextStep'), 'next step panel');
      assert.match(await b.eval(() => document.getElementById('workerNextStep').textContent), /Clarify the isolation verification/);
      assert.equal(await b.eval(() => document.querySelector('#workerNextStep #correctionAction').textContent), 'Open correction form');
      await b.goto('/worker/permit-details/?id=' + made.APPROVED.permitNumber);
      await until(() => !!document.getElementById('workerNextStep'), 'next step panel (approved)');
      assert.match(await b.eval(() => document.getElementById('workerNextStep').textContent), /awaiting activation/);
    });

    await t.test('outcomes on a phone in Arabic and dark mode do not overflow, and the page reports no script errors or policy violations', async () => {
      await b.goto('/worker/notifications/'); await ui.phone(); await ui.theme('dark'); await ui.language('ar');
      await until(() => document.querySelectorAll('#notificationsList .notification-item').length >= 1, 'notifications on a phone');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      assert.deepEqual(b.errors, [], 'no page errors');
      await ui.expectNoCspViolation('worker workspace');
    });
  } finally { await ui.stop(); }
});
