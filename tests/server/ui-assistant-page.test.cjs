/* The assistant's own page for each company role: what it can do, and the conversation at full size. A local stand-in answers as Ollama.
   Run: Configuration=Release node --test tests/server/ui-assistant-page.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const out = path.join(__dirname, '../../docs/qa/assistant-page');
const ROLES = ['worker', 'supervisor', 'safety', 'admin'];
// Early warnings and the risk analysis are for those who oversee work; the safety officer has no operation to prepare; reports are the Admin's.
const FEATURES = { worker: 8, supervisor: 10, safety: 9, admin: 11 };

function fakeOllama() {
  const calls = []; // questions only: loading the model when the page opens is not one
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => { if (body.includes('"role":"user"')) calls.push(body); res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ message: { role: 'assistant', content: 'Follow the four steps [create-permit].' } })); });
  });
  return new Promise(done => server.listen(0, '127.0.0.1', () => done({ server, calls, url: `http://127.0.0.1:${server.address().port}` })));
}

test('each role has an assistant page with its own examples and a full-size conversation', { timeout: 900000 }, async t => {
  fs.mkdirSync(out, { recursive: true });
  const model = await fakeOllama();
  const ui = await serverUi({ port: 5445, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: model.url } });
  const { b, people } = ui;
  const shot = async name => { await new Promise(done => setTimeout(done, 500)); const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
  const ready = role => b.until(() => document.querySelectorAll('#assistantChat .sp-assistant__chips button').length > 0 && document.querySelectorAll('.sp-session-nav a').length > 3, role + ' page');
  try {
    for (const role of ROLES) {
      await t.test(role, async () => {
        await ui.desktop();
        await b.signIn(people[role]);
        await b.goto(`/${role}/dashboard/`);
        await b.until(() => !!document.querySelector('.sp-session-nav [data-sp-nav-id=ai]'), role + ' sidebar');
        assert.deepEqual(await b.eval(() => { const a = document.querySelector('.sp-session-nav [data-sp-nav-id=ai]'); return [a.pathname, a.dataset.spNavEn, a.dataset.spNavAr]; }), [`/${role}/assistant/`, 'Smart assistant', 'المساعد الذكي']);
        await b.goto(`/${role}/assistant/`);
        await ready(role);
        const seen = await b.eval(() => ({
          tries: document.querySelectorAll('[data-assistant-try]').length,
          empty: [...document.querySelectorAll('.sp-assistant-page [data-i18n-text]')].filter(n => !n.textContent.trim() || /assistant\.page\./.test(n.textContent)).length,
          icons: [...document.querySelectorAll('.sp-assistant-page__icon')].every(n => n.querySelector('svg')),
          floating: document.querySelectorAll('.sp-assistant-open, dialog.sp-assistant, .sp-assistant__close').length,
          active: document.querySelector('.sp-session-nav a.is-active')?.dataset.spNavId,
          chat: document.querySelector('.sp-assistant--page').getBoundingClientRect().width,
          wide: document.documentElement.scrollWidth > innerWidth }));
        assert.equal(seen.tries, FEATURES[role]); assert.equal(seen.empty, 0); assert.equal(seen.icons, true);
        assert.equal(seen.floating, 0, 'one conversation on the page, not two'); assert.equal(seen.active, 'ai');
        assert.ok(seen.chat > 500, 'larger than the 420px panel: ' + seen.chat); assert.equal(seen.wide, false);
        await shot(role + '-en');
        await b.signOut();
      });
    }

    await t.test('an example asks its question; the permit check waits for the number', async () => {
      await b.signIn(people.worker);
      await b.goto('/worker/assistant/');
      await ready('worker');
      assert.equal(model.calls.length, 0, 'opening the page asks the model nothing');
      await b.eval(() => document.querySelector('[data-i18n-text="assistant.page.check_try"]').click());
      assert.deepEqual(await b.eval(() => [document.querySelector('#assistantChat input[type=text]').value, document.activeElement === document.querySelector('#assistantChat input[type=text]'), document.querySelectorAll('.sp-assistant__msg').length]), ['Check permit PTW-', true, 0]);
      await b.eval(() => document.querySelector('[data-assistant-try=ask]').click());
      await b.until(() => !!document.querySelector('.sp-assistant__source a'), 'answer');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__msg--user').textContent), 'How do I create a permit?');
      assert.equal(await b.eval(() => [...document.querySelectorAll('[data-assistant-try]')].some(x => x.disabled)), false);
      await ui.expectNoCspViolation('assistant page');
    });

    await t.test('every example is understood as what the page says it is, without the model', async () => {
      const asked = model.calls.length;
      const answers = async () => { const n = await b.eval(() => document.querySelectorAll('[data-assistant-try=ask]').length); const list = [];
        for (let i = 1; i < n; i++) { const before = await b.eval(() => document.querySelectorAll('.sp-assistant__msg--assistant').length);
          await b.eval(k => document.querySelectorAll('[data-assistant-try=ask]')[k].click(), i);
          await b.until(c => document.querySelectorAll('.sp-assistant__msg--assistant').length > c && !document.querySelector('.is-waiting'), 'answer ' + i, before);
          list.push(await b.eval(k => document.querySelectorAll('[data-assistant-try=ask]')[k].textContent + ' => ' + [...document.querySelectorAll('.sp-assistant__msg--assistant')].pop().textContent.slice(0, 90), i)); }
        return list; };
      const worker = await answers();
      await b.signOut(); await b.signIn(people.admin); await b.goto('/admin/assistant/'); await ready('admin');
      const admin = await answers();
      fs.writeFileSync(path.join(out, 'answers.txt'), [...worker, '', ...admin].join('\n'));
      assert.equal(model.calls.length, asked, 'answered from the records');
      assert.ok(![...worker, ...admin].some(a => /could not answer|unavailable|not available/i.test(a)), [...worker, ...admin].join('\n'));
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-assistant__download').length) > 0, true, 'the report is offered to download');
      await shot('admin-conversation');
    });

    await t.test('a common Arabic question gets its written steps, line by line, with the page to open', async () => {
      const asked = model.calls.length;
      const put = async (question, name) => {
        await b.eval(q => { const i = document.querySelector('#assistantChat input[type=text]'); i.value = q; i.form.requestSubmit(); }, question);
        await b.until(() => !!document.querySelector('.sp-assistant__msg--assistant') && !document.querySelector('.is-waiting') && !!document.querySelector('.sp-assistant__source a'), name);
        await shot(name);
        return b.eval(() => { const m = [...document.querySelectorAll('.sp-assistant__msg--assistant')].pop(), p = m.querySelector('p') || m.firstChild; const s = getComputedStyle(p);
          return { text: m.textContent, lines: p.getBoundingClientRect().height / parseFloat(s.lineHeight), rtl: s.direction, link: m.querySelector('.sp-assistant__source a')?.getAttribute('href'), wide: document.documentElement.scrollWidth > innerWidth }; });
      };
      await ui.language('ar'); await b.goto('/admin/assistant/'); await ready('admin');
      const close = await put('كيف أغلق التصريح؟', 'written-admin-ar');
      assert.match(close.text, /1\. افتح «التحكم بالتصاريح» واضغط «تقارير وإغلاق»/); assert.ok(close.lines >= 4, 'a line for each step: ' + close.lines);
      assert.equal(close.rtl, 'rtl'); assert.equal(close.link, '/admin/active-permits/?view=closure'); assert.equal(close.wide, false);
      await b.signOut(); await b.signIn(people.worker); await ui.phone(); await b.goto('/worker/assistant/'); await ready('worker');
      const create = await put('كيف بعمل تصريح جديد؟', 'written-worker-ar-phone');
      assert.equal(create.link, '/worker/tasks/'); assert.equal(create.wide, false);
      assert.equal(model.calls.length, asked, 'no model is asked');
      await ui.desktop(); await b.signOut(); await b.signIn(people.admin);
    });

    await t.test('Arabic, dark and on a phone', async () => {
      await ui.language('ar');
      await b.goto('/admin/assistant/'); await ready('admin');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant-page h1').textContent), 'المساعد الذكي');
      await shot('admin-ar');
      await b.eval(() => SafePermitTheme.setTheme('dark')); await shot('admin-ar-dark');
      await ui.phone(); await b.goto('/admin/assistant/'); await ready('admin');
      const box = await b.eval(() => { const r = document.querySelector('.sp-assistant--page').getBoundingClientRect(); return { left: r.left, right: r.right, w: innerWidth, wide: document.documentElement.scrollWidth, small: [...document.querySelectorAll('.sp-assistant-page button')].filter(x => x.offsetParent && x.getBoundingClientRect().height < 40).length }; });
      assert.ok(box.left >= 0 && box.right <= box.w + 0.5 && box.wide <= box.w, JSON.stringify(box)); assert.equal(box.small, 0);
      await shot('admin-ar-phone');
      await b.eval(() => document.querySelector('.sp-assistant-page__guide').scrollIntoView()); await shot('admin-ar-phone-features');
      await b.eval(() => SafePermitTheme.setTheme('light'));
    });

    await t.test('another role is sent to its own workspace', async () => {
      await b.goto('/worker/assistant/');
      assert.equal(await b.eval(() => location.pathname), '/admin/dashboard/');
    });
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); model.server.close(); }
});

test('with the assistant off, the sidebar and the page say nothing that is not there', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5446, env: { Assistant__Enabled: 'false' } });
  const { b, people } = ui;
  try {
    await ui.desktop();
    await b.signIn(people.worker);
    await b.goto('/worker/assistant/');
    await b.until(() => !!document.querySelector('.sp-session-nav [data-sp-nav-id=ai]'), 'sidebar');
    const seen = await b.eval(() => ({ ai: document.querySelector('.sp-session-nav [data-sp-nav-id=ai]').dataset.spNavEn, chat: !!document.querySelector('#assistantChat, .sp-assistant'), text: document.querySelector('.sp-assistant-page__limits').textContent.trim() }));
    assert.deepEqual(seen, { ai: 'Review help', chat: false, text: 'The assistant is not switched on for this installation.' });
  } finally { await ui.stop(); }
});
