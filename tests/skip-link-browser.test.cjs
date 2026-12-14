/* Gap register A1: every page with a main landmark must offer a "Skip to main content" link as its FIRST Tab stop (keyboard and screen-reader users otherwise
   tab through the whole navigation on every page). It is visible only while focused, works in English and Arabic (RTL), in both themes, moves focus to the
   main landmark without changing the address, and is not added twice. Synthetic static pages only. */
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');

const PAGES = ['/about/', '/pricing/', '/contact/', '/request-demo/', '/auth/login/'];
const enter = b => b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' })
  .then(() => b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }));
const state = b => b.eval(() => {
  const a = document.activeElement, r = a.getBoundingClientRect(), cs = getComputedStyle(a);
  return { skip: a.classList.contains('sp-skip-link') || a.classList.contains('sc-skip'), text: a.textContent.trim(), left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: innerWidth,
    bg: cs.backgroundColor, fg: cs.color, count: document.querySelectorAll('.sp-skip-link,.sc-skip').length };
});
const luminance = css => { const [r, g, bl] = css.match(/\d+(\.\d+)?/g).slice(0, 3).map(Number).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * bl; };
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('A1: the skip link is the first Tab stop, readable, localized and lands on the main landmark', { timeout: 300000 }, async () => {
  const root = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot'), b = await launch(root);
  try {
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    for (const page of PAGES) {
      for (const lang of ['en', 'ar']) {
        await b.goto(page);
        await b.eval(l => { SafePermitI18n.setLanguage(l); }, lang); await b.eval(() => new Promise(r => setTimeout(r, 250)));
        await b.eval(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
        const before = await b.eval(() => location.href);
        await b.key('Tab'); await b.eval(() => new Promise(r => setTimeout(r, 350))); // the link slides in over 0.12 s
        const s = await state(b);
        assert.ok(s.skip, `${page} ${lang}: the first Tab stop is the skip link`);
        assert.equal(s.count, 1, `${page} ${lang}: exactly one skip link`);
        assert.equal(s.text, lang === 'ar' ? 'تخطَّ إلى المحتوى الرئيسي' : 'Skip to main content', `${page} ${lang}: localized text`);
        assert.ok(s.top >= 0 && s.bottom <= 900 && s.left >= 0 && s.right <= s.width, `${page} ${lang}: visible on screen while focused`);
        if (lang === 'ar') assert.ok(s.right > s.width / 2, `${page}: sits at the start edge in right-to-left`);
        assert.ok(contrast(s.bg, s.fg) >= 4.5, `${page} ${lang}: text contrast ${contrast(s.bg, s.fg).toFixed(2)}`);
        await enter(b); await b.eval(() => new Promise(r => setTimeout(r, 150)));
        const landed = await b.eval(() => ({ main: document.activeElement.matches('main,[role=main]'), href: location.href }));
        assert.ok(landed.main, `${page} ${lang}: focus moves to the main landmark`);
        assert.equal(landed.href, before, `${page} ${lang}: the address does not change`);
      }
    }
    // Dark theme: still readable.
    await b.goto('/about/'); await b.eval(() => { SafePermitTheme.setTheme('dark'); }); await b.eval(() => new Promise(r => setTimeout(r, 250)));
    await b.eval(() => { document.activeElement.blur(); }); await b.key('Tab'); await b.eval(() => new Promise(r => setTimeout(r, 350)));
    const dark = await state(b); assert.ok(dark.skip && contrast(dark.bg, dark.fg) >= 4.5, 'dark theme: readable');
    // A page that already has its own skip link (roles) is not given a second one.
    await b.goto('/roles/'); assert.equal(await b.eval(() => document.querySelectorAll('.sp-skip-link,.sc-skip').length), 1);
    // The owner entry redirects to the owner sign-in page, which has a main landmark: one link, no error.
    await b.goto('/platform-owner/'); assert.equal(await b.eval(() => document.querySelectorAll('.sp-skip-link').length), 1);
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
