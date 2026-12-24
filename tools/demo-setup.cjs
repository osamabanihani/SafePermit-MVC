/* Release A demo setup (A4): builds a reproducible, synthetic, presenter-run demo database on a LOCAL SQL Server.

   node tools/demo-setup.cjs plan    --server localhost --database SafePermit_Demo_ReleaseA      show exactly what would happen; connects to nothing
   node tools/demo-setup.cjs setup   --server localhost --database SafePermit_Demo_ReleaseA --confirm-create SafePermit_Demo_ReleaseA
   node tools/demo-setup.cjs setup   ... --resume       continue a run of this tool that stopped partway (same server and database)
   node tools/demo-setup.cjs verify  --server localhost --database SafePermit_Demo_ReleaseA      read-only checks of a finished setup
   node tools/demo-setup.cjs accounts --database SafePermit_Demo_ReleaseA [--reveal-passwords]   the demo accounts (passwords only when asked)
   node tools/demo-setup.cjs start   --server localhost --database SafePermit_Demo_ReleaseA [--port 5203]

   Boundaries (enforced in code, see tools/demo-lib/target.cjs): a local instance named explicitly; a database named SafePermit_Demo_<letters/digits> that does not
   exist yet (or that this tool itself left half-built, with --resume); never SafePermit_Dev; the six LEGACY migrations through AddEmailOutbox only (S4/S5 are not
   applied). This tool contains no statement that drops, truncates, deletes or resets anything. Resetting a demo database is a separate operation that needs its
   own explicit approval. All data is synthetic and every record is created through the application's own API.

   Secrets (passwords, the QR signing key) are generated here, kept in a folder under the user profile OUTSIDE the repository and never printed unless asked. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), net = require('node:net'), crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const target = require('./demo-lib/target.cjs');
const { session } = require('./demo-lib/api.cjs');
const seedLib = require('./demo-lib/seed.cjs');
const { startAppHost } = require('../tests/helpers/app-host.cjs');

const repo = path.resolve(__dirname, '..');
const ADMIN = { key: 'admin', name: 'Demo Company Admin', role: 'SYSTEM_ADMIN', label: 'Company Admin' };
const OWNER = { key: 'owner', name: 'Demo Platform Owner', role: 'PLATFORM_OWNER', label: 'Platform Owner' };
const ACCOUNT_KEYS = ['admin', 'owner', 'supervisor', 'safety', 'worker', 'worker2'];
const STEP_NAMES = ['migrate', 'reference-data', 'permit-types', 'first-admin', 'platform-owner', 'seed', 'verify'];

class Refusal extends Error { constructor(code, message) { super(message); this.code = code; } }

// ---------------------------------------------------------------------------------------------------------------- environment of the demo host
const AMBIENT_CONFIG = /^(ConnectionStrings__|Ai__|Payments__|Zoom__|Email__|Qr__|Demo__|Auth__|Security__|DataProtection__|Permits__|PublicBaseUrl$|AllowedHosts$|ASPNETCORE_|DOTNET_ENVIRONMENT$|SAFEPERMIT_)/i;

/** The environment for every process this tool starts. Ambient application settings are removed first so nothing from the caller's shell (or a live key) can leak in, and the
 *  providers that must stay off are set explicitly to off or empty: environment variables outrank user secrets, so a secret stored on this machine cannot switch them on. */
function demoEnvironment({ baseEnv, connection, qrKey, releaseReference, origin, extra = {} }) {
  const env = {};
  for (const [k, v] of Object.entries(baseEnv)) if (!AMBIENT_CONFIG.test(k) && v !== undefined) env[k] = v;
  return {
    ...env,
    ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: origin, ConnectionStrings__SafePermit: connection, SAFEPERMIT_CONNECTION: connection,
    Qr__SigningKey: qrKey, Demo__Enabled: 'true', Demo__ReleaseReference: releaseReference,
    Ai__Enabled: 'false', Ai__Provider: 'disabled',
    Payments__Stripe__SecretKey: '', Payments__Stripe__WebhookSecret: '', Payments__AllowLiveKeys: 'false',
    Zoom__AccountId: '', Zoom__ClientId: '', Zoom__ClientSecret: '',
    Email__Smtp__Host: '', Email__Smtp__Username: '', Email__Smtp__Password: '', Email__FromAddress: '',
    Auth__LoginRateLimitPerMinute: '60',
    ...extra,
  };
}

// ---------------------------------------------------------------------------------------------------------------- real dependencies
function realDeps() {
  const exec = (cmd, args, { env, input, cwd = repo } = {}) => {
    const r = spawnSync(cmd, args, { cwd, env, input, encoding: 'utf8', windowsHide: true });
    return { status: r.status === null ? 1 : r.status, stdout: r.stdout || '', stderr: r.stderr || '' };
  };
  return {
    repo, exec, env: process.env, platform: process.platform,
    hostname: () => os.hostname(),
    now: () => Date.now(),
    home: () => process.env.SAFEPERMIT_DEMO_HOME || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'SafePermit', 'demo'),
    secret: bytes => crypto.randomBytes(bytes).toString('base64url').replace(/[-_]/g, 'x'),
    out: line => process.stdout.write(line + '\n'), err: line => process.stderr.write(line + '\n'),
    probe(mode, server, database) {
      const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'demo-lib', 'probe.ps1'), '-Server', server, '-Mode', mode];
      if (database) args.push('-Database', database);
      const r = exec('powershell', args);
      if (r.status !== 0) throw Error(`SQL probe (${mode}) failed: ${(r.stderr || r.stdout).trim().split('\n')[0]}`);
      return JSON.parse(r.stdout.trim());
    },
    // The seeding requests carry account passwords, so they go only to a host whose identity is established (see tests/helpers/app-host.cjs).
    async startHost({ env, port }) {
      const host = await startAppHost({ repo, port, env, configuration: 'Release', label: 'demo-setup', attempts: 120, intervalMs: 500 });
      return { origin: host.origin, stop: host.stop, child: host.child };
    },
    freePort: () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); s.on('error', reject); }),
    foreground: (cmd, args, { env }) => { const r = spawnSync(cmd, args, { cwd: repo, env, stdio: 'inherit' }); return r.status === null ? 1 : r.status; },
    seedCompany: seedLib.seedCompany,
    fetch: (...a) => fetch(...a),
  };
}

// ---------------------------------------------------------------------------------------------------------------- state and secrets (outside the repository)
function stateFolder(deps, database) {
  const base = path.resolve(deps.home()), root = path.resolve(deps.repo);
  if (base === root || base.startsWith(root + path.sep)) throw new Refusal('STATE_INSIDE_REPOSITORY', `The demo state folder (${base}) must be outside the repository so secrets can never be committed. Set SAFEPERMIT_DEMO_HOME to a folder outside it.`);
  return path.join(base, database);
}
const readJson = file => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
const writeJson = (file, value) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 }); };

// ---------------------------------------------------------------------------------------------------------------- argument handling
function parse(argv) {
  const [command = 'help', ...rest] = argv, options = {}, booleans = new Set(['resume', 'reveal-passwords', 'help']);
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (!a.startsWith('--')) throw new Refusal('USAGE', `Unexpected argument "${a}". Run with "help".`);
    const name = a.slice(2);
    if (booleans.has(name)) options[name] = true;
    else if (['server', 'database', 'confirm-create', 'port', 'release-reference'].includes(name)) { if (i + 1 >= rest.length) throw new Refusal('USAGE', `--${name} needs a value.`); options[name] = rest[++i]; }
    else throw new Refusal('USAGE', `Unknown option --${name}. Run with "help".`);
  }
  return { command, options };
}

function requireTarget(options) {
  const t = target.validateTarget({ server: options.server, database: options.database });
  if (!t.ok) throw new Refusal(t.code, t.message);
  return t;
}

function planLines(t, deps, extra = '') {
  return [
    'SafePermit Release A demo setup - plan (nothing has been connected to or changed)',
    `  Instance          ${t.server}   (local only; it is verified to be this machine before anything is written)`,
    `  New database      ${t.database}   (must not exist; it is created by the migration)`,
    `  Migration target  ${t.migrationTarget}   (the six LEGACY migrations; ${target.EXCLUDED_MIGRATIONS.join(' and ')} are NOT applied)`,
    '  Operations        1 create the database and apply the six migrations     2 seed reference data (roles, permissions)     3 seed the six standard permit types',
    '                    4 create the first Company Admin     5 create the Platform Owner     6 create the demo company, accounts and scenario records through the application API',
    '                    7 verify. All data is synthetic; AI, Stripe, Zoom and email stay off; the bilingual demonstration disclosure is on.',
    '  Never             drop, truncate, delete, reset or overwrite any database. Reset is a separate operation that needs its own approval.',
    `  Secrets folder    ${stateFolder(deps, t.database)}   (outside the repository)`,
    extra,
  ].filter(Boolean);
}

// ---------------------------------------------------------------------------------------------------------------- shared verification
const sixIds = ids => `${ids.length} migration(s): ${ids.join(', ')}`;

async function verifyDemo({ deps, t, folder, creds, state, log }) {
  const problems = [], report = {};
  const probe = (mode, db) => deps.probe(mode, t.server, db);
  const exists = probe('Exists', t.database).exists;
  if (!exists) throw new Refusal('DATABASE_MISSING', `${t.database} does not exist.`);
  const history = probe('History', t.database).history;
  report.migrationHistory = history;
  if (!target.isApprovedDemoHistory(history, t.database)) problems.push(`Migration history is not exactly the six Release A migrations: ${sixIds(history)}`);
  const c = probe('Counts', t.database); report.counts = c.counts; report.permitsByStatus = c.permitsByStatus;
  const e = seedLib.EXPECTED;
  for (const k of ['users', 'tasks', 'permits', 'sites']) if (c.counts[k] !== e[k]) problems.push(`${k}: expected ${e[k]}, found ${c.counts[k]}`);
  if (c.counts.areas !== e.areas) problems.push(`areas: expected ${e.areas}, found ${c.counts.areas}`);
  for (const [s, n] of Object.entries(e.permitsByStatus)) if ((c.permitsByStatus[s] || 0) !== n) problems.push(`permits ${s}: expected ${n}, found ${c.permitsByStatus[s] || 0}${(c.permitsByStatus.EXPIRED ? ' (some scenario permits have expired; set up a new database for the next demonstration)' : '')}`);

  const env = demoEnvironment({ baseEnv: deps.env, connection: t.connection, qrKey: creds.qrSigningKey, releaseReference: creds.releaseReference, origin: 'http://127.0.0.1:0' });
  const check = deps.exec('dotnet', [path.join(deps.repo, 'src', 'SafePermit.Web', 'bin', 'Release', 'net10.0', 'SafePermit.Web.dll'), '--check-config'], { env, cwd: path.join(deps.repo, 'src', 'SafePermit.Web') });
  const text = check.stdout + check.stderr;
  const config = { checkConfigExit: check.status, failures: (text.match(/^\[FAIL\].*$/gm) || []), emailOff: /Email: Not configured/.test(text), stripeOff: /Payments:Stripe: Not configured/.test(text), zoomOff: /Zoom: Not configured/.test(text), qrKeySet: !/Qr:SigningKey: Not set/.test(text) };
  if (check.status !== 0 || config.failures.length) problems.push('--check-config reported errors: ' + config.failures.join(' | '));
  for (const [flag, label] of [['emailOff', 'email'], ['stripeOff', 'Stripe'], ['zoomOff', 'Zoom']]) if (!config[flag]) problems.push(`${label} is not reported as switched off by --check-config`);
  if (!config.qrKeySet) problems.push('The QR signing key is not set');

  const port = await deps.freePort();
  const host = await deps.startHost({ env: demoEnvironment({ baseEnv: deps.env, connection: t.connection, qrKey: creds.qrSigningKey, releaseReference: creds.releaseReference, origin: 'x' }), port });
  try {
    const html = await (await deps.fetch(host.origin + '/')).text();
    report.disclosureOnPublicPage = html.includes('data-sp-demo-disclosure');
    if (!report.disclosureOnPublicPage) problems.push('The demonstration disclosure is missing from the public home page');
    const sessions = {};
    for (const key of ACCOUNT_KEYS) {
      try { const s = session(host.origin, deps.fetch); await s.call('POST', '/api/auth/login', { email: creds.accounts[key].email, password: creds.accounts[key].password }); sessions[key] = s; }
      catch (error) { problems.push(`${key} cannot sign in: ${error.message.split(' -> ')[1] || error.message}`); }
    }
    report.accountsSignIn = Object.keys(sessions).length === ACCOUNT_KEYS.length;
    if (sessions.admin) { const ai = await sessions.admin.get('/api/ai/status'); report.aiEnabled = ai.enabled; if (ai.enabled !== false) problems.push('AI is enabled; it must be off'); }
    const s07 = state.seed && state.seed.scenarios && state.seed.scenarios.S07;
    if (s07 && s07.permitId && sessions.worker) {
      const qr = await sessions.worker.get(`/api/permits/${s07.permitId}/qr`);
      const token = new URL(qr.url).searchParams.get('t');
      const answer = await (await deps.fetch(host.origin + '/api/verify/permit?t=' + encodeURIComponent(token))).json();
      report.qrVerification = { status: answer.status, authorized: answer.authorized };
      if (answer.status !== 'ACTIVE' || answer.authorized !== true) problems.push('Signed QR verification of the Active scenario permit did not return Active and authorized');
    }
  } finally { await host.stop(); }
  report.config = { demoDisclosure: 'on (Demo:Enabled=true)', releaseReference: creds.releaseReference, ai: 'off', stripe: 'not configured', zoom: 'not configured', email: 'not configured', qrSigningKey: 'configured (value not shown)', checkConfig: config };
  log(problems.length ? 'verification FAILED' : 'verification passed');
  return { ok: problems.length === 0, problems, report };
}

// ---------------------------------------------------------------------------------------------------------------- commands
async function runSetup({ options, deps }) {
  const t = requireTarget(options), log = line => deps.out('  ' + line);
  const folder = stateFolder(deps, t.database), stateFile = path.join(folder, 'state.json'), credFile = path.join(folder, 'credentials.json');
  deps.out(planLines(t, deps).join('\n'));
  if (options['confirm-create'] !== t.database) throw new Refusal('NOT_CONFIRMED', `Not confirmed. To proceed, repeat the command with --confirm-create ${t.database} (the exact database name) after the plan above has been approved.`);

  // The server must really be this machine, not an alias or a tunnel. Read-only.
  const inst = deps.probe('Instance', t.server);
  if (String(inst.machine || '').toLowerCase() !== deps.hostname().toLowerCase()) throw new Refusal('SERVER_NOT_LOCAL', `The instance reports machine "${inst.machine}", which is not this computer ("${deps.hostname()}"). Remote servers are refused.`);
  const existing = deps.probe('Exists', t.server, t.database).exists;
  const prior = readJson(stateFile);
  if (existing && !prior) throw new Refusal('DATABASE_EXISTS', `${t.database} already exists and was not created by this tool. It is never modified. Choose a new, unused demo database name.`);
  if (prior && prior.complete) throw new Refusal('ALREADY_COMPLETE', `${t.database} was already set up. Use "verify" to check it, or choose a new database name for another demo.`);
  if (existing && prior && !options.resume) throw new Refusal('PARTIAL_RUN_EXISTS', `${t.database} was left by an earlier run that did not finish (${prior.failed ? 'stopped at "' + prior.failed.step + '"' : 'not complete'}). Add --resume to continue it, or choose a new database name. Dropping it is a separate operation that needs its own approval.`);
  if (!existing && prior) throw new Refusal('STALE_STATE', `A state folder for ${t.database} exists (${folder}) but the database does not. Choose a new database name, or move that folder aside first.`);
  if (options.resume && !prior) throw new Refusal('NOTHING_TO_RESUME', `--resume needs an earlier run of this tool for ${t.database}; none was found.`);
  if (prior && (prior.server !== t.server || prior.database !== t.database)) throw new Refusal('STATE_MISMATCH', 'The saved state belongs to a different server or database.');

  const state = prior || { server: t.server, database: t.database, startedAt: new Date(deps.now()).toISOString(), steps: {}, seed: null };
  const creds = readJson(credFile) || (() => {
    const accounts = {};
    for (const key of ACCOUNT_KEYS) { const who = { admin: ADMIN, owner: OWNER }[key] || seedLib.PEOPLE.find(p => p.key === key); accounts[key] = { email: seedLib.emailFor(key), password: 'Dm' + deps.secret(15) + '7', role: who.role, label: who.label, name: who.name }; }
    return { server: t.server, database: t.database, releaseReference: options['release-reference'] || ('release-a-' + t.database.slice(target.DATABASE_PREFIX.length).toLowerCase()), qrSigningKey: deps.secret(36), accounts };
  })();
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(creds.releaseReference)) throw new Refusal('USAGE', 'The release reference may use letters, digits, dot, dash and underscore (1-64 characters).');
  const save = () => writeJson(stateFile, state);
  writeJson(credFile, creds); save(); // secrets are on disk before anything is created with them

  const port = await deps.freePort(), origin = `http://127.0.0.1:${port}`;
  const env = demoEnvironment({ baseEnv: deps.env, connection: t.connection, qrKey: creds.qrSigningKey, releaseReference: creds.releaseReference, origin });
  const must = (label, r) => { if (r.status !== 0) throw Error(`${label} failed (exit ${r.status}): ${(r.stderr || r.stdout).trim().split('\n').slice(-3).join(' | ').slice(0, 400)}`); };
  const installer = (flag, extra = {}, input) => deps.exec('dotnet', ['run', '-c', 'Release', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web', '--', flag], { env: { ...env, ...extra }, input });

  let current = 'build';
  try {
    deps.out('\nBuilding (Release) and restoring local tools');
    must('dotnet tool restore', deps.exec('dotnet', ['tool', 'restore'], { env }));
    must('dotnet build', deps.exec('dotnet', ['build', 'src/SafePermit.Web', '-c', 'Release', '-nologo', '-v', 'q'], { env }));

    const step = async (name, fn) => {
      current = name;
      if (state.steps[name]) { log(`${name}: already done`); return; }
      deps.out(`\nStep ${name}`); await fn(); state.steps[name] = new Date(deps.now()).toISOString(); delete state.failed; save();
    };
    await step('migrate', async () => {
      if (existing) { const h = deps.probe('History', t.server, t.database).history; if (!h.every((id, i) => id === target.RELEASE_A_MIGRATIONS[i])) throw Error('The database has a migration history that is not a prefix of the six Release A migrations: ' + sixIds(h)); }
      must('dotnet ef database update ' + target.MIGRATION_TARGET, deps.exec('dotnet', ['tool', 'run', 'dotnet-ef', 'database', 'update', target.MIGRATION_TARGET, '--project', 'src/SafePermit.Data', '--no-build', '--configuration', 'Release'], { env }));
      const history = deps.probe('History', t.server, t.database).history;
      if (!target.isReleaseAHistory(history)) throw Error('After migrating, the history is not exactly the six Release A migrations: ' + sixIds(history));
      log(sixIds(history));
    });
    await step('reference-data', async () => must('seed reference data', installer('--seed-reference-data')));
    await step('permit-types', async () => must('seed standard permit types', installer('--seed-standard-permit-types')));
    await step('first-admin', async () => must('create first admin', installer('--create-first-admin', { SAFEPERMIT_FIRST_ADMIN_PASSWORD: creds.accounts.admin.password }, creds.accounts.admin.email + '\n' + ADMIN.name + '\n')));
    await step('platform-owner', async () => must('create platform owner', installer('--create-platform-owner', { SAFEPERMIT_PLATFORM_OWNER_PASSWORD: creds.accounts.owner.password }, creds.accounts.owner.email + '\n' + OWNER.name + '\n')));
    await step('seed', async () => {
      const host = await deps.startHost({ env, port });
      try {
        const passwords = Object.fromEntries(seedLib.PEOPLE.map(p => [p.key, creds.accounts[p.key].password]));
        await deps.seedCompany({ origin: host.origin, admin: creds.accounts.admin, passwords, state, save, log, clock: deps.now });
      } finally { await host.stop(); }
    });
    await step('verify', async () => {
      const v = await verifyDemo({ deps, t, folder, creds, state, log });
      if (!v.ok) throw Error('Verification failed: ' + v.problems.join('; '));
      state.report = v.report;
    });
    state.complete = true; state.finishedAt = new Date(deps.now()).toISOString(); save();
    writeJson(path.join(folder, 'report.json'), publicReport(t, creds, state));
    printReport(deps, t, creds, state, folder);
    return 0;
  } catch (error) {
    state.failed = { step: current, message: String(error.message || error).slice(0, 600), at: new Date(deps.now()).toISOString() }; save();
    deps.err(`\nSetup STOPPED at step "${current}": ${state.failed.message}`);
    deps.err(`${t.database} was left exactly as it is; nothing was dropped or reset. Completed steps: ${Object.keys(state.steps).join(', ') || 'none'}.`);
    deps.err(`To continue this run:  node tools/demo-setup.cjs setup --server ${t.server} --database ${t.database} --confirm-create ${t.database} --resume`);
    deps.err('To start over, use a NEW database name. Removing the partly built database is a separate operation that needs its own explicit approval.');
    return 1;
  }
}

function publicReport(t, creds, state) {
  return {
    instance: t.server, database: t.database, migrationTarget: t.migrationTarget, startedAt: state.startedAt, finishedAt: state.finishedAt,
    migrationHistory: state.report.migrationHistory, counts: state.report.counts, permitsByStatus: state.report.permitsByStatus, config: state.report.config,
    accounts: ACCOUNT_KEYS.map(k => ({ key: k, email: creds.accounts[k].email, role: creds.accounts[k].role, label: creds.accounts[k].label })),
    scenarios: seedLib.SCENARIOS.map(s => ({ id: s.id, title: s.title, permitNumber: (state.seed.scenarios[s.id] || {}).permitNumber || null, walkthrough: s.walkthrough })),
    scenarioWindow: `started ${seedLib.WINDOW.startHoursAgo} hour(s) before setup, ends ${seedLib.WINDOW.endHoursAhead} hours after setup; Approved, Active and Stopped permits expire then`,
  };
}

function printReport(deps, t, creds, state, folder) {
  const r = publicReport(t, creds, state);
  deps.out('\nSetup complete and verified.');
  deps.out(`  Instance / database   ${r.instance} / ${r.database}`);
  deps.out(`  Migration history     ${sixIds(r.migrationHistory)}`);
  deps.out(`  Records               ${JSON.stringify(r.counts)}`);
  deps.out(`  Permits by status     ${JSON.stringify(r.permitsByStatus)}`);
  deps.out(`  Demo configuration    disclosure on (release reference ${creds.releaseReference}); AI off; Stripe, Zoom and email not configured; QR key configured`);
  deps.out(`  Accounts              ${r.accounts.map(a => a.email + ' (' + a.label + ')').join(', ')}`);
  deps.out(`  Passwords and keys    ${path.join(folder, 'credentials.json')}   (outside the repository; not printed)`);
  deps.out(`  Report                ${path.join(folder, 'report.json')}`);
  deps.out(`  ${r.scenarioWindow}`);
  deps.out(`  Start the demo        node tools/demo-setup.cjs start --server ${t.server} --database ${t.database}`);
}

async function runVerify({ options, deps }) {
  const t = requireTarget(options), folder = stateFolder(deps, t.database);
  const creds = readJson(path.join(folder, 'credentials.json')), state = readJson(path.join(folder, 'state.json'));
  if (!creds || !state) throw new Refusal('NOT_A_DEMO_DATABASE', `${t.database} has no state from this tool. Only databases this tool set up can be verified.`);
  const v = await verifyDemo({ deps, t, folder, creds, state, log: line => deps.out('  ' + line) });
  deps.out(JSON.stringify(v.report, null, 2));
  if (!v.ok) { deps.err('Problems:\n  - ' + v.problems.join('\n  - ')); return 1; }
  return 0;
}

async function runAccounts({ options, deps }) {
  const d = target.validateDatabase(options.database); if (!d.ok) throw new Refusal(d.code, d.message);
  const folder = stateFolder(deps, options.database), creds = readJson(path.join(folder, 'credentials.json'));
  if (!creds) throw new Refusal('NOT_A_DEMO_DATABASE', `No credentials were recorded for ${options.database}.`);
  for (const k of ACCOUNT_KEYS) deps.out(`${creds.accounts[k].label.padEnd(26)} ${creds.accounts[k].email}${options['reveal-passwords'] ? '   ' + creds.accounts[k].password : ''}`);
  if (!options['reveal-passwords']) deps.out(`\nPasswords are in ${path.join(folder, 'credentials.json')} (outside the repository), or add --reveal-passwords.`);
  return 0;
}

async function runStart({ options, deps }) {
  const t = requireTarget(options), folder = stateFolder(deps, t.database);
  const creds = readJson(path.join(folder, 'credentials.json')), state = readJson(path.join(folder, 'state.json'));
  if (!creds || !state || !state.complete) throw new Refusal('NOT_READY', `${t.database} was not set up completely by this tool. Run "setup" (or "setup --resume") first.`);
  const inst = deps.probe('Instance', t.server);
  if (String(inst.machine || '').toLowerCase() !== deps.hostname().toLowerCase()) throw new Refusal('SERVER_NOT_LOCAL', 'The instance is not this computer.');
  if (!deps.probe('Exists', t.server, t.database).exists) throw new Refusal('DATABASE_MISSING', `${t.database} does not exist.`);
  const port = Number(options.port || 5203);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Refusal('USAGE', '--port must be a number from 1024 to 65535.');
  const origin = `http://localhost:${port}`;
  const env = demoEnvironment({ baseEnv: deps.env, connection: t.connection, qrKey: creds.qrSigningKey, releaseReference: creds.releaseReference, origin });
  deps.out(`Starting the demo on ${origin}  (Ctrl+C to stop). Accounts: node tools/demo-setup.cjs accounts --database ${t.database}`);
  return deps.foreground('dotnet', ['run', '-c', 'Release', '--no-build', '--no-launch-profile', '--project', 'src/SafePermit.Web'], { env });
}

const USAGE = [
  'SafePermit Release A demo setup (A4)',
  '  node tools/demo-setup.cjs plan     --server <local instance> --database SafePermit_Demo_<Name>      show the exact operation; connects to nothing',
  '  node tools/demo-setup.cjs setup    --server ... --database ... --confirm-create <the same database name> [--release-reference <id>] [--resume]',
  '  node tools/demo-setup.cjs verify   --server ... --database ...                                        read-only checks of a finished setup',
  '  node tools/demo-setup.cjs accounts --database ... [--reveal-passwords]',
  '  node tools/demo-setup.cjs start    --server ... --database ... [--port 5203]',
  'Local instance forms: localhost, ., (local), 127.0.0.1, optionally \\INSTANCE; or (localdb)\\INSTANCE. Exit codes: 0 done, 1 stopped partway, 2 refused. See README.md ("Demo setup").',
].join('\n');

async function main(argv, deps = realDeps()) {
  try {
    const { command, options } = parse(argv);
    if (command === 'help' || options.help) { deps.out(USAGE); return 0; }
    if (command === 'plan') { const t = requireTarget(options); deps.out(planLines(t, deps, `  To run it:         node tools/demo-setup.cjs setup --server ${t.server} --database ${t.database} --confirm-create ${t.database}`).join('\n')); return 0; }
    if (command === 'setup') return await runSetup({ options, deps });
    if (command === 'verify') return await runVerify({ options, deps });
    if (command === 'accounts') return await runAccounts({ options, deps });
    if (command === 'start') return await runStart({ options, deps });
    throw new Refusal('USAGE', `Unknown command "${command}". Run with "help".`);
  } catch (error) {
    if (error instanceof Refusal) { deps.err(`Refused (${error.code}): ${error.message}`); return 2; }
    deps.err('Error: ' + (error && error.message || error)); return 1;
  }
}

module.exports = { main, parse, demoEnvironment, planLines, stateFolder, realDeps, STEP_NAMES, AMBIENT_CONFIG, ACCOUNT_KEYS };
if (require.main === module) main(process.argv.slice(2)).then(code => { process.exitCode = code; });
