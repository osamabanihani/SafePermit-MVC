/* The summary of the admin "Reports & Audit" page must come from the records on the server.
   It used to count the review decisions kept in this browser's local storage, so decisions taken by other people (or on another computer) were missing.
   Run: node --test tests/server/reports-audit-summary.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('Reports & Audit: every figure comes from the server records, never from this browser', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5370 });
  const { b, people, sessions } = ui;
  const decide = (who, id, decision, comment) => sessions[who].call('POST', `/api/permits/${id}/decision`, { decision, comment });
  const open = async () => {
    await b.goto('/admin/reports-audit/');
    await b.until(() => document.readyState === 'complete' && document.querySelectorAll('#roleReport .admin-role-report__row').length === 3, 'audit page');
  };
  const figures = () => b.eval(() => {
    const n = id => Number(document.getElementById(id).textContent);
    return {
      total: n('totalEvents'), approvals: n('approvalEvents'), exceptions: n('exceptionEvents'), admin: n('adminEvents'),
      bars: [n('approvedBarValue'), n('returnedBarValue'), n('rejectedBarValue')],
      roles: [...document.querySelectorAll('#roleReport .admin-role-report__row')].map(r => [r.querySelector('strong').textContent, r.querySelector('div span').textContent, Number(r.querySelector('.admin-role-count').textContent)]),
      listed: document.getElementById('auditResultCount').textContent,
    };
  });
  try {
    await ui.desktop();
    // Nobody uses the browser for these: all decisions are taken by other sessions, as on other computers.
    await ui.permit('RETURNED', { title: 'Summary returned' });                          // supervisor: 1 return
    await ui.permit('REJECTED', { title: 'Summary rejected' });                          // supervisor: 1 reject
    await ui.permit('ACTIVE', { title: 'Summary active' });                              // 3 approvals, 1 activation
    await ui.permit('CLOSED', { title: 'Summary closed' });                              // 3 approvals, 1 activation, 1 closure without a report
    const again = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Summary second cycle' })).permit; // cycle 1: 1 approval
    await decide('safety', again.id, 'return', 'Describe the fire watch in more detail');               // cycle 1: 1 return
    await sessions.worker.call('POST', `/api/permits/${again.id}/submit`);
    await decide('supervisor', again.id, 'approve', 'Corrected.');                                       // cycle 2: 1 approval
    const stopped = (await ui.permit('STOPPED', { title: 'Summary stopped' })).permit;   // 3 approvals, 1 activation
    await sessions.safety.call('POST', `/api/safety/stop-work/${stopped.safety.stopWorkCaseId}/close`, { evidence: 'The area was ventilated and measured again.', resumptionConditions: 'Keep the gas detector on site.' });
    await sessions.worker.call('POST', '/api/safety/resume/request', { permit: stopped.permitNumber, reason: 'The gas smell is gone.' });
    await sessions.safety.call('POST', '/api/safety/resume/decide', { permit: stopped.permitNumber, decision: 'approve', evidence: 'Gas free readings were checked on site.' }); // 1 resume approval

    // The server's own audit report is the reference for the figures written out below. (The resume asks for two reviews again, so the permit's current
    // approvals no longer hold those two decisions; the audit trail does.)
    const recorded = [];
    for (const action of ['PERMIT_APPROVE', 'PERMIT_RETURN', 'PERMIT_REJECT', 'RESUME_APPROVE', 'PERMIT_ACTIVATED', 'PERMIT_CLOSED_WITHOUT_REPORT']) recorded.push((await sessions.admin.get(`/api/admin/reports/audit?action=${action}&pageSize=50`)).total);
    assert.deepEqual(recorded, [11, 2, 1, 1, 3, 1], 'the scenario on the server');

    const expected = {
      total: 19, approvals: 12, exceptions: 3, admin: 3, bars: [12, 2, 1],              // 14 decisions + 1 resume + 3 activations + 1 closure
      roles: [['Supervisor', '5 approvals · 2 exceptions', 7], ['Safety Officer', '4 approvals · 1 exceptions', 5], ['Admin', '3 approvals · 0 exceptions', 7]],
      listed: '19 events',
    };

    await b.signIn(people.admin);
    await t.test('a browser that took no decision shows all of them', async () => {
      await open();
      assert.deepEqual(await figures(), expected);
    });

    await t.test('history left in this browser is neither added nor counted twice', async () => {
      await b.eval(() => {
        const row = (permitId, role, decision) => ({ permitId, role, decision, reviewer: 'Local Only', reviewedAt: '2026-01-02T03:04:05.000Z', newStatus: 'Approved', previousStatus: 'Pending Admin Approval', comment: 'browser copy' });
        for (const key of ['safePermitSupervisorDecisions', 'safePermitSupervisorDecisionHistory', 'safePermitSafetyDecisionHistory', 'safePermitAdminDecisionHistory']) localStorage.setItem(key, JSON.stringify([row('PTW-LOCAL', 'Admin', 'approve')]));
        for (const key of ['safePermitSupervisorDecision', 'safePermitSafetyDecision', 'safePermitAdminDecision']) localStorage.setItem(key, JSON.stringify(row('PTW-LOCAL', 'Admin', 'reject')));
      });
      await open();
      assert.deepEqual(await figures(), expected);
      assert.equal(await b.eval(() => /Local Only|PTW-LOCAL/.test(document.body.textContent)), false);
    });

    await t.test('the filters find the same events, with readable statuses and the real person', async () => {
      const filtered = async (id, value) => b.eval(([i, v]) => { const s = document.getElementById(i); s.value = v; s.dispatchEvent(new Event('change')); const text = document.getElementById('auditResultCount').textContent; const body = document.getElementById('auditTableBody').innerText; s.value = 'all'; s.dispatchEvent(new Event('change')); return { text, body }; }, [id, value]);
      assert.equal((await filtered('statusFilter', 'Active')).text, '3 events');
      assert.equal((await filtered('statusFilter', 'Closed')).text, '1 event');
      assert.equal((await filtered('decisionFilter', 'return')).text, '2 events');
      const safety = await filtered('roleFilter', 'Safety Officer');
      assert.equal(safety.text, '5 events');
      assert.ok(safety.body.includes(people.safety.name), 'the safety officer is named');
      assert.ok(!/[A-Z]+_[A-Z]+/.test(safety.body), 'no raw status codes: ' + safety.body);
    });

    await t.test('a failed read is shown as an error, and Retry brings the real figures', async () => {
      await b.command('Network.enable');
      await b.command('Network.setBlockedURLs', { urls: ['*/api/permits'] });
      await b.goto('/admin/reports-audit/');
      await b.until(() => !!document.querySelector('#permitReadError button'), 'read error');
      await b.command('Network.setBlockedURLs', { urls: [] });
      await b.eval(() => document.querySelector('#permitReadError button').click());
      await b.until(() => document.getElementById('totalEvents').textContent === '19', 'figures after Retry');
      assert.deepEqual(await figures(), expected);
    });
  } finally { await ui.stop(); }
});
