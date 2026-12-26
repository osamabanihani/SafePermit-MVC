/* Phase 6: the list, review-dialog, notification, QR and verification behaviours that the old sample-data tests covered, now against records that the
   real server holds (real host, throwaway SQL Server database, real browser). Requires dotnet, SQL Server and Chrome/Edge.
   Run: Configuration=Release node --test tests/server/lists-reviews-notifications.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startHost } = require('./harness.cjs');

test('server-mode lists, review dialogs, notifications and references', { timeout: 900000 }, async t => {
  const host = await startHost({ port: 5311 });
  const world = await host.company();
  const b = await host.browser();
  const { people, sessions } = world;
  try {
    // Records in every stage, each in its own work area so that no two live permits overlap in one place.
    const A = world.areas;
    const pendingSupervisor = (await host.permitAt(world, 'PENDING_SUPERVISOR_REVIEW', { title: 'Replace valve', area: A[0] })).permit;
    const pendingSafety = (await host.permitAt(world, 'PENDING_SAFETY_REVIEW', { title: 'Inspect tank flange', area: A[1] })).permit;
    const pendingAdmin = (await host.permitAt(world, 'PENDING_ADMIN_APPROVAL', { title: 'Clean boiler tubes', area: A[2] })).permit;
    const approved = (await host.permitAt(world, 'APPROVED', { title: 'Service compressor', area: A[3] })).permit;
    const active = (await host.permitAt(world, 'ACTIVE', { title: 'Weld pump bracket', area: A[4] })).permit;
    const number = p => p.permitNumber;
    const status = async id => (await sessions.admin.get('/api/permits/' + id)).status;

    await t.test('the lists restore search and filter state from the address and can be cleared (server records)', async () => {
      const lists = [
        ['safety', ['safety/review-queue/', 'queueSearch'], ['safety/history/', 'historySearch']],
        ['admin', ['admin/pending-permits/', 'permitSearch']],
        ['supervisor', ['supervisor/history/', 'historySearch'], ['supervisor/active-supervision/', 'activeSearch']],
      ];
      for (const [role, ...routes] of lists) {
        await b.signIn(people[role]);
        for (const [route, searchId] of routes) {
          await b.goto('/' + route + '?q=phase-six-no-match&risk=high');
          await b.until(() => !!document.querySelector('.sp-list-feedback'), route + ' list feedback');
          await b.until(() => ['filtered', 'empty', 'ready'].includes(document.querySelector('.sp-list-feedback').dataset.state), route + ' settled');
          assert.equal(await b.eval(id => document.getElementById(id).value, searchId), 'phase-six-no-match', route);
          if (await b.eval(() => !!document.getElementById('riskFilter'))) assert.equal(await b.eval(() => document.getElementById('riskFilter').value), 'high', route);
          assert.equal(await b.eval(() => document.querySelector('.sp-list-feedback').dataset.state), 'filtered', route + ' has rows, none match the filter');
          await b.eval(() => document.querySelector('.sp-list-feedback button').click());
          await b.until(id => document.getElementById(id).value === '', route + ' cleared', searchId);
        }
        if (role === 'safety') {
          // The risk overview lists only High or Critical residual risk, which the server never lets through to approval: it is honestly empty.
          await b.goto('/safety/risk-overview/?q=phase-six-no-match&risk=high');
          await b.until(() => !!document.querySelector('.sp-list-feedback'), 'risk overview feedback');
          assert.equal(await b.eval(() => document.getElementById('riskSearch').value), 'phase-six-no-match');
          assert.equal(await b.eval(() => document.querySelector('.sp-list-feedback').dataset.state), 'empty');
        }
        await b.signOut();
      }
      await b.signIn(people.supervisor);
      await b.goto('/supervisor/history/?status=returned&q=QA');
      assert.equal(await b.eval(() => document.getElementById('decisionFilter').value), 'return');
      await b.signOut();
      await b.signIn(people.worker);
      await b.goto('/worker/permits/?status=draft&q=1022');
      assert.equal(await b.eval(() => document.querySelector('.sp-session-link[aria-current=page]').dataset.spNavId), 'permits');
      assert.deepEqual(b.errors, []);
      await b.signOut();
    });

    await t.test('the admin approved filter restores from the address and an approved permit with complete evidence can be activated', async () => {
      await b.signIn(people.admin);
      // P9-B: DOM presence is not completion of asynchronous safety checks.
      // Hold the real read to prove the initial disabled/pending state; release
      // it once and require the actual ready projection before the old assertion.
      const { identifier } = await b.command('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
        const original=window.fetch.bind(window); window.__p9HeldReads=[]; window.__p9Released=false;
        window.__p9ReleaseReads=()=>{window.__p9Released=true;window.__p9HeldReads.splice(0).forEach(resolve=>resolve());};
        window.fetch=function(...args){const u=new URL(args[0] instanceof Request?args[0].url:String(args[0]),location.href);
          if(u.pathname.includes('/api/safety/review/')&&!window.__p9Released)return new Promise(resolve=>window.__p9HeldReads.push(resolve)).then(()=>original(...args));
          return original(...args);};
      })();` });
      try {
      await b.goto('/admin/active-permits/?status=approved&q=' + number(approved).toLowerCase());
      await b.until(() => window.__p9HeldReads?.length>0, 'real activation safety read paused');
      assert.equal(await b.eval(() => document.querySelector('[data-action=activate]').disabled), true, 'pending checks cannot enable activation');
      assert.equal(await b.eval(() => document.querySelector('[data-readiness]').dataset.state), 'pending');
      assert.equal(await status(approved.id), 'APPROVED');
      await b.eval(() => window.__p9ReleaseReads());
      await b.until(() => !!document.querySelector('[data-readiness][data-state=ready]'), 'authoritative activation checks completed');
      assert.equal(await b.eval(() => document.querySelector('#statusFilter').value), 'Approved');
      assert.equal(await b.eval(() => document.querySelector('#permitSearch').getAttribute('aria-label')), 'Search permits');
      const activate = await b.eval(() => { const button = document.querySelector('[data-action=activate]'); return button && { disabled: button.disabled, id: button.dataset.id }; });
      assert.deepEqual(activate, { disabled: false, id: number(approved) }, 'the approved permit is ready; nothing is activated by opening the page');
      assert.equal(await status(approved.id), 'APPROVED');
      await b.eval(() => document.querySelector('.sp-list-feedback button')?.click());
      await b.signOut();
      } finally {
        await b.eval(() => window.__p9ReleaseReads?.());
        await b.command('Page.removeScriptToEvaluateOnNewDocument', { identifier });
      }
    });

    await t.test('P9-B D03: mixed-case Admin filters, clearing and refresh never activate a blocked approved server record', async () => {
      const { permit } = await host.permitAt(world, 'APPROVED', { title: 'P9-B blocked approved filter', area: A[9] });
      await sessions.safety.call('POST','/api/safety/gates',{permit:permit.permitNumber,title:'Pending filter test evidence',requiredEvidence:'The recorded safety gate must be verified before activation.'});
      await b.signIn(people.admin);
      for (const filter of ['approved','APPROVED','aPpRoVeD']) {
        await b.goto('/admin/active-permits/?status='+filter+'&q='+permit.permitNumber.toLowerCase());
        await b.until(()=>!!document.querySelector('[data-readiness][data-state=blocked]'),'current pending gate');
        assert.equal(await b.eval(()=>document.getElementById('statusFilter').value),'Approved');
        assert.equal(await b.eval(()=>document.querySelector('[data-action=activate]').disabled),true);
        assert.match(await b.eval(()=>document.querySelector('[data-readiness]').textContent),/gate/i);
        await b.eval(()=>document.getElementById('resetFilters').click());
        assert.equal(await b.eval(()=>document.getElementById('permitSearch').value),'');
        assert.equal(await b.eval(()=>document.getElementById('statusFilter').value),'Approved','Reset clears search within the named activation-checks view');
        assert.equal(await b.eval(()=>new URLSearchParams(location.search).get('status')),'approved','the named view survives refresh');
        assert.equal(await b.eval(()=>[...document.querySelectorAll('.active-status')].every(row=>row.dataset.status==='Approved')),true,'Reset never broadens the named view to other lifecycle states');
        await b.until(id=>document.querySelector('[data-readiness="'+id+'"]')?.dataset.state==='blocked','the current gate remains blocked after Reset',permit.permitNumber);
        assert.equal(await b.eval(id=>document.querySelector('[data-action=activate][data-id="'+id+'"]').disabled,permit.permitNumber),true);
        assert.equal((await sessions.admin.get('/api/permits/'+permit.id)).status,'APPROVED');
        assert.equal((await sessions.admin.raw('POST','/api/permits/'+permit.id+'/activate',{})).status,409,'backend gate remains authoritative');
      }
      // The general control page still supports clearing every filter. Keeping
      // a named view scoped must not remove that existing capability.
      await b.goto('/admin/active-permits/?status=closed&q=phase-six-no-match');
      await b.until(()=>document.getElementById('activePermitList').dataset.listState==='ready','general controls loaded');
      await b.eval(()=>document.getElementById('resetFilters').click());
      assert.equal(await b.eval(()=>document.getElementById('permitSearch').value),'');
      assert.equal(await b.eval(()=>document.getElementById('statusFilter').value),'');
      assert.equal(await b.eval(()=>new URLSearchParams(location.search).has('status')),false);
      assert.equal(await b.eval(()=>[...document.querySelectorAll('.active-status')].some(row=>row.dataset.status==='Active')),true);
      await b.until(id=>document.querySelector('[data-readiness="'+id+'"]')?.dataset.state==='blocked','the same gate stays blocked in the general view',permit.permitNumber);
      assert.equal(await b.eval(id=>document.querySelector('[data-action=activate][data-id="'+id+'"]').disabled,permit.permitNumber),true);
      assert.equal((await sessions.admin.raw('POST','/api/permits/'+permit.id+'/activate',{})).status,409,'clearing all filters never overrides the gate');
      await b.signOut();
    });

    await t.test('queue failure hides stale rows and can be retried without changing approvals', async () => {
      await b.signIn(people.supervisor);
      await b.goto('/supervisor/review-queue/');
      await b.until(() => document.querySelector('.sp-list-feedback')?.dataset.state === 'ready', 'queue ready');
      await b.eval(() => { window.originalData = SafePermitData; window.SafePermitData = { ...SafePermitData, repository: { ...SafePermitData.repository, listForReview: () => Promise.reject(Error('Unavailable QA repository')) } }; window.dispatchEvent(new CustomEvent('safepermit:permits-updated')); });
      await b.until(() => document.querySelector('.sp-list-feedback').dataset.state === 'error', 'queue error state');
      await b.eval(() => { window.SafePermitData = window.originalData; document.querySelector('.sp-list-feedback button:last-child').click(); });
      await b.until(() => document.querySelector('.sp-list-feedback').dataset.state === 'ready', 'queue recovered');
      assert.equal(await status(pendingSupervisor.id), 'PENDING_SUPERVISOR_REVIEW');
      await b.signOut();
    });

    // One permit per reviewer role for the completion dialog (each decision is real and moves that permit one stage).
    const stages = [['supervisor', 'PENDING_SUPERVISOR_REVIEW', 'reviewComment', 'PENDING_SAFETY_REVIEW', A[5]], ['safety', 'PENDING_SAFETY_REVIEW', 'safetyComment', 'PENDING_ADMIN_APPROVAL', A[6]], ['admin', 'PENDING_ADMIN_APPROVAL', 'adminComment', 'APPROVED', A[7]]];
    for (const [role, from, commentId, next, area] of stages) {
      await t.test(`the ${role} decision dialog traps focus, closes safely with Escape and records exactly one decision`, async () => {
        const { permit } = await host.permitAt(world, from, { title: 'Review dialog ' + role, area });
        await b.signIn(people[role]);
        await b.goto(`/${role}/review-permit/?id=${number(permit)}`);
        await b.until(() => !!document.querySelector('input[type=radio][value=approve]'), 'review form');
        await b.eval(id => {
          document.querySelector('input[type=radio][value=approve]').click();
          document.getElementById(id).value = 'Controls and evidence reviewed for this permit.';
          document.querySelectorAll('input[type=checkbox]').forEach(e => { e.checked = true; });
          document.getElementById('submitDecisionButton').focus();
          document.getElementById('submitDecisionButton').click();
        }, commentId);
        await b.until(() => !!document.querySelector('#decisionModal [role=dialog]') && !document.getElementById('decisionModal').hidden, 'completion dialog');
        await b.delay(300);
        assert.equal(await b.eval(() => !!document.activeElement.closest('#decisionModal [role=dialog]')), true, 'focus moves into the dialog');
        assert.equal(await b.eval(() => document.querySelector('main').inert), true, 'the page behind is inert');
        for (let i = 0; i < 8; i++) await b.key('Tab', i % 2 === 1);
        assert.equal(await b.eval(() => !!document.activeElement.closest('#decisionModal')), true, 'Tab stays inside the dialog');
        const before = await sessions.admin.get('/api/permits/' + permit.id);
        assert.equal(before.status, next, 'the server recorded the decision');
        await b.key('Escape');
        assert.equal(await b.eval(() => document.getElementById('decisionModal').hidden), true);
        assert.equal(await b.eval(() => document.querySelector('main').inert), false);
        assert.equal(await b.eval(() => !!document.activeElement.closest('#decisionModal')), false);
        await b.delay(900);
        assert.equal(await b.eval(() => document.getElementById('decisionModal').hidden), true, 'the dialog does not reopen');
        const after = await sessions.admin.get('/api/permits/' + permit.id);
        assert.equal(after.version, before.version, 'no second decision was written');
        assert.equal(after.approvals.filter(a => a.cycle === after.reviewCycle && a.decision === 'APPROVED').length, before.approvals.filter(a => a.cycle === before.reviewCycle && a.decision === 'APPROVED').length);
        await b.signOut();
      });
    }

    await t.test('admin notifications follow the server records; marking one read is by keyboard, keeps focus and a failed save is reported', async () => {
      await b.signIn(people.admin);
      await b.goto('/admin/notifications/');
      await b.until(() => document.querySelectorAll('[data-notification-read]').length >= 2, 'unread notifications from the server records');
      await b.eval(() => { const filter = document.getElementById('notificationFilter'); filter.value = 'unread'; filter.dispatchEvent(new Event('change')); document.querySelector('[data-notification-read]').focus(); });
      const unreadBefore = await b.eval(() => document.querySelectorAll('.is-unread').length);
      await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
      await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
      await b.delay(200);
      assert.equal(await b.eval(() => JSON.parse(SafePermitAccountData.storage.getItem('safePermitAdminNotifications')).some(n => n.read === true)), true, 'the read mark is saved');
      assert.equal(await b.eval(() => !!document.activeElement.closest('[data-id]') || document.activeElement.id === 'notificationFilter'), true, 'focus stays in the list');
      const unreadAfter = await b.eval(() => document.querySelectorAll('.is-unread').length);
      assert.equal(unreadAfter, unreadBefore - 1);
      await b.eval(() => { Storage.prototype.setItem = function () { throw Error('Quota'); }; document.querySelector('[data-notification-read]').click(); });
      assert.match(await b.eval(() => document.getElementById('notificationFeedback').textContent), /not.*saved|could not|failed/i);
      assert.equal(await b.eval(() => document.querySelectorAll('.is-unread').length), unreadAfter, 'a failed save leaves the notifications unchanged');
      await b.signOut();
    });

    await t.test('a permit QR is a real signed code and its scan shows the live standing from the server', async () => {
      await b.signIn(people.worker);
      await b.goto('/worker/permits/?q=' + number(active).toLowerCase());
      await b.until(() => document.querySelectorAll('#permitTableBody tr:not(.is-hidden) .permit-open').length === 1, 'the permit on the worker list');
      await b.eval(() => document.querySelector('#permitTableBody tr:not(.is-hidden) .permit-open').click());
      await b.until(() => !!document.querySelector('.sp-qr-detail-action'), 'QR entry on the permit page');
      await b.eval(() => document.querySelector('.sp-qr-detail-action').click());
      await b.until(() => !!document.querySelector('.sp-qr-panel'), 'QR dialog');
      assert.equal(await b.eval(() => document.querySelector('.sp-qr-panel bdi').textContent), number(active));
      await b.until(() => !!document.querySelector('.sp-qr-panel img'), 'the signed QR image');
      assert.match(await b.eval(() => document.querySelector('.sp-qr-panel img').src), /^data:image\/svg\+xml/);
      assert.equal(await b.eval(() => /DEMO|UNVERIFIED/.test(document.querySelector('.sp-qr-panel').textContent)), false, 'no demo wording');
      const href = await b.eval(() => [...document.querySelectorAll('.sp-qr-panel a')].find(a => !a.hidden).href);
      assert.match(href, /\/permit-verify\/\?t=/);
      await b.key('Escape');
      await b.goto(new URL(href).pathname + new URL(href).search);
      await b.until(() => /AUTHORIZED/.test(document.body.innerText), 'server verification');
      const text = await b.eval(() => document.body.innerText);
      assert.match(text, new RegExp(number(active)));
      assert.doesNotMatch(text, /DEMO|UNVERIFIED/);
      assert.equal(text.includes(people.worker.name), false, 'a scan shows no personal data');
      await b.goto('/permit-verify/?t=' + new URL(href).searchParams.get('t').replace(/.$/, c => c === 'A' ? 'B' : 'A'));
      await b.until(() => /Not verified/.test(document.body.innerText), 'a forged code is not verified');
      await b.goto('/permit-verify/?id=' + number(active));
      await b.until(() => /Not verified/.test(document.body.innerText), 'the old id link verifies nothing');
      await b.goto('/worker/dashboard/');
      await b.signOut();
    });

    await t.test('the task-driven wizard locks the scope the supervisor set and keeps the worker draft on this browser only', async () => {
      const task = await host.task(world, { title: 'Wizard task', area: A[8] });
      await b.signIn(people.worker);
      await b.goto('/worker/create-permit/basic-info/?task=' + task.id);
      await b.until(() => document.getElementById('workTitle').value === 'Wizard task', 'prefilled from the task');
      for (const id of ['permitType', 'workTitle', 'site', 'area', 'startDate', 'startTime', 'endDate', 'endTime', 'supervisor', 'workerCount'])
        assert.equal(await b.eval(i => document.getElementById(i).disabled, id), true, id + ' is set by the supervisor assignment');
      assert.equal(await b.eval(() => document.getElementById('description').readOnly), true);
      assert.equal(await b.eval(() => document.getElementById('site').value), 'North Plant');
      await b.eval(() => document.getElementById('saveDraftButton').click());
      await b.until(() => document.getElementById('draftState').dataset.state === 'saved', 'draft saved');
      assert.equal(await b.eval(() => Object.keys(localStorage).some(k => /^safePermitSubmittedPermits?$/.test(k))), false, 'no permit is kept in the browser');
      assert.equal((await sessions.worker.get('/api/permits')).some(p => p.taskId === task.id), false, 'a draft in the browser creates nothing on the server');
      await b.signOut();
    });
  } finally {
    await b.close();
    console.log('dropped ' + host.database + ': ' + await host.stop());
  }
});
