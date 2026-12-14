/* Gap register S1: the server-mode permit read must not let an OLDER response overwrite a NEWER one.
   Two overlapping refreshes (A starts first and is answered slowly, B starts after the data changed and is answered at once) must leave the newer data in memory. Synthetic harness data only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('S1: an older permit-list response never overwrites a newer one', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5381 }), { b, people } = ui;
  try {
    await ui.permit('DRAFT');
    await b.signIn(people.worker); await b.goto('/worker/permits/');
    await b.until(() => !!window.SafePermitData && !!window.SafePermitData.repository, 'data adapter');
    const base = await b.eval(async () => (await window.SafePermitData.repository.listPermits()).length);
    assert.equal(base, 1, 'one synthetic permit before the change');

    // The first permit-list request is answered only after 2 s, but the server has already read its (old) data.
    await b.eval(() => {
      const original = window.fetch; let seen = 0; window.__announced = 0;
      window.addEventListener('safepermit:permits-updated', () => { window.__announced += 1; });
      window.fetch = async (...args) => {
        const url = String((args[0] && args[0].url) || args[0]).split('?')[0];
        const response = await original(...args);
        if (/\/api\/permits$/.test(url) && ++seen === 1) await new Promise(resolve => setTimeout(resolve, 2000));
        return response;
      };
    });
    await b.eval(() => { window.__a = window.SafePermitData.repository.listPermits().then(list => list.length); });
    await ui.delay(500);
    await ui.permit('DRAFT'); // the data changes on the server while A is still waiting
    await b.eval(() => { window.__b = window.SafePermitData.repository.listPermits().then(list => list.length); });
    const [a, bLength] = await b.eval(async () => [await window.__a, await window.__b]);
    const inMemory = await b.eval(() => window.SafePermitData.readPermits().length);
    assert.equal(bLength, 2, 'the newer refresh sees both permits');
    assert.equal(inMemory, 2, 'the older response did not overwrite the newer list');
    assert.equal(a, 2, 'the older caller is given the newest list, not its own stale answer');
  } finally { await ui.stop(); }
});
