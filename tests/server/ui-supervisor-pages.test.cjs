/* The supervisor's two busiest pages read in one pattern.
   Work assignments: every task is a card of the same width and the same slots in the same order (title and status, where and
   when, the safety officer's answer before release, the work scope behind one button, the workers, the quiet actions at the
   foot); only a card that needs the supervisor carries the orange edge.
   Permit details: the header, stop work, one next-step card, the final work report open, the permit's details, the four status
   layers, the safety evidence folded. An address that names the report lands on it; the way back to the list is kept.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-supervisor-pages.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('the supervisor assignments and permit pages read in one pattern', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5379 });
  const { b, people, sessions, world } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const size = (width, height = 900) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const enter = async () => {
    await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  };
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const hazard = { hazard: 'Sparks and fire', controls: 'Fire watch, blankets and an extinguisher at the work', initialLikelihood: 4, initialSeverity: 4, residualLikelihood: 2, residualSeverity: 2 };
    const plan = (title, area) => sessions.supervisor.call('POST', '/api/tasks', { title, description: title + ' as planned by the supervisor.', permitTypeId: world.type.id, siteId: world.site.id, areaId: world.areas[area].id, plannedStartAt: new Date(Date.now() + 3600000).toISOString(), plannedEndAt: new Date(Date.now() + 7 * 3600000).toISOString(), workerIds: [people.worker.id], hazards: [hazard] });
    await plan('Task with the safety officer', 3);
    const returned = await plan('Task returned by the safety officer', 5);
    await sessions.safety.call('POST', `/api/tasks/${returned.id}/return`, { comment: 'Add the hot-surface hazard first.' });
    const open = await ui.task({ title: 'Task open for the worker' });
    const waiting = await ui.permit('PENDING_SUPERVISOR_REVIEW', { title: 'Task awaiting review' });
    const reported = await ui.permit('ACTIVE', { title: 'Task with a sent report' });
    await sessions.worker.call('POST', `/api/permits/${reported.permit.id}/report`, { workCompleted: 'yes', hazards: reported.permit.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true, notes: 'Railing welded; area swept and handed back.' });
    const stopped = await ui.permit('STOPPED', { title: 'Stopped work' });
    await b.goto('/auth/login/');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'en'));
    await b.signIn(people.supervisor);

    const assignments = async () => { await b.goto('/supervisor/assignments/'); await until(() => document.querySelectorAll('.sp-supervisor-task').length >= 5, 'task cards'); };
    const card = title => `[...document.querySelectorAll('.sp-supervisor-task')].find(c => c.querySelector('h3').textContent === ${JSON.stringify(title)})`;

    await t.test('assignments: every card has the same slots in the same order and the same width', async () => {
      await assignments();
      const slots = await b.eval(() => [...document.querySelectorAll('.sp-supervisor-task')].map(c => ({
        title: c.querySelector('h3').textContent,
        slots: [...c.children].filter(el => el.getClientRects().length).map(el => el.matches('.sp-worker-task__header') ? 'title' : el.matches('dl') ? 'where-when' : el.matches('.sp-task-baseline') ? 'safety-answer' : el.matches('.sp-supervisor-task__more') ? 'scope' : el.matches('.sp-assignees') ? 'workers' : el.matches('.sp-supervisor-task__foot') ? 'actions' : el.tagName) })));
      for (const { title, slots: s } of slots) {
        const allowed = ['title', 'where-when', 'safety-answer', 'scope', 'workers', 'actions'];
        assert.deepEqual(s, allowed.filter(x => s.includes(x)), title + ' keeps the order');
        assert.deepEqual(s.slice(0, 2), ['title', 'where-when'], title);
        assert.ok(s.includes('scope') && s.includes('workers'), title);
      }
      assert.deepEqual(slots.find(x => x.title === 'Task returned by the safety officer').slots.slice(0, 4), ['title', 'where-when', 'safety-answer', 'scope'], 'the answer of the safety officer stays in view before release');
      for (const width of [1440, 390]) {
        await size(width);
        const widths = await b.eval(() => [...new Set([...document.querySelectorAll('.sp-supervisor-task')].map(c => Math.round(c.getBoundingClientRect().width)))]);
        assert.equal(widths.length, 1, width + ': one card width, also for a lone card in a group');
      }
      await ui.desktop();
      const columns = await b.eval(() => new Set([...document.querySelectorAll('.sp-supervisor-task')].map(c => Math.round(c.getBoundingClientRect().left))).size);
      assert.equal(columns, 2, 'two cards to a row on a wide screen');
    });

    await t.test('assignments: the orange edge marks only the cards that need the supervisor', async () => {
      const marked = await b.eval(() => Object.fromEntries([...document.querySelectorAll('.sp-supervisor-task')].map(c => [c.querySelector('h3').textContent, parseFloat(getComputedStyle(c).borderInlineStartWidth) > 2])));
      assert.equal(marked['Task returned by the safety officer'], true);
      assert.equal(marked['Task awaiting review'], true);
      assert.equal(marked['Task with a sent report'], true);
      assert.equal(marked['Task with the safety officer'], false);
      assert.equal(marked['Task open for the worker'], false);
    });

    await t.test('assignments: the scope opens from one 44 px button, by keyboard too; times stay whole; Arabic hours', async () => {
      const scope = await b.eval(`(() => { const c = ${card('Task open for the worker')}, d = c.querySelector('.sp-supervisor-task__more'); return { open: d.open, height: d.querySelector('summary').getBoundingClientRect().height, text: d.textContent }; })()`);
      assert.equal(scope.open, false);
      assert.ok(scope.height >= 43.5, 'scope button ' + scope.height);
      assert.match(scope.text, /Task open for the worker as planned by the supervisor\./);
      assert.match(scope.text, /Planned hazards · 1/, 'a released task keeps its planned hazards inside the scope');
      await b.eval(`${card('Task open for the worker')}.querySelector('.sp-supervisor-task__more summary').focus()`);
      await enter();
      await until(new Function(`return ${card('Task open for the worker')}.querySelector('.sp-supervisor-task__more').open`), 'Enter opens the scope');
      assert.notEqual(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
      const stamps = await b.eval(() => [...document.querySelectorAll('.sp-supervisor-task__stamp')].every(s => getComputedStyle(s).whiteSpace === 'nowrap' && s.querySelectorAll('time').length >= 1));
      assert.equal(stamps, true);
      await ui.language('ar');
      await until(() => document.documentElement.lang === 'ar' && /ساعات/.test(document.querySelector('.sp-worker-task__duration')?.textContent || ''), 'Arabic hours');
      assert.equal(await b.eval(() => document.querySelector('.sp-worker-task__duration').textContent), '6 ساعات');
      await ui.language('en');
    });

    await t.test('assignments: no sideways scrolling with everything open, both languages and themes', async () => {
      await assignments();
      await b.eval(() => document.querySelectorAll('.sp-supervisor-task__more,.sp-task-baseline details').forEach(d => { d.open = true; }));
      for (const lang of ['ar', 'en']) {
        await ui.language(lang);
        for (const theme of ['light', 'dark']) {
          await ui.theme(theme);
          for (const width of [1440, 768, 390, 320]) {
            await size(width);
            const m = await b.eval(() => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, outside: [...document.querySelectorAll('.sp-supervisor-task *')].filter(el => el.getClientRects().length).filter(el => { const r = el.getBoundingClientRect(), c = el.closest('.sp-supervisor-task').getBoundingClientRect(); return r.right > c.right + 1 || r.left < c.left - 1; }).length }));
            assert.deepEqual(m, { wide: false, outside: 0 }, `${lang} ${theme} ${width}`);
          }
        }
      }
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
    });

    const details = (permit, extra = '') => '/supervisor/permit-details/?id=' + encodeURIComponent(permit.permit.permitNumber) + extra;
    const openDetails = async (permit, extra) => {
      await b.goto(details(permit, extra));
      await until(n => document.getElementById('permitId')?.textContent === n && !document.getElementById('permitJourney').hidden && !!document.querySelector('#permitJourney .sp-journey-summary'), 'permit page', permit.permit.permitNumber);
    };
    const order = () => b.eval(() => {
      const names = { 'sp-breadcrumb': 'crumbs', 'permit-topbar': 'top', 'permit-hero': 'header', 'sp-worker-stop': 'stop', supervisorNow: 'next', supervisorCompletionReport: 'report', 'permit-grid': 'details', permitStatusLayers: 'layers', supervisorEvidenceFold: 'evidence' };
      return [...document.querySelector('.permit-content').children].filter(el => el.getClientRects().length)
        .map(el => names[el.id] || [...el.classList].map(c => names[c]).find(Boolean) || el.tagName + '.' + el.className);
    });
    const evidenceRead = () => until(() => !!document.querySelector('.sp-evidence__facts'), 'safety evidence read');

    await t.test('permit: the address that names the report lands on it, open, with the way back kept', async () => {
      const back = '&returnTo=' + encodeURIComponent('supervisor/active-supervision/');
      await openDetails(reported, back + '#supervisorCompletionReport'); await evidenceRead();
      await until(() => !!document.querySelector('#supervisorCompletionReport button.sp-btn--primary'), 'report actions');
      await until(() => { const r = supervisorCompletionReport.getBoundingClientRect(); return r.top >= -2 && r.top < innerHeight / 2; }, 'the report is on screen');
      await until(() => !!document.querySelector('.permit-content > .sp-worker-stop'), 'stop-work form');
      assert.deepEqual(await order(), ['crumbs', 'top', 'header', 'stop', 'next', 'report', 'details', 'layers', 'evidence']);
      assert.equal(await b.eval(() => !!document.querySelector('#supervisorCompletionReport').closest('details')), false, 'the report is never folded');
      assert.equal(await b.eval(() => new URLSearchParams(location.search).get('returnTo')), 'supervisor/active-supervision/');
      // Who sent it and when read as two separate pieces, in the page's one date shape.
      const sent = await b.eval(() => [...document.querySelectorAll('#supervisorCompletionReport .sp-cr__row')].map(r => [...r.querySelectorAll('dd > bdi')].map(x => x.textContent)).find(x => x.length));
      assert.equal(sent.length, 2, 'name and time isolated');
      assert.match(sent[1], /^\d{1,2} [A-Z][a-z]{2} \d{4} · \d\d:\d\d$/);
      // The card's own link to the report moves there in place, so the page (and the typed comment) is not reloaded.
      await b.eval(() => { window.__samePage = true; scrollTo(0, 0); reportReviewComment.value = 'Checked on site.'; });
      await b.eval(() => document.querySelector('#supervisorNow a[href*="#supervisorCompletionReport"]').click());
      await until(() => { const r = supervisorCompletionReport.getBoundingClientRect(); return r.top >= -2 && r.top < innerHeight / 2; }, 'the link moves to the report');
      assert.deepEqual(await b.eval(() => [window.__samePage, reportReviewComment.value, new URLSearchParams(location.search).get('returnTo')]), [true, 'Checked on site.', 'supervisor/active-supervision/']);
    });

    await t.test('permit: one next-step card, the record without repeats, the status says its tone', async () => {
      assert.deepEqual(await b.eval(() => ({
        title: supervisorNowTitle.textContent,
        note: !!supervisorNow.querySelector('.permit-side-card--notice') && supervisorNow.querySelector('.permit-side-card--notice').getClientRects().length > 0,
        repeats: ['monitorStatus', 'recordStatus'].map(id => document.getElementById(id).getClientRects().length),
        flow: document.querySelectorAll('.permit-flow__item').length > 0 && [...document.querySelectorAll('.permit-flow__item')].every(n => !n.getClientRects().length),
        filled: ['monitorStatus', 'recordStatus'].map(id => document.getElementById(id).textContent.trim()),
      })), { title: 'Next step', note: true, repeats: [0, 0], flow: true, filled: ['Active', 'Active'] });
      const pill = await b.eval(() => ({ pill: permitStatus.getBoundingClientRect().width, box: permitStatus.parentElement.getBoundingClientRect().width }));
      assert.ok(pill.pill < pill.box * 0.8, 'the status pill is as wide as its word, not the box');
      assert.match(await b.eval(() => scheduleMeta.textContent), /^\d{1,2} [A-Z][a-z]{2} \d{4} · \d\d:\d\d – \d/);
      await openDetails(stopped); await evidenceRead();
      await until(() => supervisorEvidenceFold.open, 'the evidence opens for blockers');
      assert.equal(await b.eval(() => permitStatus.classList.contains('permit-status--danger')), true);
      assert.deepEqual(await order(), ['crumbs', 'top', 'header', 'next', 'details', 'layers', 'evidence']);
    });

    await t.test('permit: a link into the folded evidence opens it in place; an unknown permit shows no empty parts', async () => {
      await openDetails(reported); await evidenceRead();
      assert.equal(await b.eval(() => supervisorEvidenceFold.open), false);
      await b.eval(() => { window.__samePage = true; document.querySelector('#supervisorNow a[href$="#safetyEvidenceTitle"]').click(); });
      await until(() => supervisorEvidenceFold.open && document.activeElement === supervisorEvidenceFold.querySelector('summary'), 'the link opens the evidence');
      assert.equal(await b.eval(() => window.__samePage), true);
      await b.goto('/supervisor/permit-details/?id=PTW-0000');
      await until(() => !!document.querySelector('.sp-permit-state--missing'), 'not-found message');
      assert.deepEqual(await b.eval(() => ['supervisorNow', 'supervisorCompletionReport', 'supervisorEvidenceFold'].map(id => document.getElementById(id)?.getClientRects().length || 0)), [0, 0, 0]);
    });

    await t.test('permit: every width, both languages and themes: no sideways scrolling, 44 px bar, a keyboard opens the fold', async () => {
      await openDetails(reported); await evidenceRead();
      await until(() => !!document.querySelector('#supervisorCompletionReport button.sp-btn--primary'), 'report actions');
      await b.eval(() => { supervisorEvidenceFold.open = true; });
      for (const lang of ['ar', 'en']) {
        await ui.language(lang);
        for (const theme of ['light', 'dark']) {
          await ui.theme(theme);
          for (const width of [1440, 1024, 768, 390, 320]) {
            await size(width);
            const m = await b.eval(() => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, bar: supervisorEvidenceFold.querySelector('summary').getBoundingClientRect().height >= 43.5 }));
            assert.deepEqual(m, { wide: false, bar: true }, `${lang} ${theme} ${width}`);
          }
        }
      }
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
      await b.eval(() => { supervisorEvidenceFold.open = false; supervisorEvidenceFold.querySelector('summary').focus(); });
      await enter();
      await until(() => supervisorEvidenceFold.open, 'Enter opens the fold');
      assert.notEqual(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
    });

    void waiting; void open;
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation();
  } finally { await ui.stop(); }
});
