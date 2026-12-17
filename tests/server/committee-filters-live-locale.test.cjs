/* Remaining committee UI defects: stable lifecycle filtering and non-destructive live copy. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
test('Admin filters and task editor locale preserve authoritative state and unsent input', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5367 }), { b, people, sessions } = ui;
  const base = path.resolve('docs/qa/committee-filters-locale-20261122'); fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'run-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  async function language(value) { await b.until(() => !!window.SafePermitI18n, 'locale service'); await b.eval(async value => { await SafePermitI18n.ready(); SafePermitI18n.setLanguage(value); }, value); }
  const ready = () => b.until(() => document.querySelector('#activePermitList')?.dataset.listState === 'ready', 'Admin list ready');
  const states = () => b.eval(() => [...document.querySelectorAll('#activePermitList .active-status')].map(x => x.dataset.status));
  const shot = async name => { const s = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64')); };
  try {
    for (const stage of ['APPROVED', 'ACTIVE', 'CLOSED', 'STOPPED']) await ui.permit(stage);
    await b.signIn(people.admin);
    for (const lang of ['en', 'ar']) await t.test('Approved deep link, refresh and reset stay Approved in ' + lang, async () => {
      await b.goto('/admin/active-permits/?status=approved'); await language(lang); await ready();
      assert.equal(await b.eval(() => statusFilter.value), 'Approved');
      assert.deepEqual(await states(), ['Approved']);
      await b.eval(() => document.getElementById('resetFilters').click());
      assert.equal(await b.eval(() => statusFilter.value), 'Approved'); assert.deepEqual(await states(), ['Approved']);
      assert.equal(await b.eval(() => new URLSearchParams(location.search).get('status')), 'approved');
      await b.goto(await b.eval(() => location.pathname + location.search)); await ready(); await language(lang);
      assert.equal(await b.eval(() => statusFilter.value), 'Approved'); assert.deepEqual(await states(), ['Approved']);
      await shot('approved-' + lang);
    });
    await t.test('Arabic general filter keeps stable values and retranslated cards after data refresh', async () => {
      await b.goto('/admin/active-permits/'); await language('ar'); await ready();
      assert.deepEqual(await b.eval(() => [...statusFilter.options].map(o => o.value)), ['', 'Approved', 'Active', 'Closed', 'Stopped', 'Cancelled', 'Expired']);
      await b.eval(() => { statusFilter.value = 'Stopped'; statusFilter.dispatchEvent(new Event('change', { bubbles: true })); });
      assert.deepEqual(await states(), ['Stopped']);
      // No click/change translation timer accompanies an external repository refresh.
      await b.eval(() => window.dispatchEvent(new CustomEvent('safepermit:permits-updated'))); await ready();
      assert.deepEqual(await states(), ['Stopped']);
      assert.equal(await b.eval(() => document.querySelector('.active-status').textContent.trim()), 'موقوف');
      assert.equal(await b.eval(() => [...document.querySelectorAll('.active-meta > span')].some(n => /^(Status|Site \/ Area|End \/ validity)$/.test(n.textContent.trim()))), false);
      await b.eval(() => { statusFilter.value = 'Cancelled'; statusFilter.dispatchEvent(new Event('change', { bubbles: true })); });
      assert.deepEqual(await states(), []); assert.match(await b.eval(() => activePermitList.textContent), /لا تطابق/);
      await b.eval(() => document.getElementById('resetFilters').click()); assert.equal((await states()).length, 4);
      await ui.phone(); await ui.theme('dark'); await shot('admin-all-ar-dark-phone');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false);
      await ui.desktop(); await ui.theme('light');
    });
    await t.test('fixed Stopped view keeps its scope through reset and browser back/forward', async () => {
      await b.goto('/admin/active-permits/?status=approved'); await ready();
      await b.goto('/admin/active-permits/?status=stopped'); await ready();
      assert.deepEqual(await states(), ['Stopped']);
      await b.eval(() => document.getElementById('resetFilters').click());
      assert.equal(await b.eval(() => new URLSearchParams(location.search).get('status')), 'stopped');
      const history = await b.command('Page.getNavigationHistory'), stopped = history.entries[history.currentIndex], approved = history.entries[history.currentIndex - 1];
      assert.equal(new URL(approved.url).searchParams.get('status'), 'approved');
      await b.command('Page.navigateToHistoryEntry', { entryId: approved.id });
      await b.until(() => new URLSearchParams(location.search).get('status') === 'approved' && document.querySelector('#activePermitList')?.dataset.listState === 'ready', 'back to approved');
      assert.deepEqual(await states(), ['Approved']);
      await b.command('Page.navigateToHistoryEntry', { entryId: stopped.id });
      await b.until(() => new URLSearchParams(location.search).get('status') === 'stopped' && document.querySelector('#activePermitList')?.dataset.listState === 'ready', 'forward to stopped');
      assert.deepEqual(await states(), ['Stopped']);
    });
    await t.test('task hazard copy changes language without replacing or clearing fields', async () => {
      await b.signIn(people.supervisor); await language('en'); await b.goto('/supervisor/assignments/#taskEditorTitle'); // the planning form is its own tab
      await b.until(() => !!document.querySelector('#taskForm [data-k=controls]'), 'task hazard editor');
      await b.eval(() => {
        const row = document.querySelector('#taskForm .sp-th__row');
        row.querySelector('[data-k=hazard]').value = 'Synthetic <hazard> retained';
        const field = row.querySelector('[data-k=controls]'); field.value = 'Unsent controls\nInspect and record the check';
        for (const [key, value] of Object.entries({ initialLikelihood: '3', initialSeverity: '4', residualLikelihood: '1', residualSeverity: '3' })) {
          row.querySelector('[data-k=' + key + ']').value = value; row.querySelector('[data-k=' + key + ']').dispatchEvent(new Event('change', { bubbles: true }));
        }
        window.__hazardControls = field; field.focus(); field.setSelectionRange(2, 9);
        const box = document.querySelector('.sp-worker-list__rows input[name=workerIds]');
        box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
        const search = document.querySelector('.sp-worker-list__bar input[type=search]');
        search.value = box.parentElement.dataset.name.slice(0, 2); window.__workerQuery = search.value; search.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await language('ar');
      const result = await b.eval(() => {
        const row = document.querySelector('#taskForm .sp-th__row'), f = row.querySelector('[data-k=controls]');
        return { labels: [...row.querySelectorAll('.sp-th__field > span')].map(n => n.textContent), text: f.value, same: f === window.__hazardControls,
          focus: document.activeElement === f, selection: [f.selectionStart, f.selectionEnd], values: [...row.querySelectorAll('select')].map(s => s.value),
          scores: [...row.querySelectorAll('.sp-th__score')].map(n => n.textContent), add: row.parentElement.nextElementSibling.textContent, legend: row.querySelector('legend').textContent };
      });
      assert.ok(result.labels.every(label => /[\u0600-\u06ff]/.test(label)), JSON.stringify(result.labels));
      assert.equal(result.text, 'Unsent controls\nInspect and record the check'); assert.equal(result.same, true); assert.equal(result.focus, true);
      assert.deepEqual(result.selection, [2, 9]); assert.deepEqual(result.values, ['3', '4', '1', '3']);
      assert.deepEqual(result.scores, ['قبل الإجراءات: 12', 'مع الإجراءات: 3']); assert.match(result.add, /إضافة خطر/); assert.match(result.legend, /الخطر 1/);
      const surrounding = await b.eval(() => ({
        title: document.querySelector('.sp-task-hazards-field > legend').textContent,
        intro: document.querySelector('.sp-task-hazards-field > p').textContent,
        search: document.querySelector('.sp-worker-list__bar input[type=search]').placeholder,
        all: document.querySelector('.sp-worker-list__all').textContent,
        count: document.querySelector('.sp-worker-list__count').textContent,
        chosen: document.querySelectorAll('.sp-worker-list__rows input:checked').length,
        queryUnchanged: document.querySelector('.sp-worker-list__bar input[type=search]').value === window.__workerQuery
      }));
      assert.match(surrounding.title, /المخاطر المخططة/); assert.match(surrounding.intro, /اذكر مخاطر/);
      assert.equal(surrounding.search, 'ابحث عن عامل'); assert.match(surrounding.all, /تحديد الكل/); assert.match(surrounding.count, /1 من 2 محدد/);
      assert.equal(surrounding.chosen, 1); assert.equal(surrounding.queryUnchanged, true);
      await b.eval(() => document.querySelector('#taskForm .sp-th__row').scrollIntoView({ block: 'center' })); await shot('hazard-editor-ar');
      await language('en');
      assert.match(await b.eval(() => document.querySelector('#taskForm .sp-th__field > span').textContent), /Hazard and possible harm/);
      assert.equal(await b.eval(() => document.querySelector('.sp-task-hazards-field > legend').textContent), 'Planned hazards and required controls');
      assert.equal(await b.eval(() => document.querySelector('.sp-worker-list__bar input[type=search]').placeholder), 'Search workers');
      assert.equal(await b.eval(() => document.activeElement === window.__hazardControls), true);
      await ui.expectNoCspViolation('filters and locale');
    });
    await t.test('Arabic Worker details stay translated after an asynchronous final-report submission', async () => {
      const p = (await ui.permit('ACTIVE')).permit;
      await b.signIn(people.worker); await b.goto('/worker/permit-details/?id=' + p.permitNumber); await language('ar');
      await b.until(() => !!document.querySelector('#workerCompletionReport form'), 'report form');
      let release, requestSeen = false; const held = new Promise(resolve => { release = resolve; }), work = [], transportErrors = [];
      const unlisten = b.on('Fetch.requestPaused', e => { requestSeen = true; work.push(held.then(() => b.command('Fetch.continueRequest', { requestId: e.params.requestId })).catch(e => transportErrors.push(e.message))); });
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/permits/*/report', requestStage: 'Request' }] });
      try {
        await b.eval(() => {
          const form = document.querySelector('#workerCompletionReport form');
          for (const [name, value] of Object.entries({ workCompleted: 'yes', hazard0: 'yes', unplannedHad: 'none', incidentLevel: 'none' })) form.querySelector('[name=' + name + '][value=' + value + ']').checked = true;
          form.elements.siteSafe.checked = true; form.elements.notes.value = 'Synthetic handback; do not perform real work'; form.requestSubmit();
        });
        assert.equal(await b.eval(() => document.querySelector('#workerCompletionReport [type=submit]').disabled), true);
        // Deliberately hold the network beyond the existing 0/120ms interaction translation passes.
        await ui.delay(200); assert.equal(requestSeen, true); release();
        await b.until(() => [...document.querySelectorAll('#workerCompletionReport button')].some(b => /سحب التقرير/.test(b.textContent)), 'report submitted');
        assert.equal((await sessions.admin.get('/api/permits/' + p.id)).report.status, 'SUBMITTED');
        assert.equal(await b.eval(() => document.getElementById('permitStatus').textContent.trim()), 'نشط');
        assert.equal(await b.eval(() => document.getElementById('recordStatus').textContent.trim()), 'نشط');
        await shot('worker-report-after-submit-ar');
      } finally { release(); await Promise.all(work); unlisten(); await b.command('Fetch.disable'); }
      assert.deepEqual(transportErrors, []);
    });
    assert.deepEqual(errors, []); console.log('Filters and locale screenshots: ' + out);
  } finally { off(); await ui.stop(); }
});
