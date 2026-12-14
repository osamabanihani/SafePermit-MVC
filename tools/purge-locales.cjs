/* One-off maintenance helper used for phase 5: removes every locale entry (key or text) that matches the bundled-sample-data rules of
   tests/no-demo-data.test.cjs. Usage: node tools/purge-locales.cjs */
const fs = require('fs'), path = require('path');
const BANNED = eval(fs.readFileSync(path.resolve(__dirname, '../tests/no-demo-data.test.cjs'), 'utf8').match(/const BANNED = (\[[\s\S]*?\n\]);/)[1]).map(([, pattern]) => pattern);
for (const lang of ['en', 'ar']) {
  const file = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot/shared/locales/' + lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const crlf = raw.includes('\r\n');
  const data = JSON.parse(raw);
  for (const [section, entries] of Object.entries(data)) {
    if (!entries || typeof entries !== 'object') continue;
    const kept = Object.fromEntries(Object.entries(entries).filter(([key, value]) => !BANNED.some(p => p.test(key) || p.test(String(value)))));
    console.log(lang, section, Object.keys(entries).length, '->', Object.keys(kept).length);
    data[section] = kept;
  }
  let out = JSON.stringify(data, null, 2) + (raw.endsWith('\n') ? '\n' : '');
  if (crlf) out = out.replace(/\n/g, '\r\n');
  fs.writeFileSync(file, out);
}
