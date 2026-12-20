/* A report asked for in the assistant panel, on the real host and a real browser. No model is needed: the server answers itself.
   Run: Configuration=Release node --test tests/server/ui-assistant-reports.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('an administrator downloads a report from the panel', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5345, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1' } });
  const { b } = ui;
  try {
    await ui.desktop();
    await b.signIn(ui.people.admin);
    await b.goto('/admin/dashboard/');
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
    await b.eval(() => document.querySelector('.sp-assistant-open').click());
    await b.eval(() => { document.querySelector('.sp-assistant__form input').value = 'download the permits report'; document.querySelector('.sp-assistant__form').requestSubmit(); });
    await b.until(() => !!document.querySelector('.sp-assistant__download button'), 'download card');

    await t.test('the card names the report and nothing is downloaded yet', async () => {
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__download').textContent), /Permit status and lifecycle[\s\S]*Download CSV/);
      assert.equal(await b.eval(() => performance.getEntriesByType('resource').some(e => e.name.includes('/reports/permits/export'))), false);
    });

    await t.test('pressing it fetches the CSV and says so', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__download button').click());
      await b.until(() => /downloaded/.test(document.querySelector('.sp-assistant__download [role="status"]').textContent), 'downloaded message');
      assert.equal(await b.eval(() => performance.getEntriesByType('resource').some(e => e.name.includes('/reports/permits/export'))), true);
      await ui.expectNoCspViolation('assistant reports');
    });
  } finally { await ui.stop(); }
});
