/* Worker workspace layout regression (the "Work assignments" defect): a worker page must never depend on another workspace's files, every stylesheet it asks for must really arrive as CSS, and the
   sidebar must keep its width with the content beside it (English LTR and Arabic RTL; desktop, tablet and phone).
   The defect: worker/tasks/index.html linked ../../supervisor/active-supervision/active-supervision.css. The server refuses every /supervisor/ file to a worker (it redirects to the worker dashboard,
   an HTML page), so the browser dropped the stylesheet, the page grid never applied, the sidebar spread over the whole width and the content fell below it. The earlier tests of this page checked
   behaviour (empty state, list) and never noticed. Run: Configuration=Release node --test tests/server/ui-worker-layout.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const PAGES = ['dashboard', 'tasks', 'permits', 'approval-tracking', 'notifications', 'profile', 'safety-guidance', 'create-permit/basic-info'];

/** Runs in the page: what a person would see go wrong when the shared workspace layout is not applied. */
function inspect() {
  const vw = innerWidth, problems = [];
  const shell = document.querySelector('.sp-session-shell'), side = document.querySelector('aside.sp-session-sidebar'), h1 = document.querySelector('h1');
  if (!shell || !side) return { problems: ['no workspace shell or sidebar'], vw };
  const content = [...shell.children].filter(c => c !== side && c.getBoundingClientRect().width > 0)[0];
  const rtl = getComputedStyle(document.documentElement).direction === 'rtl';
  const s = side.getBoundingClientRect(), c = content && content.getBoundingClientRect(), t = h1 && h1.getBoundingClientRect();
  if (document.documentElement.scrollWidth > vw + 1) problems.push(`horizontal overflow ${document.documentElement.scrollWidth} > ${vw}`);
  if (!content) problems.push('no content column');
  if (!h1 || t.width === 0 || t.left < -1 || t.right > vw + 1) problems.push('page title not visible inside the viewport');
  else if (t.top > innerHeight) problems.push('page title below the first screen (content pushed down)');
  if (vw > 820) {
    if (getComputedStyle(shell).display !== 'grid') problems.push('shell is ' + getComputedStyle(shell).display + ', not a grid');
    if (s.width < 200 || s.width > 320) problems.push(`sidebar width ${Math.round(s.width)}px (expected 200 to 320)`);
    if (c) {
      const beside = rtl ? c.right <= s.left + 1 : c.left >= s.right - 1;
      if (!beside) problems.push('content is not beside the sidebar');
      if (c.width < 400) problems.push(`content only ${Math.round(c.width)}px wide`);
      if (c.top > s.bottom) problems.push('content starts below the sidebar');
    }
  } else if (c && c.width < vw * 0.8) problems.push(`content only ${Math.round(c.width)}px wide on a ${vw}px screen`);
  return { problems, vw, sidebar: Math.round(s.width), content: c && Math.round(c.width), rtl };
}

/** Runs in the page: every stylesheet and script the page uses must come back as itself, not as a redirect or an HTML page. */
async function assetProblems() {
  const problems = [];
  const sheets = [...document.querySelectorAll('link[rel~=stylesheet]')].map(l => ({ kind: 'css', url: l.href })), scripts = [...document.scripts].filter(s => s.src).map(s => ({ kind: 'js', url: s.src }));
  for (const { kind, url } of [...sheets, ...scripts]) {
    if (!url.startsWith(location.origin)) continue;
    const res = await fetch(url, { credentials: 'same-origin', redirect: 'manual' });
    const type = res.headers.get('content-type') || '';
    if (res.status !== 200 || res.type === 'opaqueredirect') problems.push(`${url.replace(location.origin, '')} -> ${res.status || 'redirect'}`);
    else if (kind === 'css' && !/text\/css/.test(type)) problems.push(`${url.replace(location.origin, '')} served as ${type}`);
    else if (kind === 'js' && !/javascript/.test(type)) problems.push(`${url.replace(location.origin, '')} served as ${type}`);
  }
  for (const sheet of document.styleSheets) { try { void sheet.cssRules.length; } catch (e) { problems.push(`stylesheet ${(sheet.href || 'inline').replace(location.origin, '')} is unreadable (blocked or wrong type)`); } }
  return problems;
}

const CALL = f => `(${f.toString()})()`;

test('worker workspace layout against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5361 });
  const { b, people } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const open = async path => { await b.goto(path); await until(() => !!document.querySelector('aside.sp-session-sidebar') && !!document.querySelector('h1'), 'worker shell for ' + path); await ui.delay(250); };
  const view = async (width, height) => b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  try {
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await view(1440, 1000);
    await b.signIn(people.worker);

    await t.test('no worker page asks for another workspace\'s files and every stylesheet and script arrives as itself', async () => {
      for (const page of PAGES) {
        await open('/worker/' + page + '/');
        const refs = await b.eval(() => [...document.querySelectorAll('link[href], script[src]')].map(e => e.getAttribute('href') || e.getAttribute('src')).filter(u => /\/(supervisor|safety|admin|platform-owner)\//.test(u)));
        assert.deepEqual(refs, [], `${page} references other workspaces: ${refs}`);
        const problems = await b.eval(CALL(assetProblems));
        assert.deepEqual(problems, [], `${page}: ${problems.join('; ')}`);
      }
    });

    await t.test('work assignments keep the sidebar width and the content beside it: desktop, tablet and phone, English and Arabic', async () => {
      for (const language of ['en', 'ar'])
        for (const [width, height] of [[1440, 1000], [1024, 768], [820, 1000], [390, 844]]) {
          await view(width, height);
          await open('/worker/tasks/');
          await ui.language(language); await ui.delay(300);
          const r = await b.eval(CALL(inspect));
          assert.deepEqual(r.problems, [], `tasks ${language} ${width}x${height}: ${r.problems.join('; ')}`);
          assert.equal(r.rtl, language === 'ar', 'direction follows the language');
          if (width > 820) { assert.ok(r.sidebar <= 320, 'sidebar keeps its intended width'); assert.ok(r.content > r.sidebar, 'the content is wider than the sidebar'); }
        }
      await view(1440, 1000);
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    });

    await t.test('a worker with an assigned task sees it listed beside the sidebar', async () => {
      const task = await ui.task({ title: 'Layout regression task' });
      await open('/worker/tasks/');
      await until(() => /Layout regression task/.test(document.getElementById('taskList').textContent), 'the assigned task is listed');
      const r = await b.eval(CALL(inspect));
      assert.deepEqual(r.problems, [], r.problems.join('; '));
      assert.ok(task && task.id, 'the task exists in the database');
      assert.ok(await b.eval(() => { const l = document.getElementById('taskList').getBoundingClientRect(); return l.width > 400 && l.left > document.querySelector('aside.sp-session-sidebar').getBoundingClientRect().right - 1; }), 'the list sits right of the sidebar');
    });

    await t.test('every worker page keeps a sound layout on desktop in English and on a phone in Arabic', async () => {
      for (const [width, height, language] of [[1440, 1000, 'en'], [390, 844, 'ar']]) {
        await view(width, height);
        for (const page of PAGES) {
          await open('/worker/' + page + '/');
          await ui.language(language); await ui.delay(250);
          const r = await b.eval(CALL(inspect));
          assert.deepEqual(r.problems, [], `${page} ${language} ${width}x${height}: ${r.problems.join('; ')}`);
        }
      }
      await view(1440, 1000); await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    });

    await t.test('navigation: every worker sidebar destination loads with a sound layout; back, forward and refresh keep it', async () => {
      await open('/worker/dashboard/');
      const links = await b.eval(() => [...new Set([...document.querySelectorAll('aside.sp-session-sidebar a[href]')].map(a => new URL(a.href).pathname + new URL(a.href).search).filter(p => p.startsWith('/worker/')))]);
      assert.deepEqual([...links].sort(), ['/worker/dashboard/', '/worker/notifications/', '/worker/permits/', '/worker/permits/?status=active', '/worker/profile/', '/worker/safety-guidance/', '/worker/tasks/'], 'the sidebar offers the worker destinations');
      // These left the menu on 2026-12-25 (buttons in My permits, tracking from a permit); their addresses must keep working.
      const saved = [...['draft', 'returned', 'rejected', 'ready', 'stopped'].map(s => '/worker/permits/?status=' + s), '/worker/approval-tracking/'];
      for (const link of [...links, ...saved]) {
        await open(link);
        const r = await b.eval(CALL(inspect));
        assert.deepEqual(r.problems, [], `${link}: ${r.problems.join('; ')}`);
        assert.equal(await b.eval(() => location.pathname.startsWith('/worker/')), true, link + ' stays inside the worker workspace');
      }
      await open('/worker/dashboard/'); await open('/worker/tasks/');
      await b.eval(() => history.back()); await until(() => location.pathname === '/worker/dashboard/', 'back to the dashboard');
      await until(() => !!document.querySelector('aside.sp-session-sidebar'), 'sidebar after back'); await ui.delay(300);
      assert.deepEqual((await b.eval(CALL(inspect))).problems, [], 'layout after back');
      await b.eval(() => history.forward()); await until(() => location.pathname === '/worker/tasks/', 'forward to work assignments');
      await until(() => !!document.querySelector('aside.sp-session-sidebar'), 'sidebar after forward'); await ui.delay(300);
      assert.deepEqual((await b.eval(CALL(inspect))).problems, [], 'layout after forward');
      await b.eval(() => location.reload()); await until(() => !!document.querySelector('aside.sp-session-sidebar') && !!document.querySelector('h1'), 'worker shell after refresh'); await ui.delay(400);
      assert.deepEqual((await b.eval(CALL(inspect))).problems, [], 'layout after refresh');
      assert.deepEqual(await b.eval(CALL(assetProblems)), [], 'assets after refresh');
    });

    await t.test('access control is unchanged: the server still refuses a worker the supervisor files, and a supervisor still receives them', async () => {
      const probe = async () => b.eval(async () => {
        const res = await fetch('/supervisor/active-supervision/active-supervision.css', { credentials: 'same-origin' });
        return { status: res.status, type: res.headers.get('content-type') || '', path: new URL(res.url).pathname };
      });
      const asWorker = await probe();
      assert.ok(!/text\/css/.test(asWorker.type) && asWorker.path !== '/supervisor/active-supervision/active-supervision.css', 'a worker does not get the supervisor stylesheet: ' + JSON.stringify(asWorker));
      await b.signOut(); await b.signIn(people.supervisor); await open('/supervisor/dashboard/');
      const asSupervisor = await probe();
      assert.equal(asSupervisor.status, 200); assert.match(asSupervisor.type, /text\/css/);
      await b.signOut(); await b.signIn(people.worker);
    });

    assert.deepEqual(b.errors.filter(e => !/favicon/i.test(e)), [], 'no script errors on any page');
    await ui.expectNoCspViolation('worker layout');
  } finally { await ui.stop(); }
});
