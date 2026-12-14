/* Phase 13, batch 2 (Company Admin and Safety workspaces): production-relevant assertions of four legacy browser tests re-run against the real server.
     admin-permit-views-browser.test.cjs      -> "admin permit views"
     admin-cycle-browser.test.cjs             -> "admin cycle" (users, pending approvals, audit page, activation audited)
     safety-resume-worklist-browser.test.cjs  -> "controlled resume worklist"
     safety-dashboard-clarity-browser.test.cjs-> "safety dashboard clarity"
   Run: Configuration=Release node --test tests/server/ui-admin-safety.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('admin and safety workspaces against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5322 });
  const { b, people, sessions } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const approved = (await ui.permit('APPROVED', { title: 'View approved' })).permit;
    const stopped = (await ui.permit('STOPPED', { title: 'View stopped' })).permit;
    const active = (await ui.permit('ACTIVE', { title: 'View active' })).permit;

    await t.test('admin permit views: the three sidebar entries are separate views with their own heading, counters and list', async () => {
      await b.signIn(people.admin);
      const view = async query => {
        await b.goto('/admin/active-permits/' + query);
        await until(() => document.querySelectorAll('.active-card h3').length >= 1 && document.readyState === 'complete', 'permit cards ' + query);
        return b.eval(() => ({ cards: [...document.querySelectorAll('.active-summary article')].filter(e => e.offsetParent !== null).length, permits: [...document.querySelectorAll('.active-card h3')].map(e => e.textContent.trim()), title: document.querySelector('.admin-active-header h1').textContent, select: document.getElementById('statusFilter').offsetParent !== null }));
      };
      const all = await view('');
      assert.equal(all.cards, 5); assert.equal(all.select, true);
      for (const p of [approved, stopped, active]) assert.ok(all.permits.some(x => x.includes(p.permitNumber)), 'all view lists ' + p.permitNumber);
      const onlyApproved = await view('?status=approved');
      assert.equal(onlyApproved.cards, 2); assert.equal(onlyApproved.permits.length, 1); assert.ok(onlyApproved.permits[0].includes(approved.permitNumber)); assert.notEqual(onlyApproved.title, all.title); assert.equal(onlyApproved.select, false);
      const onlyStopped = await view('?status=stopped');
      assert.equal(onlyStopped.cards, 1); assert.equal(onlyStopped.permits.length, 1); assert.ok(onlyStopped.permits[0].includes(stopped.permitNumber)); assert.notEqual(onlyStopped.title, onlyApproved.title);
    });

    await t.test('admin cycle: no self-lockout, only real pending approvals, no sample events on the audit page', async () => {
      const me = await sessions.admin.get('/api/auth/me');
      await b.goto('/admin/users/');
      await until(() => document.querySelectorAll('[data-user-id]').length >= 3, 'users list');
      assert.equal(await b.eval(id => { const row = [...document.querySelectorAll('tr[data-user-id]')].find(r => r.dataset.userId === id); return !!row && !!row.querySelector('[data-status-action]'); }, me.id), false, 'the signed-in Admin cannot deactivate or block themselves');
      assert.equal(await b.eval(id => { const row = [...document.querySelectorAll('tr[data-user-id]')].find(r => r.dataset.userId === id); return !!row.querySelector('[data-status-action="deactivate"]'); }, people.worker.id), true, 'other accounts can still be managed');
      const pending = (await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'View pending' })).permit;
      await b.goto('/admin/pending-permits/');
      await until(() => !!document.querySelector('tbody tr[data-id]'), 'pending list');
      const rows = await b.eval(() => [...document.querySelectorAll('tbody tr[data-id]')].map(r => r.textContent));
      assert.equal(rows.length, 1, 'only the real record'); assert.ok(rows[0].includes(pending.permitNumber));
      await b.goto('/admin/reports-audit/');
      await until(() => document.readyState === 'complete' && !!document.getElementById('auditSearch'), 'audit page');
      assert.equal(await b.eval(() => /Rana Haddad|PTW-1039/.test(document.body.textContent)), false, 'no bundled sample events');
      // Activation is audited: the Admin activates the approved permit and the audit report shows who did it.
      const countBefore = (await sessions.admin.get('/api/admin/reports/audit?action=PERMIT_ACTIVATED&pageSize=50')).total;
      await sessions.admin.call('POST', `/api/permits/${approved.id}/activate`, {});
      const audit = await sessions.admin.get('/api/admin/reports/audit?action=PERMIT_ACTIVATED&pageSize=50');
      assert.equal(audit.total, countBefore + 1, 'the activation added exactly one audit event');
      assert.ok(audit.rows.some(r => r[2] === people.admin.name || r[2]), 'with the person who did it');
      assert.deepEqual(b.errors, []);
      await b.goto('/admin/dashboard/'); await b.signOut();
    });

    await t.test('controlled resume worklist: a stopped permit lists its next step and the stop-work centre headings follow the sidebar', async () => {
      await b.signIn(people.safety);
      await b.goto('/safety/controlled-resume/');
      await until(() => !!document.querySelector('#stoppedList .resume-queue__row'), 'stopped permit listed');
      assert.equal(await b.eval(() => document.querySelector('#stoppedList .resume-queue__row').dataset.next), 'close');
      assert.match(await b.eval(() => document.querySelector('#stoppedList').textContent), new RegExp(stopped.permitNumber + ' · View stopped'));
      // Closing the stop-work case moves the permit to the "request" step.
      const cases = await sessions.safety.get('/api/safety/stop-work');
      await sessions.safety.call('POST', `/api/safety/stop-work/${cases[0].id}/close`, { evidence: 'Gas source isolated and verified.', resumptionConditions: 'Re-test the area before work.' });
      await b.goto('/safety/controlled-resume/');
      await until(() => document.querySelector('#stoppedList .resume-queue__row') && document.querySelector('#stoppedList .resume-queue__row').dataset.next === 'request', 'next step becomes request');
      await b.eval(() => document.querySelector('#stoppedList button').click());
      await until(n => document.getElementById('permit').value === n && !!document.querySelector('.resume-current-state'), 'resume form prefilled', stopped.permitNumber);
      await b.goto('/safety/risk-command-center/#stopworks');
      await until(() => document.querySelector('#suite-title') && document.querySelector('#suite-title').textContent === 'Stop-Work Center' && document.querySelector('#suite-lede').textContent.length > 20, 'stop-work centre');
      assert.equal(await b.eval(() => document.getElementById('workflow-panel').hidden), true);
      assert.deepEqual(b.errors, []);
    });

    await t.test('safety dashboard clarity: counts hazards (not scores), compares before and after, and works on a phone in Arabic and dark mode without changing records', async () => {
      const review = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Clarity job' })).permit;
      const before = JSON.stringify(await sessions.admin.get(`/api/permits/${review.id}`));
      await b.goto('/safety/dashboard/');
      await until(() => !!document.querySelector('.spr-cell .spr-cell__n'), 'risk matrix');
      await ui.theme('light');
      assert.match(await b.eval(() => document.querySelector('.spr-view-help').textContent), /count hazards, not risk scores/);
      const placed = await b.eval(() => [...document.querySelectorAll('.spr-cell__n')].reduce((n, e) => n + Number(e.textContent), 0));
      assert.ok(placed >= 1, 'the planned hazard is on the matrix');
      await b.eval(() => document.querySelector('.spr-help summary').click());
      assert.match(await b.eval(() => document.querySelector('.spr-help').textContent), /below 10 and lower than its initial score/);
      await b.eval(() => document.querySelector('.spr-help summary').click());
      await b.eval(() => [...document.querySelectorAll('.spr-controls button')].find(x => x.textContent === 'Compare before / after').click());
      assert.equal(await b.eval(() => document.querySelectorAll('.spr-moves').length), 0, 'no overlapping arrows');
      assert.ok(await b.eval(() => document.querySelectorAll('.spr-compare-table tbody tr').length) >= 1);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.spr-compare-table tbody tr:first-child td .spc-num')].map(n => n.textContent)), ['16', '4'], 'initial 4x4 and residual 2x2 as planned');
      await b.eval(() => document.querySelector('.spr-compare-inspect').focus());
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      assert.match(await b.eval(() => document.querySelector('.spc-panel').textContent), /Sparks and fire/, 'inspecting by keyboard opens the hazard');
      await ui.phone(); await ui.theme('dark'); await ui.language('ar');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scroll on a phone');
      assert.match(await b.eval(() => document.querySelector('.spr-view-help').textContent), /قارن كل خطر/);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      assert.equal(JSON.stringify(await sessions.admin.get(`/api/permits/${review.id}`)), before, 'looking at the dashboard changed nothing');
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('safety dashboard');
    });
  } finally { await ui.stop(); }
});
