/* M1 session management, idle timeout: an inventory of every request the pages send on their own, taken from the browser's network log rather than
   from a search for timer strings, so a poller hidden behind a shared helper is still found.
     - Every timer of 2 seconds or more is shortened 100 times (a 30-second poller fires every 0.3 s, a 5-minute one every 3 s).
     - Each role page (and each platform-owner page) is opened, then left alone, first visible and then hidden. Nothing is clicked or typed, so every
       API request in those windows was sent by the page itself. Each must carry X-SafePermit-Background: 1, and none may be the activity signal.
     - Each request's initiator stack (with async parents) names the script files and the timer or event behind it. The pollers found are compared
       with the reviewed list below: a new poller fails this test until it is reviewed and added.
     - No document navigation happens on its own in those windows: a navigation counts as activity on the server, so a timer-driven reload or
       redirect of a signed-in page would defeat the idle timeout without any API request to see.
     - The activity signal is sent for a trusted click in a visible page, without the background header, and not for a synthetic event or a hidden page.
     - Every changed script a page loads carries the current cache version, so a returning browser cannot keep running an old poller from its cache.
   Switched on only here, on a throwaway host and database. Run: Configuration=Release node --test tests/server/session-poller-inventory.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const VERSION = '13.12.0';
/* The scripts whose content changed for server-side sessions (slice 1 and this slice). Every page that loads one must ask for the new version;
   unchanged scripts keep their older versions, which is correct (their cached copies are still current). */
const CHANGED = ['shared/js/shared.js', 'shared/js/data-adapter.js', 'shared/js/simops-advisory-notices.js', 'shared/js/session-activity.js',
  'platform-owner/owner.js', 'platform-owner/owner-access.js'];
const HEADER = 'x-safepermit-background';
const background = request => Object.entries(request.headers || {}).some(([k, v]) => k.toLowerCase() === HEADER && v === '1');
const ROLE_PAGES = {
  worker: ['dashboard', 'tasks', 'permits', 'create-permit', 'approval-tracking', 'permit-details', 'notifications', 'safety-guidance', 'profile'],
  supervisor: ['dashboard', 'review-queue', 'review-permit', 'active-supervision', 'assignments', 'history', 'permit-details', 'notifications', 'profile'],
  safety: ['dashboard', 'review-queue', 'review-permit', 'controlled-resume', 'risk-command-center', 'risk-overview', 'history', 'permit-details', 'notifications', 'profile'],
  admin: ['dashboard', 'pending-permits', 'active-permits', 'review-permit', 'resume-permit', 'permit-types', 'sites-areas', 'users', 'messages', 'notifications',
    'reports', 'reports-audit', 'ptw-readiness', 'settings', 'subscription', 'profile'],
};
const OWNER_PAGES = ['dashboard', 'companies', 'requests', 'quotes', 'subscriptions', 'invoices', 'reports', 'audit', 'profile'];

/* Reviewed pollers: "<api path> <= <script file>". Each is a periodic read the page makes while it is open; all are marked as background. */
const REVIEWED = new Set([
  '/api/safety/simops/notices <= simops-advisory-notices.js',
  '/api/owner/session <= owner.js',          // owner.js re-check timer and focus, through the shared helper owner-access.js getSession(true)
]);

const INIT = `(() => {
  const st = window.setTimeout, si = window.setInterval, scale = d => (typeof d === 'number' && d >= 2000 ? Math.max(20, d / 100) : d);
  window.setTimeout = function (fn, d, ...a) { return st.call(this, fn, scale(d), ...a); };
  window.setInterval = function (fn, d, ...a) { return si.call(this, fn, scale(d), ...a); };
  window.__spHidden = false;
  Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get() { return window.__spHidden; } });
  Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get() { return window.__spHidden ? 'hidden' : 'visible'; } });
})();`;

function describe(initiator) {
  const files = new Set(), causes = new Set();
  for (let s = initiator && initiator.stack; s; s = s.parent) {
    if (s.description) causes.add(s.description);
    for (const f of s.callFrames || []) if (f.url && /\.js(\?|$)/.test(f.url)) files.add(f.url.split('?')[0].split('/').pop());
  }
  return { files: [...files], causes: [...causes] };
}

test('every request a page sends on its own is marked as background, and the activity signal needs real input', { timeout: 1800000 }, async () => {
  const ui = await serverUi({ port: 5435, env: { Auth__Sessions__Enabled: 'true' } }), { b, people, host } = ui;
  const seen = [], documents = [];
  const inventory = new Map(), navigations = [], offenders = [], staleScripts = [], pageErrors = [];
  try {
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
    await b.command('Debugger.enable');
    await b.command('Debugger.setAsyncCallStackDepth', { maxDepth: 32 });
    await b.command('Network.enable');
    b.on('Network.requestWillBeSent', msg => {
      const r = msg.params && msg.params.request;
      if (r && r.url.includes('/api/')) seen.push({ path: new URL(r.url).pathname, method: r.method, background: background(r), ...describe(msg.params.initiator) });
      // A page navigation is user activity to the server (Sec-Fetch-Mode: navigate), so a timer that reloads or redirects a signed-in page would keep a
      // session alive. Documents are recorded too, with the script that started them.
      if (r && msg.params.type === 'Document') documents.push({ url: new URL(r.url).pathname, ...describe(msg.params.initiator) });
    });

    async function leaveAlone(label, ms) {
      const mark = seen.length, documentMark = documents.length;
      await ui.delay(ms);
      for (const d of documents.slice(documentMark)) navigations.push({ label, ...d });
      for (const r of seen.slice(mark)) {
        const key = `${r.path} <= ${r.files.filter(f => !['shared.js', 'data-adapter.js'].includes(f)).pop() || r.files.join('+') || '(no script frame)'}`;
        if (!inventory.has(key)) inventory.set(key, new Set());
        inventory.get(key).add(label);
        if (!r.background || r.path === '/api/auth/session/activity') offenders.push({ label, ...r });
      }
    }

    async function survey(route, label) {
      await b.goto(route);
      const scripts = await b.eval(() => [...document.scripts].map(s => s.src).filter(Boolean));
      for (const src of scripts) {
        const url = new URL(src);
        if (CHANGED.some(c => url.pathname.endsWith('/' + c)) && url.searchParams.get('v') !== VERSION) staleScripts.push(`${label}: ${src}`);
      }
      if (b.errors.length) pageErrors.push(`${label}: ${b.errors.join(' | ')}`);
      await b.eval(() => { window.__spHidden = false; });
      await leaveAlone(label + ' visible', 3500);
      await b.eval(() => { window.__spHidden = true; document.dispatchEvent(new Event('visibilitychange')); });
      await leaveAlone(label + ' hidden', 3500);
      await b.eval(() => { window.__spHidden = false; document.dispatchEvent(new Event('visibilitychange')); });
    }

    for (const [role, pages] of Object.entries(ROLE_PAGES)) {
      await b.signIn(people[role === 'safety' ? 'safety' : role]);
      for (const page of pages) await survey(`/${role}/${page}/`, `${role}/${page}`);
    }

    // The activity signal, on a role page: a trusted click in a visible page sends it (without the background header); a synthetic event, a second
    // click within 20 seconds and a click in a hidden page do not.
    await b.goto('/worker/dashboard/');
    assert.equal(await b.eval(() => window.SafePermitSessionActivity && window.SafePermitSessionActivity.active), true, 'the activity script runs in server mode');
    const activity = () => seen.filter(r => r.path === '/api/auth/session/activity');
    const click = async () => { for (const type of ['mousePressed', 'mouseReleased']) await b.command('Input.dispatchMouseEvent', { type, x: 5, y: 300, button: 'left', clickCount: 1 }); };
    await b.eval(() => document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    await ui.delay(600);
    assert.equal(activity().length, 0, 'a synthetic event is not activity');
    await b.eval(() => { window.__spHidden = true; });
    await click(); await ui.delay(600);
    assert.equal(activity().length, 0, 'input to a hidden page is not sent');
    await b.eval(() => { window.__spHidden = false; });
    const times = b.eval(() => new Promise(resolve => document.addEventListener('safepermit:session-times', e => resolve(e.detail), { once: true })));
    await click();
    const detail = await times;
    assert.equal(activity().length, 1, 'a trusted click sends the activity signal');
    assert.equal(activity()[0].method, 'POST');
    assert.equal(activity()[0].background, false, 'the activity signal is not marked as background');
    assert.equal(detail.idleMinutes, 30);
    assert.ok(Date.parse(detail.idleEndsAt) > Date.parse(detail.serverNow), JSON.stringify(detail));
    await click(); await ui.delay(600);
    assert.equal(activity().length, 1, 'at most one signal every 20 seconds');
    await b.signOut();

    // Platform owner pages.
    const owner = host.createOwner();
    await b.goto('/platform-owner/login/');
    assert.equal(await b.eval(async ({ email, password }) => {
      const token = (await (await fetch('/api/auth/csrf')).json()).token;
      return (await fetch('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: JSON.stringify({ email, password }) })).status;
    }, owner), 200);
    for (const page of OWNER_PAGES) await survey(`/platform-owner/${page}/`, `platform-owner/${page}`);
    await b.goto('/platform-owner/dashboard/');
    assert.equal(await b.eval(() => window.SafePermitSessionActivity && window.SafePermitSessionActivity.active), true, 'owner pages send the activity signal too');
    const before = activity().length;
    await click(); await ui.delay(1500);
    assert.equal(activity().length, before + 1, 'a trusted click on an owner page sends the activity signal');

    const found = [...inventory.keys()].sort();
    console.log('Requests the pages sent on their own (with the pages where seen):');
    for (const key of found) console.log(`  ${key}   [${[...inventory.get(key)].length} page states, e.g. ${[...inventory.get(key)].slice(0, 3).join(', ')}]`);
    const causes = new Set(seen.filter(r => found.some(k => k.startsWith(r.path + ' '))).flatMap(r => r.causes));
    console.log('Async causes seen on those requests:', [...causes].join(', ') || '(none)');
    if (pageErrors.length) console.log('Page errors (reported, not judged here):\n  ' + pageErrors.join('\n  '));
    assert.deepEqual(navigations, [], 'a page navigated on its own while nobody touched it (a navigation counts as activity, so a timer must not cause one)');
    assert.deepEqual(offenders, [], 'a request sent with no user input lacked the background header, or was the activity signal');
    assert.deepEqual(staleScripts, [], 'a shared script without the current cache version');
    assert.deepEqual(found.filter(k => !REVIEWED.has(k)), [], 'a poller that has not been reviewed');
    assert.deepEqual([...REVIEWED].filter(k => !found.includes(k)), [], 'a reviewed poller that no page sent any more (the inventory is out of date)');
  } finally { await ui.stop(); }
});
