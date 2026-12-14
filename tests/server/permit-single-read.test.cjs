/* Gap register G07-a (part): reading ONE permit must not download the whole permit list. getPermit used to run a full list refresh on every call.
   It must read just that permit, still return the server's current state, keep the shared in-memory copy in step for that permit, and fall back to the full read only for a
   permit the page does not know yet. Synthetic harness data only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('G07-a: getPermit reads one permit, stays current, and never repeats the list download', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5385 }), { b, people, sessions } = ui;
  try {
    const { permit } = await ui.permit('PENDING_SUPERVISOR_REVIEW');
    await ui.permit('DRAFT');
    await b.signIn(people.worker); await b.goto('/worker/permits/');
    await b.until(() => !!window.SafePermitData && !!window.SafePermitData.repository && window.SafePermitData.readPermits().length === 2, 'two permits loaded');
    await b.eval(() => {
      const original = window.fetch; window.__reads = { list: 0, detail: 0 };
      window.fetch = (...args) => {
        const path = new URL(String((args[0] && args[0].url) || args[0]), location.href).pathname;
        if (path === '/api/permits') window.__reads.list += 1; else if (/^\/api\/permits\/[^/]+$/.test(path)) window.__reads.detail += 1;
        return original(...args);
      };
    });
    const number = permit.permitNumber;
    const first = await b.eval(async n => (await window.SafePermitData.repository.getPermit(n)).status, number);
    assert.equal(first, 'Pending Supervisor Review');

    // The supervisor decides on the server; the next single read must show it, in the returned record and in the shared copy.
    await sessions.supervisor.call('POST', `/api/permits/${permit.id}/decision`, { decision: 'approve', comment: 'Synthetic single-read check' });
    const after = await b.eval(async n => ({ returned: (await window.SafePermitData.repository.getPermit(n)).status, copy: window.SafePermitData.readPermits().find(p => p.id === n).status, count: window.SafePermitData.readPermits().length }), number);
    assert.equal(after.returned, 'Pending Safety Review');
    assert.equal(after.copy, 'Pending Safety Review', 'the shared copy is updated for that permit');
    assert.equal(after.count, 2, 'the other permits stay in the copy');

    const reads = await b.eval(() => window.__reads);
    assert.equal(reads.list, 0, 'no full list download for a known permit');
    assert.equal(reads.detail, 2, 'one detail read per getPermit call');

    // A permit the page has never seen still works through the full read (the previous behavior).
    const unknown = await b.eval(async () => (await window.SafePermitData.repository.getPermit('PTW-DOES-NOT-EXIST')));
    assert.equal(unknown, null);
    assert.equal((await b.eval(() => window.__reads)).list, 1, 'an unknown id falls back to one list read');
  } finally { await ui.stop(); }
});

test('G07-a: an older single-permit response never overwrites a newer one', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5386 }), { b, people, sessions } = ui;
  try {
    const { permit } = await ui.permit('PENDING_SUPERVISOR_REVIEW');
    await b.signIn(people.worker); await b.goto('/worker/permits/');
    await b.until(() => !!window.SafePermitData && !!window.SafePermitData.repository && window.SafePermitData.readPermits().length === 1, 'permit loaded');
    // The first detail request is answered only after 2 s, though the server has already read the OLD state.
    await b.eval(() => {
      const original = window.fetch; let seen = 0;
      window.fetch = async (...args) => {
        const path = new URL(String((args[0] && args[0].url) || args[0]), location.href).pathname;
        const response = await original(...args);
        if (/^\/api\/permits\/[^/]+$/.test(path) && ++seen === 1) await new Promise(resolve => setTimeout(resolve, 2000));
        return response;
      };
    });
    const number = permit.permitNumber;
    await b.eval(n => { window.__a = window.SafePermitData.repository.getPermit(n).then(p => p.status); }, number);
    await ui.delay(500);
    await sessions.supervisor.call('POST', `/api/permits/${permit.id}/decision`, { decision: 'approve', comment: 'Synthetic ordering check' });
    await b.eval(n => { window.__b = window.SafePermitData.repository.getPermit(n).then(p => p.status); }, number);
    const [a, bStatus] = await b.eval(async () => [await window.__a, await window.__b]);
    const copy = await b.eval(n => window.SafePermitData.readPermits().find(p => p.id === n).status, number);
    assert.equal(bStatus, 'Pending Safety Review');
    assert.equal(copy, 'Pending Safety Review', 'the older response did not overwrite the newer record');
    assert.equal(a, 'Pending Safety Review', 'the older caller receives the newest state');
  } finally { await ui.stop(); }
});
