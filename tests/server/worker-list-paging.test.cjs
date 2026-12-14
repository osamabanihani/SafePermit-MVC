/* Gap register S3-R: the two worker lists (All my permits, Work assignments) show ONE bounded page of rows at a time. Counts, search and filters stay computed over the whole
   list (so one page is never mistaken for the dataset), the page number lives in the address (refresh, back and forward work), and small lists look exactly as before.
   Synthetic harness data only. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const PAGE = 50;

test('S3-R: All my permits renders one page, counts and search cover the whole list, URL state works', { timeout: 1200000 }, async () => {
  const ui = await serverUi({ port: 5388 }), { b, people } = ui;
  const out = path.resolve('docs/qa/gap-register-s3r'); fs.mkdirSync(out, { recursive: true });
  const wait = ms => b.eval(m => new Promise(r => setTimeout(r, m)), ms);
  const rows = () => b.eval(() => [...document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)')].map(r => r.querySelector('small').textContent.trim()));
  try {
    const made = []; for (let n = 0; n < 130; n++) made.push((await ui.permit('DRAFT')).permit.permitNumber);
    await b.signIn(people.worker); await b.goto('/worker/permits/');
    await b.until(() => document.querySelectorAll('#permitTableBody .permit-item').length > 0, 'rows');
    const first = await rows();
    assert.equal(first.length, PAGE, 'only one page of rows is in the page');
    assert.equal(await b.eval(() => document.querySelectorAll('#permitTableBody .permit-item').length), PAGE, 'no hidden rows are kept in the document');
    assert.equal(await b.eval(() => document.querySelectorAll('#permitCards .permit-item').length), PAGE, 'the phone cards are bounded the same way');
    const counts = await b.eval(() => Object.fromEntries([...document.querySelectorAll('[data-status-filter]')].map(c => [c.dataset.statusFilter, c.querySelector('strong').textContent.trim()])));
    assert.equal(counts.all, '130', 'the "all" count is the whole list'); assert.equal(counts.draft, '130', 'the draft count is the whole list');
    assert.match(await b.eval(() => document.querySelector('.sp-pager__status').textContent), /Page 1 of 3.*Showing 1–50 of 130/);
    assert.equal(await b.eval(() => document.querySelector('.sp-pager').hidden), false);

    // Walk the pages by the pager: nothing missing, nothing repeated, last page is partial, Next is disabled there.
    const seen = [...first];
    for (let p = 2; p <= 3; p++) {
      await b.eval(() => document.querySelector('[data-pager=next]').click()); await wait(250);
      assert.equal(await b.eval(() => new URL(location.href).searchParams.get('page')), String(p), 'the page is in the address');
      seen.push(...await rows());
    }
    assert.equal(seen.length, 130); assert.equal(new Set(seen).size, 130, 'no repeated or missing permit across the pages');
    assert.deepEqual([...seen].sort(), [...made].sort(), 'the pages together hold exactly the worker\'s permits');
    assert.equal(await b.eval(() => document.querySelector('[data-pager=next]').getAttribute('aria-disabled')), 'true');
    assert.equal((await rows()).length, 30, 'the last page is the remainder');

    // Back and forward follow the pages.
    await b.eval(() => history.back()); await wait(300);
    assert.equal(await b.eval(() => new URL(location.href).searchParams.get('page')), '2');
    assert.deepEqual(await rows(), seen.slice(PAGE, 2 * PAGE));
    await b.eval(() => history.forward()); await wait(300);
    assert.deepEqual(await rows(), seen.slice(2 * PAGE));

    // A fresh load of ?page=2 shows page 2; an out-of-range page is clamped to the last page.
    await b.goto('/worker/permits/?page=2'); await b.until(() => document.querySelectorAll('#permitTableBody .permit-item').length > 0, 'rows');
    assert.deepEqual(await rows(), seen.slice(PAGE, 2 * PAGE));
    await b.goto('/worker/permits/?page=999'); await b.until(() => document.querySelectorAll('#permitTableBody .permit-item').length > 0, 'rows');
    assert.equal((await rows()).length, 30);

    // Search covers the whole list, not the page: a permit that is on page 3 is found from page 1, and the pager goes away.
    const onThirdPage = seen[120];
    await b.goto('/worker/permits/');
    await b.until(() => document.querySelectorAll('#permitTableBody .permit-item').length > 0, 'rows');
    await b.eval(v => { const s = document.getElementById('permitSearch'); s.value = v; s.dispatchEvent(new Event('input', { bubbles: true })); }, onThirdPage); await wait(300);
    assert.deepEqual(await rows(), [onThirdPage]);
    assert.equal(await b.eval(() => document.querySelector('.sp-pager').hidden), true, 'one match fits on one page');
    assert.match(await b.eval(() => document.getElementById('resultsCount').textContent), /^1 permit shown$/);
    await b.eval(() => { const s = document.getElementById('permitSearch'); s.value = 'no-such-permit'; s.dispatchEvent(new Event('input', { bubbles: true })); }); await wait(300);
    assert.equal(await b.eval(() => document.getElementById('permitsEmpty').hidden), false, 'an empty search shows the empty state');
    assert.equal((await rows()).length, 0);

    // Arabic, phone width, dark theme: the pager is readable and does not overflow.
    await b.goto('/worker/permits/'); await ui.language('ar'); await ui.theme('dark');
    await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
    await b.until(() => document.querySelectorAll('#permitCards .permit-item').length > 0, 'cards'); await wait(300);
    assert.match(await b.eval(() => document.querySelector('.sp-pager__status').textContent), /الصفحة 1 من 3.*عرض 1–50 من 130/);
    assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no horizontal overflow at phone width');
    await b.eval(() => document.querySelector('.sp-pager').scrollIntoView({ block: 'center' }));
    fs.writeFileSync(path.join(out, 'permits-ar-dark-phone.png'), Buffer.from((await b.command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await ui.language('en'); await ui.theme('light');
    await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await b.goto('/worker/permits/'); await b.until(() => !!document.querySelector('.sp-pager') && !document.querySelector('.sp-pager').hidden, 'pager'); await wait(300);
    await b.eval(() => document.querySelector('.sp-pager').scrollIntoView({ block: 'center' }));
    fs.writeFileSync(path.join(out, 'permits-en-light-desktop.png'), Buffer.from((await b.command('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    await ui.expectNoCspViolation('worker permits paging');
  } finally { await ui.stop(); }
});

test('S3-R: Work assignments renders one page of tasks and keeps the full count', { timeout: 1200000 }, async () => {
  const ui = await serverUi({ port: 5389 }), { b, people } = ui;
  const wait = ms => b.eval(m => new Promise(r => setTimeout(r, m)), ms);
  const cards = () => b.eval(() => [...document.querySelectorAll('#taskList .sp-worker-task')].map(c => c.querySelector('h3,h4,strong')?.textContent.trim() || c.textContent.trim().slice(0, 40)));
  try {
    for (let n = 0; n < 55; n++) await ui.task({ title: 'Synthetic paging task ' + String(n).padStart(2, '0') });
    await b.signIn(people.worker); await b.goto('/worker/tasks/');
    await b.until(() => document.querySelectorAll('#taskList .sp-worker-task').length > 0, 'task cards');
    assert.equal((await cards()).length, PAGE, 'one page of assignment cards');
    assert.match(await b.eval(() => document.querySelector('.sp-pager__status').textContent), /Page 1 of 2.*Showing 1–50 of 55/);
    const toolbar = await b.eval(() => document.getElementById('taskToolbar').textContent);
    assert.match(toolbar, /55/, 'the filter counts describe all 55 assignments');
    await b.eval(() => document.querySelector('[data-pager=next]').click()); await wait(300);
    assert.equal((await cards()).length, 5);
    assert.equal(await b.eval(() => new URL(location.href).searchParams.get('page')), '2');
    await b.eval(() => history.back()); await wait(300);
    assert.equal((await cards()).length, PAGE);
  } finally { await ui.stop(); }
});
