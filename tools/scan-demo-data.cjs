/* Lists every bundled-sample-data leftover in the published site, grouped by file (same rules as tests/no-demo-data.test.cjs).
   Usage: node tools/scan-demo-data.cjs            summary per file
          node tools/scan-demo-data.cjs <part>     the lines of the files whose path contains <part> */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot');
const BANNED = eval(fs.readFileSync(path.resolve(__dirname, '../tests/no-demo-data.test.cjs'), 'utf8').match(/const BANNED = (\[[\s\S]*?\n\]);/)[1]);
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.md', '.xml', '.webmanifest']);
const files = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name);
  return entry.isDirectory() ? files(full) : TEXT.has(path.extname(entry.name).toLowerCase()) ? [full] : [];
});
const byFile = {};
for (const file of files(root)) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  for (const [label, pattern] of BANNED) lines.forEach((line, index) => {
    if (!pattern.test(line)) return;
    const key = path.relative(root, file).split(path.sep).join('/');
    (byFile[key] = byFile[key] || []).push(label + ' ' + (index + 1) + ': ' + line.trim().slice(0, 120));
  });
}
const only = process.argv[2];
for (const [file, hits] of Object.entries(byFile).sort((a, b) => b[1].length - a[1].length)) {
  if (only && !file.includes(only)) continue;
  console.log(file, hits.length);
  if (only) hits.forEach(hit => console.log('   ', hit));
}
console.log('total', Object.values(byFile).reduce((n, v) => n + v.length, 0));
