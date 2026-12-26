/* M3-a: the LOTO section of the evidence panel shows only what the isolation record stores, and says so where a fact is not recorded.
   Real host, real browser, throwaway SQL database. Nothing here changes a status, a gate or a permission. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('M3-a LOTO evidence panel: honest facts for pending, verified and released records (EN/AR, phone widths, roles)', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5391 });
  const { b, sessions, people } = ui;
  const loaded = () => b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence');
  const lotoText = () => b.eval(() => { const d = document.querySelector('[data-evidence-kind="isolations"]'); const section = d.closest('details.details-fold'); if (section) section.open = true; d.open = true; return d.innerText.replace(/\s+/g, ' '); });
  const show = async (role, number) => { await b.signIn(people[role]); await b.goto('/' + { worker: 'worker', supervisor: 'supervisor', safety: 'safety', admin: 'admin' }[role] + (role === 'admin' ? '/review-permit/' : '/permit-details/') + '?id=' + number); await loaded(); };
  try {
    const made = await ui.permit('APPROVED'); const id = made.permit.id, number = made.permit.permitNumber;
    const type = (await sessions.admin.get('/api/permit-types')).find(x => x.id === made.permit.permitTypeId);
    await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
    const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'M3a pump isolation', location: 'Pump room 4', energyAndControlDetails: 'Electrical supply locked at panel 4 (synthetic test text)' });

    await t.test('pending: details are recorded text, execution and verification are not claimed', async () => {
      await show('safety', number); await ui.desktop(); await ui.language('en');
      const text = await lotoText();
      assert.match(text, /Recorded isolation details \(free text — not an approved isolation plan\)/);
      assert.match(text, /Electrical supply locked at panel 4/);
      assert.match(text, /Physical isolation \/ lock application\s+Not separately recorded/);
      assert.match(text, /Verification\s+none recorded yet/);
      assert.match(text, /Release\s+not recorded/);
      assert.match(text, /Whether earlier evidence is still current after later changes is not tracked on this record/);
      assert.doesNotMatch(text, /Verified under existing rules|Verification recorded|marked released/i);
      assert.doesNotMatch(text, /Pump room 4/, 'location is not exposed by the evidence API and is not guessed');
    });

    await t.test('verified: evidence and time are shown as stored; verifier identity is not shown; execution still not claimed', async () => {
      await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'Zero-energy test recorded at panel 4', expectedVersion: iso.version });
      await show('safety', number); await ui.language('en');
      const text = await lotoText();
      assert.match(text, /Verification\s+recorded as VERIFIED/);
      assert.match(text, /Zero-energy test recorded at panel 4/);
      assert.match(text, /Verification recorded at/);
      assert.match(text, /Verifier identity\s+not shown in this view/);
      assert.match(text, /Physical isolation \/ lock application\s+Not separately recorded/);
      assert.match(text, /Release\s+not recorded/);
      assert.match(text, /cannot close while it is still applied/);
      assert.ok(!text.includes(people.safety.name), 'no user name is placed in the panel');
    });

    await t.test('released: release is only the CLOSED status; its time and actor are not claimed', async () => {
      await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/release', { evidence: 'Locks removed and area handed back', expectedVersion: iso.version + 1 });
      const before = await sessions.safety.get('/api/safety/review/' + id), permitBefore = (await sessions.safety.get('/api/permits/' + id)).status;
      await show('safety', number); await ui.language('en');
      const text = await lotoText();
      assert.match(text, /Release\s+recorded as CLOSED/);
      assert.match(text, /Release time and actor are not shown in this view/);
      assert.match(text, /Locks removed and area handed back/, 'the stored evidence text is shown as stored');
      assert.match(text, /Last verification time stored on the record/);
      assert.doesNotMatch(text, /Released at|Released by|Release time:/);
      assert.doesNotMatch(text, /Next: remains applied/);
      assert.deepEqual(await sessions.safety.get('/api/safety/review/' + id), before, 'reading the panel changes no review result');
      assert.equal((await sessions.safety.get('/api/permits/' + id)).status, permitBefore, 'nor the permit status');
    });

    await t.test('Arabic, RTL, themes and phone widths; the same honest facts for every role', async () => {
      for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
        await show(role, number);
        await ui.phone(); await ui.language('ar'); await ui.theme('dark');
        const text = await lotoText();
        assert.match(text, /التفاصيل المسجلة للعزل \(نص حر — ليست خطة عزل معتمدة\)/, role);
        assert.match(text, /تطبيق العزل والأقفال فعليًا\s+غير مسجّل بشكل منفصل/, role);
        assert.match(text, /الإطلاق\s+مسجّل بحالة CLOSED/, role);
        assert.match(text, /وقت الإطلاق والجهة التي نفّذته غير معروضين في هذه الشاشة/, role);
        assert.match(text, /هوية المتحقِّق\s+غير معروضة في هذه الشاشة/, role);
        assert.equal(await b.eval(() => document.documentElement.dir), 'rtl', role);
        for (const width of [320, 390, 768]) {
          await b.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 768 });
          assert.equal(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), true, role + ' ' + width);
        }
        await ui.theme('light'); await ui.language('en'); await ui.desktop();
        assert.ok(!(await lotoText()).includes(people.safety.name), role + ': no restricted user information');
      }
      await ui.expectNoCspViolation('loto evidence');
    });
  } finally { await ui.stop(); }
});

test('M3-a manual isolation action: a stale page is refused after a refresh, keeps the entered evidence and never repeats the action; the server answers 409 for a second verify', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5390 });
  const { b, sessions, people } = ui;
  try {
    const made = await ui.permit('APPROVED'); const id = made.permit.id;
    const type = (await sessions.admin.get('/api/permit-types')).find(x => x.id === made.permit.permitTypeId);
    await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
    const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'M3a conflict isolation', energyAndControlDetails: 'Locked at panel 9 (synthetic test text)' });
    await b.signIn(people.safety); await b.goto('/safety/risk-command-center/#isolations'); await ui.language('en'); await ui.desktop();
    await b.until(() => [...document.querySelectorAll('#suite-list *, main *')].some(x => /M3a conflict isolation/.test(x.textContent || '') && x.children.length === 0), 'isolation listed');
    await b.eval(() => { window.__verifyCalls = 0; const o = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u) { if (/\/verify$/.test(String(u))) window.__verifyCalls++; return o.apply(this, arguments); }; const f = window.fetch; window.fetch = function (u) { if (/\/verify$/.test(String(u && u.url || u))) window.__verifyCalls++; return f.apply(this, arguments); }; });
    await b.eval(() => { const row = [...document.querySelectorAll('article, li, tr, .record-row')].find(x => /M3a conflict isolation/.test(x.textContent) && x.querySelector('button')); [...row.querySelectorAll('button')].find(x => /edit/i.test(x.textContent)).click(); });
    await b.until(() => !!document.querySelector('#suite-form [name=evidence]'), 'edit form with evidence field');
    // Another session verifies the isolation first, so this page is now stale.
    await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'Verified by another officer meanwhile', expectedVersion: iso.version });
    await b.eval(() => { const f = document.getElementById('suite-form'); f.elements.status.value = 'Verified'; f.elements.evidence.value = 'My own entered verification notes, kept after the refusal'; f.requestSubmit(); });
    await b.until(() => /changed while this form was open/.test(document.querySelector('.sp-editor-error')?.textContent || ''), 'review message shown after the page re-read the current state');
    const state = await b.eval(() => ({ notes: document.getElementById('suite-form').elements.evidence.value, calls: window.__verifyCalls, formOpen: document.querySelector('#suite-form').offsetParent !== null }));
    await b.delay(1500);
    assert.equal(state.notes, 'My own entered verification notes, kept after the refusal', 'entered evidence is retained');
    assert.equal(state.formOpen, true, 'the form stays open for the user to review');
    assert.equal(await b.eval(() => window.__verifyCalls), 0, 'the page sent no verify request on its own after re-reading a state that no longer allows it');
    // The server itself refuses a second verify with 409 and does not overwrite the first officer's evidence.
    const again = await sessions.safety.raw('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'A second verification attempt', expectedVersion: iso.version });
    assert.equal(again.status, 409);
    const current = (await sessions.safety.get('/api/permits/' + id + '/safety-evidence')).sections.find(x => x.key === 'isolations').items[0];
    assert.equal(current.status, 'VERIFIED'); assert.match(current.evidence, /another officer meanwhile/); assert.doesNotMatch(current.evidence, /second verification attempt|My own entered/);
  } finally { await ui.stop(); }
});
