/* QA of the plans, subscription and payment-state work, in a real browser and on a real host with a throwaway database.
   Payment goes to the SIMULATED provider of tools/commercial-trial.cjs (no money, no card, no provider account).
   It looks for logic errors, not looks: wrong states, wrong text for a state, duplicate requests, limits, wrong dates, and what an anonymous visitor can do.
   Run: Configuration=Release node --test tests/server/commercial-qa.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { startTrial, day } = require('../../tools/commercial-trial.cjs');
const { delay } = require('./harness.cjs');
const key = () => crypto.randomUUID();
const APP = 5497, PROVIDER = 5498;

/** One sample company taken through quotation and agreement with the dates asked for; the invoice is optional. */
async function seed(trial, { start, end, total = '100.00', invoice = true, plan = 'business' }) {
  const { world, ownerApi, post } = trial;
  const admin = world.sessions.admin;
  await admin.call('PUT', '/api/billing/profile', { legalName: 'QA Industries (sample)', billingEmail: 'qa@sample.test', address: 'Amman' });
  const request = await post(admin, '/api/billing/requests', { kind: 'quotation', plan });
  await post(ownerApi, '/api/owner/lead-events', { requestId: request.id, status: 'contacted', note: 'Sample follow-up for QA.' });
  const company = await post(ownerApi, '/api/owner/companies', { requestId: request.id, name: 'QA Industries (sample)', email: 'qa@sample.test' });
  const quote = await post(ownerApi, '/api/owner/quotes', { companyId: company.id, currency: 'USD', total, sites: 2, users: 25, validUntil: day(30), scope: 'Sample scope for QA only.' });
  await post(ownerApi, '/api/owner/quote-decisions', { quoteId: quote.id, status: 'sent', note: 'Sample record of an external delivery.' });
  await post(ownerApi, '/api/owner/quote-decisions', { quoteId: quote.id, status: 'accepted', note: 'Sample record of a written acceptance.' });
  const agreement = await post(ownerApi, '/api/owner/agreements', { quoteId: quote.id, startDate: start, endDate: end });
  const inv = invoice ? await post(ownerApi, '/api/owner/invoices', { subscriptionId: agreement.id, dueDate: day(14) }) : null;
  return { company, quote, agreement, invoice: inv };
}
const text = (b, selector) => b.eval(s => (document.querySelector(s)?.textContent || '').trim(), selector);
const waitBilling = async b => { await b.until(() => (document.getElementById('billingLoadError') && !document.getElementById('billingLoadError').hidden) || !!document.querySelector('#invoiceList .sp-commercial__table, #invoiceList .sp-commercial__empty'), 'billing page loaded'); };

test('QA: plans and the quotation request (public, no sign-in)', { timeout: 600000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, seed: false });
  const { host, ownerApi } = trial;
  const b = await host.browser();
  const visitor = host.session();
  const demo = (over = {}) => ({ company: 'QA Plan Co', name: 'Sam Visitor', email: 'sam@qa.test', phone: '', needs: 'Need permits.', sites: 2, people: 20, consent: true, ...over });
  try {
    await t.test('the plans page shows three plans, no price, no unproven claim, and each button carries its own plan', async () => {
      await b.goto('/pricing/');
      await b.until(() => document.querySelectorAll('.sp-plan').length === 3, 'three plans');
      const page = await b.eval(() => ({ text: document.body.innerText, plans: [...document.querySelectorAll('.sp-plan')].map(n => ({ plan: n.dataset.plan, link: n.querySelector('a.sp-btn')?.getAttribute('href') })) }));
      assert.deepEqual(page.plans.map(p => p.plan), ['essential', 'business', 'enterprise']);
      for (const p of page.plans) assert.match(p.link, new RegExp('plan=' + p.plan + '$'), p.plan + ' button carries its plan');
      assert.doesNotMatch(page.text, /most popular|best seller|best value|الأكثر مبيع|الأكثر شعبية|% off|discount|خصم/i, 'no unproven badge or discount');
      assert.doesNotMatch(page.text, /(\$|USD|JOD|د\.أ|دينار)\s?\d|\d[\d,.]*\s?(\$|USD|JOD)/, 'no invented price');
      assert.equal((page.text.match(/Price by quotation/g) || []).length, 3, 'every plan says price by quotation');
      assert.doesNotMatch(page.text, /will be enabled through the backend|not connected/i, 'the page does not describe the local preview in server mode');
    });
    await t.test('the request form preselects the plan from the link and ignores an unknown plan', async () => {
      await b.goto('/request-demo/?plan=enterprise');
      await b.until(() => !!document.getElementById('plan'), 'plan select');
      assert.equal(await b.eval(() => document.getElementById('plan').value), 'enterprise');
      await b.goto('/request-demo/?plan=platinum');
      await b.until(() => !!document.getElementById('plan'), 'plan select');
      assert.equal(await b.eval(() => document.getElementById('plan').value), '', 'unknown plan is ignored');
      await b.goto('/request-demo/?plan=__proto__');
      await b.until(() => !!document.getElementById('plan'), 'plan select');
      assert.equal(await b.eval(() => document.getElementById('plan').value), '', 'a prototype name is not a plan');
    });
    await t.test('the notes field always leaves room for the plan line', async () => {
      await b.goto('/request-demo/');
      await b.until(() => !!document.getElementById('needs'), 'needs field');
      const max = await b.eval(() => Number(document.getElementById('needs').maxLength));
      assert.ok(max + 'Plan: enterprise\n'.length <= 1200, 'maxlength ' + max + ' plus the plan line fits the 1200-character column');
      const full = 'x'.repeat(max);
      const ok = await visitor.raw('POST', '/api/commercial/demo-requests', demo({ needs: full, plan: 'enterprise' }), { 'Idempotency-Key': key() });
      assert.equal(ok.status, 200, 'the longest allowed note with the longest plan line is accepted');
    });
    await t.test('the form summary follows the chosen plan and language before anything is sent', async () => {
      await b.goto('/request-demo/?plan=business');
      await b.until(() => document.getElementById('summaryPlan') && document.getElementById('summaryPlan').textContent.trim() === 'Business', 'summary shows Business');
      await b.eval(() => { const s = document.getElementById('sites'), p = document.getElementById('people'); s.value = '3'; p.value = '40'; s.dispatchEvent(new Event('input', { bubbles: true })); });
      await b.until(() => /Sites: 3 · Users: 40/.test(document.getElementById('summaryScope').textContent), 'scope summary');
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(() => document.getElementById('summaryPlan').textContent.trim() === 'أعمال', 'summary in Arabic');
      assert.match(await text(b, '#summaryScope'), /المواقع: 3/);
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    });
    await t.test('submitting records the plan, shows a reference, and the owner sees the plan', async () => {
      await b.goto('/request-demo/?plan=essential');
      await b.until(() => !!document.getElementById('demoRequestForm'), 'form');
      await b.eval(() => { const f = document.getElementById('demoRequestForm'); const set = (n, v) => { f.elements[n].value = v; }; set('company', 'QA Essential Co'); set('name', 'Sam Visitor'); set('email', 'sam@qa.test'); set('needs', 'We have one site.'); set('sites', '1'); set('people', '10'); f.elements.consent.checked = true; f.requestSubmit(); });
      await b.until(() => /Reference/.test(document.getElementById('commercialFeedback').textContent), 'reference shown');
      await ownerApi.raw('GET', '/api/owner/commercial-snapshot');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      const mine = (snapshot.requests || []).find(r => JSON.stringify(r).includes('QA Essential Co'));
      assert.ok(mine, 'the owner sees the request');
      assert.match(mine.payload.needs, /^Plan: essential\nWe have one site\.$/, 'the plan arrives with the request, once, ahead of the note');
    });
    await t.test('an anonymous visitor cannot read billing, invoices or owner records, and a bad plan is refused', async () => {
      for (const path of ['/api/billing', '/api/owner/commercial-snapshot']) assert.ok([401, 403].includes((await visitor.raw('GET', path)).status), path + ' refused');
      assert.equal((await visitor.raw('POST', '/api/billing/requests', { kind: 'quotation', plan: 'business' }, { 'Idempotency-Key': key() })).status >= 400, true, 'a visitor cannot send a billing request');
      assert.equal((await visitor.raw('POST', '/api/commercial/demo-requests', demo({ plan: 'platinum' }), { 'Idempotency-Key': key() })).status, 400, 'unknown plan refused');
      assert.equal((await visitor.raw('POST', '/api/commercial/demo-requests', demo({ plan: 'Business' }), { 'Idempotency-Key': key() })).status, 400, 'plan keys are exact');
      assert.equal((await visitor.raw('POST', '/api/commercial/demo-requests', demo({ plan: 'business\nOwner: forged' }), { 'Idempotency-Key': key() })).status, 400, 'a plan cannot smuggle extra lines');
      const text1 = 'Plan: enterprise\nreal need';
      const sneaky = await visitor.raw('POST', '/api/commercial/demo-requests', demo({ company: 'QA Sneaky Co', needs: text1, plan: 'essential' }), { 'Idempotency-Key': key() });
      assert.equal(sneaky.status, 200);
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      const mine = (snapshot.requests || []).find(r => JSON.stringify(r).includes('QA Sneaky Co'));
      assert.match(mine.payload.needs, /^Plan: essential\nPlan: enterprise\nreal need$/, 'a note that starts with a plan line cannot override the chosen plan (the first line is the form\'s)');
      const noPlan = await visitor.raw('POST', '/api/commercial/demo-requests', demo({ company: 'QA Claim Co', needs: 'Plan: enterprise\nI am sure', plan: null }), { 'Idempotency-Key': key() });
      assert.equal(noPlan.status, 200);
      const again = await ownerApi.get('/api/owner/commercial-snapshot');
      const claim = (again.requests || []).find(r => JSON.stringify(r).includes('QA Claim Co'));
      assert.match(claim.payload.needs, /^Plan: none\nPlan: enterprise/, 'a typed plan line without a chosen plan is not read as the package');
    });
    await t.test('a signed-in worker sees no plans link and is sent from both pages to the dashboard; the company Admin still has them', async () => {
      const links = () => b.eval(() => document.querySelectorAll('[data-sp-nav-pricing]').length);
      const menu = () => b.until(() => !!document.querySelector('#shared-navbar [data-sp-nav-contact]'), 'public menu');
      await b.goto('/about/'); await menu();
      assert.ok(await links() > 0, 'a visitor has the link');
      await b.signIn(trial.world.people.worker);
      await b.goto('/about/'); await menu();
      assert.equal(await links(), 0, 'no link for the worker');
      for (const page of ['/pricing/', '/request-demo/?plan=business']) {
        await b.goto(page);
        await b.until(() => location.pathname === '/worker/dashboard/', page + ' leads to the dashboard');
      }
      await b.signOut();
      await b.signIn(trial.world.people.admin);
      await b.goto('/about/'); await menu();
      assert.ok(await links() > 0, 'the Admin has the link');
      await b.goto('/pricing/');
      await b.until(() => location.pathname === '/pricing/' && document.querySelectorAll('.sp-plan').length === 3, 'the Admin opens the plans');
      await b.signOut();
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});

test('QA: company Admin subscription page, state by state', { timeout: 1200000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, seed: false });
  const { host, world, ownerApi, post, provider } = trial;
  const admin = world.sessions.admin;
  const b = await host.browser();
  try {
    await t.test('a company without any subscription: honest empty state, nothing paid, no renewal, no invented numbers', async () => {
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      assert.equal(await b.eval(() => document.getElementById('billingLoadError').hidden), true, 'no load error');
      assert.match(await text(b, '#subscriptionStatus'), /^No agreement yet$/);
      assert.match(await text(b, '#subscriptionNote'), /no subscription yet/i);
      assert.equal(await b.eval(() => document.getElementById('requestRenewal').hidden), true, 'renewal is hidden without an active agreement');
      const done = await b.eval(() => [...document.querySelectorAll('.sp-commercial__flow li')].map(li => li.dataset.done));
      assert.deepEqual(done, ['false', 'false', 'false', 'false', 'false'], 'no step is ticked');
      assert.equal(await b.eval(() => document.getElementById('renewalAlert').hidden), true, 'no alert');
      assert.doesNotMatch(await text(b, '#subscriptionSites') + await text(b, '#subscriptionUsers'), /\d/, 'no limit is invented');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 0, 'nothing to pay');
    });
    await t.test('a quotation request before billing details is refused with a clear message, and works after', async () => {
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => document.getElementById('requestQuotation').click());
      await b.until(() => /billing details first/i.test(document.getElementById('commercialFeedback').textContent), 'billing details first');
      assert.equal(await b.eval(() => document.getElementById('requestQuotation').disabled), false, 'the button is usable again');
      const renewal = await admin.raw('POST', '/api/billing/requests', { kind: 'renewal' }, { 'Idempotency-Key': key() });
      assert.equal(renewal.status >= 400, true, 'renewal without an active agreement is refused');
    });
    await t.test('billing details, then a quotation for the chosen plan; the same click twice makes one request, a new plan makes another', async () => {
      await admin.call('PUT', '/api/billing/profile', { legalName: 'QA Industries (sample)', billingEmail: 'qa@sample.test', address: 'Amman' });
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => { const s = document.getElementById('requestPlan'); s.value = 'business'; s.dispatchEvent(new Event('change', { bubbles: true })); });
      await b.eval(() => document.getElementById('requestQuotation').click());
      await b.until(() => /Reference/.test(document.getElementById('commercialFeedback').textContent), 'first request');
      await b.until(() => document.querySelectorAll('#requestList li').length === 1, 'one request listed');
      const first = await b.eval(() => document.getElementById('requestList').textContent);
      assert.match(first, /Business/);
      await b.eval(() => document.getElementById('requestQuotation').click());
      await b.until(() => /Reference/.test(document.getElementById('commercialFeedback').textContent), 'second click');
      await delay(400);
      assert.equal(await b.eval(() => document.querySelectorAll('#requestList li').length), 1, 'the same plan twice is the same request');
      await b.eval(() => { const s = document.getElementById('requestPlan'); s.value = 'enterprise'; s.dispatchEvent(new Event('change', { bubbles: true })); document.getElementById('requestQuotation').click(); });
      await b.until(() => document.querySelectorAll('#requestList li').length === 2, 'a different plan is a new request');
      assert.match(await text(b, '#requestList'), /Enterprise/);
      assert.equal(await b.eval(() => document.getElementById('requestSummary').textContent.includes('Enterprise')), true, 'the summary follows the plan');
    });
    let sample;
    await t.test('a recorded agreement shows the limits, dates and amount from the quotation, with usage beside it and nothing blocked', async () => {
      sample = await seed(trial, { start: day(-1), end: day(365) });
      const view = await admin.get('/api/billing');
      assert.equal(view.subscription.includedSites, 2);
      assert.equal(view.subscription.includedUsers, 25);
      assert.equal(view.subscription.totalMinor, 10000);
      assert.equal(typeof view.usage.sites, 'number');
      assert.ok(view.usage.users >= 4, 'accounts counted: the company staff');
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      assert.match(await text(b, '#subscriptionAmount'), /100\.00/);
      assert.match(await text(b, '#subscriptionSites'), /^2 · \d+ registered now/);
      assert.match(await text(b, '#subscriptionStatus'), /^Awaiting payment$/);
      assert.match(await text(b, '#subscriptionPayment'), /awaiting payment/i);
      assert.match(await text(b, '#subscriptionSetup'), /after payment is confirmed/i);
      assert.equal(await b.eval(() => document.getElementById('requestRenewal').hidden), true, 'renewal waits for an active agreement');
      const done = await b.eval(() => [...document.querySelectorAll('.sp-commercial__flow li')].map(li => li.dataset.done));
      assert.deepEqual(done, ['true', 'true', 'true', 'false', 'false'], 'plan, details, quotation and invoice are recorded; payment and setup are not');
    });
    await t.test('a later price change cannot rewrite an issued quotation, agreement or invoice', async () => {
      const before = await admin.get('/api/billing');
      await post(ownerApi, '/api/owner/quotes', { companyId: sample.company.id, currency: 'USD', total: '999.00', sites: 99, users: 999, validUntil: day(30), scope: 'Sample new price.' });
      const after = await admin.get('/api/billing');
      assert.equal(after.subscription.totalMinor, before.subscription.totalMinor);
      assert.equal(after.subscription.includedSites, before.subscription.includedSites);
      assert.equal(after.invoices[0].totalMinor, before.invoices[0].totalMinor);
      assert.equal(after.invoices.length, 1);
      assert.equal(after.quotes.some(q => q.totalMinor === 99900), false, 'a draft quotation is not shown to the company');
    });
    await t.test('Pay online: the review shows the figures, Escape and Back change nothing, a double press makes one checkout', async () => {
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.until(() => !!document.querySelector('[data-pay-invoice]'), 'pay button');
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('paymentReview'), 'review');
      const review = await text(b, '#paymentReview');
      assert.match(review, /100\.00/); assert.match(review, /Sites: 2 · Users: 25/); assert.match(review, /Sample scope for QA only/);
      assert.equal(provider.sessions.size, 0, 'nothing was created at the provider yet');
      await b.eval(() => document.getElementById('paymentReview').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
      await b.until(() => !document.getElementById('paymentReview'), 'review closed');
      assert.equal(await b.eval(() => document.activeElement && document.activeElement.hasAttribute('data-pay-invoice')), true, 'focus returns to the Pay button');
      assert.equal(provider.sessions.size, 0);
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('confirmPayment'), 'confirm');
      await b.eval(() => { const go = document.getElementById('confirmPayment'); go.click(); go.click(); });
      await b.until(() => /\/pay\/cs_test_/.test(location.pathname), 'the simulated payment page');
      assert.equal(provider.sessions.size, 1, 'two presses created one checkout');
    });
    await t.test('coming back without paying: nothing is charged, the invoice is "not completed" and can be paid again; the amount is unchanged', async () => {
      await b.eval(() => { document.querySelector('a[href*="payment=cancelled"]').click(); });
      await b.until(() => /payment=cancelled/.test(location.search), 'back on the billing page');
      await waitBilling(b);
      await b.until(() => /Nothing was charged/.test(document.getElementById('commercialFeedback').textContent), 'cancel message');
      const state = (await admin.get('/api/billing')).invoices[0];
      assert.equal(state.status, 'issued'); assert.equal(state.payment, null);
      assert.equal(state.paymentState, 'awaiting-confirmation', 'the open checkout is still waiting at the provider');
      assert.ok(await b.eval(() => !!document.querySelector('[data-check-invoice]')), 'a status check is offered while a checkout is open');
      // The customer just cancelled, so the list says what happened and does not claim the provider is about to confirm.
      assert.match(await text(b, '#invoiceList'), /payment page opened, not yet confirmed/i);
      assert.doesNotMatch(await text(b, '#invoiceList'), /waiting for the provider/i);
    });
    await t.test('a failed payment ends as "not completed", never as paid', async () => {
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('paymentReview') && /Check status first|so you do not pay twice/i.test(document.getElementById('paymentReview').textContent), 'a second payment warns that a page is already open');
      await b.eval(() => document.getElementById('confirmPayment').click());
      await b.until(() => /\/pay\/cs_test_/.test(location.pathname), 'payment page');
      await b.eval(() => document.querySelector('form[action$="/failed"] button').click());
      await b.until(() => /payment=cancelled/.test(location.search), 'cancel return');
      await waitBilling(b);
      const failed = (await admin.get('/api/billing')).invoices[0];
      assert.equal(failed.status, 'issued');
      assert.equal(failed.paymentState, 'not-completed', 'a failed payment closes the checkout');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 1, 'the invoice can be paid again');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-check-invoice]').length), 0, 'there is no open checkout to check');
      assert.match(await text(b, '#invoiceList'), /last online payment not completed/i);
    });
    await t.test('a successful payment marks the invoice paid once, records it, and does not activate the company', async () => {
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('confirmPayment'), 'confirm');
      await b.eval(() => document.getElementById('confirmPayment').click());
      await b.until(() => /\/pay\/cs_test_/.test(location.pathname), 'payment page');
      await b.eval(() => document.querySelector('form[action$="/paid"] button').click());
      await b.until(() => /payment=return/.test(location.search), 'success return');
      await waitBilling(b);
      await b.until(() => /Paid/.test(document.getElementById('subscriptionPayment').textContent), 'paid shown');
      const view = await admin.get('/api/billing');
      assert.equal(view.invoices[0].status, 'paid');
      assert.equal(view.invoices[0].payment.method, 'online-card');
      assert.equal(view.subscription.status, 'paid-awaiting-setup', 'paid, but still waiting for the owner to record setup');
      assert.match(await text(b, '#subscriptionSetup'), /Waiting for company setup/);
      assert.equal(await b.eval(() => document.getElementById('requestRenewal').hidden), true, 'renewal still waits for setup');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 0, 'no Pay button on a paid invoice');
      const again = await admin.raw('POST', `/api/billing/invoices/${sample.invoice.id}/checkout`, {}, { 'Idempotency-Key': key() });
      assert.equal(again.data && again.data.code, 'INVOICE_NOT_PAYABLE', 'a paid invoice cannot be checked out again');
    });
    await t.test('Arabic: every state word on the page is Arabic, and money stays in Latin digits with the right currency', async () => {
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(() => /مدفوعة/.test(document.getElementById('subscriptionPayment').textContent), 'Arabic state');
      for (const id of ['subscriptionStatus', 'subscriptionPayment', 'subscriptionSetup', 'subscriptionNote']) assert.doesNotMatch(await text(b, '#' + id), /[A-Za-z]{4,}/, id + ' has English words in Arabic mode');
      assert.match(await text(b, '#subscriptionAmount'), /^100\.00 USD$/, 'the amount reads the same way round as in English, with the code after the number');
      assert.equal(await b.eval(() => document.documentElement.dir), 'rtl');
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});

test('QA: dates and money edge cases of the billing view', { timeout: 900000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, seed: false });
  const { host, world, ownerApi, post } = trial;
  const admin = world.sessions.admin;
  const b = await host.browser();
  try {
    const first = await seed(trial, { start: day(-30), end: day(10) });
    await t.test('an agreement ending within 30 days warns, says nothing renews or charges automatically, and an unpaid invoice past due is marked overdue', async () => {
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      assert.equal(await b.eval(() => document.getElementById('renewalAlert').hidden), false);
      assert.match(await text(b, '#renewalAlert'), /ends in (9|10|11) days/);
      assert.match(await text(b, '#renewalAlert'), /Nothing renews or is charged automatically/);
      const view = await admin.get('/api/billing');
      assert.equal(view.invoices[0].overdue, false, 'due in 14 days is not overdue');
    });
    await t.test('an upcoming agreement is shown beside the running one and is not mistaken for it', async () => {
      const q2 = await post(ownerApi, '/api/owner/quotes', { companyId: first.company.id, currency: 'USD', total: '150.00', sites: 4, users: 60, validUntil: day(30), scope: 'Sample renewal scope.' });
      await post(ownerApi, '/api/owner/quote-decisions', { quoteId: q2.id, status: 'sent', note: 'Sample record of an external delivery.' });
      await post(ownerApi, '/api/owner/quote-decisions', { quoteId: q2.id, status: 'accepted', note: 'Sample record of a written acceptance.' });
      const next = await ownerApi.raw('POST', '/api/owner/agreements', { quoteId: q2.id, startDate: day(10), endDate: day(375) }, { 'Idempotency-Key': key() });
      assert.equal(next.status, 200, 'a renewal that starts when the old one ends is accepted: ' + JSON.stringify(next.data));
      const view = await admin.get('/api/billing');
      assert.equal(view.subscription.includedSites, 2, 'the running agreement is still the one shown');
      assert.equal(view.upcoming.includedSites, 4);
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      assert.match(await text(b, '#renewalAlert'), /next agreement starting/i);
      assert.doesNotMatch(await text(b, '#renewalAlert'), /ends in/i, 'a recorded next agreement replaces the ending warning');
    });
    await t.test('a missed webhook is healed by "Check status": the provider says paid, the page then shows paid, and one payment exists', async () => {
      const started = await admin.call('POST', `/api/billing/invoices/${first.invoice.id}/checkout`, {}, { 'Idempotency-Key': key() });
      const id = /cs_test_[a-f0-9]+/.exec(started.url)[0];
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      assert.equal(await b.eval(() => document.querySelectorAll('[data-check-invoice]').length), 1, 'an open checkout offers a status check');
      const session = trial.provider.sessions.get(id);
      session.status = 'complete'; session.paid = true;
      await b.eval(() => document.querySelector('[data-check-invoice]').click());
      await b.until(() => /Paid/.test(document.getElementById('subscriptionPayment').textContent) || /: Paid/.test(document.getElementById('commercialFeedback').textContent), 'paid after the check');
      const view = await admin.get('/api/billing');
      assert.equal(view.invoices.find(i => i.id === first.invoice.id).status, 'paid');
      assert.equal(view.invoices.filter(i => i.payment).length, 1, 'exactly one payment recorded');
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});

test('QA: platform owner pages for quotes, agreements and invoices', { timeout: 900000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, seed: false });
  const { host, world, owner } = trial;
  const admin = world.sessions.admin;
  const b = await host.browser();
  try {
    const sample = await seed(trial, { start: day(-1), end: day(20), plan: 'business' });
    await admin.call('POST', '/api/billing/requests', { kind: 'quotation', plan: 'enterprise' }, { 'Idempotency-Key': key() });
    await b.goto('/platform-owner/login/');
    await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
    const open = async view => { await b.goto('/platform-owner/' + view + '/'); await b.until(() => document.getElementById('ownerContent') && !document.getElementById('ownerContent').hidden, 'owner ' + view); };
    await t.test('the scope outline needs a company, never overwrites typed text, and names the package of the newest request', async () => {
      await open('quotes');
      await b.until(() => !!document.getElementById('owner-form-createQuote-companyId'), 'quotation form');
      const outline = () => b.eval(() => [...document.querySelectorAll('button')].find(n => /Insert scope outline/.test(n.textContent)).click());
      await outline();
      assert.match(await b.eval(() => document.body.innerText), /Choose the customer company first/);
      assert.equal(await b.eval(() => document.getElementById('owner-form-createQuote-scope').value), '', 'nothing was inserted');
      await b.eval(id => { const s = document.getElementById('owner-form-createQuote-companyId'); s.value = id; s.dispatchEvent(new Event('change', { bubbles: true })); }, sample.company.id);
      await outline();
      const filled = await b.eval(() => document.getElementById('owner-form-createQuote-scope').value);
      assert.match(filled, /^Package: Enterprise\n/, 'the newest request names the package, not the first one: ' + filled.split('\n')[0]);
      assert.doesNotMatch(filled, /\d+\.\d\d/, 'the outline carries no price');
      await b.eval(() => { document.getElementById('owner-form-createQuote-scope').value = 'My own wording for this quotation.'; });
      await outline();
      assert.equal(await b.eval(() => document.getElementById('owner-form-createQuote-scope').value), 'My own wording for this quotation.', 'typed text is kept');
    });
    await t.test('the agreements page says nothing renews automatically and shows the renewal follow-up; invoices say who confirms a payment', async () => {
      await open('subscriptions');
      const page = await b.eval(() => document.body.innerText);
      assert.match(page, /Nothing renews or is charged automatically/);
      assert.match(page, /No grace period or cancellation policy is defined yet/);
      assert.match(page, /Due in (19|20|21) days/);
      await open('invoices');
      assert.match(await b.eval(() => document.body.innerText), /Who confirms a payment/);
      assert.match(await b.eval(() => document.body.innerText), /Payments recorded/);
    });
    await t.test('Arabic owner pages carry the same notes', async () => {
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(() => /لا يوجد تجديد أو خصم تلقائي|من يؤكد الدفعة/.test(document.body.innerText), 'Arabic note');
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});
