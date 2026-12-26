/* The worker's permit page reads in one order: the header, the stop-work form, one next-step card, the final report (folded),
   the record, the four status layers, the safety evidence (folded). Folded parts open from their links, on every click and
   from an address that names them; typing in the report survives a language switch and a refresh of the permits.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-worker-permit-page.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('the worker permit page reads in one order', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5378 });
  const { b, people } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const page = (permit, extra = '') => '/worker/permit-details/?id=' + encodeURIComponent(permit.permit.permitNumber) + extra;
  const open = async (permit, extra) => {
    await b.goto(page(permit, extra));
    await until(n => document.getElementById('permitId')?.textContent === n && !document.getElementById('permitJourney').hidden && !!document.querySelector('#permitJourney .sp-journey-summary'), 'permit page ' + permit.permit.permitNumber, permit.permit.permitNumber);
  };
  const evidenceRead = () => until(() => !!document.querySelector('.sp-evidence__facts'), 'safety evidence read');
  // The visible parts of the page, in the order a person meets them.
  const order = () => b.eval(() => {
    const names = { 'sp-breadcrumb': 'crumbs', 'details-topbar': 'top', 'details-hero': 'header', 'sp-worker-stop': 'stop', workerNow: 'next', workerReportFold: 'report', 'details-grid': 'record', permitStatusLayers: 'layers', workerEvidenceFold: 'evidence' };
    return [...document.querySelector('.details-content').children].filter(el => el.getClientRects().length)
      .map(el => names[el.id] || [...el.classList].map(c => names[c]).find(Boolean) || el.tagName + '.' + el.className);
  });
  const visible = selector => b.eval(s => [...document.querySelectorAll(s)].filter(el => el.getClientRects().length).map(el => el.textContent.trim()), selector);
  const size = (width, height = 900) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const made = {};
    for (const stage of ['ACTIVE', 'RETURNED', 'STOPPED', 'PENDING_SAFETY_REVIEW']) made[stage] = await ui.permit(stage, { title: 'Page ' + stage });
    await b.goto('/auth/login/');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'en'));
    await b.signIn(people.worker);

    await t.test('active: header, stop work, one next step, the report folded, then the record, the layers and the evidence folded', async () => {
      await open(made.ACTIVE, '&returnTo=' + encodeURIComponent('worker/permits/?status=active')); await evidenceRead();
      await until(() => !!document.querySelector('.details-content > .sp-worker-stop'), 'stop-work form');
      assert.deepEqual(await order(), ['crumbs', 'top', 'header', 'stop', 'next', 'report', 'record', 'layers', 'evidence']);
      assert.deepEqual(await visible('#workerNow .sp-btn--primary'), ['Open final work report']);
      assert.equal(await b.eval(() => document.getElementById('workerNowTitle').textContent), 'Next step');
      assert.deepEqual(await b.eval(() => [workerReportFold.open, workerEvidenceFold.open]), [false, false]);
      assert.deepEqual(await visible('.details-now__note'), [], 'an active permit is not "under review"');
      assert.deepEqual(await visible('.details-side-card'), [], 'no side column repeats the status and the approvals');
      // The status the tests and the language switch read is still written, only not shown twice.
      assert.equal(await b.eval(() => recordStatus.textContent.trim()), 'Active');
      assert.match(await b.eval(() => scheduleText.textContent), /^\d{1,2} [A-Z][a-z]{2} \d{4} · \d{2}:\d{2} – (\d{2}:\d{2}|\d{1,2} [A-Z][a-z]{2} \d{4} · \d{2}:\d{2})$/);
    });

    await t.test('the next-step button opens the report on every click and keeps the way back to the list', async () => {
      const before = await b.eval(() => location.search);
      for (let round = 0; round < 2; round++) {
        await b.eval(() => { workerReportFold.open = false; document.querySelector('#workerNow a.sp-btn--primary').click(); });
        assert.deepEqual(await b.eval(() => [workerReportFold.open, location.hash, document.activeElement === workerReportFold.querySelector('summary')]), [true, '#workerCompletionReport', true]);
      }
      assert.equal(await b.eval(() => location.search), before);
      assert.match(before, /returnTo=/);
      await b.eval(() => { workerEvidenceFold.open = false; document.querySelector('#workerNow a[href="#safetyEvidenceTitle"]').click(); });
      assert.equal(await b.eval(() => workerEvidenceFold.open), true);
    });

    await t.test('typing in the report survives a language switch and a refresh of the permits; the section stays open', async () => {
      await b.eval(() => { workerReportFold.open = true; const area = document.querySelector('#workerCompletionReport textarea'); area.value = 'Half-typed note 42'; area.dispatchEvent(new Event('input', { bubbles: true })); });
      await ui.language('ar');
      await until(() => document.getElementById('workerNowTitle').textContent === 'الخطوة التالية', 'Arabic next step');
      assert.equal(await b.eval(() => workerReportFold.querySelector('.details-fold__title').textContent), 'التقرير النهائي للعمل');
      await b.eval(() => window.dispatchEvent(new Event('safepermit:permits-updated')));
      await ui.language('en');
      await until(() => document.getElementById('workerNowTitle').textContent === 'Next step', 'English next step');
      assert.deepEqual(await b.eval(() => [workerReportFold.open, document.querySelector('#workerCompletionReport textarea').value]), [true, 'Half-typed note 42']);
    });

    await t.test('an address that names a folded part opens it', async () => {
      await open(made.ACTIVE, '#workerCompletionReport');
      await until(() => workerReportFold.open, 'report opened from the address');
      await open(made.ACTIVE, '#safetyEvidenceTitle'); await evidenceRead();
      await until(() => workerEvidenceFold.open, 'evidence opened from the address');
    });

    await t.test('returned: one card with the reviewer\'s words and one main button, the correction form', async () => {
      await open(made.RETURNED); await evidenceRead();
      assert.deepEqual(await order(), ['crumbs', 'top', 'header', 'next', 'record', 'layers', 'evidence']);
      assert.deepEqual(await visible('#workerNow .sp-btn--primary'), ['Open correction form']);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#workerNow .sp-btn--primary')].filter(el => el.getClientRects().length).map(el => el.id)), ['correctionAction']);
      const card = await b.eval(() => workerNow.innerText);
      assert.match(card, /^Next step\nRead comments and correct\nNext responsibility: Worker/);
      assert.match(card, /Reviewer: /);
      assert.equal(await b.eval(() => workerNextStep.querySelector('h2').getClientRects().length), 0, 'one title for the card');
      assert.deepEqual(await visible('.details-now__note'), []);
    });

    await t.test('pending review: the "under review" note appears in the next-step card', async () => {
      await open(made.PENDING_SAFETY_REVIEW);
      assert.equal((await visible('#workerNow .details-now__note')).length, 1);
      assert.deepEqual(await visible('#workerNow .sp-btn--primary'), []);
    });

    await t.test('stopped: open blockers open the safety evidence without a click', async () => {
      await open(made.STOPPED); await evidenceRead();
      await until(() => workerEvidenceFold.open, 'evidence opened for blockers');
      assert.deepEqual(await order(), ['crumbs', 'top', 'header', 'next', 'record', 'layers', 'evidence']);
      assert.ok((await visible('.sp-evidence__blockers li')).length > 0);
      assert.equal((await visible('#workerNow a[href$="#safetyEvidenceTitle"]')).length, 1, 'the card still leads to the stop reason and the blockers');
    });

    await t.test('every width, both languages and themes: no sideways scrolling, 44 px bars, a keyboard opens a fold', async () => {
      await open(made.ACTIVE); await evidenceRead();
      await b.eval(() => { workerReportFold.open = true; workerEvidenceFold.open = true; });   // measured with everything open
      for (const lang of ['ar', 'en']) {
        await ui.language(lang);
        for (const theme of ['light', 'dark']) {
          await ui.theme(theme);
          for (const width of [1440, 1024, 768, 390, 320]) {
            await size(width);
            const m = await b.eval(() => ({ wide: document.documentElement.scrollWidth > innerWidth + 1, bars: [...document.querySelectorAll('.details-fold__summary')].filter(s => s.getClientRects().length).map(s => s.getBoundingClientRect().height >= 43.5) }));
            assert.deepEqual(m, { wide: false, bars: [true, true] }, `${lang} ${theme} ${width}`);
          }
        }
      }
      await ui.desktop();
      await b.eval(() => { workerEvidenceFold.open = false; workerEvidenceFold.querySelector('summary').focus(); });
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await until(() => workerEvidenceFold.open, 'Enter opens the fold');
      assert.notEqual(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'none');
    });

    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation();
  } finally { await ui.stop(); }
});
