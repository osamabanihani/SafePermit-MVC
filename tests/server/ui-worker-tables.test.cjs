/* The worker's lists (assignments, permits, active work, notifications) are one table: what tells the rows apart, one "Details" button, and a page behind it with the rest.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-worker-tables.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const HOSTILE = '<img src=x onerror="window.__xss=1">Weld "frame"';

test('the worker lists are tables with a details page', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5376 });
  const { b, people } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const tasksReady = () => until(() => document.getElementById('taskFeedback')?.dataset.state === 'ready' || !!document.querySelector('.sp-worker-task,.sp-wt-back'), 'assignments loaded');
  const permitsReady = () => until(() => document.getElementById('permitTableBody')?.dataset.listState === 'ready', 'permits loaded');
  const updatesReady = () => until(() => !!document.querySelector('#notificationsList .notification-item,#notificationsList .sp-wt-back'), 'notifications loaded');
  const headers = () => b.eval(() => { const tables = document.querySelectorAll('.sp-worker-table'); return { tables: tables.length, heads: [...tables[0].querySelectorAll('thead th')].map(th => [th.scope, th.textContent.trim()]) }; });
  const size = (width, height = 900) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  try {
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const made = {};
    for (const stage of ['DRAFT', 'RETURNED', 'STOPPED', 'APPROVED', 'ACTIVE']) made[stage] = await ui.permit(stage, { title: 'Table ' + stage });
    await ui.task({ title: HOSTILE });
    await b.goto('/auth/login/');
    await b.eval(() => localStorage.setItem('safePermitLanguage', 'en'));
    await b.signIn(people.worker);

    await t.test('assignments: one row per task with one Details button; the main button appears only where the worker must act', async () => {
      await b.goto('/worker/tasks/'); await tasksReady();
      const table = await headers();
      assert.equal(table.tables, 1);
      assert.deepEqual(table.heads, [['col', 'Task'], ['col', 'Location'], ['col', 'Schedule'], ['col', 'Status'], ['col', 'Action']]);
      const rows = await b.eval(() => Object.fromEntries([...document.querySelectorAll('.sp-worker-table tbody tr')].map(row => [row.querySelector('strong').textContent,
        { status: row.querySelector('.sp-wt__status').textContent, tone: row.querySelector('.sp-wt__status').dataset.tone, buttons: [...row.querySelectorAll('.sp-wt__actions :is(a,button)')].map(a => a.textContent), text: row.textContent }])));
      assert.equal(Object.keys(rows).length, 6);
      const seen = name => [rows[name].status, rows[name].tone, rows[name].buttons];
      assert.deepEqual(seen('Table DRAFT'), ['Draft', 'quiet', ['Continue my draft', 'Details']]);
      assert.deepEqual(seen('Table RETURNED'), ['Returned for Correction', 'act', ['Read & correct', 'Details']]);
      assert.deepEqual(seen('Table STOPPED'), ['Stopped', 'stop', ['Details']]);
      assert.deepEqual(seen('Table APPROVED'), ['Approved', 'info', ['Details']]);
      assert.deepEqual(seen('Table ACTIVE'), ['Active', 'go', ['Details']]);
      assert.deepEqual(rows[HOSTILE].buttons, ['Prepare my permit', 'Details'], 'the title is shown as text');
      assert.match(rows['Table STOPPED'].text, /Work must remain stopped/);
      assert.match(rows['Table APPROVED'].text, /Awaiting activation/);
      assert.match(rows[HOSTILE].text, /Work is not authorized/);
      assert.equal(await b.eval(() => window.__xss), undefined);
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-worker-table .sp-qr-entry').length), 0, 'the QR code is on the record\'s own page');
    });

    await t.test('assignments: Details opens the task on its own page, and Back returns to the same filter', async () => {
      await b.goto('/worker/tasks/?view=active'); await tasksReady();
      const filter = await b.eval(() => new URLSearchParams(location.search).get('view'));
      await b.eval(id => document.querySelector('[data-task-details="' + id + '"]').click(), made.APPROVED.task.id);
      await until(id => new URLSearchParams(location.search).get('task') === id && !!document.querySelector('.sp-worker-task'), 'task page', made.APPROVED.task.id);
      const page = await b.eval(() => ({ h1: document.querySelector('h1').textContent, cards: document.querySelectorAll('.sp-worker-task').length, tables: document.querySelectorAll('.sp-worker-table').length, text: document.getElementById('taskList').textContent, back: document.querySelector('.sp-wt-back').getAttribute('href'), toolbar: document.getElementById('taskToolbar')?.hidden }));
      assert.equal(page.h1, 'Task details'); assert.equal(page.cards, 1); assert.equal(page.tables, 0); assert.notEqual(page.toolbar, false);
      assert.match(page.text, /Table APPROVED/); assert.match(page.text, /Approved is not Active/);
      assert.match(page.text, new RegExp(people.supervisor.name), 'the supervisor is named on the task page');
      await b.eval(() => document.querySelector('.sp-wt-back').click());
      await until(() => !!document.querySelector('.sp-worker-table') && !new URLSearchParams(location.search).get('task'), 'back on the list');
      assert.equal(await b.eval(() => new URLSearchParams(location.search).get('view')), filter);
    });

    await t.test('assignments: an unknown task is said plainly and never replaced by another one', async () => {
      await b.goto('/worker/tasks/?task=' + encodeURIComponent('"><b>none')); await tasksReady();
      const page = await b.eval(() => ({ cards: document.querySelectorAll('.sp-worker-task').length, text: document.getElementById('taskList').textContent, back: !!document.querySelector('.sp-wt-back') }));
      assert.equal(page.cards, 0); assert.ok(page.back); assert.match(page.text, /This task is not available/);
    });

    await t.test('permits and active work: the work title leads the row; QR code and tracking are on the permit page', async () => {
      await b.goto('/worker/permits/'); await permitsReady();
      const table = await headers();
      assert.equal(table.tables, 1); assert.equal(table.heads.length, 6); assert.ok(table.heads.every(([scope]) => scope === 'col'));
      const rows = await b.eval(() => [...document.querySelectorAll('#permitTableBody .permit-item')].map(row => ({ title: row.querySelector('strong').textContent, number: row.querySelector('small').textContent, tone: row.querySelector('.sp-wt__status').dataset.tone, buttons: [...row.querySelectorAll('.sp-wt__actions :is(a,button)')].map(a => [a.textContent, a.classList.contains('sp-btn--primary')]) })));
      const row = stage => rows.find(item => item.title === 'Table ' + stage);
      assert.equal(row('ACTIVE').number, made.ACTIVE.permit.permitNumber);
      assert.deepEqual(row('DRAFT').buttons, [['Continue draft', true]]);
      assert.deepEqual(row('RETURNED').buttons, [['Read & correct', true]]);
      for (const stage of ['STOPPED', 'APPROVED', 'ACTIVE']) assert.deepEqual(row(stage).buttons, [['Details', false]], stage);
      assert.deepEqual([row('ACTIVE').tone, row('APPROVED').tone, row('STOPPED').tone], ['go', 'info', 'stop']);
      await b.eval(value => { const input = document.getElementById('permitSearch'); input.value = value; input.dispatchEvent(new Event('input', { bubbles: true })); }, 'table stopped');
      await until(() => document.querySelectorAll('#permitTableBody .permit-item').length === 1, 'the search finds a permit by its work title');

      await b.goto('/worker/permits/?status=active'); await permitsReady();
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#permitTableBody .permit-item strong:first-child')].map(el => el.textContent).filter(text => text.startsWith('Table'))), ['Table ACTIVE']);
      await b.eval(() => document.querySelector('#permitTableBody .permit-open').click());
      await until(id => location.pathname.endsWith('/worker/permit-details/') && new URLSearchParams(location.search).get('id') === id && !!document.querySelector('.sp-qr-entry,.sp-qr-detail-action'), 'permit page with its QR code', made.ACTIVE.permit.permitNumber);
      assert.match(await b.eval(() => document.querySelector('.details-track-link').getAttribute('href')), new RegExp('approval-tracking/\\?id=' + made.ACTIVE.permit.permitNumber));
    });

    await t.test('notifications: a table, and each one opens on its own page, which marks it read', async () => {
      await b.goto('/worker/notifications/'); await updatesReady();
      const table = await headers();
      assert.equal(table.tables, 1);
      assert.deepEqual(table.heads.map(([, text]) => text), ['Notification', 'Work', 'Permit now', 'Time', 'Action']);
      assert.equal(await b.eval(() => document.querySelectorAll('#notificationsList :is(.sp-qr-entry,.sp-session-badge)').length), 0, 'no QR button and no menu counter inside the rows');
      assert.ok(await b.eval(() => [...document.querySelectorAll('.notification-item')].every(row => row.querySelectorAll('.sp-wt__actions a').length === 1 && row.dataset.read === 'false')));
      const unread = Number(await b.eval(() => document.getElementById('unreadCount').textContent));
      await b.eval(() => document.querySelector('[data-filter=permit]').click());
      const id = await b.eval(title => { const row = [...document.querySelectorAll('.notification-item')].find(item => item.textContent.includes(title) && /correction/i.test(item.textContent)); const { eventId } = row.dataset; row.querySelector('.sp-wt__actions a').click(); return eventId; }, 'Table RETURNED');
      await until(() => !!document.querySelector('.sp-wt-card'), 'notification page');
      const page = await b.eval(() => ({ h1: document.querySelector('h1').textContent, text: document.querySelector('.sp-wt-card').textContent, main: document.querySelector('.sp-wt-card__actions a').getAttribute('href'), back: document.querySelector('.sp-wt-back').getAttribute('href'), hidden: ['.notifications-summary', '.notifications-toolbar', '#markAllReadButton'].map(s => getComputedStyle(document.querySelector(s)).display) }));
      assert.equal(page.h1, 'Notification details');
      for (const part of ['Table RETURNED', made.RETURNED.permit.permitNumber, 'Returned for Correction', people.supervisor.name]) assert.ok(page.text.includes(part), part + ' is on the page');
      assert.match(page.main, new RegExp('permit-details/\\?id=' + made.RETURNED.permit.permitNumber));
      assert.deepEqual(page.hidden, ['none', 'none', 'none']);
      await b.eval(() => document.querySelector('.sp-wt-back').click());
      await until(() => document.querySelectorAll('.notification-item').length > 0, 'back on the list');
      assert.equal(await b.eval(() => document.querySelector('[data-filter=permit]').getAttribute('aria-pressed')), 'true', 'Back keeps the filter');
      assert.equal(await b.eval(key => [...document.querySelectorAll('.notification-item')].find(row => row.dataset.eventId === key).dataset.read, id), 'true');
      assert.equal(Number(await b.eval(() => document.getElementById('unreadCount').textContent)), unread - 1);
    });

    await t.test('notifications: an unknown one is said plainly and marks nothing', async () => {
      await b.goto('/worker/notifications/'); await updatesReady();
      const before = await b.eval(() => document.getElementById('unreadCount').textContent);
      await b.goto('/worker/notifications/?event=' + encodeURIComponent('"><img src=x onerror=window.__xss=1>')); await updatesReady();
      assert.match(await b.eval(() => document.getElementById('notificationsList').textContent), /no longer in your list/);
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-wt-card,#notificationsList img').length), 0);
      assert.equal(await b.eval(() => window.__xss), undefined);
      await b.goto('/worker/notifications/'); await updatesReady();
      assert.equal(await b.eval(() => document.getElementById('unreadCount').textContent), before);
    });

    await t.test('notifications: when the server cannot be read, the page says so and does not call the notification gone', async () => {
      const event = await b.eval(() => { const a = document.querySelector('.notification-item .sp-wt__actions a'); return a.pathname + a.search; });
      const off = b.on('Fetch.requestPaused', e => b.command('Fetch.fulfillRequest', { requestId: e.params.requestId, responseCode: 503, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }], body: Buffer.from('{"code":"UNAVAILABLE"}').toString('base64') }));
      try {
        await b.command('Fetch.enable', { patterns: ['*/api/permits', '*/api/tasks'].map(urlPattern => ({ urlPattern, requestStage: 'Request' })) });
        await b.goto(event); await updatesReady();
        const page = await b.eval(() => ({ alert: document.querySelector('.notifications-feedback[role=alert]').textContent, list: document.getElementById('notificationsList').textContent }));
        assert.match(page.alert, /could not be loaded/); assert.doesNotMatch(page.list, /no longer in your list/);
      } finally { await b.command('Fetch.disable'); off(); }
      await b.goto(event); await until(() => !!document.querySelector('.sp-wt-card'), 'the same notification after the server answers again');
      await b.goto('/worker/notifications/'); await updatesReady();
    });

    await t.test('every width, both languages, both themes: nothing leaves the page or the table, buttons are 44px, text is readable', async () => {
      const event = await b.eval(() => document.querySelector('.notification-item .sp-wt__actions a').getAttribute('href'));
      const pages = [['/worker/tasks/', tasksReady], ['/worker/tasks/?task=' + made.ACTIVE.task.id, tasksReady], ['/worker/permits/', permitsReady], ['/worker/permits/?status=active', permitsReady], ['/worker/notifications/', updatesReady], [new URL(event, 'http://x').pathname + new URL(event, 'http://x').search, updatesReady]];
      const problems = [];
      for (const [route, ready] of pages) {
        await b.goto(route); await ready();
        for (const [language, theme] of [['ar', 'light'], ['en', 'dark'], ['ar', 'dark'], ['en', 'light']]) {
          await ui.language(language); await ui.theme(theme); await ready();
          for (const width of [1440, 1280, 1024, 768, 390, 320]) {
            await size(width); await ui.delay(60);
            const found = await b.eval(() => {
              const out = [], root = document.documentElement;
              if (root.scrollWidth > root.clientWidth + 1) out.push('page is ' + root.scrollWidth + ' wide');
              const box = document.querySelector('.sp-worker-table')?.parentElement.getBoundingClientRect();
              const visible = el => el.getClientRects().length > 0;
              if (box) for (const el of document.querySelectorAll('.sp-worker-table :is(td,th),.sp-worker-table td :is(a,span,strong,small)')) {
                if (!visible(el)) continue; const r = el.getBoundingClientRect(), cell = el.closest('td,th').getBoundingClientRect();
                if (r.left < box.left - 1 || r.right > box.right + 1) { out.push(el.className + ' "' + el.textContent.slice(0, 20) + '" leaves the table'); break; }
                if (r.left < cell.left - 1 || r.right > cell.right + 1) { out.push(el.className + ' "' + el.textContent.slice(0, 20) + '" leaves its cell'); break; }
              }
              for (const el of document.querySelectorAll('.sp-wt__actions a,.sp-wt-back,.sp-wt-card__actions a')) if (visible(el) && el.getBoundingClientRect().height < 43.5) { out.push('button ' + el.textContent + ' is ' + el.getBoundingClientRect().height); break; }
              const rgb = text => (text.match(/[\d.]+/g) || []).map(Number), light = c => { const [r, g, b] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
              const ground = el => { for (let at = el; at; at = at.parentElement) { const style = getComputedStyle(at); if (style.backgroundImage !== 'none' && at !== document.body && at !== root) return null; const c = rgb(style.backgroundColor); if (c.length === 3 || c[3] === 1) return c.slice(0, 3); } return null; };
              const worst = {};
              for (const el of document.querySelectorAll('.sp-worker-table :is(th,strong,small,a,.sp-wt__status,.sp-wt__new,.sp-wt__type),.sp-wt-card :is(h2,p,dt,dd,span),.sp-wt-back')) {
                if (!visible(el) || !el.textContent.trim()) continue; const back = ground(el); if (!back) continue;
                const a = light(rgb(getComputedStyle(el).color).slice(0, 3)), c = light(back), ratio = (Math.max(a, c) + .05) / (Math.min(a, c) + .05); if (ratio < 4.5) worst[el.className || el.tagName] = ratio.toFixed(2);
              }
              for (const [name, ratio] of Object.entries(worst)) out.push('contrast of ' + name + ' is ' + ratio);
              return out;
            });
            problems.push(...found.map(text => [route.split('?')[0], language, theme, width, text].join(' ')));
          }
        }
        await ui.desktop();
      }
      assert.deepEqual([...new Set(problems)], []);
      await ui.language('en');
    });

    await t.test('the keyboard reaches Details with a visible focus mark and opens it with Enter', async () => {
      await b.goto('/worker/tasks/'); await tasksReady();
      await b.eval(() => document.querySelector('.sp-wt__number').focus());
      const key = async (name, code) => { const base = { key: name, code: name, windowsVirtualKeyCode: code, ...(name === 'Enter' ? { text: '\r' } : {}) }; await b.command('Input.dispatchKeyEvent', { type: 'keyDown', ...base }); await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code }); };
      for (let i = 0; i < 4 && !await b.eval(() => !!document.activeElement.dataset.taskDetails); i += 1) await key('Tab', 9);
      const focus = await b.eval(() => { const style = getComputedStyle(document.activeElement); return { details: !!document.activeElement.dataset.taskDetails, label: document.activeElement.getAttribute('aria-label'), outline: style.outlineStyle, width: parseFloat(style.outlineWidth) }; });
      assert.ok(focus.details); assert.match(focus.label, /^Details: /); assert.notEqual(focus.outline, 'none'); assert.ok(focus.width >= 2);
      await key('Enter', 13);
      await until(() => !!document.querySelector('.sp-wt-back'), 'Enter opens the task page');
    });

    assert.deepEqual(b.errors, [], 'no page errors');
    await ui.expectNoCspViolation('worker tables');
  } finally { await ui.stop(); }
});
