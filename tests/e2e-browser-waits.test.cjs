const test = require('node:test'), assert = require('node:assert/strict');
const { browserWaits } = require('../tools/e2e-browser-waits.cjs');

test('E2E navigation uses real document readiness and refuses external or credential-bearing targets', async () => {
  const routes = [], waits = browserWaits({ goto: async route => routes.push(route) }, 'http://127.0.0.1:5292');
  await waits.go('/worker/tasks/?view=returned');
  assert.deepEqual(routes, ['http://127.0.0.1:5292/worker/tasks/?view=returned']);
  for (const route of ['https://example.test/', 'http://user:secret@127.0.0.1:5292/', 'http://127.0.0.1:5293/']) assert.throws(() => waits.go(route), /local test host/);
  assert.equal(routes.length, 1);
  assert.throws(() => browserWaits({}, 'https://example.test/'), /must be local/);
});

test('E2E read waits survive known CDP navigation interruptions without repeating an action', async () => {
  for (const message of ['Inspected target navigated or closed', 'Execution context was destroyed', 'Cannot find default execution context']) {
    let calls = 0;
    const waits = browserWaits({ eval: async (predicate, value) => { if (++calls === 1) throw Error(message); return predicate(value); } }, 'http://localhost:5292');
    assert.equal(await waits.until(value => value === 'ready', 'readiness', 'ready'), true);
    assert.equal(calls, 2);
  }
});

test('E2E read waits never swallow application, permission, SQL or timeout errors', async () => {
  for (const error of [new TypeError('broken predicate'), Error('403 Forbidden'), Error('SQL failure'), Error('provider timeout')]) {
    let calls = 0;
    const waits = browserWaits({ eval: async () => { calls++; throw error; } }, 'http://localhost:5292');
    await assert.rejects(waits.until(() => true, 'must fail'), candidate => candidate === error);
    assert.equal(calls, 1);
  }
});
