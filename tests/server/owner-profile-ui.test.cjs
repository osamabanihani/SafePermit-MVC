/* The platform owner's own profile page (/platform-owner/profile/) in a real browser against a real host on a throwaway database (guarded harness):
   saving the display name, a wrong current password, and a password change that the server stored. The page only learns the outcome from
   platform-owner/owner-access.js, so these tests read what the page tells the owner and then what the server really kept.
   Run: Configuration=Debug node --test tests/server/owner-profile-ui.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startHost, session } = require('./harness.cjs');

test('platform owner profile: display name and password against the real server', { timeout: 900000 }, async t => {
  const host = await startHost({ port: 5424 });
  let b;
  try {
    const owner = host.createOwner();
    let password = owner.password;
    b = await host.browser();

    // Values are set without an input event: a form left dirty by a failed save would block the other form and the next navigation.
    const submitSignIn = async secret => {
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in form');
      await b.eval(({ email, secret }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = secret; document.getElementById('ownerSignInForm').requestSubmit(); }, { email: owner.email, secret });
    };
    const signIn = async secret => { await submitSignIn(secret); await b.until(() => location.pathname.includes('/platform-owner/dashboard/'), 'owner workspace'); };
    const openProfile = async () => {
      await b.goto('/platform-owner/profile/');
      await b.until(() => !!document.getElementById('owner-profile-displayName') && !!document.getElementById('owner-profile-password'), 'profile forms');
    };
    /** Submits one profile form and returns what the page then says: the page message and the error under each refused field. */
    const save = async (id, values) => {
      await b.eval(({ id, values }) => {
        document.getElementById('ownerFeedback').textContent = '';
        const form = document.getElementById(id);
        for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
        form.requestSubmit();
      }, { id, values });
      await b.until(id => {
        const form = document.getElementById(id);
        return !!form && !form.hasAttribute('aria-busy') && (document.getElementById('ownerFeedback').textContent !== '' || !!form.querySelector('[aria-invalid=true]'));
      }, 'an answer on the page', id);
      return b.eval(id => ({
        message: document.getElementById('ownerFeedback').textContent,
        fields: Object.fromEntries([...document.getElementById(id).querySelectorAll('[aria-invalid=true]')].map(n => [n.name, document.getElementById(n.getAttribute('aria-describedby'))?.textContent])),
      }), id);
    };
    const changePassword = (currentPassword, newPassword) => save('owner-profile-password', { currentPassword, newPassword, confirmPassword: newPassword });
    const shownName = () => b.eval(() => [...document.querySelectorAll('.sp-owner__profile dt')].find(dt => dt.textContent === 'Display name').nextElementSibling.textContent);
    const accepted = async secret => (await session(host.origin).raw('POST', '/api/auth/login', { email: owner.email, password: secret })).status === 200;

    await signIn(password);

    await t.test('saving the display name confirms it and shows the new name', async () => {
      await openProfile();
      assert.equal(await shownName(), owner.name);
      assert.deepEqual(await save('owner-profile-displayName', { displayName: 'Olive Owner' }), { message: 'Display name updated.', fields: {} });
      assert.equal(await shownName(), 'Olive Owner');
      await openProfile();
      assert.equal(await shownName(), 'Olive Owner', 'the name is still there after a reload');
    });

    await t.test('a wrong current password is reported on that field and changes nothing', async () => {
      await openProfile();
      assert.deepEqual(await changePassword('Not-The-Pass-1', 'Owner-Next-Pass-2'), { message: '', fields: { currentPassword: 'Current password is incorrect.' } });
      assert.equal(await accepted('Owner-Next-Pass-2'), false);
      assert.equal(await accepted(password), true);
    });

    await t.test('a valid change is confirmed; the new password signs in and the old one does not', async () => {
      await openProfile();
      const old = password; password = 'Owner-Next-Pass-2';
      assert.deepEqual(await changePassword(old, password), { message: 'Password updated.', fields: {} });
      await openProfile();   // the session that made the change stays signed in
      await b.eval(() => document.getElementById('ownerSignOut').click());
      await b.until(() => location.pathname.includes('/platform-owner/login/'), 'signed out');
      await submitSignIn(old);
      await b.until(() => document.getElementById('ownerFeedback')?.textContent, 'the old password is answered');
      assert.equal(await b.eval(() => location.pathname.includes('/platform-owner/login/')), true, 'the old password does not open the workspace');
      assert.equal(await b.eval(async () => (await fetch('/api/owner/session')).status), 401);
      await signIn(password);
    });

    await t.test('a change the server stored is never reported as failed because the page could not read the session afterwards', async () => {
      await openProfile();
      const old = password; password = 'Owner-Third-Pass-3';
      await b.eval(() => {
        const real = window.fetch; let changed = false;
        window.fetch = async (url, options) => {
          if (changed && String(url).includes('/api/owner/session')) throw new TypeError('Failed to fetch');
          const response = await real(url, options);
          if (String(url).includes('/api/owner/password') && response.ok) changed = true;
          return response;
        };
      });
      const said = await changePassword(old, password);
      assert.equal(await accepted(password), true, 'the server stored the change');
      assert.deepEqual(said, { message: 'Password updated.', fields: {} });
    });
  } finally {
    try { if (b) await b.close(); } finally { await host.stop(); }
  }
});
