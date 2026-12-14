/* A cached selection must never override the authoritative Admin review state.
   The existing harness owns its disposable database; no original database is used. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('Admin review resolves selected records from the current server state', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5364 }), { b, sessions, people } = ui;
  try {
    const { permit } = await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'Synthetic renewed final review' });
    await b.signIn(people.admin);
    const open = async () => {
      await b.goto(`/admin/review-permit/?id=${permit.permitNumber}`);
      await b.until(() => document.readyState === 'complete' && !!document.querySelector('#adminComment'), 'Admin decision form loaded');
    };
    await open();
    const selected = await b.eval(id => SafePermitData.getPermit(id), permit.permitNumber);
    assert.ok(selected?.basicInfo);

    await t.test('stale Approved selection does not block a currently pending final review', async () => {
      await b.eval(p => localStorage.setItem('safePermitAdminSelectedPermit', JSON.stringify({ ...p, status: 'Approved' })), selected);
      await open();
      assert.equal(await b.eval(() => document.getElementById('submitDecisionButton').disabled), false);
      assert.equal(await b.eval(() => document.getElementById('adminComment').disabled), false);
      assert.equal((await sessions.admin.get(`/api/permits/${permit.id}`)).status, 'PENDING_ADMIN_APPROVAL');
    });

    await t.test('current pending review can record exactly the normal UI decision', async () => {
      await b.eval(() => {
        document.querySelector('input[name="adminDecision"][value="approve"]').click();
        const comment = document.getElementById('adminComment');
        comment.value = 'Synthetic renewed approval; no real work is authorized.';
        comment.dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('adminConfirmation').click();
        document.getElementById('submitDecisionButton').click();
      });
      await b.until(() => document.getElementById('decisionModal')?.classList.contains('is-open'), 'server-confirmed Admin decision');
      const current = await sessions.admin.get(`/api/permits/${permit.id}`);
      assert.equal(current.status, 'APPROVED');
      assert.equal(await b.eval(() => document.getElementById('submitDecisionButton').disabled), true);
    });

    await t.test('stale Pending selection never enables a completed server record', async () => {
      await b.eval(p => localStorage.setItem('safePermitAdminSelectedPermit', JSON.stringify({ ...p, status: 'Pending Admin Approval' })), selected);
      await open();
      assert.equal(await b.eval(() => document.getElementById('submitDecisionButton').disabled), true);
      assert.equal(await b.eval(() => document.getElementById('adminComment').disabled), true);
      assert.match(await b.eval(() => document.getElementById('reviewMessage').textContent), /already recorded/);
    });

    await t.test('cached record absent from the server remains unavailable and read-only', async () => {
      await b.eval(p => localStorage.setItem('safePermitAdminSelectedPermit', JSON.stringify({ ...p, id: 'PTW-NOT-AVAILABLE', status: 'Pending Admin Approval' })), selected);
      await b.goto('/admin/review-permit/?id=PTW-NOT-AVAILABLE');
      await b.until(() => document.readyState === 'complete' && !!document.querySelector('#submitDecisionButton'), 'missing record settled');
      assert.equal(await b.eval(() => document.getElementById('submitDecisionButton').disabled), true);
      assert.match(await b.eval(() => document.body.innerText), /not found|not available|No stored record/i);
    });
    assert.deepEqual(b.errors, []);
    await ui.expectNoCspViolation('current Admin state');
  } finally { await ui.stop(); }
});
