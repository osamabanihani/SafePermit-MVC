/* Release A ticket A1: in server mode no page claims that server-backed records live only in this browser or are a simulation, in English or Arabic,
   after first load, after a language switch and after a refresh. Genuinely browser-local things (drafts, read marks) keep saying so.
   Real host on a throwaway database through the guarded harness; nothing here touches SafePermit_Dev.
   Run with: Configuration=Release node --test tests/server/a1-storage-notices.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const www = path.resolve(__dirname, '../../src/SafePermit.Web/wwwroot');
const arabic = JSON.parse(fs.readFileSync(path.join(www, 'shared/locales/ar.json'), 'utf8')).runtime;
const { pagesOf } = require('./mvc-pages.cjs');

// Wording that is false for a server-backed record. Checked against every visible text node.
const FALSE_EN = 'this browser|browser only|browser-local|browser demo|local demo|demo (only|records?|data|guidance)|\\(demo|demo\\)|simulation|prototype|frontend (demo|qa)|server authorization is not connected';
const FALSE_AR = 'المتصفح|تجريبية محلية|محاكاة|عرض محلي|عرض تجريبي محلي';
// Truthful statements about things that really are kept in the browser: wizard drafts, notification read marks and the profile picture.
const TRUE_LOCAL = 'saved as a draft in this browser|Saved on this browser only\\. Validation|Saving on this browser|Read state saved on this browser|too large for browser storage|Check browser storage|مسودة|المسودة|حالة القراءة|تخزين المتصفح';

const scan = ({ bad, fine }) => {
  const re = new RegExp(bad, 'i'), ok = new RegExp(fine, 'i'), found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const text = n.nodeValue.replace(/\s+/g, ' ').trim(); if (!text || !re.test(text) || ok.test(text)) continue;
    const e = n.parentElement; if (!e || e.closest('script,style,noscript,template')) continue;
    const style = getComputedStyle(e); if (e.getClientRects().length > 0 && style.visibility !== 'hidden' && style.display !== 'none') found.push(text.slice(0, 160));
  }
  return found;
};

test('A1: server-mode storage and simulation notices are truthful', { timeout: 1500000 }, async t => {
  const ui = await serverUi({ port: 5352 }), { b, people, sessions } = ui;
  const text = selector => b.eval(s => (document.querySelector(s)?.textContent || '').replace(/\s+/g, ' ').trim(), selector);
  const settle = () => ui.delay(400);
  // Sign in and wait for the dashboard's scripts, so a language switch never races the page load.
  const enter = async person => { await b.signIn(person); await b.until(() => !!window.SafePermitI18n && !!document.querySelector('.spc-meta__badge'), 'dashboard ready'); };
  const falseClaims = () => b.eval(scan, { bad: FALSE_EN + '|' + FALSE_AR, fine: TRUE_LOCAL });
  try {
    await ui.desktop();
    await ui.permit('ACTIVE', { title: 'A1 active record' }); // lists and dashboards have a real server record to describe

    await t.test('Admin settings say the server stores them, in English and Arabic, and keep no browser copy', async () => {
      const EN = 'Saved on the SafePermit server. Permit rules are fixed (approval order, risk limits, automatic expiry, a note on every decision). These settings change: the default and maximum length of new tasks, which Admin notifications you receive and when an expiry alert appears, and the support contact shown in the account menu.';
      const intro = '[data-i18n-text="admin.settings.configure_safepermit_defaults_notification_behavior_permit_control"]';
      await enter(people.admin); await b.goto('/admin/settings/'); await ui.language('en'); await settle();
      assert.equal(await text(intro), EN);
      await ui.language('ar'); await settle();
      assert.equal(await text(intro), arabic[EN]); assert.match(arabic[EN], /^تُحفظ على خادم SafePermit\./);
      await b.goto('/admin/settings/'); await settle(); // refresh keeps Arabic
      assert.equal(await text(intro), arabic[EN]);
      await ui.language('en'); await settle();
      assert.equal(await text(intro), EN);
      assert.equal(await b.eval(() => localStorage.getItem('safePermitAdminSettings')), null, 'no browser copy of the settings');
      assert.ok(await sessions.admin.get('/api/settings'), 'the settings are readable from the server');
      await b.signOut();
    });

    await t.test('Safety command center says its records are on the server, without demo wording', async () => {
      const EN = 'Safety records on this page are saved on the SafePermit server. No IoT feed is connected, and a recorded item does not authorize work.';
      await enter(people.safety); await b.goto('/safety/risk-command-center/'); await ui.language('en'); await settle();
      assert.equal(await text('#suite-storage-notice'), EN);
      assert.equal(await text('button.save[form="suite-form"]'), 'Save record');
      await ui.language('ar'); await settle();
      assert.equal(await text('#suite-storage-notice'), arabic[EN]);
      await b.goto('/safety/risk-command-center/'); await settle();
      assert.equal(await text('#suite-storage-notice'), arabic[EN]);
      await ui.language('en'); await settle();
      assert.equal(await text('#suite-storage-notice'), EN);
      assert.ok(Array.isArray(await sessions.safety.get('/api/safety/gates')), 'safety gates are read from the server');

      await b.goto('/safety/controlled-resume/'); await settle();
      assert.equal(await text('#resumeReviewHeading'), 'HSE review');
      await ui.language('ar'); await settle();
      assert.equal(await text('#resumeReviewHeading'), arabic['HSE review']);
      await ui.language('en'); await b.signOut();
    });

    await t.test('Dashboards, profile panels and missing-permit messages describe the server, not this browser', async () => {
      await enter(people.worker); await ui.language('en'); await settle();
      assert.equal(await text('.spc-meta__badge'), 'Server records');
      assert.equal(await text('.spc-meta__note'), 'Your permits, read from the SafePermit server for your signed-in account.');
      await b.goto('/worker/profile/'); await b.until(() => !!document.querySelector('#emailModeNote')?.textContent, 'profile panels'); await settle();
      assert.equal(await text('#emailModeNote'), 'Changing the sign-in email is not available in this version.');
      assert.equal(await text('#password-settings .sp-password-local-note'), 'Your password is checked and changed on the SafePermit server.');
      await ui.language('ar'); await settle();
      assert.equal(await text('#emailModeNote'), arabic['Changing the sign-in email is not available in this version.']);
      assert.equal(await text('#password-settings .sp-password-local-note'), arabic['Your password is checked and changed on the SafePermit server.']);
      await ui.language('en');
      await b.goto('/worker/permit-details/?id=PTW-999999'); await settle();
      assert.match(await text('body'), /No permit with this ID is available to your account\./);
      assert.deepEqual(await falseClaims(), []);
      await b.goto('/worker/approval-tracking/?id=PTW-999999'); await settle();
      assert.deepEqual(await falseClaims(), []);
      await b.signOut();
      await enter(people.supervisor); await settle();
      assert.equal(await text('.spc-meta__badge'), 'Server records');
      assert.equal(await text('.spc-meta__note'), 'Permits your account is allowed to see, read from the SafePermit server.');
      await b.signOut();
      await enter(people.admin); await b.goto('/admin/review-permit/?id=PTW-999999'); await settle();
      assert.deepEqual(await falseClaims(), []);
      await b.signOut();
    });

    await t.test('A wizard draft is still described as kept in this browser, and it really is', async () => {
      const made = await ui.task({ title: 'A1 draft truth' }), task = made.task || made;
      await enter(people.worker); await ui.language('en'); await b.goto('/worker/create-permit/basic-info/?task=' + task.id);
      await b.until(() => !!document.getElementById('draftState'), 'basic info controller'); await settle();
      // The wizard keeps its working copy in the browser until the final submit. Its draft status must never claim the draft is on the server.
      assert.doesNotMatch(await text('#draftState'), /server|الخادم/i);
      assert.deepEqual(await b.eval(scan, { bad: 'saved (on|to) the (SafePermit )?server|محفوظ(ة)? على الخادم', fine: '^$' }), []);
      assert.equal((await sessions.worker.get('/api/permits')).filter(p => p.taskId === task.id).length, 0, 'opening the wizard creates no server permit');
      await b.signOut();
    });

    await t.test('The contact form confirms delivery to the server, and public commercial pages make no "not connected" claim', async () => {
      await b.goto('/contact/'); await ui.language('en'); await settle();
      await b.eval(() => {
        const set = (id, value) => { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); };
        set('contactName', 'A1 Visitor'); set('contactEmail', 'a1.visitor@example.test'); set('contactMessageInput', 'A1 storage notice check message.');
        document.querySelector('[data-sp-contact-submit]').closest('form').requestSubmit();
      });
      await b.until(() => document.querySelector('form[data-state="saved"]') !== null, 'contact message saved');
      assert.equal(await text('#contactStatus'), 'Sent to the company administrators.');
      assert.ok((await sessions.admin.get('/api/admin/messages')).some(m => JSON.stringify(m).includes('A1 storage notice check message.')), 'the message reached the server inbox');
      await b.goto('/pricing/'); await ui.language('en'); await settle();
      assert.doesNotMatch(await text('main'), /not connected|through the backend/i);
      assert.match(await text('main'), /PayPal or card appears there only where it has been set up; bank transfer is always available\./);
      await b.goto('/request-demo/'); await settle();
      assert.doesNotMatch(await text('main'), /after delivery is connected/i);
      await ui.language('ar'); await settle();
      assert.doesNotMatch(await text('main'), /بعد ربط الإرسال/);
      await ui.language('en');
    });

    for (const [who, role] of [['worker', 'worker'], ['supervisor', 'supervisor'], ['safety', 'safety'], ['admin', 'admin']])
      await t.test(`No false storage or simulation wording on any ${role} page after load, language switch and refresh`, async () => {
        await enter(people[who]); await ui.language('en');
        const problems = [];
        const check = async (url, state) => { const hits = await falseClaims(); if (hits.length) problems.push(`${url} [${state}] ${hits.join(' | ')}`); };
        for (const url of pagesOf(role)) {
          await b.goto(url); await settle(); await check(url, 'en load');
          await ui.language('ar'); await settle(); await check(url, 'ar switch');
          await b.goto(url); await settle(); await check(url, 'ar refresh');
          await ui.language('en'); await settle(); await check(url, 'en switch back');
        }
        assert.deepEqual(problems, []);
        await b.signOut();
      });
  } finally { await ui.stop(); }
});
