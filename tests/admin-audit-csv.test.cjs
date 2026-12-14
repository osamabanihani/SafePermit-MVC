/* Phase 12 regression: the older "Export Audit CSV" button on the Reports & audit page writes the file in the browser. It must not let a spreadsheet run
   a formula that came from a record (CSV injection). The new server exports have their own tests in ReportsTests (xUnit). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const source = fs.readFileSync(path.join(__dirname, '../src/SafePermit.Web/wwwroot/admin/reports-audit/reports-audit.js'), 'utf8');
const match = /function csvValue\(value\) \{[\s\S]*?\n  \}/.exec(source);
assert.ok(match, 'csvValue is in the page script');
const csvValue = new Function(match[0] + '; return csvValue;')();

test('formula-looking cells become text, other cells are only quoted', () => {
  assert.equal(csvValue('=1+1'), '"\'=1+1"');
  assert.equal(csvValue('+SUM(A1)'), '"\'+SUM(A1)"');
  assert.equal(csvValue('-2+3'), '"\'-2+3"');
  assert.equal(csvValue('@cmd'), '"\'@cmd"');
  assert.equal(csvValue('  =HYPERLINK("x")'), '"\'  =HYPERLINK(""x"")"');
  assert.equal(csvValue('\tcell'), '"\'\tcell"');
  assert.equal(csvValue('Approved'), '"Approved"');
  assert.equal(csvValue('say "hi", then go'), '"say ""hi"", then go"');
  assert.equal(csvValue(null), '""');
});
