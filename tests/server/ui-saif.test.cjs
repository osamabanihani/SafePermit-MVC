/* Saif, the assistant as a voice secretary: greets after signing in, holds a conversation, opens pages, and saves only after "confirm".
   Real host, real browser and the real sign-in form. The browser's speech engines are stand-ins installed before any page script: nothing is
   recorded, spoken or sent anywhere, and no model is running. Real microphones and dialects are not covered here.
   Run: Configuration=Release node --test tests/server/ui-saif.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const out = path.join(__dirname, '..', '..', 'docs', 'qa', 'saif');

const SPEECH = `
  window.__spoken = []; window.__listening = null; window.__opened = 0;
  const voices = [{ name: 'Local EN', lang: 'en-US', localService: true }, { name: 'Local AR', lang: 'ar-EG', localService: true }, { name: 'Microsoft Naayf', lang: 'ar-SA', localService: true }];
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: () => voices, addEventListener: () => {}, get speaking() { return !!window.__last; },
    speak: u => {
      if (sessionStorage.getItem('test:blocked') === '1') { setTimeout(() => u.onerror({ error: 'not-allowed' }), 0); return; }
      window.__spoken.push({ text: u.text, voice: u.voice.name, done: () => { if (window.__last === u) window.__last = null; u.onend({}); } }); window.__last = u; },
    cancel: () => { const u = window.__last; window.__last = null; if (u) setTimeout(() => u.onerror({ error: 'canceled' }), 0); } } });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  window.SpeechRecognition = function () {
    this.start = () => { window.__opened++; window.__listening = this; };
    this.stop = this.abort = () => { if (window.__listening === this) window.__listening = null; if (this.onend) this.onend(); };
  };
  window.__hear = words => { const r = window.__listening; r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal: true })] }); r.stop(); };
  // While he waits for his name the recognizer goes on after each sentence. Several guesses may come for one sentence.
  window.__near = (...guesses) => { const r = window.__listening; r.onresult({ resultIndex: 0, results: [Object.assign(guesses.map(g => ({ transcript: g })), { isFinal: true })] }); };
  window.__fail = error => { const r = window.__listening; r.onerror({ error }); r.stop(); };
`;

test('Saif greets, talks and saves only after "confirm"', { timeout: 900000 }, async t => {
  fs.mkdirSync(out, { recursive: true });
  const ui = await serverUi({ port: 5449, env: { Assistant__Enabled: 'true', Assistant__VoiceInput: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1', Assistant__RequestsPerMinute: '200' } });
  const { b, people } = ui;
  const admin = ui.sessions.admin;
  const shot = async name => { await new Promise(done => setTimeout(done, 400)); const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
  const greeted = () => b.until(() => !!document.querySelector('.sp-assistant-greet p')?.textContent, 'greeting');
  const listening = what => b.until(() => !!window.__listening, 'listening ' + (what || ''));
  // What he says next, once he has begun to speak; the microphone must be closed at that moment.
  const hear = async words => {
    await listening('for: ' + words);
    const before = await b.eval(() => window.__spoken.length);
    await b.eval(w => window.__hear(w), words);
    await b.until(n => window.__spoken.length > n, 'reply to: ' + words, before);
    assert.equal(await b.eval(() => window.__listening), null, 'he does not listen to himself');
    return b.eval(() => window.__spoken.at(-1).text);
  };
  const finish = () => b.eval(() => window.__spoken.at(-1).done());
  const talk = async () => {
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
    await b.eval(() => { if (!document.querySelector('.sp-assistant').open) document.querySelector('.sp-assistant-open').click(); });
    await b.until(() => !document.querySelector('.sp-assistant__mic').hidden, 'microphone');
    await b.eval(() => document.querySelector('.sp-assistant__mic').click());
    await listening();
  };
  const pressed = () => b.eval(() => document.querySelector('.sp-assistant__mic').getAttribute('aria-pressed'));
  const sites = async code => (await admin.get('/api/sites')).filter(s => s.code === code).length;
  try {
    await ui.desktop();
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: SPEECH });

    await t.test('he greets once after each sign-in, by name, and takes no focus', async () => {
      await b.signIn(people.admin);
      await greeted();
      await b.until(() => window.__spoken.length === 1, 'the greeting is spoken');
      const seen = await b.eval(() => ({ text: document.querySelector('.sp-assistant-greet p').textContent, said: window.__spoken[0].text, inside: document.querySelector('.sp-assistant-greet').contains(document.activeElement), modal: !!document.querySelector('dialog[open]'), mic: window.__opened }));
      assert.match(seen.text, /^Welcome, .+! I'm Saif\. /); assert.equal(seen.said, seen.text);
      assert.deepEqual([seen.inside, seen.modal, seen.mic], [false, false, 0]);
      await shot('greeting-en');
      await b.goto('/admin/dashboard/');
      await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
      await new Promise(done => setTimeout(done, 1200));
      assert.equal(await b.eval(() => !!document.querySelector('.sp-assistant-greet')), false, 'not on every page');
      await b.signOut(); await b.signIn(people.admin); await greeted();
      await ui.expectNoCspViolation('greeting');
    });

    await t.test('a muted greeting stays muted; a blocked one is said at the first press', async () => {
      await b.eval(() => document.querySelector('.sp-assistant-greet__mute').click());
      await b.signOut(); await b.signIn(people.admin); await greeted();
      await new Promise(done => setTimeout(done, 300));
      assert.equal(await b.eval(() => window.__spoken.length), 0);
      await b.eval(() => { document.querySelector('.sp-assistant-greet__mute').click(); sessionStorage.setItem('test:blocked', '1'); });
      await b.signOut(); await b.signIn(people.admin); await greeted();
      await new Promise(done => setTimeout(done, 300));
      assert.equal(await b.eval(() => window.__spoken.length), 0);
      await b.eval(() => { sessionStorage.removeItem('test:blocked'); document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); });
      await b.until(() => window.__spoken.length === 1, 'said at the first press');
      await b.eval(() => document.querySelector('.sp-assistant-greet__close').click());
      assert.equal(await b.eval(() => !!document.querySelector('.sp-assistant-greet')), false);
    });

    await t.test('he listens, answers aloud and listens again', async () => {
      await talk();
      await shot('listening-en');
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__voice-note').textContent), /Listening.*Google or Microsoft/);
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__voice-note').getBoundingClientRect().height <= 1), true, 'the state is for screen readers; no line under the box');
      assert.match(await hear('Saif'), /I'm here/);
      await finish();
      assert.match(await hear('Saif, which permits are stopped?'), /stopped/i);
      await finish();
      assert.match(await hear('Saif, what is new?'), /^Latest news/);
      await finish(); await listening('again');
      assert.equal(await pressed(), 'true');
    });

    await t.test('a site is added only after "confirm", said about the card he has just read', async () => {
      const details = await hear('add a site called Quay One with code QUAY');
      assert.match(details, /Quay One/); assert.match(details, /QUAY/); assert.match(details, /Say "confirm"/);
      await finish();
      await hear('yes'); await finish();                                      // not the word, and a new question: the card is no longer waiting
      assert.match(await hear('confirm'), /nothing to confirm/i); await finish();
      assert.equal(await sites('QUAY'), 0);

      await hear('add a site called Quay One with code QUAY'); await finish();
      await b.eval(() => { const i = [...document.querySelectorAll('.sp-assistant__action input[name=name]')].pop(); i.value = 'Changed'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      assert.match(await hear('confirm'), /nothing to confirm/i, 'changed after it was read'); await finish();

      await hear('add a site called Quay One with code QUAY'); await finish();
      assert.match(await hear('cancel'), /Nothing was added/); await finish();
      assert.match(await hear('confirm'), /nothing to confirm/i); await finish();
      assert.equal(await sites('QUAY'), 0);

      await hear('add a site called Quay One with code QUAY'); await finish();
      assert.match(await hear('Confirm, Saif.'), /^Added/); await finish();
      assert.match(await hear('confirm'), /nothing to confirm/i, 'once'); await finish();
      assert.equal(await sites('QUAY'), 1);
    });

    await t.test('an incomplete card and a decision cannot be confirmed by voice', async () => {
      assert.match(await hear('add a site called Yard Nine'), /What is its code/); await finish();
      assert.match(await hear('confirm'), /did not get that.*What is its code/i); await finish();
      assert.match(await hear('cancel'), /Nothing was added/); await finish();
      const decision = await hear('close the permit'); await finish();
      assert.doesNotMatch(decision, /Say "confirm"/);
      assert.match(await hear('confirm'), /nothing to confirm/i); await finish();
      assert.equal((await admin.get('/api/sites')).some(s => s.name === 'Yard Nine'), false);
    });

    await t.test('he asks for what is missing, one thing at a time, and a taken code can be said again', async () => {
      assert.match(await hear('add a new site'), /What is the site called/); await finish();
      assert.match(await hear('West Dock.'), /What is its code/); await finish();
      const all = await hear('W D 1');
      assert.match(all, /Name: West Dock, Code: WD1\. Say "confirm"/); await finish();
      assert.equal(await sites('WD1'), 0, 'answering a question saves nothing');
      assert.match(await hear('confirm'), /^Added/); await finish();
      assert.equal(await sites('WD1'), 1);

      await hear('add a site called East Dock with code WD1'); await finish();
      assert.match(await hear('confirm'), /already uses this code.*What is its code/i); await finish();
      assert.match(await hear('confirm'), /What is its code/, 'the refused code is not sent again'); await finish();
      assert.match(await hear('W D 2'), /Code: WD2\. Say "confirm"/); await finish();
      assert.match(await hear('confirm'), /^Added/); await finish();
      assert.deepEqual([await sites('WD1'), await sites('WD2')], [1, 1]);

      assert.match(await hear('add an area called Tank Row with code TROW'), /Which site is it in.*North Plant/); await finish();
      assert.match(await hear('nowhere'), /did not get that/); await finish();
      assert.match(await hear('North Plant'), /Tank Row.*TROW.*Say "confirm"/); await finish();
      assert.match(await hear('confirm'), /^Added/); await finish();
      assert.equal((await admin.get('/api/sites')).find(s => s.code === 'NORTH').areas.some(a => a.code === 'TROW'), true);

      await hear('add a new site'); await finish();
      assert.match(await hear('Saif, which permits are stopped?'), /stopped/i, 'called by name, it is a new question and not the name of the site'); await finish();
      assert.match(await hear('confirm'), /nothing to confirm/i); await finish();

      await hear('add a new site'); await finish();
      assert.match(await hear('stop the work on the permit'), /cannot stop work for you/, 'danger is not the name of a site'); await finish();
      assert.match(await hear('confirm'), /nothing to confirm/i); await finish();
    });

    await t.test('"stop" is a matter of work and does not end the conversation; "goodbye" does', async () => {
      await hear('stop'); await finish(); await listening('after stop');
      assert.match(await hear('Goodbye Saif'), /Goodbye/); await finish();
      assert.equal(await pressed(), 'false');
      await new Promise(done => setTimeout(done, 600));
      assert.equal(await b.eval(() => window.__listening), null);
    });

    await t.test('words that were cut short do not open the microphone over the next ones', async () => {
      await talk();
      await hear('Saif');
      await b.eval(() => { const i = document.querySelector('.sp-assistant__form input'); i.value = 'who are you'; document.querySelector('.sp-assistant__form').requestSubmit(); });
      await b.until(() => /I'm Saif/.test(window.__spoken.at(-1).text), 'typed question answered aloud');
      await new Promise(done => setTimeout(done, 400));
      assert.equal(await b.eval(() => window.__listening), null);
      await finish(); await listening('after the latest words');
    });

    await t.test('silence, a refused microphone and closing the panel end it', async () => {
      for (let i = 0; i < 3; i++) { await listening('silence ' + i); await b.eval(() => window.__fail('no-speech')); }
      assert.equal(await pressed(), 'false');
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__voice-note').textContent), /heard nothing/);
      await b.eval(() => document.querySelector('.sp-assistant__mic').click()); await listening();
      await b.eval(() => window.__fail('not-allowed'));
      assert.equal(await pressed(), 'false');
      await b.eval(() => document.querySelector('.sp-assistant__mic').click()); await listening();
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      assert.equal(await b.eval(() => window.__listening), null);
    });

    await t.test('he opens a page and goes on listening beside it; a form and a reload end the conversation', async () => {
      await talk();
      await hear('open sites and areas'); await finish();
      await b.until(() => location.pathname === '/admin/sites-areas/' && !!document.querySelector('.sp-assistant-open'), 'the page');
      await b.until(() => /This is Sites & areas\. What next/.test(window.__spoken.at(-1)?.text), 'he says where we are');
      assert.equal(await b.eval(() => window.__listening), null, 'he speaks first');
      const beside = await b.eval(() => ({ modal: document.querySelector('.sp-assistant').matches(':modal'), pressed: document.querySelector('.sp-assistant__mic').getAttribute('aria-pressed'), height: document.querySelector('.sp-assistant').getBoundingClientRect().height }));
      assert.equal(beside.modal, false, 'the page can be used'); assert.equal(beside.pressed, 'true'); assert.ok(beside.height < 400, String(beside.height));
      await finish(); await listening('beside the page'); await shot('beside-en');
      await b.goto('/admin/sites-areas/');
      await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
      await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual(await b.eval(() => [window.__opened, document.querySelector('.sp-assistant').open]), [0, false], 'a page the person loads does not listen');

      await talk();
      await hear('open messages'); await b.eval(() => { window.__before = true; }); await finish();
      await b.until(() => !window.__before && /This is Messages/.test(window.__spoken.at(-1)?.text), 'the next page');
      await finish(); await listening('on messages');
      await b.eval(() => document.querySelector('.sp-assistant').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      assert.deepEqual(await b.eval(() => [window.__listening, document.querySelector('.sp-assistant').open]), [null, false], 'Escape ends it');
      await b.until(() => document.querySelector('.sp-assistant-open').style.visibility === '', 'the button is back');

      await talk();
      await hear('add an employee named Sara Odeh email sara.odeh@example.test'); await finish();
      await b.until(() => !!document.querySelector('#userForm .sp-assistant-filled'), 'filled form');
      assert.equal(await b.eval(() => document.getElementById('fullName').value), 'Sara Odeh');
      assert.equal(await b.eval(() => window.__opened), 0, 'no microphone over a form');
      await ui.expectNoCspViolation('conversation');
    });

    await t.test('he answers to his name only after it is turned on, and drops everything else', async () => {
      const ear = () => b.eval(() => ({ waiting: !!window.__listening && window.__listening.continuous === true, sign: !document.querySelector('.sp-assistant-ear').hidden && document.querySelector('.sp-assistant-ear__mic').getAttribute('aria-pressed') === 'true', open: document.querySelector('.sp-assistant').open }));
      const waits = what => b.until(() => window.__listening?.continuous === true && !document.querySelector('.sp-assistant-ear').hidden, 'waiting for the name: ' + what);
      const near = async (...guesses) => { const n = await b.eval(() => window.__spoken.length); await b.eval(g => window.__near(...g), guesses); return n; };
      await b.goto('/admin/dashboard/');
      await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
      await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual(await ear(), { waiting: false, sign: false, open: false }, 'off by default');
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      await b.until(() => !document.querySelector('.sp-assistant__ear-note').hidden, 'the choice');
      await shot('answer-to-name-choice-en');
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__ear-note').textContent), /stays open.*hears/);
      assert.match(await b.eval(() => document.querySelector('[aria-describedby=spAssistantEarNote]').closest('label').title), /stays open.*hears/);
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__ear-note').getBoundingClientRect().height <= 1), true, 'said in the tooltip and to screen readers, not on the panel');
      assert.equal(await b.eval(() => { const w = document.querySelector('.sp-assistant__welcome'); return w.scrollHeight <= w.clientHeight; }), true, 'the greeting still fits');
      await b.eval(() => document.querySelector('[aria-describedby=spAssistantEarNote]').click());
      await b.until(() => window.__listening?.continuous === true, 'waits at once');
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      await waits('panel closed'); await shot('answer-to-name-en');

      const requests = await b.eval(() => { const real = window.fetch; window.__asked = []; window.fetch = (u, o) => { window.__asked.push(String(u)); return real(u, o); }; return 0; });
      for (const words of ['the valve is safe to open', 'tell Saif about it later', 'safe work today', 'add a site called Ghost with code GHOST', 'سيف الدين في الموقع']) await near(words);
      await new Promise(done => setTimeout(done, 700));
      assert.deepEqual(await ear(), { waiting: true, sign: true, open: false }, 'words without the name open nothing');
      assert.equal((await b.eval(() => window.__asked)).length, requests, 'and are sent nowhere');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__log').textContent.includes('valve')), false);

      let n = await near('safe', 'save', 'Saif');
      await b.until(n => window.__spoken.length > n, 'he answers', n);
      assert.match(await b.eval(() => window.__spoken.at(-1).text), /^Yes, go ahead/);
      assert.deepEqual(await ear(), { waiting: false, sign: false, open: true }, 'the microphone is closed while he speaks');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant').matches(':modal')), false);
      await finish(); await listening('after his name');
      assert.match(await hear('which permits are stopped?'), /stopped/i); await finish();
      await hear('goodbye'); await finish();
      await b.until(() => window.__listening?.continuous === true, 'waits again after goodbye');
      await b.eval(() => document.querySelector('.sp-assistant__close').click());

      await b.goto('/admin/users/'); await waits('the next page');
      await b.eval(() => { const i = document.querySelector('input[type=search], main input'); i.focus(); window.__field = i; });
      n = await near('Hey Saif, open sites and areas');
      await b.until(() => location.pathname === '/admin/sites-areas/' || window.__spoken.length > 0, 'one sentence is enough');
      if (await b.eval(() => location.pathname !== '/admin/sites-areas/')) { assert.equal(await b.eval(() => document.activeElement === window.__field), true, 'the focus stays in the field'); await finish(); }
      await b.until(() => location.pathname === '/admin/sites-areas/' && /This is Sites/.test(window.__spoken.at(-1)?.text), 'opened and still talking');
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      await waits('after closing');

      await b.eval(() => { Object.defineProperty(document, 'hidden', { configurable: true, value: true }); document.dispatchEvent(new Event('visibilitychange')); });
      assert.equal(await b.eval(() => window.__listening), null, 'closed behind another tab');
      await b.eval(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
      await waits('back in sight');

      await b.signOut(); await b.signIn(people.safety); await greeted(); await finish();
      await new Promise(done => setTimeout(done, 1200));
      assert.deepEqual(await ear(), { waiting: false, sign: false, open: false }, 'another account is not listened to');
      await b.signOut(); await b.signIn(people.admin); await greeted();
      await new Promise(done => setTimeout(done, 700));
      assert.equal((await ear()).waiting, false, 'not while he is greeting');
      await finish(); await waits('the same account again');

      await b.goto('/admin/assistant/'); await waits('on his own page'); await shot('answer-to-name-page-en');
      const alone = await b.eval(() => { const s = document.querySelector('.sp-assistant-ear').getBoundingClientRect(), f = document.querySelector('.sp-assistant__form').getBoundingClientRect(); return { inside: s.right <= innerWidth && s.bottom <= innerHeight, apart: s.top >= f.bottom || s.left >= f.right || s.bottom <= f.top || s.right <= f.left }; });
      assert.deepEqual(alone, { inside: true, apart: true }, 'the sign does not cover the question box');
      await b.goto('/admin/dashboard/'); await waits('back');
      await b.eval(() => window.__fail('no-speech')); await waits('silence is not an end');
      const press = name => b.eval(n => document.querySelector('.sp-assistant-ear__' + n).click(), name);
      const pressed = name => b.eval(n => document.querySelector('.sp-assistant-ear__' + n).getAttribute('aria-pressed'), name);
      await press('write');
      assert.equal(await b.eval(() => document.activeElement === document.querySelector('.sp-assistant__form input') && document.querySelector('.sp-assistant').open), true, 'write opens the panel at the box');
      await b.eval(() => document.querySelector('.sp-assistant__close').click()); await waits('after writing');
      n = await b.eval(() => window.__spoken.length); await press('orb');
      await b.until(n => window.__spoken.length > n, 'the orb calls him', n);
      assert.match(await b.eval(() => window.__spoken.at(-1).text), /^Yes, go ahead/); await finish(); await listening('after the orb');
      await b.eval(() => document.querySelector('.sp-assistant__close').click()); await waits('after the orb');
      await press('voice'); assert.equal(await pressed('voice'), 'false');
      n = await b.eval(() => window.__spoken.length); await press('orb'); await listening('muted: he goes straight to listening');
      assert.equal(await b.eval(() => window.__spoken.length), n, 'muted: nothing is said aloud');
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__log').lastElementChild.textContent), /Yes, go ahead/, 'it is written');
      await b.eval(() => document.querySelector('.sp-assistant__close').click()); await waits('after the muted talk');
      await press('voice'); assert.equal(await pressed('voice'), 'true');

      await press('mic');
      assert.deepEqual(await ear(), { waiting: false, sign: false, open: false }, 'one press turns it off');
      await new Promise(done => setTimeout(done, 1200));
      assert.equal((await ear()).waiting, false, 'and it stays closed while the bar is there'); await shot('bar-off-en');
      await press('mic'); await waits('opened again from the bar'); await press('mic');
      await b.goto('/admin/dashboard/'); await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant-ear').hidden), true, 'no bar on the next page');
      await new Promise(done => setTimeout(done, 1200));
      assert.equal(await b.eval(() => window.__opened), 0, 'and it stays off');

      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      await b.until(() => !document.querySelector('.sp-assistant__ear-note').hidden, 'the choice');
      await b.eval(() => document.querySelector('[aria-describedby=spAssistantEarNote]').click());
      await b.until(() => !!window.__listening, 'on'); await b.eval(() => window.__fail('not-allowed'));
      assert.equal(await b.eval(() => document.querySelector('[aria-describedby=spAssistantEarNote]').checked), false);
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__voice-note').textContent), /did not allow the microphone/);

      await b.eval(() => document.querySelector('[aria-describedby=spAssistantEarNote]').click());
      await b.eval(() => { document.querySelector('.sp-assistant__close').click(); document.documentElement.lang = 'ar'; document.documentElement.dir = 'rtl'; document.dispatchEvent(new Event('safepermit:languagechange')); });
      await b.until(() => window.__listening?.lang === 'ar-JO', 'Arabic');
      n = await near('صيف');
      await b.until(n => window.__spoken.length > n, 'he answers in Arabic', n);
      assert.match(await b.eval(() => window.__spoken.at(-1).text), /نعم، تفضّل/);
      await shot('answered-ar'); await finish();
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      await b.until(() => !!window.__listening, 'waits'); await shot('answer-to-name-ar');
      assert.match(await b.eval(() => document.querySelector('.sp-assistant-ear__mic').title), /المايك مفتوح.*Google/);
      const theme = await b.eval(() => document.documentElement.dataset.theme || '');
      await b.eval(() => { document.documentElement.dataset.theme = 'dark'; }); await shot('answer-to-name-ar-dark');
      const under = async (width, height) => {
        await b.command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await new Promise(done => setTimeout(done, 300));
        const box = await b.eval(() => { const s = document.querySelector('.sp-assistant-ear'), r = s.getBoundingClientRect(), o = document.querySelector('.sp-assistant-open').getBoundingClientRect(), buttons = [...s.querySelectorAll('button')]; return { small: r.height <= 36 && r.width <= 136, under: r.top >= o.bottom, middle: Math.abs(r.left + r.width / 2 - o.left - o.width / 2) <= 1, round: buttons.every(x => { const q = x.getBoundingClientRect(); return q.width === 28 && q.height === 28 && getComputedStyle(x).borderRadius === '50%'; }), named: buttons.every(x => x.getAttribute('aria-label')), inside: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
        assert.deepEqual(box, { small: true, under: true, middle: true, round: true, named: true, inside: true }, width + 'px: ' + JSON.stringify(box));
      };
      await under(320, 700); await shot('bar-narrow-ar-dark');
      await under(1440, 1000); await b.command('Emulation.clearDeviceMetricsOverride');
      await b.eval(v => { if (v) document.documentElement.dataset.theme = v; else delete document.documentElement.dataset.theme; }, theme);
      await b.eval(() => { document.querySelector('.sp-assistant-ear__mic').click(); document.documentElement.lang = 'en'; document.documentElement.dir = 'ltr'; });
      await ui.expectNoCspViolation('answer to name');
    });

    await t.test('a name that is not quite a page is asked back', async () => {
      await b.signOut(); await b.signIn(people.safety); await greeted(); await talk();
      assert.match(await hear('open risk'), /^Did you mean (?=.*Risk register)(?=.*Live risk map)(?=.*Risk intelligence).*\?$/); await finish(); await listening();
      assert.equal(await b.eval(() => location.pathname), '/safety/dashboard/', 'nothing opens by itself');
      await shot('did-you-mean-en');
      await b.eval(() => window.__hear('the risk map'));
      await b.until(() => location.pathname === '/safety/risk-command-center/' && location.hash === '#zones' && /This is Live risk map/.test(window.__spoken.at(-1)?.text), 'the chosen page');
      await finish();
      await hear('open compliance'); await finish(); await listening();                        // the same page, another part of it
      await b.eval(() => window.__hear('yes'));
      await b.until(() => location.hash === '#actions' && /This is Compliance & actions/.test(window.__spoken.at(-1)?.text), 'the other part, still talking');
      assert.equal(await pressed(), 'true');
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
    });

    await t.test('the language and the theme change at his word, and the conversation goes on', async () => {
      const state = () => b.eval(() => ({ lang: document.documentElement.lang, dir: document.documentElement.dir, dark: document.documentElement.dataset.theme === 'dark', open: document.querySelector('.sp-assistant').open,
        placeholder: document.querySelector('.sp-assistant input[type=text]').placeholder, title: document.querySelector('.sp-assistant__head').textContent, cards: document.querySelectorAll('.sp-assistant__action').length }));
      await b.goto('/safety/dashboard/'); await talk();
      const cards = (await state()).cards;
      assert.equal(await hear('dark mode'), 'The dark theme is on.'); assert.equal((await state()).dark, true); await finish();
      assert.equal(await hear('change the theme'), 'I changed the theme.'); assert.equal((await state()).dark, false); await finish();
      assert.equal(await hear('Saif, switch to Arabic'), 'صار الموقع بالعربية.');
      const arabic = await state();
      assert.deepEqual([arabic.lang, arabic.dir, arabic.open, arabic.placeholder, arabic.cards], ['ar', 'rtl', true, 'اكتب سؤالك', cards]); assert.match(arabic.title, /سيف/);
      assert.match(await b.eval(() => window.__spoken.at(-1).voice), /EG|AR|Naayf/i, 'an Arabic voice says it');
      await finish(); await listening('in Arabic');
      assert.equal(await b.eval(() => window.__listening.lang), 'ar-JO'); assert.equal(await pressed(), 'true');
      await shot('switched-to-ar');
      assert.equal(await hear('سيف، فعّل الوضع الليلي'), 'شغّلت المظهر الداكن.'); await finish();
      assert.match(await hear('فعّل التصريح'), /لا أستطيع أن أقرر/, 'work is another matter'); await finish();
      await shot('switched-to-ar-dark');
      assert.match(await hear('حول اللغة'), /^The site is now in English/); await finish(); await listening('in English');
      assert.equal((await state()).lang, 'en');
      assert.equal(await hear('light theme'), 'The light theme is on.'); await finish();
      // Kept like a press on the header's buttons: the next page has them.
      await hear('switch to Arabic'); await finish(); await hear('ورجيني الإشعارات'); await finish();
      await b.until(() => location.pathname === '/safety/notifications/' && document.documentElement.lang === 'ar', 'the page, in Arabic');
      await b.until(() => window.__spoken.length > 0, 'still talking'); await finish(); await hear('حول اللغة'); await finish();
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      await ui.expectNoCspViolation('settings');
    });

    await t.test('in Arabic, with a man\'s voice where the device has one, dark and on a phone', async () => {
      await b.signOut(); await ui.language('ar'); await b.signIn(people.admin); await greeted();
      assert.match(await b.eval(() => document.querySelector('.sp-assistant-greet p').textContent), /^أهلًا .+! أنا سيف\. /);
      await b.until(() => window.__spoken.length === 1, 'spoken');
      assert.equal(await b.eval(() => window.__spoken[0].voice), 'Microsoft Naayf');
      await shot('greeting-ar');
      await b.eval(() => document.querySelector('.sp-assistant-greet__start').click());   // one press, and he listens
      await listening('from the greeting');
      assert.match(await hear('يا سيف أضف موقع اسمه رصيف كود RSF'), /قل «أكّد»/); await finish(); await listening();
      await shot('confirm-ar');
      assert.match(await hear('أكّد'), /تمت الإضافة/); await finish();
      assert.equal(await sites('RSF'), 1);
      assert.match(await hear('أضف موقع جديد'), /شو اسم الموقع/); await finish(); await listening();
      assert.equal(await b.eval(() => window.__listening.lang), 'ar-JO');
      assert.match(await hear('اسمه الميناء'), /شو رمزه/); await finish(); await listening();
      assert.equal(await b.eval(() => window.__listening.lang), 'en-US', 'a code is said in English letters');
      assert.match(await hear('M N A'), /الميناء.*MNA.*قل «أكّد»/); await finish(); await listening();
      assert.equal(await b.eval(() => window.__listening.lang), 'ar-JO');
      assert.match(await hear('إلغاء'), /لم يُضف شيء/); await finish();
      assert.equal(await sites('MNA'), 0);
      assert.match(await hear('شكرًا سيف'), /مع السلامة/); await finish();
      await ui.phone(); await b.eval(() => SafePermitTheme.setTheme('dark'));
      await b.eval(() => sessionStorage.setItem('safepermit:assistant:welcome', '1'));
      await b.goto('/admin/dashboard/'); await greeted();
      const box = await b.eval(() => { const r = document.querySelector('.sp-assistant-greet').getBoundingClientRect(); return { left: r.left, right: r.right, w: innerWidth, wide: document.documentElement.scrollWidth, low: [...document.querySelectorAll('.sp-assistant-greet__buttons button')].some(x => x.getBoundingClientRect().height < 40) }; });
      assert.ok(box.left >= 0 && box.right <= box.w + 0.5 && box.wide <= box.w && !box.low, JSON.stringify(box));
      const contrast = await b.eval(() => {
        const card = document.querySelector('.sp-assistant-greet'), rgb = c => c.match(/[\d.]+/g).slice(0, 3).map(Number);
        const light = c => { const [r, g, l] = rgb(c).map(v => (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * l; };
        const back = light(getComputedStyle(card).backgroundColor);
        return [...card.querySelectorAll('p, .sp-assistant-greet__mute')].map(n => { const t = light(getComputedStyle(n).color); return (Math.max(t, back) + 0.05) / (Math.min(t, back) + 0.05); });
      });
      assert.ok(contrast.every(c => c >= 4.5), 'readable in the dark theme: ' + contrast);
      await shot('greeting-ar-phone-dark');
      await talk(); await shot('listening-ar-phone-dark');
      await hear('افتح المواقع'); await finish();
      await b.until(() => location.pathname === '/admin/sites-areas/' && /شو كمان/.test(window.__spoken.at(-1)?.text), 'beside the page on a phone');
      await finish(); await listening();
      const low = await b.eval(() => { const r = document.querySelector('.sp-assistant').getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, w: innerWidth, h: innerHeight }; });
      assert.ok(low.left >= 0 && low.right <= low.w + 0.5 && low.bottom <= low.h && low.top > low.h * 0.45, 'the page stays in view: ' + JSON.stringify(low));
      await shot('beside-ar-phone-dark');
      await b.eval(() => SafePermitTheme.setTheme('light'));
    });
    await t.test('the greeting counts what the dashboard counts', async () => {
      await ui.desktop(); await ui.language('en');
      for (let i = 0; i < 3; i++) await ui.permit('PENDING_SUPERVISOR_REVIEW');
      await b.signOut(); await b.signIn(people.supervisor); await greeted();
      assert.match(await b.eval(() => document.querySelector('.sp-assistant-greet p').textContent), /3 permits are waiting for you\./);
      await b.until(() => /NEEDS YOU\s+3\b/i.test(document.querySelector('main').innerText), 'the same number on the dashboard');
      await shot('greeting-supervisor-3');
    });

    await t.test('the platform owner is greeted without any permits', async () => {
      const owner = ui.host.createOwner();
      await b.signOut();
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => location.pathname === '/platform-owner/dashboard/', 'owner dashboard');
      await greeted();
      const text = await b.eval(() => document.querySelector('.sp-assistant-greet p').textContent);
      assert.match(text, /^Welcome, Pat! I'm Saif\. How can I help\?$/);
    });

    await t.test('typed words do the same, for the platform owner too', async () => {
      const type = async words => { const n = await b.eval(() => document.querySelectorAll('.sp-assistant__msg--assistant').length);
        await b.eval(q => { const d = document.querySelector('.sp-assistant'); if (!d.open) document.querySelector('.sp-assistant-open').click(); const i = d.querySelector('input[type=text]'); i.value = q; i.form.requestSubmit(); }, words);
        await b.until(k => document.querySelectorAll('.sp-assistant__msg--assistant').length > k && !document.querySelector('.is-waiting'), words, n); };
      await ui.language('en'); await b.goto('/platform-owner/dashboard/'); await b.eval(() => SafePermitTheme.setTheme('light')); await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
      await type('dark mode'); assert.equal(await b.eval(() => document.documentElement.dataset.theme), 'dark');
      await type('switch to Arabic'); assert.equal(await b.eval(() => document.documentElement.lang), 'ar');
      await shot('owner-ar-dark');
      await type('حول اللغة والثيم'); assert.deepEqual(await b.eval(() => [document.documentElement.lang, document.documentElement.dataset.theme]), ['en', 'light']);
      await b.eval(() => { const i = document.querySelector('.sp-assistant input[type=text]'); i.value = 'open invoices'; i.form.requestSubmit(); });
      await b.until(() => location.pathname === '/platform-owner/invoices/', 'opened with no further press');
      await b.until(() => !!document.querySelector('.sp-assistant-open'), 'button');
    });
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
