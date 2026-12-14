/* A5 follow-up fixes, in a real browser against a real host on a throwaway database.
   D4: an empty support email must not block saving unrelated Admin settings; an address that is entered must still be valid.
   D6: the request-a-demo button reads "Submit demo request" (Arabic: إرسال طلب العرض التجريبي) and the request still reaches the Platform Owner inbox. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('A5 D4: the support email is optional on the Admin settings page, and an entered address is still validated', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5371 }), { b, people, sessions } = ui;
  try {
    const error = () => b.eval(() => document.getElementById('supportEmailError').textContent);
    const field = value => b.eval(v => { const e = document.getElementById('supportEmail'); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    const choose = value => b.eval(v => { const e = document.getElementById('defaultPermitValidity'); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }, value);
    const save = async () => { await b.eval(() => document.getElementById('saveSettingsButton').click()); await ui.delay(1800); };
    const stored = () => sessions.admin.get('/api/settings');
    await b.signIn(people.admin); await b.goto('/admin/settings/');
    await b.until(() => !!document.getElementById('defaultPermitValidity') && document.getElementById('defaultPermitValidity').options.length > 1, 'settings form');
    await ui.delay(800);

    // 1. fresh installation: the field loads empty and an unrelated change saves
    assert.equal(await b.eval(() => document.getElementById('supportEmail').value), '', 'the field loads empty on a fresh installation');
    assert.equal((await stored()).supportEmail, null);
    await choose('12'); await save();
    assert.equal(await error(), '', 'no support-email error when the field is empty');
    let s = await stored(); assert.equal(s.defaultPermitValidity, 12, 'the unrelated change was saved'); assert.equal(s.supportEmail, null);
    await b.goto('/admin/settings/'); await b.until(() => document.getElementById('defaultPermitValidity').value === '12', 'value survives a reload');

    // 2. an invalid address is still rejected, and the refused save changes nothing
    await choose('4'); await field('not-an-email'); await save();
    assert.equal(await error(), 'Enter a valid support email address.');
    assert.equal(await b.eval(() => document.getElementById('supportEmail').classList.contains('is-invalid')), true);
    s = await stored(); assert.equal(s.defaultPermitValidity, 12, 'nothing was stored by the refused save'); assert.equal(s.supportEmail, null);

    // 3. a valid address saves, and the error clears
    await field('help@demo.safepermit.test'); await save();
    assert.equal(await error(), '');
    s = await stored(); assert.equal(s.supportEmail, 'help@demo.safepermit.test'); assert.equal(s.defaultPermitValidity, 4);

    // 4. clearing it again saves as "none"
    await field(''); await save();
    assert.equal(await error(), '');
    assert.equal((await stored()).supportEmail, null);
    await ui.expectNoCspViolation('settings');
  } finally { await ui.stop(); }
});

test('A5 D6: "Submit demo request" reaches the Platform Owner inbox', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5372 }), { b, host } = ui;
  try {
    const response = await fetch(host.origin + '/request-demo/');
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.doesNotMatch(html, /preview request/i, 'the stale "preview request" wording is gone from the page source');
    assert.match(html, />Submit demo request</); assert.match(html, /JavaScript is needed to submit this demo request/);
    const button = () => b.eval(() => document.querySelector('form [type=submit]').textContent.trim());
    await b.goto('/request-demo/'); await b.until(() => !document.querySelector('form [type=submit]').disabled, 'form ready');
    assert.equal(await button(), 'Submit demo request');
    assert.doesNotMatch(await b.eval(() => document.querySelector('main').innerText), /preview/i, 'no "preview" wording on the page');
    await ui.language('ar'); await ui.delay(300);
    assert.equal(await button(), 'إرسال طلب العرض التجريبي');
    await ui.language('en'); await ui.delay(300);

    const fill = (id, v) => b.eval(({ id, v }) => { const e = document.getElementById(id) || document.querySelector('[name=' + id + ']'); if (e.type === 'checkbox') { if (!e.checked) e.click(); } else { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); } }, { id, v });
    for (const [id, v] of [['company', 'Submit Wording Co'], ['name', 'Demo Requester'], ['email', 'requester@demo.safepermit.test'], ['phone', '0790001111'], ['sites', '2'], ['people', '40'], ['needs', 'A5 follow-up: synthetic request for a demonstration.'], ['consent', true]]) await fill(id, v);
    await b.eval(() => document.querySelector('form [type=submit]').click());
    await b.until(() => /Request received\. Reference:/.test(document.body.innerText), 'confirmation');

    const owner = host.createOwner();
    await b.goto('/platform-owner/login/'); await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner form');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname) && !document.getElementById('ownerContent').hidden, 'owner dashboard');
    await b.goto('/platform-owner/requests/');
    await b.until(() => /Submit Wording Co/.test(document.body.innerText), 'the request in the Platform Owner inbox');
    await ui.expectNoCspViolation('request-demo');
  } finally { await ui.stop(); }
});
