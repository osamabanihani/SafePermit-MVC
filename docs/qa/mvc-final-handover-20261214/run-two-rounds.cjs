// Diagnostic full run of the seven maintained groups against the independent MVC export.
// The legacy runner stays unchanged. Failures remain visible and no group is retried.
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const { spawn } = require('node:child_process');
const { plan, acquire, revision } = require('../../../tools/test-acceptance.cjs');
const repo = path.resolve(__dirname, '../../..');
const outputArgument = process.argv[2];
if (!outputArgument) throw Error('Supply a new docs/qa/<run> output folder.');
const out = path.resolve(repo, outputArgument);
if (!out.startsWith(path.join(repo, 'docs', 'qa') + path.sep)) throw Error('Output must stay under docs/qa.');

function snapshot() {
  const files = [];
  function walk(folder) {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (['bin', 'obj', '.git', '.vs', '__pycache__', 'node_modules', 'TestResults'].includes(entry.name)) continue;
      const file = path.join(folder, entry.name);
      if (entry.isDirectory()) walk(file);
      else files.push([path.relative(repo, file).replaceAll('\\', '/'), crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')]);
    }
  }
  for (const folder of ['src', 'tests', 'tools']) walk(path.join(repo, folder));
  return { files: files.length, sha256: crypto.createHash('sha256').update(JSON.stringify(files)).digest('hex'), inventory: files };
}

function environment() {
  const env = {};
  const ambient = /^(ConnectionStrings__|Ai__|Payments__|Zoom__|Email__|Qr__|Demo__|Auth__|Security__|DataProtection__|Permits__|PublicBaseUrl$|AllowedHosts$|ASPNETCORE_|DOTNET_ENVIRONMENT$|SAFEPERMIT_)/i;
  for (const [key, value] of Object.entries(process.env)) if (!ambient.test(key)) env[key] = value;
  return { ...env, Configuration: 'Release', SAFEPERMIT_TEST_SERVER: 'localhost', SP_SERVER_TEST_SLOTS: '1',
    Ai__Enabled: 'false', Payments__AllowLiveKeys: 'false', Email__Smtp__Host: '', Zoom__AccountId: '', Zoom__ClientId: '', Zoom__ClientSecret: '' };
}

async function run(step, env) {
  const log = path.join(out, step.id + '.log');
  const fd = fs.openSync(log, 'wx');
  const started = Date.now();
  process.stdout.write('Starting ' + step.id + '\n');
  return new Promise(resolve => {
    const child = spawn(step.executable, step.args, { cwd: repo, shell: false, windowsHide: true,
      stdio: ['ignore', fd, fd], env: { ...env, SP_TRACE_LOADS: path.join(out, step.id + '-loads.jsonl'), SP_HOST_EVIDENCE: path.join(out, step.id + '-hosts') } });
    let completed = false;
    function finish(exitCode, signal, error) {
      if (completed) return;
      completed = true; fs.closeSync(fd);
      const text = fs.readFileSync(log, 'utf8');
      const counts = Object.fromEntries([...text.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\r?$/gm)].map(m => [m[1], Number(m[2])]));
      const dotnet = text.match(/(?:Passed|Failed)!\s*-\s*Failed:\s*(\d+),\s*Passed:\s*(\d+),\s*Skipped:\s*(\d+),\s*Total:\s*(\d+)/);
      if (dotnet) Object.assign(counts, { fail: Number(dotnet[1]), pass: Number(dotnet[2]), skipped: Number(dotnet[3]), tests: Number(dotnet[4]) });
      resolve({ id: step.id, command: [step.executable, ...step.args], startedAt: new Date(started).toISOString(), durationMs: Date.now() - started,
        exitCode, signal, error: error || null, counts, log: path.basename(log), passed: exitCode === 0 && !signal && !error && !counts.fail && !counts.cancelled && !counts.skipped });
    }
    child.once('error', error => finish(null, null, error.message));
    child.once('exit', (code, signal) => finish(code, signal));
  });
}

async function main() {
  const release = acquire(path.join(os.tmpdir(), 'safepermit-qa-acceptance.lock.json'));
  try {
    fs.mkdirSync(out); // A new folder only; preserve all earlier evidence.
    const initial = snapshot();
    const revisionAtStart = revision();
    if (revisionAtStart.sourceChanges.length) throw Error('Commit the reviewed MVC source before the final checkpoint.');
    fs.writeFileSync(path.join(out, 'source-inventory.json'), JSON.stringify(initial, null, 2));
    const startedAt = new Date().toISOString(), results = [], env = environment();
    const steps = plan([1,1]);
    for (const step of steps) {
      const round = step.id.split('-')[0];
      if(step.id.endsWith('-frontend')) step.args=['tools/test-legacy-frontend.cjs','--test-reporter=tap','--test-concurrency=1'];
      if(step.id.endsWith('-backend')) step.args.push('--logger','console;verbosity=minimal','--logger','trx;LogFileName=backend.trx','--results-directory',path.join(out,round+'-backend'),'--settings',path.join(repo,'tests/mvc-coverage.runsettings'),'--collect:XPlat Code Coverage');
      if(step.id.endsWith('-recovery')) step.args.push('--logger','trx;LogFileName=recovery.trx','--results-directory',path.join(out,round+'-recovery'));
    }
    for (const step of steps) {
      const result = await run(step, env);
      results.push(result);
      const current = snapshot();
      fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ startedAt, originalBaseline: 'f80be38', revisionAtStart, revisionAtLastStep: revision(), mode: 'release freeze; two consecutive complete rounds; no automatic retries',
        sourceAtStart: { sha256: initial.sha256, files: initial.files }, sourceAtLastStep: { sha256: current.sha256, files: current.files }, sourceUnchanged: initial.sha256 === current.sha256,
        browserConcurrency: 1, results, allFourteenGroupsCompleted: results.length === 14, allPassedWithoutSkips: results.length === 14 && results.every(r => r.passed) }, null, 2));
      process.stdout.write(`${result.id}: exit ${result.exitCode}, ${(result.durationMs / 1000).toFixed(1)}s; ${JSON.stringify(result.counts)}\n`);
      if (!result.passed) throw Error('Acceptance stopped at the failed group; evidence retained.');
      if (revision().head !== revisionAtStart.head) throw Error('Git revision changed during freeze.');
      if (initial.sha256 !== current.sha256) throw Error('Source changed during the run; evidence retained and remaining groups not started.');
    }
    process.exitCode = results.every(r => r.passed) ? 0 : 1;
  } finally { release(); }
}
main().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
