/* Slice H (docs/ptw-audit/d3/72, section 4.3) with the real application on disposable databases: the checked start, a port held by somebody else, a start failure and a premature exit.
   Run with Configuration=Release node --test tests/server/app-host.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http');
const { spawnSync } = require('node:child_process');
const { startHost, session, delay } = require('./harness.cjs');
const { listListeners } = require('../helpers/app-host.cjs');

const ADMIN = { email: 'admin@t.test', password: 'T-Admin-Pass-1' };
const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sp-host-real-'));
const records = dir => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const running = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; } };
/** startHost waits for a server-test slot before it looks at the port. A second start made while this file's host still holds a slot needs one more, or it waits on its own
 *  holder when the run allows one slot (the acceptance runner does). The extra slot is for a start that must be refused: nothing is launched in it. */
async function withOneMoreSlot(action) {
  const before = process.env.SP_SERVER_TEST_SLOTS;
  process.env.SP_SERVER_TEST_SLOTS = String(Number(before || 4) + 1);
  try { return await action(); }
  finally { if (before === undefined) delete process.env.SP_SERVER_TEST_SLOTS; else process.env.SP_SERVER_TEST_SLOTS = before; }
}
/** The harness reads SP_HOST_EVIDENCE from the environment of the host it starts; each case keeps its records apart as well as in the run evidence. */
const keep = dir => { const run = process.env.SP_HOST_EVIDENCE; if (run) { fs.mkdirSync(run, { recursive: true }); for (const f of fs.readdirSync(dir)) fs.copyFileSync(path.join(dir, f), path.join(run, 'case-' + f)); } };

test('H real: the application is identified by its own process and port; another start on the port is refused and leaves it running; stop ends it and drops its database', { timeout: 600000 }, async () => {
  const dir = folder(), env = { SP_HOST_EVIDENCE: dir };
  const host = await startHost({ port: 5420, env });
  try {
    assert.deepEqual((await listListeners(5420)).map(l => l.pid), [host.pid]);
    const ready = records(dir).find(r => r.pid === host.pid);
    assert.deepEqual([ready.outcome, ready.database, ready.parentPid], ['ready', host.database, process.pid]);
    assert.match(ready.binary.sha256, /^[0-9a-f]{64}$/);
    // H-3: another real application on another database cannot take, or be mistaken for, this port. Nothing is created for the refused start and nobody is terminated.
    await withOneMoreSlot(() => assert.rejects(startHost({ port: 5420, env }), error => error.outcome === 'refused-occupied' && error.message.includes('process ' + host.pid)));
    assert.ok(running(host.pid)); await session(host.origin).call('POST', '/api/auth/login', ADMIN);
    assert.equal(records(dir).filter(r => r.launched).length, 1);
  } finally { assert.equal(await host.stop(), true); }
  assert.ok(!running(host.pid)); assert.deepEqual(await listListeners(5420), []);
  const stopped = records(dir).find(r => r.pid === host.pid);
  assert.deepEqual([stopped.outcome, stopped.problems, stopped.databaseDropped], ['stopped', [], true]);
  const kept = fs.readdirSync(dir).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  for (const secret of [ADMIN.password, 'harness-qr-signing-key-0123456789abcdef', 'Integrated Security']) assert.ok(!kept.includes(secret), 'evidence holds no configured secret');
  keep(dir);
});

test('H real: an unrelated responder on the port is refused before anything is built or created, receives no request and is left running', { timeout: 120000 }, async () => {
  const dir = folder(), seen = [];
  const other = http.createServer((q, s) => { seen.push(q.url); s.writeHead(200, { 'content-type': 'application/json' }); s.end('{"status":"ok"}'); });
  await new Promise(r => other.listen(5421, '127.0.0.1', r));
  try {
    await assert.rejects(startHost({ port: 5421, env: { SP_HOST_EVIDENCE: dir } }), error => error.outcome === 'refused-occupied');
    assert.deepEqual(seen, []); assert.ok(other.listening);
    assert.deepEqual(records(dir).map(r => [r.outcome, r.launched, 'database' in r]), [['refused-occupied', false, false]]);
  } finally { other.closeAllConnections(); await new Promise(r => other.close(r)); }
  keep(dir);
});

test('H real: an application that fails to start is reported with its exit and diagnostics, and its own database is dropped', { timeout: 600000 }, async () => {
  const dir = folder();
  // The installer command does not listen, so only the host fails: an endpoint with a scheme Kestrel does not accept.
  await assert.rejects(startHost({ port: 5422, env: { SP_HOST_EVIDENCE: dir, Kestrel__Endpoints__Broken__Url: 'ftp://127.0.0.1:5422' } }), error => error.outcome === 'failed-exited' || error.outcome === 'failed-timeout' || error.outcome === 'failed-foreign-listener');
  const [record] = records(dir);
  assert.equal(record.outcome, 'failed-exited');
  assert.ok(record.exit && record.exit.code !== 0); assert.equal(record.databaseDropped, true);
  assert.ok(fs.readFileSync(path.join(dir, record.log), 'utf8').length > 0, 'start-up diagnostics are kept');
  assert.deepEqual(await listListeners(5422), []);
  keep(dir);
});

test('H real: an application that exits during a test fails the stop; its database is still dropped', { timeout: 600000 }, async () => {
  const dir = folder();
  const host = await startHost({ port: 5423, env: { SP_HOST_EVIDENCE: dir } });
  const ended = new Promise(r => host.child.once('exit', r));
  spawnSync(path.join(process.env.SystemRoot, 'System32', 'taskkill.exe'), ['/F', '/PID', String(host.pid)]);   // the host this test launched
  await ended; await delay(300);
  await assert.rejects(host.stop(), /exited before it was stopped/);
  const record = records(dir)[0];
  assert.deepEqual([record.outcome, record.databaseDropped], ['stopped-with-problems', true]);
  assert.ok(record.exit.at);
  keep(dir);
});
