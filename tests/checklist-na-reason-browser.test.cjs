const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
// G02: "Not applicable" on a mandatory checklist item needs a written reason in the worker wizard (like "No").
// Optional items stay free. Arabic wording of the prompt is unreviewed.
test('Safety checklist wizard: a mandatory item marked not applicable needs a written reason', { timeout: 180000 }, async t => {
  const b = await launch(path.resolve(__dirname, '../src/SafePermit.Web/wwwroot'));
  b.on('Page.javascriptDialogOpening', () => { b.command('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
  const KEY = 'safePermitDraftSafetyChecklist';
  async function open(lang) {
    await b.goto('/auth/login/');
    await b.eval(l => { localStorage.clear(); localStorage.setItem('safePermitLanguage', l); }, lang);
    await b.goto('/worker/create-permit/safety-checklist/');
    await b.delay(300);
  }
  const answerAllYes = () => b.eval(() => {
    for (const name of new Set([...document.querySelectorAll('input[type=radio]')].map(r => r.name))) {
      document.querySelector('input[name="' + name + '"][value="yes"]').click();
    }
  });
  const pick = (name, value) => b.eval(a => document.querySelector('input[name="' + a.name + '"][value="' + a.value + '"]').click(), { name, value });
  const state = name => b.eval(n => {
    const item = document.querySelector('.checklist-item[data-item="' + n + '"]');
    return { noteHidden: item.querySelector('.checklist-item__note').hidden, error: item.querySelector('.checklist-error').textContent, hasError: item.classList.contains('has-error') };
  }, name);
  const submit = () => b.eval(() => { if (!workerConfirmation.checked) workerConfirmation.click(); document.getElementById('checklistForm').requestSubmit(); });
  const saved = () => b.eval(k => localStorage.getItem(k), KEY);
  try {
    await t.test('mandatory not applicable shows the reason box and blocks saving until a reason is written', async () => {
      await open('en');
      await answerAllYes();
      await pick('loto', 'na');
      let s = await state('loto');
      assert.equal(s.noteHidden, false);
      assert.match(s.error, /why this mandatory item does not apply/i);
      await submit(); await b.delay(300);
      s = await state('loto');
      assert.equal(s.hasError, true);
      assert.equal(await saved(), null);
      await b.eval(() => {
        const t = document.querySelector('.checklist-item[data-item="loto"] textarea');
        t.value = '   '; t.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.match((await state('loto')).error, /why this mandatory item does not apply/i);
      await b.eval(() => {
        const t = document.querySelector('.checklist-item[data-item="loto"] textarea');
        t.value = 'No stored energy on this task'; t.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.equal((await state('loto')).error, '');
      await submit(); await b.delay(500);
      const stored = JSON.parse(await saved());
      const loto = stored.answers.find(a => a.item === 'loto');
      assert.equal(loto.answer, 'na');
      assert.equal(loto.comment, 'No stored energy on this task');
    });
    await t.test('an optional item marked not applicable needs no reason and shows no reason box', async () => {
      await open('en');
      await answerAllYes();
      await pick('lighting', 'na');
      const s = await state('lighting');
      assert.equal(s.noteHidden, true);
      assert.equal(s.error, '');
      await submit(); await b.delay(500);
      assert.equal(JSON.parse(await saved()).answers.find(a => a.item === 'lighting').answer, 'na');
    });
    await t.test('Arabic shows the Arabic prompt (unreviewed wording) and blocks saving', async () => {
      await open('ar');
      await answerAllYes();
      await pick('loto', 'na');
      const s = await state('loto');
      assert.equal(s.noteHidden, false);
      assert.match(s.error, /[؀-ۿ]/);
      await submit(); await b.delay(300);
      assert.equal(await saved(), null);
    });
  } finally { await b.close(); }
});
