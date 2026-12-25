/* Phase 7 in a real browser against a real host and a throwaway database: the platform owner signs in with a real account, a visitor's demo request
   reaches the owner, a company Admin pays an invoice through the hosted checkout, and only a correctly signed webhook marks it paid.
   Stripe itself is replaced by a tiny local server that answers "create checkout session"; the webhook is signed here with the same secret the host has.
   Run: Configuration=Release node --test tests/server/commercial-payments.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const { startHost, delay } = require('./harness.cjs');
const billingReady = require('../helpers/billing-ready.cjs');

const SECRET = 'whsec_browser_test_secret';
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const key = () => crypto.randomUUID();

function fakeStripe(port) {
  const sessions = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c);
    req.on('end', () => {
      if (req.method === 'POST' && req.url === '/v1/checkout/sessions' && /^Bearer sk_test_browser/.test(req.headers.authorization || '')) {
        const form = Object.fromEntries(new URLSearchParams(body));
        const id = 'cs_test_' + crypto.randomBytes(8).toString('hex');
        sessions.push({ id, form, idempotencyKey: req.headers['idempotency-key'] });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ id, url: 'https://checkout.stripe.test/pay/' + id }));
      } else { res.writeHead(401, { 'Content-Type': 'application/json' }); res.end('{"error":"unauthorized"}'); }
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ sessions, close: () => new Promise(r => server.close(r)) })));
}

async function webhook(origin, event, { secret = SECRET, timestamp = Math.floor(Date.now() / 1000) } = {}) {
  const body = JSON.stringify(event);
  const signature = crypto.createHmac('sha256', secret).update(timestamp + '.' + body).digest('hex');
  const response = await fetch(origin + '/api/payments/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${timestamp},v1=${signature}` }, body });
  return { status: response.status, data: await response.json().catch(() => null) };
}

test('server-mode owner sign-in, billing page and online payment', { timeout: 900000 }, async t => {
  const stripe = await fakeStripe(5391);
  const host = await startHost({ port: 5312, env: { Payments__Stripe__SecretKey: 'sk_test_browser', Payments__Stripe__WebhookSecret: SECRET, Payments__Stripe__ApiBase: 'http://127.0.0.1:5391' } });
  const owner = host.createOwner();
  const world = await host.company();
  const b = await host.browser();
  const admin = world.sessions.admin;
  const ownerApi = host.session();
  await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
  try {
    await t.test('the owner page asks for a real account: wrong password, a company account and the owner account', async () => {
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'sign-in form');
      assert.equal(await b.eval(() => !!document.getElementById('ownerPreviewConsent') || /local preview/i.test(document.body.innerText)), false, 'the local preview consent is gone');
      const submit = async (email, password) => {
        await b.eval(({ email, password }) => { const e = document.getElementById('ownerEmail'), p = document.getElementById('ownerPassword'); e.value = email; p.value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, { email, password });
      };
      await submit(owner.email, 'Wrong-Pass-9');
      await b.until(() => /not correct/.test(document.getElementById('ownerFeedback').textContent), 'wrong password message');
      await submit(world.people.admin.email, world.people.admin.password);
      await b.until(() => /not a platform owner/.test(document.getElementById('ownerFeedback').textContent), 'company account message');
      assert.equal((await fetch(host.origin + '/api/owner/session')).status, 401, 'the company account was signed out again');
      await submit(owner.email, owner.password);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      await b.until(() => document.getElementById('ownerContent') && !document.getElementById('ownerContent').hidden, 'dashboard records');
      assert.equal(await b.eval(() => /local (frontend )?preview|in this browser|exit preview/i.test(document.body.innerText)), false, 'no preview wording on the owner dashboard');
    });

    await t.test('company staff cannot open the owner pages and the owner cannot open company workspaces', async () => {
      const probe = async (person, path) => { await b.signIn(person); await b.goto(path); await delay(500); return b.eval(() => location.pathname); };
      assert.match(await probe(world.people.admin, '/platform-owner/dashboard/'), /\/admin\/dashboard\//, 'company Admin is sent to their own workspace');
      assert.match(await probe(world.people.worker, '/platform-owner/invoices/'), /\/worker\/dashboard\//, 'worker is sent to their own workspace');
      await b.goto('/admin/dashboard/'); await b.signOut();
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      await b.goto('/admin/dashboard/'); await delay(500);
      assert.match(await b.eval(() => location.pathname), /\/platform-owner\/dashboard\//, 'the owner is sent to the owner workspace');
    });

    await t.test('a visitor demo request is stored on the server and the owner sees it', async () => {
      // The owner workspace signs out with its own button; the request has to come from a visitor.
      await b.until(() => document.readyState === 'complete' && !!document.getElementById('ownerSignOut') && !document.getElementById('ownerContent')?.hidden, 'owner page ready');
      await b.eval(() => document.getElementById('ownerSignOut').click());
      await b.until(() => /\/login\//.test(location.pathname), 'the owner is signed out');
      await ownerApi.call('GET', '/api/owner/session');
      await b.goto('/request-demo/');
      await b.until(() => !!document.getElementById('demoRequestForm'), 'demo form');
      await b.eval(() => {
        const f = document.getElementById('demoRequestForm'), set = (n, v) => { f.elements[n].value = v; f.elements[n].dispatchEvent(new Event('input', { bubbles: true })); };
        set('company', 'Delta Works'); set('name', 'Dana Delta'); set('email', 'dana@delta.test'); set('phone', '0790001111'); set('needs', 'A pilot for two sites.'); set('sites', '2'); set('people', '30');
        f.elements.consent.checked = true; f.requestSubmit();
      });
      await b.until(() => /Request received\. Reference:/.test(document.getElementById('commercialFeedback').textContent), 'server confirmation');
      assert.equal(await b.eval(() => /browser only|no payment was taken/i.test(document.getElementById('commercialFeedback').textContent)), false, 'it no longer claims to be browser-only');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      assert.ok(snapshot.requests.some(r => r.kind === 'demo' && r.payload.company === 'Delta Works'));
    });

    let invoice, requestId;
    const own = (path, body) => ownerApi.call('POST', path, body, { 'Idempotency-Key': key() });

    await t.test('the company Admin saves billing details and asks for a quotation on the server', async () => {
      await b.signIn(world.people.admin);
      await b.goto('/admin/subscription/');
      // DOM presence precedes the asynchronous GET and handler binding. requestSubmit()
      // bypasses the disabled button, so wait for actual user-actionable readiness.
      await billingReady(b);
      await b.eval(() => { const f = document.getElementById('billingProfileForm'); f.elements.legalName.value = 'Acme Industries'; f.elements.billingEmail.value = 'ap@acme.test'; f.requestSubmit(); });
      await b.until(() => /Billing details saved/.test(document.getElementById('commercialFeedback').textContent), 'profile saved');
      assert.equal(await b.eval(() => /this browser only/i.test(document.getElementById('commercialFeedback').textContent)), false);
      await b.eval(() => document.getElementById('requestQuotation').click());
      await b.until(() => /Request received\. Reference:/.test(document.getElementById('commercialFeedback').textContent), 'quotation request received');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      const mine = snapshot.requests.find(r => r.kind === 'quotation' && r.payload.profile.legalName === 'Acme Industries');
      assert.ok(mine, 'the quotation request reached the owner');
      requestId = mine.id;
    });

    await t.test('the owner takes the request to an issued invoice and the Admin sees it with a Pay online button', async () => {
      await own('/api/owner/lead-events', { requestId, status: 'contacted', note: 'Called the finance contact.' });
      const company = await own('/api/owner/companies', { requestId, name: 'Acme Industries', email: 'ap@acme.test' });
      const quote = await own('/api/owner/quotes', { companyId: company.id, currency: 'USD', total: '1200.00', sites: 3, users: 40, validUntil: day(30), scope: 'Annual SafePermit licence for three sites.' });
      await own('/api/owner/quote-decisions', { quoteId: quote.id, status: 'sent', note: 'Sent by email to the finance contact.' });
      await own('/api/owner/quote-decisions', { quoteId: quote.id, status: 'accepted', note: 'Accepted in writing by the finance contact.' });
      const agreement = await own('/api/owner/agreements', { quoteId: quote.id, startDate: day(-1), endDate: day(365) });
      invoice = await own('/api/owner/invoices', { subscriptionId: agreement.id, dueDate: day(14) });
      await b.goto('/admin/subscription/');
      await b.until(() => !!document.querySelector('[data-pay-invoice]'), 'pay online button');
      const text = await b.eval(() => document.getElementById('invoiceList').innerText);
      assert.match(text, /Not paid · awaiting payment/); assert.match(text, /\$1,200\.00/);
      assert.equal(await b.eval(() => document.getElementById('subscriptionStatus').textContent), 'Awaiting payment');
    });

    await t.test('Pay online opens the provider checkout with the invoice amount; nothing is paid by opening it', async () => {
      await b.eval(() => document.querySelector('[data-pay-invoice]').click());
      // The amount, term and scope are shown first; no payment page is asked for until the Admin confirms.
      await b.until(() => !!document.getElementById('confirmPayment'), 'payment summary');
      const summary = await b.eval(() => document.getElementById('paymentReview').innerText);
      assert.match(summary, /\$1,200\.00/); assert.match(summary, /Annual SafePermit licence for three sites\./);
      await delay(500);
      assert.equal(stripe.sessions.length, 0, 'reviewing opens no checkout');
      await b.eval(() => document.getElementById('confirmPayment').click());
      for (let i = 0; i < 60 && stripe.sessions.length === 0; i++) await delay(250);
      assert.equal(stripe.sessions.length, 1, 'one checkout session was requested from the provider');
      const asked = stripe.sessions[0];
      assert.equal(asked.form['line_items[0][price_data][unit_amount]'], '120000');
      assert.equal(asked.form['line_items[0][price_data][currency]'], 'usd');
      assert.equal(asked.form.client_reference_id, invoice.id);
      assert.equal(asked.form.mode, 'payment');
      assert.match(asked.form.success_url, /\/admin\/subscription\/\?payment=return$/);
      assert.ok(asked.idempotencyKey, 'the provider call carries an idempotency key');
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'issued', 'opening the checkout paid nothing');
    });

    await t.test('only a correctly signed, matching webhook marks the invoice paid; replays change nothing', async () => {
      const sessionId = stripe.sessions[0].id;
      const evt = (id, amount = 120000, currency = 'usd') => ({ id, type: 'checkout.session.completed', data: { object: { id: sessionId, payment_status: 'paid', amount_total: amount, currency, client_reference_id: invoice.id, payment_intent: 'pi_browser_' + id } } });
      assert.equal((await webhook(host.origin, evt('evt_a'), { secret: 'whsec_wrong' })).status, 400, 'wrong secret');
      assert.equal((await webhook(host.origin, evt('evt_a'), { timestamp: Math.floor(Date.now() / 1000) - 7200 })).status, 400, 'old timestamp');
      assert.equal((await webhook(host.origin, evt('evt_b', 100))).data.status, 'rejected', 'amount mismatch');
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'issued');
      const ok = await webhook(host.origin, evt('evt_c'));
      assert.equal(ok.data.status, 'applied');
      assert.equal((await webhook(host.origin, evt('evt_c'))).data.status, 'duplicate');
      assert.equal((await admin.get('/api/billing')).invoices[0].status, 'paid');
    });

    await t.test('after the return from the hosted page the Admin sees Paid and the agreement awaiting setup', async () => {
      await b.goto('/admin/subscription/?payment=return');
      await b.until(() => /Paid/.test(document.getElementById('invoiceList').innerText), 'invoice shown as paid');
      assert.equal(await b.eval(() => !!document.querySelector('[data-pay-invoice]')), false, 'no pay button on a paid invoice');
      assert.match(await b.eval(() => document.getElementById('subscriptionStatus').textContent), /Paid/);
      // The invoice this tab paid is already confirmed: say so, not "refresh in a moment".
      const message = await b.eval(() => document.getElementById('commercialFeedback').textContent);
      assert.match(message, new RegExp('Payment confirmed\\. Invoice ' + invoice.number.slice(0, 12) + ' is marked paid\\. Payment reference: '));
      assert.doesNotMatch(message, /Refresh in a moment/);
    });

    await t.test('the owner sees the invoice as paid online', async () => {
      await b.signOut();
      await b.goto('/platform-owner/login/');
      await b.until(() => !!document.getElementById('ownerSignInForm'), 'sign-in form');
      await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, owner);
      await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'owner dashboard');
      await b.goto('/platform-owner/invoices/?id=' + invoice.id);
      await b.until(() => document.getElementById('ownerContent') && !document.getElementById('ownerContent').hidden, 'invoice records');
      const text = await b.eval(() => document.getElementById('ownerContent').innerText);
      assert.match(text, new RegExp(invoice.number));
      assert.match(text, /Paid/);
      assert.equal(await b.eval(() => /preview/i.test(document.querySelector('.sp-owner__status') ? document.querySelector('.sp-owner__status').textContent : '')), false, 'status labels no longer say preview');
      const snapshot = await ownerApi.get('/api/owner/commercial-snapshot');
      assert.equal(snapshot.payments.find(p => p.invoiceId === invoice.id).method, 'online-card');
    });
  } finally {
    await b.close(); await stripe.close(); await host.stop();
  }
});
