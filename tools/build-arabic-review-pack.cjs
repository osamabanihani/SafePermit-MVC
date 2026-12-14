/* Builds the offline right-to-left Arabic review pack (one self-contained HTML file, no network, no server)
   from report 37 (tables) and report 39 (questions), plus the English source looked up in the locale files.
   Usage: node tools/build-arabic-review-pack.cjs [outFile]
   Default output: docs/qa/a6/arabic-review/SafePermit-Arabic-Review-Pack.html (git-ignored folder). Applies nothing to the application. */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const out = path.resolve(process.argv[2] || path.join(root, 'docs/qa/a6/arabic-review/SafePermit-Arabic-Review-Pack.html'));
const r37 = fs.readFileSync(path.join(root, 'docs/ptw-audit/d3/37-a6-arabic-review-pack.md'), 'utf8').replace(/\r\n/g, '\n');
const loc = l => JSON.parse(fs.readFileSync(path.join(root, 'src/SafePermit.Web/wwwroot/shared/locales', l + '.json'), 'utf8'));
const en = loc('en'), ar = loc('ar');
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');

// markdown tables under a heading line starting with `head`
function table(head) {
  const L = r37.split('\n'); const i = L.findIndex(l => l.startsWith(head)); if (i < 0) throw Error('heading ' + head);
  const rows = []; let started = false;
  for (let k = i + 1; k < L.length; k++) {
    if (L[k].startsWith('|')) { started = true; if (/^\|[\s|:-]+\|$/.test(L[k])) continue; rows.push(L[k].replace(/^\|\s?/, '').replace(/\s?\|$/, '').split(' | ').map(c => c.trim())); }
    else if (started) break; else if (/^#{2,3} /.test(L[k]) && k > i) break;
  }
  return rows.slice(1);
}
// English for an Arabic string: find the locale key whose Arabic is this text
const arToEn = new Map();
for (const [k, v] of Object.entries(ar.strings || {})) if (en.strings[k]) arToEn.set(v, en.strings[k]);
for (const [k, v] of Object.entries(ar.runtime || {})) arToEn.set(v, k);

const items = []; // {id, section, en, current, proposed, previous, note}
// 1.1
for (const [part, e, a] of table('### 1.1')) items.push({ id: 'N-' + (items.length + 1), section: '1.1 Demonstration notice (applied)', where: part, en: e, current: a });
// 1.2
for (const [where, e, a, prev] of table('### 1.2')) items.push({ id: 'B-' + (items.length + 1), section: '1.2 Request-a-demo button (applied)', where, en: e, current: a, previous: prev });
// 1.3
const t13 = table('### 1.3'); let missing = 0;
for (const [n, outcome, a] of t13) {
  const e = arToEn.get(a); if (!e) missing++;
  items.push({ id: 'S-' + n, section: '1.3 Server-mode notices (applied)', where: 'Notice ' + n + ' (' + outcome.replace(/\*\*/g, '') + ')', en: e || '(English source not found in the locale files; see report 33, section 5.3)', current: a });
}
// 2 (D5)
const d5 = table('## 2. D5');
for (const c of d5) {
  const [n, prio, where, e, why, existing, proposed, notes] = c; if (n === '21') continue;
  const applied = /\*\*Applied 2026-11-20/.test(notes);
  // Rows whose existing Arabic sits in the locale file but is NOT what the page shows (page shows English). Row 5 was re-verified in the real Arabic UI on 2026-11-20; rows 16 and 18 follow report 37 / the A5 walkthrough.
  const unusedRows = { 5: 'Verified 2026-11-20 in the Arabic UI: the page displays the English sentence.', 16: 'Per report 37 (A5 walkthrough); not re-checked on 2026-11-20.', 18: 'Per report 37 (A5 walkthrough); not re-checked on 2026-11-20.' };
  const unused = !applied && unusedRows[n] && existing !== '—' ? { text: existing, how: unusedRows[n] } : null;
  items.push({ id: 'D5-' + n, section: '2 English text still shown on Arabic pages: proposals', where: prio + ' · ' + where, en: e, current: existing === '—' || unused ? '(none: the Arabic page displays the English text)' : existing, unused, proposed, currentApplied: proposed, note: notes, why, applied });
}
// rows already applied on 2026-11-20 (report 37, 2.1): the application now shows the "proposed" text, so that is the current Arabic
for (const it of items) if (it.applied) { it.current = it.currentApplied; it.proposed = null; it.why = ''; it.note = 'Applied 2026-11-20 (report 37, section 2.1): the existing Arabic was connected to the page; no new wording. Please confirm it.'; }

const sections = [...new Set(items.map(i => i.section))];
const rowHtml = it => `
<article class="item" data-id="${esc(it.id)}">
  <header><span class="id">${esc(it.id)}</span><span class="where">${md(it.where || '')}</span></header>
  <div class="cols">
    <div class="col en" dir="ltr" lang="en"><h4>English source</h4><p>${esc(it.en)}</p></div>
    <div class="col cur"><h4>Current Arabic</h4><p lang="ar">${it.current.startsWith('(') ? '<span dir="ltr" lang="en">' + esc(it.current) + '</span>' : esc(it.current)}</p>${it.unused ? `<p class="small unused" dir="ltr" lang="en"><strong>Unused translation</strong> in the locale file, <u>not shown on screen</u>: <span lang="ar" dir="rtl" class="arblock">${esc(it.unused.text)}</span>${esc(it.unused.how)}</p>` : ''}${it.previous ? `<p class="small" dir="ltr" lang="en">Previous Arabic: <span lang="ar" dir="rtl">${esc(it.previous)}</span></p>` : ''}</div>
    ${it.proposed !== undefined ? `<div class="col prop"><h4>Proposed Arabic <small>(not applied)</small></h4><p lang="ar">${it.proposed === null ? '<span dir="ltr" lang="en">— no change proposed; the current wording is already in use —</span>' : esc(it.proposed)}</p></div>` : ''}
  </div>
  ${it.note || it.why ? `<p class="small note" dir="ltr" lang="en">${it.why ? 'Why English today: ' + md(it.why) + '. ' : ''}${it.note ? md(it.note) : ''}</p>` : ''}
  <fieldset class="resp"><legend>Reviewer</legend>
    <label><input type="radio" name="v-${esc(it.id)}" value="Accept"> Accept</label>
    <label><input type="radio" name="v-${esc(it.id)}" value="Change"> Suggest a correction</label>
    <label><input type="radio" name="v-${esc(it.id)}" value="Reject"> Reject</label>
    <label class="grow">Corrected Arabic (if you suggest one)<textarea dir="rtl" lang="ar" name="t-${esc(it.id)}" rows="2"></textarea></label>
    <label class="grow">Notes<textarea dir="ltr" name="n-${esc(it.id)}" rows="1"></textarea></label>
  </fieldset>
</article>`;

const questions = [
  ['A', 'Is «تصريح» the right everyday word for "permit" (rather than «ترخيص» or «إذن»)?'],
  ['B', 'Choose one rendering of "Controlled resume" for the whole product: «الاستئناف المنضبط» or «الاستئناف المضبوط». The running pages use المضبوط; the proposals use المنضبط.'],
  ['C', 'Is the tone of the demonstration notice clear that nothing here is a real permit, without sounding alarming? Should the Arabic title match the English word for word ("Not for Real Work Authorization")?'],
  ['D', 'Gender, number and plural agreement in the button, notices and counts (for example the relative times in D5-15).'],
  ['E', 'Western digits (0–9) or Arabic-Indic digits: which do the intended users expect?'],
  ['F', 'Mixed Arabic and English words (PTW, QR, SIMOPS, IoT, HSE, permit numbers): do they read in the right order and stay legible?'],
  ['G', 'The copy aims at Modern Standard Arabic. Flag anything that reads as dialect or as machine translation.'],
  ['H', 'D5-18: the existing Arabic for the "Plans" label is «الاشتراك» ("Subscription"); the proposal is «الخطط». Which do you prefer?'],
  ['I', 'Should the P3 proposals (cosmetic, or heard only with a screen reader) be applied or left?']
];

const html = `<!doctype html>
<html lang="en" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SafePermit — Arabic review pack</title>
<style>
:root{--bg:#fff;--fg:#1a1d21;--mut:#5a6270;--line:#d5d9e0;--card:#f6f8fa;--acc:#1f5fbf;--warn:#8a5a00}
@media (prefers-color-scheme:dark){:root{--bg:#14171b;--fg:#e8eaed;--mut:#a0a7b3;--line:#333a44;--card:#1d2127;--acc:#7fb1ff;--warn:#e0b050}}
*{box-sizing:border-box}body{margin:0 auto;max-width:1100px;padding:16px;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,"Segoe UI",Tahoma,sans-serif}
h1{font-size:1.5rem}h2{font-size:1.25rem;margin-top:2rem;border-block-end:1px solid var(--line);padding-block-end:.3rem}h4{margin:0 0 .25rem;font-size:.8rem;color:var(--mut);text-transform:uppercase;letter-spacing:.03em}
.banner{background:var(--card);border:1px solid var(--line);border-inline-start:4px solid var(--warn);padding:10px 14px;border-radius:6px}
.item{border:1px solid var(--line);border-radius:8px;padding:12px;margin:14px 0;background:var(--card);break-inside:avoid}
.item header{display:flex;gap:10px;align-items:baseline;margin-block-end:8px;flex-wrap:wrap}.id{font-weight:700;color:var(--acc);font-family:ui-monospace,Consolas,monospace}.where{color:var(--mut);font-size:.9rem}
.cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px}.col{background:var(--bg);border:1px solid var(--line);border-radius:6px;padding:8px 10px}.col p{margin:0}
.col.en{text-align:left}.prop{border-color:var(--acc)}[lang=ar]{font-size:1.1rem}
.small{font-size:.85rem;color:var(--mut)}.arblock{display:block;margin:2px 0}.unused{border-top:1px dashed var(--line);margin-top:6px;padding-top:6px}.note{margin:.5rem 0 0}
.resp{margin-block-start:10px;border:1px dashed var(--line);border-radius:6px;display:flex;flex-wrap:wrap;gap:6px 16px;align-items:flex-start}.resp legend{font-size:.8rem;color:var(--mut);padding:0 6px}
.resp label{display:flex;gap:4px;align-items:center}.resp label.grow{flex:1 1 100%;flex-direction:column;align-items:stretch;font-size:.85rem;color:var(--mut)}
textarea,input[type=text]{width:100%;font:inherit;padding:6px;border:1px solid var(--line);border-radius:4px;background:var(--bg);color:var(--fg)}
code{background:var(--bg);padding:0 4px;border-radius:3px;font-size:.85em}.q{margin:.6rem 0}.q .id{margin-inline-end:6px}
.who{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px}.who label{display:flex;flex-direction:column;font-size:.85rem;color:var(--mut)}
button{font:inherit;padding:8px 16px;border-radius:6px;border:1px solid var(--acc);background:var(--acc);color:#fff;cursor:pointer}@media (prefers-color-scheme:dark){button{color:#0c1118}}
.bar{position:sticky;top:0;background:var(--bg);padding:8px 0;border-block-end:1px solid var(--line);z-index:2;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.bar span{color:var(--mut);font-size:.9rem}
@media print{.bar,button{display:none}.item{border-color:#999}}
</style></head><body>
<h1>SafePermit — Arabic review pack <span dir="ltr" class="small">(release A demonstration)</span></h1>
<div class="banner" dir="ltr" lang="en"><strong>Status: not reviewed.</strong> Every Arabic text here was written or chosen by Claude (an AI model) or by the demo owner. Nothing proposed in this pack has been applied to the application. Your answers are the only thing that may change the Arabic. Built from reports 37 and 39 on 2026-11-20. Synthetic demonstration data only.</div>

<section dir="ltr" lang="en"><h2>How to review</h2>
<p>SafePermit is a permit-to-work application used by site workers, supervisors, safety officers and administrators. The Arabic is shown right-to-left. A wrong word on a safety page matters more than on a marketing page.</p>
<ol><li>For each item choose <strong>Accept</strong>, <strong>Suggest a correction</strong> (type the corrected Arabic) or <strong>Reject</strong>. “Current” is what the demonstration shows now; “Proposed” is a suggestion that is <em>not</em> in the product yet.</li>
<li>Answer the questions below and fill in your details.</li>
<li>Press <strong>Download my answers</strong> (a text file is saved on your computer) or print this page to PDF, and send it back. Nothing is sent from this page; it works offline and stores nothing.</li></ol></section>

<div class="bar" dir="ltr"><button id="dl" type="button">Download my answers</button><button id="pr" type="button">Print</button><span id="count"></span></div>

<section dir="ltr" lang="en"><h2>Reviewer</h2><div class="who">
<label>Name or role<input type="text" id="r-name"></label><label>Date<input type="text" id="r-date"></label>
<label>Fluency (native / professional / other)<input type="text" id="r-flu"></label><label>Did you see the pages in context in a browser? (yes / no)<input type="text" id="r-ctx"></label></div></section>

<section dir="ltr" lang="en"><h2>Questions</h2>
${questions.map(([k, q]) => `<div class="q"><span class="id">${k}.</span>${esc(q).replace(/«([^»]+)»/g, '<bdi dir="rtl" lang="ar">«$1»</bdi>').replace(/(المضبوط|المنضبط)(?=[;.])/g, '<bdi dir="rtl" lang="ar">$1</bdi>')}<textarea name="q-${k}" rows="2" dir="auto"></textarea></div>`).join('\n')}
</section>

${sections.map(s => `<section><h2 dir="ltr" lang="en">${esc(s)}</h2>${items.filter(i => i.section === s).map(rowHtml).join('')}</section>`).join('\n')}

<section dir="ltr" lang="en"><h2>Anything else</h2><textarea name="q-extra" rows="4" dir="auto"></textarea>
<p class="small">Not listed here: names, permit numbers, site and area names and sample-record text (they are data entered in English), and a few English-only error messages that did not appear in the walkthrough (report 37, note E).</p></section>

<script>
(function(){
  var items=${JSON.stringify(items.map(i => ({ id: i.id, en: i.en, current: i.current, proposed: i.proposed === undefined ? null : i.proposed, unused: i.unused ? i.unused.text : null })))};
  var qs=${JSON.stringify(questions)};
  function val(n){var e=document.querySelector('[name="'+n+'"]');return e?e.value.trim():''}
  function pick(n){var e=document.querySelector('input[name="'+n+'"]:checked');return e?e.value:''}
  function upd(){var d=0;items.forEach(function(i){if(pick('v-'+i.id))d++});document.getElementById('count').textContent=d+' of '+items.length+' items marked'}
  document.addEventListener('change',upd);upd();
  document.getElementById('pr').onclick=function(){window.print()};
  document.getElementById('dl').onclick=function(){
    var o=['SafePermit Arabic review: reviewer answers','Name or role: '+document.getElementById('r-name').value,'Date: '+document.getElementById('r-date').value,'Fluency: '+document.getElementById('r-flu').value,'Saw pages in context: '+document.getElementById('r-ctx').value,'',' QUESTIONS'];
    qs.forEach(function(q){o.push(q[0]+'. '+q[1]);o.push('   Answer: '+val('q-'+q[0]))});
    o.push('','ITEMS');
    items.forEach(function(i){var v=pick('v-'+i.id);if(!v&&!val('t-'+i.id)&&!val('n-'+i.id))return;
      o.push('['+i.id+'] '+v);o.push('   English: '+i.en);o.push('   Current Arabic: '+i.current);if(i.unused)o.push('   Unused locale Arabic (not on screen): '+i.unused);if(i.proposed)o.push('   Proposed Arabic: '+i.proposed);
      if(val('t-'+i.id))o.push('   Reviewer Arabic: '+val('t-'+i.id));if(val('n-'+i.id))o.push('   Notes: '+val('n-'+i.id))});
    o.push('','Anything else: '+val('q-extra'));
    var b=new Blob(['\\ufeff'+o.join('\\r\\n')],{type:'text/plain;charset=utf-8'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='SafePermit-Arabic-review-answers.txt';document.body.appendChild(a);a.click();a.remove()};
})();
</script></body></html>`;
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, html, 'utf8');
console.log(JSON.stringify({ out, items: items.length, bySection: Object.fromEntries(sections.map(s => [s, items.filter(i => i.section === s).length])), englishNotFound: missing, bytes: html.length }));
