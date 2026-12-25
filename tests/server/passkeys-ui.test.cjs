/* Sign-in with the device's fingerprint or face, and the devices list on the profile pages, in a real browser with a virtual fingerprint reader (DevTools WebAuthn
   domain) against a real host with Auth:Passkeys:Enabled=true, on a throwaway database (guarded harness). The pages are opened from safepermit.localhost, as the
   demonstration copy is: browsers refuse this feature on 127.0.0.1, where the button must not appear.
   Run: node --test tests/server/passkeys-ui.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { startHost, session } = require('./harness.cjs');

const PORT = 5461, SITE = `http://safepermit.localhost:${PORT}`;

test('fingerprint or face sign-in: add, sign in, remove, platform owner, languages, themes and unsupported places', { timeout: 600000 }, async t => {
  const host = await startHost({ port: PORT, env: { PublicBaseUrl: SITE, Auth__Passkeys__Enabled: 'true', Auth__MfaRateLimitPerMinute: '1000' } });
  let b;
  try {
    const world = await host.company(), owner = host.createOwner(), worker = world.people.worker;
    b = await host.browser();
    await b.command('Network.enable');
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });
    await b.command('WebAuthn.enable', { enableUI: false });
    const addReader = async () => (await b.command('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } })).authenticatorId;
    let reader = await addReader();
    const setReader = (method, params) => b.command('WebAuthn.' + method, { authenticatorId: reader, ...params });

    const shot = async name => {
      if (!process.env.SAFEPERMIT_SHOTS) return;
      const { data } = await b.command('Page.captureScreenshot', { format: 'png' });
      fs.mkdirSync(process.env.SAFEPERMIT_SHOTS, { recursive: true });
      fs.writeFileSync(path.join(process.env.SAFEPERMIT_SHOTS, name + '.png'), Buffer.from(data, 'base64'));
    };
    const clean = async label => {
      assert.deepEqual(await b.eval(() => window.__csp || []), [], 'CSP ' + label);
      assert.deepEqual(b.errors, [], 'page errors ' + label);
    };
    const signedInAs = () => b.eval(async () => { const r = await fetch('/api/auth/me'); return r.ok ? (await r.json()).email : null; });
    const signOut = () => b.command('Network.clearBrowserCookies');
    const button = () => b.until(() => !!document.getElementById('passkeySignIn'), 'the fingerprint button');
    const openLogin = async (page = '/auth/login/') => { await b.goto(SITE + page); await button(); };
    const press = id => b.eval(i => document.getElementById(i).click(), id);
    const said = (pattern, selector = '#spDevicesMessage') => b.until(({ p, s }) => new RegExp(p).test(document.querySelector(s)?.textContent || ''), 'message ' + pattern.source, { p: pattern.source, s: selector });
    const devices = () => b.eval(() => [...document.querySelectorAll('.sp-passkeys__device strong')].map(n => n.textContent));
    const passwordSignIn = async (person, dashboard) => {
      await openLogin();
      await b.eval(({ email, password }) => { document.getElementById('email').value = email; document.getElementById('password').value = password; document.getElementById('loginForm').requestSubmit(); }, person);
      await b.until(d => location.pathname === d, 'dashboard after the password', dashboard);
    };
    const openProfile = async page => { await b.goto(SITE + page); await b.until(() => !!document.querySelector('#device-sign-in:not([hidden])'), 'devices panel'); };
    const addDevice = async (name, password) => {
      await press('spDeviceAdd');
      await b.eval(({ name, password }) => { document.getElementById('spDeviceName').value = name; document.getElementById('spDevicePassword').value = password; document.querySelector('.sp-passkeys__form').requestSubmit(); }, { name, password });
    };

    await t.test('a visitor sees the button under the password button, and a device nobody added does not sign in', async () => {
      await openLogin();
      const place = await b.eval(() => {
        const submit = document.querySelector('.auth-submit').getBoundingClientRect(), own = document.getElementById('passkeySignIn'), box = own.getBoundingClientRect();
        return { text: own.textContent, type: own.type, inForm: !!own.closest('#loginForm'), below: box.top > submit.bottom, sameWidth: Math.abs(box.width - submit.width) < 1, height: box.height, or: document.querySelector('.sp-passkey__or').textContent };
      });
      assert.deepEqual({ ...place, height: place.height >= 50 }, { text: 'Sign in with fingerprint or face', type: 'button', inForm: true, below: true, sameWidth: true, height: true, or: 'or' });
      await shot('1-login-en');
      await press('passkeySignIn');
      await said(/check on your device was not completed/, '#authMessage');
      assert.equal(await signedInAs(), null);
      assert.equal(await b.eval(() => document.getElementById('passkeySignIn').disabled || document.querySelector('.auth-submit').disabled), false, 'both ways to sign in are ready again');
      await clean('sign-in page');
    });

    await t.test('a worker adds the device from the profile page after the current password', async () => {
      await passwordSignIn(worker, '/worker/dashboard/');
      await openProfile('/worker/profile/');
      assert.deepEqual(await devices(), []);
      assert.match(await b.eval(() => document.getElementById('device-sign-in').textContent), /No devices added yet\./);
      await press('spDeviceAdd');
      assert.equal(await b.eval(() => document.activeElement.id), 'spDeviceName');
      await addAgainWithout();
      await addDevice('Gate laptop', 'Not-My-Pass-1').catch(() => {});
      await said(/current password is not correct/);
      assert.deepEqual(await b.eval(() => [document.activeElement.id, document.activeElement.getAttribute('aria-invalid'), document.activeElement.value]), ['spDevicePassword', 'true', '']);
      await b.eval(password => { document.getElementById('spDevicePassword').value = password; document.querySelector('.sp-passkeys__form').requestSubmit(); }, worker.password);
      await said(/“Gate laptop” added\./);
      assert.deepEqual(await devices(), ['Gate laptop']);
      assert.equal((await setReader('getCredentials')).credentials.length, 1);
      assert.match(await b.eval(() => document.querySelector('.sp-passkeys__device small').textContent), /^Added on \d\d\/\d\d\/\d{4}$/);
      await shot('2-profile-en');
      // The same device a second time.
      await addDevice('Gate laptop again', worker.password);
      await said(/already in your list/);
      assert.deepEqual(await devices(), ['Gate laptop']);
      await clean('profile');

      async function addAgainWithout() { // an empty password is caught before anything is sent
        await b.eval(() => document.querySelector('.sp-passkeys__form').requestSubmit());
        await said(/Enter your current password/);
        await b.eval(() => [...document.querySelectorAll('.sp-passkeys__buttons button')].find(x => x.type === 'button').click());
        assert.equal(await b.eval(() => document.activeElement.id), 'spDeviceAdd', 'cancel returns to the add button');
      }
    });

    await t.test('the device then signs the worker in without an email or a password', async () => {
      await signOut();
      await openLogin();
      await press('passkeySignIn');
      await b.until(() => location.pathname === '/worker/dashboard/', 'dashboard after the fingerprint');
      assert.equal(await signedInAs(), worker.email);
      assert.equal(await b.eval(async () => (await fetch('/admin/users/', { redirect: 'manual' })).type), 'opaqueredirect', 'the role is still the worker role');
    });

    await t.test('a finger the reader does not know does not sign in, and the password still does', async () => {
      await signOut();
      await setReader('setUserVerified', { isUserVerified: false });
      await openLogin();
      await press('passkeySignIn');
      await said(/was not completed/, '#authMessage');
      assert.equal(await signedInAs(), null);
      await setReader('setUserVerified', { isUserVerified: true });
      await passwordSignIn(worker, '/worker/dashboard/');
    });

    await t.test('an administrator disables the account: the device is refused like a wrong password', async () => {
      await world.sessions.admin.call('PUT', `/api/admin/users/${worker.id}/status`, { status: 'INACTIVE' });
      await signOut();
      await openLogin();
      await press('passkeySignIn');
      await said(/could not sign you in/, '#authMessage');
      assert.equal(await signedInAs(), null);
      await world.sessions.admin.call('PUT', `/api/admin/users/${worker.id}/status`, { status: 'ACTIVE' });
    });

    await t.test('Arabic, the dark theme and a phone-sized page', async () => {
      await b.goto(SITE + '/auth/login/');
      await b.eval(() => { localStorage.setItem('safePermitTheme', 'dark'); window.SafePermitI18n.setLanguage('ar'); });
      await openLogin();
      await b.until(() => document.getElementById('passkeySignIn')?.textContent === 'الدخول ببصمة الجهاز أو الوجه', 'the Arabic button');
      assert.equal(await b.eval(() => document.querySelector('.sp-passkey__or').textContent), 'أو');
      await shot('3-login-ar');
      await press('passkeySignIn');
      await b.until(() => location.pathname === '/worker/dashboard/', 'dashboard from the Arabic page');
      await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
      await openProfile('/worker/profile/');
      assert.deepEqual(await b.eval(() => [document.documentElement.dir, document.getElementById('spDevicesTitle').textContent, document.getElementById('spDeviceAdd').textContent]), ['rtl', 'أجهزة الدخول بالبصمة أو الوجه', 'إضافة هذا الجهاز']);
      assert.match(await b.eval(() => document.querySelector('.sp-passkeys__device small').textContent), /^أُضيف في \d\d\/\d\d\/\d{4}$/);
      const sides = await b.eval(() => { const range = document.createRange(), end = node => { range.selectNodeContents(node); return range.getBoundingClientRect().right; }; const row = document.querySelector('.sp-passkeys__device'); return [end(row.querySelector('strong')), end(row.querySelector('small'))]; });
      assert.ok(Math.abs(sides[0] - sides[1]) < 3, 'an English device name lines up with its Arabic date: ' + sides);
      const layout = await b.eval(() => { const p = document.getElementById('device-sign-in'); p.scrollIntoView({ block: 'center' }); return { wide: p.scrollWidth > p.clientWidth + 1, heights: [...p.querySelectorAll('button')].map(x => x.getBoundingClientRect().height) }; });
      assert.equal(layout.wide, false, 'nothing sticks out of the panel');
      assert.ok(layout.heights.every(h => h >= 44), 'buttons are large enough to touch: ' + layout.heights);
      await shot('4-profile-ar-phone');
      await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      assert.equal(await b.eval(() => document.documentElement.dataset.theme), 'dark');
      await b.eval(() => document.getElementById('device-sign-in').scrollIntoView({ block: 'center' }));
      await shot('5-profile-ar-dark');
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
      await b.until(() => document.getElementById('spDeviceAdd').textContent === 'Add this device', 'the panel follows the language');
      await b.eval(() => localStorage.setItem('safePermitTheme', 'light'));
      await clean('Arabic pages');
    });

    await t.test('removing takes a second press, and then the device no longer signs in', async () => {
      await openProfile('/worker/profile/');
      const remove = () => b.eval(() => { const r = document.querySelector('.sp-passkeys__remove'); r.focus(); r.click(); });
      await remove();
      assert.deepEqual(await b.eval(() => { const r = document.querySelector('.sp-passkeys__remove'); return [r.textContent, r.getAttribute('aria-label')]; }), ['Confirm removal', 'Confirm removal: Gate laptop']);
      assert.deepEqual(await devices(), ['Gate laptop'], 'one press removes nothing');
      await b.eval(() => document.getElementById('spDeviceAdd').focus());
      assert.equal(await b.eval(() => document.querySelector('.sp-passkeys__remove').textContent), 'Remove', 'looking elsewhere takes the question back');
      await remove(); await remove();
      await said(/“Gate laptop” removed\./);
      assert.deepEqual(await devices(), []);
      await signOut();
      await openLogin();
      await press('passkeySignIn');
      await said(/could not sign you in/, '#authMessage');
      assert.equal(await signedInAs(), null);
    });

    await t.test('the supervisor, the safety officer and the administrator have the same panel on their profile pages', async () => {
      for (const role of ['supervisor', 'safety', 'admin']) {
        await signOut();
        await passwordSignIn(world.people[role], `/${role}/dashboard/`);
        await openProfile(`/${role}/profile/`);
        assert.deepEqual(await b.eval(() => [document.querySelectorAll('#device-sign-in').length, document.getElementById('spDeviceAdd')?.textContent]), [1, 'Add this device'], role);
        await clean(role + ' profile');
      }
    });

    await t.test('the platform owner adds a device and signs in from the owner page, where a company device is turned away', async () => {
      await b.command('WebAuthn.removeVirtualAuthenticator', { authenticatorId: reader });
      reader = await addReader();
      await openLogin('/platform-owner/login/');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => location.pathname === '/platform-owner/dashboard/', 'owner dashboard');
      await openProfile('/platform-owner/profile/');
      await addDevice('Owner laptop', owner.password);
      await said(/“Owner laptop” added\./);
      await b.eval(() => window.SafePermitI18n.setLanguage('ar')); // the view is drawn again; the panel stays, once
      await b.until(() => document.getElementById('spDevicesTitle')?.textContent === 'أجهزة الدخول بالبصمة أو الوجه', 'the owner panel in Arabic');
      assert.equal(await b.eval(() => document.querySelectorAll('#device-sign-in').length), 1);
      assert.deepEqual(await devices(), ['Owner laptop']);
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
      await signOut();
      await openLogin('/platform-owner/login/');
      await shot('6-owner-login');
      await press('passkeySignIn');
      await b.until(() => location.pathname === '/platform-owner/dashboard/', 'owner dashboard after the fingerprint');
      assert.equal(await signedInAs(), owner.email);

      await signOut();
      await b.command('WebAuthn.removeVirtualAuthenticator', { authenticatorId: reader });
      reader = await addReader();
      await passwordSignIn(worker, '/worker/dashboard/');
      await openProfile('/worker/profile/');
      await addDevice('Worker phone', worker.password);
      await said(/“Worker phone” added\./);
      await signOut();
      await openLogin('/platform-owner/login/');
      await press('passkeySignIn');
      await said(/not a platform owner/, '#ownerFeedback');
      assert.equal(await signedInAs(), null, 'the company account is signed out again');
    });

    await t.test('no button on a numeric address or without a reader, where the list can still be managed', async () => {
      const settled = () => b.eval(async () => { await window.SafePermitLoadPasskeys(); await new Promise(r => setTimeout(r, 300)); return !!document.getElementById('passkeySignIn'); });
      await b.goto('/auth/login/');   // http://127.0.0.1
      assert.equal(await settled(), false);
      await b.signIn(worker);
      await b.goto('/worker/profile/');
      await b.until(() => !!document.querySelector('#device-sign-in:not([hidden]) .sp-passkeys__actions a'), 'the panel on the numeric address');
      assert.deepEqual(await devices(), ['Worker phone']);
      assert.deepEqual(await b.eval(() => [!!document.getElementById('spDeviceAdd'), document.querySelector('.sp-passkeys__actions a').textContent]), [false, SITE]);
      await signOut();
      await b.command('WebAuthn.removeVirtualAuthenticator', { authenticatorId: reader });
      await b.goto(SITE + '/auth/login/');
      const native = await b.eval(() => PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
      assert.equal(await settled(), native, 'the button follows what the device reports');
      await clean('numeric address');
    });
  } finally { if (b) await b.close(); await host.stop(); }
});
