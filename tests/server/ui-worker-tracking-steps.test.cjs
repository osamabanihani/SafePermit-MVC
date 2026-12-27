/* The Worker's approval tracking never says a step is finished and still waiting. Each review step's last chip follows the
   step: a completed review says it was approved, the current review says it is awaiting action, a review that returned or
   rejected the permit says so, and a step not reached yet keeps its own hint. The submission step names the worker instead
   of "By: —". Both languages. Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-worker-tracking-steps.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('worker approval tracking: step chips agree with each step', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5465 });
  const { b, people } = ui;
  // What each review step must say, per permit stage: approved, awaiting, returned, rejected, or its own not-reached hint.
  const expected = {
    PENDING_SUPERVISOR_REVIEW: { supervisor: 'awaiting', safety: 'hint', admin: 'hint' },
    PENDING_SAFETY_REVIEW: { supervisor: 'approved', safety: 'awaiting', admin: 'hint' },
    PENDING_ADMIN_APPROVAL: { supervisor: 'approved', safety: 'approved', admin: 'awaiting' },
    APPROVED: { supervisor: 'approved', safety: 'approved', admin: 'approved' },
    RETURNED: { supervisor: 'returned', safety: 'hint', admin: 'hint' },
    REJECTED: { supervisor: 'rejected', safety: 'hint', admin: 'hint' },
  };
  const words = {
    en: { approved: /^Approved\b/, awaiting: /^Awaiting action$/, returned: /^Returned for Correction\b/, rejected: /^Rejected\b/,
      hint: { safety: /^Starts after Supervisor approval$/, admin: /^Final stage$/ }, worker: /^Worker: Wael Worker$/ },
    ar: { approved: /^معتمد/, awaiting: /^بانتظار الإجراء$/, returned: /^مُعاد للتصحيح/, rejected: /^مرفوض/,
      hint: { safety: /^يبدأ بعد موافقة المشرف$/, admin: /^المرحلة النهائية$/ }, worker: /^العامل: Wael Worker$/ },
  };
  const read = () => b.eval(() => Object.fromEntries([...document.querySelectorAll('.tracking-step')].map(step => {
    const chips = [...step.querySelectorAll('.tracking-step__meta > span')].map(x => x.textContent.trim());
    return [step.dataset.stage, { complete: step.classList.contains('is-complete'), badge: step.querySelector('.tracking-state').textContent.trim(), first: chips[0], last: chips[chips.length - 1] }];
  })));
  try {
    const permits = {};
    for (const stage of Object.keys(expected)) permits[stage] = (await ui.permit(stage)).permit;
    await ui.desktop();
    await b.signIn(people.worker);
    for (const lang of ['en', 'ar']) for (const [stage, want] of Object.entries(expected)) {
      const n = permits[stage].permitNumber;
      await b.goto('/worker/approval-tracking/?id=' + encodeURIComponent(n));
      await ui.language(lang);
      await b.until(x => document.getElementById('permitId')?.textContent.trim() === x, 'tracking of ' + n, n);
      await b.until(() => !/—/.test(document.querySelector('#workerTimestamp')?.textContent || '—'), 'submission time filled');
      if (lang === 'ar') await b.until(() => /[\u0600-\u06FF]/.test(document.getElementById('supervisorTimestamp').textContent), 'arabic chips');
      const steps = await read();
      const where = `${stage} ${lang}`;
      const w = words[lang];
      assert.match(steps.worker.first, w.worker, `${where}: the submission step names the worker (got "${steps.worker.first}")`);
      for (const role of ['supervisor', 'safety', 'admin']) {
        const kind = want[role], got = steps[role].last;
        const pattern = kind === 'hint' ? w.hint[role] : w[kind];
        assert.match(got, pattern, `${where}: the ${role} step's last chip says ${kind} (got "${got}")`);
        if (steps[role].complete) assert.doesNotMatch(got, /Awaiting action|بانتظار الإجراء|Starts after|يبدأ بعد/, `${where}: a completed ${role} step never says it is still waiting`);
      }
    }
    await ui.expectNoCspViolation('worker approval tracking');
  } finally {
    await ui.stop();
  }
});
