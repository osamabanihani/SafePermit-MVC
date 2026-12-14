/* Release A ticket A2, the A1 follow-up: the text written in four pages' own HTML names no storage place and no demo, so a page whose script has not run
   says nothing false in either mode. The script then states what is true for its mode. This file checks the HTML and the local mode; the server mode is
   covered by tests/server/a1-storage-notices.test.cjs and tests/server/a2-demo-disclosure.test.cjs. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
const { signInAs, signOut } = require('./helpers/local-account.cjs');
const www = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot');
const read = file => fs.readFileSync(path.join(www, file), 'utf8');
const FALSE_EITHER_WAY = /this browser|browser only|demo|simulation|prototype|SafePermit server|المتصفح|محاكاة|تجريب|الخادم/i;
const KEY = 'admin.settings.configure_safepermit_defaults_notification_behavior_permit_control';

test('A2: the four static fallbacks are mode-neutral in the HTML and in both locale files', () => {
  const suite = read('safety/risk-command-center/index.html').match(/id="suite-storage-notice">([^<]*)</)[1];
  assert.equal(suite, 'No IoT feed is connected, and a recorded item does not authorize work.');
  const resume = read('safety/controlled-resume/index.html').match(/id="resumeReviewHeading">([^<]*)</)[1];
  assert.equal(resume, 'HSE review');
  const settings = read('admin/settings/index.html').match(new RegExp(`data-i18n-text="${KEY}">([^<]*)<`))[1].trim();
  assert.match(settings, /^Permit rules are fixed \(/);
  const verify = read('permit-verify/index.html'), warning = verify.match(/<div class="warn">(.*?)<\/div>/s)[1];
  assert.match(warning, /^<strong>UNVERIFIED<\/strong><p>This page does not validate permit approval, authorization, work status, or site conditions\. Do not begin or resume work based on this QR code\.<\/p>$/);
  assert.doesNotMatch(verify, /production QR verification endpoint/);
  for (const text of [suite, resume, settings, warning]) assert.doesNotMatch(text, FALSE_EITHER_WAY, text);

  const en = JSON.parse(read('shared/locales/en.json')), ar = JSON.parse(read('shared/locales/ar.json'));
  assert.equal(en.strings[KEY], settings, 'the English entry is the page text');
  assert.match(ar.strings[KEY], /^قواعد التصاريح ثابتة/);
  assert.doesNotMatch(en.strings[KEY] + ar.strings[KEY], FALSE_EITHER_WAY);
  // The local wording the scripts now set has its Arabic, as before.
  for (const phrase of ['Saved in this browser only. ' + settings, suite]) {
    assert.equal(en.runtime[phrase], phrase, 'English entry: ' + phrase.slice(0, 40));
    assert.ok(/\p{Script=Arabic}/u.test(ar.runtime[phrase] || ''), 'Arabic entry: ' + phrase.slice(0, 40));
  }
  assert.match(ar.runtime['Saved in this browser only. ' + settings], /^تُحفظ في هذا المتصفح فقط\. قواعد التصاريح ثابتة/);
  // The demonstration disclosure is the server's: no page, script or locale file carries it, and nothing in the browser reads a demo switch.
  for (const file of ['shared/js/i18n.js', 'shared/js/shared.js', 'shared/js/language-init.js', 'shared/locales/en.json', 'shared/locales/ar.json', 'index.html', 'auth/login/index.html', 'permit-verify/index.html'])
    assert.doesNotMatch(read(file), /sp-demo-disclosure|This is a demonstration environment|Not for Real Work Authorization|هذه بيئة عرض تجريبي|غير مخصص لتصاريح العمل الفعلية/, file);
});

test('A2: the local harness still shows its own browser-demo wording after the script runs, in English and Arabic', { timeout: 180000 }, async () => {
  const b = await launch(www);
  const text = selector => b.eval(s => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(), selector);
  const until = async (fn, label) => { for (let i = 0; i < 160; i++) { try { if (await b.eval(fn)) return; } catch (_) { /* navigating */ } await b.delay(50); } throw Error('Timed out: ' + label); };
  const language = async code => { await b.eval(c => window.SafePermitI18n.setLanguage(c), code); await b.delay(250); };
  try {
    await b.goto('/auth/login/');
    await b.eval(() => { localStorage.clear(); sessionStorage.clear(); });
    assert.equal(await b.eval(() => /safepermit_mode=server/.test(document.cookie)), false, 'this is the local harness');

    await b.goto('/permit-verify/?id=PTW-000001'); await until(() => !!document.querySelector('.warn strong'), 'verify page');
    assert.equal(await text('.warn strong'), 'DEMO · UNVERIFIED');
    assert.match(await text('main'), /A production QR verification endpoint must authenticate the source and retrieve current permit status from a trusted backend\./);
    assert.equal(await b.eval(() => document.querySelectorAll('[data-sp-demo-disclosure]').length), 0, 'the static site never adds the server disclosure');

    await signInAs(b, 'admin', '/admin/settings/');
    const intro = `[data-i18n-text="${KEY}"]`;
    assert.match(await text(intro), /^Saved in this browser only\. Permit rules are fixed \(/);
    await language('ar');
    assert.match(await text(intro), /^تُحفظ في هذا المتصفح فقط\. قواعد التصاريح ثابتة/);
    await language('en');
    assert.match(await text(intro), /^Saved in this browser only\./);
    await signOut(b);

    await signInAs(b, 'safety', '/safety/risk-command-center/');
    assert.match(await text('#suite-storage-notice'), /^Demo records are stored only in this browser\./);
    await language('ar');
    assert.match(await text('#suite-storage-notice'), /^تُحفظ السجلات التجريبية في هذا المتصفح فقط/);
    await language('en');
    await b.goto('/safety/controlled-resume/');
    assert.equal(await text('#resumeReviewHeading'), 'HSE review (demo simulation)');
    await signOut(b);
  } finally { await b.close(); }
});
