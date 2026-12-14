/* Second sign-in step in a real browser against a real host with Auth:Mfa:Enabled=true, on a throwaway database (guarded harness).
   Covers both sign-in pages, EN/AR and light/dark: enrolment, code entry, recovery-code entry, one-time recovery-code display, wrong and
   replayed codes, duplicate submission, lost network, expired partial sign-in, lockout, RememberMe, first-login password after the factor,
   no session or workspace before the factor, and no secret in the URL or browser storage.
   Run: Configuration=Release node --test tests/server/mfa-signin-ui.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('crypto');
const { startHost, session, delay } = require('./harness.cjs');

const ADMIN = { email: 'admin@t.test', password: 'T-Admin-Pass-1' };   // the harness's first admin (SYSTEM_ADMIN)

function base32(text) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', clean = text.replace(/[\s=]/g, '').toUpperCase(), out = [];
  let bits = 0, value = 0;
  for (const c of clean) { value = (value << 5) | alphabet.indexOf(c); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
const stepNow = () => Math.floor(Date.now() / 30000);
function totp(key, step) {
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1000000).padStart(6, '0');
}
/** Codes for one authenticator: each call gives a code for a step later than any used before (as a phone would after 30 s), within the server's ±1 window. */
function authenticator(sharedKey, confirmedStep) {
  const key = base32(sharedKey); let last = confirmedStep;
  return { key, next() { const step = Math.max(stepNow(), last + 1); assert.ok(step <= stepNow() + 1, 'test too slow for the next code'); last = step; return totp(key, step); }, at: step => totp(key, step) };
}

/** Enrols an account through the API (used only for set-up accounts, never for the journeys under test). */
async function apiEnrol(api, email, password) {
  const login = await api.call('POST', '/api/auth/login', { email, password });
  assert.equal(login.mfa, 'SETUP_REQUIRED');
  const start = await api.call('POST', '/api/auth/mfa/setup/start');
  const step = stepNow();
  await api.call('POST', '/api/auth/mfa/setup/confirm', { code: totp(base32(start.sharedKey), step) });
}

test('second sign-in step: both pages, both languages and themes, all failure paths', { timeout: 900000 }, async () => {
  const host = await startHost({ port: 5431, env: { Auth__Mfa__Enabled: 'true', Auth__MfaRateLimitPerMinute: '1000' } });
  let b;
  try {
    const admin = session(host.origin);
    await apiEnrol(admin, ADMIN.email, ADMIN.password);
    const site = await admin.call('POST', '/api/sites', { name: 'North Plant', code: 'NORTH' });
    const made = await admin.call('POST', '/api/admin/users', { fullName: 'Ada Admin', email: 'ada@t.test', role: 'ORG_ADMIN', employeeNumber: 'ADA', phone: '0790001111', jobTitle: 'Operations' });
    const worker = await admin.call('POST', '/api/admin/users', { fullName: 'Wael Worker', email: 'wael@t.test', role: 'WORKER', siteId: site.id, employeeNumber: 'WAEL', phone: '0790001112', jobTitle: 'Operations' });
    const owner = host.createOwner();

    b = await host.browser();
    await b.command('Network.enable');
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });
    const noCsp = async label => assert.deepEqual(await b.eval(() => window.__csp || []), [], 'CSP ' + label);
    const cookies = async () => (await b.command('Network.getAllCookies')).cookies;
    const authCookie = async () => (await cookies()).find(c => c.name === 'safepermit.auth');
    const passwordStep = async (email, password, remember = false) => {
      await b.goto('/auth/login/');
      await b.until(() => !!document.getElementById('loginForm') && !!window.SafePermitMfa, 'sign-in page');
      await b.eval(({ email, password, remember }) => { document.getElementById('email').value = email; document.getElementById('password').value = password; document.getElementById('rememberMe').checked = remember; document.getElementById('loginForm').requestSubmit(); }, { email, password, remember });
      await b.until(() => !!document.querySelector('.sp-mfa') || !!document.querySelector('#authMessage.is-error')?.textContent || /dashboard|reset-password/.test(location.pathname), 'answer to the password step');
    };
    const typeCode = async value => b.eval(v => { const i = document.getElementById('spMfaCode'); i.value = v; i.closest('form').requestSubmit(); }, value);
    const panelMessage = () => b.eval(() => document.getElementById('spMfaMessage')?.textContent || '');
    const notSignedIn = async label => {
      for (const route of ['/api/auth/me', '/api/permits', '/api/auth/workspace/admin', '/api/owner/commercial-snapshot'])
        assert.equal(await b.eval(async r => (await fetch(r)).status, route), 401, label + ' ' + route);
      assert.equal(await b.eval(async () => (await fetch('/admin/dashboard/', { redirect: 'manual' })).type), 'opaqueredirect', label + ' workspace page');
    };
    const noSecretsStored = async (secrets, label) => {
      const where = await b.eval(() => location.href + '\n' + JSON.stringify({ ...localStorage }) + '\n' + JSON.stringify({ ...sessionStorage }) + '\n' + history.length);
      for (const s of secrets) assert.ok(!where.toLowerCase().includes(s.toLowerCase().replace(/[\s-]/g, '')) && !where.toLowerCase().includes(s.toLowerCase()), label + ': a secret reached the URL or storage');
    };

    // A. First sign-in of a company Admin (temporary password, RememberMe): enrolment, then the first-login password page.
    await passwordStep('ada@t.test', made.temporaryPassword, true);
    await b.until(() => document.querySelector('.sp-mfa__title')?.textContent === 'Set up two-step sign-in', 'setup panel');
    assert.equal(await b.eval(() => document.getElementById('loginForm').hidden), true);
    assert.equal(await authCookie(), undefined, 'no session cookie before the factor');
    await notSignedIn('partial');
    await b.eval(() => document.querySelector('.sp-mfa .auth-submit').click());
    await b.until(() => !!document.querySelector('.sp-mfa__qr svg') && !!document.querySelector('.sp-mfa__key-value')?.textContent, 'QR and key');
    const sharedKey = await b.eval(() => document.querySelector('.sp-mfa__key-value').textContent);
    assert.match(await b.eval(() => document.querySelector('.sp-mfa__open').getAttribute('href')), /^otpauth:\/\/totp\//);
    await typeCode(totp(crypto.randomBytes(20), stepNow()));
    await b.until(() => /does not match/.test(document.getElementById('spMfaMessage')?.textContent || ''), 'wrong setup code refused');
    await notSignedIn('after a wrong setup code');
    const confirmStep = stepNow();
    await typeCode(totp(base32(sharedKey), confirmStep));
    await b.until(() => document.querySelectorAll('.sp-mfa__codes code').length === 10, 'recovery codes shown');
    const recovery = await b.eval(() => [...document.querySelectorAll('.sp-mfa__codes code')].map(c => c.textContent));
    recovery.forEach(c => assert.match(c, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/));
    assert.equal(await b.eval(() => document.querySelector('.sp-mfa .auth-submit').disabled), true, 'continue waits for the acknowledgement');
    await noSecretsStored([sharedKey, ...recovery], 'recovery-code display');
    const remembered = await authCookie();
    assert.ok(remembered && !remembered.session && remembered.expires * 1000 > Date.now() + 13 * 86400000, 'RememberMe carried through the second step');
    await b.eval(() => { const c = document.getElementById('spMfaSaved'); c.checked = true; c.dispatchEvent(new Event('change')); document.querySelector('.sp-mfa .auth-submit').click(); });
    await b.until(() => location.pathname.includes('/auth/reset-password/'), 'first-login password page after the factor');
    assert.equal(await b.eval(async () => (await fetch('/api/auth/workspace/admin')).status), 403, 'first-login rule still applies after MFA');
    await noSecretsStored([sharedKey, ...recovery], 'after leaving the panel');
    await b.eval(async () => { const t = (await (await fetch('/api/auth/csrf')).json()).token; await fetch('/api/auth/set-initial-password', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': t }, body: JSON.stringify({ newPassword: 'Ada-Chosen-Pass-7' }) }); });
    await b.signOut();
    const app = authenticator(sharedKey, confirmStep);
    await noCsp('enrolment');

    // B. Normal sign-in without RememberMe: replayed confirmation code refused, double submission sends one request, next code works.
    await passwordStep('ada@t.test', 'Ada-Chosen-Pass-7');
    await b.until(() => document.querySelector('.sp-mfa__title')?.textContent === 'Enter your authenticator code', 'code panel');
    await typeCode(totp(base32(sharedKey), confirmStep));
    await b.until(() => /not correct or was already used/.test(document.getElementById('spMfaMessage')?.textContent || ''), 'replayed code refused');
    await notSignedIn('after a replayed code');
    let challengePosts = 0;
    const counting = b.on('Network.requestWillBeSent', msg => { const r = msg.params && msg.params.request; if (r && r.method === 'POST' && r.url.includes('/api/auth/mfa/challenge')) challengePosts++; });
    await b.eval(code => { const i = document.getElementById('spMfaCode'); i.value = code; const f = i.closest('form'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); }, app.next());
    await b.until(() => location.pathname.endsWith('/admin/dashboard/'), 'admin workspace after the code');
    if (typeof counting === 'function') counting();
    assert.equal(challengePosts, 1, 'three quick submissions sent one request');
    const plain = await authCookie();
    assert.ok(plain && plain.session, 'without RememberMe the session cookie ends with the browser');
    await b.signOut();

    // C. Arabic, dark theme, recovery code.
    await b.goto('/auth/login/');
    await b.until(() => !!(window.SafePermitI18n && window.SafePermitTheme), 'language and theme libraries');
    await b.eval(() => { window.SafePermitI18n.setLanguage('ar'); window.SafePermitTheme.setTheme('dark'); });
    await delay(200);
    await passwordStep('ada@t.test', 'Ada-Chosen-Pass-7');
    await b.until(() => document.querySelector('.sp-mfa__title')?.textContent === 'أدخل رمز تطبيق المصادقة', 'Arabic code panel');
    assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
    assert.equal(await b.eval(() => document.documentElement.dataset.theme), 'dark');
    await b.eval(() => document.querySelector('.sp-mfa__toggle').click());
    await b.until(() => document.querySelector('label[for="spMfaCode"]')?.textContent === 'رمز الاسترداد', 'recovery-code mode in Arabic');
    await typeCode(recovery[0].toUpperCase());
    await b.until(() => location.pathname.endsWith('/admin/dashboard/'), 'admin workspace after a recovery code');
    await b.signOut();
    await b.goto('/auth/login/');
    await b.until(() => !!window.SafePermitI18n, 'libraries');
    await b.eval(() => { window.SafePermitI18n.setLanguage('en'); window.SafePermitTheme.setTheme('light'); });
    await delay(200);
    await noCsp('Arabic dark');

    // D. Lost network: the code is not lost or spent, the panel stays, the next attempt works.
    await passwordStep('ada@t.test', 'Ada-Chosen-Pass-7');
    await b.until(() => !!document.getElementById('spMfaCode'), 'code panel');
    await b.eval(() => document.querySelector('.sp-mfa__toggle').click());
    await b.command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await typeCode(recovery[1]);
    await b.until(() => /Could not reach SafePermit/.test(document.getElementById('spMfaMessage')?.textContent || ''), 'offline message');
    await b.command('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    assert.equal(await b.eval(() => !!document.querySelector('.sp-mfa')), true, 'panel kept');
    await typeCode(recovery[1]);
    await b.until(() => location.pathname.endsWith('/admin/dashboard/'), 'signed in after the connection returned');
    await b.signOut();

    // E. Expired partial sign-in: back to the password with an explanation, no session.
    await passwordStep('ada@t.test', 'Ada-Chosen-Pass-7');
    await b.until(() => !!document.getElementById('spMfaCode'), 'code panel');
    await b.command('Network.deleteCookies', { name: 'safepermit.mfa', url: host.origin + '/' });
    await typeCode('123456'); // never checked: without the partial cookie the server refuses before looking at the code
    await b.until(() => !document.querySelector('.sp-mfa') && /expired/.test(document.getElementById('authMessage').textContent), 'expired step explained');
    assert.equal(await b.eval(() => document.getElementById('loginForm').hidden), false);
    assert.equal(await b.eval(() => document.getElementById('password').value), '');
    await notSignedIn('expired');

    // F. Lockout after five wrong codes.
    await passwordStep('ada@t.test', 'Ada-Chosen-Pass-7');
    await b.until(() => !!document.getElementById('spMfaCode'), 'code panel');
    for (let i = 0; i < 4; i++) {
      await typeCode(i % 2 ? '000000' : '999999');
      await b.until(() => /not correct/.test(document.getElementById('spMfaMessage')?.textContent || '') && !document.querySelector('.sp-mfa .auth-submit').disabled, 'wrong code ' + i);
      await b.eval(() => { document.getElementById('spMfaMessage').textContent = ''; });
    }
    await typeCode('123123');
    await b.until(() => !document.querySelector('.sp-mfa') && /locked/.test(document.getElementById('authMessage').textContent), 'lockout explained');
    assert.equal((await session(host.origin).raw('POST', '/api/auth/login', { email: 'ada@t.test', password: 'Ada-Chosen-Pass-7' })).status, 401, 'locked account refused');
    await noCsp('failure paths');

    // G. A worker (no factor required) signs in exactly as before.
    await passwordStep('wael@t.test', worker.temporaryPassword);
    await b.until(() => location.pathname.includes('/auth/reset-password/'), 'worker goes straight to its first-login page');
    assert.equal(await b.eval(() => !!document.querySelector('.sp-mfa')), false);
    await b.eval(async () => { const t = (await (await fetch('/api/auth/csrf')).json()).token; await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-TOKEN': t } }); });

    // H. Platform owner page: enrolment and recovery codes, then the owner workspace.
    await b.goto('/platform-owner/login/');
    await b.until(() => !!document.getElementById('ownerSignInForm') && !!window.SafePermitMfa, 'owner sign-in form');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => document.querySelector('.sp-mfa__title')?.textContent === 'Set up two-step sign-in', 'owner setup panel');
    await notSignedIn('owner partial');
    await b.eval(() => document.querySelector('.sp-mfa .auth-submit').click());
    await b.until(() => !!document.querySelector('.sp-mfa__key-value')?.textContent, 'owner key');
    const ownerKey = await b.eval(() => document.querySelector('.sp-mfa__key-value').textContent);
    await typeCode(totp(base32(ownerKey), stepNow()));
    await b.until(() => document.querySelectorAll('.sp-mfa__codes code').length === 10, 'owner recovery codes');
    await b.eval(() => { const c = document.getElementById('spMfaSaved'); c.checked = true; c.dispatchEvent(new Event('change')); document.querySelector('.sp-mfa .auth-submit').click(); });
    await b.until(() => location.pathname.includes('/platform-owner/dashboard/'), 'owner workspace');
    await noCsp('owner');
    assert.deepEqual(b.errors, []);
  } finally {
    if (b) await b.close().catch(() => {});
    await host.stop();
  }
});
