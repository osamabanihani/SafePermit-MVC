/* Committee T10/T11: locale changes preserve editor identity, pending guards and company/owner boundaries. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

test('report locale resilience and contact inbox boundaries', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5360 }), { b, sessions, people, host } = ui;
  const base = path.resolve('docs/qa/committee-stage1-access-ux-commercial-20261121'); fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'screens-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const shot = async name => { const image = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(image.data, 'base64')); };
  const reportBody = p => ({ workCompleted: 'yes', hazards: p.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true });
  try {
    await t.test('worker locale changes preserve every dirty field, validation, focused control and selection', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + p.permitNumber); await ui.language('en');
      await b.until(() => !!document.querySelector('#workerCompletionReport form'), 'report form');
      await b.eval(() => {
        const f = document.querySelector('#workerCompletionReport form');
        f.querySelector('[name=workCompleted][value=partial]').click();
        f.querySelector('[name=siteSafe]').checked = true;
        f.elements.notes.value = 'ملاحظة العامل: keep this exact text';
        f.elements.unplannedDescription.value = 'Stored energy requires a separate check';
        f.requestSubmit();
        window.__reportForm = f; window.__reportInput = f.elements.notes;
        __reportInput.focus(); __reportInput.setSelectionRange(2, 9);
        window.__reportValues = JSON.stringify([...new FormData(f)]);
      });
      await ui.language('ar');
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport h2').textContent), 'التقرير النهائي للعمل');
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport form') === __reportForm && document.activeElement === __reportInput), true);
      assert.equal(await b.eval(() => JSON.stringify([...new FormData(__reportForm)])), await b.eval(() => __reportValues));
      assert.deepEqual(await b.eval(() => [__reportInput.selectionStart, __reportInput.selectionEnd]), [2, 9]);
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport .sp-cr__feedback').textContent), 'بعض الإجابات تحتاج إلى انتباهك.');
      await ui.phone(); await ui.theme('dark');
      await b.eval(() => __reportInput.scrollIntoView({ block: 'center' })); await shot('worker-dirty-ar-dark-phone');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await ui.language('en');
      assert.equal(await b.eval(() => JSON.stringify([...new FormData(__reportForm)])), await b.eval(() => __reportValues));
      assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport .sp-cr__feedback').textContent), 'Some answers need your attention.');
      assert.equal((await sessions.worker.get('/api/permits/' + p.id)).report, null, 'language and invalid form submit write no report');
    });
    await t.test('pending Supervisor action survives language changes; a real stale response is localized without losing the comment', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      const first = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, reportBody(p))).report;
      await ui.language('en'); await b.signIn(people.supervisor); await b.goto('/supervisor/permit-details/?id=' + p.permitNumber); await ui.desktop();
      await b.until(() => !!document.querySelector('#reportReviewComment'), 'review form');
      let release, arrived; const held = new Promise(resolve => { release = resolve; }); const paused = new Promise(resolve => { arrived = resolve; }); const work = []; const bodies = [];
      const unlisten = b.on('Fetch.requestPaused', event => { const request = event.params; bodies.push(JSON.parse(request.request.postData)); work.push(held.then(() => b.command('Fetch.continueRequest', { requestId: request.requestId }))); arrived(); });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/permits/*/report/review', requestStage: 'Request' }] });
      try {
        await b.eval(() => { reportReviewComment.value = 'تعليق المشرف about the displayed report'; window.__reviewComment = reportReviewComment; window.__reviewButton = [...document.querySelectorAll('#supervisorCompletionReport button')].find(x => /Acknowledge report/.test(x.textContent)); __reviewButton.click(); });
        await b.until(() => window.__reviewButton.disabled, 'pending button disabled');
        await paused;
        await ui.language('ar');
        assert.equal(await b.eval(() => __reviewButton.textContent), 'تأكيد استلام التقرير');
        assert.equal(await b.eval(() => __reviewButton.disabled && document.getElementById('reportReviewComment') === __reviewComment), true);
        await b.eval(() => __reviewButton.click());
        await sessions.supervisor.call('POST', `/api/permits/${p.id}/report/review`, { decision: 'return', reportId: first.id, comment: 'Clarify the original report' });
        const latest = (await sessions.worker.call('POST', `/api/permits/${p.id}/report`, reportBody(p))).report;
        release(); await b.until(() => !!document.querySelector('#supervisorCompletionReport .sp-cr__feedback[data-state=error]'), 'real stale response');
        assert.equal(bodies.length, 1); assert.equal(bodies[0].reportId, first.id);
        assert.equal(await b.eval(() => __reviewComment.value), 'تعليق المشرف about the displayed report');
        assert.equal(await b.eval(() => document.querySelector('#supervisorCompletionReport .sp-cr__feedback').textContent), 'تغيّرت حالة التصريح؛ أعد التحميل قبل التحديث.');
        assert.equal((await sessions.admin.get('/api/permits/' + p.id)).report.id, latest.id);
        assert.equal((await sessions.admin.get('/api/permits/' + p.id)).report.status, 'SUBMITTED');
        await ui.phone(); await ui.theme('dark'); await b.eval(() => document.querySelector('#supervisorCompletionReport .sp-cr__feedback').scrollIntoView({ block: 'center' })); await shot('supervisor-stale-ar-dark-phone');
        await ui.language('en');
        assert.equal(await b.eval(() => document.querySelector('#supervisorCompletionReport .sp-cr__feedback').textContent), 'Permit state changed; reload before updating.');
      } finally { release(); await Promise.all(work); await b.command('Fetch.disable'); unlisten(); }
    });
    await t.test('public contact reaches Company Admin only; Platform Owner and company staff cannot read that inbox', async () => {
      await b.signOut(); await b.goto('/contact/'); await ui.language('en');
      await b.eval(() => { const set = (id, value) => { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); }; set('contactName', 'Committee Visitor'); set('contactEmail', 'committee.visitor@example.test'); set('contactMessageInput', 'Committee synthetic company support message'); document.querySelector('[data-sp-contact-submit]').closest('form').requestSubmit(); });
      await b.until(() => !!document.querySelector('form[data-state=saved]'), 'company contact delivered');
      const messages = await sessions.admin.get('/api/admin/messages');
      assert.ok(messages.some(m => m.message === 'Committee synthetic company support message'));
      for (const role of ['worker', 'supervisor', 'safety']) assert.equal((await sessions[role].raw('GET', '/api/admin/messages')).status, 403);
      assert.equal((await host.session().raw('GET', '/api/admin/messages')).status, 401);
      const owner = host.createOwner(), ownerApi = host.session(); await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
      assert.equal((await ownerApi.raw('GET', '/api/admin/messages')).status, 403);
      assert.equal((await sessions.admin.raw('GET', '/api/owner/commercial-snapshot')).status, 403);
    });
    assert.deepEqual(errors, []); await ui.expectNoCspViolation('committee access UX'); console.log('Access UX screenshots: ' + out);
  } finally { off(); await ui.stop(); }
});
