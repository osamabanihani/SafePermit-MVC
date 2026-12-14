const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { launch, executable } = require('../tests/helpers/browser.cjs');
async function main() {
  const origin = process.argv[2];
  assert.match(origin, /^http:\/\/(localhost|127\.0\.0\.1):\d+\/$/);
  assert.ok(executable(), 'Installed Chrome or Edge is required; this test cannot be skipped.');
  const root = path.resolve(__dirname, '..');
  const out = path.join(root, 'docs/qa/mvc-browser');
  fs.mkdirSync(out, { recursive: true });
  const browser = await launch(root, { origin: origin.replace(/\/$/, '') });
  const observations = [];
  try {
    for (const language of ['en', 'ar']) {
      await browser.goto('/');
      await browser.eval(language => { localStorage.setItem('safePermitLanguage', language); }, language);
      for (const width of [1440, 390]) {
        await browser.command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 500 });
        await browser.goto('/');
        assert.equal(await browser.eval(() => document.documentElement.lang), language);
        assert.equal(await browser.eval(() => document.documentElement.dir), language === 'ar' ? 'rtl' : 'ltr');
        assert.equal(await browser.eval(() => !!document.querySelector('#scMain')), true);
        assert.equal(await browser.eval(() => !!document.querySelector('#shared-navbar nav')), true);
        const screenshot = await browser.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
        fs.writeFileSync(path.join(out, `home-${language}-${width}.png`), Buffer.from(screenshot.data, 'base64'));
        observations.push({ route: '/', language, width, navbarRendered: true });
      }
    }
    await browser.goto('/auth/login/');
    assert.ok(await browser.eval(() => !!document.querySelector('input[type="email"]') && !!document.querySelector('input[type="password"]')));
    assert.equal(browser.errors.length, 0, JSON.stringify(browser.errors));
    fs.writeFileSync(path.join(out, 'observations.json'), JSON.stringify({ origin, observations, loginRendered: true, scriptErrors: browser.errors }, null, 2));
    process.stdout.write(JSON.stringify({ homeChecks: observations.length, loginRendered: true, scriptErrors: browser.errors.length }) + '\n');
  } finally { await browser.close(); }
}
main().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
