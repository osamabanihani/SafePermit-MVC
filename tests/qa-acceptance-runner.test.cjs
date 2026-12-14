const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { plan, execute, acquire } = require('../tools/test-acceptance.cjs');

test('acceptance runs all full suites twice, with bounded browser concurrency and no overlapping suite execution', async () => {
  const steps = plan([1, 2]);
  assert.equal(steps.length, 14);
  assert.deepEqual(steps.filter(s => /frontend|server-browser/.test(s.id)).map(s => s.slots), [1, 1, 2, 2]);
  assert.ok(steps.every(s => !s.args.some(a => /reset|db push|resolve|retry|skip|test-name-pattern/.test(a))));
  let pending = false;
  const seen = [];
  assert.equal(await execute(steps, async step => {
    assert.equal(pending, false); pending = true;
    await Promise.resolve(); pending = false;
    return { id: step.id, exitCode: 0 };
  }, r => seen.push(r.id)), true);
  assert.deepEqual(seen, steps.map(s => s.id));
});

test('acceptance stops on the first failing suite without retrying, omitting its failure or starting another suite', async () => {
  const seen = [];
  const ok = await execute(plan([1, 2]), async step => ({ id: step.id, exitCode: 1 }), r => seen.push(r));
  assert.equal(ok, false); assert.equal(seen.length, 1); assert.equal(seen[0].exitCode, 1);
});

test('a concurrent acceptance cannot steal a live runner lock; only its owner releases it', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'safepermit-runner-unit-')), file = path.join(folder, 'lock');
  try {
    const release = acquire(file);
    assert.throws(() => acquire(file), /lock unavailable/);
    assert.equal(JSON.parse(fs.readFileSync(file)).pid, process.pid);
    release(); assert.equal(fs.existsSync(file), false);
    const again = acquire(file); again();
  } finally { fs.rmdirSync(folder); }
});
