/* Read-only: lists published .js/.css files whose file name is not mentioned anywhere else in the repository (pages, scripts, styles, tests, C#, docs).
   A name that appears nowhere cannot be loaded by a page, imported by a script or required by a test, so such a file is a removal candidate.
   Run: node tools/audit-unused.cjs */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const www = path.join(root, 'src', 'SafePermit.Web', 'wwwroot');
const ignoreDir = new Set(['node_modules', 'bin', 'obj', '.git']);
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!ignoreDir.has(e.name)) walk(p, out); } else out.push(p);
  }
  return out;
}
const all = walk(root);
const texts = new Map(all.filter(p => /\.(html|js|cjs|css|cs|json|md|csproj|ps1|sql)$/.test(p)).map(p => [p, fs.readFileSync(p, 'utf8')]));
const candidates = all.filter(p => p.startsWith(www) && /\.(js|css)$/.test(p) && !/[\\/]vendor[\\/]/.test(p));
const unused = [];
for (const file of candidates) {
  const base = path.basename(file);
  let mentions = 0;
  for (const [p, text] of texts) { if (p === file) continue; if (text.includes(base)) { mentions++; break; } }
  if (!mentions) unused.push(path.relative(www, file).replace(/\\/g, '/'));
}
console.log(`${unused.length} of ${candidates.length} published js/css files are not mentioned anywhere else in the repository`);
console.log(unused.join('\n'));
