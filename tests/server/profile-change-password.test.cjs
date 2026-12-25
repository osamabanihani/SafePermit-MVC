/* Server mode: a signed-in person of each role changes their own password from the profile page, on accounts created through the guarded harness.
   The panel used to ask for a credential that only the browser-local test harness stores, so every server account saw it disabled.
   Run with: node --test tests/server/profile-change-password.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const WRONG = 'Not-The-Password-1';

test('server mode: the profile page changes the signed-in account password', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5373 }), { b, people, host } = ui;
  const panel = () => b.eval(() => {
    const input = id => { const e = document.getElementById(id); return { value: e.value, disabled: e.disabled, invalid: e.getAttribute('aria-invalid') }; };
    const message = document.getElementById('accountPasswordMessage');
    return { account: document.getElementById('passwordAccountContext').textContent, message: message.textContent, state: message.dataset.state || '', role: message.getAttribute('role'),
      current: input('currentAccountPassword'), next: input('newAccountPassword'), confirm: input('confirmAccountPassword'),
      saveDisabled: document.querySelector('#changePasswordForm [type="submit"]').disabled, showDisabled: document.getElementById('showAccountPasswords').disabled };
  });
  const submit = values => b.eval(values => {
    for (const [id, value] of Object.entries(values)) { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); }
    document.getElementById('changePasswordForm').requestSubmit();
  }, values);
  const answered = label => b.until(() => !!document.getElementById('accountPasswordMessage').textContent && !document.querySelector('#changePasswordForm [type="submit"]').disabled, label);
  const openProfile = async role => { await b.goto(`/${role}/profile/`); await b.until(() => !!document.getElementById('changePasswordForm') && !!document.getElementById('emailModeNote')?.textContent, role + ' profile panels'); };
  const login = async (email, password) => (await host.session().raw('POST', '/api/auth/login', { email, password })).status;

  try {
    for (const role of ['worker', 'supervisor', 'safety', 'admin'])
      await t.test(`${role}: the panel is usable, explains a wrong current password, and changes the password`, async () => {
        const person = people[role], chosen = `Profile-${role}-Pass-42`;
        await b.command('Network.clearBrowserCookies'); // a role whose check failed must not leave its session to the next one
        await b.signIn(person); await ui.language('en'); await openProfile(role);

        const ready = await panel();
        assert.equal(ready.message, '', 'a signed-in person is not told to sign in');
        assert.deepEqual([ready.current.disabled, ready.next.disabled, ready.confirm.disabled, ready.saveDisabled, ready.showDisabled], [false, false, false, false, false]);
        assert.equal(ready.account, person.email);

        await submit({ currentAccountPassword: WRONG, newAccountPassword: chosen, confirmAccountPassword: chosen });
        await answered('wrong current password answered');
        const refused = await panel();
        assert.equal(refused.message, 'Current password is incorrect.');
        assert.deepEqual([refused.state, refused.role, refused.current.invalid], ['error', 'alert', 'true']);
        assert.deepEqual([refused.current.value, refused.next.value, refused.confirm.value], [WRONG, chosen, chosen], 'the entries are kept for a retry');
        assert.equal(await login(person.email, chosen), 401, 'a refused change stores nothing');

        await submit({ currentAccountPassword: person.password, newAccountPassword: person.password, confirmAccountPassword: person.password });
        await answered('reused password answered');
        const reused = await panel();
        assert.equal(reused.message, 'Choose a different password from your current password.');
        assert.equal(reused.next.invalid, 'true');

        await submit({ currentAccountPassword: person.password, newAccountPassword: chosen, confirmAccountPassword: chosen });
        await answered('password change answered');
        const changed = await panel();
        assert.equal(changed.message, 'Password changed. Use the new password the next time you sign in.');
        assert.deepEqual([changed.state, changed.role], ['success', 'status']);
        assert.deepEqual([changed.current.value, changed.next.value, changed.confirm.value], ['', '', ''], 'no password stays in the page');
        assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 200, 'this session goes on');

        await ui.expectNoCspViolation(role + ' profile');
        await b.signOut();
        assert.equal(await login(person.email, person.password), 401, 'the old password no longer signs in');
        await b.signIn({ email: person.email, password: chosen });
        assert.match(await b.eval(() => location.pathname), new RegExp(`/${role}/dashboard/`), 'the new password signs in');
        await b.signOut();
      });

    await t.test('an account that must still set its first password does not reach the panel', async () => {
      // Changing the admin password above may have ended the harness session, so this signs in with whichever password is now the admin's.
      const admin = host.session();
      for (const password of ['Profile-admin-Pass-42', people.admin.password]) if ((await admin.raw('POST', '/api/auth/login', { email: people.admin.email, password })).status === 200) break;
      const email = 'profile.first-login@t.test';
      const created = await admin.call('POST', '/api/admin/users', { fullName: 'First Login Worker', email, role: 'WORKER', employeeNumber: 'PRF-FIRST', phone: '0790001111', jobTitle: 'Synthetic worker' });
      assert.equal(created.user.mustChangePassword, true);
      await b.command('Network.clearBrowserCookies');
      await b.goto('/auth/login/'); await b.until(() => !!document.getElementById('loginForm'), 'sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('email').value = email; document.getElementById('password').value = password; document.getElementById('loginForm').requestSubmit(); }, { email, password: created.temporaryPassword });
      await b.until(() => location.pathname.includes('/auth/reset-password/'), 'first password setup');
      await b.goto('/worker/profile/');
      await b.until(() => location.pathname.includes('/auth/reset-password/') && document.readyState === 'complete', 'the profile sends the account back to first password setup');
      assert.equal(await b.eval(() => !!document.getElementById('changePasswordForm')), false);
    });

    await t.test('the sign-in email section stays closed without telling a signed-in person to sign in', async () => {
      await b.command('Network.clearBrowserCookies');
      await b.signIn(people.other); await ui.language('en'); await openProfile('worker');
      const email = await b.eval(() => ({ message: document.getElementById('accountEmailMessage').textContent, note: document.getElementById('emailModeNote').textContent, account: document.getElementById('emailAccountContext').textContent,
        closed: ['newAccountEmail', 'emailCurrentPassword'].every(id => document.getElementById(id).disabled) && document.querySelector('#changeEmailForm [type="submit"]').disabled,
        retry: getComputedStyle(document.getElementById('retryEmailSettings')).display }));
      assert.deepEqual(email, { message: '', note: 'Changing the sign-in email is not available in this version.', account: people.other.email, closed: true, retry: 'none' });
    });

    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
