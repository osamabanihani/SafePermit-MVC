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
      assert.deepEqual(shown, { html: 0, xss: 0, href: '/worker/create-permit/' });
      await ui.expectNoCspViolation('assistant');
    });

    await t.test('closing returns focus to the button', async () => {
      await b.eval(() => document.querySelector('.sp-assistant__close').click());
      assert.equal(await b.eval(() => !document.querySelector('.sp-assistant').open && document.activeElement === document.querySelector('.sp-assistant-open')), true);
    });

    await t.test('Arabic on a phone: right to left and inside the screen', async () => {
      await ui.phone();
      await ui.language('ar');
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      const box = await b.eval(() => { const r = document.querySelector('.sp-assistant').getBoundingClientRect(); return { left: r.left, right: r.right, width: innerWidth, dir: document.querySelector('.sp-assistant').dir, label: document.querySelector('.sp-assistant-open').textContent }; });
      assert.equal(box.dir, 'rtl'); assert.equal(box.label, 'المساعد');
      assert.ok(box.left >= 0 && box.right <= box.width + 0.5, JSON.stringify(box));
    });
  } finally {
    await ui.stop();
    model.server.close();
  }
});
