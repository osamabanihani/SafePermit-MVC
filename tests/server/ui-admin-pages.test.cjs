/* Five Admin pages after their redesign (26 Dec 2026):
   - Permit control: each card's activation checks open with a verdict and a count that agree, the unmet conditions come
     first (one row per blocker) and the met ones are folded away.
   - Notifications: the Safety Officer's layout, with counters, filter buttons that drive the existing filter, a search,
     one panel of notifications and a link to the permit.
   - Messages: one full-width list. A message opens directly under its row and stays there after it is marked read, even
     under "Unread", until another message is chosen.
   - Reports: the filters share the row with their buttons instead of leaving a white band beside them.
   - Subscription: on a wide screen the invoices and payments fill a main column with the agreement beside them; one column
     on a narrow screen.
   Every page fits from 1440 to 320 px in both languages and themes. Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-admin-pages.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('admin pages: activation checks, notifications, messages, report filters and subscription', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5377 });
  const { b, people, sessions } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const size = (width, height = 900) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  const key = async name => {
    const code = { Enter: 13, Tab: 9 }[name];
    await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, text: name === 'Enter' ? '\r' : undefined });
    await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
  };
  const open = {
    control: async () => { await b.goto('/admin/active-permits/'); await until(() => document.querySelectorAll('[data-readiness]').length >= 2 && [...document.querySelectorAll('[data-readiness]')].every(x => x.dataset.state && x.dataset.state !== 'pending'), 'activation checks'); },
    notifications: async () => { await b.goto('/admin/notifications/'); await until(() => document.querySelectorAll('.admin-notice-stat').length === 4 && document.querySelectorAll('.notification-card').length > 0, 'notifications'); },
    messages: async () => { await b.goto('/admin/messages/'); await until(() => document.querySelectorAll('[data-message-id]').length === 2, 'messages'); },
    reports: async () => { await b.goto('/admin/reports/'); await until(() => !!document.querySelector('.sp-report__filters') && document.querySelectorAll('.sp-report__nav button').length > 3, 'reports'); },
    subscription: async () => { await b.goto('/admin/subscription/'); await until(() => !!document.querySelector('#nextStep h2') || !document.getElementById('billingLoadError').hidden, 'subscription'); }
  };
  try {
    await ui.desktop();
    await ui.permit('APPROVED', { title: 'Replace the pump coupling guard' });
    const gated = (await ui.permit('APPROVED', { title: 'Weld the tank inlet' })).permit;
    await ui.permit('ACTIVE', { title: 'Cut and replace corroded flange' });
    await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'Grind and re-weld conveyor chute' });
    await sessions.safety.call('POST', '/api/safety/gates', { permit: gated.id, title: 'Gas test before hot work', requiredEvidence: 'Gas reading signed by the tester' });
    const anon = ui.host.session();
    await anon.call('POST', '/api/contact', { name: 'Lina Haddad', email: 'lina@example.test', topic: 'Permit workflow', message: 'Can a supervisor reassign a task after the worker has started the permit?' });
    await anon.call('POST', '/api/contact', { name: 'Omar Khalil', email: 'omar@example.test', topic: 'Technical support', message: 'The QR code on a printed permit does not open on an older phone.' });
    await b.signIn(people.admin);

    await t.test('activation checks: a verdict and a count that agree, unmet first, met folded', async () => {
      await open.control();
      const card = title => b.eval(t => {
        const r = [...document.querySelectorAll('article.active-card')].find(x => x.textContent.includes(t)).querySelector('[data-readiness]');
        return { state: r.dataset.state, pill: r.querySelector('.readiness-pill').textContent, count: r.querySelector('.readiness-count').textContent,
          unmet: [...r.querySelectorAll('.readiness-unmet li')].map(li => li.dataset.check), met: [...r.querySelectorAll('.readiness-met li')].map(li => li.dataset.check),
          summary: r.querySelector('.readiness-met summary')?.textContent, open: r.querySelector('.readiness-met')?.open, hidden: [...r.querySelectorAll('li .readiness-sr')].map(x => x.textContent) };
      }, title);
      const ready = await card('Replace the pump coupling guard');
      assert.equal(ready.state, 'ready'); assert.equal(ready.pill, 'Ready to activate'); assert.deepEqual(ready.unmet, []);
      assert.ok(ready.met.length >= 4 && ready.met.every(x => x === 'passed'));
      assert.equal(ready.count, `${ready.met.length} of ${ready.met.length} met`);
      assert.equal(ready.summary, `Met conditions (${ready.met.length})`); assert.equal(ready.open, false, 'met conditions start folded');
      assert.ok(ready.hidden.every(x => x === 'Passed: '), 'each row keeps its hidden words for screen readers');
      const blocked = await card('Weld the tank inlet');
      assert.equal(blocked.state, 'blocked'); assert.ok(blocked.unmet.length >= 1 && blocked.unmet.every(x => x === 'blocked'));
      assert.equal(blocked.pill, blocked.unmet.length === 1 ? '1 condition not met' : `${blocked.unmet.length} conditions not met`);
      assert.equal(blocked.count, `${blocked.met.length} of ${blocked.met.length + blocked.unmet.length} met`, 'the count and the verdict count the same rows');
      assert.match(await b.eval(() => [...document.querySelectorAll('article.active-card')].find(x => x.textContent.includes('Weld the tank inlet')).querySelector('.readiness-unmet').textContent), /gate|safety/i);
      // Keyboard: the folded list opens with Enter and shows where focus is.
      await b.eval(() => [...document.querySelectorAll('article.active-card')].find(x => x.textContent.includes('Replace the pump coupling guard')).querySelector('.readiness-met summary').focus());
      await key('Enter');
      assert.equal(await b.eval(() => document.activeElement.closest('details').open), true);
      assert.equal(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'solid', 'focus is visible');
      await ui.language('ar');
      assert.equal(await b.eval(() => [...document.querySelectorAll('article.active-card')].find(x => x.textContent.includes('Replace the pump coupling guard')).querySelector('.readiness-pill').textContent), 'جاهز للتفعيل');
      await ui.language('en');
    });

    await t.test('notifications: counters, filter buttons, search and a link to the permit', async () => {
      await open.notifications();
      const state = () => b.eval(() => ({ stats: [...document.querySelectorAll('.admin-notice-stat strong')].map(x => Number(x.textContent)),
        cards: document.querySelectorAll('.notification-card').length, unread: document.querySelectorAll('.notification-card .notification-dot').length,
        pressed: [...document.querySelectorAll('.admin-notice-filter')].map(x => x.dataset.filter + ':' + x.getAttribute('aria-pressed')), select: document.getElementById('notificationFilter').value }));
      const first = await state();
      assert.deepEqual(first.pressed, ['all:true', 'unread:false', 'approval:false', 'lifecycle:false']);
      assert.equal(first.stats[0], first.cards, 'the first counter counts every notification');
      assert.equal(first.stats[1], first.unread, 'the unread counter counts the unread dots');
      assert.equal(await b.eval(() => !!document.querySelector('#notificationList').closest('.admin-notice-panel') && document.querySelector('.active-toolbar').hidden), true, 'one panel; the old filter bar is hidden');
      // The buttons drive the existing filter, so its behaviour is unchanged.
      await b.eval(() => document.querySelector('.admin-notice-filter[data-filter="approval"]').click());
      const approval = await state();
      assert.equal(approval.select, 'approval'); assert.ok(approval.cards >= 1); assert.equal(approval.cards, approval.stats[2]);
      assert.ok(approval.pressed.includes('approval:true'));
      // A link leads to the permit itself, with its number encoded.
      const link = await b.eval(() => document.querySelector('.notification-card a[data-notification-open]').getAttribute('href'));
      assert.match(link, /^\.\.\/(review-permit\/\?id=|active-permits\/\?q=)PTW-\d+$/);
      assert.equal(await b.eval(() => document.querySelectorAll('.notification-card .sp-qr-entry').length), 0, 'no QR code inside a notification');
      // Search narrows the list.
      await b.eval(() => { document.querySelector('.admin-notice-filter[data-filter="all"]').click(); const s = document.getElementById('notificationSearch'); s.value = 'corroded flange'; s.dispatchEvent(new Event('input', { bubbles: true })); });
      await until(() => document.querySelectorAll('.notification-card').length >= 1 && [...document.querySelectorAll('.notification-card')].every(x => /corroded flange/i.test(x.textContent)), 'search result');
      await b.eval(() => { const s = document.getElementById('notificationSearch'); s.value = ''; s.dispatchEvent(new Event('input', { bubbles: true })); });
      // Keyboard: Tab to "Unread", Enter presses it; focus is visible.
      await b.eval(() => document.querySelector('.admin-notice-filter[data-filter="all"]').focus());
      await key('Tab'); await key('Enter');
      const unread = await state();
      assert.ok(unread.pressed.includes('unread:true')); assert.equal(unread.select, 'unread');
      assert.equal(await b.eval(() => document.activeElement.dataset.filter), 'unread');
      assert.equal(await b.eval(() => getComputedStyle(document.activeElement).outlineStyle), 'solid');
      // Marking one read updates the counter and keeps focus in the page.
      const before = unread.stats[1];
      await b.eval(() => document.querySelector('.notification-card [data-notification-read]').click());
      await until(n => Number(document.querySelectorAll('.admin-notice-stat strong')[1].textContent) === n - 1, 'unread counter', before);
      assert.ok(await b.eval(() => !!document.activeElement && document.activeElement !== document.body));
      await ui.language('ar');
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.admin-notice-filter')].map(x => x.textContent.trim())), ['الكل', 'غير مقروءة', 'الاعتمادات النهائية', 'تحديثات التصاريح']);
      await ui.language('en');
    });

    await t.test('messages: one full-width list; a message opens under its row and stays after it is read', async () => {
      await open.messages();
      const view = () => b.eval(() => { const d = document.getElementById('inboxDetail'); return { hidden: d.hidden, under: d.hidden ? null : d.previousElementSibling?.dataset.messageId || null,
        expanded: [...document.querySelectorAll('[data-message-id]')].map(x => x.dataset.messageId + ':' + x.getAttribute('aria-expanded')), rows: document.querySelectorAll('[data-message-id]').length }; });
      const ids = await b.eval(() => [...document.querySelectorAll('[data-message-id]')].map(x => x.dataset.messageId));
      assert.equal((await view()).hidden, true, 'nothing is open at first');
      assert.equal(await b.eval(() => { const l = document.getElementById('inboxList').getBoundingClientRect(); return [...document.querySelectorAll('[data-message-id]')].every(x => Math.abs(x.getBoundingClientRect().width - l.width) < 2); }), true, 'each row is as wide as the list');
      await b.eval(id => document.querySelector(`[data-message-id="${id}"]`).click(), ids[1]);
      const opened = await view();
      assert.equal(opened.under, ids[1], 'the message opens directly under its row');
      assert.deepEqual(opened.expanded, [ids[0] + ':false', ids[1] + ':true']);
      assert.match(await b.eval(() => document.querySelector('#inboxDetail .sp-inbox-message').textContent), /QR code|reassign/);
      // Under "Unread", the message being read stays after it is marked read, until another one is chosen.
      await b.eval(() => document.querySelector('#inboxStats [data-show="unread"]').click());
      assert.equal((await view()).hidden, true, 'changing the filter closes the message');
      await b.eval(() => { document.querySelector('[data-message-id]').focus(); });
      await key('Enter');
      const chosen = (await view()).under;
      assert.ok(chosen, 'Enter opens the focused message');
      assert.deepEqual(await b.eval(() => { const s = getComputedStyle(document.activeElement); return [document.activeElement.dataset.messageId, s.outlineStyle, s.outlineOffset]; }), [chosen, 'solid', '-3px'], 'the focus ring sits inside the row, where the list does not clip it');
      await b.eval(() => document.querySelector('#inboxDetail [data-mark-read]').click());
      await until(() => !document.querySelector('#inboxDetail [data-mark-read]') && !!document.querySelector('#inboxDetail .sp-inbox-state'), 'marked read');
      const after = await view();
      assert.deepEqual([after.under, after.rows], [chosen, 2], 'the read message is still shown under its row');
      assert.ok(await b.eval(() => document.getElementById('inboxDetail').contains(document.activeElement)), 'focus stays with the message');
      const other = ids.find(id => id !== chosen);
      await b.eval(id => document.querySelector(`[data-message-id="${id}"]`).click(), other);
      const next = await view();
      assert.deepEqual([next.under, next.rows], [other, 1], 'choosing another message drops the read one from "Unread"');
    });

    await t.test('reports: the filters share the row with their buttons', async () => {
      await open.reports();
      const layout = () => b.eval(() => { const form = document.querySelector('.sp-report__filters'), f = form.getBoundingClientRect(), kids = [...form.children].filter(k => k.getClientRects().length);
        // The buttons have no label above them, so they sit lower in the same row: a row is a band of boxes that overlap vertically.
        const boxes = kids.map(k => k.getBoundingClientRect()).sort((x, y) => x.top - y.top), rows = [];
        for (const r of boxes) { const row = rows.find(g => r.top < Math.max(...g.map(x => x.bottom)) - 1); if (row) row.push(r); else rows.push([r]); }
        const firstRow = rows[0];
        return { rows: rows.length, fieldsInFirstRow: firstRow.length, left: Math.round(Math.min(...firstRow.map(r => r.left)) - f.left), right: Math.round(f.right - Math.max(...firstRow.map(r => r.right))) }; });
      await size(1440, 1000);
      const tabs = await b.eval(() => [...document.querySelectorAll('.sp-report__nav button')].map(x => x.textContent.trim()));
      assert.ok(tabs.length >= 9);
      for (const [index, label] of tabs.entries()) {
        // A report that is still loading ignores another tab, so each one finishes first.
        await until(() => !document.querySelector('[aria-busy="true"]'), 'report loaded');
        await b.eval(i => document.querySelectorAll('.sp-report__nav button')[i].click(), index);
        await until(i => document.querySelectorAll('.sp-report__nav button')[i].getAttribute('aria-current') === 'page' && !!document.querySelector('.sp-report__filters'), label, index);
        const row = await layout();
        assert.equal(row.rows, 1, label + ': filters and buttons in one row');
        assert.ok(row.left <= 1 && row.right <= 1, label + ': the row spans the whole width ' + JSON.stringify(row));
        assert.equal(await b.eval(() => [...document.querySelectorAll('.sp-report__field :is(input,select)')].every(x => x.getBoundingClientRect().width >= 120)), true, label + ': every filter keeps room for its value');
      }
      await until(() => !document.querySelector('[aria-busy="true"]'), 'report loaded');
      await b.eval(() => document.querySelectorAll('.sp-report__nav button')[0].click());
      await until(() => document.querySelectorAll('.sp-report__filters .sp-report__field').length >= 5, 'permit report filters');
      await size(390, 844); await ui.delay(200);
      assert.ok((await layout()).fieldsInFirstRow >= 2, 'two filters share a row on a phone');
      await size(1440, 1000);
    });

    await t.test('subscription: the money work in a main column, the agreement beside it on a wide screen', async () => {
      const billing = await sessions.admin.call('GET', '/api/billing');
      await size(1440, 1000); await open.subscription();
      assert.equal(await b.eval(() => document.getElementById('billingLoadError').hidden), true, 'billing records loaded');
      const where = () => b.eval(() => { const box = id => document.getElementById(id).closest('section'), col = id => box(id).parentElement.className, r = n => n.getBoundingClientRect();
        const main = document.querySelector('.sp-billing__main'), side = document.querySelector('.sp-billing__side');
        return { invoices: col('invoicesTitle'), payments: col('paymentsTitle'), quotes: col('quotesTitle'), request: col('requestTitle'), agreement: col('agreementTitle'), profile: col('profileTitle'),
          beside: r(side).top < r(main).bottom && (r(side).left >= r(main).right - 1 || r(side).right <= r(main).left + 1) }; });
      const wide = await where();
      assert.deepEqual([wide.invoices, wide.payments, wide.quotes, wide.request, wide.agreement], ['sp-billing__main', 'sp-billing__main', 'sp-billing__main', 'sp-billing__main', 'sp-billing__side']);
      assert.equal(wide.profile, billing.profile ? 'sp-billing__side' : 'sp-billing__main', 'billing details stay in the main column until they are saved');
      assert.equal(wide.beside, true, 'two columns at 1440');
      assert.equal(await b.eval(() => document.querySelector('[data-commercial-page=billing] > .sp-commercial__nextstep').compareDocumentPosition(document.querySelector('.sp-billing')) & Node.DOCUMENT_POSITION_FOLLOWING), 4, 'the next step comes first');
      // Narrower, one column in the stage order the page had before: with an invoice the agreement (and its overdue and
      // renewal notices) follows the invoices; before that the request comes first.
      const stage = billing.invoices.length ? ['invoicesTitle', 'agreementTitle', 'paymentsTitle', 'quotesTitle', 'requestTitle', 'profileTitle']
        : billing.profile ? ((billing.quotes || []).length || billing.subscription ? ['quotesTitle', 'agreementTitle', 'requestTitle', 'invoicesTitle', 'paymentsTitle', 'profileTitle'] : ['requestTitle', 'quotesTitle', 'agreementTitle', 'invoicesTitle', 'paymentsTitle', 'profileTitle'])
        : ['profileTitle', 'requestTitle', 'quotesTitle', 'agreementTitle', 'invoicesTitle', 'paymentsTitle'];
      const column = () => b.eval(() => ({ main: [...document.querySelectorAll('.sp-billing__main > section h2')].map(h => h.id), side: document.querySelectorAll('.sp-billing__side > section').length }));
      for (const width of [1024, 390]) {
        await size(width, 900); await until(() => !document.querySelector('.sp-billing__side > section'), 'one column at ' + width);
        assert.deepEqual(await column(), { main: stage, side: 0 }, 'stage order at ' + width);
      }
      await size(1440, 1000); await until(() => !!document.querySelector('.sp-billing__side #agreementTitle'), 'agreement back beside');
      assert.equal((await where()).beside, true, 'two columns again at 1440');
      await size(1024, 900); await until(() => !document.querySelector('.sp-billing__side > section'), 'one column');
      // The next-step button still leads to the first field it names.
      if (!billing.profile) {
        await b.eval(() => document.getElementById('nextAction').click());
        assert.equal(await b.eval(() => document.activeElement.id), 'legalName');
      }
      await size(1440, 1000);
    });

    await t.test('every page fits from 1440 to 320 px in both languages and themes', async () => {
      for (const page of Object.keys(open)) for (const [lang, theme] of [['ar', 'light'], ['en', 'dark'], ['ar', 'dark'], ['en', 'light']]) for (const width of [1440, 768, 390, 320]) {
        await size(width); await open[page](); await ui.language(lang); await ui.theme(theme); await ui.delay(150);
        const m = await b.eval(() => ({ wide: document.documentElement.scrollWidth > innerWidth + 1,
          // A control inside its own sideways-scrolling strip (report tabs, wide tables) is reachable by scrolling that strip.
          out: [...document.querySelectorAll('main button, main a, main input, main select, main summary')].filter(x => { if (!x.getClientRects().length || x.closest('[hidden]')) return false; for (let n = x.parentElement; n && n !== document.body; n = n.parentElement) { const o = getComputedStyle(n).overflowX; if ((o === 'auto' || o === 'scroll') && n.scrollWidth > n.clientWidth) return false; } return true; }).some(x => { const r = x.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > innerWidth + 1); }) }));
        assert.deepEqual(m, { wide: false, out: false }, `${page} ${lang} ${theme} ${width}`);
      }
      await ui.desktop(); await ui.language('en'); await ui.theme('light');
    });

    assert.deepEqual(b.errors, []);
    await ui.expectNoCspViolation();
  } finally { await ui.stop(); }
});
