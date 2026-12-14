/* P9-A: bounded, non-overlapping full acceptance; no retries, skips or live providers.
   node tools/test-acceptance.cjs --out docs/qa/p9-a/acceptance --concurrency 1,2
   Existing test harnesses alone own their guarded disposable databases. */
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawn, spawnSync } = require('node:child_process');
const crypto = require('node:crypto');
const repo = path.resolve(__dirname, '..');

function plan(concurrency) {
  return concurrency.flatMap((slots, round) => [
    { id: `r${round + 1}-frontend`, executable: process.execPath, args: ['--test', '--test-reporter=tap', `--test-concurrency=${slots}`, 'tests/*.test.cjs'], slots },
    { id: `r${round + 1}-server-browser`, executable: process.execPath, args: ['--test', '--test-reporter=tap', `--test-concurrency=${slots}`, 'tests/server/*.test.cjs'], slots },
    { id: `r${round + 1}-backend`, executable: 'dotnet', args: ['test', 'tests/SafePermit.Web.Tests', '-c', 'Release', '--no-restore', '--no-build', '-v', 'quiet'], slots: 1 },
    { id: `r${round + 1}-recovery`, executable: 'dotnet', args: ['test', 'tests/SafePermit.Recovery.Tests', '-c', 'Release', '--no-restore', '--no-build', '-v', 'quiet'], slots: 1 },
    ...['tasks', 'permits', 'server-mode'].map(name => ({ id: `r${round + 1}-e2e-${name}`, executable: process.execPath, args: [`tools/e2e-${name}.cjs`], slots: 1 }))
  ]);
}

/** The exact source being run: commit, tracked changes, and uncommitted files in the source folders. Read-only git commands. */
function revision() {
  const git = args => { const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8', windowsHide: true }); if (r.status !== 0) throw Error('Cannot read the revision: git ' + args[0] + ' failed'); return r.stdout; };
  const lines = args => git(args).split(/\r?\n/).filter(Boolean);
  return { head: git(['rev-parse', 'HEAD']).trim(), trackedChanges: lines(['status', '--porcelain', '--untracked-files=no']), sourceChanges: lines(['status', '--porcelain', '--', 'src', 'tests', 'tools']) };
}

// A second runner refuses a live owner. No age-based stealing of a slow test's lock.
function acquire(file) {
  const token = crypto.randomUUID(), owner = { pid: process.pid, token };
  try { fs.writeFileSync(file, JSON.stringify(owner), { flag: 'wx' }); }
  catch (error) { throw Error(`Acceptance lock unavailable (${error.code}). Inspect the owner; never run overlapping acceptance rounds.`); }
  return () => {
    const current = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (current.pid !== owner.pid || current.token !== token) throw Error('Acceptance lock ownership changed; refusing cleanup');
    fs.unlinkSync(file);
  };
}

async function execute(steps, runStep, record) {
  for (const step of steps) {
    const result = await runStep(step);
    record(result);
    if (result.exitCode !== 0 || result.signal) return false;
  }
  return true;
}

async function main() {
  const argv = process.argv.slice(2), value = key => { const i = argv.indexOf(key); return i < 0 ? null : argv[i + 1]; };
  if (argv.some((v, i) => i % 2 === 0 && !['--out', '--concurrency'].includes(v)) || argv.length % 2) throw Error('Use --out <new evidence folder> --concurrency 1,2');
  const slots = (value('--concurrency') || '1,2').split(',').map(Number);
  if (!slots.length || slots.some(n => ![1, 2].includes(n))) throw Error('Supported browser file concurrency: 1 or 2');
  const out = path.resolve(repo, value('--out') || 'docs/qa/p9-a/acceptance');
  if (!out.startsWith(path.join(repo, 'docs', 'qa') + path.sep)) throw Error('Evidence must stay inside docs/qa');
  const release = acquire(path.join(os.tmpdir(), 'safepermit-qa-acceptance.lock.json'));
  try {
    fs.mkdirSync(out); // Refuse reusing an evidence directory or overwriting an earlier run.
    const results = [], startedAt = new Date().toISOString(), revisionAtStart = revision();
    const save = result => {
      results.push(result);
      fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify({ startedAt, revisionAtStart, revisionAtLastStep: revision(), configuration: 'Release', browserConcurrency: slots, automaticRetries: 0, results }, null, 2));
      process.stdout.write(`${result.id}: exit ${result.exitCode}, ${(result.durationMs / 1000).toFixed(1)}s\n`);
    };
    const ok = await execute(plan(slots), step => new Promise((resolve, reject) => {
      const start = Date.now(), log = path.join(out, step.id + '.log'), fd = fs.openSync(log, 'wx');
      process.stdout.write(`Starting ${step.id}\n`);
      const child = spawn(step.executable, step.args, { cwd: repo, shell: false, windowsHide: true, stdio: ['ignore', fd, fd], env: { ...process.env, Configuration: 'Release', SP_SERVER_TEST_SLOTS: String(step.slots), SP_TRACE_LOADS: path.join(out, step.id + '-loads.jsonl'), SP_HOST_EVIDENCE: path.join(out, step.id + '-hosts') } });
      child.once('error', error => { fs.closeSync(fd); reject(error); });
      child.once('exit', (exitCode, signal) => {
        fs.closeSync(fd);
        const text = fs.readFileSync(log, 'utf8');
        const counts = Object.fromEntries([...text.matchAll(/^# (tests|pass|fail|cancelled|skipped|todo) (\d+)\r?$/gm)].map(m => [m[1], Number(m[2])]));
        resolve({ id: step.id, command: [step.executable, ...step.args], startedAt: new Date(start).toISOString(), durationMs: Date.now() - start, exitCode, signal, counts, log: path.basename(log) });
      });
    }), save);
    process.exitCode = ok ? 0 : 1;
  } finally { release(); }
}
if (require.main === module) main().catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
module.exports = { plan, execute, acquire, revision };
