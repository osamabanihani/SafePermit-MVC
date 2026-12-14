/* Slice H (docs/ptw-audit/d3/72, section 4.3): the fail-closed application host, tested with a stand-in process on ephemeral ports. No database and no application. Windows only. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), http = require('node:http'), net = require('node:net');
const { startAppHost, listListeners, parseListeners, redact } = require('./helpers/app-host.cjs');
const repo = path.resolve(__dirname, '..'), fake = path.join(__dirname, 'helpers/fake-app-host.cjs');
const SECRET = 'Fake-Secret-Value-9';
const delay = ms => new Promise(r => setTimeout(r, ms));

const freePort = () => new Promise(resolve => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); });
const evidence = () => fs.mkdtempSync(path.join(os.tmpdir(), 'sp-host-test-'));
const records = dir => fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const running = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code !== 'ESRCH'; } };
async function gone(pid) { for (let i = 0; i < 50 && running(pid); i++) await delay(100); return !running(pid); }
const options = (port, mode, dir, extra = {}) => ({ repo, port, evidenceDir: dir, label: 'test', command: process.execPath, args: [fake], env: { ...process.env, FAKE_MODE: mode, FAKE_PASSWORD: SECRET }, attempts: 40, intervalMs: 150, ...extra });

/** A responder owned by the test process, standing for "somebody else". */
async function responder(port, status = 200, address = '127.0.0.1') {
  const seen = [];
  const server = http.createServer((q, s) => { seen.push(q.url); s.writeHead(status, { 'content-type': 'application/json' }); s.end('{"status":"ok"}'); });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, address, resolve); });
  return { seen, server, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) };
}

test('H: the TCP table is read for listeners on every address and an unreadable table is an error', () => {
  const table = '  TCP    0.0.0.0:5301     0.0.0.0:0      LISTENING   4\r\n  TCP    [::1]:5301     [::]:0     ABHÖREN   77\r\n  TCP    127.0.0.1:5301   127.0.0.1:60000   ESTABLISHED   9\r\n  TCP    127.0.0.1:15301   0.0.0.0:0   LISTENING   8\r\n  UDP    0.0.0.0:5301   *:*   3';
  assert.deepEqual(parseListeners(table, 5301), [{ address: '0.0.0.0', pid: 4 }, { address: '[::1]', pid: 77 }]);
  assert.throws(() => parseListeners('', 5301), /could not be read/);
});

test('H: configured secrets, connection passwords and link tokens are removed from kept output', () => {
  const text = redact('a Fake-Secret-Value-9 b Password=abc123xyz; c http://x/reset?token=ZZZ999&id=1', { Some__SigningKey: 'Fake-Secret-Value-9' });
  assert.equal(text, 'a <redacted> b Password=<redacted>; c http://x/reset?token=<redacted>&id=1');
});

test('H: a successful start is the launched process, alone on the port, and stop ends it and frees the port', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  const host = await startAppHost(options(port, 'ok', dir));
  assert.deepEqual((await listListeners(port)).map(l => l.pid), [host.pid]);
  await host.stop(); await host.stop();                                              // stopping twice is harmless
  assert.ok(await gone(host.pid)); assert.deepEqual(await listListeners(port), []);
  const [record] = records(dir);
  assert.deepEqual([record.outcome, record.pid, record.parentPid, record.problems], ['stopped', host.pid, process.pid, []]);
  assert.ok(record.readyAt && record.exit.at);
  const kept = fs.readdirSync(dir).map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  assert.ok(!kept.includes(SECRET), 'no secret in evidence'); assert.match(kept, /secret in output: <redacted>/);
});

for (const [name, status, address] of [['a non-application server (503)', 503, '127.0.0.1'], ['an impostor answering 200 ok', 200, '127.0.0.1'], ['a listener on all addresses', 200, '0.0.0.0'], ['a listener on the IPv6 loopback only', 200, '::1']]) {
  test('H: a port held by ' + name + ' is refused before launch; the owner gets no request and is left running', { timeout: 60000 }, async () => {
    const port = await freePort(), dir = evidence(), other = await responder(port, status, address);
    let spawned = false;
    try {
      await assert.rejects(startAppHost(options(port, 'ok', dir, { onSpawn: () => { spawned = true; } })), error => error.outcome === 'refused-occupied' && error.message.includes(`process ${process.pid}`));
      assert.equal(spawned, false); assert.deepEqual(other.seen, []); assert.ok(other.server.listening);
      assert.deepEqual(records(dir).map(r => [r.outcome, r.launched]), [['refused-occupied', false]]);
    } finally { await other.close(); }
  });
}

test('H: another responder that takes the port after the launch is refused and never asked; only the launched process is ended', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  let other, pid;
  try {
    await assert.rejects(startAppHost(options(port, 'claims', dir, { onSpawn: async child => { pid = child.pid; other = await responder(port); } })), error => error.outcome === 'failed-foreign-listener');
    assert.deepEqual(other.seen, []); assert.ok(other.server.listening); assert.ok(await gone(pid));
    assert.equal(records(dir)[0].ownProcessEnded, true);
  } finally { if (other) await other.close(); }
});

test('H: a listener owned by any other process, including a child of the launched one, is not identity', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  let pid;
  await assert.rejects(startAppHost(options(port, 'delegate', dir, { onSpawn: child => { pid = child.pid; } })), error => error.outcome === 'failed-foreign-listener');
  const inner = Number(/inner (\d+)/.exec(fs.readFileSync(path.join(dir, records(dir)[0].log), 'utf8'))[1]);
  assert.ok(await gone(pid)); assert.ok(await gone(inner), 'the tree of the launched process is cleaned up'); assert.deepEqual(await listListeners(port), []);
});

test('H: a start failure is reported at once with the exit code and redacted diagnostics', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  await assert.rejects(startAppHost(options(port, 'exit', dir, { attempts: 1000 })), error => error.outcome === 'failed-exited' && /Exit code 3/.test(error.message) && /Startup stopped/.test(error.message) && !error.message.includes(SECRET) && !error.message.includes('hunter2secret'));
  const [record] = records(dir);
  assert.deepEqual([record.outcome, record.exit.code, record.aliveAtFailure], ['failed-exited', 3, false]);
  const kept = fs.readFileSync(path.join(dir, record.log), 'utf8');
  assert.ok(!kept.includes(SECRET) && !kept.includes('hunter2secret') && kept.includes('Startup stopped'));
});

for (const [mode, name, extra, outcome] of [
  ['never', 'a process that never listens ends the start with an error and is cleaned up', { attempts: 4 }, 'failed-timeout'],
  ['claims', 'an announcement without a listener is not readiness', { attempts: 4 }, 'failed-timeout'],
  ['db-down', 'an unreachable database is not readiness', { attempts: 6 }, 'failed-timeout'],
  ['other-body', 'a 200 with a body the application does not send is refused', {}, 'failed-unexpected-response'],
]) {
  test('H: ' + name, { timeout: 60000 }, async () => {
    const port = await freePort(), dir = evidence();
    let pid;
    await assert.rejects(startAppHost(options(port, mode, dir, { ...extra, onSpawn: child => { pid = child.pid; } })), error => error.outcome === outcome);
    assert.ok(await gone(pid)); assert.deepEqual(await listListeners(port), []); assert.equal(records(dir)[0].outcome, outcome);
  });
}

test('H: an exit after readiness fails the stop and is recorded', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  const host = await startAppHost(options(port, 'ok', dir));
  const ended = new Promise(r => host.child.once('exit', r));
  await fetch(host.origin + '/die'); await ended;
  await assert.rejects(host.stop(), /exited before it was stopped \(exit code 7/);
  const [record] = records(dir);
  assert.deepEqual([record.outcome, record.exit.code], ['stopped-with-problems', 7]);
});

test('H: a second listener appearing after readiness fails the stop; its owner is left running', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  const host = await startAppHost(options(port, 'ok', dir));
  const other = await responder(port, 200, '::1');
  try {
    await assert.rejects(host.stop(), /no longer owned port/);
    assert.ok(other.server.listening); assert.ok(await gone(host.pid));
  } finally { await other.close(); }
});

test('H: when ownership cannot be determined the start is refused, before or after launch', { timeout: 60000 }, async () => {
  const port = await freePort(), dir = evidence();
  await assert.rejects(startAppHost(options(port, 'ok', dir, { listListeners: async () => { throw Error('no table'); } })), error => error.outcome === 'refused-ownership-unknown');
  let calls = 0, pid;
  await assert.rejects(startAppHost(options(port, 'ok', dir, { listListeners: async () => { if (++calls > 1) throw Error('table lost'); return []; }, onSpawn: child => { pid = child.pid; } })), error => error.outcome === 'failed-ownership-unknown');
  assert.ok(await gone(pid));
});

test('H: every launcher goes through the checked host; none accepts a bare health answer or kills by shell', () => {
  for (const file of ['tests/server/harness.cjs', 'tools/e2e-tasks.cjs', 'tools/e2e-permits.cjs', 'tools/e2e-server-mode.cjs', 'tools/e2e-permits-setup.cjs', 'tools/demo-setup.cjs']) {
    const text = fs.readFileSync(path.join(repo, file), 'utf8');
    assert.match(text, /app-host\.cjs/, file); assert.match(text, /startAppHost\(/, file);
    assert.doesNotMatch(text, /\/healthz'?\)\)?\.ok/, file); assert.doesNotMatch(text, /taskkill/, file);
  }
});
