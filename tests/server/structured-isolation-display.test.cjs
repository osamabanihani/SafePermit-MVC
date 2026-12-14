/* M3-b1 display remediation: stored values stay as written in every language, dialog messages stay perceivable beside the Record action, and the role wording says where it comes from.
   Real host (feature switched on), real browser with emulated viewports, throwaway SQL database. Arabic text here is unreviewed. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const on = { Safety__StructuredIsolation__Enabled: 'true' };
// Typed values that are also words in the page translator's dictionary.
const WORDS = { label: 'Approved', equipmentReference: 'Pending', locationText: 'Closed', energyType: 'Electrical', energyDescription: 'Closed', isolationMethod: 'Active', requiredState: 'Verified', lockTagReference: 'Rejected' };
const STORED = ['Approved', 'Pending', 'Closed', 'Electrical', 'Closed', 'Active', 'Verified', 'Rejected'];
const NOTE = 'Approved';

async function setup(ui) {
  const { sessions } = ui;
  const made = await ui.permit('APPROVED'); const id = made.permit.id, number = made.permit.permitNumber;
  const type = (await sessions.admin.get('/api/permit-types')).find(x => x.id === made.permit.permitTypeId);
  await sessions.admin.call('PUT', '/api/permit-types/' + type.id, { ...type, requiresIsolation: true });
  const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'Display pump isolation', location: 'Pump room 4', energyAndControlDetails: 'Electrical supply locked at panel 4 (synthetic test text)' });
  const api = `/api/safety/isolations/${iso.id}`;
  const read = () => sessions.safety.get(api + '/structured');
  const draft = await sessions.safety.call('POST', api + '/plan/drafts', { basedOnRevision: null });
  const saved = await sessions.safety.call('PUT', `${api}/plan/drafts/${draft.id}`, { expectedVersion: draft.version, points: [WORDS, { ...WORDS, label: 'Second point' }] });
  await sessions.safety.call('POST', `${api}/plan/drafts/${draft.id}/record`, { expectedVersion: saved.version, recordNote: NOTE });
  return { number, api, read };
}

function helpers(ui) {
  const { b, people, delay } = ui;
  const settled = async () => {
    await b.until(() => document.getElementById('safetyEvidenceBody') && !document.getElementById('safetyEvidenceBody').hidden, 'current evidence');
    await b.eval(() => { document.querySelector('[data-evidence-kind="isolations"]').open = true; });
    await b.until(() => { const p = document.querySelector('.sp-plan'); return p && p.getAttribute('aria-busy') !== 'true' && !!p.querySelector('.sp-plan__points'); }, 'plan block read');
    await delay(700); // the page translator runs after the DOM changes
  };
  return {
    settled,
    async open(role, number) { await b.signIn(people[role]); await b.goto('/' + role + '/permit-details/?id=' + number); await settled(); },
    async language(code) { await ui.language(code); await delay(300); await settled(); },
    size: async (width, height) => { await b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 768 }); await delay(250); },
    shown: () => b.eval(() => { const p = document.querySelector('.sp-plan'); return { values: [...p.querySelector('.sp-plan__points li').querySelectorAll('dd')].map(n => n.textContent), labels: [...p.querySelector('.sp-plan__points li').querySelectorAll('dt')].map(n => n.textContent), text: p.innerText.replace(/\s+/g, ' ') }; }),
  };
}

test('M3-b1 display: stored plan values stay as written; the role wording states its provenance (EN/AR, live switch, reopen)', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5410, env: on });
  const { b, people } = ui;
  const h = helpers(ui);
  try {
    const { number } = await setup(ui);
    for (const role of ['worker', 'safety']) {
      await t.test(role + ': stored values and note are identical in English, after switching live to Arabic and back, and after reopening', async () => {
        await h.open(role, number); await ui.desktop();
        for (const [step, action] of [['english', () => h.language('en')], ['live arabic', () => h.language('ar')], ['live english', () => h.language('en')], ['live arabic again', () => h.language('ar')], ['reopened in arabic', async () => { await b.goto('/' + role + '/permit-details/?id=' + number); await h.settled(); }]]) {
          await action();
          const seen = await h.shown(); const arabic = step.includes('arabic');
          assert.deepEqual(seen.values, STORED, step);
          assert.ok(seen.text.includes((arabic ? 'ملاحظة التسجيل: ' : 'Record note: ') + NOTE), step + ': note ' + seen.text);
          assert.equal(seen.labels[0], arabic ? 'اسم النقطة' : 'Point name', step + ': interface labels are still translated');
        }
        await h.language('en');
      });
    }
    await t.test('the role is shown as the recording rule, localized, never as a stored fact; the name is labelled as the current account name', async () => {
      for (const role of ['worker', 'safety']) {
        await h.open(role, number);
        await h.language('en'); let text = (await h.shown()).text;
        assert.match(text, /Recording requires the Safety Officer role/, role);
        assert.match(text, /The role is not stored with this revision/, role);
        assert.doesNotMatch(text, /Recorded by: Safety Officer/, role);
        assert.equal(text.includes('Recorder (current account name): ' + people.safety.name), role === 'safety', role);
        assert.equal(text.includes(people.safety.name), role === 'safety', role);
        await h.language('ar'); text = (await h.shown()).text;
        assert.match(text, /يتطلب التسجيل دور مسؤول السلامة/, role);
        assert.match(text, /لا يُحفظ الدور مع هذه النسخة/, role);
        assert.doesNotMatch(text, /Safety Officer/, role);
        assert.equal(text.includes('المسجِّل (اسم الحساب الحالي): ' + people.safety.name), role === 'safety', role);
        await h.language('en');
      }
    });
    assert.deepEqual(b.errors, []); await ui.expectNoCspViolation('structured plan display');
  } finally { await ui.stop(); }
});

test('M3-b1 display: conflict feedback and the not-approval disclosure are on screen beside the Record action (desktop and phones, EN/AR, light/dark, keyboard)', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5411, env: on });
  const { b, sessions, delay } = ui;
  const h = helpers(ui);
  const NOT_APPROVAL = { en: 'does not approve it', ar: 'لا يعتمدها' };
  const STALE = { en: 'changed while you were editing', ar: 'تغيّرت هذه المسودة' };
  const ALREADY = { en: 'already recorded', ar: 'سُجّلت هذه المسودة من قبل' };
  const L = { en: { start: 'Start from revision 1', record: 'Record revision', yes: 'Record', keep: 'Keep editing', save: 'Save draft', current: 'Show current version' }, ar: { start: 'ابدأ من النسخة 1', record: 'تسجيل نسخة', yes: 'تسجيل', keep: 'متابعة التحرير', save: 'حفظ المسودة', current: 'عرض النسخة الحالية' } };
  /** Is the message fully on screen and uncovered while the named button is on screen and uncovered? The button is scrolled into view first, as a person reaching for it would. */
  const together = (button, message) => b.eval(a => {
    const dialog = document.querySelector('.sp-plan__dialog');
    const uncovered = n => { const r = n.getBoundingClientRect(); if (!r.width || !r.height || r.top < -0.5 || r.bottom > innerHeight + 0.5 || r.left < -0.5 || r.right > innerWidth + 0.5) return false; return [[r.left + 3, r.top + 3], [r.right - 3, r.bottom - 3], [r.left + r.width / 2, r.top + r.height / 2]].every(([x, y]) => { const hit = document.elementFromPoint(x, y); return !!hit && (hit === n || n.contains(hit)); }); };
    const target = [...dialog.querySelectorAll('button')].find(n => n.textContent.trim() === a.button);
    if (!target) return { button: 'missing' };
    target.scrollIntoView({ block: 'nearest' });
    const messages = [...dialog.querySelectorAll('p')].filter(n => !n.hidden && n.textContent.includes(a.message));
    return { button: uncovered(target), message: messages.some(uncovered), found: messages.length };
  }, { button, message });
  /** What is on screen right now, without scrolling anything. */
  const onScreen = message => b.eval(m => [...document.querySelectorAll('.sp-plan__dialog p')].some(n => { if (n.hidden || !n.textContent.includes(m)) return false; const r = n.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return r.top >= -0.5 && r.bottom <= innerHeight + 0.5 && !!hit && (hit === n || n.contains(hit)); }), message);
  const press = text => b.eval(x => { const n = [...document.querySelectorAll('.sp-plan__dialog button')].find(y => y.textContent.trim() === x && !y.disabled); if (!n) throw Error('no button ' + x); n.scrollIntoView({ block: 'nearest' }); n.focus(); n.click(); return true; }, text);
  const key = async (name, code) => { const base = { key: name, code: name, windowsVirtualKeyCode: code }; await b.command('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(name === 'Enter' ? { text: '\r' } : {}) }); await b.command('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await delay(150); };
  const field = selector => b.eval(s => document.querySelector(s).value, selector);
  const type = (selector, value) => b.eval(a => { const n = document.querySelector(a.s); n.value = a.v; n.dispatchEvent(new Event('input', { bubbles: true })); return true; }, { s: selector, v: value });
  const bannerHas = m => b.until(x => document.querySelector('.sp-plan__banner')?.textContent.includes(x), 'banner ' + m, m);
  try {
    const { number, api, read } = await setup(ui);
    const dropDraft = async () => { const d = (await read()).draft; if (d) await sessions.safety.call('DELETE', `${api}/plan/drafts/${d.id}?expectedVersion=${d.version}`); };
    const touchElsewhere = async () => { const d = (await read()).draft; return sessions.safety.call('PUT', `${api}/plan/drafts/${d.id}`, { expectedVersion: d.version, points: [WORDS, { ...WORDS, label: 'Changed elsewhere' }] }); };
    for (const [width, height, lang, theme] of [[1440, 800, 'en', 'light'], [1440, 800, 'ar', 'dark'], [390, 740, 'en', 'dark'], [390, 740, 'ar', 'light'], [320, 568, 'en', 'light'], [320, 568, 'ar', 'dark'], [740, 360, 'en', 'light']]) {
      await t.test(`${width}x${height} ${lang} ${theme}`, async () => {
        await dropDraft(); const w = L[lang]; const base = (await read()).revisions.length;
        await h.open('safety', number); await h.size(width, height); await h.language(lang); await ui.theme(theme);
        await b.eval(() => { const n = document.querySelector('.sp-plan button'); n.focus(); n.click(); });
        await b.until(x => [...document.querySelectorAll('.sp-plan__dialog button')].some(n => n.textContent.trim() === x), 'start button', w.start);
        await press(w.start); await b.until(() => !!document.querySelector('[data-field="recordNote"]'), 'editor'); await delay(300);
        assert.deepEqual([await field('[data-field="points[0].label"]'), await field('[data-field="points[0].requiredState"]')], ['Approved', 'Verified'], 'editor inputs hold the stored words after reopening');

        // pressing Record revision from the bottom of the form: the confirmation must be on screen without hunting for it
        await press(w.record); await bannerHas(NOT_APPROVAL[lang]); await delay(200);
        assert.equal(await onScreen(NOT_APPROVAL[lang]), true, 'confirmation on screen where Record is offered');
        await press(w.keep); await b.until(x => [...document.querySelectorAll('.sp-plan__dialog button')].some(n => n.textContent.trim() === x), 'editor again', w.save); await delay(200);

        assert.deepEqual(await together(w.record, NOT_APPROVAL[lang]), { button: true, message: true, found: 1 }, 'disclosure beside Record revision before it is pressed');

        // keyboard: tabbing from the title reaches every control without anything covering the focused one; on Record revision the disclosure is on screen
        await b.eval(() => document.querySelector('.sp-plan__title').focus());
        let reached = false;
        for (let i = 0; i < 60 && !reached; i++) {
          await key('Tab', 9);
          const at = await b.eval(() => { const n = document.activeElement, r = n.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { inside: !!n.closest('.sp-plan__dialog'), uncovered: !!hit && (hit === n || n.contains(hit)), text: n.textContent.trim() || n.id }; });
          assert.deepEqual([at.inside, at.uncovered], [true, true], 'tab stop ' + at.text);
          reached = at.text === w.record;
        }
        assert.equal(reached, true, 'Record revision reached by keyboard');
        assert.equal(await onScreen(NOT_APPROVAL[lang]), true, 'disclosure on screen while Record revision has keyboard focus');

        // keyboard: Enter on Record revision asks for confirmation, focus lands on the harmless choice, nothing is recorded
        await b.eval(x => [...document.querySelectorAll('.sp-plan__dialog button')].find(n => n.textContent.trim() === x).focus(), w.record);
        await key('Enter', 13); await bannerHas(NOT_APPROVAL[lang]); await delay(200);
        assert.equal(await b.eval(() => document.activeElement.textContent.trim()), w.keep, 'focus on Keep editing');
        assert.equal(await onScreen(NOT_APPROVAL[lang]), true, 'confirmation on screen without further scrolling');
        assert.deepEqual(await together(w.yes, NOT_APPROVAL[lang]), { button: true, message: true, found: 1 }, 'confirmation beside Record');
        await key('Enter', 13); await b.until(x => [...document.querySelectorAll('.sp-plan__dialog button')].some(n => n.textContent.trim() === x), 'back in the editor', w.save);
        assert.equal((await read()).revisions.length, base, 'nothing recorded from the keyboard');

        // conflict on save: feedback on screen, note and entries kept, nothing resent
        await type('[data-field="recordNote"]', 'Keep this note'); await type('[data-field="points[1].label"]', 'My unsaved change');
        const moved = await touchElsewhere();
        await press(w.save); await bannerHas(STALE[lang]); await delay(300);
        assert.equal(await onScreen(STALE[lang]), true, 'conflict on screen without further scrolling');
        assert.equal(await b.eval(() => document.activeElement === document.querySelector('.sp-plan__banner')), true, 'keyboard focus moved to the conflict message');
        assert.deepEqual(await together(w.record, STALE[lang]), { button: true, message: true, found: 1 });
        assert.deepEqual(await together(w.record, NOT_APPROVAL[lang]), { button: true, message: true, found: 1 }, 'disclosure stays with Record revision during a conflict');
        assert.deepEqual([await field('[data-field="recordNote"]'), await field('[data-field="points[1].label"]')], ['Keep this note', 'My unsaved change']);

        // conflict on record
        await press(w.record); await bannerHas(NOT_APPROVAL[lang]); await press(w.yes); await bannerHas(STALE[lang]); await delay(800);
        const after = await read();
        assert.deepEqual([after.revisions.length, after.draft.version], [base, moved.version], 'no automatic resubmission: nothing recorded or overwritten');
        assert.deepEqual(await together(w.yes, STALE[lang]), { button: true, message: true, found: 1 });
        assert.deepEqual(await together(w.yes, NOT_APPROVAL[lang]), { button: true, message: true, found: 1 }, 'disclosure stays with Record after a refused record');
        assert.equal(await field('[data-field="recordNote"]'), 'Keep this note');

        // choosing the current version keeps the note
        await press(w.current); await delay(300);
        assert.deepEqual([await field('[data-field="recordNote"]'), await field('[data-field="points[1].label"]')], ['Keep this note', 'Changed elsewhere']);

        // the draft was recorded elsewhere: the message stays, entries and note stay, nothing is reloaded or resent on its own
        await press(w.record); await bannerHas(NOT_APPROVAL[lang]);
        const mine = (await read()).draft;
        // Recorded by "another session" on a copy of the plan, so the shared revision count is checked relative to this point.
        const elsewhere = await sessions.safety.call('POST', `${api}/plan/drafts/${mine.id}/record`, { expectedVersion: mine.version, recordNote: 'recorded elsewhere' });
        await press(w.yes); await bannerHas(ALREADY[lang]); await delay(900);
        assert.equal(await onScreen(ALREADY[lang]), true, 'already-recorded message stays on screen');
        assert.equal(await field('[data-field="recordNote"]'), 'Keep this note');
        assert.equal(await b.eval(x => [...document.querySelectorAll('.sp-plan__dialog button')].some(n => [x.record, x.yes, x.save].includes(n.textContent.trim())), w), false, 'no action that would resubmit this draft');
        assert.equal((await read()).revisions.length, elsewhere.revisionNumber, 'exactly the one revision recorded elsewhere');
        await ui.theme('light'); await ui.language('en'); await ui.desktop();
      });
      // each pass leaves one more revision; the next pass starts from the latest
      L.en.start = 'Start from revision ' + (await read()).currentRevision.revisionNumber; L.ar.start = 'ابدأ من النسخة ' + (await read()).currentRevision.revisionNumber;
    }
    await ui.expectNoCspViolation('structured plan dialog display');
  } finally { await ui.stop(); }
});
