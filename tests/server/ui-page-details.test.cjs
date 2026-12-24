'use strict';
/* Small findings of the 2026-12-24 QA round: the browser tab is named in the page's language, the "no task" notice of a new permit starts
   where its language starts, the task pages read all their meetings with one request, the Admin badge is readable in the light theme, and
   the check boxes of a decision and of the settings can be hit on a phone. Real host, real browser, a throwaway database.
   Run: Configuration=Release node --test tests/server/ui-page-details.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const web = path.join(__dirname, '..', '..', 'src', 'SafePermit.Web');

test('every page title has an Arabic wording', () => {
  const ar = JSON.parse(fs.readFileSync(path.join(web, 'wwwroot/shared/locales/ar.json'), 'utf8'));
  const views = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? views(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  const missing = [];
  let titles = 0;
  for (const file of views(path.join(web, 'Views'))) {
    const found = /<title([^>]*)>([^<]*)</.exec(fs.readFileSync(file, 'utf8'));
    if (!found) continue;
    titles++;
    const key = /data-i18n-text="([^"]+)"/.exec(found[1]), title = found[2].trim().replaceAll('&amp;', '&');
    if (title === 'SafePermit') continue; // the name alone
    const arabic = key ? ar.strings[key[1]] : ar.runtime[title] || title.split(' | ').map(part => ar.runtime[part] || '').join(' ');
    if (!/\p{Script=Arabic}/u.test(arabic || '')) missing.push(path.relative(web, file) + ': ' + title);
  }
  assert.ok(titles > 60, 'the titles were read: ' + titles);
  assert.deepEqual(missing, []);
});

test('details of the role pages', { timeout: 600000 }, async t => {
  const ui = await serverUi({ port: 5454 });
  const { b, people } = ui;
  const at = p => '?id=' + p.permitNumber + '&permit=' + p.permitNumber;
  const open = async (url, ready) => { await b.goto(url); await b.until(() => !!(window.SafePermitI18n && window.SafePermitI18n.isReady()), 'dictionary'); if (ready) await b.until(ready, 'page content of ' + url); };
  const box = selector => b.eval(s => { const r = document.querySelector(s).getBoundingClientRect(); return { width: r.width, height: r.height }; }, selector);
  try {
    const review = (await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Replace seal' })).permit;
    const approve = (await ui.permit('PENDING_ADMIN_APPROVAL', { title: 'Weld bracket' })).permit;
    await ui.task({ title: 'First released task' }); await ui.task({ title: 'Second released task' });
    await ui.desktop();

    await t.test('the browser tab follows the page language, both ways', async () => {
      await b.signIn(people.admin);
      for (const [url, english, arabic] of [['/admin/active-permits/', 'Active Permits | SafePermit', 'التصاريح النشطة | SafePermit'],
        ['/admin/messages/', 'Messages | SafePermit', 'الرسائل | SafePermit'], ['/admin/subscription/', 'Subscription & invoices | SafePermit', 'الاشتراك والفواتير | SafePermit']]) {
        await open(url); await ui.language('ar');
        await b.until(t => document.title === t, 'Arabic title of ' + url, arabic).catch(async () => assert.equal(await b.eval(() => document.title), arabic));
        await ui.language('en');
        assert.equal(await b.eval(() => document.title), english);
      }
      await b.goto('/admin/dashboard/'); await b.signOut();
    });

    await t.test('the "no task" notice of a new permit starts where its language starts', async () => {
      await b.signIn(people.worker);
      for (const [language, side] of [['en', 'left'], ['ar', 'right']]) {
        await ui.language(language);
        await open('/worker/create-permit/basic-info/', () => !!document.querySelector('section.wizard-message a'));
        const gap = await b.eval(() => {
          const box = document.querySelector('section.wizard-message').getBoundingClientRect(), range = document.createRange();
          range.selectNodeContents(document.querySelector('section.wizard-message p')); const text = range.getBoundingClientRect();
          return { left: Math.round(text.left - box.left), right: Math.round(box.right - text.right) };
        });
        assert.ok(gap[side] < (side === 'left' ? gap.right : gap.left), language + ' notice: ' + JSON.stringify(gap));
      }
    });

    await t.test('the task pages read the meetings with one request', async () => {
      const requests = () => b.eval(() => performance.getEntriesByType('resource').map(r => new URL(r.name).pathname).filter(p => /^\/api\/tasks\/.*meeting/.test(p)));
      await open('/worker/tasks/', () => document.querySelectorAll('.sp-task-meeting').length >= 2);
      await ui.delay(600);
      assert.deepEqual(await requests(), ['/api/tasks/meetings'], 'worker');
      await b.goto('/worker/dashboard/'); await b.signOut(); await b.signIn(people.supervisor);
      await open('/supervisor/assignments/', () => document.querySelectorAll('.sp-task-meeting button').length >= 2);
      await ui.delay(600);
      assert.deepEqual(await requests(), ['/api/tasks/meetings'], 'supervisor');
      await b.goto('/supervisor/dashboard/'); await b.signOut();
    });

    await t.test('the Admin badge is readable in both themes', async () => {
      await b.signIn(people.admin); await ui.language('en');
      for (const theme of ['light', 'dark']) {
        await open('/admin/users/', () => !!document.querySelector('.admin-role--admin')); await ui.theme(theme); await ui.delay(500);
        const ratio = await b.eval(() => {
          const rgb = value => value.match(/[\d.]+/g).map(Number);
          const light = ([r, g, b]) => { const [x, y, z] = [r, g, b].map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * x + .7152 * y + .0722 * z; };
          const node = document.querySelector('.admin-role--admin'), style = getComputedStyle(node);
          let under = node, back; do { back = rgb(getComputedStyle(under).backgroundColor); under = under.parentElement; } while (under && back[3] === 0);
          const [a, c] = [light(rgb(style.color)), light(back)].sort((x, y) => y - x); return (a + .05) / (c + .05);
        });
        assert.ok(ratio >= 4.5, theme + ' contrast ' + ratio.toFixed(2));
      }
      await ui.theme('light');
    });

    await t.test('check boxes are at least 24 pixels on a phone', async () => {
      await ui.phone();
      const enough = async (selector, where) => { const size = await box(selector); assert.ok(size.width >= 24 && size.height >= 24, where + ' ' + JSON.stringify(size)); };
      await open('/admin/settings/', () => !!document.getElementById('notifyFinalApproval')); await enough('#notifyFinalApproval', 'settings');
      await open('/admin/review-permit/' + at(approve), () => !!document.getElementById('adminConfirmation')); await enough('#adminConfirmation', 'final decision');
      await b.goto('/admin/dashboard/'); await b.signOut(); await b.signIn(people.safety);
      await open('/safety/review-permit/' + at(review), () => !!document.getElementById('safetyConfirmation')); await enough('#safetyConfirmation', 'safety decision');
    });
  } finally { await ui.stop(); }
});
