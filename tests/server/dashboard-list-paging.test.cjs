/* Gap register S3-D: the dashboard lists (selection panel, Blocked / Waiting tabs, the activity of one day, the table view) show one bounded page of entries at a time. The count beside
   each list (panel count, tab count) stays over every entry, the pager states the same total, and walking the pages yields every entry once. Synthetic harness data only; every permit
   goes through the real API rules. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');
const PAGE = 20, PER = 55;

test('S3-D: dashboard panel, tab lists and table view are bounded and keep whole-dataset counts', { timeout: 1800000 }, async () => {
  const ui = await serverUi({ port: 5400 }), { b, people } = ui;
  const wait = ms => b.eval(m => new Promise(r => setTimeout(r, m)), ms);
  try {
    for (let i = 0; i < PER * 4 + 40; i++) ui.world.areas.push(await ui.sessions.admin.call('POST', `/api/sites/${ui.world.site.id}/areas`, { name: 'Bay ' + i, code: 'B' + i }));
    for (const stage of ['PENDING_SUPERVISOR_REVIEW', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'ACTIVE']) for (let n = 0; n < PER; n++) await ui.permit(stage);
    await ui.desktop();
    // Entries of a list, identified without the waiting-age labels that move with the clock.
    const entries = sel => b.eval(s => [...document.querySelectorAll(s)].map(e => e.innerText.trim().replace(/\s+/g, ' ').replace(/\b\d+ ?(?:m|min|h|d)\b/g, '#')), sel);
    const pagerOf = scope => b.eval(s => { const p = document.querySelector(s + ' .sp-pager'); if (!p || p.hidden) return null; const m = /Page (\d+) of (\d+) · Showing (\d+)–(\d+) of (\d+)/.exec(p.querySelector('.sp-pager__status').textContent); return m && { page: +m[1], pages: +m[2], total: +m[5] }; }, scope);
    // Walk every page of the list under `scope`; returns the entries in order.
    async function walk(scope, itemSel) {
      const first = await pagerOf(scope);
      assert.ok(first, scope + ': a pager is shown');
      const seen = [...await entries(itemSel)];
      assert.equal(seen.length, Math.min(PAGE, first.total), scope + ': one page of entries is in the page');
      for (let p = 2; p <= first.pages; p++) {
        await b.eval(s => document.querySelector(s + ' [data-pager=next]').click(), scope); await wait(250);
        const now = await entries(itemSel);
        assert.equal(now.length, p < first.pages ? PAGE : first.total - PAGE * (first.pages - 1), scope + ': page ' + p + ' holds its share');
        seen.push(...now);
      }
      assert.equal(seen.length, first.total, scope + ': the pages together hold every entry');
      assert.equal(new Set(seen).size, first.total, scope + ': no entry repeats across pages');
      return { total: first.total, seen };
    }
    let who = null, checked = 0;
    for (const role of ['supervisor', 'safety', 'admin', 'worker']) {
      if (who) await b.signOut(); await b.signIn(people[role]); who = role;
      await b.goto(`/${role}/dashboard/`); await b.until(() => !!document.querySelector('.spc-panel__list'), role + ' dashboard');
      await wait(600);
      // 1. The selection panel: the figure beside the title is the whole count and the pager states the same total.
      const panelCount = Number(await b.eval(() => (document.querySelector('.spc-panel__count') || {}).textContent));
      if (panelCount > PAGE) {
        const r = await walk('.spc-panel', '.spc-panel__list > li');
        assert.equal(r.total, panelCount, role + ': the panel pager total is the panel count, not one page'); checked++;
      }
      // 2. The Blocked and Waiting tabs.
      for (const tab of ['blocked', 'waiting']) {
        await b.eval(t => document.getElementById('spc-tab-' + t).click(), tab); await wait(300);
        const tabCount = Number(await b.eval(t => ((document.querySelector('#spc-tab-' + t + ' .spc-tab__count') || {}).textContent) || '0', tab));
        if (tabCount > PAGE) { const r = await walk('#spc-list-panel', '#spc-list-panel .spc-panel__list > li'); assert.equal(r.total, tabCount, role + ' ' + tab + ': pager total is the tab count'); checked++; }
        else assert.equal(await pagerOf('#spc-list-panel'), null, role + ' ' + tab + ': a short list shows no pager');
      }
      // 3. The table view lists every permit of the role's scope.
      await b.eval(() => [...document.querySelectorAll('.spc-seg__btn')].find(x => /table|جدول/i.test(x.textContent)).click()); await wait(400);
      const rows = await b.eval(() => document.querySelectorAll('.spc-table tbody tr').length);
      assert.ok(rows <= PAGE, role + ': the table shows at most one page of rows, got ' + rows);
      const tablePager = await pagerOf('.spc-stage');
      if (tablePager) { const r = await walk('.spc-stage', '.spc-table tbody tr'); assert.ok(r.total > PAGE); checked++; }
    }
    assert.ok(checked >= 6, 'enough lists were long enough to page, got ' + checked);
    // Arabic pager text on a dashboard list.
    await b.signOut(); await b.signIn(people.supervisor); await b.goto('/supervisor/dashboard/'); await b.until(() => !!document.querySelector('.spc-panel .sp-pager'), 'panel pager'); await ui.language('ar'); await wait(500);
    assert.match(await b.eval(() => document.querySelector('.spc-panel .sp-pager__status').textContent), /الصفحة 1 من 3/);
    await ui.expectNoCspViolation('dashboard paging'); assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
