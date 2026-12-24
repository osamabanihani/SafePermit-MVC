/* A4: the Release A demo setup tool. These checks need no database and no network: target validation, rejected targets, the confirmation gate, the guarantee that nothing
   destructive is ever run, partial failure and resume, the environment given to the demo host, and that secrets never reach the output. The real-database behaviour of the
   seed logic is covered in tests/server/demo-seed.test.cjs against a throwaway database. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const target = require('../tools/demo-lib/target.cjs');
const seed = require('../tools/demo-lib/seed.cjs');
const tool = require('../tools/demo-setup.cjs');
const repo = path.resolve(__dirname, '..');

// ------------------------------------------------------------------------------------------------------------------------------ target validation
test('A4: accepted targets are local instances with a new SafePermit_Demo_ database name', () => {
  for (const server of ['localhost', '.', '(local)', '127.0.0.1', 'LOCALHOST', 'localhost\\SQLEXPRESS', '.\\MSSQL2022', '(local)\\DEV01', '(localdb)\\MSSQLLocalDB'])
    assert.equal(target.validateServer(server).ok, true, server);
  for (const database of ['SafePermit_Demo_ReleaseA', 'SafePermit_Demo_A4a', 'SafePermit_Demo_1', 'SafePermit_Demo_' + 'x'.repeat(24)])
    assert.equal(target.validateDatabase(database).ok, true, database);
  const ok = target.validateTarget({ server: 'localhost', database: 'SafePermit_Demo_ReleaseA' });
  assert.equal(ok.ok, true);
  assert.equal(ok.migrationTarget, 'AddEmailOutbox');
  assert.equal(ok.connection, 'Server=localhost;Database=SafePermit_Demo_ReleaseA;Integrated Security=True;TrustServerCertificate=True');
  assert.doesNotMatch(ok.connection, /password|pwd|user id/i, 'Windows authentication only: the connection string holds no secret');
});

test('A4: rejected targets: SafePermit_Dev, other databases, remote or ambiguous servers, injection, missing values', () => {
  const dev = ['SafePermit_Dev', 'safepermit_dev', 'SAFEPERMIT_DEV', ' SafePermit_Dev'];
  for (const database of dev) { const r = target.validateTarget({ server: 'localhost', database }); assert.equal(r.ok, false, database); assert.equal(r.code, 'DATABASE_IS_DEV', database); }
  const badDatabases = ['master', 'tempdb', 'SafePermit', 'SafePermit_Test_abc', 'SafePermit_T_abc', 'SafePermit_E2E_abc', 'SafePermit_Demo_', 'safepermit_demo_x', 'SafePermit_Demo_x y', 'SafePermit_Demo_x;DROP DATABASE y', 'SafePermit_Demo_[x]', 'SafePermit_Demo_x-y', 'SafePermit_Demo_' + 'x'.repeat(25), 'SafePermit_Demo_x\n', 'SafePermit_Demo_ü', '', '   ', undefined, null, 42];
  for (const database of badDatabases) assert.equal(target.validateTarget({ server: 'localhost', database }).ok, false, JSON.stringify(database));
  const badServers = ['sql01', 'sql01.contoso.com', '10.0.0.5', '192.168.1.20', '0.0.0.0', 'localhost,1433', 'localhost:1433', 'tcp:localhost', 'np:localhost', 'localhost;Database=SafePermit_Dev', 'localhost\\', '(localdb)', '(localdb)\\', 'localhost\\a b', 'myhost\\SQLEXPRESS', '(local', 'localhost.contoso.com', '::1', '[::1]', 'Server=localhost', '', '  ', ' localhost', 'localhost ', undefined, null];
  for (const server of badServers) { const r = target.validateTarget({ server, database: 'SafePermit_Demo_ReleaseA' }); assert.equal(r.ok, false, JSON.stringify(server)); assert.match(r.code, /^SERVER_/); }
  assert.equal(target.validateTarget().ok, false);
  assert.equal(target.validateTarget({}).code, 'SERVER_REQUIRED');
  assert.equal(target.validateTarget({ server: 'localhost' }).code, 'DATABASE_REQUIRED');
});

test('A4: the migration target is the six LEGACY migrations and the repository agrees', () => {
  const dir = path.join(repo, 'src/SafePermit.Data/Migrations');
  const ids = fs.readdirSync(dir).filter(n => /^\d{14}_.+\.cs$/.test(n) && !n.endsWith('.Designer.cs')).map(n => n.replace(/\.cs$/, '')).sort();
  assert.deepEqual(ids.slice(0, 6), [...target.RELEASE_A_MIGRATIONS]);
  assert.equal(target.MIGRATION_TARGET, target.RELEASE_A_MIGRATIONS[5].replace(/^\d+_/, ''));
  assert.deepEqual(ids.slice(6).map(n => n.replace(/^\d+_/, '')), [...target.EXCLUDED_MIGRATIONS], 'the migrations after the target are exactly S4, S5, the durable SIMOPS advisory tables and the structured isolation plan tables with their retention guard, and the session last-activity column (a feature migration the demo never applies)');
  assert.equal(target.isReleaseAHistory([...target.RELEASE_A_MIGRATIONS]), true);
  assert.equal(target.isReleaseAHistory(ids), false, 'a history that includes S4/S5 is not a Release A history');
  assert.equal(target.isReleaseAHistory(target.RELEASE_A_MIGRATIONS.slice(0, 5)), false);
  assert.equal(target.isReleaseAHistory([]), false);
  // The owner-approved extension (2026-12-22) is accepted only for that one database, only whole and in order.
  const demo = 'SafePermit_Demo_MVC20261213', ext = [...target.OWNER_APPROVED_EXTENSIONS[demo]];
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS], demo), true);
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS, ...ext], demo), true);
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS, ...ext], 'SafePermit_Demo_Other'), false, 'another database does not inherit it');
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS, ...ext.slice(0, 3)], demo), false, 'a partial extension is refused');
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS, ...ext.slice().reverse()], demo), false, 'order matters');
  assert.equal(target.isApprovedDemoHistory([...target.RELEASE_A_MIGRATIONS, ...ext, 'x_Unknown'], demo), false);
  assert.equal(target.isReleaseAHistory([...target.RELEASE_A_MIGRATIONS, ...ext]), false, 'setup still ends at exactly six');
});

// ------------------------------------------------------------------------------------------------------------------------------ environment of the demo host
test('A4: the demo host starts with providers off whatever the caller\'s shell contains', () => {
  const hostile = {
    PATH: 'C:\\bin', ConnectionStrings__SafePermit: 'Server=prod;Database=SafePermit_Dev;Integrated Security=True', Ai__Enabled: 'true', Ai__Provider: 'openai', Ai__OpenAI__ApiKey: ['sk', 'live', 'fake'].join('-'),
    Payments__Stripe__SecretKey: ['sk', 'live', 'fake'].join('_'), Payments__AllowLiveKeys: 'true', Zoom__ClientSecret: 'zoom-secret', Email__Smtp__Host: 'smtp.real.example', Email__Smtp__Password: 'smtp-secret',
    Qr__SigningKey: 'ambient-key-ambient-key-ambient-key-1', Demo__Enabled: 'false', Auth__Mode: 'local', Security__CspReportOnly: 'true', PublicBaseUrl: 'https://real.example', ASPNETCORE_ENVIRONMENT: 'Production', SAFEPERMIT_CONNECTION: 'Server=prod;Database=SafePermit_Dev', Unrelated: 'keep',
  };
  const connection = 'Server=localhost;Database=SafePermit_Demo_X;Integrated Security=True;TrustServerCertificate=True';
  const env = tool.demoEnvironment({ baseEnv: hostile, connection, qrKey: 'q'.repeat(40), releaseReference: 'release-a-x', origin: 'http://127.0.0.1:5000' });
  assert.equal(env.PATH, 'C:\\bin'); assert.equal(env.Unrelated, 'keep');
  assert.equal(env.ConnectionStrings__SafePermit, connection); assert.equal(env.SAFEPERMIT_CONNECTION, connection);
  assert.equal(env.ASPNETCORE_ENVIRONMENT, 'Development');
  assert.equal(env.Demo__Enabled, 'true'); assert.equal(env.Demo__ReleaseReference, 'release-a-x');
  assert.equal(env.Ai__Enabled, 'false'); assert.equal(env.Ai__Provider, 'disabled'); assert.equal(env.Ai__OpenAI__ApiKey, undefined);
  for (const key of ['Payments__Stripe__SecretKey', 'Payments__Stripe__WebhookSecret', 'Zoom__AccountId', 'Zoom__ClientId', 'Zoom__ClientSecret', 'Email__Smtp__Host', 'Email__Smtp__Username', 'Email__Smtp__Password', 'Email__FromAddress']) assert.equal(env[key], '', key);
  assert.equal(env.Payments__AllowLiveKeys, 'false');
  assert.equal(env.Qr__SigningKey, 'q'.repeat(40));
  assert.equal(env.Auth__Mode, undefined); assert.equal(env.PublicBaseUrl, undefined); assert.equal(env.Security__CspReportOnly, undefined);
  assert.ok(!JSON.stringify(env).includes('SafePermit_Dev'), 'nothing from the caller\'s environment can point the host at SafePermit_Dev');
  assert.ok(!JSON.stringify(env).match(/sk_live|sk-live|smtp-secret|zoom-secret|smtp\.real/), 'no ambient secret survives');
});

// ------------------------------------------------------------------------------------------------------------------------------ fakes for the setup flow
const SIX = [...target.RELEASE_A_MIGRATIONS];
function fakes(overrides = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-demo-test-'));
  const world = { exists: false, migrated: false, calls: [], probes: [], printed: [], errors: [], stops: 0, seeded: 0, failOn: null, seedFails: false, machine: os.hostname(), afterExec: null, ...overrides };
  let clock = Date.parse('2026-11-20T10:00:00Z');
  const ok = { status: 0, stdout: '', stderr: '' };
  const deps = {
    repo, env: { PATH: 'x', Ai__Enabled: 'true' }, platform: 'win32', home: () => home, hostname: () => os.hostname(), now: () => (clock += 1000),
    secret: bytes => 'S'.repeat(bytes), out: l => world.printed.push(l), err: l => world.errors.push(l),
    exec(cmd, args) {
      world.calls.push([cmd, ...args]);
      const joined = args.join(' ');
      if (world.failOn && joined.includes(world.failOn)) return { status: 1, stdout: '', stderr: 'boom at ' + world.failOn };
      if (joined.includes('database update')) { world.exists = true; world.migrated = true; }
      if (/SafePermit\.Web\.dll/.test(args[0] || '')) return { status: 0, stdout: '[WARN] Email: Not configured: x\n[WARN] Payments:Stripe: Not configured: x\n[WARN] Zoom: Not configured: x\n[PASS] Configuration has no errors.\n', stderr: '' };
      return ok;
    },
    probe(mode, server, database) {
      world.probes.push([mode, server, database]);
      if (mode === 'Instance') return { machine: world.machine, instance: null, version: '16.0' };
      if (mode === 'Exists') return { exists: world.exists };
      if (mode === 'History') return { history: world.migrated ? SIX : [] };
      return { counts: { users: 6, roles: 6, sites: 1, areas: 12, permitTypes: 6, tasks: 10, permits: 8, stopWorkCases: 1, auditEntries: 99, notifications: 9 }, permitsByStatus: seed.EXPECTED.permitsByStatus };
    },
    freePort: async () => 5999,
    async startHost() { return { origin: 'http://127.0.0.1:5999', stop() { world.stops++; } }; },
    async seedCompany({ state, save }) {
      world.seeded++;
      if (world.seedFails) throw Error('seed exploded');
      state.seed = { scenarios: { S07: { permitId: 'p7', permitNumber: 'PTW-0007' } } }; save();
    },
    foreground: () => 0,
    async fetch(url, init = {}) {
      const u = String(url), res = (status, body, text) => ({ status, headers: { getSetCookie: () => [] }, json: async () => body, text: async () => text ?? JSON.stringify(body) });
      if (u.endsWith('/api/auth/csrf')) return res(200, { token: 't' });
      if (u.endsWith('/api/auth/login')) return res(200, { ok: true });
      if (u.endsWith('/api/ai/status')) return res(200, { enabled: false });
      if (/\/api\/permits\/p7\/qr$/.test(u)) return res(200, { url: 'http://x/permit-verify/?t=abc.def' });
      if (u.includes('/api/verify/permit')) return res(200, { status: 'ACTIVE', authorized: true });
      if (u.endsWith('/')) return res(200, null, '<html><body><aside data-sp-demo-disclosure></aside></body></html>');
      return res(404, { code: 'NOT_FOUND' });
    },
  };
  return { deps, world, home };
}
const args = (...extra) => ['setup', '--server', 'localhost', '--database', 'SafePermit_Demo_Test1', ...extra];
const confirmed = (...extra) => args('--confirm-create', 'SafePermit_Demo_Test1', ...extra);
const destructive = calls => calls.filter(c => /\bdrop\b|truncate|delete|--force|\breset\b/i.test(c.join(' ')));

test('A4: setup without the exact confirmation connects to nothing and runs nothing', async () => {
  for (const extra of [[], ['--confirm-create', 'SafePermit_Demo_Other'], ['--confirm-create', 'safepermit_demo_test1']]) {
    const { deps, world, home } = fakes();
    assert.equal(await tool.main(args(...extra), deps), 2);
    assert.deepEqual(world.probes, [], 'no connection was attempted'); assert.deepEqual(world.calls, [], 'no command was run');
    assert.match(world.errors.join('\n'), /NOT_CONFIRMED/);
    assert.deepEqual(fs.readdirSync(home), [], 'nothing was written');
  }
});

test('A4: rejected targets never reach a connection or a command', async () => {
  for (const argv of [['--server', 'localhost', '--database', 'SafePermit_Dev', '--confirm-create', 'SafePermit_Dev'], ['--server', 'prod-sql', '--database', 'SafePermit_Demo_Test1', '--confirm-create', 'SafePermit_Demo_Test1'], ['--server', 'localhost,1433', '--database', 'SafePermit_Demo_Test1', '--confirm-create', 'SafePermit_Demo_Test1'], ['--server', 'localhost', '--database', 'master', '--confirm-create', 'master']]) {
    const { deps, world } = fakes();
    assert.equal(await tool.main(['setup', ...argv], deps), 2, argv.join(' '));
    assert.deepEqual(world.probes, []); assert.deepEqual(world.calls, []);
  }
});

test('A4: an instance that is not this computer is refused after a read-only check, before anything is created', async () => {
  const { deps, world, home } = fakes({ machine: 'SOME-OTHER-HOST' });
  assert.equal(await tool.main(confirmed(), deps), 2);
  assert.match(world.errors.join('\n'), /SERVER_NOT_LOCAL/);
  assert.deepEqual(world.probes.map(p => p[0]), ['Instance']);
  assert.deepEqual(world.calls, []); assert.deepEqual(fs.readdirSync(home), []);
});

test('A4: an existing database that this tool did not create is refused and left alone', async () => {
  const { deps, world, home } = fakes({ exists: true });
  assert.equal(await tool.main(confirmed(), deps), 2);
  assert.match(world.errors.join('\n'), /DATABASE_EXISTS/);
  assert.deepEqual(world.calls, [], 'no command (no migration, no seeding) was run');
  assert.deepEqual(fs.readdirSync(home), [], 'nothing was written');
  const again = fakes({ exists: true }); // --resume does not unlock a database this tool never created
  assert.equal(await tool.main(confirmed('--resume'), again.deps), 2);
  assert.match(again.world.errors.join('\n'), /DATABASE_EXISTS/); assert.deepEqual(again.world.calls, []);
  const none = fakes(); // and --resume with no earlier run at all has nothing to continue
  assert.equal(await tool.main(confirmed('--resume'), none.deps), 2);
  assert.match(none.world.errors.join('\n'), /NOTHING_TO_RESUME/); assert.deepEqual(none.world.calls, []);
});

test('A4: a state folder for a database that no longer exists is refused, and a fresh run on a new name is not', async () => {
  const { deps, world, home } = fakes();
  fs.mkdirSync(path.join(home, 'SafePermit_Demo_Test1'), { recursive: true });
  fs.writeFileSync(path.join(home, 'SafePermit_Demo_Test1', 'state.json'), JSON.stringify({ server: 'localhost', database: 'SafePermit_Demo_Test1', steps: {} }));
  assert.equal(await tool.main(confirmed(), deps), 2);
  assert.match(world.errors.join('\n'), /STALE_STATE/); assert.deepEqual(world.calls, []);
});

test('A4: the state folder must be outside the repository', async () => {
  const { deps, world } = fakes(); deps.home = () => path.join(repo, 'docs', 'qa', 'demo');
  assert.equal(await tool.main(confirmed(), deps), 2);
  assert.match(world.errors.join('\n'), /STATE_INSIDE_REPOSITORY/); assert.deepEqual(world.calls, []);
});

// ------------------------------------------------------------------------------------------------------------------------------ a complete run, partial failure and resume
test('A4: a complete run uses the explicit migration target, the installer commands and no destructive command, and keeps secrets out of the output', async () => {
  const { deps, world, home } = fakes();
  assert.equal(await tool.main(confirmed(), deps), 0, world.errors.join('\n'));
  const flat = world.calls.map(c => c.join(' '));
  const update = flat.filter(c => c.includes('database update'));
  assert.equal(update.length, 1); assert.match(update[0], /dotnet-ef database update AddEmailOutbox --project src\/SafePermit\.Data --no-build --configuration Release$/);
  assert.ok(!flat.some(c => /AddInertPtwPolicies|AddPtwReadinessFoundation/.test(c)), 'S4/S5 are never named');
  for (const flag of ['--seed-reference-data', '--seed-standard-permit-types', '--create-first-admin', '--create-platform-owner']) assert.equal(flat.filter(c => c.endsWith('-- ' + flag)).length, 1, flag);
  assert.deepEqual(destructive(world.calls), []);
  assert.ok(world.calls.every(c => !c.join(' ').includes('SafePermit_Dev')));
  const out = world.printed.join('\n') + world.errors.join('\n');
  const folder = path.join(home, 'SafePermit_Demo_Test1'), creds = JSON.parse(fs.readFileSync(path.join(folder, 'credentials.json'), 'utf8')), state = JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8'));
  assert.equal(state.complete, true); assert.deepEqual(Object.keys(state.steps), ['migrate', 'reference-data', 'permit-types', 'first-admin', 'platform-owner', 'seed', 'verify']);
  assert.equal(Object.keys(creds.accounts).length, 6);
  for (const a of Object.values(creds.accounts)) { assert.ok(!out.includes(a.password), 'a password was printed'); assert.match(a.password, /[A-Z]/); assert.match(a.password, /\d/); assert.ok(a.password.length >= 12); assert.match(a.email, /@demo\.safepermit\.test$/); }
  assert.ok(!out.includes(creds.qrSigningKey), 'the QR key was printed');
  assert.ok(!fs.existsSync(path.join(repo, 'docs', 'qa', 'demo')), 'no secret file inside the repository');
  const report = JSON.parse(fs.readFileSync(path.join(folder, 'report.json'), 'utf8'));
  assert.deepEqual(report.migrationHistory, SIX); assert.equal(report.config.ai, 'off'); assert.ok(!JSON.stringify(report).includes(creds.accounts.admin.password));
  assert.equal(world.stops, 2, 'the seeding host and the verification host were both stopped');
  assert.equal(await tool.main(confirmed(), deps), 2, 'a second run on the same finished database is refused'); assert.match(world.errors.join('\n'), /ALREADY_COMPLETE/);
});

test('A4: a failure partway stops cleanly, says how to continue, and a resume skips finished steps without destroying anything', async () => {
  const { deps, world, home } = fakes({ failOn: '--create-first-admin' });
  assert.equal(await tool.main(confirmed(), deps), 1);
  const folder = path.join(home, 'SafePermit_Demo_Test1'), state = () => JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8'));
  assert.equal(state().failed.step, 'first-admin'); assert.deepEqual(Object.keys(state().steps), ['migrate', 'reference-data', 'permit-types']); assert.ok(!state().complete);
  const message = world.errors.join('\n');
  assert.match(message, /STOPPED at step "first-admin"/); assert.match(message, /--resume/); assert.match(message, /nothing was dropped or reset/); assert.match(message, /separate operation that needs its own explicit approval/);
  assert.ok(!message.includes(JSON.parse(fs.readFileSync(path.join(folder, 'credentials.json'), 'utf8')).accounts.admin.password));
  assert.deepEqual(destructive(world.calls), []);

  // Without --resume the half-built database is refused.
  world.failOn = null; world.calls.length = 0; world.errors.length = 0;
  assert.equal(await tool.main(confirmed(), deps), 2); assert.match(world.errors.join('\n'), /PARTIAL_RUN_EXISTS/); assert.deepEqual(world.calls, []);

  // Resume continues after the last finished step; the migration is not run again.
  world.errors.length = 0; world.printed.length = 0;
  assert.equal(await tool.main(confirmed('--resume'), deps), 0, world.errors.join('\n'));
  const flat = world.calls.map(c => c.join(' '));
  assert.equal(flat.filter(c => c.includes('database update')).length, 0, 'migration not repeated'); assert.equal(flat.filter(c => c.endsWith('-- --seed-reference-data')).length, 0);
  assert.equal(flat.filter(c => c.endsWith('-- --create-first-admin')).length, 1); assert.equal(flat.filter(c => c.endsWith('-- --create-platform-owner')).length, 1);
  assert.equal(state().complete, true); assert.equal(state().failed, undefined); assert.deepEqual(destructive(world.calls), []);
  assert.match(world.printed.join('\n'), /already done/);
});

test('A4: a failure while seeding keeps the progress, and the same credentials are used on resume', async () => {
  const { deps, world, home } = fakes({ seedFails: true });
  assert.equal(await tool.main(confirmed(), deps), 1);
  const folder = path.join(home, 'SafePermit_Demo_Test1'), before = fs.readFileSync(path.join(folder, 'credentials.json'), 'utf8');
  assert.equal(JSON.parse(fs.readFileSync(path.join(folder, 'state.json'), 'utf8')).failed.step, 'seed');
  assert.equal(world.stops, 1, 'the host was stopped after the failure');
  world.seedFails = false; world.errors.length = 0;
  assert.equal(await tool.main(confirmed('--resume'), deps), 0, world.errors.join('\n'));
  assert.equal(fs.readFileSync(path.join(folder, 'credentials.json'), 'utf8'), before, 'credentials were reused, not regenerated');
});

test('A4: a wrong migration history after the update stops the run before any data is created', async () => {
  const { deps, world } = fakes();
  const probe = deps.probe; deps.probe = (mode, s, d) => (mode === 'History' ? { history: [...SIX, '20261108181636_AddInertPtwPolicies'] } : probe(mode, s, d));
  assert.equal(await tool.main(confirmed(), deps), 1);
  assert.match(world.errors.join('\n'), /not exactly the six Release A migrations/);
  assert.equal(world.calls.filter(c => c.join(' ').includes('--seed-reference-data')).length, 0);
});

test('A4: verification reports a wrong count or an expired scenario instead of passing', async () => {
  const { deps, world } = fakes();
  assert.equal(await tool.main(confirmed(), deps), 0);
  const probe = deps.probe;
  deps.probe = (mode, s, d) => { const r = probe(mode, s, d); if (mode === 'Counts') return { counts: { ...r.counts, permits: 7 }, permitsByStatus: { ...r.permitsByStatus, ACTIVE: 1, EXPIRED: 1 } }; return r; };
  world.errors.length = 0;
  assert.equal(await tool.main(['verify', '--server', 'localhost', '--database', 'SafePermit_Demo_Test1'], deps), 1);
  const text = world.errors.join('\n'); assert.match(text, /permits: expected 8, found 7/); assert.match(text, /ACTIVE: expected 2, found 1/); assert.match(text, /expired/);
});

test('A4: accounts lists emails and roles without passwords unless asked', async () => {
  const { deps, world } = fakes();
  assert.equal(await tool.main(confirmed(), deps), 0);
  const creds = JSON.parse(fs.readFileSync(path.join(deps.home(), 'SafePermit_Demo_Test1', 'credentials.json'), 'utf8'));
  world.printed.length = 0;
  assert.equal(await tool.main(['accounts', '--database', 'SafePermit_Demo_Test1'], deps), 0);
  const plain = world.printed.join('\n'); assert.match(plain, /worker@demo\.safepermit\.test/); assert.ok(!plain.includes(creds.accounts.worker.password));
  world.printed.length = 0;
  assert.equal(await tool.main(['accounts', '--database', 'SafePermit_Demo_Test1', '--reveal-passwords'], deps), 0);
  assert.ok(world.printed.join('\n').includes(creds.accounts.worker.password));
  assert.equal(await tool.main(['accounts', '--database', 'SafePermit_Dev'], deps), 2);
});

// ------------------------------------------------------------------------------------------------------------------------------ static guarantees
test('A4: the tool code contains no destructive operation and the probe is read-only', () => {
  const files = ['tools/demo-setup.cjs', 'tools/demo-lib/target.cjs', 'tools/demo-lib/seed.cjs', 'tools/demo-lib/api.cjs'];
  for (const f of files) {
    const code = fs.readFileSync(path.join(repo, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\b(rmSync|rmdirSync|unlinkSync|rimraf)\b|\.rm\(|fs\.promises\.rm|DROP\s+(DATABASE|TABLE)|TRUNCATE\s+TABLE|DELETE\s+FROM|'drop'|"drop"|--force|SafePermit_Dev'|"SafePermit_Dev"/i, f);
    assert.doesNotMatch(code, /\.(delete|put)\(['"`]\/api\/(sites|admin\/users|permits|tasks)/i, f + ': no API deletion');
  }
  const probe = fs.readFileSync(path.join(repo, 'tools/demo-lib/probe.ps1'), 'utf8');
  assert.doesNotMatch(probe.replace(/^\s*#.*$/gm, ''), /\b(INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|TRUNCATE|EXEC|MERGE|GRANT|BACKUP|RESTORE)\b/i, 'the probe only selects');
  assert.match(probe, /Initial Catalog'\] = \$\(if \(\$Mode -in 'History', 'Counts'\)/);
});

test('A4: the scenario table matches what verification expects and uses only synthetic identities', () => {
  assert.equal(seed.SCENARIOS.length, 10); assert.equal(seed.EXPECTED.tasks, 10); assert.equal(seed.EXPECTED.permits, 8);
  const byStage = {}; for (const s of seed.SCENARIOS.filter(x => x.to)) byStage[s.to] = (byStage[s.to] || 0) + 1;
  assert.deepEqual({ ...byStage, RETURNED_FOR_CORRECTION: byStage.RETURNED, RETURNED: undefined }, { PENDING_SUPERVISOR_REVIEW: 1, PENDING_SAFETY_REVIEW: 1, PENDING_ADMIN_APPROVAL: 1, APPROVED: 1, ACTIVE: 2, STOPPED: 1, RETURNED_FOR_CORRECTION: 1, RETURNED: undefined });
  assert.ok(seed.AREAS.length >= seed.SCENARIOS.length, 'every scenario has its own work area');
  assert.equal(new Set(seed.AREAS.map(a => a[1])).size, seed.AREAS.length);
  assert.equal(seed.EXPECTED.users, 2 + seed.PEOPLE.length, 'first Admin, Platform Owner and the company accounts');
  for (const k of tool.ACCOUNT_KEYS) assert.match(seed.emailFor(k), /^[a-z0-9]+@demo\.safepermit\.test$/);
  assert.ok(seed.WINDOW.startHoursAgo + seed.WINDOW.endHoursAhead <= 24, 'inside the default 24-hour maximum task length');
});

test('A4: help and plan are available and print no secrets or state', async () => {
  const { deps, world } = fakes();
  assert.equal(await tool.main(['help'], deps), 0); assert.match(world.printed.join('\n'), /--confirm-create/);
  world.printed.length = 0;
  assert.equal(await tool.main(['plan', '--server', 'localhost', '--database', 'SafePermit_Demo_Test1'], deps), 0);
  const text = world.printed.join('\n'); assert.match(text, /AddEmailOutbox/); assert.match(text, /NOT applied/); assert.match(text, /Never\s+drop, truncate, delete, reset/);
  assert.deepEqual(world.probes, []); assert.deepEqual(world.calls, []);
  assert.equal(await tool.main(['bogus'], deps), 2); assert.equal(await tool.main(['plan', '--wat'], deps), 2);
});
