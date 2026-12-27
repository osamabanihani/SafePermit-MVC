/* A Supervisor decision that fails says why in the page language, like the Safety and Admin review pages, never the raw
   browser or server text ("Failed to fetch", "Sign in to continue.", "This permit changed meanwhile…"). Three failures:
   no connection, an ended session, and a permit another session decided first. A rule the server names (checklist,
   schedule, assignment, a second step by one person) keeps its own reason in the page language instead of the shared
   "record changed" wording; those replies are stood in for at the page's fetch. Each time the comment and the choice stay,
   no success is shown and the permit stage does not change. Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-supervisor-review-errors.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('supervisor review: a failed decision explains itself in the page language', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5469 });
  const { b, people, sessions } = ui;
  const offline = on => b.command('Network.emulateNetworkConditions', { offline: on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  const stage = async id => (await sessions.admin.get(`/api/permits/${id}`)).status;
  const raw = /Failed to fetch|NetworkError|Load failed|Sign in to continue|changed meanwhile|Decision not saved|Request failed/i;
  const expectations = {
    offline: { en: /reach the server/i, ar: /الاتصال بالخادم/ },
    expired: { en: /session has ended.*sign in/i, ar: /انتهت جلستك.*تسجيل الدخول/ },
    conflict: { en: /record changed/i, ar: /تغير السجل/ },
  };
  const open = async (permit, lang, decision) => {
    await b.goto('/supervisor/review-permit/?id=' + encodeURIComponent(permit.permitNumber));
    await ui.language(lang);
    await b.until(() => !document.getElementById('submitDecisionButton').disabled && !!document.querySelector('input[name=decision]'), 'review ready');
    await b.eval(d => {
      document.querySelector(`input[name=decision][value=${d}]`).click();
      const c = document.getElementById('reviewComment');
      c.value = 'Controls and hazards were reviewed for this test.';
      c.dispatchEvent(new Event('input', { bubbles: true }));
    }, decision);
  };
  const submit = async label => {
    await b.eval(() => document.getElementById('submitDecisionButton').click());
    await b.until(() => /is-error/.test(document.getElementById('reviewMessage').className), label + ': error shown');
    return b.eval(() => ({
      msg: document.getElementById('reviewMessage').textContent.trim(),
      comment: document.getElementById('reviewComment').value,
      choice: document.querySelector('input[name=decision]:checked')?.value,
      success: [...document.querySelectorAll('[role=dialog], dialog')].some(d => d.getClientRects().length > 0 && getComputedStyle(d).visibility !== 'hidden'),
    }));
  };
  const check = (seen, kind, lang, choice) => {
    const where = `${kind} ${lang}`;
    assert.doesNotMatch(seen.msg, raw, `${where}: no raw browser or server text (got "${seen.msg}")`);
    assert.match(seen.msg, expectations[kind][lang], `${where}: the message names the cause (got "${seen.msg}")`);
    if (lang === 'ar') assert.doesNotMatch(seen.msg, /[A-Za-z]/, `${where}: the Arabic message has no English words (got "${seen.msg}")`);
    assert.equal(seen.comment, 'Controls and hazards were reviewed for this test.', where + ': the comment stays');
    assert.equal(seen.choice, choice, where + ': the choice stays');
    assert.equal(seen.success, false, where + ': no success dialog');
  };
  const rules = [
    { status: 400, code: 'CHECKLIST_INCOMPLETE', message: 'The safety checklist is not complete.', en: /safety checklist is not complete/, ar: /قائمة التحقق من السلامة غير مكتملة/ },
    { status: 400, code: 'SCHEDULE_PASSED', message: 'The scheduled end has passed; this permit can no longer be approved.', en: /scheduled end has passed/, ar: /انتهى موعد نهاية العمل المقرر؛ لم يعد ممكنًا اعتماد هذا التصريح/ },
    { status: 403, code: 'NOT_ASSIGNED_SUPERVISOR', message: 'Only the supervisor assigned to this permit can review it.', en: /Only the supervisor assigned/, ar: /لا يراجع هذا التصريح إلا المشرف المعيّن له/ },
    { status: 409, code: 'REVIEWER_ALREADY_DECIDED', message: 'The same person cannot decide two steps of one review.', en: /cannot decide two steps/, ar: /خطوتين في المراجعة نفسها/ },
  ];
  const generic = /record changed|تغير السجل|cannot perform this action|لا يملك حسابك|reach the server|الاتصال بالخادم/i;
  const answer = rule => b.eval(([st, code, message]) => {
    window.__realFetch = window.__realFetch || window.fetch;
    window.fetch = (url, init) => /\/decision$/.test(String(url)) && init && init.method === 'POST'
      ? Promise.resolve(new Response(JSON.stringify({ code, message }), { status: st, headers: { 'Content-Type': 'application/json' } }))
      : window.__realFetch(url, init);
  }, [rule.status, rule.code, rule.message]);
  try {
    await b.command('Network.enable', {});
    const permits = {};
    for (const lang of ['ar', 'en']) for (const kind of Object.keys(expectations)) permits[kind + lang] = (await ui.permit('PENDING_SUPERVISOR_REVIEW')).permit;
    for (const lang of ['ar', 'en']) permits['rules' + lang] = (await ui.permit('PENDING_SUPERVISOR_REVIEW')).permit;
    await ui.desktop();
    for (const lang of ['ar', 'en']) {
      await b.signIn(people.supervisor);

      const a = permits['offline' + lang];
      await open(a, lang, 'approve');
      await offline(true);
      const o = await submit('offline ' + lang);
      await offline(false);
      check(o, 'offline', lang, 'approve');
      assert.equal(await stage(a.id), 'PENDING_SUPERVISOR_REVIEW', 'offline: the stage does not change');

      const c = permits['conflict' + lang];
      await open(c, lang, 'approve');
      await sessions.supervisor.call('POST', `/api/permits/${c.id}/decision`, { decision: 'return', comment: 'Returned from another tab for the test.' });
      const k = await submit('conflict ' + lang);
      check(k, 'conflict', lang, 'approve');
      assert.equal(await stage(c.id), 'RETURNED_FOR_CORRECTION', 'conflict: the other decision stands');

      const r = permits['rules' + lang];
      await open(r, lang, 'approve');
      for (const rule of rules) {
        const where = `rule ${rule.code} ${lang}`;
        await answer(rule);
        const seen = await submit(where);
        assert.match(seen.msg, rule[lang], `${where}: the server's own reason is shown (got "${seen.msg}")`);
        assert.doesNotMatch(seen.msg, generic, `${where}: not the shared wording (got "${seen.msg}")`);
        if (lang === 'ar') {
          assert.match(seen.msg, /^لم يُحفظ القرار:/, `${where}: says the decision was not saved (got "${seen.msg}")`);
          assert.doesNotMatch(seen.msg, /[A-Za-z]/, `${where}: the Arabic message has no English words (got "${seen.msg}")`);
        } else assert.match(seen.msg, /^Decision not saved:/, `${where}: says the decision was not saved (got "${seen.msg}")`);
        assert.equal(seen.comment, 'Controls and hazards were reviewed for this test.', where + ': the comment stays');
        assert.equal(seen.choice, 'approve', where + ': the choice stays');
        assert.equal(seen.success, false, where + ': no success dialog');
      }
      assert.equal(await stage(r.id), 'PENDING_SUPERVISOR_REVIEW', 'rules: the stage does not change');

      const e = permits['expired' + lang];
      await open(e, lang, 'return');
      await b.command('Network.clearBrowserCookies', {});
      const x = await submit('expired ' + lang);
      check(x, 'expired', lang, 'return');
      assert.equal(await stage(e.id), 'PENDING_SUPERVISOR_REVIEW', 'expired: the stage does not change');
    }
    await ui.expectNoCspViolation('supervisor review errors');
  } finally {
    await ui.stop();
  }
});
