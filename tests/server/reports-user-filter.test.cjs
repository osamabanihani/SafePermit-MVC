/* Gap register G07-d: the Admin Reports "person" filter was built from one default page of the users API (50 accounts), so every later account could not be chosen
   and the list looked complete. It must offer every account. Synthetic harness data only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('G07-d: the reports person filter offers accounts beyond the first page', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5384 }), { b, people, sessions } = ui;
  try {
    const admin = sessions.admin;
    const names = Array.from({ length: 60 }, (_, n) => 'Zulu Reports ' + String(n).padStart(3, '0'));
    for (let i = 0; i < names.length; i += 6) {
      await Promise.all(names.slice(i, i + 6).map((name, k) => admin.call('POST', '/api/admin/users',
        { fullName: name, email: 'rep' + (i + k) + '@t.test', role: 'WORKER', employeeNumber: 'REP' + (i + k), phone: '0790001111', jobTitle: 'Operations' })));
    }
    const first = await admin.get('/api/admin/users?pageSize=500&page=1');
    assert.ok(first.total > 50, 'more accounts than the default page of 50');
    await b.signIn(people.admin); await b.goto('/admin/reports/');
    await b.until(() => !!document.querySelector('#reportsHost select option[value]'), 'filters rendered');
    await b.until(() => [...document.querySelectorAll('#reportsHost select')].some(s => [...s.options].some(o => /Anyone|أي شخص/.test(o.textContent))), 'person filter');
    const offered = await b.eval(() => { const s = [...document.querySelectorAll('#reportsHost select')].find(x => [...x.options].some(o => /Anyone|أي شخص/.test(o.textContent))); return [...s.options].map(o => o.textContent); });
    assert.ok(offered.includes('Zulu Reports 059'), 'the last account by name can be chosen');
    assert.equal(offered.length - 1, first.total, 'every account is offered, none dropped');
  } finally { await ui.stop(); }
});
