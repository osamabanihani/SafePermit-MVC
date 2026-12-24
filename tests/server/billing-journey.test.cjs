/* The whole subscription journey by clicking, the way people do it: plans -> request -> company details -> owner records -> payment -> setup.
   Real browser, real host, throwaway database; PayPal is the SIMULATED one of tools/commercial-trial.cjs (no account, no money, no network).
   The first pass is Arabic on a phone, the second checks English on a desktop.
   Run: Configuration=Release node --test tests/server/billing-journey.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { startTrial, day } = require('../../tools/commercial-trial.cjs');
const APP = 5503, PROVIDER = 5504;
const text = (b, selector) => b.eval(s => (document.querySelector(s)?.textContent || '').trim(), selector);
const phone = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, desk = { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false };
const waitBilling = b => b.until(() => !!document.querySelector('#invoiceList .sp-commercial__table, #invoiceList .sp-commercial__empty') && !!document.querySelector('#nextStep h2'), 'billing page loaded');
const language = async (b, lang) => { await b.until(() => !!window.SafePermitI18n && document.readyState === "complete", "page scripts"); await b.eval(l => window.SafePermitI18n.setLanguage(l), lang); await b.until(l => document.documentElement.lang === l, 'language ' + lang, lang); };
/** Words that belong to the page itself: names, references and free text typed by people are left out. */
const strays = (b, host, lang) => b.eval(({ host, lang }) => {
  const root = document.querySelector(host).cloneNode(true);
  root.querySelectorAll('bdi,[dir=auto],.sp-commercial__free,script,style,noscript,option,[hidden]').forEach(n => n.remove());
  const found = root.textContent.replace(/SafePermit|PayPal|CliQ|Sample Works|JavaScript|INV-[\w-]+|\S+@\S+|SIMCAP\w+|\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b|\b[0-9a-f]{8}\b|JOD|USD|UTC/g, '');
  return lang === 'ar' ? (found.match(/[A-Za-z]{3,}/g) || []) : (found.match(/[\u0600-\u06FF]+/g) || []);
}, { host, lang });
const fits = async (b, where) => assert.ok(await b.eval(() => document.documentElement.scrollWidth <= innerWidth + 1), where + ' fits the screen');

test('subscription journey: every stage by clicking, Arabic phone first, then English desktop', { timeout: 1200000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, paypal: true, seed: false });
  const { host, world, owner, ownerApi, provider } = trial;
  const admin = world.sessions.admin, b = await host.browser();
  const size = s => b.command('Emulation.setDeviceMetricsOverride', s);
  const ownerSignIn = async () => {
    await b.signOut().catch(() => {});
    await b.goto('/platform-owner/login/');
    await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
  };
  const adminSignIn = async () => { await b.signOut().catch(() => {}); await b.signIn(world.people.admin); await b.goto('/admin/subscription/'); await waitBilling(b); };
  const ownerReady = view => b.until(v => new RegExp('/platform-owner/' + v + '/').test(location.pathname) && document.getElementById('ownerContent') && !document.getElementById('ownerContent').hidden, 'owner ' + view, view);
  const fill = async (method, values) => {
    await b.eval(({ method, values }) => { const f = document.getElementById('owner-form-' + method); for (const [name, value] of Object.entries(values)) { const n = f.elements[name]; n.value = value; n.dispatchEvent(new Event('input', { bubbles: true })); n.dispatchEvent(new Event('change', { bubbles: true })); } f.querySelectorAll('[type=checkbox]').forEach(n => { n.checked = true; }); document.getElementById('ownerFeedback').textContent = ''; f.requestSubmit(); }, { method, values });
    await b.until(() => /تم الحفظ|Saved/.test(document.getElementById('ownerFeedback').textContent), method + ' saved');
  };
  const follow = async (view, form) => { await b.eval(() => document.querySelector('#ownerNext a').click()); await ownerReady(view); if (form) await b.until(id => { const f = document.getElementById(id); return !!f && (!f.closest('details') || f.closest('details').open); }, form + ' is open', 'owner-form-' + form); };
  try {
    await size(phone);
    await t.test('plans page: a plan leads to a request that speaks about a quotation, with messages in the page language', async () => {
      await b.goto('/pricing/'); await language(b, 'ar');
      await fits(b, 'plans'); assert.deepEqual(await strays(b, 'main', 'ar'), []);
      await b.eval(() => document.querySelector('.sp-plan[data-plan=business] a.sp-btn').click());
      await b.until(() => /request-demo/.test(location.pathname) && document.getElementById('plan')?.value === 'business', 'request with the plan');
      assert.equal(await b.eval(() => document.documentElement.lang), 'ar', 'the language is kept');
      assert.match(await text(b, 'h1'), /عرض/); assert.doesNotMatch(await b.eval(() => document.querySelector('main').innerText), /إرسال طلب العرض التجريبي/, 'no demonstration wording once a plan was chosen');
      await b.eval(() => { const f = document.getElementById('demoRequestForm'); f.elements.company.value = 'Sample Works'; f.elements.email.value = 'not-an-email'; f.requestSubmit(); });
      await b.until(() => !!document.querySelector('.sp-commercial__error:not([hidden])'), 'field messages');
      const errors = await b.eval(() => [...document.querySelectorAll('.sp-commercial__error:not([hidden])')].map(n => n.textContent));
      assert.ok(errors.length >= 3 && errors.every(e => /[\u0600-\u06FF]/.test(e)), 'messages are Arabic: ' + errors.join(' | '));
      assert.equal(await b.eval(() => document.activeElement.getAttribute('aria-invalid')), 'true', 'focus is on the first field to fix');
      assert.equal(await b.eval(() => document.getElementById('demoRequestForm').elements.company.value), 'Sample Works', 'what was typed is kept');
      await fits(b, 'request');
    });
    await t.test('company: one step is current, details are asked once, and the request moves the page to "waiting"', async () => {
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/?plan=business'); await waitBilling(b); await language(b, 'ar');
      assert.equal(await b.eval(() => document.querySelectorAll('#billingSteps [aria-current=step]').length), 1);
      assert.equal(await b.eval(() => [...document.querySelectorAll('#billingSteps li')].findIndex(li => li.dataset.now)), 1, 'company details are the current step');
      assert.match(await text(b, '#billingSteps li'), /أعمال · لم تُطلب بعد/, 'a chosen plan is not shown as done before it is requested');
      assert.match(await b.eval(() => document.getElementById('billingEmail').value), /@/, 'the account email is offered');
      await b.eval(() => document.getElementById('nextAction').click());
      assert.equal(await b.eval(() => document.activeElement.id), 'legalName', 'the main button leads to the first field');
      await b.eval(() => { const f = document.getElementById('legalName').form; f.elements.billingEmail.value = 'wrong'; f.requestSubmit(); });
      await b.until(() => document.querySelectorAll('.sp-commercial__error:not([hidden])').length === 2, 'two messages');
      assert.equal((await admin.get('/api/billing')).profile, null, 'nothing was saved');
      await b.eval(() => { const f = document.getElementById('legalName').form; f.elements.legalName.value = 'Sample Works'; f.elements.billingEmail.value = 'billing@sample.test'; f.requestSubmit(); });
      await b.until(() => document.querySelector('#billingSteps li:nth-child(2)').dataset.done === 'true', 'details recorded');
      await b.eval(() => document.getElementById('requestQuotation').click());
      await b.until(() => document.getElementById('nextStep').dataset.state === 'wait', 'waiting for the quotation');
      assert.equal(await b.eval(() => document.getElementById('nextAction')), null, 'nothing to press while SafePermit prepares the quotation');
      await fits(b, 'billing'); assert.deepEqual(await strays(b, '[data-commercial-page=billing]', 'ar'), []);
    });
    await t.test('owner: each saved record opens with its next step, and following it reaches the invoice', async () => {
      await ownerSignIn(); await language(b, 'ar');
      await b.goto('/platform-owner/requests/'); await ownerReady('requests');
      await b.eval(() => document.querySelector('[data-record-id]').click());
      await b.until(() => document.activeElement?.id === 'ownerDetailTitle', 'the open record takes focus');
      assert.equal(await b.eval(() => document.getElementById('ownerDetail').compareDocumentPosition(document.querySelector('#ownerContent .sp-owner__section')) & Node.DOCUMENT_POSITION_FOLLOWING), 4, 'the open record is above the list');
      assert.match(await text(b, '#ownerNext'), /خطوتك التالية: تواصل معهم/);
      await b.eval(() => document.getElementById('owner-form-updateLead').requestSubmit());
      await b.until(() => document.querySelectorAll('.sp-owner__field-error').length === 2, 'owner field messages');
      assert.ok((await b.eval(() => [...document.querySelectorAll('.sp-owner__field-error')].map(n => n.textContent))).every(e => /[\u0600-\u06FF]/.test(e)), 'owner messages are Arabic');
      await fill('updateLead', { status: 'contacted', note: 'مكالمة هاتفية مع الشركة' });
      await follow('companies', 'createCompany');
      assert.equal(await b.eval(() => document.getElementById('owner-form-createCompany').elements.name.value), 'Sample Works', 'the company name is not typed again');
      await fill('createCompany', {});
      assert.match(await text(b, '#ownerDetail'), /Sample Works/); assert.match(await text(b, '#ownerNext'), /جهّز عرض سعر/);
      await follow('quotes', 'createQuote');
      await fill('createQuote', { currency: 'USD', total: '100.00', sites: 2, users: 25, validUntil: day(30), scope: 'Annual agreement; setup listed separately.' });
      assert.match(await text(b, '#ownerNext'), /أرسله إلى العميل/);
      assert.equal(await b.eval(() => document.getElementById('owner-form-updateQuote').elements.status.type), 'hidden', 'one possible action needs no list');
      await fill('updateQuote', { note: 'أُرسل العرض بالبريد' });
      assert.match(await text(b, '#ownerNext'), /قيد الانتظار: بانتظار رد العميل/);
      await fill('updateQuote', { status: 'accepted', note: 'وصل القبول المكتوب' });
      await follow('subscriptions', 'createSubscription');
      await fill('createSubscription', { startDate: day(0), endDate: day(365) });
      await follow('invoices', 'issueInvoice');
      await fill('issueInvoice', { dueDate: day(14) });
      assert.match(await text(b, '#ownerNext'), /بانتظار دفع العميل/);
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-owner__related li').length), 5, 'request, customer, quotation, agreement and invoice are linked');
      await fits(b, 'owner invoice'); assert.deepEqual(await strays(b, '#ownerContent', 'ar'), []);
      await b.goto('/platform-owner/requests/'); await ownerReady('requests'); await b.eval(() => document.querySelector('[data-record-id]').click());
      await b.until(() => !!document.getElementById('ownerNext'), 'request open again');
      assert.match(await text(b, '#ownerNext'), /بانتظار دفع العميل/); assert.match(await b.eval(() => document.querySelector('#ownerNext a').getAttribute('href')), /invoices\//, 'the button opens the record the sentence speaks about');
      assert.ok(await b.eval(() => [...document.querySelectorAll('#ownerContent caption')].every(n => n.getBoundingClientRect().width <= 1)), 'table captions are for screen readers only');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      assert.deepEqual([snapshot.companies.length, snapshot.quotes.length, snapshot.subscriptions.length, snapshot.invoices.length, snapshot.payments.length], [1, 1, 1, 1, 0], 'one record each, nothing paid');
    });
    await t.test('company: cancelling at PayPal comes back in Arabic, says nothing was charged and can be retried; a refresh keeps it unpaid', async () => {
      await adminSignIn(); await language(b, 'ar');
      const invoice = (await admin.get('/api/billing')).invoices[0];
      assert.match(await text(b, '#nextStep'), /ادفع فاتورتك/); assert.match(await text(b, '#nextStep'), /100\.00 USD/);
      await b.eval(() => document.getElementById('nextAction').click());
      await b.until(() => !!document.getElementById('paymentReview'), 'payment panel');
      assert.match(await text(b, '#paymentReview'), new RegExp(invoice.number)); assert.equal(await b.eval(() => document.getElementById('nextStep').hidden), true, 'one main action at a time');
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('[name=paymentMethod]')].map(n => n.value)), ['online', 'bank'], 'only the methods that are set up');
      assert.doesNotMatch(await text(b, '#paymentReview'), /بطاقة بنكية/, 'the card is not offered while it is not set up');
      await b.eval(() => document.querySelector('[name=paymentMethod][value=bank]').click());
      assert.equal(await b.eval(() => document.getElementById('confirmPayment').hidden), true, 'a bank transfer has nothing to confirm here');
      assert.match(await text(b, '#paymentMethodNote'), /تتحقق SafePermit/);
      await b.eval(() => document.querySelector('[name=paymentMethod][value=online]').click());
      await b.eval(() => document.getElementById('confirmPayment').click());
      await b.until(() => /\/paypal\/pay\/SIMORDER/.test(location.pathname), 'the simulated PayPal page');
      await b.eval(() => document.querySelector('form[action$="/cancel"] button').click());
      await b.until(() => /payment=cancelled/.test(location.search), 'back'); await waitBilling(b);
      assert.equal(await b.eval(() => document.documentElement.lang + document.documentElement.dir), 'arrtl', 'still Arabic');
      assert.match(await text(b, '#commercialFeedback'), /أُلغي الدفع\. لم يُخصم أي مبلغ/);
      assert.match(await text(b, '#nextAction'), /حاول الدفع مجددًا/);
      await b.goto('/admin/subscription/'); await waitBilling(b);
      assert.match(await text(b, '#nextStep h2'), /هل أكملت هذه الدفعة/, 'after a refresh the page asks to check first');
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'issued');
    });
    await t.test('company: a confirmed payment shows its reference, removes the pay button and leaves setup as the next, separate step', async () => {
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('confirmPayment'), 'panel'); await b.eval(() => document.getElementById('confirmPayment').click());
      await b.until(() => /\/paypal\/pay\/SIMORDER/.test(location.pathname), 'the simulated PayPal page');
      await b.eval(() => document.querySelector('form[action$="/approve"] button').click());
      await b.until(() => /payment=return/.test(location.search), 'return'); await waitBilling(b);
      const paid = (await admin.get('/api/billing')).invoices[0];
      assert.equal(paid.status, 'paid');
      await b.until(() => /تأكد الدفع/.test(document.getElementById('commercialFeedback').textContent), 'confirmation');
      assert.ok((await text(b, '#commercialFeedback')).includes(paid.payment.reference), 'the message names the payment reference');
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice],#nextAction').length), 0);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#billingSteps li')].map(li => li.dataset.done)), ['true', 'true', 'true', 'true', 'false'], 'paid is not set up');
      await fits(b, 'paid'); assert.deepEqual(await strays(b, '[data-commercial-page=billing]', 'ar'), []);
      assert.equal(provider.pay.calls.filter(c => c === 'capture').length, 1, 'captured once');
    });
    await t.test('owner, English desktop: the payment reads as confirmed by PayPal, each currency has its own row, and setup makes the subscription active', async () => {
      await size(desk); await ownerSignIn(); await language(b, 'en');
      await b.goto('/platform-owner/invoices/'); await ownerReady('invoices');
      assert.match(await text(b, '#ownerContent .sp-owner__section'), /PayPal, confirmed by PayPal/);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('.sp-owner__collected tbody tr')].map(r => [...r.children].map(c => c.textContent.trim()))), [['USD', '$100.00', '$0.00', '$0.00']], 'provider-confirmed and owner-recorded money are separate');
      await b.eval(() => document.querySelector('[data-record-id]').click());
      await b.until(() => !!document.getElementById('ownerNext'), 'invoice open');
      assert.equal(await b.eval(() => document.getElementById('owner-form-recordPayment')), null, 'a paid invoice offers no second payment');
      await follow('subscriptions', 'confirmSetup');
      await fill('confirmSetup', { note: 'Workspace prepared and confirmed by the company.' });
      assert.match(await text(b, '#ownerNext'), /Nothing is waiting/);
      assert.deepEqual(await strays(b, '#ownerContent', 'en'), []);
      await b.goto('/platform-owner/audit/'); await ownerReady('audit');
      assert.doesNotMatch(await text(b, '#ownerContent'), /preview|local/i); assert.match(await text(b, '#ownerContent'), /Company setup recorded/);
      await language(b, 'ar'); assert.match(await text(b, '#ownerContent'), /أكد باي بال اكتمال الدفع/, 'system notes are shown in Arabic');
      assert.ok((await ownerApi.get('/api/owner/commercial-snapshot')).audit.some(e => e.note === 'Paid online through PayPal; PayPal reported the capture completed.'), 'the stored audit text is unchanged');
      await adminSignIn(); await language(b, 'en');
      assert.match(await text(b, '#nextStep'), /Your subscription is active/); assert.deepEqual(await strays(b, '[data-commercial-page=billing]', 'en'), []);
      assert.deepEqual(await b.eval(() => [...document.querySelectorAll('#billingSteps li')].map(li => li.dataset.done)), ['true', 'true', 'true', 'true', 'true']);
    });
    await t.test('the browser Back button and a second visit never repeat a payment, and a typed return address changes nothing', async () => {
      await b.goto('/pricing/'); await b.eval(() => history.back()); await b.until(() => /admin\/subscription/.test(location.pathname), 'back'); await waitBilling(b);
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 0);
      await b.goto('/admin/subscription/?payment=cancelled'); await waitBilling(b);
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'paid', 'a typed return address changes nothing');
      assert.match(await text(b, '#nextStep'), /Your subscription is active/);
    });
    await t.test('access: company roles cannot read owner records, and only the company Admin reads billing', async () => {
      for (const role of ['admin', 'supervisor', 'safety', 'worker']) assert.equal((await world.sessions[role].raw('GET', '/api/owner/commercial-snapshot')).status, 403, role + ' is not the owner');
      for (const role of ['supervisor', 'safety', 'worker']) assert.equal((await world.sessions[role].raw('GET', '/api/billing')).status, 403, role + ' does not read billing');
      assert.equal((await ownerApi.raw('GET', '/api/billing')).status, 403, 'the owner does not open the company’s own page');
      assert.deepEqual(b.errors, []);
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});

test('a visitor’s request from the plans page reaches a payable invoice only after the owner links the company’s own account', { timeout: 600000 }, async () => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, paypal: true, seed: false });
  const { host, world, owner, ownerApi, post } = trial;
  const admin = world.sessions.admin, b = await host.browser();
  try {
    await b.goto('/request-demo/?plan=business'); await b.until(() => !!document.getElementById('demoRequestForm') && document.getElementById('plan').value === 'business', 'request form');
    await b.eval(() => { const f = document.getElementById('demoRequestForm').elements; f.company.value = 'Sample Works'; f.name.value = 'Sam Visitor'; f.email.value = 'sam@sample.test'; f.sites.value = '2'; f.people.value = '25'; f.consent.checked = true; f.company.form.requestSubmit(); });
    await b.until(() => /Reference/.test(document.getElementById('commercialFeedback').textContent), 'request recorded');
    const lead = (await ownerApi.get('/api/owner/commercial-snapshot')).requests[0];
    await post(ownerApi, '/api/owner/lead-events', { requestId: lead.id, status: 'contacted', note: 'Sample follow-up call.' });
    const company = await post(ownerApi, '/api/owner/companies', { requestId: lead.id, name: 'Sample Works', email: 'sam@sample.test' });
    const quote = await post(ownerApi, '/api/owner/quotes', { companyId: company.id, currency: 'USD', total: '100.00', sites: 2, users: 25, validUntil: day(30), scope: 'Sample scope, agreed 24 Dec 2026.' });
    for (const status of ['sent', 'accepted']) await post(ownerApi, '/api/owner/quote-decisions', { quoteId: quote.id, status, note: 'Sample record of the answer.' });
    const agreement = await post(ownerApi, '/api/owner/agreements', { quoteId: quote.id, startDate: day(0), endDate: day(365) });
    await post(ownerApi, '/api/owner/invoices', { subscriptionId: agreement.id, dueDate: day(14) });
    await admin.call('PUT', '/api/billing/profile', { legalName: 'Sample Works', billingEmail: 'sam@sample.test', address: 'Amman' });
    await post(admin, '/api/billing/requests', { kind: 'quotation', plan: 'business' });
    assert.equal((await admin.get('/api/billing')).invoices.length, 0, 'the same name and email link nothing by themselves');
    await b.goto('/platform-owner/login/'); await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
    await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
    await b.goto('/platform-owner/invoices/'); await b.until(() => !!document.querySelector('[data-record-id]'), 'invoices'); await b.eval(() => document.querySelector('[data-record-id]').click());
    await b.until(() => /cannot see this invoice yet/.test(document.getElementById('ownerNext')?.textContent || ''), 'the invoice says the company does not see it yet');
    await b.goto('/platform-owner/companies/'); await b.until(() => !!document.querySelector('[data-record-id]'), 'customers'); await b.eval(() => document.querySelector('[data-record-id]').click());
    await b.until(() => !!document.getElementById('owner-form-linkBilling'), 'the open customer offers the link');
    assert.match(await text(b, '#ownerDetail'), /Billing not linked/);
    await b.eval(() => { const f = document.getElementById('owner-form-linkBilling'); f.elements.requestId.selectedIndex = f.elements.requestId.options.length - 1; f.elements.note.value = 'Confirmed by phone with the company.'; f.querySelectorAll('[type=checkbox]').forEach(n => { n.checked = true; }); f.requestSubmit(); });
    await b.until(() => /Billing linked/.test(document.getElementById('ownerDetail').textContent), 'linked');
    await b.signOut().catch(() => {}); await b.signIn(world.people.admin); await b.goto('/admin/subscription/'); await waitBilling(b); await language(b, 'ar');
    assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 1, 'the company can now pay its invoice');
    // Drawn order, not only the characters: the number stands to the left of the currency code everywhere on the page.
    const drawn = await b.eval(() => [...document.querySelectorAll('[data-commercial-page=billing] bdi')].filter(n => n.textContent === '100.00 USD' && n.checkVisibility()).map(n => { const at = (from, to) => { const r = document.createRange(); r.setStart(n.firstChild, from); r.setEnd(n.firstChild, to); return r.getBoundingClientRect().left; }; return at(0, 6) < at(7, 10); }));
    assert.ok(drawn.length >= 4 && drawn.every(Boolean), 'amounts read one way round: ' + drawn);
    assert.equal(await b.eval(() => (document.querySelector('[data-commercial-page=billing]').innerText.match(/100\.00 USD/g) || []).length), drawn.length, 'no amount is left outside its own direction');
    // The agreed terms are the parties' own words: the page translation must not touch them, dates included.
    await b.eval(() => document.querySelector('[data-pay-invoice]').click()); await b.until(() => /Sample scope/.test(document.getElementById('paymentReview')?.textContent || ''), 'payment review');
    for (const selector of ['#subscriptionScope', '#paymentReview', '#quoteList']) assert.match(await text(b, selector), /Sample scope, agreed 24 Dec 2026\./, selector + ' keeps the agreed text as written');
    // Two later terms: the first is settled, the one after it is not. It is still "a later agreement", not the current one.
    const settle = invoiceId => post(ownerApi, '/api/owner/manual-transfers', { invoiceId, reference: 'SAMPLE-' + invoiceId.slice(0, 8), paidDate: day(0), note: 'Sample full transfer checked.' });
    await settle((await ownerApi.get('/api/owner/commercial-snapshot')).invoices[0].id);
    for (const [from, to, paid] of [[366, 730, true], [731, 1095, false]]) {
      const more = await post(ownerApi, '/api/owner/quotes', { companyId: company.id, currency: 'USD', total: '100.00', sites: 2, users: 25, validUntil: day(30), scope: 'Sample later term.' });
      for (const status of ['sent', 'accepted']) await post(ownerApi, '/api/owner/quote-decisions', { quoteId: more.id, status, note: 'Sample record of the answer.' });
      const term = await post(ownerApi, '/api/owner/agreements', { quoteId: more.id, startDate: day(from), endDate: day(to) });
      const invoice = await post(ownerApi, '/api/owner/invoices', { subscriptionId: term.id, dueDate: day(14) });
      if (paid) await settle(invoice.id);
    }
    await b.goto('/admin/subscription/'); await waitBilling(b);
    assert.match(await text(b, '#nextStep h2'), /اتفاقك القادم/, 'an invoice two terms ahead is not presented as the current one');
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});
