/* M1 session management, slice 1: with Auth:Sessions:Enabled on (switched on here only, on a throwaway host and database), the browser's background
   pollers mark their requests with X-SafePermit-Background: 1, so the server never extends a session for them, while requests the user makes do not
   carry it. Sign-in, the polled pages and sign-out keep working with server-side sessions.
   Run: Configuration=Release node --test tests/server/session-background-ui.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const HEADER = 'x-safepermit-background';
const background = request => Object.entries(request.headers || {}).some(([k, v]) => k.toLowerCase() === HEADER && v === '1');

test('background pollers are marked and sessions work end to end with the switch on', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5434, env: { Auth__Sessions__Enabled: 'true' } }), { b, people, host } = ui;
  const seen = [];
  try {
    await b.command('Network.enable');
    b.on('Network.requestWillBeSent', msg => { const r = msg.params && msg.params.request; if (r && r.url.includes('/api/')) seen.push({ url: r.url, method: r.method, background: background(r) }); });
    const requests = part => seen.filter(r => r.url.includes(part));

    // Safety notifications: the first load is the user's; the periodic check is background.
    await b.signIn(people.safety);
    await b.goto('/safety/notifications/');
    await b.until(() => !!window.SafePermitSimopsNotices && window.SafePermitSimopsNotices.state() !== 'loading', 'notices loaded');
    const first = requests('/api/safety/simops/notices');
    assert.ok(first.length >= 1, 'the page read the notices');
    assert.equal(first.some(r => r.background), false, 'the page load is not marked as background');
    const before = seen.length;
    await b.eval(() => window.SafePermitSimopsNotices.checkNow());   // the same function the 30-second timer calls
    const polled = seen.slice(before).filter(r => r.url.includes('/api/safety/simops/'));
    assert.ok(polled.length >= 1, 'the periodic check sent a request');
    assert.ok(polled.every(r => r.background), JSON.stringify(polled));
    assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 200);

    // Sign-out ends the session.
    await b.signOut();
    assert.equal(await b.eval(async () => (await fetch('/api/auth/me')).status), 401);

    // Platform owner: the page's own session read is not background; the re-check is.
    const owner = host.createOwner();
    await b.goto('/platform-owner/login/');
    assert.equal(await b.eval(async ({ email, password }) => {
      const token = (await (await fetch('/api/auth/csrf')).json()).token;
      return (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ email, password, rememberMe: true }) })).status;
    }, owner), 200);
    await b.goto('/platform-owner/dashboard/');
    for (let i = 0; i < 80 && !requests('/api/owner/session').length; i++) await ui.delay(150);
    await ui.delay(500);
    const ownerFirst = requests('/api/owner/session');
    assert.ok(ownerFirst.length >= 1, 'the owner page read its session');
    assert.equal(ownerFirst[0].background, false, 'the first session read is the user opening the page');
    const mark = seen.length;
    await b.eval(() => window.dispatchEvent(new Event('focus')));   // runs the same re-check as the 30-second timer
    for (let i = 0; i < 40 && !seen.slice(mark).some(r => r.url.includes('/api/owner/session')); i++) await ui.delay(150);
    const recheck = seen.slice(mark).filter(r => r.url.includes('/api/owner/session'));
    assert.ok(recheck.length >= 1, 'the re-check ran');
    assert.ok(recheck.every(r => r.background), JSON.stringify(recheck));
    // RememberMe was asked for; the platform owner still gets a browser-session cookie.
    const cookies = (await b.command('Network.getCookies', { urls: [host.origin + '/'] })).cookies || [];
    const auth = cookies.find(c => c.name === 'safepermit.auth');
    assert.ok(auth, 'signed in');
    assert.equal(auth.session, true, 'no persistent cookie for a platform owner');
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
