/* The sidebar lists no recently visited pages for any company role; pages a person marked as favorites stay.
   Run: Configuration=Release node --test tests/server/ui-sidebar-no-recent.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('no role sees or stores a Recent list in the sidebar, and favorites still work', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5443 });
  const { b, people } = ui;
  try {
    await ui.desktop();
    for (const role of ['admin', 'supervisor', 'safety', 'worker']) {
      await b.signIn(people[role]);
      await b.goto('/' + role + '/dashboard/');
      await b.until(() => document.querySelectorAll('.sp-session-nav a').length > 3, role + ' sidebar');
      const pages = await b.eval(() => [...new Set([...document.querySelectorAll('.sp-session-nav a')].filter(a => !['home', 'dashboard'].includes(a.dataset.spNavId)).map(a => a.pathname + a.search))].slice(0, 3));
      for (const page of pages) { await b.goto(page); await b.until(() => document.querySelectorAll('.sp-session-nav a').length > 3, role + ' ' + page); }
      for (const [language, word] of [['en', 'Recent'], ['ar', 'الأخيرة']]) {
        await ui.language(language);
        assert.equal(await b.eval(w => [...document.querySelectorAll('.sp-session-nav-heading')].some(h => h.textContent.trim() === w), word), false, role + ' ' + language);
      }
      await ui.language('en');
      assert.equal(await b.eval(() => Object.keys(localStorage).some(k => k.includes('safePermitRecent'))), false, role + ': visited pages are not stored');
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-session-memory a').length), 0, role + ': nothing is repeated at the end of the sidebar');
      if (role === 'admin') {
        await b.eval(() => document.querySelector('.sp-session-search, [aria-keyshortcuts*="K"]')?.click());
        await b.eval(() => { if (!document.querySelector('.sp-session-star')) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })); });
        await b.until(() => !!document.querySelector('.sp-session-star'), 'quick find');
        await b.eval(() => document.querySelector('.sp-session-star').click());
        await b.until(() => document.querySelectorAll('.sp-session-memory a').length === 1, 'the favorite is listed');
        await b.goto('/admin/dashboard/');
      }
      await b.signOut();
    }
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
