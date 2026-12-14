/* Account security page (two-step sign-in for the signed-in user) in a real browser against a real host with Auth:Mfa:Enabled=true, on a
   throwaway database (guarded harness). Covers: status, new recovery codes (one-time display, old codes stop working), replacing the
   authenticator (other sessions end, the current secret is never shown), adding one where it is optional, reauthentication refusals,
   duplicate submission, expired session, lockout and limiter answers, unknown outcomes resolved from the factor state (saved, not saved,
   cannot tell, cannot check) without repeating the change, EN/AR, light/dark, keyboard focus, a phone-sized layout, the platform owner's
   profile (panel survives the language re-render), the switch-off case, and no secret in the URL, browser storage or the server log.
   Unknown outcomes are produced with DevTools request interception: an answer replaced or dropped after the server handled the request, or
   a request stopped before it left the browser.
   Run: Configuration=Release node --test tests/server/account-security-ui.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), crypto = require('crypto'), fs = require('fs'), path = require('path');
const { startHost, session, delay } = require('./harness.cjs');

const ADMIN = { email: 'admin@t.test', password: 'T-Admin-Pass-1' };   // the harness's first admin (SYSTEM_ADMIN)
const ADA_PASSWORD = 'Ada-Chosen-Pass-7', WAEL_PASSWORD = 'Wael-Chosen-Pass-7';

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
/** One authenticator. next() waits, as a phone user would, until a code later than the last accepted one is inside the server's window. */
function authenticator(sharedKey, lastStep) {
  const key = base32(sharedKey); let last = lastStep;
  return {
    async next() { while (last + 1 > stepNow() + 1) await delay(1000); const step = Math.max(stepNow(), last + 1); last = step; return totp(key, step); },
  };
}
async function apiEnrol(api, email, password) {
  const login = await api.call('POST', '/api/auth/login', { email, password });
  assert.equal(login.mfa, 'SETUP_REQUIRED');
  const start = await api.call('POST', '/api/auth/mfa/setup/start');
  const step = stepNow();
  const done = await api.call('POST', '/api/auth/mfa/setup/confirm', { code: totp(base32(start.sharedKey), step) });
  return { sharedKey: start.sharedKey, step, codes: done.recoveryCodes };
}

test('account security page: status, new codes, replacement, unknown outcomes, languages, themes, owner', { timeout: 1500000 }, async () => {
  const host = await startHost({ port: 5433, env: { Auth__Mfa__Enabled: 'true', Auth__MfaRateLimitPerMinute: '1000' } });
  const secrets = [ADA_PASSWORD, WAEL_PASSWORD];
  let b;
  try {
    const admin = session(host.origin);
    await apiEnrol(admin, ADMIN.email, ADMIN.password);
    const site = await admin.call('POST', '/api/sites', { name: 'North Plant', code: 'NORTH' });
    const ada = await admin.call('POST', '/api/admin/users', { fullName: 'Ada Admin', email: 'ada@t.test', role: 'ORG_ADMIN', employeeNumber: 'ADA', phone: '0790001111', jobTitle: 'Operations' });
    const wael = await admin.call('POST', '/api/admin/users', { fullName: 'Wael Worker', email: 'wael@t.test', role: 'WORKER', siteId: site.id, employeeNumber: 'WAEL', phone: '0790001112', jobTitle: 'Operations' });
    const adaApi = session(host.origin);
    const adaFirst = await apiEnrol(adaApi, 'ada@t.test', ada.temporaryPassword);
    await adaApi.call('POST', '/api/auth/set-initial-password', { newPassword: ADA_PASSWORD });
    const waelApi = session(host.origin);
    await waelApi.call('POST', '/api/auth/login', { email: 'wael@t.test', password: wael.temporaryPassword });
    await waelApi.call('POST', '/api/auth/set-initial-password', { newPassword: WAEL_PASSWORD });
    const owner = host.createOwner();
    const ownerApi = session(host.origin);
    const ownerFirst = await apiEnrol(ownerApi, owner.email, owner.password);
    secrets.push(adaFirst.sharedKey, ...adaFirst.codes, ownerFirst.sharedKey, ...ownerFirst.codes);
    let adaApp = authenticator(adaFirst.sharedKey, adaFirst.step);

    b = await host.browser();
    await b.command('Network.enable');
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });
    const noCsp = async label => assert.deepEqual(await b.eval(() => window.__csp || []), [], 'CSP ' + label);
    const posts = {};
    b.on('Network.requestWillBeSent', msg => { const r = msg.params && msg.params.request; if (r && r.method === 'POST' && r.url.includes('/api/auth/mfa/')) { const k = r.url.split('/api/auth/mfa/')[1]; posts[k] = (posts[k] || 0) + 1; } });
    const resetPosts = () => { for (const k of Object.keys(posts)) delete posts[k]; };

    // ------------------------------------------------------------ request interception (DevTools Fetch domain)
    let rules = [];
    b.on('Fetch.requestPaused', async msg => {
      const p = msg.params, response = p.responseStatusCode !== undefined;
      const rule = rules.find(r => r.times > 0 && p.request.url === host.origin + r.url && p.request.method === r.method && (r.stage === 'Response') === response && (!r.when || r.when()));
      try {
        if (!rule) { await b.command(response ? 'Fetch.continueResponse' : 'Fetch.continueRequest', { requestId: p.requestId }); return; }
        rule.times--; rule.hit = (rule.hit || 0) + 1;
        if (rule.onHit) await rule.onHit();
        if (rule.action === 'fail') { await b.command('Fetch.failRequest', { requestId: p.requestId, errorReason: 'ConnectionReset' }); return; }
        const headers = (rule.keepHeaders ? (p.responseHeaders || []).filter(h => !/^(content-type|content-length)$/i.test(h.name)) : []).concat([{ name: 'Content-Type', value: 'application/json' }]);
        await b.command('Fetch.fulfillRequest', { requestId: p.requestId, responseCode: rule.status, responseHeaders: headers, body: Buffer.from(JSON.stringify(rule.body || {})).toString('base64') });
      } catch (_) { /* the page went away */ }
    });
    const intercept = async list => {
      rules = list;
      await b.command('Fetch.enable', { patterns: list.map(r => ({ urlPattern: host.origin + r.url, requestStage: r.stage })) });
    };
    const stopIntercepting = async () => { rules = []; await b.command('Fetch.disable'); };
    const unconfirmed = { code: 'MFA_CHANGE_UNCONFIRMED', message: 'The change could not be confirmed.' };

    // ------------------------------------------------------------ page helpers
    const status = () => b.eval(async () => { const r = await fetch('/api/auth/mfa', { cache: 'no-store' }); return { status: r.status, data: r.ok ? await r.json() : null }; });
    const signedIn = async () => (await b.eval(async () => (await fetch('/api/auth/me')).status)) === 200;
    const message = () => b.eval(() => document.getElementById('spSecMessage')?.textContent || '');
    const untilMessage = async (pattern, label) => {
      try { await b.until(p => new RegExp(p).test(document.getElementById('spSecMessage')?.textContent || ''), label, pattern.source); }
      catch (error) { error.message += ' | panel said: ' + await message().catch(() => '?') + ' | status: ' + JSON.stringify(await status().catch(() => '?')); throw error; }
    };
    const ready = label => b.until(() => !!document.querySelector('#account-security:not([hidden]) .sp-account-security__facts') && document.getElementById('account-security').getAttribute('aria-busy') !== 'true', label || 'security panel');
    const click = key => b.eval(k => document.querySelector('#account-security [data-sec-text="' + k + '"]').click(), key);
    const reauth = (password, code) => b.eval(({ password, code }) => { document.getElementById('spSecPassword').value = password; const c = document.getElementById('spSecCode'); if (c) c.value = code || ''; document.getElementById('spSecPassword').closest('form').requestSubmit(); }, { password, code });
    const confirmNew = code => b.eval(c => { const i = document.getElementById('spSecNewCode'); i.value = c; i.closest('form').requestSubmit(); }, code);
    const shownCodes = () => b.eval(() => [...document.querySelectorAll('.sp-account-security__codes code')].map(c => c.textContent));
    const newKey = () => b.eval(() => document.querySelector('.sp-account-security__key code')?.textContent || '');
    const finishCodes = () => b.eval(() => { const c = document.getElementById('spSecSaved'); c.checked = true; c.dispatchEvent(new Event('change')); document.getElementById('spSecDone').click(); });
    const facts = () => b.eval(() => Object.fromEntries([...document.querySelectorAll('.sp-account-security__facts dt')].map(dt => [dt.textContent, dt.nextElementSibling.textContent])));
    const noSecretsInPage = async (list, label) => {
      const where = (await b.eval(() => location.href + '\n' + JSON.stringify({ ...localStorage }) + '\n' + JSON.stringify({ ...sessionStorage }) + '\n' + document.cookie)).toLowerCase();
      for (const s of list) assert.ok(!where.includes(s.toLowerCase()) && !where.includes(s.toLowerCase().replace(/[\s-]/g, '')), label + ': a secret reached the URL, storage or a script-readable cookie');
    };
    const pageHas = s => b.eval(v => document.documentElement.outerHTML.toLowerCase().includes(v), s.toLowerCase().replace(/\s/g, ''));
    const signInAda = async code => {
      await b.goto('/auth/login/');
      await b.until(() => !!document.getElementById('loginForm') && !!window.SafePermitMfa, 'sign-in page');
      await b.eval(p => { document.getElementById('email').value = 'ada@t.test'; document.getElementById('password').value = p; document.getElementById('loginForm').requestSubmit(); }, ADA_PASSWORD);
      await b.until(() => !!document.getElementById('spMfaCode'), 'code step');
      await b.eval(c => { const i = document.getElementById('spMfaCode'); i.value = c; i.closest('form').requestSubmit(); }, code);
      await b.until(() => location.pathname.endsWith('/admin/dashboard/'), 'admin workspace');
    };
    const shot = async name => {
      const dir = process.env.SP_SHOTS_DIR; if (!dir) return;
      fs.mkdirSync(dir, { recursive: true });
      const png = await b.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(png.data, 'base64'));
    };

    // ============================================================ A. Status, keyboard, new recovery codes (EN, light, desktop)
    await signInAda(await adaApp.next());
    await b.goto('/admin/profile/');
    await ready();
    const shown = await facts();
    assert.deepEqual(Object.keys(shown), ['Status', 'Required for your account', 'Authenticator app added', 'Recovery codes left', 'Recovery codes created']);
    assert.equal(shown['Status'], 'On');
    assert.equal(shown['Required for your account'], 'Yes');
    assert.equal(shown['Recovery codes left'], '10 of 10');
    assert.notEqual(shown['Authenticator app added'], 'Not recorded');
    assert.notEqual(shown['Recovery codes created'], 'Not recorded');
    assert.equal(await pageHas(adaFirst.sharedKey), false, 'the current secret is never in the page');
    assert.equal(await b.eval(() => !!document.querySelector('#account-security [data-sec-text="add"]')), false);
    await shot('a-status-en-light');
    const before = (await status()).data;

    await click('newCodes');
    await b.until(() => document.activeElement?.textContent === 'Confirm it is you', 'focus on the step heading');
    assert.match(await b.eval(() => document.querySelector('#account-security .sp-account-security__warn').textContent), /stop working/);
    await shot('a-reauth-en-light');
    await b.key('Tab');
    assert.equal(await b.eval(() => document.activeElement.id), 'spSecPassword', 'Tab reaches the password');
    await b.key('Tab');
    assert.equal(await b.eval(() => document.activeElement.id), 'spSecCode', 'Tab reaches the code');
    await reauth('', '');
    await untilMessage(/Enter your current password/, 'empty password refused in the page');
    await reauth('Wrong-Pass-000', '123456');
    await untilMessage(/password is not correct/, 'wrong password');
    await reauth(ADA_PASSWORD, '000000');
    await untilMessage(/not correct or was already used/, 'wrong code');
    assert.equal(await b.eval(() => document.getElementById('spSecCode').value), '', 'a refused code is cleared');
    resetPosts();
    const regenCode = await adaApp.next();
    await b.eval(({ p, c }) => { document.getElementById('spSecPassword').value = p; document.getElementById('spSecCode').value = c; const f = document.getElementById('spSecPassword').closest('form'); f.requestSubmit(); f.requestSubmit(); f.requestSubmit(); }, { p: ADA_PASSWORD, c: regenCode });
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10, 'new codes shown');
    assert.equal(posts['recovery-codes'], 1, 'three quick submissions sent one request');
    const codesA = await shownCodes();
    secrets.push(...codesA);
    codesA.forEach(c => assert.match(c, /^[a-z2-9]{4}(-[a-z2-9]{4}){3}$/));
    assert.equal(await b.eval(() => document.activeElement?.textContent), 'Save your new recovery codes', 'focus moves to the codes');
    assert.equal(await b.eval(() => document.getElementById('spSecDone').disabled), true, 'Done waits for the acknowledgement');
    assert.equal(await b.eval(() => document.getElementById('spSecPassword')), null, 'the password field is gone');
    await noSecretsInPage([ADA_PASSWORD, ...codesA], 'codes display');
    await shot('a-codes-en-light');
    await finishCodes();
    await untilMessage(/new recovery codes are active/, 'done');
    assert.equal(await b.eval(() => document.querySelectorAll('.sp-account-security__codes code').length), 0, 'codes removed from the page');
    const afterRegen = (await status()).data;
    assert.equal(afterRegen.factorSetAt, before.factorSetAt);
    assert.notEqual(afterRegen.recoveryCodesSetAt, before.recoveryCodesSetAt);
    // Old codes no longer work; new ones do (a separate client).
    const probe = session(host.origin);
    assert.equal((await probe.call('POST', '/api/auth/login', { email: 'ada@t.test', password: ADA_PASSWORD })).mfa, 'CODE_REQUIRED');
    assert.equal((await probe.raw('POST', '/api/auth/mfa/challenge', { recoveryCode: adaFirst.codes[3] })).status, 401, 'an old recovery code is refused');
    assert.equal((await probe.raw('POST', '/api/auth/mfa/challenge', { recoveryCode: codesA[3] })).status, 200, 'a new recovery code works');
    await noCsp('new codes');

    // ============================================================ B. Replacing the authenticator ends the other session (probe is signed in)
    assert.equal((await probe.raw('GET', '/api/auth/me')).status, 200);
    await click('replace');
    assert.match(await b.eval(() => document.querySelector('#account-security .sp-account-security__warn').textContent), /signed out/);
    await reauth(ADA_PASSWORD, await adaApp.next());
    await b.until(() => !!document.querySelector('.sp-account-security__qr svg') && !!document.querySelector('.sp-account-security__key code')?.textContent, 'new QR and key');
    const keyB = await newKey();
    secrets.push(keyB);
    assert.notEqual(keyB.replace(/\s/g, ''), adaFirst.sharedKey.replace(/\s/g, ''));
    assert.equal(await pageHas(adaFirst.sharedKey), false, 'the current secret is still never shown');
    assert.match(await b.eval(() => document.querySelector('.sp-account-security__open').getAttribute('href')), /^otpauth:\/\/totp\//);
    assert.equal(await b.eval(() => document.querySelector('.sp-account-security__qr svg script')), null);
    await noSecretsInPage([keyB], 'enrolment');
    await shot('b-enrol-en-light');
    await confirmNew(totp(crypto.randomBytes(20), stepNow()));
    await untilMessage(/does not match the new app/, 'wrong new-app code');
    const stepB = stepNow();
    await confirmNew(totp(base32(keyB), stepB));
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10, 'codes after replacement');
    const codesB = await shownCodes(); secrets.push(...codesB);
    await finishCodes();
    await untilMessage(/new authenticator app is active/, 'replacement done');
    assert.equal(await signedIn(), true, 'this session continues');
    assert.equal((await probe.raw('GET', '/api/auth/me')).status, 401, 'the other session ended');
    adaApp = authenticator(keyB, stepB);
    await noCsp('replacement');

    // ============================================================ C. Unknown outcomes: never repeated, resolved from the factor state
    // C1. New codes saved, answer lost after the server handled it.
    let s0 = (await status()).data;
    resetPosts();
    await intercept([{ url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Response', action: 'fail', times: 1 }]);
    await click('newCodes');
    await reauth(ADA_PASSWORD, await adaApp.next());
    await untilMessage(/recovery codes on your account were replaced after this request was sent/, 'changed, codes not shown');
    await stopIntercepting();
    assert.equal(posts['recovery-codes'], 1, 'not repeated');
    assert.notEqual((await status()).data.recoveryCodesSetAt, s0.recoveryCodesSetAt, 'the state shows the codes were replaced');
    assert.equal(await b.eval(() => !!document.querySelector('.sp-account-security__after [data-sec-text="newCodes"]')), true, 'a new set is offered, not made');
    await shot('c1-codes-saved-not-shown');

    // C2. Server reports an unknown outcome for a request that never reached it: unchanged state is only "not confirmed", never "not saved".
    s0 = (await status()).data;
    resetPosts();
    await intercept([{ url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Request', action: 'fulfill', status: 500, body: unconfirmed, times: 1 }]);
    await click('newCodes');
    await reauth(ADA_PASSWORD, '123456');
    await untilMessage(/has not confirmed this change/, 'not confirmed');
    assert.equal(await b.eval(() => !!document.querySelector('.sp-account-security__after [data-sec-text="checkAgain"]')), true, 'only a check is offered');
    await stopIntercepting();
    assert.equal(posts['recovery-codes'], 1, 'not repeated');
    assert.equal((await status()).data.recoveryCodesSetAt, s0.recoveryCodesSetAt);

    // C3. The answer is lost and the state cannot be read either: say so, offer only a check.
    resetPosts();
    let lost = false;
    await intercept([
      { url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Request', action: 'fail', times: 1, onHit: () => { lost = true; } },
      { url: '/api/auth/mfa', method: 'GET', stage: 'Request', action: 'fail', times: 5, when: () => lost },
    ]);
    await click('newCodes');
    await reauth(ADA_PASSWORD, '123456');
    await untilMessage(/could not confirm whether the change was saved/, 'cannot check');
    await stopIntercepting();
    assert.equal(posts['recovery-codes'], 1, 'not repeated');
    await b.eval(() => document.querySelector('.sp-account-security__after [data-sec-text="checkAgain"]').click());
    await untilMessage(/has not confirmed this change/, 'check again still cannot confirm an unchanged state');
    assert.equal(posts['recovery-codes'], 1, 'checking again sent no change');

    // C4. Replacement saved, the answer replaced by "unconfirmed", and the re-issued sign-in cookie never arrives (deleted while the answer
    //     is paused; Chrome would otherwise store it from the real headers): the session has ended, and the page cannot prove the outcome.
    await ready();
    await click('replace');
    await reauth(ADA_PASSWORD, await adaApp.next());
    await b.until(() => !!document.querySelector('.sp-account-security__key code')?.textContent, 'key C4');
    const keyC = await newKey(); secrets.push(keyC);
    resetPosts();
    await intercept([{ url: '/api/auth/mfa/authenticator/confirm', method: 'POST', stage: 'Response', action: 'fulfill', status: 500, body: unconfirmed, times: 1,
      onHit: () => b.command('Network.deleteCookies', { name: 'safepermit.auth', url: host.origin + '/' }) }]);
    const stepC = stepNow();
    await confirmNew(totp(base32(keyC), stepC));
    await untilMessage(/session ended\. This usually means the new authenticator app was saved/, 'ended after replace');
    await stopIntercepting();
    assert.equal(posts['authenticator/confirm'], 1, 'not repeated');
    assert.equal(await b.eval(() => document.querySelector('.sp-account-security__after a')?.getAttribute('href')), host.origin + '/auth/login/');
    assert.equal(await signedIn(), false);
    await shot('c4-ended-after-replace');
    adaApp = authenticator(keyC, stepC);
    await signInAda(await adaApp.next()); // the new app works, as the message says to try first
    await b.goto('/admin/profile/');
    await ready();

    // C5. Replacement saved, the answer replaced by "unconfirmed" but the refreshed cookie kept: the state proves it was saved.
    s0 = (await status()).data;
    await click('replace');
    await reauth(ADA_PASSWORD, await adaApp.next());
    await b.until(() => !!document.querySelector('.sp-account-security__key code')?.textContent, 'key C5');
    const keyD = await newKey(); secrets.push(keyD);
    resetPosts();
    await intercept([{ url: '/api/auth/mfa/authenticator/confirm', method: 'POST', stage: 'Response', action: 'fulfill', status: 500, body: unconfirmed, keepHeaders: true, times: 1 }]);
    const stepD = stepNow();
    await confirmNew(totp(base32(keyD), stepD));
    await untilMessage(/authenticator app on your account was replaced after this request was sent/, 'factor changed, codes not shown');
    await stopIntercepting();
    assert.equal(posts['authenticator/confirm'], 1, 'not repeated');
    assert.notEqual((await status()).data.factorSetAt, s0.factorSetAt);
    adaApp = authenticator(keyD, stepD);
    // The user chooses to make a new set: reauthentication again, then the one-time display.
    await b.eval(() => document.querySelector('.sp-account-security__after [data-sec-text="newCodes"]').click());
    await reauth(ADA_PASSWORD, await adaApp.next());
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10, 'codes after the saved-but-unshown replacement');
    secrets.push(...await shownCodes());
    await finishCodes();
    await ready();

    // C6. The answer is lost while the original request is still on its way: the status read finishes before the change commits.
    //     The page must say "not confirmed", and a later check must find the change. The request is taken out of the browser, failed for
    //     the page, and delivered to the server afterwards with the same cookies and antiforgery header, as a slow network would.
    resetPosts();
    let held = null;
    await intercept([{ url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Request', action: 'fail', times: 1, onHit: () => { held = 'pending'; } }]);
    b.on('Fetch.requestPaused', msg => { if (held === 'pending' && msg.params.request.url.endsWith('/api/auth/mfa/recovery-codes')) held = msg.params.request; });
    s0 = (await status()).data;
    await click('newCodes');
    await reauth(ADA_PASSWORD, await adaApp.next());
    await untilMessage(/has not confirmed this change/, 'not confirmed while the request is still travelling');
    await stopIntercepting();
    assert.ok(held && held.postData, 'the held request');
    const jar = (await b.command('Network.getCookies', { urls: [host.origin + '/'] })).cookies.map(c => c.name + '=' + c.value).join('; ');
    const csrfHeader = Object.entries(held.headers).find(([k]) => k.toLowerCase() === 'x-csrf-token')[1];
    const late = await fetch(held.url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': csrfHeader, Cookie: jar }, body: held.postData });
    assert.equal(late.status, 200, 'the late request was accepted by the server');
    await late.arrayBuffer();
    assert.notEqual((await status()).data.recoveryCodesSetAt, s0.recoveryCodesSetAt);
    await b.eval(() => document.querySelector('.sp-account-security__after [data-sec-text="checkAgain"]').click());
    await untilMessage(/recovery codes on your account were replaced after this request was sent/, 'a later check finds the change');
    assert.equal(posts['recovery-codes'], 1, 'the page never resent it');

    // C7. Another signed-in device changes the codes while this page's request is lost (and never arrives): the page must not claim the
    //     change as its own beyond "unless you did this on another device".
    const other = session(host.origin);
    assert.equal((await other.call('POST', '/api/auth/login', { email: 'ada@t.test', password: ADA_PASSWORD })).mfa, 'CODE_REQUIRED');
    await other.call('POST', '/api/auth/mfa/challenge', { code: await adaApp.next() });
    resetPosts();
    const otherCode = await adaApp.next();
    await intercept([{ url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Request', action: 'fail', times: 1,
      onHit: async () => { await other.call('POST', '/api/auth/mfa/recovery-codes', { currentPassword: ADA_PASSWORD, code: otherCode }); } }]);
    await ready();
    await click('newCodes');
    await reauth(ADA_PASSWORD, '123456'); // never reaches the server
    await untilMessage(/Unless you created new codes on another device at the same time/, 'a concurrent change is reported conservatively');
    await stopIntercepting();
    assert.equal(posts['recovery-codes'], 1, 'not repeated');
    await ready();

    // ============================================================ D. Expired session, lockout and limiter answers
    await click('newCodes');
    await b.command('Network.deleteCookies', { name: 'safepermit.auth', url: host.origin + '/' });
    await reauth(ADA_PASSWORD, '123456');
    await untilMessage(/session has ended/, 'expired session');
    assert.equal(await b.eval(() => document.getElementById('spSecPassword')), null, 'the typed password is gone');
    await signInAda(await adaApp.next());
    await b.goto('/admin/profile/');
    await ready();
    for (const [code, statusCode, pattern] of [['ACCOUNT_LOCKED', 423, /Changes are blocked for a while/], ['TOO_MANY', 429, /Too many attempts from this connection/]]) {
      await intercept([{ url: '/api/auth/mfa/recovery-codes', method: 'POST', stage: 'Request', action: 'fulfill', status: statusCode, body: { code }, times: 1 }]);
      await click('newCodes');
      await reauth(ADA_PASSWORD, '123456');
      await untilMessage(pattern, code);
      await stopIntercepting();
      assert.equal(await b.eval(() => !!document.getElementById('spSecPassword')), true, 'the form stays for a later attempt');
      await b.eval(() => document.querySelector('#account-security [data-sec-text="cancel"]').click());
      await ready();
    }
    // Switched off on an installation: the status endpoint answers 404 and the panel stays hidden.
    await intercept([{ url: '/api/auth/mfa', method: 'GET', stage: 'Request', action: 'fulfill', status: 404, body: {}, times: 3 }]);
    await b.goto('/admin/profile/');
    await b.until(() => !!window.SafePermitAccountSecurity && !!document.getElementById('account-security'), 'profile without MFA');
    await delay(400);
    assert.equal(await b.eval(() => document.getElementById('account-security')?.hidden), true, 'hidden when switched off');
    await stopIntercepting();
    await noCsp('failure paths');
    await b.signOut();

    // ============================================================ E. Worker: Arabic, dark, phone width, adding an optional authenticator
    await b.goto('/auth/login/');
    await b.until(() => !!(window.SafePermitI18n && window.SafePermitTheme), 'libraries');
    await b.eval(() => { window.SafePermitI18n.setLanguage('ar'); window.SafePermitTheme.setTheme('dark'); });
    await b.command('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
    await b.signIn({ email: 'wael@t.test', password: WAEL_PASSWORD });
    await b.goto('/worker/profile/');
    await ready('worker panel');
    assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
    assert.equal(await b.eval(() => document.documentElement.dataset.theme), 'dark');
    assert.deepEqual(Object.values(await facts()), ['غير مُعدّ', 'لا']);
    assert.equal(await b.eval(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'no sideways scrolling at phone width');
    await shot('e-status-ar-dark-phone');
    await click('add');
    assert.equal(await b.eval(() => document.getElementById('spSecCode')), null, 'no current code is asked when there is no factor');
    await shot('e-reauth-ar-dark-phone');
    await reauth(WAEL_PASSWORD);
    await b.until(() => !!document.querySelector('.sp-account-security__key code')?.textContent, 'worker key');
    assert.equal(await b.eval(() => document.querySelector('.sp-account-security__key code').dir), 'ltr');
    assert.equal(await b.eval(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'enrolment fits a phone');
    const keyW = await newKey(); secrets.push(keyW);
    await shot('e-enrol-ar-dark-phone');
    await confirmNew(totp(base32(keyW), stepNow()));
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10, 'worker codes');
    secrets.push(...await shownCodes());
    assert.equal(await b.eval(() => document.querySelector('.sp-account-security__codes').dir), 'ltr', 'codes read left to right inside the Arabic page');
    assert.equal(await b.eval(() => document.activeElement?.textContent), 'احفظ رموز الاسترداد الجديدة');
    assert.equal(await b.eval(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true, 'codes fit a phone');
    await shot('e-codes-ar-dark-phone');
    await finishCodes();
    await untilMessage(/تطبيق المصادقة الجديد مفعّل/, 'worker enrolled (Arabic)');
    assert.equal((await facts())['الحالة'], 'مفعّل');
    // The language can change mid-flow without losing the flow or the text typed so far.
    await click('newCodes');
    await b.eval(() => { document.getElementById('spSecPassword').value = 'typed'; window.SafePermitI18n.setLanguage('en'); });
    await b.until(() => document.querySelector('#account-security .sp-account-security__step-title')?.textContent === 'Confirm it is you', 'relabelled');
    assert.equal(await b.eval(() => document.getElementById('spSecPassword').value), 'typed');
    await b.eval(() => { window.SafePermitTheme.setTheme('light'); });
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    await noCsp('worker');
    await b.eval(async () => { const t = (await (await fetch('/api/auth/csrf')).json()).token; await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-TOKEN': t } }); });

    // ============================================================ F. Platform owner profile: the panel survives the language re-render
    const ownerApp = authenticator(ownerFirst.sharedKey, ownerFirst.step);
    await b.goto('/platform-owner/login/');
    await b.until(() => !!document.getElementById('ownerSignInForm') && !!window.SafePermitMfa, 'owner sign-in');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => !!document.getElementById('spMfaCode'), 'owner code step');
    await b.eval(c => { const i = document.getElementById('spMfaCode'); i.value = c; i.closest('form').requestSubmit(); }, await ownerApp.next());
    await b.until(() => location.pathname.includes('/platform-owner/dashboard/'), 'owner workspace');
    await b.goto('/platform-owner/profile/');
    await ready('owner panel');
    assert.equal((await facts())['Required for your account'], 'Yes');
    await click('newCodes');
    await b.eval(() => { document.getElementById('spSecPassword').value = 'kept'; window.SafePermitI18n.setLanguage('ar'); });
    await b.until(() => document.querySelector('#account-security .sp-account-security__step-title')?.textContent === 'أكّد هويتك', 'owner panel relabelled after the re-render');
    assert.equal(await b.eval(() => document.getElementById('spSecPassword').value), 'kept', 'the open flow survived the re-render');
    assert.equal(await b.eval(() => document.querySelectorAll('#account-security').length), 1);
    await reauth(owner.password, await ownerApp.next());
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10, 'owner codes');
    secrets.push(...await shownCodes());
    await shot('f-owner-codes-ar');
    await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    await b.until(() => document.querySelectorAll('.sp-account-security__codes code').length === 10 && document.activeElement !== null, 'codes kept through a re-render');
    await finishCodes();
    await untilMessage(/new recovery codes are active/, 'owner done');
    await noSecretsInPage(secrets, 'owner');
    await noCsp('owner');
    assert.deepEqual(b.errors, []);
  } finally {
    if (b) await b.close().catch(() => {});
    await host.stop();
  }
  // The server log (written when the host stops) holds no password, secret or code used above.
  const log = fs.readFileSync(host.logFile, 'utf8').toLowerCase();
  for (const s of secrets) assert.ok(!log.includes(s.toLowerCase()) && !log.includes(s.toLowerCase().replace(/[\s-]/g, '')), 'a secret reached the server log');
});
