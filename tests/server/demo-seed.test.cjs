/* A4: the demo seed logic against the real application on a THROWAWAY database (SafePermit_T_xxxxxxxx, created and dropped by the existing harness).
   This is where the scenario records, the accounts, the idempotence after an interruption and the read-only SQL probe meet the real API rules. It never touches
   a SQL Server database other than the harness's own. The demo databases themselves are created only by tools/demo-setup.cjs after separate approval. */
const test = require('node:test'), assert = require('node:assert/strict');
const { startHost, session } = require('./harness.cjs');
const seed = require('../../tools/demo-lib/seed.cjs');
const target = require('../../tools/demo-lib/target.cjs');
const tool = require('../../tools/demo-setup.cjs');

const ADMIN = { email: 'admin@t.test', password: 'T-Admin-Pass-1' };

test('A4: the demo seed builds the company, accounts and ten scenarios, survives an interruption, and is idempotent', { timeout: 900000 }, async t => {
  const host = await startHost({ port: 5412 });
  try {
    const admin = session(host.origin);
    await admin.call('POST', '/api/auth/login', ADMIN);
    // The standard Hot Work type, exactly as `--seed-standard-permit-types` defines it.
    await admin.call('POST', '/api/permit-types', { name: 'Hot Work', code: 'HOT', controlLevel: 'HIGH', validityHours: 8, description: 'Welding, cutting, grinding, brazing, and other work that can create heat, sparks, or ignition sources.' });
    const passwords = { supervisor: 'Demo-Sup-Pass-1x', safety: 'Demo-Saf-Pass-2x', worker: 'Demo-Wor-Pass-3x', worker2: 'Demo-Wo2-Pass-4x' };
    const log = []; const state = {};
    const probe = (mode) => tool.realDeps().probe(mode, process.env.SAFEPERMIT_TEST_SERVER || 'localhost', host.database);

    await t.test('an interruption part-way through leaves progress that a second run completes without duplicates', async () => {
      let writes = 0;
      await assert.rejects(seed.seedCompany({ origin: host.origin, admin: ADMIN, passwords, state, log: l => log.push(l), save: () => { if (++writes === 40) throw Error('simulated crash'); } }), /simulated crash/);
      const persisted = JSON.parse(JSON.stringify(state)); // what the state file would hold
      assert.ok(persisted.seed.site && Object.keys(persisted.seed.areas).length === 12 && persisted.seed.people.worker.id, 'the company and accounts were recorded');
      assert.ok(Object.keys(persisted.seed.scenarios).length > 0 && Object.keys(persisted.seed.scenarios).length < 10, 'it stopped inside the scenarios');
      await seed.seedCompany({ origin: host.origin, admin: ADMIN, passwords, state: persisted, log: l => log.push(l), save: () => {} });
      Object.assign(state, persisted);
    });

    await t.test('records and counts are exactly what verification expects, read through the read-only probe', async () => {
      const c = probe('Counts');
      assert.equal(c.counts.sites, 1); assert.equal(c.counts.areas, seed.EXPECTED.areas); assert.equal(c.counts.tasks, seed.EXPECTED.tasks); assert.equal(c.counts.permits, seed.EXPECTED.permits);
      assert.equal(c.counts.users, seed.EXPECTED.users - 1, 'first Admin and four company accounts; the Platform Owner is created by the installer command');
      assert.equal(c.counts.stopWorkCases, 1);
      assert.deepEqual(c.permitsByStatus, seed.EXPECTED.permitsByStatus);
      const history = probe('History').history;
      assert.deepEqual(history.slice(0, 6), [...target.RELEASE_A_MIGRATIONS], 'the probe reads the real migration history');
      assert.equal(probe('Exists').exists, true);
      assert.equal(tool.realDeps().probe('Exists', process.env.SAFEPERMIT_TEST_SERVER || 'localhost', 'SafePermit_Demo_DoesNotExist00').exists, false);
      const inst = probe('Instance'); assert.equal(String(inst.machine).toLowerCase(), require('node:os').hostname().toLowerCase(), 'the instance is this machine');
    });

    await t.test('running the seed again changes nothing', async () => {
      // Signing in is itself audited, so the audit log grows by the sign-ins of this run; every business record must stay exactly as it was.
      const strip = c => ({ ...c, counts: { ...c.counts, auditEntries: undefined, notifications: undefined } });
      const before = probe('Counts');
      await seed.seedCompany({ origin: host.origin, admin: ADMIN, passwords, state, log: () => {}, save: () => {} });
      assert.deepEqual(strip(probe('Counts')), strip(before));
    });

    await t.test('every account signs in with the chosen password and has the right role boundary', async () => {
      const worker = session(host.origin), supervisor = session(host.origin), safety = session(host.origin), worker2 = session(host.origin);
      await worker.call('POST', '/api/auth/login', { email: seed.emailFor('worker'), password: passwords.worker });
      await supervisor.call('POST', '/api/auth/login', { email: seed.emailFor('supervisor'), password: passwords.supervisor });
      await safety.call('POST', '/api/auth/login', { email: seed.emailFor('safety'), password: passwords.safety });
      await worker2.call('POST', '/api/auth/login', { email: seed.emailFor('worker2'), password: passwords.worker2 });
      assert.equal((await worker.raw('GET', '/api/auth/me')).data.mustChangePassword, false, 'no forced password change is left for the presenter');
      assert.equal((await worker.raw('GET', '/api/admin/users')).status, 403, 'a worker cannot list users');
      const workerPermits = await worker.get('/api/permits');
      assert.equal(workerPermits.length, seed.EXPECTED.permits, 'the worker sees the eight permits of the scenarios');
      assert.equal((await worker2.get('/api/permits')).length, 0, 'the second worker has no permit and sees none of the first worker\'s');
      assert.equal(state.seed.scenarios.S01.permitId, undefined); assert.equal(state.seed.scenarios.S02.permitId, undefined);
      const stopped = workerPermits.find(p => p.status === 'STOPPED'); assert.ok(stopped, 'a stopped permit is available for controlled resume');
    });

    await t.test('the Active scenario permit has a signed QR that verifies as authorized, and the Approved one does not', async () => {
      const worker = session(host.origin);
      await worker.call('POST', '/api/auth/login', { email: seed.emailFor('worker'), password: passwords.worker });
      const verify = async id => {
        const token = new URL((await worker.get(`/api/permits/${id}/qr`)).url).searchParams.get('t');
        return (await (await fetch(host.origin + '/api/verify/permit?t=' + encodeURIComponent(token))).json());
      };
      const active = await verify(state.seed.scenarios.S07.permitId); assert.equal(active.status, 'ACTIVE'); assert.equal(active.authorized, true);
      const approved = await verify(state.seed.scenarios.S06.permitId); assert.equal(approved.status, 'APPROVED'); assert.notEqual(approved.authorized, true);
    });
  } finally { await host.stop(); }
});
