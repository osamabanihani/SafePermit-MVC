/* "What's new?" in the assistant: real host, real browser, a throwaway database and no model.
   Run: Configuration=Release node --test tests/server/ui-assistant-news.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');
const out = path.join(__dirname, '..', '..', 'docs', 'qa', 'news');

test('the latest news tells each role what was recorded, with cards that open', { timeout: 600000 }, async t => {
  fs.mkdirSync(out, { recursive: true });
  const ui = await serverUi({ port: 5451, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1', Assistant__RequestsPerMinute: '200' } });
  const { b } = ui;
  const shot = async name => { await new Promise(done => setTimeout(done, 400)); const r = await b.command('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(r.data, 'base64')); };
  const ask = async question => {
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
    await b.eval(() => { if (!document.querySelector('.sp-assistant').open) document.querySelector('.sp-assistant-open').click(); });
    const before = await b.eval(() => document.querySelectorAll('.sp-assistant__msg--assistant').length);
    await b.eval(q => { const i = document.querySelector('.sp-assistant input[type=text]'); i.value = q; i.form.requestSubmit(); }, question);
    await b.until(n => document.querySelectorAll('.sp-assistant__msg--assistant').length > n && !document.querySelector('.is-waiting'), 'answer', before);
    return b.eval(() => { const m = [...document.querySelectorAll('.sp-assistant__msg--assistant')].pop(); return { text: m.querySelector('p').textContent,
      cards: [...m.querySelectorAll('.sp-assistant__record')].map(r => ({ text: r.innerText, href: r.querySelector('a')?.getAttribute('href'), times: r.querySelectorAll('time').length })) }; });
  };
  try {
    const stopped = (await ui.permit('STOPPED', { title: 'Stopped job' })).permit;
    const returned = (await ui.permit('RETURNED', { title: 'Returned job' })).permit;
    await ui.desktop();
    for (const role of ['worker', 'supervisor', 'safety', 'admin']) {
      await t.test(role + ': what happened, newest first, and each card opens a page of the role', async () => {
        await b.signIn(ui.people[role]);
        await b.goto('/' + role + '/dashboard/');
        const news = await ask("What's new?");
        assert.match(news.text, /^Latest news of the last 24 hours/);
        assert.match(news.text, /Work stopped: 1/); assert.match(news.text, /Returned for correction: 1/);
        const permits = news.cards.filter(c => c.text.startsWith("PTW-"));   // the tasks they came from carry the same titles
        assert.match(permits[0].text, new RegExp(returned.permitNumber)); assert.match(permits[1].text, new RegExp(stopped.permitNumber));
        assert.ok(news.cards.every(c => c.times > 0), 'every card says when');
        assert.doesNotMatch(news.text + news.cards.map(c => c.text).join(), /Gas smell|Clarify/, 'written reasons stay on their pages');
        await shot(role + '-en');
        for (const { href } of news.cards.filter(c => c.href)) {
          assert.ok(href.startsWith('/' + role + '/'), href);
          await b.goto(href); await b.until(() => !!document.querySelector('main'), href);
          assert.equal(await b.eval(() => location.pathname), href.split(/[?#]/)[0]);
        }
        await ui.expectNoCspViolation('news ' + role);
        await b.signOut();
      });
    }
    await t.test('in Arabic, light, dark and on a phone', async () => {
      await b.signIn(ui.people.admin); await ui.language('ar');
      await b.goto('/admin/dashboard/');
      const news = await ask('اعطيني اخر الاخبار');
      assert.match(news.text, /^آخر الأخبار في آخر 24 ساعة/); assert.match(news.text, /إيقاف عمل: 1/);
      await shot('admin-ar');
      await b.eval(() => SafePermitTheme.setTheme('dark')); await shot('admin-ar-dark');
      await ui.phone(); await b.goto('/admin/dashboard/'); await ask('شو الجديد؟');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant').scrollWidth <= document.querySelector('.sp-assistant').clientWidth), true);
      await shot('admin-ar-phone');
    });
  } finally { await ui.stop(); }
});
