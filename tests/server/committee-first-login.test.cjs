/* Real first-login UI on an account created through the guarded harness Admin API. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('server first login requires password setup; logout and the old password cannot restore the session', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5361 }), { b, sessions, host } = ui;
  try {
    const email = 'committee.first-login@example.test';
    const created = await sessions.admin.call('POST', '/api/admin/users', { fullName: 'Committee First Worker', email, role: 'WORKER', employeeNumber: 'COM-FIRST', phone: '0790001111', jobTitle: 'Synthetic worker' });
    assert.equal(created.user.mustChangePassword, true);
    const signIn = async password => {
      await b.goto('/auth/login/');
      await b.until(() => !!document.getElementById('loginForm'), 'sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('email').value = email; document.getElementById('password').value = password; document.getElementById('loginForm').requestSubmit(); }, { email, password });
    };
    await signIn('Incorrect-Committee-Only-123');
    await b.until(() => !!document.querySelector('#authMessage.is-error')?.textContent, 'generic incorrect sign-in');
    assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 401);
    await signIn(created.temporaryPassword);
    await b.until(() => location.pathname.includes('/auth/reset-password/') && document.getElementById('resetForm')?.dataset.state === 'idle', 'required password setup');
    assert.equal(await b.eval(async () => (await fetch('/api/auth/workspace/worker')).status), 403);
    const chosen = 'Committee-New-Password-98';
    await b.eval(chosen => { document.getElementById('newPassword').value = chosen; document.getElementById('confirmPassword').value = chosen; document.getElementById('newPassword').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('confirmPassword').dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('resetForm').requestSubmit(); }, chosen);
    await b.until(() => location.pathname.endsWith('/worker/dashboard/') && !!document.querySelector('.sp-session-account'), 'worker workspace after setup');
    assert.equal(await b.eval(async () => (await (await fetch('/api/auth/me')).json()).mustChangePassword), false);
    await b.signOut();
    assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 401);
    await signIn(created.temporaryPassword);
    await b.until(() => !!document.querySelector('#authMessage.is-error')?.textContent, 'old temporary password refused');
    assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 401);
    await signIn(chosen);
    await b.until(() => location.pathname.endsWith('/worker/dashboard/') && !!document.querySelector('.sp-session-account'), 'subsequent login goes directly to workspace');
    assert.equal((await host.session().raw('GET', '/api/permits')).status, 401);
    await ui.expectNoCspViolation('first login'); assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
