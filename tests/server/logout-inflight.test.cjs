/* Regression for the intermittent first-login failure (register item T1): a request still in flight when the user signs out must not bring the session back.
   Before the fix every authenticated response carried a fresh session cookie (the stamp validator renews on each check), so a response finishing after the logout
   response restored the cookie and /api/auth/me answered 200 after sign-out. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('signing out while other requests are in flight leaves the session closed', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5396 }), { b, people } = ui;
  try {
    const outcomes = [];
    for (let round = 0; round < 8; round++) {
      await b.signIn(people.worker); await b.goto('/worker/dashboard/');
      await b.until(() => !!document.querySelector('.sp-session-account'), 'worker workspace');
      outcomes.push(await b.eval(async () => {
        const token = (await (await fetch('/api/auth/csrf')).json()).token;
        const pending = [];
        for (let n = 0; n < 6; n++) pending.push(fetch('/api/permits').then(response => response.status));
        pending.push(fetch('/api/auth/me').then(response => response.status));
        const logout = await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-TOKEN': token } });
        const inFlight = await Promise.all(pending);
        return { logout: logout.status, inFlight, me: (await fetch('/api/auth/me')).status };
      }));
    }
    for (const outcome of outcomes) { assert.equal(outcome.logout, 204); assert.equal(outcome.me, 401, JSON.stringify(outcome)); }
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
