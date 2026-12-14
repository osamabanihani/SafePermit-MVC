/* A5 D5, the two lookup fixes for Arabic that already existed (report 37, section 2.1):
   the controlled-resume introduction (its Arabic was filed under older English wording ending "Demo only.") and the sign-in password placeholder
   (its Arabic key existed but the input was not wired to it). Checked in the real UI in both languages. Every other untranslated string stays pending review. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const { pageSource } = require('./mvc-pages.cjs');
const www = path.resolve(__dirname, '../../src/SafePermit.Web/wwwroot');
const en = JSON.parse(fs.readFileSync(path.join(www, 'shared/locales/en.json'), 'utf8')), ar = JSON.parse(fs.readFileSync(path.join(www, 'shared/locales/ar.json'), 'utf8'));
const INTRO = 'Decide whether a stopped permit may go back into the review cycle. Closing the stop-work report is not enough on its own; this page records the HSE decision.';
const INTRO_AR = 'قرّر ما إذا كان يمكن إعادة تصريح موقوف إلى دورة المراجعة. إغلاق بلاغ الإيقاف وحده لا يكفي؛ هذه الصفحة تسجّل قرار السلامة.';
const PLACEHOLDER = 'Initial or current password', PLACEHOLDER_AR = 'كلمة المرور الأولية أو الحالية';

test('A5 D5: the locale entries are in place and match the existing Arabic', () => {
  assert.equal(en.runtime[INTRO], INTRO, 'English identity entry for the current wording');
  assert.equal(ar.runtime[INTRO], INTRO_AR, 'the existing Arabic, without the old demo-only sentence');
  const old = INTRO + ' Demo only.';
  assert.ok(ar.runtime[old] && ar.runtime[old].startsWith(INTRO_AR), 'the older entry is kept and the new Arabic is its text without the last sentence');
  assert.doesNotMatch(INTRO_AR, /للعرض التجريبي/);
  assert.equal(en.strings['auth.login.demo_password_placeholder'], PLACEHOLDER); assert.equal(ar.strings['auth.login.demo_password_placeholder'], PLACEHOLDER_AR);
  const login = pageSource('auth/login/index.html');
  assert.match(login, /id="password"[^>]*data-i18n-placeholder="auth\.login\.demo_password_placeholder"[^>]*placeholder="Initial or current password"|data-i18n-placeholder="auth\.login\.demo_password_placeholder"[^>]*placeholder="Initial or current password"/);
  assert.ok(pageSource('safety/controlled-resume/index.html').includes(INTRO + '<'), 'the Razor page still carries exactly this English text');
});

test('A5 D5: the Arabic shows in the Arabic UI and the English is unchanged', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5374 }), { b, people } = ui;
  try {
    const placeholder = () => b.eval(() => document.getElementById('password').placeholder);
    const intro = () => b.eval(() => { const e = [...document.querySelectorAll('main p')].find(x => /Decide whether a stopped permit|قرّر ما إذا كان يمكن إعادة تصريح موقوف/.test(x.textContent)); return e ? e.textContent.replace(/\s+/g, ' ').trim() : null; });

    // sign-in page, signed out
    await b.goto('/auth/login/'); await b.until(() => !!window.SafePermitI18n && !!document.getElementById('password'), 'sign-in page');
    await ui.language('en'); assert.equal(await placeholder(), PLACEHOLDER, 'English placeholder unchanged');
    await ui.language('ar'); assert.equal(await placeholder(), PLACEHOLDER_AR, 'Arabic placeholder from the existing key');
    assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
    await ui.language('en'); assert.equal(await placeholder(), PLACEHOLDER, 'switching back restores the English');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'ar')); await b.goto('/auth/login/'); await ui.delay(600);
    assert.equal(await placeholder(), PLACEHOLDER_AR, 'Arabic also after a fresh load');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'en'));

    // controlled-resume page, signed in as the Safety Officer
    await b.signIn(people.safety); await b.goto('/safety/controlled-resume/'); await b.until(() => !!window.SafePermitI18n && !!document.getElementById('permit'), 'resume page');
    await ui.language('en'); await ui.delay(300); assert.equal(await intro(), INTRO, 'English introduction unchanged');
    await ui.language('ar'); await ui.delay(400); assert.equal(await intro(), INTRO_AR, 'Arabic introduction');
    assert.doesNotMatch(await intro(), /[A-Za-z]{4,}/, 'no English word is left in the introduction');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'ar')); await b.goto('/safety/controlled-resume/'); await ui.delay(1200);
    assert.equal(await intro(), INTRO_AR, 'Arabic also after a fresh load');
    await ui.language('en'); await ui.delay(300); assert.equal(await intro(), INTRO, 'switching back restores the English');
    await ui.expectNoCspViolation('d5 lookups');
  } finally { await ui.stop(); }
});
