/* Phase 10, stage A: a payment whose webhook never arrives is recovered. The REAL StripeGateway talks HTTP to a MOCK Stripe (a local server whose session state this test controls),
   a real browser returns from the "payment page", and the page shows Paid because the server asked the provider, not because of a webhook.
   This is not proof of real-Stripe behaviour: stage B (docs/deployment/INTEGRATION-TESTING.md) does that with a test-mode account.
   Run: Configuration=Release node --test tests/server/payment-recovery.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const { startHost, delay } = require('./harness.cjs');

const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const key = () => crypto.randomUUID();

function mockStripe(port) {
  const sessions = new Map(), calls = [];
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      calls.push(req.method + ' ' + req.url);
      const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      if (req.headers.authorization !== 'Bearer sk_test_recovery') return send(401, { error: 'bad key' });
      if (req.method === 'POST' && req.url === '/v1/checkout/sessions') {
        const form = Object.fromEntries(new URLSearchParams(body)); const id = 'cs_test_' + crypto.randomBytes(8).toString('hex');
        sessions.set(id, { id, status: 'open', payment_status: 'unpaid', amount_total: Number(form['line_items[0][price_data][unit_amount]']), currency: form['line_items[0][price_data][currency]'], client_reference_id: form.client_reference_id, payment_intent: null });
        return send(200, { id, url: 'https://checkout.stripe.test/pay/' + id });
      }
      const m = /^\/v1\/checkout\/sessions\/(cs_test_[a-f0-9]+)$/.exec(req.url);
      if (req.method === 'GET' && m) return sessions.has(m[1]) ? send(200, sessions.get(m[1])) : send(404, { error: 'no such session' });
      return send(404, {});
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ sessions, calls, close: () => new Promise(r => server.close(r)) })));
}

test('a missed webhook is recovered when the customer returns and by owner reconciliation', { timeout: 600000 }, async t => {
  const stripe = await mockStripe(5394);
  const host = await startHost({ port: 5316, env: { Payments__Stripe__SecretKey: 'sk_test_recovery', Payments__Stripe__WebhookSecret: 'whsec_recovery', Payments__Stripe__ApiBase: 'http://127.0.0.1:5394', Payments__ReconcileIntervalSeconds: '0' } });
  const owner = host.createOwner();
  const world = await host.company();
  const b = await host.browser();
  const admin = world.sessions.admin, ownerApi = host.session();
  await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
  const own = (path, body) => ownerApi.call('POST', path, body, { 'Idempotency-Key': key() });
  let invoice;
  try {
    await t.test('setup: a company with an issued USD invoice', async () => {
      await admin.call('PUT', '/api/billing/profile', { legalName: 'Recovery Co', billingEmail: 'ap@recovery.test', address: '' });
      const request = await admin.call('POST', '/api/billing/requests', { kind: 'quotation' }, { 'Idempotency-Key': key() });
      await own('/api/owner/lead-events', { requestId: request.id, status: 'contacted', note: 'Called the finance contact.' });
      const company = await own('/api/owner/companies', { requestId: request.id, name: 'Recovery Co', email: 'ap@recovery.test' });
      const quote = await own('/api/owner/quotes', { companyId: company.id, currency: 'USD', total: '800.00', sites: 1, users: 10, validUntil: day(30), scope: 'Annual licence for one site.' });
      await own('/api/owner/quote-decisions', { quoteId: quote.id, status: 'sent', note: 'Sent by email to the finance contact.' });
      await own('/api/owner/quote-decisions', { quoteId: quote.id, status: 'accepted', note: 'Accepted in writing by the finance contact.' });
      const agreement = await own('/api/owner/agreements', { quoteId: quote.id, startDate: day(-1), endDate: day(365) });
      invoice = await own('/api/owner/invoices', { subscriptionId: agreement.id, dueDate: day(14) });
    });

    await t.test('the customer pays at the provider but no webhook ever arrives: the invoice stays issued', async () => {
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/');
      await b.until(() => !!document.querySelector('[data-pay-invoice]'), 'pay online button');
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      await b.until(() => !!document.getElementById('confirmPayment'), 'payment summary');
      assert.equal(stripe.sessions.size, 0, 'reviewing opens no checkout');
      await b.eval(() => document.getElementById('confirmPayment').click());
      for (let i = 0; i < 40 && stripe.sessions.size === 0; i++) await delay(250);
      assert.equal(stripe.sessions.size, 1);
      const session = [...stripe.sessions.values()][0];
      assert.equal(session.amount_total, 80000); assert.equal(session.client_reference_id, invoice.id);
      Object.assign(session, { status: 'complete', payment_status: 'paid', payment_intent: 'pi_recovery_1' }); // MOCK provider: paid
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'issued', 'no webhook, so still issued');
    });

    await t.test('returning from the payment page asks the provider and shows Paid', async () => {
      await b.goto('/admin/subscription/?payment=return');
      await b.until(() => /Paid/.test(document.getElementById('invoiceList').innerText), 'invoice shown as paid after the refresh');
      assert.equal(await b.eval(() => !!document.querySelector('[data-pay-invoice]')), false);
      assert.ok(stripe.calls.some(c => /^GET \/v1\/checkout\/sessions\/cs_test_/.test(c)), 'the server retrieved the session from the provider');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      assert.equal(snapshot.payments.filter(p => p.invoiceId === invoice.id).length, 1);
      assert.ok(snapshot.audit.some(a => a.type === 'ONLINE_PAYMENT_CONFIRMED' && a.actor === 'payment-reconciliation'), 'audited as found by reconciliation');
    });

    await t.test('owner reconciliation and a late webhook change nothing afterwards', async () => {
      const summary = await ownerApi.call('POST', '/api/owner/payments/reconcile', {});
      assert.equal(summary.applied, 0);
      const session = [...stripe.sessions.values()][0];
      const body = JSON.stringify({ id: 'evt_late_1', type: 'checkout.session.completed', data: { object: { id: session.id, payment_status: 'paid', amount_total: 80000, currency: 'usd', client_reference_id: invoice.id, payment_intent: 'pi_recovery_1' } } });
      const ts = Math.floor(Date.now() / 1000);
      const sig = crypto.createHmac('sha256', 'whsec_recovery').update(ts + '.' + body).digest('hex');
      const late = await fetch(host.origin + '/api/payments/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${ts},v1=${sig}` }, body });
      assert.equal((await late.json()).status, 'ignored');
      assert.equal((await ownerApi.get('/api/owner/commercial-snapshot')).payments.filter(p => p.invoiceId === invoice.id).length, 1);
    });
  } finally { await b.close(); await stripe.close(); await host.stop(); }
});
