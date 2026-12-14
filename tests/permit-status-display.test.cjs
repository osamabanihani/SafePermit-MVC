const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/SafePermit.Web/wwwroot/shared/js/permit-status-display.js'), 'utf8'), context);
const display = context.SafePermitStatusDisplay;

test('all legacy and proposed display states have English and Arabic labels without granting operational support', () => {
  assert.equal(display.codes.length, 16);
  for (const code of display.codes) {
    assert.ok(display.isKnown(code));
    assert.match(display.label(code, 'ar'), /[\u0600-\u06ff]/);
    assert.notEqual(display.label(code, 'en'), display.label(code, 'ar'));
  }
  for (const code of ['ISSUED', 'PRESTART_VERIFIED', 'READY_TO_START', 'COMPLETED']) {
    assert.equal(display.isLegacy(code), false);
    assert.equal(display.group(code), 'other');
    assert.equal(display.isLegacy(display.value(code)), false);
  }
  assert.equal(display.value('ACTIVE'), 'Active');
  assert.equal(display.value('APPROVED'), 'Approved');
});

test('missing, malformed, prototype-key, case-mismatched and future values stay neutral with explicit fallbacks', () => {
  for (const code of [null, undefined, '', 0, {}, '__proto__', 'constructor', 'toString', 'FUTURE_REVIEW', 'active', 'ACTIVE ']) {
    assert.equal(display.isKnown(code), false);
    assert.equal(display.isLegacy(code), false);
    assert.equal(display.group(code), 'other');
    assert.match(display.label(code, 'en'), /^Unknown permit status/);
    assert.match(display.label(code, 'ar'), /^حالة تصريح غير معروفة/);
    assert.equal(display.value(display.value(code)), display.value(code));
    assert.notEqual(display.value(code), 'Active');
    assert.notEqual(display.value(code), 'Approved');
  }
  assert.equal(display.label('FUTURE_REVIEW', 'en'), 'Unknown permit status (FUTURE_REVIEW)');
  assert.ok(display.label('x'.repeat(1000), 'en').length < 110);
});
