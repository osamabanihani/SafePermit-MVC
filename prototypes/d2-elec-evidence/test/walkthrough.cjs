// Review walkthroughs in Arabic RTL. Synthetic, in-memory only. Writes screenshots/walkthrough/*.png and prints the visible text at each step.
const fs = require('node:fs'), path = require('node:path');
const { create } = require('../serve.cjs'); const { launch } = require('../../../tests/helpers/browser.cjs');
const root = path.resolve(__dirname, '../../..'), out = path.resolve(__dirname, '../screenshots/walkthrough');
(async () => {
  const s = create(); await new Promise(r => s.listen(0, '127.0.0.1', r));
  const b = await launch(root, { origin: 'http://127.0.0.1:' + s.address().port });
  await b.command('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const click = sel => b.eval(x => { document.querySelector(x).click(); }, sel);
  const T = (sel) => b.eval(x => (document.querySelector(x) || {}).innerText || '', sel);
  const shot = async (name, sel) => {
    await b.delay(150);
    const r = await b.eval(x => { const e = document.querySelector(x); const a = document.querySelector('.px-live').getBoundingClientRect(), c = e.getBoundingClientRect(); const top = Math.min(a.top, c.top) + scrollY - 12; return { top, bottom: c.bottom + scrollY + 12 }; }, sel);
    const x = await b.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: Math.max(0, r.top - 0), width: 1280, height: r.bottom - r.top, scale: 1 } });
    fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(x.data, 'base64'));
    const full = await b.command('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: 1280, height: await b.eval(() => document.documentElement.scrollHeight), scale: 1 } });
    fs.writeFileSync(path.join(out, name + '-full.png'), Buffer.from(full.data, 'base64'));
  };
  const info = async (label, card) => console.log('\n## ' + label + '\n' + JSON.stringify(await b.eval(c => ({ dir: document.documentElement.dir, lang: document.documentElement.lang, status: document.querySelector(c).dataset.status, pill: document.querySelector(c + ' [data-pill]').innerText, card: document.querySelector(c).innerText, live: document.querySelector('.px-live').innerText, log: [...document.querySelectorAll('[data-f="log"] li')].map(l => l.dataset.kind + ' | ' + l.innerText) }), card), null, 1));
  // Walkthrough 1: Worker, ZERO in c2 (missing)
  await b.goto('/#role=worker&case=c2&lang=ar&theme=light');
  const Z = '[data-req="ZERO"]';
  await info('W1 before: nothing recorded', Z); await shot('w1-1-missing-ar', Z);
  await click(Z + ' summary');
  await b.eval(() => { document.getElementById('ref-ZERO').value = 'SYN-TEST-REF-DEMO'; document.getElementById('note-ZERO').value = 'سجل تجريبي افتراضي'; });
  await click('[data-act="rec-evidence"][data-req="ZERO"]');
  await info('W1 after recording', Z); await shot('w1-2-recorded-ar', Z);
  await b.eval(() => { document.getElementById('chg-event').value = 'substituted'; });
  await click('[data-act="report-change"]');
  await info('W1 after reporting change (stale)', Z); await shot('w1-3-stale-ar', Z);
  // Walkthrough 2: Safety, c8 with S-2
  await b.goto('/#role=safety&case=c8&lang=ar&theme=light');
  console.log('\n## W2 verifier selected: ' + await b.eval(() => document.getElementById('verifier').selectedOptions[0].innerText));
  await info('W2 before attempt', Z); await shot('w2-1-before-ar', Z);
  await click(Z + ' summary'); await click('[data-act="decide"][data-dec="verified"][data-req="ZERO"]');
  await info('W2 after refused attempt', Z); await shot('w2-2-refused-ar', Z);
  const logSel = '[data-f="log"]';
  await shot('w2-3-log-ar', logSel);
  // Admin
  await b.goto('/#role=admin&case=c4&lang=ar&theme=light');
  console.log('\n## Admin topics\n' + await b.eval(() => [...document.querySelectorAll('[data-topic-row]')].map(r => r.querySelector('th').innerText + ' => ' + r.children[1].innerText + ' | hits=' + r.dataset.hits).join('\n')));
  await shot('admin-1-topics-ar', '[data-f="topics"]');
  await b.close(); s.close();
})().catch(e => { console.error(e); process.exit(1); });
