/* Voice in the assistant panel, on the real host and a real browser. The browser's speech engines are replaced by stand-ins before any page
   script runs, and a local stand-in answers as Ollama: nothing is recorded, spoken or sent anywhere.
   Run: Configuration=Release node --test tests/server/ui-assistant-voice.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { serverUi } = require('./ui-harness.cjs');

function fakeOllama() {
  const server = http.createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: { role: 'assistant', content: 'Open My tasks, then press Create permit.' } }));
    });
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ server, url: `http://127.0.0.1:${server.address().port}` })));
}

// One local English voice and one online Arabic voice: the online one must never be used.
const SPEECH = `
  window.__spoken = []; window.__cancelled = 0; window.__listening = null;
  const voices = [{ name: 'Local EN', lang: 'en-US', localService: true }, { name: 'Online AR', lang: 'ar-SA', localService: false }];
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
    getVoices: () => voices, addEventListener: () => {},
    speak: u => window.__spoken.push({ text: u.text, voice: u.voice && u.voice.name, done: () => u.onend && u.onend() }),
    cancel: () => { window.__cancelled++; } } });
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  window.SpeechRecognition = function () {
    this.start = () => { window.__listening = this; };
    this.stop = this.abort = () => { window.__listening = null; if (this.onend) this.onend(); };
  };
  window.__hear = words => { const r = window.__listening; r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: words }], { isFinal: true })] }); r.stop(); };
`;

test('voice: answers are read aloud with device voices only, and a press on the microphone starts a conversation', { timeout: 600000 }, async t => {
  const model = await fakeOllama();
  const ui = await serverUi({ port: 5341, env: { Assistant__Enabled: 'true', Assistant__VoiceInput: 'true', Assistant__OllamaUrl: model.url } });
  const { b } = ui;
  try {
    await ui.desktop();
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: SPEECH });
    await b.signIn(ui.people.worker);
    await b.eval(() => sessionStorage.removeItem('safepermit:assistant:welcome'));   // the spoken greeting has its own suite, ui-saif
    await b.goto('/worker/dashboard/');
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
    await b.eval(() => { localStorage.removeItem('safepermit:assistant:read-aloud'); document.querySelector('.sp-assistant-open').click(); });
    await b.until(() => document.querySelector('.sp-assistant__mic') && !document.querySelector('.sp-assistant__mic').hidden, 'microphone button');
    const ask = q => b.eval(question => { document.querySelector('.sp-assistant__form input').value = question; document.querySelector('.sp-assistant__form').requestSubmit(); }, q);

    await t.test('the person is told where their voice goes', async () => {
      assert.match(await b.eval(() => document.querySelector('.sp-assistant__voice-note').textContent), /Google or Microsoft/);
    });

    await t.test('an answer has a read button that uses the device voice, and stops', async () => {
      await ask('How do I create a permit?');
      await b.until(() => !!document.querySelector('.sp-assistant__read'), 'read button');
      assert.equal(await b.eval(() => window.__spoken.length), 0, 'nothing is read unless asked');
      await b.eval(() => document.querySelector('.sp-assistant__read').click());
      assert.deepEqual(await b.eval(() => window.__spoken.map(u => [u.voice, u.text.includes('Create permit')])), [['Local EN', true]]);
      const before = await b.eval(() => window.__cancelled);
      await b.eval(() => document.querySelector('.sp-assistant__read').click());
      assert.equal(await b.eval(() => window.__cancelled) > before, true);
      assert.equal(await b.eval(() => window.__spoken.length), 1);
    });

    await t.test('automatic reading is off until the person turns it on', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__auto input').click());
      await ask('How do I send the final report?');
      await b.until(() => window.__spoken.length === 2, 'the new answer is read');
    });

    // Until 2026-12-22 the microphone only wrote into the box. The owner approved a conversation: what is said is asked. Saving still needs a separate confirmation.
    await t.test('the microphone asks what was said, and one more press ends the conversation', async () => {
      const answers = await b.eval(() => document.querySelectorAll('.sp-assistant__msg--user').length);
      await b.eval(() => document.querySelector('.sp-assistant__mic').click());
      assert.equal(await b.eval(() => window.__listening && window.__listening.lang), 'en-US');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__mic').getAttribute('aria-pressed')), 'true');
      await b.eval(() => window.__hear('where is my permit'));
      await b.until(n => document.querySelectorAll('.sp-assistant__msg--user').length === n + 1 && !document.querySelector('.is-waiting'), 'asked', answers);
      assert.equal(await b.eval(() => window.__listening), null, 'the microphone is closed while the answer is spoken');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__mic').getAttribute('aria-pressed')), 'true');
      await b.eval(() => document.querySelector('.sp-assistant__mic').click());
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__mic').getAttribute('aria-pressed')), 'false');
    });

    await t.test('closing the panel stops listening and speaking', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__mic').click());
      const before = await b.eval(() => window.__cancelled);
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      await b.until(() => window.__listening === null, 'listening stopped');
      assert.equal(await b.eval(() => window.__cancelled) > before, true);
    });

    await t.test('without a device voice for the language there is no read button; an online voice is not used', async () => {
      await ui.language('ar');
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      await ask('كيف أقدّم تصريح جديد؟');
      await b.until(() => document.querySelectorAll('.sp-assistant__msg--user').length >= 1 && !document.querySelector('.sp-assistant.is-thinking'), 'answered');
      const last = await b.eval(() => { const all = document.querySelectorAll('.sp-assistant__msg--assistant'); return !!all[all.length - 1].querySelector('.sp-assistant__read'); });
      assert.equal(last, false);
      assert.match(await b.eval(() => (n => n.hidden ? '' : n.textContent)(document.querySelector('.sp-assistant__no-voice'))), /صوتًا عربيًا مثبتًا/);
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__auto').hidden), true);
      assert.equal(await b.eval(() => window.__spoken.every(u => u.voice !== 'Online AR')), true);
      await ui.expectNoCspViolation('assistant voice');
    });
  } finally {
    await ui.stop();
    model.server.close();
  }
});
