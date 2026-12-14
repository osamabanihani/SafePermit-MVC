const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
// G03: a starting risk score already at the minimum (1) cannot be reduced, so a residual of 1 is accepted in the worker wizard.
// Every other equal or higher residual is still refused. The Arabic impact wording is unreviewed.
test('Risk wizard: a starting score of 1 stays acceptable, other unreduced scores do not', { timeout: 180000 }, async t => {
  const b = await launch(path.resolve(__dirname, '../src/SafePermit.Web/wwwroot'));
  b.on('Page.javascriptDialogOpening', () => { b.command('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}); });
  const KEY = 'safePermitDraftRiskAssessment';
  async function open(lang) {
    await b.goto('/auth/login/');
    await b.eval(l => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('safePermitLanguage', l); }, lang);
    await b.goto('/worker/create-permit/risk-assessment/');
    await b.delay(300);
    if (!(await b.eval(() => document.querySelectorAll('.hazard-card').length))) await b.eval(() => document.getElementById('addHazardButton').click());
  }
  const fill = v => b.eval(values => {
    const card = document.querySelector('.hazard-card');
    for (const [selector, value] of Object.entries({
      '.hazard-name': 'QA pinch-point hazard', '.control-measures': 'QA documented control, responsible technician and verification before review.',
      '.initial-likelihood': String(values[0]), '.initial-severity': String(values[1]), '.residual-likelihood': String(values[2]), '.residual-severity': String(values[3])
    })) { const input = card.querySelector(selector); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); input.dispatchEvent(new Event('change', { bubbles: true })); }
  }, v);
  const submit = async () => { await b.eval(() => document.getElementById('riskForm').requestSubmit()); await b.delay(500); };
  const saved = () => b.eval(k => localStorage.getItem(k), KEY);
  const policyError = () => b.eval(() => !!document.querySelector('.has-risk-policy-error'));
  try {
    await t.test('1x1 to 1x1 is accepted and saved', async () => {
      await open('en');
      await fill([1, 1, 1, 1]);
      const impact = await b.eval(() => document.querySelector('.risk-control-impact').textContent);
      assert.match(impact, /already at the minimum/i);
      await submit();
      assert.equal(await policyError(), false);
      assert.notEqual(await saved(), null);
    });
    await t.test('a starting score of 2 that stays 2 is still refused and not saved', async () => {
      await open('en');
      await fill([1, 2, 1, 2]);
      await submit();
      assert.equal(await policyError(), true);
      assert.equal(await saved(), null);
    });
    await t.test('1x1 to a higher residual is still refused', async () => {
      await open('en');
      await fill([1, 1, 1, 2]);
      await submit();
      assert.equal(await policyError(), true);
      assert.equal(await saved(), null);
    });
    await t.test('Arabic shows the Arabic minimum-score note (unreviewed wording)', async () => {
      await open('ar');
      await fill([1, 1, 1, 1]);
      const impact = await b.eval(() => document.querySelector('.risk-control-impact').textContent);
      assert.match(impact, /حدها الأدنى/);
    });
  } finally { await b.close(); }
});
