/* Gap register G07-b: the Admin employee directory must not silently drop accounts beyond the first 500 or present the loaded count as the company total.
   The users API already pages (total, page, pageSize, items); the page used to request one page of 500 and ignore the total. Synthetic harness data only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('G07-b: the directory loads every page, shows the true total and finds an account past the first 500', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5383 }), { b, people, sessions } = ui;
  try {
    const admin = sessions.admin;
    const names = Array.from({ length: 520 }, (_, n) => 'Zulu Directory ' + String(n).padStart(3, '0'));
    for (let i = 0; i < names.length; i += 8) {
      await Promise.all(names.slice(i, i + 8).map((name, k) => admin.call('POST', '/api/admin/users',
        { fullName: name, email: 'dir' + (i + k) + '@t.test', role: 'WORKER', employeeNumber: 'DIR' + (i + k), phone: '0790001111', jobTitle: 'Operations' })));
    }
    const first = await admin.get('/api/admin/users?pageSize=500&page=1');
    assert.ok(first.total > 520, 'the company holds more accounts than one page of 500');
    assert.equal(first.items.length, 500);

    await b.signIn(people.admin); await b.goto('/admin/users/');
    await b.until(() => document.querySelectorAll('#usersTableBody tr').length > 0, 'directory rows');
    await b.until(total => document.getElementById('totalUsers').textContent.trim() === String(total), 'true total', first.total);
    assert.equal(await b.eval(() => document.getElementById('totalUsers').textContent.trim()), String(first.total), 'the headline total is the company total, not the first page');

    // The last account by name sorts after the first 500; it must be reachable through the page's own search.
    await b.eval(() => { const s = document.getElementById('userSearch') || document.querySelector('input[type=search]'); s.value = 'Zulu Directory 519'; s.dispatchEvent(new Event('input', { bubbles: true })); });
    await b.until(() => /Zulu Directory 519/.test(document.getElementById('usersTableBody').textContent), 'account past the first 500');
  } finally { await ui.stop(); }
});
