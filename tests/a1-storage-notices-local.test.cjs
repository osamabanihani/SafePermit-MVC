/* Release A ticket A1, the other half: the legacy browser-local mode (no server cookie) keeps its own truthful wording. In that mode records really are
   kept in this browser, so the notices that say so must still be shown. The server-mode half is tests/server/a1-storage-notices.test.cjs. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');
const { signInAs, signOut } = require('./helpers/local-account.cjs');
const www = path.resolve(__dirname, '../src/SafePermit.Web/wwwroot');
const read = file => fs.readFileSync(path.join(www, file), 'utf8');

test('A1: local mode keeps its browser-storage and simulation wording', { timeout: 180000 }, async () => {
  const b = await launch(www);
  const text = selector => b.eval(s => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(), selector);
  const until = async (fn, label) => { for (let i = 0; i < 160; i++) { try { if (await b.eval(fn)) return; } catch (_) { /* navigating */ } await b.delay(50); } throw Error('Timed out: ' + label); };
  try {
    await b.goto('/auth/login/');
    await b.eval(() => { localStorage.clear(); sessionStorage.clear(); });
    assert.equal(await b.eval(() => /safepermit_mode=server/.test(document.cookie)), false, 'this is the local harness');

    await signInAs(b, 'admin', '/admin/settings/');
    assert.match(await text('[data-i18n-text="admin.settings.configure_safepermit_defaults_notification_behavior_permit_control"]'), /^Saved in this browser only\./);
    await b.goto('/admin/dashboard/'); await until(() => !!document.querySelector('.spc-meta__badge'), 'admin cockpit');
    assert.equal(await text('.spc-meta__badge'), 'Local demo data');
    assert.match(await text('.spc-meta__note'), /stored in this browser/);
    await b.goto('/admin/profile/'); await until(() => !!document.querySelector('#password-settings .sp-password-local-note'), 'password panel');
    assert.match(await text('#password-settings .sp-password-local-note'), /^Local demonstration: password verification is limited to this browser\./);
    await signOut(b);

    await signInAs(b, 'safety', '/safety/risk-command-center/');
    assert.match(await text('#suite-storage-notice'), /^Demo records are stored only in this browser\./);
    assert.equal(await text('button.save[form="suite-form"]'), 'Save demo record');
    await b.goto('/safety/controlled-resume/');
    assert.equal(await text('#resumeReviewHeading'), 'HSE review (demo simulation)');
    await signOut(b);

    await b.goto('/pricing/'); await until(() => !!document.querySelector('[data-commercial-server-en]'), 'pricing');
    assert.equal(await text('[data-commercial-server-en]'), 'Online collection is not connected. Invoices and a hosted payment provider will be enabled through the backend.');
  } finally { await b.close(); }
});

test('A1: both wordings stay in the source, each behind the mode it is true for', () => {
  const server = /safepermit_mode=server/;
  for (const [file, local, live] of [
    ['shared/js/cockpit/cockpit-core.js', 'Local demo data', 'Server records'],
    ['shared/js/role-dashboard.js', 'Computed from permits stored in this browser (demo).', 'Computed from the permits your account can see on the SafePermit server.'],
    ['shared/js/profile-email.js', 'Local demo: this browser updates the sign-in email immediately.', 'Changing the sign-in email is not available in this version.'],
    ['shared/js/permit-state.js', 'No permit with this ID is stored in this browser demo.', 'No permit with this ID is available to your account.'],
    ['shared/js/permit-status.js', 'No stored record for this permit in this browser.', 'No record for this permit is available to your account.'],
    ['shared/js/session-sidebar.js', 'Found in this browser only.', 'From the records your account can see.'],
    ['admin/active-permits/active-permits.js', 'Prototype checks do not authorize site work.', 'These checks do not authorize site work.'],
    ['admin/review-permit/review-permit.js', 'unavailable in this browser demo', 'not available to your account'],
    ['worker/approval-tracking/approval-tracking.js', 'stored in this browser demo', 'available to your account'],
  ]) {
    const source = read(file);
    assert.ok(source.includes(local), file + ' keeps the local wording');
    assert.ok(source.includes(live), file + ' has the server wording');
    assert.match(source, server, file + ' chooses by the server-mode cookie');
  }
  // Drafts and read marks are browser-local in every mode; their wording is unchanged.
  assert.match(read('shared/js/permit-draft.js'), /Saved on this browser only\. Validation is still required before continuing\./);
  assert.match(read('worker/create-permit/basic-info/index.html'), /Your work is saved as a draft in this browser until you submit it\./);
  assert.match(read('admin/notifications/notifications.js'), /Read state saved on this browser\./);
  // Every new server phrase has an Arabic runtime translation and an English identity entry.
  const en = JSON.parse(read('shared/locales/en.json')).runtime, ar = JSON.parse(read('shared/locales/ar.json')).runtime;
  for (const phrase of ['Server records', 'No permits to show yet.', 'Save record', 'HSE review', 'Delete this record?',
    'Your permits, read from the SafePermit server for your signed-in account.', 'Permits your account is allowed to see, read from the SafePermit server.',
    'Computed from the permits your account can see on the SafePermit server.', 'Changing the sign-in email is not available in this version.',
    'Your password is checked and changed on the SafePermit server.', 'No permit with this ID is available to your account.',
    'The requested permit is not available to your account. No decision can be recorded.',
    'Safety records on this page are saved on the SafePermit server. No IoT feed is connected, and a recorded item does not authorize work.']) {
    assert.equal(en[phrase], phrase, 'English entry: ' + phrase);
    assert.ok(ar[phrase] && /\p{Script=Arabic}/u.test(ar[phrase]), 'Arabic entry: ' + phrase);
  }
});
