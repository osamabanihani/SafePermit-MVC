const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const { launch } = require('./helpers/browser.cjs');

test('completion report guidance respects Expired and unsupported permit states in both languages', { timeout: 90000 }, async () => {
  const b = await launch(path.resolve(__dirname, '..'));
  try {
    await b.goto('/about/');
    await b.eval(async () => {
      if (!window.SafePermitCompletion) await new Promise((resolve, reject) => { const script = document.createElement('script'); script.src = '/shared/js/completion-report.js'; script.onload = resolve; script.onerror = reject; document.head.append(script); });
      const host = document.createElement('section'); host.id = 'report-status-fixture'; document.body.prepend(host);
    });
    for (const language of ['en', 'ar']) {
      for (const role of ['Worker', 'Supervisor']) {
        for (const status of ['Active', 'Expired', 'Stopped', 'Closed', 'FUTURE_REVIEW']) {
          for (const reportStatus of ['Acknowledged', 'Submitted']) {
            const result = await b.eval(({ language, role, status, reportStatus }) => {
              document.documentElement.lang = language;
              const host = document.getElementById('report-status-fixture');
              const permit = { id: 'synthetic-report-status', status, basicInfo: { assignmentId: 'synthetic-task' }, completionReport: { id: 'synthetic-report', status: reportStatus, workCompleted: 'yes', siteSafe: true, hazards: [], incident: { level: 'none' } } };
              SafePermitCompletion['mount' + role](host, permit, () => {});
              return { text: host.textContent, actions: host.querySelectorAll('button,input,textarea,select,form').length };
            }, { language, role, status, reportStatus });
            assert.equal(result.actions > 0, reportStatus === 'Submitted' && ['Active', 'Expired'].includes(status), `${role}/${status}/${reportStatus}/${language}`);
            if (status === 'Expired' && reportStatus === 'Acknowledged') {
              assert.match(result.text, language === 'en' ? /permit remains expired/i : /يبقى التصريح منتهيًا/);
              assert.doesNotMatch(result.text, /Admin closes the permit next|يغلق الأدمن التصريح بعد ذلك|Admin reviews the remaining closure checks/);
            }
            if (!['Active', 'Expired'].includes(status)) assert.match(result.text, language === 'en' ? /read only/ : /للقراءة فقط/);
          }
        }
      }
    }
    await b.eval(() => {
      document.documentElement.lang = 'en';
      SafePermitCompletion.mountWorker(document.getElementById('report-status-fixture'), { status: 'Expired', completionReport: { id: 'report', status: 'Acknowledged', workCompleted: 'yes', hazards: [] } }, () => {});
      document.documentElement.lang = 'ar'; document.dispatchEvent(new CustomEvent('safepermit:languagechange'));
    });
    assert.match(await b.eval(() => document.getElementById('report-status-fixture').textContent), /يبقى التصريح منتهيًا/);
    assert.deepEqual(b.errors, []);
  } finally { await b.close(); }
});
