/* The usage assistant panel on the real host and a real browser. A local stand-in answers as Ollama, so no model is called.
   Run: Configuration=Release node --test tests/server/ui-assistant.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { serverUi } = require('./ui-harness.cjs');

function fakeOllama() {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      calls.push(body);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ message: { role: 'assistant', content: '<img src=x onerror="window.__xss=1"> Follow the four steps [create-permit].' } }));
    });
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ server, calls, url: `http://127.0.0.1:${server.address().port}` })));
}

test('the assistant panel works for a worker and stays out of the way', { timeout: 600000 }, async t => {
  const model = await fakeOllama();
  const ui = await serverUi({ port: 5339, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: model.url } });
  const { b } = ui;
  try {
    await ui.desktop();
    await b.signIn(ui.people.worker);
    await b.goto('/worker/dashboard/');
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');

    await t.test('nothing is asked of the model until the person sends a question', () => assert.equal(model.calls.length, 0));

    await t.test('the dialog opens with focus in the question box and role suggestions', async () => {
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      await b.until(() => document.querySelectorAll('.sp-assistant__chips button').length > 0, 'suggestions');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant').open && document.activeElement === document.querySelector('.sp-assistant__form input')), true);
    });

    await t.test('an answer is shown as text with a link from the server', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__chips button').click());
      await b.until(() => !!document.querySelector('.sp-assistant__source a'), 'answer with a source');
      const shown = await b.eval(() => ({ html: document.querySelectorAll('.sp-assistant__log img').length, xss: window.__xss || 0, href: document.querySelector('.sp-assistant__source a').getAttribute('href') }));
      assert.deepEqual(shown, { html: 0, xss: 0, href: '/worker/tasks/' });
      await ui.expectNoCspViolation('assistant');
    });

    await t.test('why a permit came back: the reviewer\'s own words, on the card and as text', async () => {
      await ui.permit('RETURNED', { title: 'Lighting repair', comment: 'Add the isolation steps <img src=x onerror="window.__xss=2">' });
      const asked = model.calls.length;
      await b.eval(() => { const box = document.querySelector('.sp-assistant__form input'); box.value = 'Why was my permit returned?'; document.querySelector('.sp-assistant__form').requestSubmit(); });
      await b.until(() => !!document.querySelector('.sp-assistant__reason'), 'reason on the card');
      const shown = await b.eval(() => ({ text: document.querySelector('.sp-assistant__reason').textContent, xss: window.__xss || 0, images: document.querySelectorAll('.sp-assistant__log img').length }));
      assert.match(shown.text, /Add the isolation steps <img/);
      assert.deepEqual([shown.xss, shown.images, model.calls.length], [0, 0, asked]);
    });

    await t.test('closing returns focus to the button', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      assert.equal(await b.eval(() => !document.querySelector('.sp-assistant').open && document.activeElement === document.querySelector('.sp-assistant-open')), true);
    });

    await t.test('a mouse click leaves no orange square behind; the keyboard keeps it', async () => {
      const click = async selector => {
        const at = await b.eval(s => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, selector);
        for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await b.command('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
      };
      const look = async () => {
        await new Promise(done => setTimeout(done, 400));
        return b.eval(() => { const o = document.querySelector('.sp-assistant-open'); return { focused: document.activeElement === o, ring: getComputedStyle(o).outlineStyle, hint: getComputedStyle(o.querySelector('.sp-assistant__hint')).opacity }; });
      };
      await click('.sp-assistant-open');
      await click('.sp-assistant__close');
      assert.deepEqual(await look(), { focused: true, ring: 'none', hint: '0' });
      // A key pressed afterwards (a screenshot shortcut, say) must not bring the square back.
      for (const type of ['keyDown', 'keyUp']) await b.command('Input.dispatchKeyEvent', { type, key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 });
      assert.deepEqual(await look(), { focused: true, ring: 'none', hint: '0' });
      await click('.sp-assistant-open');
      await b.key('Escape');
      assert.deepEqual(await look(), { focused: true, ring: 'solid', hint: '1' });
    });

    await t.test('Arabic on a phone: right to left and inside the screen', async () => {
      await ui.phone();
      await ui.language('ar');
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      const box = await b.eval(() => { const r = document.querySelector('.sp-assistant').getBoundingClientRect(); return { left: r.left, right: r.right, width: innerWidth, dir: document.querySelector('.sp-assistant').dir, label: document.querySelector('.sp-assistant-open').textContent }; });
      assert.equal(box.dir, 'rtl'); assert.equal(box.label, 'سيف، المساعد الذكي');
      assert.equal(await b.eval(() => !!document.querySelector('.sp-assistant-open .sp-helmet') && !document.querySelector('.sp-assistant-open').classList.contains('is-new')), true, 'the 3D helmet, calm once opened');
      assert.equal(await b.eval(async () => (await fetch('/assets/images/assistant/helmet-turn.webp')).status), 200, 'the helmet picture is served');
      assert.ok(box.left >= 0 && box.right <= box.width + 0.5, JSON.stringify(box));
    });
  } finally {
    await ui.stop();
    model.server.close();
  }
});
