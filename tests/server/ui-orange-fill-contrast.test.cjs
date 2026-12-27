/* Text on an orange fill stays readable in both themes. The accent orange takes the approved dark foreground; a light
   page colour inherited in dark mode reads at about 1.8:1 on it. Every visible element filled with the accent orange is
   checked on the worker dashboard (the "Correct and resubmit" action and the empty journey's "Open my work assignments"
   link), the Supervisor dashboard (the count on the stage that needs them) and the About page's closing call to action, in English and
   Arabic, light and dark. Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-orange-fill-contrast.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

/** In the page: every visible accent-filled element, with the contrast of each text it carries against the fill. */
function orangeTexts() {
  const parse = c => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const isAccent = c => c && c.a >= 0.99 && c.r === 255 && c.g === 155 && c.b === 81;
  const shown = e => e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && e.getBoundingClientRect().width > 0;
  const out = [];
  for (const fill of document.querySelectorAll('body *')) {
    if (!isAccent(parse(getComputedStyle(fill).backgroundColor)) || !shown(fill)) continue;
    const bg = parse(getComputedStyle(fill).backgroundColor);
    const walk = node => {
      for (const child of node.children) {
        const own = parse(getComputedStyle(child).backgroundColor);
        if (own && own.a > 0.05) continue; // a child with its own fill is judged on its own
        walk(child);
      }
      const text = [...node.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('').trim();
      if (!text || !shown(node)) return;
      const fg = parse(getComputedStyle(node).color);
      const mix = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) };
      const [l1, l2] = [lum(mix), lum(bg)].sort((x, y) => y - x);
      out.push({ fill: fill.className || fill.tagName, text: text.slice(0, 50), color: getComputedStyle(node).color, ratio: Math.round(((l1 + 0.05) / (l2 + 0.05)) * 100) / 100 });
    };
    walk(fill);
  }
  return out;
}

test('orange fills keep a readable dark foreground in light and dark themes', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5477 });
  const { b, people } = ui;
  try {
    await ui.permit('RETURNED');
    await ui.permit('PENDING_SUPERVISOR_REVIEW');
    await ui.desktop();
    const pages = [
      { who: people.worker, path: '/worker/dashboard/', ready: '.spc-item__action', expect: /Correct and resubmit|صحّح وأعد الإرسال/ },
      { who: people.other, path: '/worker/dashboard/', ready: '.spc-emptystate__action', expect: /Open my work assignments|فتح مهام العمل/ },
      { who: people.supervisor, path: '/supervisor/dashboard/', ready: '.spc-step.is-lead .spc-step__count', expect: /^\d+$/ },
      { who: people.supervisor, path: '/about/', ready: '.sp-about-cta h2', expect: /Ready to Make Safety Easier|مستعد لتبسيط السلامة/ },
    ];
    let signedIn = null;
    for (const page of pages) {
      if (signedIn !== page.who) { if (signedIn) await b.signOut(); await b.signIn(page.who); signedIn = page.who; }
      for (const lang of ['en', 'ar']) for (const theme of ['light', 'dark']) {
        const where = `${page.path} (${page.who.name}) ${lang} ${theme}`;
        await b.goto(page.path);
        await ui.language(lang); await ui.theme(theme);
        await b.until(s => !!document.querySelector(s), where + ': page ready', page.ready);
        await ui.delay(300);
        const seen = await b.eval(orangeTexts);
        assert.ok(seen.some(t => page.expect.test(t.text)), `${where}: the orange element is on the page (got ${JSON.stringify(seen.map(t => t.text))})`);
        for (const t of seen) assert.ok(t.ratio >= 4.5, `${where}: "${t.text}" on the orange fill (${t.fill}) reads at ${t.ratio}:1 with ${t.color}, needs 4.5:1`);
      }
    }
    await ui.expectNoCspViolation('orange fill contrast');
  } finally {
    await ui.stop();
  }
});
