/* Gap register S3-S: the supervisor, safety and admin lists show ONE bounded page at a time (shared client pager). Each list must hold one page of items, state its true total,
   walk its pages with nothing missing or repeated, keep the page across a refresh, send a search that targets a page-2 item back to page 1, and leave summary figures over the
   whole dataset. Synthetic harness data only; every permit goes through the real API rules (extra work areas are created through the Admin API so no rule is bypassed). */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');
const PAGE = 50, PER = 55;

const ROWS = 'tbody tr:not(.is-hidden)';
// role, path, selector of the visible items, expected total (null = must equal the number of items the page built), search box selector
const LISTS = [
  ['supervisor', '/supervisor/review-queue/', ROWS, PER, '#queueSearch, input[type=search]'],
  ['supervisor', '/supervisor/history/', ROWS, PER * 3, '#historySearch'],
  ['supervisor', '/supervisor/active-supervision/', ROWS, PER, 'input[type=search], input[id*=earch]'],
  ['supervisor', '/supervisor/assignments/', '#taskList > section > :not(h3)', PER * 5, '#taskToolbar input'],
  ['supervisor', '/supervisor/notifications/', '.notification-item:not(.is-hidden)', null, '#notificationSearch'],
  ['safety', '/safety/review-queue/', ROWS, PER, 'input[type=search], input[id*=earch]'],
  ['safety', '/safety/history/', ROWS, PER * 2, '#historySearch'],
  ['safety', '/safety/notifications/', '.safety-notification-item:not(.is-hidden)', null, '#notificationSearch'],
  ['admin', '/admin/pending-permits/', ROWS, PER, 'input[type=search], input[id*=earch]'],
  ['admin', '/admin/active-permits/', '.active-card', PER, 'input[type=search], input[id*=earch]'],
  // Every recorded decision: 1 for a permit in safety review, 2 in admin approval, 3 approvals + 1 activation for an active one.
  ['admin', '/admin/reports-audit/', ROWS, PER * (1 + 2 + 4), '#auditSearch'],
  ['admin', '/admin/notifications/', '.notification-card', PER * 2, null]
];

test('S3-S: supervisor, safety and admin lists render one page, state the true total, and walk without gaps', { timeout: 1800000 }, async () => {
  const ui = await serverUi({ port: 5398 }), { b, people } = ui;
  const wait = ms => b.eval(m => new Promise(r => setTimeout(r, m)), ms);
  try {
    // Extra work areas so that each permit has its own (one active job per area is a safety rule that stays in force).
    for (let i = 0; i < PER * 4 + PER + 40; i++) ui.world.areas.push(await ui.sessions.admin.call('POST', `/api/sites/${ui.world.site.id}/areas`, { name: 'Bay ' + i, code: 'B' + i }));
    for (const stage of ['PENDING_SUPERVISOR_REVIEW', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'ACTIVE']) for (let n = 0; n < PER; n++) await ui.permit(stage);
    for (let n = 0; n < PER; n++) await ui.task();
    await ui.desktop();
    // Waiting-age labels ("1m") move with the clock, so they are not part of an item's identity.
    const items = selector => b.eval(sel => [...document.querySelectorAll(sel)].map(e => e.innerText.trim().replace(/\s+/g, ' ').replace(/\b\d+ ?(?:m|min|h|d)\b/g, '#')), selector);
    // Some controls (for example the QR link on a card) are added a moment after the first draw, so a list is read once two reads in a row agree.
    const settled = async selector => { let prev = null; for (let i = 0; i < 40; i++) { const cur = JSON.stringify(await items(selector)); if (cur === prev) return JSON.parse(cur); prev = cur; await wait(300); } throw Error('the list did not settle: ' + selector); };
    const status = () => b.eval(() => (document.querySelector('.sp-pager__status') || {}).textContent || '');
    const ready = path => b.until(() => { const p = document.querySelector('.sp-pager'); return !!p && !p.hidden && /Page 1 of/.test(p.querySelector('.sp-pager__status').textContent); }, 'pager on ' + path);
    let who = null;
    for (const [role, path, selector, expected, searchSelector] of LISTS) {
      if (role !== who) { if (who) await b.signOut(); await b.signIn(people[role]); who = role; }
      await b.goto(path); await ready(path);
      const first = await items(selector);
      assert.equal(first.length, PAGE, path + ': one page of items is shown');
      const m = /Page 1 of (\d+) · Showing 1–50 of (\d+)/.exec(await status());
      assert.ok(m, path + ': the pager states the page and the total, got ' + await status());
      const total = Number(m[2]), pages = Number(m[1]);
      if (expected !== null) assert.equal(total, expected, path + ': the stated total is the whole list, not one page');
      assert.equal(pages, Math.ceil(total / PAGE));
      assert.ok(total > PAGE, path + ': needs more than one page to be a paging test');
      // Walk every page.
      const seen = [...first];
      for (let p = 2; p <= pages; p++) {
        await b.eval(() => document.querySelector('[data-pager=next]').click()); await wait(300);
        assert.equal(await b.eval(() => new URL(location.href).searchParams.get('page')), String(p), path + ': the page is in the address');
        const page = await items(selector);
        assert.equal(page.length, p < pages ? PAGE : total - PAGE * (pages - 1), path + ': page ' + p + ' holds its share');
        seen.push(...page);
      }
      assert.equal(seen.length, total, path + ': every item is on some page');
      assert.equal(new Set(seen).size, total, path + ': nothing is repeated across pages');
      assert.equal(await b.eval(() => document.querySelector('[data-pager=next]').getAttribute('aria-disabled')), 'true', path + ': Next is disabled on the last page');
      // Refresh keeps the page.
      const lastPage = await settled(selector);
      await b.eval(() => location.reload()); await b.until(() => !!document.querySelector('.sp-pager__status') && /Page \d+ of/.test(document.querySelector('.sp-pager__status').textContent) && !document.querySelector('.sp-pager').hidden, 'reload ' + path);
      assert.equal(new URL(await b.eval(() => location.href)).searchParams.get('page'), String(pages));
      assert.deepEqual(await settled(selector), lastPage, path + ': a refresh shows the same page');
      // A search for an item that is on the last page finds it and starts again from page 1.
      if (searchSelector) {
        // The permit number when the item has one, otherwise its area name (assignment cards are searched by title, area, site and workers).
        const token = (path.includes('assignments') ? /Bay \d+/.exec(lastPage[0]) : /PTW-\d+/.exec(lastPage[0]) || /Bay \d+/.exec(lastPage[0]) || [])?.[0];
        assert.ok(token, path + ': a searchable token exists in ' + lastPage[0].slice(0, 80));
        await b.eval(({ sel, text }) => { const box = document.querySelector(sel); box.value = text; box.dispatchEvent(new Event('input', { bubbles: true })); }, { sel: searchSelector, text: token });
        await wait(400);
        const found = await settled(selector);
        assert.ok(found.length >= 1 && found.length <= PAGE, path + ': the search shows its matches');
        assert.ok(found.some(text => text.includes(token)), path + ': the search finds the item that was on the last page');
        assert.equal(new URL(await b.eval(() => location.href)).searchParams.get('page'), null, path + ': a new search starts at page 1');
      }
    }
    // Summary figures stay over the whole dataset (supervisor history counts every review, not one page).
    await b.signOut(); await b.signIn(people.supervisor); await b.goto('/supervisor/history/');
    await b.until(() => /Page 1 of/.test((document.querySelector('.sp-pager__status') || {}).textContent || ''), 'history');
    assert.equal((await b.eval(() => document.getElementById('totalReviews').textContent)).trim(), String(PER * 3), 'the total reviews figure is the whole history');
    // Arabic: the pager speaks Arabic on a staff list.
    await b.goto('/supervisor/review-queue/'); await ui.language('ar');
    await b.until(() => /الصفحة 1 من 2/.test((document.querySelector('.sp-pager__status') || {}).textContent || ''), 'Arabic pager');
    assert.match(await status(), /عرض 1–50 من 55/);
    await ui.expectNoCspViolation('staff list paging'); assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
