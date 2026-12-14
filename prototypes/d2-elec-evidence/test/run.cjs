// Real-browser test for the D2 ELEC prototype. Uses the repo's dependency-free Chrome/CDP helper.
// It starts only the prototype's own static server on an ephemeral loopback port. No SafePermit host, database or config is touched.
// Usage: node prototypes/d2-elec-evidence/test/run.cjs [--out <new-directory>]
// Without --out, retains the historical test-output/screenshots destinations.
const fs = require('node:fs'), path = require('node:path');
const { create } = require('../serve.cjs');
const { launch } = require('../../../tests/helpers/browser.cjs');
const root = path.resolve(__dirname, '../../..');
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--out' || !args[1].trim())) {
  console.error('Usage: node prototypes/d2-elec-evidence/test/run.cjs [--out <new-directory>]'); process.exit(2);
}
const outDir = args.length ? path.resolve(args[1]) : path.resolve(__dirname, '../test-output');
const shotDir = args.length ? path.join(outDir, 'screenshots') : path.resolve(__dirname, '../screenshots');
if (args.length) {
  fs.mkdirSync(path.dirname(outDir), { recursive: true });
  try { fs.mkdirSync(outDir); }
  catch (error) { console.error(error.code === 'EEXIST' ? 'Refusing to overwrite an existing output target: ' + outDir : 'Cannot create output directory: ' + error.message); process.exit(2); }
} else fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail === undefined ? '' : String(detail) }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok ? '' : '  -> ' + detail)); }
const ROLES = ['worker', 'supervisor', 'safety', 'admin'];

(async () => {
  const server = create(); await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const b = await launch(root, { origin });
  const sleep = b.delay;
  const open = async (role, cs, lang = 'en', theme = 'light') => { await b.goto(`/#role=${role}&case=${cs}&lang=${lang}&theme=${theme}`); await b.eval(() => document.fonts.ready); };
  const click = (sel) => b.eval((s) => { const el = document.querySelector(s); if (!el) throw Error('missing ' + s); el.click(); return true; }, sel);
  const setVal = (id, v) => b.eval(([i, x]) => { const el = document.getElementById(i); if (!el) throw Error('missing #' + i); el.value = x; return true; }, [id, v]);
  const statuses = () => b.eval(() => Object.fromEntries([...document.querySelectorAll('[data-req][data-status]')].map((e) => [e.dataset.req, e.dataset.status])));
  const text = (sel) => b.eval((s) => (document.querySelector(s) || {}).textContent || '', sel);
  const shot = async (name, width = 1280) => {
    await b.command('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 600 });
    await sleep(150);
    const h = await b.eval(() => Math.ceil(document.documentElement.scrollHeight));
    const r = await b.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width, height: Math.min(h, 6000), scale: 1 } });
    fs.writeFileSync(path.join(shotDir, name + '.png'), Buffer.from(r.data, 'base64'));
  };
  await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });

  // 1. Disclosure on every role view, no operational wording as a status.
  for (const role of ROLES) {
    await open(role, 'c1');
    const banner = await text('#banner');
    check(`[${role}] synthetic/not-authorizing banner shown`, /SYNTHETIC PROTOTYPE/.test(banner) && /Nothing shown here authorizes/.test(banner), banner);
    const labels = await b.eval(() => [...document.querySelectorAll('[data-pill]')].map((e) => e.textContent).join('|'));
    check(`[${role}] no approval-like status label`, !/approved|safe|ready|pass|compliant|cleared|authorized/i.test(labels), labels);
  }

  // 2. Same status in all four role views, for every scenario, and equal to derive().
  const expect = {
    c1: { ISO: 'verified', ZERO: 'unverified', LOCK: 'unverified', COMP: 'verified', PPE: 'unverified', RESC: 'unverified', GAS: 'undecided' },
    c2: { ISO: 'unverified', ZERO: 'missing', LOCK: 'missing', COMP: 'unverified', PPE: 'missing', RESC: 'missing', GAS: 'undecided' },
    c3: { ISO: 'unverified', ZERO: 'adverse', LOCK: 'unverified', COMP: 'unverified', PPE: 'missing', RESC: 'missing', GAS: 'undecided' },
    c4: { ISO: 'stale', ZERO: 'stale', LOCK: 'stale', COMP: 'unverified', PPE: 'missing', RESC: 'missing', GAS: 'undecided' },
    c5: { ISO: 'unverified', ZERO: 'unverified', LOCK: 'unverified', COMP: 'unverified', PPE: 'unverified', RESC: 'unverified', GAS: 'na' },
    c6: { ISO: 'revision', ZERO: 'revision', LOCK: 'unverified', COMP: 'revision', PPE: 'missing', RESC: 'missing', GAS: 'undecided' },
    c7: { ISO: 'unverified', ZERO: 'unverified', LOCK: 'missing', COMP: 'unverified', PPE: 'missing', RESC: 'missing', GAS: 'undecided' },
    c8: { ISO: 'unverified', ZERO: 'unverified', LOCK: 'unverified', COMP: 'unverified', PPE: 'missing', RESC: 'missing', GAS: 'undecided' }
  };
  for (const cs of Object.keys(expect)) {
    const per = {};
    for (const role of ROLES) { await open(role, cs); per[role] = await statuses(); }
    const same = ROLES.every((r) => JSON.stringify(per[r]) === JSON.stringify(per.worker));
    check(`[${cs}] Worker/Supervisor/Safety/Admin agree on every requirement status`, same, JSON.stringify(per));
    check(`[${cs}] statuses match the expected scenario`, JSON.stringify(per.worker) === JSON.stringify(expect[cs]), JSON.stringify(per.worker));
  }

  // 3. Worker: records evidence, sees what is missing.
  await open('worker', 'c2');
  check('[worker c2] missing list names the four missing requirements', (await b.eval(() => document.querySelectorAll('[data-need]').length)) === 4);
  await click('[data-req="ZERO"] summary'); await click('[data-act="rec-evidence"][data-req="ZERO"]');
  check('[worker] empty reference is refused with an alert', /Enter a supporting record reference/.test(await text('#live')) && (await statuses()).ZERO === 'missing');
  await click('[data-req="ZERO"] summary'); await setVal('ref-ZERO', 'SYN-TEST-REF-NEW'); await click('[data-act="rec-evidence"][data-req="ZERO"]');
  check('[worker] recorded evidence moves ZERO to awaiting verifier', (await statuses()).ZERO === 'unverified');
  check('[worker] missing list shrinks to three', (await b.eval(() => document.querySelectorAll('[data-need]').length)) === 3);
  check('[worker] log shows a labelled prototype record', /PROTOTYPE/.test(await text('[data-f="log"]')));
  await open('worker', 'c1'); await click('[data-act="report-change"]');
  const st = await statuses();
  check('[worker] reporting a change marks recorded evidence stale (context changed)', st.ISO === 'stale' && st.ZERO === 'stale' && st.GAS === 'undecided', JSON.stringify(st));
  check('[worker] verified decision on stale evidence no longer reads as verified', st.ISO !== 'verified');

  // 4. Supervisor: scope, mixed work, applicability, revision.
  await open('supervisor', 'c2');
  check('[supervisor c2] single work type, no mixed warning', (await b.eval(() => !document.querySelector('[data-f="mixed"]'))));
  await click('[data-task="t1"] [data-wt="HOT"]');
  check('[supervisor] ticking HOT on a task flags mixed work and refers composition to HSE', /Mixed work identified/.test(await text('[data-f="mixed"]')) && /Unset/.test(await text('[data-f="mixed"]')));
  await click('[data-task="t1"] [data-wt="ELEC"]');
  check('[supervisor] cannot remove the last ELEC task type (alert)', /At least one task must remain ELEC/.test(await text('#live')));
  await open('supervisor', 'c7');
  check('[supervisor c7] mixed work identified (ELEC + HOT) and other types are not assessed', /ELEC \+ HOT/.test(await text('[data-f="mixed"]')) && /not assessed/.test(await text('[data-f="mixed"]')));
  await open('supervisor', 'c2');
  await click('[data-req="GAS"] summary'); await b.eval(() => { document.getElementById('appl-GAS').value = 'not_applicable'; }); await click('[data-act="save-appl"][data-req="GAS"]');
  check('[supervisor] not applicable without rationale is refused', /rationale is required/.test(await text('#live')) && (await statuses()).GAS === 'undecided');
  await click('[data-req="GAS"] summary'); await b.eval(() => { document.getElementById('appl-GAS').value = 'not_applicable'; }); await setVal('rat-GAS', 'Synthetic: no enclosed space named'); await click('[data-act="save-appl"][data-req="GAS"]');
  check('[supervisor] not applicable with rationale is recorded as na and shows the rationale', (await statuses()).GAS === 'na' && /no enclosed space named/.test(await text('[data-req="GAS"]')));
  await open('supervisor', 'c1'); await click('[data-act="new-revision"]');
  const rv = await statuses();
  check('[supervisor] permit revision change flags evidence recorded on R1 (not deleted)', rv.ISO === 'revision' && rv.ZERO === 'revision' && /R2/.test(await text('[data-f="permit-rev"]')), JSON.stringify(rv));
  await b.eval(() => { location.hash = '#role=safety&case=c1&lang=en&theme=light'; }); await sleep(150);
  check('[safety] sees the same revision state; earlier decision is labelled as possibly no longer applying', (await statuses()).ISO === 'revision' && /may no longer apply/.test(await text('[data-req="ISO"]')));

  // 5. Safety Officer: decision with and without the placeholder role.
  await open('safety', 'c1');
  await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]');
  check('[safety S-1] verifier decision is recorded in the prototype', (await statuses()).ZERO === 'verified' && /does not authorize any work/.test(await text('#live')));
  await click('[data-req="LOCK"] summary'); await click('[data-act="decide"][data-dec="rejected"][data-req="LOCK"]');
  check('[safety] rejection requires a note', /Add a note/.test(await text('#live')) && (await statuses()).LOCK === 'unverified');
  await open('safety', 'c8');
  check('[safety c8] simulated verifier is S-2 (no placeholder appointment)', (await b.eval(() => document.getElementById('verifier').value)) === 'S2');
  await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]');
  check('[safety S-2] decision refused, status unchanged, nothing recorded as a decision', /Refused/.test(await text('#live')) && (await statuses()).ZERO === 'unverified');
  check('[safety S-2] refused attempt is logged as blocked', (await b.eval(() => !!document.querySelector('[data-f="log"] li[data-kind="blocked"]'))));
  await b.eval(() => { const s = document.getElementById('verifier'); s.value = 'S1'; s.dispatchEvent(new Event('change', { bubbles: true })); });
  await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]');
  check('[safety] switching the simulated verifier to S-1 allows the same decision', (await statuses()).ZERO === 'verified');
  await open('safety', 'c3');
  check('[safety c3] adverse evidence is shown as adverse with no effect decided', /No effect has been decided/.test(await text('[data-req="ZERO"]')));

  // 6. Admin: unset decisions, read-only.
  await open('admin', 'c1');
  const adm = await b.eval(() => ({ inputs: document.querySelectorAll('#view input, #view select, #view textarea').length,
    rows: document.querySelectorAll('[data-topic-row]').length, unset: [...document.querySelectorAll('[data-topic-row] td:nth-child(2)')].map((e) => e.textContent.trim()) }));
  check('[admin] has no input controls (read-only)', adm.inputs === 0, adm.inputs);
  check('[admin] lists the nine HSE decision topics, every value Unset', adm.rows === 9 && adm.unset.every((x) => x === 'Unset'), JSON.stringify(adm));
  const hits = await b.eval(() => Object.fromEntries([...document.querySelectorAll('[data-topic-row]')].map((r) => [r.dataset.topicRow, [...r.querySelectorAll('li[data-case]')].map((l) => l.dataset.case + ':' + l.dataset.reqs)])));
  check('[admin] not-applicable topic points at c5 GAS', hits.na_authority.includes('c5:GAS'), JSON.stringify(hits.na_authority));
  check('[admin] adverse topic points at c3 ZERO', hits.adverse_effect.includes('c3:ZERO'));
  check('[admin] stale topic points at c4', hits.stale_effect.some((x) => x.startsWith('c4:')));
  check('[admin] revision carry-over topic points at c6', hits.revision_carryover.some((x) => x.startsWith('c6:')));
  check('[admin] mixed-work composition topic points at c7', hits.composition.some((x) => x.startsWith('c7:')));
  check('[admin] undecided-applicability topic is populated', hits.undecided_rule.length >= 6);
  await open('safety', 'c8'); await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]');
  await b.eval(() => { document.querySelector('[data-act="role"][data-role="admin"]').click(); });
  const vq = await b.eval(() => [...document.querySelectorAll('[data-topic-row="verifier_qual"] li')].map((l) => l.dataset.case + ':' + l.dataset.reqs));
  check('[admin] verifier-qualification topic reflects the refused S-2 attempt in c8', vq.includes('c8:ZERO'), JSON.stringify(vq));

  // 7. Language, direction, layout, network.
  const dir = {};
  for (const lang of ['en', 'ar']) {
    for (const role of ROLES) {
      await open(role, 'c4', lang);
      dir[lang + role] = await b.eval(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, bodyDir: getComputedStyle(document.body).direction,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        tabs: [...document.querySelectorAll('.px-tab')].map((e) => e.getBoundingClientRect().left),
        arNote: !!document.querySelector('[data-f="ar-unreviewed"]'), banner: document.getElementById('banner').textContent }));
    }
  }
  check('English renders LTR, lang=en, tab order left-to-right', ROLES.every((r) => { const d = dir['en' + r]; return d.dir === 'ltr' && d.lang === 'en' && d.tabs[0] < d.tabs[3]; }));
  check('Arabic renders RTL, lang=ar, tab order right-to-left', ROLES.every((r) => { const d = dir['ar' + r]; return d.dir === 'rtl' && d.bodyDir === 'rtl' && d.lang === 'ar' && d.tabs[0] > d.tabs[3]; }));
  check('Arabic marks its text as unreviewed in every role view', ROLES.every((r) => dir['ar' + r].arNote));
  check('Arabic banner states the prototype is synthetic and authorizes nothing', ROLES.every((r) => /افتراضي/.test(dir['ar' + r].banner) && /لا شيء هنا يجيز/.test(dir['ar' + r].banner)));
  check('no horizontal overflow at 1280px in EN or AR', ROLES.every((r) => !dir['en' + r].overflow && !dir['ar' + r].overflow));
  await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
  const mob = {};
  for (const lang of ['en', 'ar']) for (const role of ROLES) { await open(role, 'c7', lang); mob[lang + role] = await b.eval(() => document.documentElement.scrollWidth > document.documentElement.clientWidth); }
  check('no horizontal overflow at 390px in EN or AR (all roles)', Object.values(mob).every((x) => !x), JSON.stringify(mob));
  await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await open('worker', 'c1', 'en'); await click('[data-act="lang"][data-lang="ar"]');
  check('language switch is in-place and keeps role and scenario', /role=worker/.test(await b.eval(() => location.hash)) && /case=c1/.test(await b.eval(() => location.hash)) && (await b.eval(() => document.documentElement.dir)) === 'rtl');
  await open('worker', 'c1', 'en', 'dark');
  check('dark theme applies', (await b.eval(() => document.documentElement.dataset.theme)) === 'dark');
  const net = await b.eval(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => !n.startsWith(location.origin)));
  check('no request leaves the prototype origin', net.length === 0, net.join(','));
  const storage = await b.eval(() => { try { return localStorage.length + sessionStorage.length + document.cookie.length; } catch (e) { return 0; } });
  check('prototype writes no cookies or browser storage', storage === 0, storage);
  check('no uncaught page errors', b.errors.length === 0, b.errors.join(' | '));

  // 8. Operational isolation: nothing outside the prototype folder is referenced or modified.
  const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8') + fs.readFileSync(path.resolve(__dirname, '../proto.js'), 'utf8');
  check('prototype source has no fetch/XHR/WebSocket/storage/cookie use', !/fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage|document\.cookie|sendBeacon/.test(html));
  check('prototype references no operational route', !/\/api\/|\/worker\/|\/safety\/|\/supervisor\/|\/admin\//.test(html));

  // Screenshots (after logic checks, from fresh fixtures).
  const shots = [
    ['worker', 'c2', 'en'], ['worker', 'c2', 'ar'], ['supervisor', 'c7', 'en'], ['supervisor', 'c7', 'ar'],
    ['safety', 'c3', 'en'], ['safety', 'c3', 'ar'], ['admin', 'c4', 'en'], ['admin', 'c4', 'ar']
  ];
  for (const [role, cs, lang] of shots) { await open(role, cs, lang); await shot(`role-${role}-${cs}-${lang}`); }
  const scen = [['worker', 'c1'], ['worker', 'c2'], ['safety', 'c3'], ['worker', 'c4'], ['supervisor', 'c5'], ['safety', 'c6'], ['supervisor', 'c7'], ['safety', 'c8']];
  for (const [role, cs] of scen) { await open(role, cs, 'en'); await shot(`scenario-${cs}-${role}-en`); }
  await open('safety', 'c8', 'ar'); await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]'); await shot('scenario-c8-safety-blocked-ar');
  await open('safety', 'c8', 'en'); await click('[data-req="ZERO"] summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]'); await shot('scenario-c8-safety-blocked-en');
  await open('worker', 'c7', 'ar'); await shot('mobile-worker-c7-ar-390', 390);
  await open('worker', 'c1', 'en', 'dark'); await shot('theme-dark-worker-c1-en');

  const pass = results.filter((r) => r.ok).length;
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify({ run: new Date().toISOString(), pass, fail: results.length - pass, results }, null, 2));
  console.log(`\n${pass}/${results.length} checks passed`);
  await b.close(); server.close();
  process.exit(pass === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
