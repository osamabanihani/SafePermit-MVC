/* Phase 9: the Content Security Policy must not break the site. Every page below is opened in a real browser against the real host and any
   `securitypolicyviolation` event (a blocked script, style, image, font, connection or form) fails the test.
   Run: Configuration=Release node --test tests/server/csp.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startHost, delay } = require('./harness.cjs');

test('the Content Security Policy blocks nothing the site needs', { timeout: 600000 }, async t => {
  const host = await startHost({ port: 5315 });
  const owner = host.createOwner();
  const world = await host.company();
  const b = await host.browser();
  const { permit } = await host.permitAt(world, 'ACTIVE', { title: 'Weld pump bracket' });
  try {
    await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI+' '+(e.sourceFile||'')+':'+e.lineNumber));" });
    const visit = async (route, label) => {
      await b.goto(route); await delay(500);
      const violations = await b.eval(() => window.__csp || []);
      assert.deepEqual(violations, [], `${label || route}: policy violations`);
    };
    const headers = await (await fetch(host.origin + '/')).headers;
    assert.match(headers.get('content-security-policy'), /default-src 'self'/);

    await t.test('public pages', async () => {
      for (const route of ['/', '/auth/login/', '/pricing/', '/request-demo/', '/contact/', '/resources/', '/roles/', '/permit-verify/?t=x', '/platform-owner/login/', '/auth/reset-password/?mode=forgot']) await visit(route);
    });

    await t.test('every role workspace', async () => {
      const pages = {
        worker: ['/worker/dashboard/', '/worker/tasks/', '/worker/permits/', '/worker/create-permit/basic-info/?task=none'],
        supervisor: ['/supervisor/dashboard/', '/supervisor/assignments/', '/supervisor/history/'],
        safety: ['/safety/dashboard/', '/safety/review-queue/', '/safety/history/'],
        admin: ['/admin/dashboard/', '/admin/users/', '/admin/pending-permits/', '/admin/subscription/', '/admin/active-permits/'],
      };
      for (const [role, routes] of Object.entries(pages)) {
        await b.signIn(world.people[role]);
        for (const route of routes) await visit(route, role + ' ' + route);
        await b.signOut();
      }
    });

    await t.test('a permit page, its QR dialog and the verification page', async () => {
      await b.signIn(world.people.worker);
      await visit('/worker/permits/?q=' + permit.permitNumber.toLowerCase());
      await b.until(() => !!document.querySelector('#permitTableBody tr:not(.is-hidden) .permit-open'), 'the permit in the list');
      await visit('/worker/permit-details/?id=' + permit.permitNumber);
      await b.until(() => !!document.querySelector('.sp-qr-detail-action'), 'QR entry');
      await b.eval(() => document.querySelector('.sp-qr-detail-action').click());
      await b.until(() => !!document.querySelector('.sp-qr-panel img'), 'QR image under the policy');
      const href = await b.eval(() => [...document.querySelectorAll('.sp-qr-panel a')].find(a => !a.hidden).href);
      assert.deepEqual(await b.eval(() => window.__csp), [], 'QR dialog: policy violations');
      await visit(new URL(href).pathname + new URL(href).search, 'verification page');
      await b.until(() => /AUTHORIZED/.test(document.body.innerText), 'verification result');
      await b.goto('/worker/dashboard/'); await b.signOut();
    });

    await t.test('the platform owner workspace', async () => {
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      for (const route of ['/platform-owner/dashboard/', '/platform-owner/requests/', '/platform-owner/companies/', '/platform-owner/quotes/', '/platform-owner/subscriptions/', '/platform-owner/invoices/', '/platform-owner/audit/', '/platform-owner/profile/']) await visit(route);
    });
  } finally { await b.close(); await host.stop(); }
});
