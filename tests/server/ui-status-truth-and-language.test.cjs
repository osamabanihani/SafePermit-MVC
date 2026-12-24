/* What a page says about a permit must match its record, a refused Stop-Work must be unmistakable, and the Arabic pages must not fall
   back to English. Real host, real browser, a throwaway database.
   Run: Configuration=Release node --test tests/server/ui-status-truth-and-language.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('status truth, refused Stop-Work and language of the role pages', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5453 });
  const { b, people, sessions } = ui;
  const permits = {};
  const at = p => '?id=' + p.permitNumber + '&permit=' + p.permitNumber;
  const open = async (url, ready) => { await b.goto(url); await b.until(() => !!(window.SafePermitI18n && window.SafePermitI18n.isReady()), 'dictionary'); if (ready) await b.until(ready, 'page content'); };
  const flow = () => b.eval(() => [...document.querySelectorAll('.permit-flow__item')].map(n => ({
    state: n.classList.contains('is-complete') ? 'done' : n.classList.contains('is-current') ? 'current' : 'waiting',
    mark: n.querySelector(':scope > span').textContent.trim(), note: n.querySelector('small').textContent.trim() })));
  const mainText = () => b.eval(() => document.querySelector('main').innerText);
  try {
    for (const stage of ['PENDING_SUPERVISOR_REVIEW', 'PENDING_SAFETY_REVIEW', 'PENDING_ADMIN_APPROVAL', 'REJECTED', 'RETURNED', 'STOPPED', 'ACTIVE'])
      permits[stage] = (await ui.permit(stage, { title: 'Job ' + stage.toLowerCase().replaceAll('_', ' ') })).permit;
    await ui.desktop();

    for (const role of ['supervisor', 'safety']) await t.test(role + ': the approval steps follow the record', async () => {
      await b.signIn(people[role]); await ui.language('en');
      const states = async stage => { await open('/' + role + '/permit-details/' + at(permits[stage]), () => document.getElementById('permitId').textContent !== '—'); return flow(); };
      const expected = {
        PENDING_SUPERVISOR_REVIEW: ['done', 'current', 'waiting', 'waiting'], PENDING_SAFETY_REVIEW: ['done', 'done', 'current', 'waiting'],
        PENDING_ADMIN_APPROVAL: ['done', 'done', 'done', 'current'], ACTIVE: ['done', 'done', 'done', 'done'],
        REJECTED: ['done', 'current', 'waiting', 'waiting'], RETURNED: ['done', 'current', 'waiting', 'waiting'],
      };
      for (const [stage, want] of Object.entries(expected)) {
        const steps = await states(stage);
        assert.deepEqual(steps.map(s => s.state), want, stage);
        assert.deepEqual(steps.map(s => s.mark === '✓'), want.map(s => s === 'done'), stage + ' marks');
        if (stage === 'REJECTED') assert.equal(steps[1].note, 'Rejected here');
        if (stage === 'RETURNED') assert.equal(steps[1].note, 'Returned here');
        if (stage === 'ACTIVE') assert.match(steps[1].note, /Sam Supervisor/, 'the reviewer is named');
        assert.ok(!steps.some(s => /by —/.test(s.note)), stage + ' has no empty reviewer');
      }
      const stopped = await states('STOPPED');
      assert.equal(stopped[3].state, 'current'); assert.match(stopped[3].note, /^Stopped/);
      // The page before any script ran must not claim an approval either.
      const html = await b.eval(url => fetch(url).then(r => r.text()), '/' + role + '/permit-details/');
      assert.equal((html.match(/permit-flow__item is-complete/g) || []).length, 0);
      await b.signOut();
    });

    await t.test('worker: a Stop-Work that was not recorded says so in Arabic, keeps the reason and offers sign-in', async () => {
      await b.signIn(people.worker);
      await open('/worker/permit-details/' + at(permits.ACTIVE), () => !!document.querySelector('.sp-worker-stop textarea'));
      await ui.language('ar');
      await b.command('Network.clearBrowserCookies');
      await b.eval(() => { const f = document.querySelector('.sp-worker-stop form'); f.querySelector('textarea').value = 'رائحة غاز'; f.requestSubmit(); });
      await b.until(() => !!document.querySelector('.sp-worker-stop [role=alert]'), 'refusal shown');
      const seen = await b.eval(() => { const a = document.querySelector('.sp-worker-stop [role=alert]'), l = a.querySelector('a');
        return { text: a.textContent, href: l && l.getAttribute('href'), target: l && l.target, reason: document.querySelector('.sp-worker-stop textarea').value, retry: !document.querySelector('.sp-worker-stop button').disabled }; });
      assert.match(seen.text, /لم يُسجَّل إيقاف العمل/); assert.match(seen.text, /أبلغ المشرف/);
      assert.ok(!/Sign in to continue/.test(seen.text));
      assert.match(seen.href, /auth\/login\//); assert.equal(seen.target, '_blank');
      assert.equal(seen.reason, 'رائحة غاز'); assert.equal(seen.retry, true);
      assert.equal((await sessions.admin.get('/api/permits/' + permits.ACTIVE.id)).status, 'ACTIVE');
      await ui.language('en');
      assert.match(await b.eval(() => document.querySelector('.sp-worker-stop [role=alert]').textContent), /Stop-Work was NOT recorded/);
      await b.goto('/auth/login/');
    });

    for (const [role, arabic, english] of [['supervisor', /تصريح بانتظار مراجعتك/, /Permit awaiting your review/], ['admin', /جاهز للاعتماد النهائي/, /Ready for final approval/], ['safety', /تصريح بانتظار مراجعة السلامة/, /Permit awaiting Safety Review/]])
      await t.test(role + ': the notification list follows a language switch without a reload', async () => {
        await b.signIn(people[role]); await ui.language('ar');
        await open('/' + role + '/notifications/'); await ui.delay(1100);
        const list = () => b.eval(() => (document.getElementById('notificationsList') || document.getElementById('notificationList')).innerText);
        assert.match(await list(), arabic);
        await ui.language('en'); await ui.delay(1100);
        const after = await list();
        assert.match(after, english); assert.ok(!/[ء-ي٠-٩]/.test(after), after.slice(0, 300));
        await ui.language('ar'); await ui.delay(1100);
        const back = await list(); assert.match(back, arabic);
        for (const phrase of [/resume needs HSE review/, /Open Controlled Resume/, /Pending Safety Review/, /cannot resume until/, / PM| AM/]) assert.ok(!phrase.test(back), String(phrase));
        await ui.language('en'); await b.goto('/' + role + '/dashboard/'); await b.signOut();
      });

    await t.test('Arabic pages show no leftover English labels or internal codes', async () => {
      const check = async (role, url, forbidden, wait = 1300) => {
        await open(url); await ui.delay(wait);
        const text = await mainText();
        for (const phrase of forbidden) assert.ok(!phrase.test(text), url + ' still shows ' + phrase);
      };
      const visit = async (role, pages) => { await b.signIn(people[role]); await ui.language('ar'); for (const [url, forbidden] of pages) await check(role, url, forbidden); await ui.language('en'); await b.goto('/' + role + '/dashboard/'); await b.signOut(); };
      const codes = [/\bppe\b/, /\bloto\b/, /housekeeping/];
      await b.eval(() => 0);
      await visit('safety', [
        ['/safety/controlled-resume/' + at(permits.STOPPED), [/task Id/, /permit Number/, /\bactor\b/, /PERMIT_[A-Z]/, /PENDING_[A-Z]/, /\d{4}-\d\d-\d\dT/]],
        ['/safety/permit-details/' + at(permits.ACTIVE), [/Supervisor approved/, /Approved by/, /Worker:/, ...codes]],
        ['/safety/review-permit/' + at(permits.PENDING_SAFETY_REVIEW), [/Optional/, /Worker:/, ...codes]],
      ]);
      await visit('supervisor', [['/supervisor/permit-details/' + at(permits.ACTIVE), [/Approved by/, /Worker:/, ...codes]], ['/supervisor/review-permit/' + at(permits.PENDING_SUPERVISOR_REVIEW), [/Worker:/, ...codes]]]);
      await visit('admin', [['/admin/active-permits/', [/On hold/, /Resumption requires/]], ['/admin/users/', [/Reset password/, /Just now/]], ['/admin/review-permit/' + at(permits.PENDING_ADMIN_APPROVAL), [/Worker:/, ...codes]]]);
      await visit('worker', [['/worker/approval-tracking/' + at(permits.PENDING_SAFETY_REVIEW), [/submitted the permit for/, /Safety Officer/, /Assigned reviewer/]]]);
    });

    await t.test('an unknown address shows the site page with status 404, and the API stays untouched', async () => {
      for (const url of ['/no-such-page/', '/a/b/c/d/']) {
        const r = await b.eval(u => fetch(u, { headers: { Accept: 'text/html' } }).then(async r => ({ status: r.status, text: await r.text() })), url);
        assert.equal(r.status, 404); assert.match(r.text, /Page not found/);
      }
      const api = await b.eval(() => fetch('/api/no-such-thing').then(async r => ({ status: r.status, text: await r.text() })));
      assert.equal(api.status, 404); assert.ok(!/<html/i.test(api.text));
      await b.goto('/a/b/c/d/'); await ui.language('ar'); await ui.delay(300);
      const page = await b.eval(() => ({ h1: document.querySelector('h1').textContent, styled: getComputedStyle(document.querySelector('.error-card')).display, home: document.querySelector('.error-actions a').href }));
      assert.match(page.h1, /[ء-ي]/); assert.match(page.home, /\/index\.html$/); assert.ok(!/\/a\//.test(page.home));
    });
  } finally { await ui.stop(); }
});
