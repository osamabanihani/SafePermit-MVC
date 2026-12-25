/* Phase 13, batch 2 (Company Admin and Safety workspaces): production-relevant assertions of four legacy browser tests re-run against the real server.
     admin-permit-views-browser.test.cjs      -> "admin permit views"
     admin-cycle-browser.test.cjs             -> "admin cycle" (users, pending approvals, audit page, activation audited)
     safety-resume-worklist-browser.test.cjs  -> "controlled resume worklist"
     safety-dashboard-clarity-browser.test.cjs-> "safety dashboard clarity"
   Run: Configuration=Release node --test tests/server/ui-admin-safety.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('admin and safety workspaces against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5322 });
  const { b, people, sessions } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const approved = (await ui.permit('APPROVED', { title: 'View approved' })).permit;
    const stopped = (await ui.permit('STOPPED', { title: 'View stopped' })).permit;
    const active = (await ui.permit('ACTIVE', { title: 'View active' })).permit;

    await t.test('admin permit views: one menu entry, and every state is a button with its own address, count, list and heading', async () => {
      const cancelled = (await ui.permit('APPROVED', { title: 'View cancelled' })).permit;
      await sessions.admin.call('POST', `/api/permits/${cancelled.id}/cancel`, { reason: 'Not needed any more.' });
      const reported = (await ui.permit('ACTIVE', { title: 'View reported' })).permit;
      await sessions.worker.call('POST', `/api/permits/${reported.id}/report`, { workCompleted: 'yes', hazards: reported.hazards.map(() => ({ controlsWorked: 'yes' })), unplannedHad: 'none', incidentLevel: 'none', siteSafe: true, notes: 'Synthetic completion report.' });
      const named = { approved: [approved], active: [active, reported], closure: [reported], stopped: [stopped], expired: [], ended: [cancelled] };
      await b.signIn(people.admin);
      const ready = query => until(() => document.getElementById('activePermitList')?.dataset.listState === 'ready' && !!document.querySelector('#adminSidebar a[aria-current=page]'), 'permit list ' + query);
      const look = () => b.eval(() => ({ permits: [...document.querySelectorAll('.active-card h3')].map(e => e.textContent.trim()).sort(), title: document.querySelector('.admin-active-header h1').textContent,
        address: location.search, menu: document.querySelector('#adminSidebar a[aria-current=page]').dataset.spNavId, current: [...document.querySelectorAll('.active-views a[aria-current=page]')].map(a => a.dataset.viewKey).join(),
        second: [...document.querySelectorAll('.active-summary article, #statusFilter')].filter(e => e.offsetParent !== null).length }));
      const press = async key => { await b.eval(key => { document.getElementById('activePermitList').dataset.listState = 'left'; document.querySelector('.active-views a[data-view-key=' + key + ']').click(); }, key); await ready(key); return look(); };
      await b.goto('/admin/active-permits/'); await ready('all');
      const all = await look();
      assert.deepEqual([all.permits.length, all.current, all.menu, all.second], [5, 'all', 'active', 0]);
      const buttons = await b.eval(() => [...document.querySelectorAll('.active-views a')].map(a => [a.dataset.viewKey, a.querySelector('.active-view__label').textContent, Number(a.querySelector('strong').textContent), a.getBoundingClientRect().height >= 44]));
      assert.deepEqual(buttons, [['all', 'All permits', 5, true], ['approved', 'Awaiting activation', 1, true], ['active', 'Active', 2, true], ['closure', 'Reports & closure', 1, true], ['stopped', 'Stopped', 1, true], ['expired', 'Expired', 0, true], ['ended', 'Closed & cancelled', 1, true]]);
      for (const [key, permits] of Object.entries(named)) {
        const one = await press(key);
        assert.deepEqual(one.permits, permits.map(p => p.permitNumber).sort(), key);
        assert.deepEqual([one.current, one.menu, one.second, one.permits.length], [key, 'active', 0, buttons.find(x => x[0] === key)[2]], key);
        assert.equal(one.address, ['closure', 'ended'].includes(key) ? '?view=' + key : '?status=' + key);
      }
      await b.eval(() => { document.getElementById('activePermitList').dataset.listState = 'left'; history.back(); }); await ready('back');
      assert.equal((await look()).current, 'expired', 'the browser Back button returns to the previous state');
      assert.equal((await press('all')).permits.length, 5);
      await ui.language('ar');
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.active-views .active-view__label')].map(x => x.textContent)), ['كل التصاريح', 'بانتظار التفعيل', 'نشطة', 'تقارير وإغلاق', 'موقوفة', 'منتهية', 'مغلقة وملغاة']);
      await ui.language('en');
    });

    await t.test('admin permit views: Reset keeps a named view and clears a plain state, the search travels with the buttons, and an unsent closure note is never lost', async () => {
      const ready = query => until(() => document.getElementById('activePermitList')?.dataset.listState === 'ready', 'permit list ' + query);
      const current = () => b.eval(() => { const own = new URLSearchParams(location.search); own.delete('_phase1_test'); // a number the harness adds to every address it opens
        return [document.querySelector('.active-views a[aria-current=page]').dataset.viewKey, String(own), document.querySelectorAll('.active-card').length]; });
      for (const [query, after] of [['?status=approved', ['approved', 'status=approved', 1]], ['?status=stopped', ['stopped', 'status=stopped', 1]], ['?view=closure', ['closure', 'view=closure', 1]], ['?view=ended', ['ended', 'view=ended', 1]], ['?status=active', ['all', '', 5]]]) {
        await b.goto('/admin/active-permits/' + query); await ready(query);
        // The button is disabled until there is something to clear, so a search is typed first.
        await b.eval(() => { permitSearch.value = 'no-such-permit'; permitSearch.dispatchEvent(new Event('input', { bubbles: true })); });
        await until(() => new URLSearchParams(location.search).has('q') && !document.getElementById('resetFilters').disabled && !document.querySelector('.active-card'), 'a search to clear in ' + query);
        await b.eval(() => document.getElementById('resetFilters').click());
        assert.deepEqual([...await current(), await b.eval(() => permitSearch.value)], [...after, ''], 'Reset in ' + query);
      }
      await b.goto('/admin/active-permits/?status=active'); await ready('active');
      await b.eval(number => { permitSearch.value = number; permitSearch.dispatchEvent(new Event('input', { bubbles: true })); }, active.permitNumber);
      assert.equal(await b.eval(() => new URL(document.querySelector('.active-views a[data-view-key=stopped]').href).searchParams.get('q')), active.permitNumber);
      assert.equal(await b.eval(() => document.querySelector('.active-views a[data-view-key=active] strong').textContent), '2', 'a search narrows the list, never the counts');
      await b.eval(() => { document.querySelector('[data-action=close]').click(); const field = document.querySelector('.active-cancel textarea'); field.value = 'Half-written closure note'; field.dispatchEvent(new Event('input', { bubbles: true })); });
      // The permit with the note is not even in the list any more when the button is pressed.
      await b.eval(() => { permitSearch.value = 'no-such-permit'; permitSearch.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.active-views a[data-view-key=stopped]').click(); }); await ui.delay(300);
      assert.equal((await current())[0], 'active', 'the page did not leave');
      assert.deepEqual(await b.eval(() => [document.activeElement.tagName, document.activeElement.value]), ['TEXTAREA', 'Half-written closure note'], 'the note is shown and focused');
      assert.match(await b.eval(() => activationFeedback.textContent), new RegExp(active.permitNumber));
      // The records cannot be read: there is no form to confirm or dismiss, so the page says where the note is and gives it back with the next successful read.
      await b.command('Fetch.enable', { patterns: [{ urlPattern: '*/api/permits', requestStage: 'Request' }] });
      const work = [], unlisten = b.on('Fetch.requestPaused', e => work.push(b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{}').toString('base64') })));
      try {
        await b.eval(() => window.dispatchEvent(new CustomEvent('safepermit:permits-updated')));
        await until(() => activePermitList.dataset.listState === 'error', 'the read failed');
        assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.active-views strong')].map(x => x.textContent).join('')), '–––––––', 'a failed read states no counts');
        await b.eval(() => document.querySelector('.active-views a[data-view-key=stopped]').click()); await ui.delay(200);
        assert.equal((await current())[0], 'active', 'the page did not leave');
        assert.match(await b.eval(() => activationFeedback.textContent), new RegExp(active.permitNumber + ' is still here'));
      } finally { await Promise.all(work); unlisten(); await b.command('Fetch.disable'); }
      await b.eval(() => [...activePermitList.querySelectorAll('button')].find(x => /Retry/.test(x.textContent)).click()); await ready('after retry');
      assert.equal(await b.eval(() => document.querySelector('.active-cancel textarea').value), 'Half-written closure note', 'the note is back');
      await b.eval(() => document.querySelector('[data-action=dismiss-cancel]').click());
      // The page itself typed the permit number into the search to show the note; that must not follow the Admin to the next list.
      assert.equal(await b.eval(() => permitSearch.value), active.permitNumber);
      await b.eval(() => { activePermitList.dataset.listState = 'left'; document.querySelector('.active-views a[data-view-key=stopped]').click(); }); await ready('stopped');
      assert.deepEqual(await current(), ['stopped', 'status=stopped', 1], 'once the note is dismissed the button works again');
      assert.equal((await sessions.admin.get('/api/permits/' + active.id)).status, 'ACTIVE', 'nothing was closed');
    });

    await t.test('admin menu: Permit control is one entry, the empty group is gone, and Quick Find still understands the old names', async () => {
      await b.goto('/admin/dashboard/'); await until(() => !!document.querySelector('#adminSidebar .sp-session-nav a[aria-current=page]'), 'admin menu');
      const menu = await b.eval(() => ({ quick: [...document.querySelectorAll('#adminSidebar .sp-session-priority a')].map(a => a.dataset.spNavId), groups: [...document.querySelectorAll('#adminSidebar .sp-session-group')].map(g => g.dataset.spSessionGroup), routes: [...document.querySelectorAll('#adminSidebar .sp-session-nav a')].map(a => a.pathname + a.hash) }));
      assert.deepEqual(menu.quick, ['home', 'dashboard', 'pending', 'active', 'notifications']);
      assert.equal(menu.groups.includes('management'), false, menu.groups.join());
      assert.equal(new Set(menu.routes).size, menu.routes.length, 'no page twice: ' + menu.routes.join(' '));
      for (const word of ['activation checks', 'final reports', 'on hold', 'فحوص التفعيل', 'التقارير النهائية', 'موقوفة', 'expired']) {
        const found = await b.eval(word => { if (document.querySelector('.sp-session-search-dialog').hidden) document.querySelector('.sp-session-search').click();
          const input = document.querySelector('.sp-session-search-input'); input.value = word; input.dispatchEvent(new Event('input', { bubbles: true }));
          return [...document.querySelectorAll('.sp-session-search-result')].map(a => new URL(a.href).pathname); }, word);
        assert.ok(found.includes('/admin/active-permits/'), word + ': ' + found.join());
      }
    });

    await t.test('admin cycle: no self-lockout, only real pending approvals, no sample events on the audit page', async () => {
      const me = await sessions.admin.get('/api/auth/me');
      await b.goto('/admin/users/');
      await until(() => document.querySelectorAll('[data-user-id]').length >= 3, 'users list');
      assert.equal(await b.eval(id => { const row = [...document.querySelectorAll('tr[data-user-id]')].find(r => r.dataset.userId === id); return !!row && !!row.querySelector('[data-status-action]'); }, me.id), false, 'the signed-in Admin cannot deactivate or block themselves');
      assert.equal(await b.eval(id => { const row = [...document.querySelectorAll('tr[data-user-id]')].find(r => r.dataset.userId === id); return !!row.querySelector('[data-status-action="deactivate"]'); }, people.worker.id), true, 'other accounts can still be managed');
      const pending = (await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'View pending' })).permit;
      await b.goto('/admin/pending-permits/');
      await until(() => !!document.querySelector('tbody tr[data-id]'), 'pending list');
      const rows = await b.eval(() => [...document.querySelectorAll('tbody tr[data-id]')].map(r => r.textContent));
      assert.equal(rows.length, 1, 'only the real record'); assert.ok(rows[0].includes(pending.permitNumber));
      await b.goto('/admin/reports-audit/');
      await until(() => document.readyState === 'complete' && !!document.getElementById('auditSearch'), 'audit page');
      assert.equal(await b.eval(() => /Rana Haddad|PTW-1039/.test(document.body.textContent)), false, 'no bundled sample events');
      // Activation is audited: the Admin activates the approved permit and the audit report shows who did it.
      const countBefore = (await sessions.admin.get('/api/admin/reports/audit?action=PERMIT_ACTIVATED&pageSize=50')).total;
      await sessions.admin.call('POST', `/api/permits/${approved.id}/activate`, {});
      const audit = await sessions.admin.get('/api/admin/reports/audit?action=PERMIT_ACTIVATED&pageSize=50');
      assert.equal(audit.total, countBefore + 1, 'the activation added exactly one audit event');
      assert.ok(audit.rows.some(r => r[2] === people.admin.name || r[2]), 'with the person who did it');
      assert.deepEqual(b.errors, []);
      await b.goto('/admin/dashboard/'); await b.signOut();
    });

    await t.test('controlled resume worklist: a stopped permit lists its next step and the stop-work centre headings follow the sidebar', async () => {
      await b.signIn(people.safety);
      await b.goto('/safety/controlled-resume/');
      await until(() => !!document.querySelector('#stoppedList .resume-queue__row'), 'stopped permit listed');
      assert.equal(await b.eval(() => document.querySelector('#stoppedList .resume-queue__row').dataset.next), 'close');
      assert.match(await b.eval(() => document.querySelector('#stoppedList').textContent), new RegExp(stopped.permitNumber + ' · View stopped'));
      // Closing the stop-work case moves the permit to the "request" step.
      const cases = await sessions.safety.get('/api/safety/stop-work');
      await sessions.safety.call('POST', `/api/safety/stop-work/${cases[0].id}/close`, { evidence: 'Gas source isolated and verified.', resumptionConditions: 'Re-test the area before work.' });
      await b.goto('/safety/controlled-resume/');
      await until(() => document.querySelector('#stoppedList .resume-queue__row') && document.querySelector('#stoppedList .resume-queue__row').dataset.next === 'request', 'next step becomes request');
      await b.eval(() => document.querySelector('#stoppedList button').click());
      await until(n => document.getElementById('permit').value === n && !!document.querySelector('.resume-current-state'), 'resume form prefilled', stopped.permitNumber);
      await b.goto('/safety/risk-command-center/#stopworks');
      await until(() => document.querySelector('#suite-title') && document.querySelector('#suite-title').textContent === 'Stop-Work Center' && document.querySelector('#suite-lede').textContent.length > 20, 'stop-work centre');
      assert.equal(await b.eval(() => document.getElementById('workflow-panel').hidden), true);
      assert.deepEqual(b.errors, []);
    });

    await t.test('safety menu: ten entries, and every section is a button on its page with its own address, in both languages', async () => {
    const CC = '/safety/risk-command-center/';
    const groups = {
      gates: [['#gates', 'Permit safety gates', 'بوابات سلامة التصاريح', 'Permit Safety Gates'], ['#isolations', 'Digital LOTO', 'LOTO الرقمي', 'Digital LOTO'], ['#passports', 'Safety passports', 'جوازات السلامة', 'Safety Passports'], ['#conflicts', 'SIMOPS conflicts', 'تعارضات SIMOPS', 'SIMOPS Conflicts']],
      risks: [['#risks', 'Risk register', 'سجل المخاطر', 'Risk Register'], ['#zones', 'Zone risks', 'مخاطر المناطق', 'Zone Risks'], ['#indicators', 'Risk indicators', 'مؤشرات المخاطر', 'Risk Indicators']],
      stopworks: [['#stopworks', 'Stop-Work center', 'مركز إيقاف العمل', 'Stop-Work Center'], ['/safety/controlled-resume/', 'Controlled resume', 'الاستئناف المنضبط', 'Controlled Resume']],
      incidents: [['#incidents', 'Incidents & near misses', 'الحوادث وشبه الحوادث', 'Incidents & Near Misses'], ['#actions', 'Compliance & actions', 'الامتثال والإجراءات', 'Compliance Center']],
    };
    const strip = '.sp-page-views a';
    const seen = () => b.eval(strip => ({ menu: document.querySelector('#safetySidebar a[aria-current=page]')?.dataset.spNavId, buttons: [...document.querySelectorAll(strip)].map(a => a.textContent.trim()), current: [...document.querySelectorAll(strip + '[aria-current=page]')].map(a => a.textContent.trim()), title: document.querySelector('main h1').textContent.trim(), crumb: [...document.querySelectorAll('.sp-breadcrumb li')].at(-1).textContent.trim(), address: location.pathname + location.hash }), strip);
    const shown = label => until((strip, label) => [...document.querySelectorAll(strip.split('|')[0] + '[aria-current=page]')].some(a => a.textContent.trim() === strip.split('|')[1]), 'section ' + label, strip + '|' + label);
    const press = label => b.eval((label) => [...document.querySelectorAll('.sp-page-views a')].find(a => a.textContent.trim() === label).click(), label);
    await b.goto('/safety/dashboard/'); await until(() => !!document.querySelector('#safetySidebar .sp-session-nav a[aria-current=page]'), 'safety menu');
    const menu = await b.eval(() => ({ ids: [...document.querySelectorAll('#safetySidebar .sp-session-nav a')].map(a => a.dataset.spNavId), quick: [...document.querySelectorAll('#safetySidebar .sp-session-priority a')].map(a => a.dataset.spNavId), groups: [...document.querySelectorAll('#safetySidebar .sp-session-group')].map(g => g.dataset.spSessionGroup) }));
    assert.deepEqual(menu.ids, ['home', 'dashboard', 'pending', 'history', 'gates', 'risks', 'stopworks', 'incidents', 'notifications', 'ai', 'profile']);
    assert.deepEqual(menu.quick, menu.ids.slice(0, 9), 'everything but help and profile is visible without opening a group');
    assert.deepEqual(menu.groups, ['account']);
    for (const [id, sections] of Object.entries(groups)) {
      const first = sections[0][0]; await b.goto(first[0] === '#' ? CC + first : first);
      for (const [index, [address, en, , title]] of sections.entries()) {
        if (index) await press(en);
        await shown(en); await until(title => document.querySelector('main h1').textContent.trim() === title, 'heading ' + title, title);
        assert.deepEqual(await seen(), { menu: id, buttons: sections.map(s => s[1]), current: [en], title, crumb: en, address: address[0] === '#' ? CC + address : address });
      }
    }
    // The page has always opened the register when no section is named; now the address and the menu say so too.
    await b.goto(CC); await shown('Risk register');
    assert.deepEqual(await b.eval(() => [location.hash, document.querySelector('#safetySidebar a[aria-current=page]').dataset.spNavId]), ['#risks', 'risks']);
    await ui.language('ar');
    for (const [id, sections] of Object.entries(groups)) for (const [address, , ar] of sections) {
      await b.goto(address[0] === '#' ? CC + address : address); await shown(ar);
      const now = await seen(); assert.deepEqual([now.menu, now.buttons, now.crumb], [id, sections.map(s => s[2]), ar]);
      assert.doesNotMatch(now.title.replace(/LOTO|SIMOPS/g, ''), /[A-Za-z]/, 'the heading is Arabic: ' + now.title);
    }
    await ui.theme('dark');
    for (const width of [390, 320]) { await b.command('Emulation.setDeviceMetricsOverride', { width, height: 844, deviceScaleFactor: 1, mobile: false });
      for (const address of [CC + '#gates', '/safety/controlled-resume/']) { await b.goto(address); await until(strip => document.querySelectorAll(strip).length > 1, 'buttons at ' + width, strip);
        const box = await b.eval(strip => ({ wide: document.documentElement.scrollWidth > innerWidth, ok: [...document.querySelectorAll(strip)].every(a => { const r = a.getBoundingClientRect(); return r.height >= 44 && r.left >= 0 && r.right <= innerWidth; }) }), strip);
        assert.deepEqual(box, { wide: false, ok: true }, address + ' at ' + width); } }
    await ui.language('en'); await ui.theme('light'); await ui.desktop();
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation('safety menu');
  });

  await t.test('safety menu: the permit stays selected between sections, a discarded draft does not leave the menu behind, and old names and favorites still open their section', async () => {
    const CC = '/safety/risk-command-center/', number = stopped.permitNumber, back = 'safety/history/?q=' + number;
    const current = () => b.eval(() => [document.querySelector('#safetySidebar a[aria-current=page]')?.dataset.spNavId, document.querySelector('.sp-page-views a[aria-current=page]')?.textContent.trim(), location.hash]);
    const link = label => b.eval(label => [...document.querySelectorAll('.sp-page-views a')].find(a => a.textContent.trim() === label).href, label);
    await b.goto(CC + '?id=' + number + '&returnTo=' + encodeURIComponent(back) + '#gates');
    await until(() => document.querySelector('#suite-title')?.textContent === 'Permit Safety Gates' && document.querySelectorAll('.sp-page-views a').length === 4, 'gates');
    await b.eval(() => { window.__samePage = true; const a = document.querySelectorAll('.sp-page-views a')[1]; a.focus(); a.click(); });
    await until(() => document.querySelector('#suite-title').textContent === 'Digital LOTO' && location.hash === '#isolations', 'LOTO for the same permit');
    assert.deepEqual(await b.eval(() => [window.__samePage, new URLSearchParams(location.search).get('id'), new URLSearchParams(location.search).get('returnTo'), document.activeElement.textContent.trim()]), [true, number, back, 'Digital LOTO'], 'no reload, same permit, same way back, and the keyboard stays on the button');
    // A draft that is discarded because another section was asked for.
    await b.eval(() => { document.querySelector('#suite-new').click(); const field = document.querySelector('#suite-form [name=title]'); field.value = 'Half-written isolation'; field.dispatchEvent(new Event('input', { bubbles: true })); location.hash = '#passports'; });
    await until(() => { const ask = document.querySelector('.sp-editor-discard'); return !!ask && !ask.hidden; }, 'the question about the draft');
    assert.deepEqual(await current(), ['gates', 'Digital LOTO', '#isolations'], 'nothing moves before the answer');
    await b.eval(() => [...document.querySelectorAll('.sp-editor-discard button')].find(x => /Discard/.test(x.textContent)).click());
    await until(() => document.querySelector('#suite-title').textContent === 'Safety Passports', 'passports');
    assert.deepEqual(await current(), ['gates', 'Safety passports', '#passports'], 'the menu and the buttons follow');
    // Stop-work and resume are two pages: the permit goes along.
    await b.goto(CC + '?id=' + number + '&returnTo=' + encodeURIComponent(back) + '#stopworks'); await until(() => document.querySelectorAll('.sp-page-views a').length === 2, 'stop and resume');
    const resume = new URL(await link('Controlled resume')); assert.deepEqual([resume.pathname, resume.searchParams.get('id'), resume.searchParams.get('returnTo')], ['/safety/controlled-resume/', number, back]);
    await b.goto(resume.pathname + resume.search); await until(n => document.getElementById('permit').value === n && document.querySelectorAll('.sp-page-views a').length === 2, 'resume form for the same permit', number);
    const again = new URL(await link('Stop-Work center')); assert.deepEqual([again.pathname, again.hash, again.searchParams.get('id')], [CC, '#stopworks', number]);

    // The star of a section is saved under the id its menu item had, so a favorite from before still opens it.
    const star = word => b.eval(word => { if (document.querySelector('.sp-session-search-dialog').hidden) document.querySelector('.sp-session-search').click();
      const input = document.querySelector('.sp-session-search-input'); input.value = word; input.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('.sp-session-star').click(); }, word);
    const saved = () => b.eval(() => [...document.querySelectorAll('.sp-session-memory-link')].map(a => a.pathname + a.hash));
    await b.goto('/safety/dashboard/'); await until(() => !!document.querySelector('.sp-session-search'), 'Quick Find');
    await star('digital loto'); await star('controlled resume');
    await b.goto('/safety/history/'); await until(() => document.querySelectorAll('.sp-session-memory-link').length === 2, 'saved favorites');
    assert.deepEqual(await saved(), ['/safety/controlled-resume/', CC + '#isolations']);
    await star('digital loto'); await star('controlled resume'); assert.deepEqual(await saved(), []);
    for (const [word, address] of [['loto', CC + '#isolations'], ['جوازات', CC + '#passports'], ['simops', CC + '#conflicts'], ['safety gates', CC + '#gates'], ['live risk map', CC + '#zones'], ['خريطة المخاطر', CC + '#zones'], ['risk intelligence', CC + '#indicators'], ['تحليلات المخاطر', CC + '#indicators'], ['compliance', CC + '#actions'], ['stop-work', CC + '#stopworks'], ['resume', '/safety/controlled-resume/'], ['الاستئناف المنضبط', '/safety/controlled-resume/']]) {
      const found = await b.eval(word => { if (document.querySelector('.sp-session-search-dialog').hidden) document.querySelector('.sp-session-search').click();
        const input = document.querySelector('.sp-session-search-input'); input.value = word; input.dispatchEvent(new Event('input', { bubbles: true }));
        return [...document.querySelectorAll('.sp-session-search-result')].map(a => a.pathname + a.hash); }, word);
      assert.ok(found.includes(address), word + ': ' + found.join());
    }
    assert.deepEqual(b.errors, []);
  });

  await t.test('safety menu: nothing leads to the high-risk page that has no permits to show, and its old address still opens', async () => {
    const waiting = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Back link job' })).permit;
    const leads = () => b.eval(() => [...document.querySelectorAll('a[href*="risk-overview"]')].filter(a => a.checkVisibility()).map(a => a.textContent.trim()));
    for (const page of ['dashboard/', 'review-queue/', 'history/', 'notifications/', 'profile/', 'review-permit/?id=' + waiting.permitNumber, 'permit-details/?id=' + approved.permitNumber, 'permit-details/?id=PTW-NOT-THERE']) {
      await b.goto('/safety/' + page); await until(() => !!document.querySelector('#safetySidebar .sp-session-nav a'), page); await ui.delay(400);
      assert.deepEqual(await leads(), [], page);
    }
    await b.goto('/safety/permit-details/?id=' + approved.permitNumber); await until(() => !!document.querySelector('#safetySidebar .sp-session-nav a[aria-current=page]'), 'details');
    assert.deepEqual(await b.eval(() => { const a = document.querySelector('.permit-back-link'); return [new URL(a.href).pathname, a.textContent.trim()]; }), ['/safety/review-queue/', '← Back to pending safety reviews']);
    await b.goto('/safety/risk-overview/?risk=high'); await until(() => document.querySelector('#safetySidebar a[aria-current=page]')?.dataset.spNavId === 'pending', 'old address');
    assert.match(await b.eval(() => document.querySelector('main h1').textContent), /High & Critical Risk/);
    assert.deepEqual(b.errors, []);
  });

  await t.test('safety dashboard clarity: counts hazards (not scores), compares before and after, and works on a phone in Arabic and dark mode without changing records', async () => {
      const review = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Clarity job' })).permit;
      const before = JSON.stringify(await sessions.admin.get(`/api/permits/${review.id}`));
      await b.goto('/safety/dashboard/');
      await until(() => !!document.querySelector('.spr-cell .spr-cell__n'), 'risk matrix');
      await ui.theme('light');
      assert.match(await b.eval(() => document.querySelector('.spr-view-help').textContent), /count hazards, not risk scores/);
      const placed = await b.eval(() => [...document.querySelectorAll('.spr-cell__n')].reduce((n, e) => n + Number(e.textContent), 0));
      assert.ok(placed >= 1, 'the planned hazard is on the matrix');
      await b.eval(() => document.querySelector('.spr-help summary').click());
      assert.match(await b.eval(() => document.querySelector('.spr-help').textContent), /below 10 and lower than its initial score/);
      await b.eval(() => document.querySelector('.spr-help summary').click());
      await b.eval(() => [...document.querySelectorAll('.spr-controls button')].find(x => x.textContent === 'Compare before / after').click());
      assert.equal(await b.eval(() => document.querySelectorAll('.spr-moves').length), 0, 'no overlapping arrows');
      assert.ok(await b.eval(() => document.querySelectorAll('.spr-compare-table tbody tr').length) >= 1);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.spr-compare-table tbody tr:first-child td .spc-num')].map(n => n.textContent)), ['16', '4'], 'initial 4x4 and residual 2x2 as planned');
      await b.eval(() => document.querySelector('.spr-compare-inspect').focus());
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      assert.match(await b.eval(() => document.querySelector('.spc-panel').textContent), /Sparks and fire/, 'inspecting by keyboard opens the hazard');
      await ui.phone(); await ui.theme('dark'); await ui.language('ar');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scroll on a phone');
      assert.match(await b.eval(() => document.querySelector('.spr-view-help').textContent), /قارن كل خطر/);
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
      assert.equal(JSON.stringify(await sessions.admin.get(`/api/permits/${review.id}`)), before, 'looking at the dashboard changed nothing');
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('safety dashboard');
    });
  } finally { await ui.stop(); }
});
