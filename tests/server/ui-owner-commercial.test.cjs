/* Phase 13, batch 3 (Platform Owner and commercial pages): the production-relevant assertions of two legacy browser tests, re-run against the real server and database.
     platform-owner-cycle-browser.test.cjs -> "owner cycle" (the owner forms drive the real commercial API; rules refused by the server; company records untouched; drawer behaviour)
     commercial-pages-browser.test.cjs     -> "commercial pages" (demo request, billing page, translations, phone layout, failure retention, a displayed invoice)
   The three owner UI tests that inject their own fixture repository (readiness, dashboard, dashboard motion) never depended on local data and stay unchanged.
   Run: Configuration=Release node --test tests/server/ui-owner-commercial.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { serverUi } = require('./ui-harness.cjs');

test('platform owner and commercial pages against the real server', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5323 });
  const { b, people, sessions, host } = ui;
  const until = (fn, label, arg) => b.until(fn, label, arg);
  const owner = host.createOwner();
  const ownerApi = host.session();
  const key = () => crypto.randomUUID();
  const own = (path, body, headers) => ownerApi.raw('POST', path, body, headers || { 'Idempotency-Key': key() });
  const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const snapshot = () => ownerApi.get('/api/owner/commercial-snapshot');
  try {
    await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
    await ui.desktop();
    await b.command('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });

    // ------------------------------------------------------------------ commercial pages (public and company Admin)
    await t.test('commercial pages: the pricing link, an idempotent demo request, Arabic and a phone layout', async () => {
      await b.goto('/pricing/');
      await until(() => !!document.querySelector('[data-sp-nav-pricing]'), 'pricing page');
      assert.equal(await b.eval(() => document.querySelector('[data-sp-nav-pricing]').getAttribute('href').endsWith('/pricing/')), true);
      await b.goto('/request-demo/');
      await until(() => !!document.getElementById('demoRequestForm'), 'demo form');
      const fill = () => b.eval(() => { const f = document.getElementById('demoRequestForm'); Object.entries({ company: 'QA Company', name: 'QA Contact', email: 'qa@example.test', people: '20', sites: '1' }).forEach(([k, v]) => { f.elements[k].value = v; }); f.elements.consent.checked = true; f.requestSubmit(); });
      await fill();
      await until(() => /Request received/.test(document.getElementById('commercialFeedback').textContent), 'the server confirms the request');
      assert.equal(await b.eval(() => /browser only/i.test(document.getElementById('commercialFeedback').textContent)), false, 'it no longer claims to be browser-only');
      const countDemo = async () => (await snapshot()).requests.filter(r => r.kind === 'demo' && r.payload.company === 'QA Company').length;
      assert.equal(await countDemo(), 1);
      await b.eval(() => document.getElementById('demoRequestForm').requestSubmit());   // the same form submitted again with the same key
      await ui.delay(600);
      assert.equal(await countDemo(), 1, 'a repeated submit never creates a second request');
      await b.eval(() => { document.getElementById('newRequest').click(); });
      await ui.language('ar');
      assert.match(await b.eval(() => document.querySelector('h1').textContent), /تعرّف/);
      await ui.phone();
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false, 'no sideways scroll on a phone');
      await ui.language('en'); await ui.desktop();
    });

    await t.test('commercial pages: failed saves keep the typed values and say so', async () => {
      await b.goto('/request-demo/');
      await until(() => !!document.getElementById('demoRequestForm'), 'demo form');
      await b.eval(() => { const real = window.fetch; window.fetch = (u, o) => /\/api\/commercial\/demo-requests/.test(String(u)) ? Promise.resolve(new Response('{"code":"X"}', { status: 500 })) : real(u, o); });
      await b.eval(() => { const f = document.getElementById('demoRequestForm'); Object.entries({ company: 'Retain Me', name: 'QA', email: 'qa@example.test', people: '5', sites: '1' }).forEach(([k, v]) => { f.elements[k].value = v; }); f.elements.consent.checked = true; f.requestSubmit(); });
      await until(() => document.getElementById('commercialFeedback').dataset.error === 'true', 'error shown');
      assert.equal(await b.eval(() => document.querySelector('[name=company]').value), 'Retain Me');
      assert.equal((await snapshot()).requests.filter(r => r.payload.company === 'Retain Me').length, 0, 'nothing was saved');
    });

    await t.test('commercial pages: the billing page in Arabic, the missing-details message, the request, and isolation from workers', async () => {
      await b.signIn(people.admin);
      await b.goto('/admin/subscription/');
      await until(() => !!document.getElementById('subscriptionStatus') && document.getElementById('subscriptionStatus').textContent !== '—', 'billing page loaded');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-sp-nav-id="subscription"]').length), 1);
      await ui.language('ar'); await ui.phone();
      assert.match(await b.eval(() => document.getElementById('subscriptionStatus').textContent), /لا يوجد/);
      assert.equal(await b.eval(() => document.getElementById('requestRenewal').hidden), true);
      await b.eval(() => document.getElementById('requestQuotation').click());
      await until(() => /احفظ/.test(document.getElementById('commercialFeedback').textContent), 'details-first message in Arabic');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await ui.language('en'); await ui.desktop();
      await b.eval(() => { const f = document.getElementById('billingProfileForm'); f.elements.legalName.value = 'QA Company'; f.elements.billingEmail.value = 'billing@example.test'; f.requestSubmit(); });
      await until(() => /Billing details saved/.test(document.getElementById('commercialFeedback').textContent), 'profile saved');
      await b.eval(() => document.getElementById('requestQuotation').click());
      await until(() => /Request received/.test(document.getElementById('commercialFeedback').textContent), 'quotation request received');
      assert.equal((await snapshot()).requests.filter(r => r.kind === 'quotation' && r.payload.profile.legalName === 'QA Company').length, 1);
      assert.equal((await sessions.worker.raw('GET', '/api/billing')).status, 403, 'a worker cannot read billing');
      assert.equal((await sessions.supervisor.raw('POST', '/api/billing/requests', { kind: 'quotation' }, { 'Idempotency-Key': key() })).status, 403);
      await b.goto('/admin/dashboard/'); await b.signOut();
    });

    await t.test('commercial pages: an invoice from the server is shown with its amount and the renewal action appears', async () => {
      await b.signIn(people.admin);
      const fixture = await b.command('Page.addScriptToEvaluateOnNewDocument', { source: "window.SafePermitCommercialRepository={mode:'test-fixture',async getBilling(){return {profile:null,subscription:{includedSites:2,renewalDate:'2027-11-04',status:'active'},invoices:[{id:'x',number:'QA-ONLY',dueDate:'2026-12-01',totalMinor:199000,currency:'JOD',status:'issued'}]};}};" });
      await b.goto('/admin/subscription/');
      await until(() => !!document.querySelector('#invoiceList table'), 'invoice table');
      assert.match(await b.eval(() => document.querySelector('#invoiceList table').textContent), /199\.000/);
      assert.equal(await b.eval(() => document.querySelector('[data-commercial-demo]')), null, 'no browser-only notice exists any more');
      assert.equal(await b.eval(() => document.getElementById('requestRenewal').hidden), false);
      assert.deepEqual(b.errors, []);
      await b.command('Page.removeScriptToEvaluateOnNewDocument', { identifier: fixture.identifier });   // the fixture must not leak into the later tests
      await b.goto('/admin/dashboard/'); await b.signOut();
    });

    // ------------------------------------------------------------------ owner cycle through the real forms
    const permitsBefore = (await sessions.admin.get('/api/permits')).length, usersBefore = (await sessions.admin.get('/api/admin/users')).length;
    let ids = {};
    await t.test('owner cycle: separated from company accounts, every step through the owner forms, bad input and wrong order refused by the server', async () => {
      await b.goto('/platform-owner/dashboard/');
      await until(() => /\/platform-owner\/login\//.test(location.pathname), 'signed-out visitor sent to the owner sign-in');
      assert.equal((await sessions.admin.raw('GET', '/api/owner/commercial-snapshot')).status, 403, 'a company Admin session is not an owner session');
      await b.goto('/platform-owner/login/');
      await until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await until(() => /\/platform-owner\/dashboard\//.test(location.pathname) && !document.getElementById('ownerContent').hidden, 'owner dashboard');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-sp-nav-id]').length), 0, 'no company navigation in the owner workspace');
      const go = async (view, id) => {
        await b.goto('/platform-owner/' + view + '/' + (id ? '?id=' + encodeURIComponent(id) : ''));
        await until(() => document.getElementById('ownerContent') && !document.getElementById('ownerContent').hidden, 'owner ' + view);
        assert.equal(await b.eval(() => { const all = [...document.querySelectorAll('[id]')].map(n => n.id); return new Set(all).size === all.length; }), true, 'ids are unique on ' + view);
      };
      const submit = async (method, values) => { await b.eval(({ method, values }) => { const f = document.getElementById('owner-form-' + method); for (const [name, value] of Object.entries(values)) f.elements[name].value = value; f.querySelectorAll('[type=checkbox]').forEach(n => { n.checked = true; }); document.getElementById('ownerFeedback').textContent = ''; f.requestSubmit(); }, { method, values }); await until(() => document.getElementById('ownerFeedback').textContent.trim().length > 0, 'the owner form reported a result (' + method + ')'); };
      const request = (await snapshot()).requests.find(r => r.kind === 'quotation');
      await go('requests', request.id); await submit('updateLead', { status: 'contacted', note: 'QA contacted the billing contact outside the system' });
      await go('companies'); await submit('createCompany', { requestId: request.id, name: 'QA Commercial Company', email: 'billing@example.test' });
      let state = await snapshot(); ids.company = state.companies[0].id;
      const before = JSON.stringify(state);
      const bad = await own('/api/owner/quotes', { companyId: ids.company, currency: 'JOD', total: '199.0001', sites: 1, users: 20, validUntil: day(300), scope: 'QA agreed annual scope and training' });
      assert.equal(bad.status, 400); assert.equal(bad.data.code, 'INVALID_INPUT'); assert.equal(JSON.stringify(await snapshot()), before, 'a refused command changes nothing');
      await go('quotes'); await submit('createQuote', { companyId: ids.company, currency: 'JOD', total: '199.000', sites: '1', users: '20', validUntil: day(300), scope: 'QA annual subscription including training and hosting' });
      state = await snapshot(); ids.quote = state.quotes[0].id;
      assert.equal((await own('/api/owner/agreements', { quoteId: ids.quote, startDate: day(0), endDate: day(365) })).data.code, 'ACCEPT_QUOTE_FIRST');
      await go('quotes', ids.quote); await submit('updateQuote', { status: 'sent', note: 'QA quotation delivered outside this system' });
      await go('quotes', ids.quote); await submit('updateQuote', { status: 'accepted', note: 'QA customer acceptance verified outside this system' });
      await go('subscriptions'); await submit('createSubscription', { quoteId: ids.quote, startDate: day(0), endDate: day(365) });
      state = await snapshot(); ids.subscription = state.subscriptions[0].id;
      assert.equal((await own('/api/owner/setup-confirmations', { subscriptionId: ids.subscription, note: 'QA external setup confirmation verified' })).data.code, 'PAYMENT_FIRST');
      await go('invoices'); await submit('issueInvoice', { subscriptionId: ids.subscription, dueDate: day(30) });
      state = await snapshot(); ids.invoice = state.invoices[0].id;
      const sameKey = key(); const payload = { subscriptionId: ids.subscription, dueDate: day(30) };
      const first = await own('/api/owner/invoices', payload, { 'Idempotency-Key': sameKey }), second = await own('/api/owner/invoices', payload, { 'Idempotency-Key': sameKey });
      assert.equal(first.data.code, 'ALREADY_EXISTS', 'the invoice exists'); assert.equal(second.data.code, 'ALREADY_EXISTS'); assert.equal((await snapshot()).invoices.length, 1);
      await go('invoices', ids.invoice); await submit('recordPayment', { reference: 'QA-TRANSFER-001', paidDate: day(0), note: 'QA full transfer amount verified against external statement' });
      state = await snapshot();
      assert.equal(state.invoices[0].totalMinor, 199000); assert.equal(state.subscriptions[0].status, 'paid-awaiting-setup');
      await go('subscriptions', ids.subscription); await submit('confirmSetup', { note: 'QA setup completed on the separately managed test deployment' });
      assert.equal((await snapshot()).subscriptions[0].status, 'active');
      await go('dashboard');
    });

    await t.test('owner cycle: Arabic dark phone layout, and the mobile menu traps focus, hides the page behind it and returns focus', async () => {
      await b.goto('/platform-owner/invoices/?id=' + ids.invoice);
      await until(() => !document.getElementById('ownerContent').hidden, 'invoice page');
      await ui.phone(); await ui.language('ar'); await ui.theme('dark');
      assert.equal(await b.eval(() => document.documentElement.scrollWidth > innerWidth + 1), false);
      await b.eval(() => document.getElementById('ownerMenuOpen').click());
      assert.equal(await b.eval(() => document.getElementById('ownerMain').inert), true);
      assert.equal(await b.eval(() => document.getElementById('ownerSidebar').getAttribute('aria-modal')), 'true');
      await b.eval(() => document.getElementById('ownerSignOut').focus()); await b.key('Tab');
      assert.equal(await b.eval(() => document.activeElement.closest('#ownerSidebar') !== null), true, 'focus stays inside the open menu');
      await b.key('Escape');
      assert.equal(await b.eval(() => document.getElementById('ownerMain').inert), false);
      assert.equal(await b.eval(() => document.getElementById('ownerSidebar').hidden), true);
      assert.equal(await b.eval(() => document.activeElement.id), 'ownerMenuOpen');
      await ui.language('en'); await ui.theme('light'); await ui.desktop();
    });

    await t.test('owner cycle: the company sees its own result, workers cannot read billing, company records are untouched, and owner code never reaches company pages', async () => {
      const billing = await sessions.admin.get('/api/billing');
      assert.equal(billing.invoices.length, 1); assert.equal(billing.invoices[0].status, 'paid'); assert.equal(billing.subscription.includedSites, 1);
      assert.equal((await sessions.supervisor.raw('GET', '/api/billing')).status, 403);
      assert.equal((await sessions.admin.get('/api/permits')).length, permitsBefore, 'permits untouched by the commercial cycle');
      assert.equal((await sessions.admin.get('/api/admin/users')).length, usersBefore, 'accounts untouched');
      await b.signOut().catch(() => null);
      await b.signIn(people.admin); await b.goto('/admin/subscription/');
      await until(() => !!document.querySelector('#invoiceList table'), 'billing page with the invoice');
      assert.equal(await b.eval(() => typeof window.SafePermitOwnerRepository), 'undefined'); assert.equal(await b.eval(() => typeof window.SafePermitBusinessPreview), 'undefined');
      assert.match(await b.eval(() => document.querySelector('#invoiceList').textContent), /Paid/);
      assert.deepEqual(b.errors, []);
      await ui.expectNoCspViolation('owner and commercial pages');
    });
  } finally { await ui.stop(); }
});
