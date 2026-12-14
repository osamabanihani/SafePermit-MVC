/* Committee phase 2: measured UI matrix; synthetic harness only, no operational provider actions. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

function measure() {
  const visible = el => {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el);
    // A clipped, one-pixel keyboard skip link is intentionally visually hidden until
    // focused. Do not count its hidden box as a visible touch target.
    const clipped = r.width <= 1 && r.height <= 1 && (s.clip !== 'auto' || s.clipPath !== 'none');
    return !clipped && r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && !el.closest('[hidden],[inert],[aria-hidden="true"]');
  };
  const rgba = value => {
    if (!/^(rgba?\(|color\(srgb\s)/.test(value)) return null;
    const v = value.match(/-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/gi)?.map(Number);
    if (!v || v.length < 3) return null;
    if (value.startsWith('color(srgb ')) for (let i = 0; i < 3; i++) v[i] = Math.max(0, Math.min(255, v[i] * 255));
    return v;
  };
  const over = (a, b) => [0, 1, 2].map(i => a[i] * (a[3] ?? 1) + b[i] * (1 - (a[3] ?? 1)));
  const luminance = c => c.reduce((sum, x, i) => { x /= 255; return sum + [0.2126, 0.7152, 0.0722][i] * (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4); }, 0);
  const name = el => el.getAttribute('aria-label') || (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').trim() || [...(el.labels || [])].map(l => l.textContent).join(' ').trim() || el.textContent.trim() || el.querySelector('img[alt]')?.alt || el.getAttribute('title') || '';
  const lowContrast = [], unsupported = [], unnamed = [], smallTargets = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let node, measured = 0;
  while ((node = walker.nextNode())) {
    const text = node.textContent.trim(), el = node.parentElement;
    if (!text || !el || /^(SCRIPT|STYLE|NOSCRIPT|OPTION)$/.test(el.tagName) || !visible(el)) continue;
    const style = getComputedStyle(el), foreground = rgba(style.color), layers = [], cssLayers = []; let complex = false;
    for (let p = el; p; p = p.parentElement) {
      const s = getComputedStyle(p); if (s.backgroundImage !== 'none' || Number(s.opacity) !== 1 || s.filter !== 'none') { complex = true; break; }
      const c = rgba(s.backgroundColor); if (c) { layers.push(c); cssLayers.push(s.backgroundColor); } if (c && (c[3] ?? 1) === 1) break;
    }
    if (!foreground || complex) { if (unsupported.length < 8) unsupported.push(text.slice(0, 100)); continue; }
    let background = [255, 255, 255]; layers.reverse().forEach(c => { background = over(c, background); });
    const ink = over(foreground, background), l1 = luminance(ink), l2 = luminance(background), ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    const large = parseFloat(style.fontSize) >= 24 || parseFloat(style.fontSize) >= 18.6667 && Number(style.fontWeight) >= 700;
    measured++;
    if (ratio + 0.01 < (large ? 3 : 4.5)) lowContrast.push({ text: text.slice(0, 160), element: el.tagName.toLowerCase(), className: el.className, id: el.id, ratio: +ratio.toFixed(2), threshold: large ? 3 : 4.5, foreground: style.color, background: background.map(x => +x.toFixed(1)), backgroundCss: cssLayers, fontSize: style.fontSize });
  }
  document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button]').forEach(el => {
    if (!visible(el) || el.disabled) return;
    const r = el.getBoundingClientRect(), label = name(el);
    if (!label) unnamed.push({ tag: el.tagName, id: el.id, className: el.className });
    const target = /checkbox|radio/.test(el.type) && el.closest('label') ? el.closest('label').getBoundingClientRect() : r;
    if (target.width < 24 || target.height < 24) smallTargets.push({ name: label.slice(0, 80), id: el.id, className: el.className, width: +target.width.toFixed(1), height: +target.height.toFixed(1) });
  });
  const knownEnglish = ['SafePermit requires the after-control score', 'PTW number', 'Describe verified corrective measures', 'Reset password'].filter(text => document.body.innerText.includes(text) || [...document.querySelectorAll('[placeholder]')].some(el => visible(el) && el.getAttribute('placeholder') === text));
  const colorParserSanity = { srgbWhite: rgba('color(srgb 1 1 1)'), rgbWhite: rgba('rgb(255, 255, 255)'), halfTransparent: rgba('color(srgb 1 0 0 / 0.5)'), blackWhiteRatio: (luminance(rgba('color(srgb 1 1 1)')) + 0.05) / (luminance(rgba('rgb(0, 0, 0)')) + 0.05) };
  return { route: location.pathname, heading: (document.querySelector('h1') || [...document.querySelectorAll('h2')].find(visible))?.textContent.trim(), lang: document.documentElement.lang, dir: document.documentElement.dir, renderedTheme: document.documentElement.dataset.theme, noticeCount: document.querySelectorAll('[data-sp-demo-disclosure]').length, width: innerWidth, scrollWidth: document.documentElement.scrollWidth, colorParserSanity, measuredTextNodes: measured, lowContrast, complexBackgroundExamples: unsupported, unnamedControls: unnamed, smallTargets, knownEnglish };
}

test('committee UI matrix across core role screens, languages, themes and viewport sizes', { timeout: 1200000 }, async () => {
  const ui = await serverUi({ port: 5362, env: { Email__DispatchIntervalSeconds: '0', Payments__ReconcileIntervalSeconds: '0', Demo__Enabled: 'true', Demo__ReleaseReference: 'committee-phase2-2026-11-21' } }), { b, people, sessions, host } = ui;
  const base = path.resolve('docs/qa/committee-phase2-ui-20261121'); fs.mkdirSync(base, { recursive: true }); const out = fs.mkdtempSync(path.join(base, 'matrix-'));
  const rows = [], errors = [], blockers = [], off = b.on('Runtime.exceptionThrown', e => errors.push(e.params.exceptionDetails.text));
  const capture = async name => { const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); return name + '.png'; };
  try {
    const pendingSup = (await ui.permit('PENDING_SUPERVISOR_REVIEW')).permit;
    const pendingSafety = (await ui.permit('PENDING_SAFETY_REVIEW')).permit;
    const pendingAdmin = (await ui.permit('PENDING_ADMIN_APPROVAL')).permit;
    const active = (await ui.permit('ACTIVE')).permit;
    const draft = await ui.permit('DRAFT');
    await ui.permit('STOPPED'); await ui.permit('APPROVED');
    const qr = new URL((await sessions.worker.get(`/api/permits/${active.id}/qr`)).url);
    await b.signIn(people.worker); await b.goto('/worker/create-permit/basic-info/?task=' + draft.task.id);
    await b.until(() => !!document.getElementById('saveDraftButton'), 'wizard context');
    await b.eval(() => document.getElementById('saveDraftButton').click());
    await b.until(() => document.getElementById('draftState')?.dataset.state === 'saved', 'basic context saved');
    await b.goto('/worker/create-permit/risk-assessment/');
    await b.until(() => !!document.getElementById('riskForm'), 'risk form');
    await b.eval(() => { document.getElementById('addHazardButton').click(); const c = document.querySelector('.hazard-card:not([data-baseline])'); for (const [selector, value] of Object.entries({ '.hazard-name': 'Falling tools may strike someone below', '.control-measures': 'Supervisor checks a barrier and tool tethering', '.initial-likelihood': '3', '.initial-severity': '4', '.residual-likelihood': '1', '.residual-severity': '4' })) { const el = c.querySelector(selector); el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } document.getElementById('saveRiskDraft').click(); });
    await b.until(() => JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftRiskAssessment') || 'null')?.hazards?.some(h => h.hazard === 'Falling tools may strike someone below'), 'risk context persisted');
    const owner = host.createOwner();
    const groups = [
      ['worker', [['tasks', '/worker/tasks/', '#taskList'], ['basic', '/worker/create-permit/basic-info/?task=' + draft.task.id, '#basicInfoForm'], ['risk', '/worker/create-permit/risk-assessment/', '#riskForm'], ['checklist', '/worker/create-permit/safety-checklist/', '#checklistForm'], ['report', '/worker/permit-details/?id=' + active.permitNumber, '#workerCompletionReport']]],
      ['supervisor', [['dashboard', '/supervisor/dashboard/', 'h1'], ['review', '/supervisor/review-permit/?id=' + pendingSup.permitNumber, '#permitJourney'], ['report', '/supervisor/permit-details/?id=' + active.permitNumber, '#supervisorCompletionReport']]],
      ['safety', [['review', '/safety/review-permit/?id=' + pendingSafety.permitNumber, '#permitJourney'], ['resume', '/safety/controlled-resume/', '#stoppedList']]],
      ['admin', [['review', '/admin/review-permit/?id=' + pendingAdmin.permitNumber, '#permitJourney'], ['control', '/admin/active-permits/', '.active-card']]],
      ['owner', [['dashboard', '/platform-owner/dashboard/', '#ownerContent:not([hidden])'], ['invoices', '/platform-owner/invoices/', '#ownerContent:not([hidden])']]],
      ['public', [['qr', qr.pathname + qr.search, '#demo-details'], ['login', '/auth/login/', '#loginForm']]],
    ];
    for (const [role, pages] of groups) {
      if (people[role]) await b.signIn(people[role]);
      else if (role === 'owner') {
        await b.goto('/platform-owner/login/'); await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner login');
        await b.eval(owner => { ownerEmail.value = owner.email; ownerPassword.value = owner.password; ownerSignInForm.requestSubmit(); }, owner);
        await b.until(() => location.pathname.endsWith('/platform-owner/dashboard/'), 'owner workspace');
      } else {
        await b.eval(async () => { const csrf = await (await fetch('/api/auth/csrf')).json(); await fetch('/api/auth/logout', { method: 'POST', headers: { 'X-CSRF-TOKEN': csrf.token } }); });
      }
      for (const [name, route, ready] of pages) for (const lang of ['en', 'ar']) for (const theme of ['light', 'dark']) {
        // Public verification has theme-init but deliberately no account theme controller.
        // Set the real saved preference before navigation; never fabricate a data-theme result.
        await b.eval(theme => localStorage.setItem('safePermitTheme', theme), theme);
        await ui.language(lang); await b.goto(route);
        await b.until(selector => !!document.querySelector(selector), role + '/' + name + ' loaded', ready);
        await b.eval(async () => { await document.fonts.ready; await window.SafePermitPageLoader?.done; });
        if (name === 'risk') await b.eval(() => { const guide = document.querySelector('details.risk-rating-guide'); if (guide) guide.open = true; });
        for (const width of [1440, 768, 390, ...(name === 'qr' ? [320] : [])]) {
          await b.command('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
          await ui.delay(100);
          const result = { role, page: name, theme, ...await b.eval(measure) };
          if (width === 1440 && lang === 'en' && theme === 'light' || width === 390 && lang === 'ar' && theme === 'dark' || width === 320 && lang === 'ar' && theme === 'dark') result.screenshot = await capture(role + '-' + name + '-' + lang + '-' + theme + '-' + width);
          rows.push(result);
          if (!result.heading || result.scrollWidth > width + 1 || result.lang !== lang || result.dir !== (lang === 'ar' ? 'rtl' : 'ltr') || result.renderedTheme !== theme || result.noticeCount !== 1) blockers.push({ role, page: name, lang, theme, width, heading: result.heading, scrollWidth: result.scrollWidth, dir: result.dir, renderedTheme: result.renderedTheme, noticeCount: result.noticeCount });
        }
      }
    }
    assert.deepEqual(errors, [], 'no runtime exceptions'); await ui.expectNoCspViolation('committee UI matrix');
    assert.deepEqual(rows[0].colorParserSanity, { srgbWhite: [255, 255, 255], rgbWhite: [255, 255, 255], halfTransparent: [255, 0, 0, 0.5], blackWhiteRatio: 21 }, 'CSS color formats preserve canonical contrast values');
    assert.deepEqual(blockers, [], 'no navigation, language-direction or page-overflow blockers');
    assert.deepEqual(rows.flatMap(r => r.lowContrast.map(item => ({ role: r.role, page: r.page, theme: r.theme, lang: r.lang, item }))), [], 'measured solid-background text meets its contrast threshold');
    assert.deepEqual(rows.flatMap(r => r.smallTargets.map(item => ({ role: r.role, page: r.page, item }))), [], 'visible controls have at least 24px targets');
  } finally {
    fs.writeFileSync(path.join(out, 'measurements.json'), JSON.stringify({ syntheticOnly: true, rows, blockers, runtimeErrors: errors, notes: 'Contrast is a computed-color screen, not a compliance certification. Gradients, images, filters and opacity are excluded; keyboard, forms and API failures have separate tests.' }, null, 2));
    console.log('Committee UI matrix: ' + out + ' (' + rows.length + ' states)'); off(); await ui.stop();
  }
});
