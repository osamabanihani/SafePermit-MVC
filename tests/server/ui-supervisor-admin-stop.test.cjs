/* The assigned supervisor and the admin can stop a permit from their own pages. The server already allowed both; this covers the page controls: what they send, what they say when
   the server refuses, and where they are absent. Real host, real browser, a throwaway database. Run: node --test tests/server/ui-supervisor-admin-stop.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const REASON = 'Scaffold tag missing at the work area';
const STOPPED = /Stopped|موقوف|متوقف/;

test('supervisor and admin stop work from their own pages', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5368 }), { b, people, sessions } = ui;
  const base = path.resolve('docs/qa/supervisor-admin-stop');
  fs.mkdirSync(base, { recursive: true });
  const out = fs.mkdtempSync(path.join(base, 'run-'));
  const errors = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const shot = async (name, selector) => {
    await b.eval(s => document.querySelector(s).scrollIntoView({ block: 'center' }), selector);
    await ui.delay(250);
    const s = await b.command('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(s.data, 'base64'));
  };
  const stored = async p => (await sessions.admin.get('/api/permits/' + p.id)).status;
  const cases = async p => (await sessions.safety.get('/api/safety/stop-work')).filter(c => c.permitNumber === p.permitNumber);
  const noOverflow = async () => assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scrolling');
  /** Answers matching requests with a status instead of letting them reach the server, and counts them. */
  async function refuse(urlPattern, status, run) {
    const seen = [], pending = [];
    const unlisten = b.on('Fetch.requestPaused', e => {
      seen.push(e.params.request.method);
      pending.push(b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: status, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }],
        body: Buffer.from(JSON.stringify({ code: 'FIXTURE_REFUSAL', message: 'Synthetic refusal' })).toString('base64') }));
    });
    await b.command('Fetch.enable', { patterns: [{ urlPattern, requestStage: 'Request' }] });
    try { await run(); } finally { await Promise.allSettled(pending); unlisten(); await b.command('Fetch.disable'); }
    return seen;
  }

  // ---- supervisor: permit details
  const openSupervisor = async (p, lang = 'en') => {
    await b.goto('/supervisor/permit-details/?id=' + p.permitNumber);
    await ui.language(lang);
    await b.until(id => document.getElementById('permitId').textContent.trim() === id && document.readyState === 'complete', 'supervisor details', p.permitNumber);
  };
  const supervisorForm = () => b.until(() => !!document.querySelector('.sp-worker-stop textarea'), 'supervisor stop form');
  const supervisorStop = reason => b.eval(text => {
    const form = document.querySelector('.sp-worker-stop form');
    form.querySelector('textarea').value = text; form.requestSubmit(); form.requestSubmit();
  }, reason);

  // ---- admin: permit control
  const openAdmin = async (p, lang = 'en') => {
    await b.goto('/admin/active-permits/?q=' + p.permitNumber);
    await ui.language(lang);
    await b.until(() => activePermitList.dataset.listState === 'ready' && !!activePermitList.querySelector('.active-card'), 'admin card');
  };
  const press = action => b.eval(a => { const button = document.querySelector('.active-card [data-action="' + a + '"]'); if (!button) throw Error('no button ' + a); button.click(); }, action);
  const write = text => b.eval(value => { const area = document.querySelector('.active-cancel textarea'); area.value = value; area.dispatchEvent(new Event('input', { bubbles: true })); }, text);
  const openForm = () => b.eval(() => { const form = document.querySelector('.active-cancel'); return form && { kind: form.dataset.kind, text: form.querySelector('textarea').value, forms: document.querySelectorAll('.active-cancel').length }; });
  const feedback = () => b.eval(() => activationFeedback.textContent);

  // The test company has ten work areas and two live permits in one area block each other, so later parts reuse the permits earlier ones left in the state they need.
  const left = {};
  try {
    await ui.desktop();
    await b.signIn(people.supervisor);

    for (const lang of ['en', 'ar']) await t.test('supervisor: a confirmed stop freezes the permit once and the whole page says so (' + lang + ')', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      if (lang === 'ar') { await ui.phone(); await ui.theme('dark'); }
      await openSupervisor(p, lang); await supervisorForm();
      await shot('supervisor-before-' + lang, '.sp-worker-stop'); await noOverflow();
      await supervisorStop(REASON);
      await b.until(() => document.querySelector('.sp-worker-stop textarea').disabled, 'stop confirmed');
      assert.equal(await stored(p), 'STOPPED');
      const recorded = await cases(p);
      assert.equal(recorded.length, 1, 'a double press records one case');
      assert.equal(recorded[0].reportedByName, people.supervisor.name);
      assert.equal(recorded[0].details, REASON);
      for (const id of ['permitStatus', 'recordStatus', 'monitorStatus']) assert.match(await b.eval(i => document.getElementById(i).textContent, id), STOPPED, id);
      // The status sits on the dark page header: it needs its own background and a readable contrast in both themes.
      assert.ok(await b.eval(() => {
        const style = getComputedStyle(permitStatus), paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgba = color => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = color; paint.fillRect(0, 0, 1, 1); return [...paint.getImageData(0, 0, 1, 1).data]; };
        const light = c => { const [r, g, l] = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * l; };
        const text = rgba(style.color), back = rgba(style.backgroundColor), [a, z] = [light(text), light(back)].sort((x, y) => y - x);
        return back[3] === 255 && (a + .05) / (z + .05) >= 4.5;
      }), 'the Stopped status is readable');
      assert.equal(await b.eval(() => document.getElementById('supervisorCompletionReport').hidden), true, 'a stopped permit has no report to review');
      assert.match(await b.eval(() => document.querySelector('.sp-worker-stop [role=status]').textContent), lang === 'ar' ? /تم إيقاف العمل.*مسؤول السلامة/ : /Work stopped.*Safety Officer/);
      await noOverflow(); await shot('supervisor-after-' + lang, '.sp-worker-stop');
      await ui.expectNoCspViolation('supervisor ' + lang);
      left.stopped = p;
      await ui.desktop(); await ui.theme('light');
    });

    await t.test('supervisor: a missing reason sends nothing, and a refused stop keeps the reason and claims nothing', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      await openSupervisor(p); await supervisorForm();
      const sent = await refuse('*/api/safety/stop-work', 500, async () => {
        await supervisorStop('no');
        await b.until(() => !!document.querySelector('.sp-worker-stop [role=alert]'), 'reason requested');
      });
      assert.deepEqual(sent, []);
      assert.match(await b.eval(() => document.querySelector('.sp-worker-stop [role=alert]').textContent), /Enter the reason/);
      assert.deepEqual(await b.eval(() => { const area = document.querySelector('.sp-worker-stop textarea'); return [area.getAttribute('aria-invalid'), document.activeElement === area]; }), ['true', true]);
      // A background read that changes nothing leaves the page as it is.
      assert.equal(await b.eval(() => { const title = document.getElementById('hazardList').firstElementChild; window.dispatchEvent(new CustomEvent('safepermit:permits-updated')); return title.isConnected; }), true);
      assert.equal(await stored(p), 'ACTIVE');

      for (const status of [403, 409, 503]) {
        const calls = await refuse('*/api/safety/stop-work', status, async () => {
          await supervisorStop(REASON);
          await b.until(() => /NOT/.test(document.querySelector('.sp-worker-stop [role=alert]')?.textContent || '') && !document.querySelector('.sp-worker-stop button').disabled, 'refusal ' + status);
        });
        assert.equal(calls.length, 1, 'HTTP ' + status + ' is sent once');
        const text = await b.eval(() => document.querySelector('.sp-worker-stop [role=alert]').textContent);
        assert.match(text, status === 503 ? /NOT confirmed/ : /NOT recorded/);
        assert.doesNotMatch(text, /tell the supervisor/, 'the supervisor is not told to tell the supervisor');
        assert.equal(await b.eval(() => document.querySelector('.sp-worker-stop textarea').value), REASON);
        assert.match(await b.eval(() => permitStatus.textContent), /Active/);
        assert.equal(await stored(p), 'ACTIVE');
      }
      left.active = p;
    });

    await t.test('supervisor: offered on approved and active permits only, and the page no longer calls itself read only', async () => {
      left.approved = (await ui.permit('APPROVED')).permit; left.closed = (await ui.permit('CLOSED')).permit;
      const pending = (await ui.permit('PENDING_SAFETY_REVIEW')).permit;
      await openSupervisor(left.approved); await supervisorForm();
      // The page's own labels only: the evidence panel inside it is read only and rightly says so. (The shared sidebar replaces the page's own one and its tip.)
      const labels = () => b.eval(() => ['.permit-view-label', '.permit-side-card--notice'].map(s => document.querySelector(s).textContent).join(' '));
      assert.doesNotMatch(await labels(), /read.only|view only/i);
      await ui.language('ar');
      assert.doesNotMatch(await labels(), /للقراءة فقط|عرض فقط/);
      for (const [stage, p] of Object.entries({ pending, stopped: left.stopped, closed: left.closed })) {
        await openSupervisor(p);
        await ui.delay(400);
        assert.equal(await b.eval(() => document.querySelectorAll('.sp-worker-stop').length), 0, stage);
      }
    });

    await b.signOut(); await b.signIn(people.admin);

    for (const lang of ['en', 'ar']) await t.test('admin: a confirmed stop freezes the permit once and the list shows it (' + lang + ')', async () => {
      const p = lang === 'en' ? left.active : (await ui.permit('ACTIVE')).permit;
      if (lang === 'ar') { await ui.phone(); await ui.theme('dark'); }
      await openAdmin(p, lang);
      await press('stop'); await write(REASON);
      await shot('admin-before-' + lang, '.active-cancel'); await noOverflow();
      await b.eval(() => { const confirm = document.querySelector('[data-action="confirm-stop"]'); confirm.click(); confirm.click(); });
      await b.until(() => activePermitList.dataset.listState === 'ready' && document.querySelector('.active-card .active-status')?.dataset.status === 'Stopped', 'card shows Stopped');
      assert.equal(await stored(p), 'STOPPED');
      const recorded = await cases(p);
      assert.equal(recorded.length, 1, 'a double press records one case');
      assert.equal(recorded[0].reportedByName, people.admin.name);
      assert.equal(recorded[0].details, REASON);
      assert.match(await feedback(), lang === 'ar' ? /تم إيقاف العمل/ : /Work stopped/);
      assert.doesNotMatch(await feedback(), /cancel|closed|before work|إلغاء التصريح|تم إغلاق/i, 'not the message of another action');
      assert.equal(await b.eval(() => document.querySelectorAll('.active-card [data-action="stop"], .active-cancel').length), 0);
      await noOverflow(); await shot('admin-after-' + lang, '.active-card');
      await ui.expectNoCspViolation('admin ' + lang);
      await ui.desktop(); await ui.theme('light');
    });

    await t.test('admin: a short reason sends nothing, and a refused stop keeps the reason, claims nothing and can be repeated', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      await openAdmin(p); await press('stop'); await write('no');
      const sent = await refuse('*/api/safety/stop-work', 500, async () => { await press('confirm-stop'); await ui.delay(300); });
      assert.deepEqual(sent, []);
      assert.match(await feedback(), /reason for stopping/i);

      await write(REASON);
      for (const status of [403, 409, 503]) {
        const calls = await refuse('*/api/safety/stop-work', status, async () => {
          await press('confirm-stop');
          await b.until(() => /NOT/.test(activationFeedback.textContent) && activePermitList.getAttribute('aria-busy') === 'false', 'refusal ' + status);
        });
        assert.equal(calls.length, 1, 'HTTP ' + status + ' is sent once');
        assert.match(await feedback(), status === 503 ? /NOT confirmed/ : /NOT recorded/);
        assert.equal(await b.eval(() => activationFeedback.dataset.state), 'error');
        assert.deepEqual(await openForm(), { kind: 'stop', text: REASON, forms: 1 });
        assert.equal(await stored(p), 'ACTIVE');
      }
      await press('confirm-stop');
      await b.until(() => document.querySelector('.active-card .active-status')?.dataset.status === 'Stopped', 'repeat confirmed');
      assert.equal(await stored(p), 'STOPPED');
    });

    await t.test('admin: a stop that was stored is never called unrecorded when only the list could not be read again', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      await openAdmin(p); await press('stop'); await write(REASON);
      await refuse('*/api/permits*', 403, async () => {
        await press('confirm-stop');
        await b.until(() => activePermitList.getAttribute('aria-busy') === 'false' && !/Checking/.test(activationFeedback.textContent), 'outcome shown');
      });
      assert.equal(await stored(p), 'STOPPED');
      assert.doesNotMatch(await feedback(), /NOT recorded/);
    });

    await t.test('admin: a stop reason never lands in the closure note, and an unsent stop reason survives a refresh', async () => {
      const { permit: p } = await ui.permit('ACTIVE');
      await openAdmin(p);
      await press('close'); await press('stop');
      assert.deepEqual(await openForm(), { kind: 'stop', text: '', forms: 1 }, 'an empty form gives way');
      await press('close'); await write('Weld finished and area cleaned'); await press('stop');
      assert.deepEqual(await openForm(), { kind: 'close', text: 'Weld finished and area cleaned', forms: 1 }, 'a written note is not dropped');
      assert.match(await feedback(), /closure note/i, 'the admin is told what is in the way');
      await press('dismiss-cancel'); await press('stop'); await write(REASON);
      await b.eval(() => window.dispatchEvent(new CustomEvent('safepermit:permits-updated')));
      await b.until(() => activePermitList.dataset.listState === 'ready' && !!document.querySelector('.active-cancel textarea'), 'form restored');
      assert.deepEqual(await openForm(), { kind: 'stop', text: REASON, forms: 1 });
    });

    await t.test('admin: offered on approved and active permits only', async () => {
      const offered = () => b.eval(() => document.querySelectorAll('.active-card [data-action="stop"]').length);
      await openAdmin(left.approved); assert.equal(await offered(), 1, 'approved');
      for (const stage of ['stopped', 'closed']) { await openAdmin(left[stage]); assert.equal(await offered(), 0, stage); }
    });

    assert.deepEqual(errors, []);
    console.log('Stop-work browser evidence: ' + out);
  } finally { off(); await ui.stop(); }
});
