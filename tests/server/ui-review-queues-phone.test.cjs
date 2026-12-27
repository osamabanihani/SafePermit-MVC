/* The three review lists on a phone (Supervisor, Safety, Admin): the figures sit two to a row and take less room, so
   the first permit card starts within one and a half screens (not counting the Safety list's separate task-recommendations
   panel) while each filter shows its whole label; the Arabic card carries no English labels
   ("Location:", "Starts:", "Waiting", "Final approval required", "Safety decision required"); and the review button
   is a full touch target, as tall as the QR button beside it. 390 px (Arabic and English) and 320 px. On every list a
   language switch without reloading leaves no word of the other language on the card.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-review-queues-phone.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('review lists on a phone: permits come soon, Arabic labels, a full review button', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5497 });
  const { b, people, world } = ui;
  // Data stays as recorded (permit number, names of people, site and areas); only labels are judged.
  const data = [/PTW-\d+/g, /\bQR\b/g, ...[world.site.name, ...world.areas.map(a => a.name), ...Object.values(people).map(p => p.name)].filter(Boolean).map(n => new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))];
  try {
    await ui.permit('PENDING_SUPERVISOR_REVIEW'); await ui.permit('PENDING_SAFETY_REVIEW'); await ui.permit('PENDING_ADMIN_APPROVAL');
    const pages = [
      { who: people.supervisor, path: '/supervisor/review-queue/', card: '.queue-mobile-card', stat: '.queue-stat', filters: '.queue-filters select', review: '.queue-review-button', live: true },
      { who: people.safety, path: '/safety/review-queue/', card: '.safety-queue-mobile-card', stat: '.safety-queue-stat', filters: '.safety-queue-filters select', review: 'a[href*="review-permit"]', live: true },
      { who: people.admin, path: '/admin/pending-permits/', card: '.admin-pending-mobile-card', stat: '.admin-pending-stat', filters: '.admin-pending-filters select', review: '.admin-review-button', live: true },
    ];
    for (const page of pages) {
      await b.signIn(page.who);
      for (const [width, lang] of [[390, 'ar'], [390, 'en'], [320, 'ar']]) {
        const where = `${page.path} ${width}px ${lang}`;
        await b.command('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: true });
        await b.goto(page.path);
        await ui.language(lang);
        await b.goto(page.path); // as a user who opens the list in that language
        await b.until(s => !!document.querySelector(s), where + ': a permit card', page.card);
        await ui.delay(500);
        const seen = await b.eval(p => {
          const rows = s => new Set([...document.querySelectorAll(s)].filter(e => e.getClientRects().length).map(e => Math.round(e.getBoundingClientRect().top))).size;
          const count = s => [...document.querySelectorAll(s)].filter(e => e.getClientRects().length).length;
          const card = document.querySelector(p.card);
          const texts = []; const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT); let n; while ((n = walk.nextNode())) if (n.nodeValue.trim()) texts.push(n.nodeValue.trim());
          const review = card.querySelector(p.review), qr = card.querySelector('.sp-qr-entry');
          const h = e => e ? Math.round(e.getBoundingClientRect().height) : null;
          const th = document.querySelector('.sp-th');
          const panel = th && th.getClientRects().length && th.nextElementSibling ? Math.round(th.nextElementSibling.getBoundingClientRect().top - th.getBoundingClientRect().top) : 0;
          return { panel, top: Math.round(card.getBoundingClientRect().top + scrollY), statRows: rows(p.stat), stats: count(p.stat), cutFilters: [...document.querySelectorAll(p.filters)].filter(e => e.getClientRects().length).filter(e => { const o = e.options[e.selectedIndex]; if (!o) return false; const cs = getComputedStyle(e); const c = document.createElement('canvas').getContext('2d'); c.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily; return c.measureText(o.text).width > e.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) + 1; }).map(e => e.options[e.selectedIndex].text).join(', '), text: texts.join(' | '), review: h(review), qr: h(qr), sw: document.documentElement.scrollWidth, vw: document.documentElement.clientWidth };
        }, page);
        assert.ok(seen.sw <= seen.vw + 1, `${where}: no horizontal scroll (page ${seen.sw}px)`);
        assert.ok(seen.statRows <= Math.ceil(seen.stats / 2), `${where}: the ${seen.stats} figures sit two to a row (${seen.statRows} rows)`);
        assert.equal(seen.cutFilters, '', `${where}: every filter shows its whole label (cut: ${seen.cutFilters})`);
        // The Safety list also carries its own task-recommendations panel; that separate feature is not counted here.
        if (width === 390) assert.ok(seen.top - seen.panel <= 1266, `${where}: the first permit starts within one and a half screens (at ${seen.top}px, ${seen.panel}px of it the recommendations panel)`);
        assert.ok(seen.review >= 44, `${where}: the review button is a full touch target (${seen.review}px)`);
        if (seen.qr) assert.ok(Math.abs(seen.review - seen.qr) <= 1, `${where}: the review and QR buttons share one height (${seen.review} and ${seen.qr})`);
        if (lang === 'ar') {
          const left = data.reduce((t, re) => t.replace(re, ''), seen.text);
          assert.doesNotMatch(left, /[A-Za-z]/, `${where}: no English labels or units on the Arabic card (card text: "${seen.text}")`);
        } else assert.match(seen.text, /Location:/, `${where}: the English card keeps its labels (card text: "${seen.text}")`);
      }
      if (page.live) for (const [from, to] of [['ar', 'en'], ['en', 'ar']]) {
        await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
        await b.goto(page.path); await ui.language(from); await b.goto(page.path);
        await b.until(s => !!document.querySelector(s), `${page.path} ${from}: a permit card`, page.card);
        await ui.language(to); // switched on the open page, without reloading
        const other = to === 'en' ? '[\\u0600-\\u06FF]' : '[A-Za-z]';
        const clean = ([s, other, data]) => { const c = document.querySelector(s); if (!c) return false; let t = c.textContent; for (const d of data) t = t.split(d).join(''); return !new RegExp(other).test(t.replace(/PTW-\d+|\bQR\b/g, '')); };
        const names = [world.site.name, ...world.areas.map(a => a.name), ...Object.values(people).map(p => p.name)].filter(Boolean);
        await b.until(clean, `${page.path} ${from}->${to}: no word of the other language left on the card`, [page.card, other, names]);
      }
      await b.signOut();
    }
    await ui.expectNoCspViolation('review lists on a phone');
  } finally {
    await ui.stop();
  }
});
