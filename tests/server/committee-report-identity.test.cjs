/* Old report panels must never mutate a replacement report; real host and synthetic SQL only. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('committee report identity guards stale Supervisor and Worker panels', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5358 }), { b, sessions, people } = ui;
  const base = path.resolve('docs/qa/committee-stage1-stop-report-qr-20261121'); fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'report-ui-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const shot = async name => {
    await b.eval(() => { const host = document.querySelector('#workerCompletionReport:not([hidden]), #supervisorCompletionReport:not([hidden])'); (host?.querySelector('[data-state=error]') || host)?.scrollIntoView({ block: 'center' }); });
    const result = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(result.data, 'base64'));
  };
  const body = p => ({ workCompleted: 'yes', hazards: p.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true, notes: 'All tools removed; synthetic handback recorded' });
  try {
    await t.test('an old English Supervisor decision retains its comment and cannot acknowledge a newer revision', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      const first = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body(p))).report;
      await b.signIn(people.supervisor); await b.goto('/supervisor/permit-details/?id=' + p.permitNumber); await ui.language('en');
      await b.until(() => !!document.querySelector('#reportReviewComment'), 'report review loaded');
      await b.eval(() => { reportReviewComment.value = 'Comment about the original report'; reportReviewComment.dispatchEvent(new Event('input', { bubbles: true })); });
      await shot('supervisor-before-stale-decision');
      await sessions.supervisor.call('POST', `/api/permits/${p.id}/report/review`, { decision: 'return', reportId: first.id, comment: 'Clarify the handback evidence' });
      const latest = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body(p))).report;
      await b.eval(() => [...document.querySelectorAll('#supervisorCompletionReport button')].find(x => /Acknowledge report/.test(x.textContent)).click());
      await b.until(() => !!document.querySelector('#supervisorCompletionReport .sp-cr__feedback[data-state=error]'), 'stale review refused');
      assert.equal(await b.eval(() => reportReviewComment.value), 'Comment about the original report');
      assert.equal((await sessions.admin.get(`/api/permits/${p.id}`)).report.status, 'SUBMITTED');
      assert.equal((await sessions.admin.get(`/api/permits/${p.id}`)).report.id, latest.id);
      await shot('supervisor-after-stale-decision');
      await b.goto('/supervisor/permit-details/?id=' + p.permitNumber);
      await b.until(() => !!document.querySelector('#reportReviewComment'), 'current revision loaded');
      await b.eval(() => [...document.querySelectorAll('#supervisorCompletionReport button')].find(x => /Acknowledge report/.test(x.textContent)).click());
      await b.until(async id => (await (await fetch('/api/permits/' + id)).json()).report.status === 'ACKNOWLEDGED', 'current report acknowledged', p.id);
    });
    await t.test('an old Arabic dark Worker panel cannot withdraw a replacement with the same revision number', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      const first = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body(p))).report;
      await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + p.permitNumber); await ui.language('ar'); await ui.theme('dark'); await ui.phone();
      // Start this identity case on a freshly loaded Arabic page. Live locale
      // changes are independently exercised by committee-access-ux.test.cjs.
      await b.goto('/worker/permit-details/?id=' + p.permitNumber);
      await b.until(() => [...document.querySelectorAll('#workerCompletionReport button')].some(x => /سحب التقرير/.test(x.textContent)), 'Arabic withdrawal control');
      await shot('worker-before-stale-withdrawal-ar');
      await sessions.worker.call('POST', `/api/permits/${p.id}/report/withdraw`, { reportId: first.id });
      const latest = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body(p))).report;
      assert.equal(first.revision, latest.revision); assert.notEqual(first.id, latest.id);
      await b.eval(() => [...document.querySelectorAll('#workerCompletionReport button')].find(x => /سحب التقرير/.test(x.textContent)).click());
      await b.until(() => !!document.querySelector('#workerCompletionReport .sp-cr__feedback[data-state=error]'), 'old withdrawal refused');
      assert.equal((await sessions.admin.get(`/api/permits/${p.id}`)).report.id, latest.id);
      assert.equal((await sessions.admin.get(`/api/permits/${p.id}`)).report.status, 'SUBMITTED');
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await shot('worker-after-stale-withdrawal-ar');
    });
    assert.deepEqual(errors, []); await ui.expectNoCspViolation('report identity');
    console.log('Report identity screenshots: ' + out);
  } finally { off(); await ui.stop(); }
});
