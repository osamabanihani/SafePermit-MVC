// Runs the preserved frontend regression suite in a disposable compatibility tree.
// HTML is reconstructed only there, never in the published MVC wwwroot.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const repo = path.resolve(__dirname, '..');
const options = process.argv.slice(2);
const selection = options.find(arg => arg.startsWith('--files='));
const files = selection ? selection.slice('--files='.length).split(',') : ['tests/*.test.cjs'];
for (const file of files) {
  if (!/^tests\/[a-zA-Z0-9_.*-]+\.test\.cjs$/.test(file)) throw Error('Only top-level tests/*.test.cjs files may be selected.');
}
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'safepermit-mvc-legacy-'));
try {
  fs.cpSync(repo, temporary, { recursive: true, filter: source => {
    const relative = path.relative(repo, source);
    const parts = relative.split(path.sep);
    if (parts.some(p => ['.git', '.vs', '.mvc-run', 'bin', 'obj', '__pycache__', 'node_modules'].includes(p))) return false;
    if (relative === path.join('tests', 'fixtures', 'legacy-pages')) return false;
    if (relative.startsWith(path.join('docs', 'qa') + path.sep)) {
      return [path.join('docs', 'qa', 'phase4'), path.join('docs', 'qa', 'phase4', 'source-inventory.json')].includes(relative);
    }
    return true;
  }});
  fs.cpSync(path.join(repo, 'tests/fixtures/legacy-pages'), path.join(temporary, 'src/SafePermit.Web/wwwroot'), { recursive: true });
  const result = spawnSync(process.execPath, ['--test', ...options.filter(arg => arg !== selection), ...files], {
    cwd: temporary, stdio: 'inherit', windowsHide: true, env: process.env
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  // Delete only the exact temporary directory created above.
  if (path.dirname(temporary) === path.resolve(os.tmpdir()) && path.basename(temporary).startsWith('safepermit-mvc-legacy-'))
    fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
