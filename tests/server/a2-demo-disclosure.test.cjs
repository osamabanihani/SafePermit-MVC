/* Release A ticket A2: the bilingual demonstration disclosure.
   It is off unless the server configuration turns it on (Demo:Enabled with Demo:ReleaseReference). When on, the server places one notice in every page:
   every role workspace, the Platform Owner workspace, public and sign-in pages, error pages and public QR verification, in English and Arabic, light and
   dark, desktop (1440), tablet (768) and phone (390 and 320), with and without scripts. It takes no focus, covers nothing, and changes no access rule. When off, pages are served untouched
   and nothing the browser sends can turn it on.
   Real hosts on throwaway databases through the guarded harness; nothing here touches SafePermit_Dev.
   Run with: Configuration=Release node --test tests/server/a2-demo-disclosure.test.cjs */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { serverUi } = require('./ui-harness.cjs');
const { startHost } = require('./harness.cjs');
const repo = path.resolve(__dirname, '../..'), www = path.join(repo, 'src/SafePermit.Web/wwwroot');
const { pagesOf } = require('./mvc-pages.cjs');

const TITLE_EN = 'Demonstration — Not for Real Work Authorization', TITLE_AR = 'عرض تجريبي — غير مخصص لتصاريح العمل الفعلية';
const EN = 'This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work.';
const AR = 'هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه.';
const VERIFY_EN = 'This verification result comes from a demonstration environment. Do not rely on it to start or resume real work.';
const VERIFY_AR = 'نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه.';
const PUBLIC = ['/', '/about/', '/pricing/', '/request-demo/', '/contact/', '/roles/', '/resources/approval-tracking/', '/resources/risk-assessment/', '/resources/safety-review/',
  '/archive/classic-home/', '/home-preview.html', '/auth/login/', '/auth/reset-password/', '/errors/403/', '/errors/404/', '/platform-owner/login/', '/permit-verify/?t=x'];
const marks = html => html.split('data-sp-demo-disclosure').length - 1;

// What the notice looks like on the current page, measured in the page.
const probe = () => {
  const all = document.querySelectorAll('[data-sp-demo-disclosure]'), n = all[0];
  if (!n) return { count: 0 };
  scrollTo(0, 0);
  const r = n.getBoundingClientRect(), cs = getComputedStyle(n), para = n.querySelector('p:not([hidden])');
  const shown = [...n.querySelectorAll('p')].filter(p => getComputedStyle(p).display !== 'none');
  // Anything a person uses or reads that shares screen space with the notice: navigation, sidebar, forms, controls, the QR result.
  const overlaps = [...document.querySelectorAll('a,button,input,select,textarea,label,form,nav,[role="navigation"],.sp-sidebar,.sp-navbar,#demo-details,canvas,img,svg')]
    .filter(e => !n.contains(e) && !e.contains(n) && (!e.checkVisibility || e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })))
    .filter(e => {
      // The part of the element that is actually drawn: its box, cut down by every ancestor that clips its contents (a hero image larger than its clipped stage is not on screen outside the stage).
      let { left, top, right, bottom } = e.getBoundingClientRect();
      for (let a = e.parentElement; a && a !== document.documentElement; a = a.parentElement) {
        const s = getComputedStyle(a); if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = a.getBoundingClientRect(); left = Math.max(left, c.left); top = Math.max(top, c.top); right = Math.min(right, c.right); bottom = Math.min(bottom, c.bottom);
      }
      return right - left > 1 && bottom - top > 1 && Math.min(right, r.right) - Math.max(left, r.left) > 1 && Math.min(bottom, r.bottom) - Math.max(top, r.top) > 1;
    })
    .map(e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : ''));
  const y = r.top + r.height / 2;
  const covered = [r.left + 8, r.left + r.width / 2, r.right - 8].filter(x => { const e = document.elementFromPoint(x, y); return !(e && n.contains(e)); }).length;
  const rgb = v => (v.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
  const lum = c => { const [a, b, d] = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * a + 0.7152 * b + 0.0722 * d; };
  const fg = lum(rgb(getComputedStyle(shown[0] || para).color)), bg = lum(rgb(cs.backgroundColor));
  return {
    count: all.length, shown: shown.map(p => p.lang), dirs: shown.map(p => p.dir), text: shown.map(p => p.textContent.replace(/\s+/g, ' ').trim()).join(' | '),
    top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height), viewport: document.documentElement.clientWidth,
    position: cs.position, animation: cs.animationName, covered, overlaps: overlaps.slice(0, 4), pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, firstInBody: [...document.body.children].find(e => !e.classList.contains('sp-skip-link')) === n, // the focus-only skip link (A1) is out of flow and sits ahead of the notice in the Tab order; the notice stays the first thing a person reads,
    focusable: n.querySelectorAll('a,button,input,select,textarea,summary,[tabindex],[contenteditable]').length,
    role: n.getAttribute('role'), name: (n.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' '),
    live: n.getAttribute('aria-live'), modal: n.getAttribute('aria-modal'), languageReady: document.documentElement.hasAttribute('data-language'),
    pageLanguage: document.documentElement.lang, contrast: Math.round(((Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)) * 10) / 10,
  };
};
// The rules every page must meet. Returns the list of broken ones.
const judge = (p, language) => {
  const bad = [];
  if (p.count !== 1) return ['notice count ' + p.count];
  const expected = p.languageReady ? [language] : ['en', 'ar'];
  if (p.shown.join() !== expected.join()) bad.push(`shows ${p.shown.join('+') || 'nothing'}, expected ${expected.join('+')}`);
  if (p.shown.includes('en') && !p.text.includes(TITLE_EN + ' ' + EN)) bad.push('English title or text missing');
  if (p.shown.includes('ar') && !p.text.includes(TITLE_AR + ' ' + AR)) bad.push('Arabic title or text missing');
  if (p.dirs.some((d, i) => d !== (p.shown[i] === 'ar' ? 'rtl' : 'ltr'))) bad.push('wrong direction');
  if (!p.firstInBody) bad.push('not first in the body');
  if (p.position !== 'static') bad.push('position ' + p.position);
  if (p.animation !== 'none') bad.push('animated');
  if (p.covered) bad.push(`covered by another element at ${p.covered} of 3 points`);
  if (p.overlaps.length) bad.push('shares screen space with ' + p.overlaps.join(', '));
  if (p.top < 0 || p.top > 48) bad.push('top ' + p.top);
  if (p.left < -1 || p.left + p.width > p.viewport + 1) bad.push(`overflows: left ${p.left}, width ${p.width}, viewport ${p.viewport}`);
  if (p.height < 20 || p.height > 220) bad.push('height ' + p.height);
  if (p.focusable) bad.push('contains a focusable element');
  if (p.role !== 'region' || !/Demonstration/.test(p.name) || !/عرض تجريبي/.test(p.name)) bad.push('region role or name missing');
  if (p.live || p.modal) bad.push('is a live region or a modal');
  if (p.contrast < 4.5) bad.push('contrast ' + p.contrast);
  return bad;
};

test('A2: demonstration mode on — every page carries the disclosure', { timeout: 2400000 }, async t => {
  const ui = await serverUi({ port: 5353, env: { Demo__Enabled: 'true', Demo__ReleaseReference: 'release-a-test' } }), { b, people, sessions, host } = ui;
  const owner = host.createOwner();
  const shots = path.join(repo, 'docs/qa/a2/screens'); fs.mkdirSync(shots, { recursive: true });
  const shot = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(shots, name + '.png'), Buffer.from(r.data, 'base64')); };
  const settle = () => ui.delay(350);
  const prefer = (language, theme) => b.eval(({ language, theme }) => { localStorage.setItem('safePermitLanguage', language); localStorage.setItem('safePermitTheme', theme); }, { language, theme });
  const problems = [];
  // One page in one state: language, theme and width are applied by a fresh load, so this is also the refresh case.
  const look = async (url, { language = 'en', theme = 'light', phone = false, width = 0, name } = {}) => {
    if (width) await b.command('Emulation.setDeviceMetricsOverride', { width, height: width >= 700 ? 1024 : 640, deviceScaleFactor: 1, mobile: false }); else if (phone) await ui.phone(); else await ui.desktop();
    await prefer(language, theme); await b.goto(url); await settle();
    const seen = await b.eval(probe);
    for (const fault of judge(seen, language)) problems.push(`${url} [${language} ${theme} ${width ? width + 'px' : phone ? 'phone' : 'desktop'}] ${fault}`);
    if (name) await shot(name);
    return seen;
  };
  const sweep = async (urls, tag) => {
    for (const url of urls) {
      await look(url); await look(url, { language: 'ar' });
      await look(url, { language: 'ar', theme: 'dark', phone: true }); await look(url, { language: 'en', theme: 'dark', phone: true });
      await look(url, { language: 'ar', width: 320 }); await look(url, { language: 'en', theme: 'dark', width: 320 });
      await look(url, { language: 'ar', theme: 'dark', width: 768 }); await look(url, { language: 'en', width: 768 });
    }
    await look(urls[0], { language: 'ar', theme: 'dark', width: 768, name: `${tag}-ar-dark-768` }); await look(urls[0], { width: 768, name: `${tag}-en-light-768` });
    await look(urls[0], { language: 'ar', width: 320, name: `${tag}-ar-light-320` }); await look(urls[0], { theme: 'dark', width: 320, name: `${tag}-en-dark-320` });
    await look(urls[0], { name: `${tag}-en-light-desktop` }); await look(urls[0], { language: 'ar', theme: 'dark', name: `${tag}-ar-dark-desktop` });
    await look(urls[0], { language: 'ar', phone: true, name: `${tag}-ar-light-phone` }); await look(urls[0], { theme: 'dark', phone: true, name: `${tag}-en-dark-phone` });
    await ui.desktop(); await prefer('en', 'light');
  };
  const done = label => { const found = problems.splice(0); assert.deepEqual(found, [], label); };
  const enter = async person => { await b.signIn(person); await b.until(() => !!window.SafePermitI18n, 'dashboard scripts'); };

  try {
    await ui.desktop();
    const active = await ui.permit('ACTIVE', { title: 'A2 active record' });

    await t.test('The server sends the notice in the page itself, once, in both languages, and never caches it', async () => {
      for (const url of PUBLIC) {
        const response = await fetch(host.origin + url), html = await response.text();
        assert.equal(response.status, 200, url);
        assert.equal(marks(html), 1, url + ' carries exactly one notice');
        assert.ok(html.includes(EN) && html.includes(AR), url + ' carries both languages without any script');
        assert.match(html, /<body\b[^>]*>\s*<aside class="sp-demo-disclosure" role="region"/, url + ': first element in the body');
        assert.match(html, /<link rel="stylesheet" href="\/shared\/css\/demo-disclosure\.css">\s*<\/head>/i, url + ': stylesheet linked');
        assert.equal(response.headers.get('cache-control'), 'no-store', url);
        assert.equal(html.includes(VERIFY_EN) && html.includes(VERIFY_AR), url.startsWith('/permit-verify'), url + ': verification sentence only on QR verification');
        assert.doesNotMatch(html.slice(html.indexOf('<aside class="sp-demo-disclosure"'), html.indexOf('</aside>')), /<(a|button|input|script)\b/i, 'nothing focusable or scripted inside');
      }
      for (const url of ['/shared/components/navbar.html', '/shared/components/footer.html', '/shared/components/public-footer.html', '/shared/css/demo-disclosure.css', '/shared/js/i18n.js', '/healthz'])
        assert.equal(marks(await (await fetch(host.origin + url)).text()), 0, url + ' is not a page and gets no notice');
      const head = await fetch(host.origin + '/auth/login/', { method: 'HEAD' });
      assert.equal(head.status, 200); assert.equal(head.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(host.origin + '/no-such-page/')).status, 404, 'a missing page is still missing');
    });

    await t.test('Access rules are unchanged: workspaces still need the right signed-in role', async () => {
      for (const url of ['/worker/dashboard/', '/supervisor/dashboard/', '/safety/dashboard/', '/admin/settings/', '/platform-owner/dashboard/']) {
        const response = await fetch(host.origin + url, { redirect: 'manual' });
        assert.equal(response.status, 302, url + ' redirects a signed-out visitor');
        assert.equal(marks(await response.text()), 0, url + ' leaks no page content');
      }
      await enter(people.worker);
      await b.goto('/admin/settings/'); await settle();
      assert.equal(await b.eval(() => /^\/admin\//.test(location.pathname)), false, 'a worker is not given an Admin page');
      await b.signOut();
    });

    await t.test('Public, sign-in and error pages: both languages, both themes, desktop and phone', async () => {
      await sweep(PUBLIC.filter(u => !u.startsWith('/permit-verify')), 'public');
      await look('/auth/login/', { name: 'login-en-light-desktop' }); await look('/auth/login/', { language: 'ar', theme: 'dark', phone: true, name: 'login-ar-dark-phone' });
      done('public pages');
      // The public navigation bar starts below the notice and is still pinned to the top of the window once the notice has scrolled away.
      for (const [url, phone] of [['/about/', false], ['/', true], ['/auth/login/', false]]) {
        if (phone) await ui.phone(); else await ui.desktop();
        await prefer('en', 'light'); await b.goto(url); await settle();
        const bar = () => { const n = document.querySelector('[data-sp-demo-disclosure]').getBoundingClientRect(), r = document.querySelector('#shared-navbar .sp-navbar').getBoundingClientRect(); return { notice: Math.round(n.bottom), bar: Math.round(r.top), height: Math.round(r.height) }; };
        const before = await b.eval(bar);
        assert.equal(before.bar, before.notice, url + ': the bar begins where the notice ends');
        assert.ok(before.height > 40, url + ': the bar is drawn');
        if (await b.eval(() => document.documentElement.scrollHeight > innerHeight + 400)) {
          await b.eval(() => scrollTo(0, 400)); await settle();
          assert.equal((await b.eval(bar)).bar, 0, url + ': the bar stays pinned after scrolling');
        }
      }
      await ui.desktop();
    });

    await t.test('Public QR verification keeps the notice and the extra sentence beside a real and a forged result', async () => {
      const token = new URL((await sessions.worker.get('/api/permits/' + active.permit.id + '/qr')).url).searchParams.get('t');
      for (const [route, tag] of [['/permit-verify/?t=' + encodeURIComponent(token), 'qr-valid'], ['/permit-verify/?t=00000000-0000-0000-0000-000000000001.invalid', 'qr-forged']]) {
        const en = await look(route, { name: tag + '-en-light-desktop' });
        assert.ok(en.text.includes(VERIFY_EN), route + ': English verification sentence');
        const ar = await look(route, { language: 'ar', theme: 'dark', phone: true, name: tag + '-ar-dark-phone' });
        assert.ok(ar.text.includes(VERIFY_AR), route + ': Arabic verification sentence');
        const narrow = await look(route, { language: 'ar', width: 320, name: tag + '-ar-light-320' });
        assert.ok(narrow.text.includes(VERIFY_AR), route + ': Arabic verification sentence at 320px');
        await look(route, { theme: 'dark', width: 320, name: tag + '-en-dark-320' });
      }
      await b.goto('/permit-verify/?t=' + encodeURIComponent(token)); await prefer('en', 'light'); await b.goto('/permit-verify/?t=' + encodeURIComponent(token));
      await b.until(() => /Verified by the server/.test(document.body.textContent), 'server verification result');
      assert.equal(await b.eval(() => { const n = document.querySelector('[data-sp-demo-disclosure]').getBoundingClientRect(), r = document.getElementById('demo-details').getBoundingClientRect(); return n.bottom <= r.top && r.top < innerHeight; }), true, 'notice and result are on screen together, notice first');
      done('QR verification');
    });

    for (const [who, area] of [['worker', 'worker'], ['supervisor', 'supervisor'], ['safety', 'safety'], ['admin', 'admin']])
      await t.test(`Every ${area} page: both languages, both themes, desktop and phone, after load and refresh`, async () => {
        await enter(people[who]);
        await sweep([`/${area}/dashboard/`, ...pagesOf(area).filter(u => u !== `/${area}/dashboard/`)], area);
        done(area + ' pages');
        await b.goto(`/${area}/dashboard/`); await b.until(() => !!window.SafePermitI18n, 'dashboard'); await b.signOut();
      });

    await t.test('Every Platform Owner page', async () => {
      await b.goto('/platform-owner/login/'); await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname) && !document.getElementById('ownerContent').hidden, 'owner dashboard');
      await sweep(['/platform-owner/dashboard/', ...pagesOf('platform-owner').filter(u => !/\/(dashboard|login)\/$/.test(u))], 'owner');
      done('owner pages');
      await b.command('Network.clearBrowserCookies', {});
    });

    await t.test('Switching language in place, clearing browser state and navigating never lose the notice', async () => {
      await enter(people.supervisor); await ui.language('en'); await settle();
      assert.deepEqual((await b.eval(probe)).shown, ['en']);
      await ui.language('ar'); await settle();
      assert.deepEqual((await b.eval(probe)).shown, ['ar'], 'the notice follows an in-place language switch');
      await ui.language('en'); await settle();
      await b.eval(() => { const link = [...document.querySelectorAll('a[href]')].find(a => /\/supervisor\/(?!dashboard)[a-z-]+\/$/.test(a.pathname)); link.click(); });
      await b.until(() => !/dashboard/.test(location.pathname) && document.readyState === 'complete', 'in-app navigation'); await settle();
      assert.deepEqual(judge(await b.eval(probe), 'en'), [], 'present after following a link');
      await b.eval(() => history.back()); await b.until(() => /dashboard/.test(location.pathname), 'back'); await settle();
      assert.equal((await b.eval(probe)).count, 1, 'present after going back');
      await b.goto('/supervisor/dashboard/'); await b.until(() => !!window.SafePermitI18n, 'dashboard'); await b.signOut();
      await b.command('Network.clearBrowserCookies', {}); await b.eval(() => { localStorage.clear(); sessionStorage.clear(); });
      await b.goto('/auth/login/'); await settle();
      assert.equal((await b.eval(probe)).count, 1, 'clearing cookies and storage does not remove it');
    });

    await t.test('Keyboard: the notice is never a tab stop', async () => {
      await b.goto('/auth/login/'); await settle();
      const stops = [];
      for (let i = 0; i < 6; i++) {
        await b.command('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }); await b.command('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 });
        stops.push(await b.eval(() => !!document.activeElement.closest('[data-sp-demo-disclosure]')));
      }
      assert.deepEqual(stops, Array(6).fill(false));
    });

    await t.test('With scripts switched off the page still shows the notice, in both languages', async () => {
      await b.command('Emulation.setScriptExecutionDisabled', { value: true });
      try {
        for (const url of ['/auth/login/', '/permit-verify/?t=x', '/']) {
          await b.command('Page.navigate', { url: host.origin + url }); await ui.delay(1500);
          const tree = await b.command('Accessibility.getFullAXTree', {});
          const text = tree.nodes.map(n => n.name?.value || '').join(' ');
          assert.ok(text.includes(EN), url + ': English is exposed to assistive technology without scripts');
          assert.ok(text.includes(AR), url + ': Arabic is exposed to assistive technology without scripts');
          assert.ok(tree.nodes.some(n => n.role?.value === 'region' && /Demonstration/.test(n.name?.value || '')), url + ': exposed as a named region');
        }
      } finally { await b.command('Emulation.setScriptExecutionDisabled', { value: false }); }
      await b.goto('/auth/login/');
    });

    await t.test('A1 wording holds with the notice on: no false storage or simulation claim outside the notice', async () => {
      const FALSE = 'this browser|browser only|browser-local|browser demo|local demo|demo (only|records?|data|guidance)|\\(demo|demo\\)|simulation|prototype|frontend (demo|qa)|server authorization is not connected|المتصفح|تجريبية محلية|محاكاة|عرض محلي|عرض تجريبي محلي';
      const TRUE_LOCAL = 'saved as a draft in this browser|Saved on this browser only\\. Validation|Saving on this browser|Read state saved on this browser|too large for browser storage|Check browser storage|مسودة|المسودة|حالة القراءة|تخزين المتصفح';
      const scan = ({ bad, fine }) => {
        const re = new RegExp(bad, 'i'), ok = new RegExp(fine, 'i'), found = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const text = n.nodeValue.replace(/\s+/g, ' ').trim(), e = n.parentElement;
          if (!text || !re.test(text) || ok.test(text) || !e || e.closest('script,style,noscript,template,[data-sp-demo-disclosure]')) continue;
          if (e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden') found.push(text.slice(0, 140));
        }
        return found;
      };
      const found = [];
      for (const [who, urls] of [['admin', ['/admin/dashboard/', '/admin/settings/', '/admin/profile/']], ['safety', ['/safety/dashboard/', '/safety/risk-command-center/', '/safety/controlled-resume/']], ['worker', ['/worker/dashboard/', '/worker/profile/']]]) {
        await enter(people[who]);
        for (const language of ['en', 'ar']) for (const url of urls) {
          await prefer(language, 'light'); await b.goto(url); await settle(); await ui.delay(300);
          for (const hit of await b.eval(scan, { bad: FALSE, fine: TRUE_LOCAL })) found.push(`${url} [${language}] ${hit}`);
        }
        await prefer('en', 'light'); await b.goto(`/${who}/dashboard/`); await b.until(() => !!window.SafePermitI18n, 'dashboard'); await b.signOut();
      }
      assert.deepEqual(found, []);
    });
  } finally { await ui.stop(); }
});

test('A2: demonstration mode off (the default) — pages are untouched and the browser cannot turn it on', { timeout: 600000 }, async () => {
  const host = await startHost({ port: 5354 });
  try {
    const tries = [{}, { cookie: 'safepermit_mode=server; demo=1; Demo=true; safepermit_demo=1; Demo__Enabled=true' }, { 'X-Demo': 'true', 'X-Demo-Enabled': 'true' }];
    for (const url of ['/', '/auth/login/', '/pricing/', '/permit-verify/?t=x', '/errors/404/', '/platform-owner/login/', '/about/?demo=1&Demo:Enabled=true&Demo__Enabled=true'])
      for (const headers of tries) {
        const response = await fetch(host.origin + url, { headers }), html = await response.text();
        assert.equal(response.status, 200, url);
        assert.equal(marks(html), 0, url + ' has no notice');
        assert.doesNotMatch(html, /sp-demo-disclosure|demo-disclosure\.css/, url + ' has no trace of the notice');
      }
    for (const [url, file] of [['/', 'index.html'], ['/auth/login/', 'auth/login/index.html'], ['/permit-verify/', 'permit-verify/index.html'], ['/admin/settings/', null]]) {
      const response = await fetch(host.origin + url, { redirect: 'manual' });
      if (!file) { assert.equal(response.status, 302, 'workspaces are still guarded'); continue; }
      const html = await response.text();
      // The home page was deliberately restructured in the MVC copy (fce9723); its approved snapshot is the baseline, as in MvcRenderingTests.
      const baseline = url === '/' ? 'tests/fixtures/mvc-pages' : 'tests/fixtures/legacy-pages';
      const legacy = fs.readFileSync(path.join(repo, baseline, file), 'utf8');
      const section = (text, name) => text.match(new RegExp('<' + name + '\\b[^>]*>([\\s\\S]*?)</' + name + '>','i'))[1].replace(/>\s+</g, '><').trim();
      assert.equal(section(html, 'head'), section(legacy, 'head'), url + ' preserves the complete original head through Razor');
      assert.equal(section(html, 'body'), section(legacy, 'body'), url + ' preserves the complete original body through Razor');
      assert.equal(marks(html), 0, 'MVC layout does not emit a disclosure with the switch off');
    }

    // Enabled without the reference of the approved configuration: the host refuses to start instead of guessing.
    const connection = `Server=${process.env.SAFEPERMIT_TEST_SERVER || 'localhost'};Database=${host.database};Integrated Security=True;TrustServerCertificate=True`;
    const configuration = process.env.Configuration ? ['-c', process.env.Configuration] : [];
    for (const [extra, label] of [[{ Demo__Enabled: 'true', Demo__ReleaseReference: '' }, 'no reference'], [{ Demo__Enabled: 'true', Demo__ReleaseReference: '   ' }, 'blank reference'], [{ Demo__Enabled: 'maybe', Demo__ReleaseReference: 'x' }, 'not a boolean']]) {
      const refused = spawnSync('dotnet', ['run', '--no-build', '--no-launch-profile', ...configuration, '--project', 'src/SafePermit.Web'], {
        cwd: repo, encoding: 'utf8', shell: process.platform === 'win32', timeout: 120000,
        env: { ...process.env, ConnectionStrings__SafePermit: connection, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: 'http://127.0.0.1:5355', Qr__SigningKey: 'harness-qr-signing-key-0123456789abcdef', ...extra },
      });
      assert.equal(refused.status, 1, label + ': the host stops at start-up\n' + refused.stdout + refused.stderr);
      assert.match(refused.stdout + refused.stderr, /Startup stopped: Demo:/, label);
    }
  } finally { await host.stop(); }
});
