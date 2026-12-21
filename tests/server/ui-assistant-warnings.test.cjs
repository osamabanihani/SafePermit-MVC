/* Early warnings on the assistant's button and in its panel, on the real host and a real browser. No model is needed.
   Run: Configuration=Release node --test tests/server/ui-assistant-warnings.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('early warnings in the browser', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5355, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1', Assistant__RequestsPerMinute: '100' } });
  const { b } = ui;
  const button = () => b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
  const badge = () => b.eval(() => {
    const n = document.querySelector('.sp-assistant-open__count');
    return { shown: !n.hidden && getComputedStyle(n).display !== 'none', text: n.textContent, name: document.querySelector('.sp-assistant-open').textContent };
  });
  const press = async () => {
    await b.eval(() => document.querySelector('.sp-assistant-open').click());
    await b.until(() => !document.querySelector('.sp-assistant__warnings').hidden, 'warnings button');
    await b.eval(() => document.querySelector('.sp-assistant__warnings').click());
    await b.until(() => document.querySelectorAll('.sp-assistant__record').length > 0 && !document.querySelector('.sp-assistant.is-thinking'), 'warning cards');
  };
  try {
    // Two stops at the same site: one warning.
    const first = (await ui.permit('STOPPED', { title: 'First stopped job' })).permit;
    const second = (await ui.permit('STOPPED', { title: 'Second stopped job' })).permit;
    await ui.desktop();

    for (const [role, home, list] of [['safety', '/safety/dashboard/', '/safety/'], ['supervisor', '/supervisor/dashboard/', '/supervisor/'], ['admin', '/admin/dashboard/', '/admin/']]) {
      await t.test(`${role}: the number is on the button and its permits can be opened`, async () => {
        await b.signIn(ui.people[role]);
        await b.goto(home);
        await button();
        await b.until(() => !document.querySelector('.sp-assistant-open__count').hidden, 'number on the button');
        const shown = await badge();
        assert.equal(shown.text, '1');
        assert.match(shown.name, /early warnings: 1/);
        await press();
        const card = await b.eval(() => {
          const r = document.querySelector('.sp-assistant__record');
          return { text: r.innerText, links: [...r.querySelectorAll('a')].map(a => a.getAttribute('href')), answer: document.querySelector('.sp-assistant__msg--assistant p').textContent,
            again: document.querySelector('.sp-assistant__warnings').hidden };
        });
        assert.match(card.text, /Repeated stops/);
        assert.match(card.text, new RegExp(first.permitNumber));
        assert.match(card.answer, /predict nothing/);
        assert.equal(card.again, true);
        assert.equal(card.links.length, 3, 'the list page and both permits');
        assert.ok(card.links.every(href => href.startsWith(list)), card.links.join(' '));
        // Every link opens a page this account is given.
        for (const href of card.links) {
          await b.goto(href);
          await b.until(() => !!document.querySelector('main'), href);
          assert.equal(await b.eval(() => location.pathname), href.split('?')[0], href);
        }
        await b.signOut();
      });
    }

    await t.test('a permit link shows that permit', async () => {
      await b.signIn(ui.people.safety);
      await b.goto('/safety/dashboard/');
      await button();
      await press();
      const href = await b.eval(n => [...document.querySelectorAll('.sp-assistant__event a')].find(a => a.textContent === n).getAttribute('href'), second.permitNumber);
      await b.goto(href);
      await b.until(n => (document.querySelector('main')?.innerText || '').includes(n), href, second.permitNumber);
      await b.signOut();
    });

    await t.test('a worker has no number and is not asked for one', async () => {
      await b.signIn(ui.people.worker);
      await b.goto('/worker/dashboard/');
      await button();
      await b.eval(() => document.querySelector('.sp-assistant-open').click());
      await b.until(() => document.querySelectorAll('.sp-assistant__chips button').length > 0, 'suggestions');
      assert.equal((await badge()).shown, false);
      assert.equal(await b.eval(() => performance.getEntriesByType('resource').filter(e => e.name.includes('/api/assistant/warnings')).length), 0);
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__warnings').hidden), true);
      await b.signOut();
    });

    await t.test('Arabic, dark, 320px: the number and the panel fit', async () => {
      await b.signIn(ui.people.safety);
      await b.goto('/safety/dashboard/');
      await ui.language('ar');
      await ui.theme('dark');
      await b.command('Emulation.setDeviceMetricsOverride', { width: 320, height: 720, deviceScaleFactor: 1, mobile: false });
      await button();
      await b.until(() => !document.querySelector('.sp-assistant-open__count').hidden, 'number on the button');
      await press();
      const fit = await b.eval(() => {
        const d = document.querySelector('.sp-assistant').getBoundingClientRect();
        const n = document.querySelector('.sp-assistant-open__count').getBoundingClientRect();
        return { inside: d.left >= 0 && d.right <= innerWidth, overflow: document.querySelector('.sp-assistant__log').scrollWidth - document.querySelector('.sp-assistant__log').clientWidth,
          numberInside: n.left >= 0 && n.right <= innerWidth, text: document.querySelector('.sp-assistant__record').innerText };
      });
      assert.equal(fit.inside, true);
      assert.ok(fit.overflow <= 0, 'the log does not scroll sideways: ' + fit.overflow);
      assert.equal(fit.numberInside, true);
      assert.match(fit.text, /إيقافات متكررة/);
      await ui.expectNoCspViolation();
    });
  } finally {
    await ui.stop();
  }
});
