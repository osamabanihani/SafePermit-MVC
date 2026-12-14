/* Gap register A1 on the four signed-in workspaces: the skip link is the first Tab stop (before the sidebar), lands on <main>, keeps the address, works in Arabic
   RTL and at phone width, and does not shift the page. Synthetic harness data only; screenshots go to the git-ignored docs/qa folder. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('A1: signed-in pages start with a working skip link in both languages', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5387 }), { b, people } = ui;
  const out = path.resolve('docs/qa/gap-register-a1'); fs.mkdirSync(out, { recursive: true });
  const wait = ms => b.eval(m => new Promise(r => setTimeout(r, m)), ms);
  const enter = () => b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }).then(() => b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }));
  try {
    const roles = [['worker', '/worker/dashboard/'], ['supervisor', '/supervisor/dashboard/'], ['safety', '/safety/dashboard/'], ['admin', '/admin/dashboard/']];
    for (const [role, page] of roles) {
      await b.signIn(people[role]);
      for (const [lang, theme, size] of [['en', 'light', [1280, 900]], ['ar', 'dark', [390, 844]]]) {
        await ui.language(lang); await ui.theme(theme);
        await b.command('Emulation.setDeviceMetricsOverride', { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
        await b.goto(page); await ui.language(lang); await wait(300);
        const before = await b.eval(() => ({ href: location.href, height: document.documentElement.scrollHeight }));
        await b.eval(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
        await b.key('Tab'); await wait(350);
        const s = await b.eval(() => { const a = document.activeElement, r = a.getBoundingClientRect(); return { skip: a.classList.contains('sp-skip-link'), text: a.textContent.trim(), first: a === document.body.firstElementChild, top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: innerWidth, h: document.documentElement.scrollHeight }; });
        assert.ok(s.skip && s.first, `${role} ${lang}: the skip link is first in the page and first in the Tab order`);
        assert.equal(s.text, lang === 'ar' ? 'تخطَّ إلى المحتوى الرئيسي' : 'Skip to main content');
        assert.ok(s.top >= 0 && s.left >= 0 && s.right <= s.w && s.bottom <= size[1], `${role} ${lang}: fully visible while focused`);
        assert.equal(s.h, before.height, `${role} ${lang}: showing the link does not change the page height`);
        const shot = await b.command('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.join(out, `${role}-${lang}-${theme}.png`), Buffer.from(shot.data, 'base64'));
        await enter(); await wait(150);
        const landed = await b.eval(() => ({ main: document.activeElement.matches('main,[role=main]'), href: location.href }));
        assert.ok(landed.main, `${role} ${lang}: focus lands on the main landmark`);
        assert.equal(landed.href, before.href, `${role} ${lang}: the address is unchanged`);
        await b.key('Tab'); await wait(100);
        assert.ok(await b.eval(() => !document.activeElement.classList.contains('sp-skip-link') && document.activeElement !== document.body), `${role} ${lang}: Tab continues from the main landmark`);
      }
      await b.signOut();
    }
    await ui.expectNoCspViolation('skip link roles');
  } finally { await ui.stop(); }
});
