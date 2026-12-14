/* Phase 5 guard: the published site (src/SafePermit.Web/wwwroot) must not contain bundled sample data.
   It fails when it finds a sample permit number, a sample person or place, a quick-role sign-in, a seeded demo account or a sample data folder.
   Real records come only from the server; an empty page must say it is empty. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot');
const TEXT = new Set(['.html', '.js', '.css', '.json', '.svg', '.txt', '.md', '.xml', '.webmanifest']);

function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? files(full) : TEXT.has(path.extname(entry.name).toLowerCase()) ? [full] : [];
  });
}

// What counted as bundled sample data in the browser prototype (see docs/MVC-MIGRATION-PLAN.ar.md, section 4).
const BANNED = [
  ['sample permit number', /PTW-1(?:[01]\d\d|200)\b/],
  ['sample permit key', /ptw_1(?:[01]\d\d|200)/i],
  ['sample person', /\b(?:Omar Worker|Layla Hassan|Yazan Saleh|Nour Ali|Sarah Nasser|Rami Nasser|Ahmad Khalil|Sami Odeh|Rana Haddad|Mahmoud Zaid|Omar Khalid|Maya Saleh|Lina Odeh|Yazan Ali)\b/],
  ['sample place', /\b(?:Factory [AB]|Plant [AB]|Warehouse [12]|Tank Farm|Utility Area|Roof Access|Loading Bay|Electrical Room|Pump Area|Production Floor|Maintenance Room|Compressor Area|Welding Bay|Roof Zone|Tank 04)\b/],
  ['quick role sign-in', /data-demo-role|auth-demo|quickRole|SafePermitDemoAuth|demo-auth|safePermitDemoSession/],
  ['sample account', /@demo\.com/],
  ['sample data folder reference', /data\/json|data\/demo/],
];

test('no bundled sample data is published', () => {
  const found = [];
  for (const file of files(root)) {
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);
    for (const [label, pattern] of BANNED) {
      lines.forEach((line, index) => { if (pattern.test(line)) found.push(`${path.relative(root, file)}:${index + 1} ${label}: ${line.trim().slice(0, 90)}`); });
    }
  }
  assert.deepEqual(found, [], `${found.length} sample-data leftover(s):\n` + found.slice(0, 40).join('\n'));
});

test('the sample data folders and pre-generated sample QR images are gone', () => {
  for (const gone of ['data', 'shared/qr/permit-codes']) assert.equal(fs.existsSync(path.join(root, gone)), false, gone + ' must not be published');
});

test('the ASP.NET host defaults to server mode', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/SafePermit.Web/Security/WorkspacePages.cs'), 'utf8');
  assert.match(source, /!string\.Equals\(configuration\["Auth:Mode"\], "local"/);
});
