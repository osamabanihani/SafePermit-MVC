/* R1 in server mode: a worker opening a CLOSED permit still sees the final report and its earlier versions, read only. Real host and synthetic SQL only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('worker permit details show the stored report and earlier versions of a closed permit (server mode, EN/AR)', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5397 }), { b, sessions, people } = ui;
  try {
    const { permit: p } = await ui.permit('ACTIVE');
    const body = notes => ({ workCompleted: 'yes', hazards: p.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true, notes });
    const first = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body('FIRST-VERSION-NOTE'))).report;
    await sessions.supervisor.call('POST', `/api/permits/${p.id}/report/review`, { decision: 'return', reportId: first.id, comment: 'Add detail' });
    const second = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, body('SECOND-VERSION-NOTE'))).report;
    await sessions.supervisor.call('POST', `/api/permits/${p.id}/report/review`, { decision: 'acknowledge', reportId: second.id, comment: '' });
    const closed = await sessions.admin.call('POST', `/api/permits/${p.id}/close`, { note: 'Report acknowledged; site handback recorded.' });
    assert.equal(closed.status, 'CLOSED');
    await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + p.permitNumber);
    for (const lang of ['en', 'ar']) {
      await ui.language(lang);
      await b.until(() => { const h = document.getElementById('workerCompletionReport'); return !!h && !h.hidden && h.textContent.includes('SECOND-VERSION-NOTE'); }, 'closed permit report visible ' + lang);
      const r = await b.eval(() => { const h = document.getElementById('workerCompletionReport'); return { text: h.textContent, actions: h.querySelectorAll('button,input,textarea,select,form').length, hist: h.querySelectorAll('[data-report-history] li').length }; });
      assert.match(r.text, /FIRST-VERSION-NOTE/, lang + ': earlier version visible');
      assert.equal(r.hist, 1, lang + ': one earlier version');
      assert.equal(r.actions, 0, lang + ': read only');
      assert.match(r.text, lang === 'en' ? /Earlier versions/ : /النسخ السابقة/, lang);
    }
  } finally { await ui.stop(); }
});
