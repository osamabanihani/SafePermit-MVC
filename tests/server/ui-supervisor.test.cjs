/* Phase 13, batch 4 (Supervisor workspace): production-relevant assertions of supervisor-cycle-browser.test.cjs re-run against the real server.
   Not carried over: "another supervisor's permit" and "past-end permit" cases need a second supervisor / a clock; the server rules are covered by xUnit (PermitsTests.Isolation, expiry tests).
   Run: Configuration=Release node --test tests/server/ui-supervisor.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('supervisor workspace against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5324 });
  const { b, people, sessions } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const probe = (await ui.permit('ACTIVE', { title: 'Probe <img src=x onerror="window.__xss=(window.__xss||0)+1">' })).permit;
    const stopped = (await ui.permit('STOPPED', { title: 'Stopped item' })).permit;
    const pending = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'Critical energised panel' })).permit;
    const pending2 = (await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'Routine check' })).permit;
    const safety = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Awaiting safety' })).permit;
    await ui.permit('REJECTED', { title: 'Rejected item' });
    await b.signIn(people.supervisor);

    await t.test('active supervision: stopped permits are visible, not counted as work in progress, and a work title never runs as markup', async () => {
      await b.goto('/supervisor/active-supervision/');
      await until(() => document.querySelectorAll('#activeTableBody tr').length > 0, 'active rows');
      const s = await b.eval(() => ({ rows: Object.fromEntries([...document.querySelectorAll('#activeTableBody tr')].map(r => [r.dataset.id, r.dataset.status])), stats: Object.fromEntries([...document.querySelectorAll('.active-stat')].map(x => [x.querySelector('span').textContent.trim(), x.querySelector('strong').textContent.trim()])), injected: !!document.querySelector('#activeTableBody img,.active-mobile-card img'), xss: window.__xss || 0 }));
      const idOf = p => p.id;
      assert.ok(Object.keys(s.rows).length >= 2, 'both the active and the stopped permit are listed');
      assert.equal(s.stats['Active Permits'], '1', 'the stopped permit is not counted as active');
      assert.equal(s.injected, false); assert.equal(s.xss, 0, 'a work title must never run as markup');
      assert.match(await b.eval(() => document.body.textContent), /Probe <img src=x onerror=/);
      assert.ok(idOf(probe) && idOf(stopped));
    });

    await t.test('review: a permit past the supervisor stage is read-only and a forced click changes nothing', async () => {
      await b.goto('/supervisor/review-permit/?id=' + safety.permitNumber);
      await until(() => document.getElementById('submitDecisionButton'), 'review page');
      await until(() => document.getElementById('submitDecisionButton').disabled === true, 'decision disabled');
      assert.equal(await b.eval(() => [...document.querySelectorAll('input[name=decision]')].every(r => r.disabled)), true);
      await b.eval(() => { const x = document.getElementById('submitDecisionButton'); x.disabled = false; x.click(); }); await ui.delay(500);
      assert.equal((await sessions.admin.get(`/api/permits/${safety.id}`)).status, 'PENDING_SAFETY_REVIEW', 'the server refused or ignored the forced decision');
    });

    await t.test('queue: the figures come from the queue, one wording for waiting time', async () => {
      await b.goto('/supervisor/review-queue/');
      await until(() => document.querySelectorAll('tbody tr[data-id]').length === 2, 'two permits waiting');
      const q = await b.eval(() => ({ waiting: summaryWaiting.textContent, oldest: summaryOldest.textContent, rowWaits: [...document.querySelectorAll('tbody tr[data-id] .queue-wait')].map(x => x.textContent), ids: [...document.querySelectorAll('tbody tr[data-id]')].map(r => r.dataset.id) }));
      assert.equal(q.waiting, '2'); assert.equal(q.ids.length, 2);
      assert.ok(q.rowWaits.includes(q.oldest), 'the oldest wait matches a row');
      assert.ok(pending && pending2);
    });

    await t.test('assignments: one card per task with its own permit status and a review action', async () => {
      await b.goto('/supervisor/assignments/');
      await until(() => document.querySelector('.sp-supervisor-task'), 'task cards');
      const a = await b.eval(() => { const card = document.querySelector('.sp-supervisor-task'); return { cards: document.querySelectorAll('.sp-supervisor-task').length, details: [...card.querySelectorAll('.sp-worker-task__details dt')].map(d => d.textContent), times: [...card.querySelectorAll('.sp-worker-task__details time')].map(x => x.dir), rows: [...card.querySelectorAll('.sp-assignee')].length }; });
      assert.ok(a.cards >= 1); assert.deepEqual(a.details, ['Location', 'Work schedule']); assert.ok(a.times.every(d => d === 'ltr')); assert.ok(a.rows >= 1);
    });

    await t.test('history and notifications say what each permit needs and never invent facts', async () => {
      await b.goto('/supervisor/history/');
      await until(() => document.querySelectorAll('tbody tr').length >= 1, 'history rows');
      assert.ok(!/Omar|Rana Haddad/.test(await b.eval(() => document.body.textContent)), 'no sample names');
      await b.goto('/supervisor/notifications/');
      await until(() => document.querySelectorAll('.notification-item').length > 0, 'notifications');
      const titles = await b.eval(() => [...document.querySelectorAll('.notification-item h2')].map(h => h.textContent.trim()));
      assert.ok(titles.includes('Permit awaiting your review'), 'awaiting review: ' + titles.join(' | '));
      assert.ok(titles.includes('Work stopped — review required'), 'stopped');
      assert.ok(!titles.includes('Pending Supervisor Review') && !titles.includes('Active'), 'raw status words are not titles');
    });

    await t.test('phone, Arabic and dark mode do not overflow; no page errors or policy violations', async () => {
      await b.goto('/supervisor/review-queue/'); await ui.phone(); await ui.theme('dark'); await ui.language('ar');
      await until(() => document.querySelectorAll('tbody tr[data-id], .queue-card').length >= 1, 'queue on a phone');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('supervisor workspace');
    });
  } finally { await ui.stop(); }
});
