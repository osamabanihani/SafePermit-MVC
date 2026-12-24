/* PayPal online payment in a real browser, on a real host with a throwaway database.
   PayPal itself is the SIMULATED one of tools/commercial-trial.cjs (Orders v2 shapes): no PayPal account, no sandbox, no money and no network are involved.
   What it checks: the company Admin is sent to PayPal's page and never types payment details here; approval alone pays nothing; the server captures the approved order
   exactly once; only the completed capture marks the invoice paid; a webhook PayPal did not verify changes nothing; and the owner sees the payment as PayPal.
   Run: Configuration=Release node --test tests/server/paypal-payments.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { startTrial } = require('../../tools/commercial-trial.cjs');
const { delay } = require('./harness.cjs');
const key = () => crypto.randomUUID();
const APP = 5499, PROVIDER = 5500;
const text = (b, selector) => b.eval(s => (document.querySelector(s)?.textContent || '').trim(), selector);
const waitBilling = async b => { await b.until(() => (document.getElementById('billingLoadError') && !document.getElementById('billingLoadError').hidden) || !!document.querySelector('#invoiceList .sp-commercial__table, #invoiceList .sp-commercial__empty'), 'billing page loaded'); };
const captures = provider => provider.pay.calls.filter(c => c === 'capture').length;

test('PayPal: pay an invoice from the subscription page', { timeout: 900000 }, async t => {
  const trial = await startTrial({ appPort: APP, providerPort: PROVIDER, paypal: true });
  const { host, world, provider, owner } = trial;
  const admin = world.sessions.admin;
  const b = await host.browser();
  const invoice = trial.invoice;
  try {
    await t.test('the billing page says PayPal is the online way to pay, and the review panel says what PayPal does and does not do', async () => {
      const view = await admin.get('/api/billing');
      assert.equal(view.onlineProvider, 'paypal'); assert.equal(view.onlinePayments, true);
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('paymentReview'), 'review panel');
      const review = await text(b, '#paymentReview');
      assert.match(review, /approve the payment on PayPal/i); assert.doesNotMatch(review, /enter card details/i);
      assert.equal(provider.orders.size, 0, 'nothing was created at PayPal before the person confirmed');
    });
    await t.test('confirming sends the person to PayPal; coming back without approving charges nothing and captures nothing', async () => {
      await b.eval(() => { const go = document.getElementById('confirmPayment'); go.click(); go.click(); });
      await b.until(() => /\/paypal\/pay\/SIMORDER/.test(location.pathname), 'the simulated PayPal page');
      assert.equal(provider.orders.size, 1, 'two presses opened one order');
      const order = [...provider.orders.values()][0];
      assert.match(order.value, /^\d+\.\d{2}$/, 'PayPal gets a decimal string'); assert.equal(order.currency, 'USD'); assert.equal(order.reference, invoice.id, 'the order carries the invoice id');
      await b.eval(() => document.querySelector('form[action$="/cancel"] button').click());
      await b.until(() => /payment=cancelled/.test(location.search), 'back on the billing page');
      await waitBilling(b);
      const state = (await admin.get('/api/billing')).invoices[0];
      assert.equal(state.status, 'issued'); assert.equal(state.payment, null); assert.equal(captures(provider), 0);
    });
    await t.test('a webhook PayPal did not verify changes nothing, even when it names the real order', async () => {
      const order = [...provider.orders.values()][0];
      const forged = await provider.paypalWebhook('CHECKOUT.ORDER.APPROVED', { id: order.id }, 'FORGED-SIGNATURE');
      assert.equal(forged.status, 400);
      const bare = await fetch(host.origin + '/api/payments/paypal/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'WH-1', event_type: 'CHECKOUT.ORDER.APPROVED', resource: { id: order.id } }) });
      assert.equal(bare.status, 400, 'a delivery without PayPal headers is refused');
      assert.equal(order.status, 'PAYER_ACTION_REQUIRED'); assert.equal(captures(provider), 0);
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'issued');
    });
    await t.test('approving at PayPal pays the invoice only after the server captured the order, once, and it is recorded as PayPal', async () => {
      await b.goto('/admin/subscription/');
      await waitBilling(b);
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('paymentReview'), 'review panel');
      await b.eval(() => document.getElementById('confirmPayment').click());
      await b.until(() => /\/paypal\/pay\/SIMORDER/.test(location.pathname), 'the simulated PayPal page');
      await b.eval(() => document.querySelector('form[action$="/approve"] button').click());
      await b.until(() => /payment=return/.test(location.search), 'success return');
      await waitBilling(b);
      await b.until(() => /Paid/.test(document.getElementById('subscriptionPayment').textContent), 'paid shown');
      const view = await admin.get('/api/billing');
      assert.equal(view.invoices[0].status, 'paid'); assert.equal(view.invoices[0].payment.method, 'online-paypal');
      assert.match(view.invoices[0].payment.reference, /^SIMCAP/, 'the reference is the PayPal capture id');
      assert.equal(captures(provider), 1, 'the order was captured exactly once, however many paths asked');
      assert.equal(view.subscription.status, 'paid-awaiting-setup', 'paid, but company setup is still a separate step');
      assert.match(await text(b, '#paymentList'), /PayPal, confirmed by PayPal/);
      assert.equal(await b.eval(() => document.querySelectorAll('[data-pay-invoice]').length), 0, 'no Pay button on a paid invoice');
      const again = await admin.raw('POST', `/api/billing/invoices/${invoice.id}/checkout`, {}, { 'Idempotency-Key': key() });
      assert.equal(again.data && again.data.code, 'INVOICE_NOT_PAYABLE');
      assert.equal(provider.orders.size, 2, 'no further order was opened');
    });
    await t.test('the owner sees the payment as PayPal, and a redelivered or late event changes nothing', async () => {
      const ownerApi = trial.ownerApi;
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      const payment = snapshot.payments.find(p => p.invoiceId === invoice.id);
      assert.equal(payment.method, 'online-paypal');
      const order = [...provider.orders.values()].find(o => o.status === 'COMPLETED');
      const late = await provider.paypalWebhook('PAYMENT.CAPTURE.COMPLETED', { id: order.capture.id, status: 'COMPLETED', links: order.capture.links });
      assert.equal(late.status, 200);
      assert.equal((await ownerApi.get('/api/owner/commercial-snapshot')).payments.filter(p => p.invoiceId === invoice.id).length, 1, 'still one payment');
      assert.equal(captures(provider), 1);
      await b.signOut().catch(() => {});
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'owner sign-in');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      await b.goto('/platform-owner/invoices/');
      await b.until(() => /Payments recorded/.test(document.body.innerText), 'owner invoices');
    });
  } finally { await b.close().catch(() => {}); await trial.stop(); }
});
