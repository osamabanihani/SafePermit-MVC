/* Phase 12: the report pages in a real browser against a real host and database: Admin and platform-owner reports, filters, paging, CSV export (and its audit record),
   loading/empty/error states, English LTR and Arabic RTL, a phone-width layout, accessible tables, and no Content Security Policy violation.
   Run: Configuration=Release node --test tests/server/reports.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startHost, delay } = require('./harness.cjs');

test('report pages for the company Admin and the platform owner', { timeout: 600000 }, async t => {
  const host = await startHost({ port: 5318 });
  const owner = host.createOwner();
  const world = await host.company();
  const b = await host.browser();
  const admin = world.sessions.admin;
  try {
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI));" });
    // Some permits at different stages so the reports have rows and the status filter has something to separate.
    const a = (await host.permitAt(world, 'ACTIVE', { title: 'Weld pump bracket', area: world.areas[0] })).permit;
    const p = (await host.permitAt(world, 'PENDING_SAFETY_REVIEW', { title: 'Inspect tank flange', area: world.areas[1] })).permit;
    await b.signIn(world.people.admin);

    await t.test('the Admin opens the reports page from the sidebar and sees the report list and the permits table', async () => {
      await b.goto('/admin/reports/?report=permits');
      await b.until(() => !!document.querySelector('.sp-report__table'), 'permits table');
      const names = await b.eval(() => [...document.querySelectorAll('.sp-report__nav button')].map(x => x.textContent));
      assert.equal(names.length, 9);
      assert.ok(names.includes('Audit trail') && names.includes('Site statistics'));
      assert.equal(await b.eval(() => document.querySelector('.sp-report__nav button[aria-current=page]').dataset.report), 'permits');
      const text = await b.eval(() => document.querySelector('.sp-report__table').innerText);
      assert.ok(text.includes(a.permitNumber) && text.includes(p.permitNumber), 'both permits listed');
      assert.ok(await b.eval(() => !!document.querySelector('.sp-report__table caption')), 'table caption');
      assert.ok(await b.eval(() => [...document.querySelectorAll('.sp-report__table th')].every(th => th.scope === 'col')), 'column headers have scope');
      assert.ok(await b.eval(() => document.querySelector('.sp-report__table-wrap').getAttribute('role') === 'region' && document.querySelector('.sp-report__table-wrap').tabIndex === 0), 'scrollable region is keyboard reachable and named');
      assert.deepEqual(await b.eval(() => window.__csp), [], 'no CSP violation');
    });

    await t.test('filters are sent to the server and kept in the address; clearing restores the list', async () => {
      await b.eval(() => { const f = document.querySelector('.sp-report__filters'); f.elements.status.value = 'ACTIVE'; f.requestSubmit(); });
      await b.until(num => !document.querySelector('.sp-report__table').innerText.includes(num), 'pending permit filtered out', p.permitNumber);
      const text = await b.eval(() => document.querySelector('.sp-report__table').innerText);
      assert.ok(text.includes(a.permitNumber) && !text.includes(p.permitNumber));
      assert.match(await b.eval(() => location.search), /status=ACTIVE/);
      assert.match(await b.eval(() => document.querySelector('.sp-report__pager').innerText), /1 records/);
      await b.eval(() => [...document.querySelectorAll('.sp-report__filters button')].find(x => x.type === 'button' && x.id !== 'reportExport').click());
      await b.until(num => document.querySelector('.sp-report__table').innerText.includes(num), 'cleared', p.permitNumber);
      // A filter combination with no result shows the empty state, not a blank page.
      await b.eval(() => { const f = document.querySelector('.sp-report__filters'); f.elements.from.value = '2099-01-01'; f.requestSubmit(); });
      await b.until(() => /No records match/.test(document.getElementById('reportFeedback').textContent), 'empty state');
      assert.equal(await b.eval(() => !!document.querySelector('.sp-report__table')), false);
      // An impossible date range is refused by the server and explained, with the inputs kept.
      await b.eval(() => { const f = document.querySelector('.sp-report__filters'); f.elements.from.value = '2026-02-01'; f.elements.to.value = '2026-01-01'; f.requestSubmit(); });
      await b.until(() => /filter is not valid/.test(document.getElementById('reportFeedback').textContent), 'bad range message');
      assert.equal(await b.eval(() => document.querySelector('.sp-report__filters').elements.from.value), '2026-02-01', 'the typed dates are still there');
      await b.eval(() => [...document.querySelectorAll('.sp-report__filters button')].find(x => x.type === 'button' && x.id !== 'reportExport').click());
      await b.until(() => !!document.querySelector('.sp-report__table'), 'table again');
    });

    await t.test('other reports load, and a server error shows an error with a retry', async () => {
      for (const id of ['sites', 'audit', 'risks', 'tasks']) {
        await b.eval(x => document.querySelector(`.sp-report__nav button[data-report=${x}]`).click(), id);
        await b.until(x => document.getElementById('reportTitle') && document.querySelector(`.sp-report__nav button[data-report=${x}]`).getAttribute('aria-current') === 'page' && (document.querySelector('.sp-report__table') || /No records/.test(document.getElementById('reportFeedback').textContent)), 'report ' + id, id);
      }
      await b.eval(() => { const real = window.fetch; window.fetch = (u, o) => /\/api\/admin\/reports\/audit/.test(String(u)) ? Promise.resolve(new Response('{}', { status: 500 })) : real(u, o); });
      await b.eval(() => document.querySelector('.sp-report__nav button[data-report=audit]').click());
      await b.until(() => document.getElementById('reportFeedback').getAttribute('role') === 'alert' && /could not be loaded/.test(document.getElementById('reportFeedback').textContent), 'error state');
      assert.ok(await b.eval(() => !!document.querySelector('#reportFeedback button')), 'retry button');
      await b.goto('/admin/reports/?report=audit');
      await b.until(() => !!document.querySelector('.sp-report__table'), 'audit table after reload');
    });

    await t.test('exporting downloads a CSV, is recorded in the audit trail and an unauthenticated request cannot export', async () => {
      await b.goto('/admin/reports/?report=permits');
      await b.until(() => !!document.querySelector('.sp-report__table'), 'permits table');
      await b.eval(() => document.getElementById('reportExport').click());
      await b.until(() => /CSV file was downloaded/.test(document.getElementById('reportFeedback').textContent), 'download confirmation');
      const audit = await admin.get('/api/admin/reports/audit?action=REPORT_EXPORTED&pageSize=50');
      assert.ok(audit.rows.length >= 1 && audit.rows.some(r => r[1] === 'REPORT_EXPORTED' && r[4] === 'permits'), 'export recorded');
      const csv = await fetch(host.origin + '/api/admin/reports/permits/export', { headers: { cookie: 'x=1' } });
      assert.equal(csv.status, 401, 'an unauthenticated request cannot export');
    });

    await t.test('Arabic shows right-to-left layout with Arabic titles, headers and controls', async () => {
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(() => document.documentElement.lang === 'ar' && /تصاريح|التصاريح/.test(document.querySelector('.sp-report__table caption').textContent), 'Arabic report');
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      assert.match(await b.eval(() => document.querySelector('.sp-report__table th').textContent), /الرقم/);
      assert.match(await b.eval(() => document.getElementById('reportExport').textContent), /تصدير/);
      assert.match(await b.eval(() => document.querySelector('.sp-report__pager').innerText), /سجل/);
      assert.equal(await b.eval(() => getComputedStyle(document.querySelector('.sp-report__table th')).textAlign === 'right' || getComputedStyle(document.querySelector('.sp-report__table th')).textAlign === 'start'), true);
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
      await b.until(() => document.documentElement.lang === 'en' && /Permit status/.test(document.querySelector('.sp-report__table caption').textContent), 'back to English');
    });

    await t.test('a phone-width screen keeps the page from scrolling sideways and the report list becomes a row', async () => {
      await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
      await b.goto('/admin/reports/?report=permits');
      await b.until(() => !!document.querySelector('.sp-report__table'), 'table on a phone');
      assert.ok(await b.eval(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no horizontal page scroll');
      assert.equal(await b.eval(() => getComputedStyle(document.querySelector('.sp-report__nav ul')).display), 'flex');
      await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
    });

    await t.test('company staff cannot open the report pages or their data', async () => {
      await b.goto('/admin/dashboard/'); await b.signOut();
      await b.signIn(world.people.worker);
      await b.goto('/admin/reports/'); await delay(500);
      assert.match(await b.eval(() => location.pathname), /\/worker\/dashboard\//, 'the page itself is closed to a worker');
      assert.equal((await world.sessions.worker.raw('GET', '/api/admin/reports/permits')).status, 403);
      assert.equal((await world.sessions.supervisor.raw('GET', '/api/admin/reports/audit/export')).status, 403);
      await b.goto('/worker/dashboard/'); await b.signOut();
    });

    await t.test('the platform owner has a reports page of their own and cannot read company reports', async () => {
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      // The address changes before the page is parsed, so wait for the link itself; a missing link still fails here.
      await b.until(() => [...document.querySelectorAll('.sp-owner__nav a')].some(x => /\/reports\/$/.test(x.getAttribute('href'))), 'sidebar link to Reports');
      await b.goto('/platform-owner/reports/?report=invoices');
      await b.until(() => !!document.querySelector('.sp-report__nav button'), 'owner report list');
      const names = await b.eval(() => [...document.querySelectorAll('.sp-report__nav button')].map(x => x.textContent));
      assert.deepEqual(names.sort(), ['Commercial activity', 'Customer agreements', 'Invoices', 'Outstanding invoices', 'Payment records']);
      await b.until(() => /No records match|[A-Za-z]/.test(document.getElementById('reportFeedback').textContent) || !!document.querySelector('.sp-report__table'), 'owner report loaded');
      assert.equal((await host.session().raw('GET', '/api/admin/reports/permits')).status, 401);
      const ownerApi = host.session(); await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
      assert.equal((await ownerApi.raw('GET', '/api/admin/reports/permits')).status, 403, 'the owner cannot read company reports');
      assert.deepEqual(await b.eval(() => window.__csp), [], 'no CSP violation on the owner page');
    });
  } finally { await b.close(); await host.stop(); }
});
