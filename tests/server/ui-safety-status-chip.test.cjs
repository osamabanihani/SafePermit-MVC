/* The permit status in the dark header of the Safety Officer's permit details is readable in every state and both themes.
   Every status paints its own solid background, as on the Supervisor's permit details, so the words never take the page's
   dark text colour on the dark header. Active is green; Stopped and Rejected are red; Returned for Correction has the
   warning colour; Approved, the pending stages and Closed use the plain surface chip and never look like Active, Stopped
   or Returned. Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-safety-status-chip.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('safety permit details: the header status is readable in every state, light and dark', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5461 });
  const { b, people } = ui;
  const stages = ['ACTIVE', 'APPROVED', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'STOPPED', 'REJECTED', 'RETURNED', 'CLOSED'];
  const labels = { ACTIVE: 'Active', APPROVED: 'Approved', PENDING_SAFETY_REVIEW: 'Pending Safety Review', PENDING_ADMIN_APPROVAL: 'Pending Admin Approval', STOPPED: 'Stopped', REJECTED: 'Rejected', RETURNED: 'Returned for Correction', CLOSED: 'Closed' };
  // The status chip's own colours: its text against its own background, and whether that background hides what is behind it.
  const chip = () => b.eval(() => {
    const el = document.getElementById('permitStatus'), s = getComputedStyle(el);
    const rgba = v => { const n = v.match(/[\d.]+/g).map(Number); return [n[0], n[1], n[2], n.length > 3 ? n[3] : 1]; };
    const lum = c => c.slice(0, 3).reduce((sum, x, i) => { x /= 255; return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); }, 0);
    const fg = rgba(s.color), bg = rgba(s.backgroundColor), a = fg[3];
    const ink = [0, 1, 2].map(i => fg[i] * a + bg[i] * (1 - a));
    const l1 = lum(ink), l2 = lum(bg);
    const r = el.getBoundingClientRect();
    return { text: el.textContent.trim(), background: s.backgroundColor, alpha: bg[3], ratio: +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2), visible: r.width > 0 && r.height > 0 };
  });
  try {
    const permits = {};
    for (const stage of stages) permits[stage] = (await ui.permit(stage)).permit;
    await ui.desktop();
    await b.signIn(people.safety);
    const seen = {};
    for (const lang of ['ar', 'en']) for (const theme of ['light', 'dark']) for (const stage of stages) {
      const number = permits[stage].permitNumber;
      await b.goto('/safety/permit-details/?id=' + encodeURIComponent(number));
      await ui.language(lang); await ui.theme(theme);
      await b.until(n => document.getElementById('permitId')?.textContent.trim() === n, 'details of ' + number, number);
      // English names the exact status; Arabic only has to be translated (the Arabic wording is owned by the locale file).
      if (lang === 'en') await b.until(w => document.getElementById('permitStatus').textContent.trim() === w, `${stage} label in English`, labels[stage]);
      else await b.until(() => /[\u0600-\u06FF]/.test(document.getElementById('permitStatus').textContent), `${stage} label in Arabic`);
      const c = await chip();
      const where = `${stage} ${lang} ${theme}`;
      assert.ok(c.visible, where + ': the status is laid out');
      assert.ok(c.alpha >= 0.99, `${where}: the status paints its own solid background on the dark header (got ${c.background})`);
      assert.ok(c.ratio >= 4.5, `${where}: the status words are readable against their background (contrast ${c.ratio}, needs 4.5)`);
      seen[`${theme}:${stage}`] = c.background;
    }
    for (const theme of ['light', 'dark']) {
      const bg = stage => seen[`${theme}:${stage}`];
      assert.equal(bg('STOPPED'), bg('REJECTED'), theme + ': Stopped and Rejected share the stop colour');
      assert.notEqual(bg('STOPPED'), bg('ACTIVE'), theme + ': Stopped never looks like Active');
      assert.notEqual(bg('APPROVED'), bg('ACTIVE'), theme + ': Approved never shares the colour of Active');
      assert.equal(bg('PENDING_SAFETY_REVIEW'), bg('PENDING_ADMIN_APPROVAL'), theme + ': the pending stages share one colour');
      assert.notEqual(bg('STOPPED'), bg('APPROVED'), theme + ': Stopped is marked apart from Approved');
      assert.notEqual(bg('STOPPED'), bg('PENDING_SAFETY_REVIEW'), theme + ': Stopped is marked apart from a pending review');
      assert.notEqual(bg('RETURNED'), bg('APPROVED'), theme + ': Returned for Correction is marked apart from Approved');
      assert.notEqual(bg('RETURNED'), bg('STOPPED'), theme + ': Returned for Correction is marked apart from Stopped');
    }
    await ui.expectNoCspViolation('safety permit details');
  } finally {
    await ui.stop();
  }
});
