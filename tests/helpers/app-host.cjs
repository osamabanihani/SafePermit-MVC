/* Fail-closed start and stop of the application host used by the server-browser harness, the E2E tools and the demo setup (design: docs/ptw-audit/d3/72, section 4).
   A host is "ready" only when the process launched here is alive, it alone owns every TCP listener on the port, its own output says it is listening on the expected origin, and the
   two health routes answer exactly as the application does. An HTTP 200 on its own is never identity. Nothing here terminates a process it did not launch.
   Windows only: where port ownership cannot be read, the start is refused. */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net'), crypto = require('node:crypto');
const { spawn, spawnSync, execFile } = require('node:child_process');

const delay = ms => new Promise(r => setTimeout(r, ms));
const system32 = name => path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', name);

/** TCP listeners on the port, on every address, with the owning process id. A listener row is recognised by its empty foreign endpoint, so the localised state column is not read. */
function parseListeners(text, port) {
  const rows = text.split(/\r?\n/).map(line => line.trim().split(/\s+/)).filter(p => p[0] === 'TCP' && p.length >= 5);
  if (!rows.length) throw Error('the TCP table could not be read');
  return rows.filter(p => (p[2] === '0.0.0.0:0' || p[2] === '[::]:0') && p[1].slice(p[1].lastIndexOf(':') + 1) === String(port))
    .map(p => ({ address: p[1].slice(0, p[1].lastIndexOf(':')), pid: Number(p[p.length - 1]) }));
}

function listListeners(port) {
  if (process.platform !== 'win32') return Promise.reject(Error('port ownership can only be verified on Windows'));
  return new Promise((resolve, reject) => execFile(system32('netstat.exe'), ['-ano'], { windowsHide: true, timeout: 15000, maxBuffer: 1 << 24 }, (error, stdout) => {
    if (error) return reject(Error('netstat failed: ' + error.message));
    try { resolve(parseListeners(stdout, port)); } catch (failure) { reject(failure); }
  }));
}

const describe = listeners => listeners.map(l => `${l.address} (process ${l.pid})`).join(', ');

/** Removes configured secrets from host output before it is kept as evidence. */
function redact(text, env = {}) {
  const secrets = Object.entries(env).filter(([key, value]) => /password|secret|signingkey|apikey|api_key|token|connection|clientid/i.test(key) && String(value || '').length >= 6).map(([, value]) => String(value)).sort((a, b) => b.length - a.length);
  for (const secret of secrets) text = text.split(secret).join('<redacted>');
  return text.replace(/\b(password|pwd)\s*=\s*[^;\s"']+/gi, '$1=<redacted>').replace(/([?&](?:token|code|key)=)[^&\s"']+/gi, '$1<redacted>');
}

function evidenceFile({ repo, env, evidenceDir, label, port }) {
  const dir = evidenceDir || (env && env.SP_HOST_EVIDENCE) || process.env.SP_HOST_EVIDENCE || path.join(repo, 'docs/qa/host-evidence');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${label}-${port}-${new Date().toISOString().replace(/[:.]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
  return { json: path.join(dir, name + '.json'), log: path.join(dir, name + '.log') };
}

const defaultLabel = () => path.basename(process.argv[1] || 'host').replace(/[^A-Za-z0-9._-]/g, '_');

class HostError extends Error {
  constructor(outcome, message) { super(message); this.name = 'HostError'; this.outcome = outcome; }
}

/** Why the port cannot be used, or null. Reads the TCP table and also tries to bind it. */
async function occupancy(port, list) {
  const found = await list(port);
  if (found.length) return { listeners: found, reason: `port ${port} is already in use: ${describe(found)}` };
  const bind = await new Promise(resolve => {
    const probe = net.createServer();
    probe.once('error', error => resolve(error.code || error.message));
    probe.listen({ port, host: '127.0.0.1', exclusive: true }, () => probe.close(() => resolve(null)));
  });
  return bind ? { listeners: [], reason: `port ${port} cannot be bound (${bind})` } : null;
}

/** Refuses an occupied port before anything is built, created or launched. The owner is reported and left alone. */
async function preflight({ repo, port, env, evidenceDir, label = defaultLabel(), listListeners: list = listListeners }) {
  let taken;
  try { taken = await occupancy(port, list); }
  catch (error) { taken = { listeners: [], reason: 'port ownership could not be determined: ' + error.message, unknown: true }; }
  if (!taken) return;
  const outcome = taken.unknown ? 'refused-ownership-unknown' : 'refused-occupied';
  const files = evidenceFile({ repo, env, evidenceDir, label, port });
  fs.writeFileSync(files.json, JSON.stringify({ label, port, parentPid: process.pid, at: new Date().toISOString(), outcome, reason: taken.reason, listeners: taken.listeners, launched: false }, null, 2));
  const failure = new HostError(outcome, `The application host was not started: ${taken.reason}. Evidence: ${files.json}`);
  failure.evidenceFile = files.json;
  throw failure;
}

/**
 * Launches the built application (`dotnet SafePermit.Web.dll`, no shell, so the launched process is the one that listens) and returns only when its identity is established.
 * `attempts` polls of `intervalMs` are the start budget. `command`/`args`/`cwd`, `listListeners` and `onSpawn` exist for the regression tests.
 */
async function startAppHost(options) {
  const { repo, port, env = process.env, evidenceDir, label = defaultLabel(), database = null, attempts = 80, intervalMs = 500, requestTimeoutMs = 10000, listListeners: list = listListeners, onSpawn } = options;
  const origin = `http://127.0.0.1:${port}`;
  const configuration = options.configuration || env.Configuration || 'Debug';
  let { command, args, cwd } = options;
  let binary = null;
  await preflight({ repo, port, env, evidenceDir, label, listListeners: list });
  if (!command) {
    cwd = path.join(repo, 'src/SafePermit.Web');
    const dll = path.join(cwd, 'bin', configuration, 'net10.0', 'SafePermit.Web.dll');
    if (!fs.existsSync(dll)) throw new HostError('failed-missing-binary', `The application host was not started: ${dll} does not exist (build the ${configuration} configuration first).`);
    command = 'dotnet'; args = [dll];
    binary = { configuration, path: path.relative(repo, dll).replace(/\\/g, '/'), sha256: crypto.createHash('sha256').update(fs.readFileSync(dll)).digest('hex') };
  }

  const files = evidenceFile({ repo, env, evidenceDir, label, port });
  const childEnv = { ...env, ASPNETCORE_URLS: origin };
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'safepermit-host-'));   // unredacted output stays in this private folder until the host has ended
  const raw = path.join(scratch, 'output.log');
  const record = { label, port, origin, database, parentPid: process.pid, startedAt: new Date().toISOString(), command: path.basename(command), binary, launched: true, pid: null, outcome: 'starting', exit: null };
  const save = extra => { Object.assign(record, extra); fs.writeFileSync(files.json, JSON.stringify(record, null, 2)); };

  const out = fs.openSync(raw, 'w');
  let child;
  try { child = spawn(command, args, { cwd: cwd || repo, env: childEnv, shell: false, windowsHide: true, stdio: ['ignore', out, out] }); }
  finally { fs.closeSync(out); }
  let ended = null;
  const exited = new Promise(resolve => {
    const done = (code, signal, error) => { if (ended) return; ended = { code, signal, at: new Date().toISOString(), ...(error ? { error } : {}) }; save({ exit: ended }); resolve(); };
    child.once('exit', (code, signal) => done(code, signal));
    child.once('error', error => done(null, null, error.message));
  });
  save({ pid: child.pid || null });

  const output = () => { try { return fs.readFileSync(raw, 'utf8'); } catch (_) { return ''; } };
  let finalized = null;
  const finalize = () => {
    if (finalized !== null) return finalized;
    finalized = redact(output(), childEnv);
    fs.writeFileSync(files.log, finalized);
    if (ended) { try { fs.rmSync(scratch, { recursive: true, force: true }); } catch (_) { /* still held */ } }
    save({ log: path.basename(files.log) });
    return finalized;
  };
  // Only the tree of the process launched here, and only while its handle shows it is still running (its process id cannot have been reused).
  const killOwn = () => { if (!ended && child.pid && child.exitCode === null && child.signalCode === null) spawnSync(system32('taskkill.exe'), ['/F', '/T', '/PID', String(child.pid)], { windowsHide: true }); };
  const awaitExit = async () => { await Promise.race([exited, delay(10000)]); return !!ended; };
  const onParentExit = () => {
    if (ended) return;
    killOwn();
    try { save({ outcome: 'aborted-parent-exit' }); finalize(); } catch (_) { /* leaving */ }
  };
  process.once('exit', onParentExit);

  const fail = async (outcome, reason, listeners) => {
    const aliveAtFailure = !ended;
    killOwn();
    const gone = await awaitExit();
    process.removeListener('exit', onParentExit);
    save({ outcome, reason, aliveAtFailure, ownProcessEnded: gone, ...(listeners ? { listeners } : {}) });
    const tail = finalize().split(/\r?\n/).filter(Boolean).slice(-30).join('\n');
    const failure = new HostError(outcome, `The application host did not start: ${reason}.${ended ? ` Exit code ${ended.code}, signal ${ended.signal}.` : ''}${gone ? '' : ' Its process could not be confirmed as ended.'} Evidence: ${files.json}\n${tail}`);
    failure.evidenceFile = files.json; failure.record = save; failure.pid = child.pid;
    throw failure;
  };

  const announced = new RegExp('Now listening on: ' + origin.replace(/[.]/g, '\\.') + '(?![0-9])');
  const health = async route => {
    const response = await fetch(origin + route, { redirect: 'manual', signal: AbortSignal.timeout(requestTimeoutMs) });
    return { status: response.status, body: await response.text() };
  };
  const owners = async () => {
    try { return await list(port); }
    catch (error) { return fail('failed-ownership-unknown', 'port ownership could not be determined: ' + error.message); }
  };
  const foreign = listeners => listeners.filter(l => l.pid !== child.pid);
  const exclusive = listeners => !foreign(listeners).length && listeners.some(l => l.address === '127.0.0.1');

  if (onSpawn) await onSpawn(child);
  let last = 'nothing observed yet';
  for (let i = 0; i < attempts; i++) {
    if (ended) await fail('failed-exited', 'the process exited while starting');
    const seen = await owners();
    if (ended) await fail('failed-exited', 'the process exited while starting');
    if (foreign(seen).length) await fail('failed-foreign-listener', `another process listens on port ${port}: ${describe(foreign(seen))}`, seen);
    if (!announced.test(output())) last = `the process has not reported listening on ${origin}`;
    else if (!exclusive(seen)) last = 'the process does not own a listener on 127.0.0.1 yet';
    else {
      let answers = null;
      try { answers = [await health('/healthz'), await health('/healthz/db')]; }
      catch (error) { last = 'the health routes did not answer: ' + error.message; }
      if (answers) {
        const wrong = answers.find(a => a.status === 200 && a.body !== '{"status":"ok"}');
        if (wrong) await fail('failed-unexpected-response', 'a health route answered 200 with a body the application does not send');
        if (answers.every(a => a.status === 200)) {
          const after = await owners();
          if (ended) await fail('failed-exited', 'the process exited while its identity was being checked');
          if (!exclusive(after)) await fail('failed-foreign-listener', `port ownership changed during the check: ${describe(after) || 'no listener'}`, after);
          save({ outcome: 'ready', readyAt: new Date().toISOString(), listeners: after });
          break;
        }
        last = 'health status ' + answers.map(a => a.status).join('/');
      }
    }
    if (i === attempts - 1) break;
    await Promise.race([exited, delay(intervalMs)]);
  }
  if (record.outcome !== 'ready') {
    if (ended) await fail('failed-exited', 'the process exited while starting');
    await fail('failed-timeout', `not ready after ${attempts} checks: ${last}`);
  }

  let stopping = null;
  const stop = () => stopping || (stopping = (async () => {
    const problems = [];
    let held = null;
    if (!ended) {
      try { held = await list(port); } catch (error) { problems.push('port ownership could not be determined at stop: ' + error.message); }
    }
    if (ended) problems.push(`the application host exited before it was stopped (exit code ${ended.code}, signal ${ended.signal})`);
    else if (held && !exclusive(held)) problems.push(`the application host no longer owned port ${port} exclusively: ${describe(held) || 'no listener'}`);
    const stopRequestedAt = new Date().toISOString();
    killOwn();
    if (!await awaitExit()) problems.push(`process ${child.pid} could not be confirmed as ended`);
    process.removeListener('exit', onParentExit);
    let after = null;
    for (let i = 0; i < 20; i++) {
      try { after = await list(port); } catch (error) { problems.push('port ownership could not be determined after stop: ' + error.message); break; }
      if (!after.some(l => l.pid === child.pid)) break;
      await delay(200);
    }
    if (after && after.some(l => l.pid === child.pid)) problems.push(`port ${port} is still held by the stopped host`);
    save({ outcome: problems.length ? 'stopped-with-problems' : 'stopped', stopRequestedAt, listenersAtStop: held, listenersAfterStop: after, problems });
    finalize();
    if (problems.length) throw new HostError('stop-failed', `Application host check failed: ${problems.join('; ')}. Evidence: ${files.json}`);
  })());

  /** Synchronous end for signal handlers. */
  const kill = () => {
    const endedBeforeKill = !!ended;
    killOwn();
    if (!stopping) { process.removeListener('exit', onParentExit); try { save({ outcome: endedBeforeKill ? 'host-exited-unexpectedly' : 'aborted' }); finalize(); } catch (_) { /* leaving */ } }
  };

  return { origin, pid: child.pid, child, evidenceFile: files.json, logFile: files.log, record: save, stop, kill };
}

module.exports = { startAppHost, preflight, listListeners, parseListeners, redact, HostError };
