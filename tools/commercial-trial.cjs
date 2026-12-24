/* Local trial of the plans, billing and payment journey. Everything is throwaway and nothing is real:
     - a new SafePermit_T_* database created by the guarded test harness and dropped when this script ends (no saved database is touched);
     - a SIMULATED payment provider on this machine. It is not Stripe and no money, card or bank is involved;
     - sample companies, amounts and accounts made up for the trial.
   Run after a Release build:  node tools/commercial-trial.cjs  or  node tools/commercial-trial.cjs --paypal      (press Enter or Ctrl+C to stop)
   Use a private browser window: cookies for 127.0.0.1 are shared between ports, so signing in here would sign you out of another local copy. */
const http = require('http');
const crypto = require('crypto');
const { startHost } = require('../tests/server/harness.cjs');

const APP_PORT = 5495, PROVIDER_PORT = 5496;
const SECRET = 'whsec_local_trial_only';
const PAYPAL = { clientId: 'sim-paypal-client', secret: 'sim-paypal-secret', webhookId: 'SIM-WEBHOOK-ID' };
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

/** Stands in for the hosted checkout: the server creates and reads sessions here, and the person presses Pay or Fail on a page that says it is simulated. */
function simulatedProvider(port, getOrigin) {
  const sessions = new Map();
  // ---- a SIMULATED PayPal (Orders v2 shapes only): orders, token, capture, webhook verification. No PayPal account, money or network is involved.
  const orders = new Map(), requestIds = new Map(), pay = { captureStatus: 'COMPLETED', calls: [] };
  const orderView = o => ({ id: o.id, status: o.status, intent: 'CAPTURE', purchase_units: [{ reference_id: o.reference, custom_id: o.reference, amount: { currency_code: o.currency, value: o.value },
    ...(o.capture ? { payments: { captures: [o.capture] } } : {}) }], links: [{ rel: 'self', method: 'GET', href: `http://127.0.0.1:${port}/v2/checkout/orders/${o.id}` }] });
  async function paypalWebhook(type, resource, signature = 'SIMULATED-VALID') {
    const body = JSON.stringify({ id: 'WH-' + crypto.randomBytes(10).toString('hex'), event_version: '1.0', event_type: type, resource_type: type.startsWith('PAYMENT.CAPTURE') ? 'capture' : 'checkout-order', resource });
    return fetch(getOrigin() + '/api/payments/paypal/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'PAYPAL-TRANSMISSION-ID': 'tx-' + crypto.randomBytes(6).toString('hex'), 'PAYPAL-TRANSMISSION-TIME': new Date().toISOString(),
      'PAYPAL-TRANSMISSION-SIG': signature, 'PAYPAL-CERT-URL': `http://127.0.0.1:${port}/v1/notifications/certs/CERT-SIM`, 'PAYPAL-AUTH-ALGO': 'SHA256withRSA' }, body });
  }
  async function paypal(req, res, url, body) {
    const json = (status, value) => send(res, status, 'application/json', JSON.stringify(value));
    if (url.pathname === '/v1/oauth2/token') {
      return req.headers.authorization === 'Basic ' + Buffer.from(PAYPAL.clientId + ':' + PAYPAL.secret).toString('base64') && /grant_type=client_credentials/.test(body)
        ? json(200, { access_token: 'sim-token', token_type: 'Bearer', expires_in: 32400 }) : json(401, { error: 'invalid_client' });
    }
    if (req.headers.authorization !== 'Bearer sim-token' && url.pathname !== '/paypal/pay') return json(401, {});
    if (url.pathname === '/v1/notifications/verify-webhook-signature') {
      const sent = JSON.parse(body); pay.calls.push('verify');
      return json(200, { verification_status: sent.transmission_sig === 'SIMULATED-VALID' && sent.webhook_id === PAYPAL.webhookId ? 'SUCCESS' : 'FAILURE' });
    }
    if (url.pathname === '/v2/checkout/orders' && req.method === 'POST') {
      const key = req.headers['paypal-request-id']; pay.calls.push('create');
      if (key && requestIds.has(key)) return json(200, orderView(orders.get(requestIds.get(key))));
      const sent = JSON.parse(body), unit = sent.purchase_units[0], id = 'SIMORDER' + crypto.randomBytes(7).toString('hex').toUpperCase();
      const ctx = sent.payment_source.paypal.experience_context;
      const order = { id, status: 'PAYER_ACTION_REQUIRED', reference: unit.custom_id, currency: unit.amount.currency_code, value: unit.amount.value, name: unit.description, success: ctx.return_url, cancel: ctx.cancel_url, capture: null };
      orders.set(id, order); if (key) requestIds.set(key, id);
      return json(201, { ...orderView(order), links: [{ rel: 'self', method: 'GET', href: `http://127.0.0.1:${port}/v2/checkout/orders/${id}` }, { rel: 'payer-action', method: 'GET', href: `http://127.0.0.1:${port}/paypal/pay/${id}` }] });
    }
    const match = url.pathname.match(/^\/v2\/checkout\/orders\/(SIMORDER[A-F0-9]+)(\/capture)?$/), order = match && orders.get(match[1]);
    if (!order) return json(404, { name: 'RESOURCE_NOT_FOUND' });
    if (!match[2]) return json(200, orderView(order));
    pay.calls.push('capture');
    if (order.status === 'COMPLETED') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_ALREADY_CAPTURED' }] });
    if (order.status !== 'APPROVED') return json(422, { name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'ORDER_NOT_APPROVED' }] });
    order.status = 'COMPLETED';
    order.capture = { id: 'SIMCAP' + crypto.randomBytes(6).toString('hex').toUpperCase(), status: pay.captureStatus, amount: { currency_code: order.currency, value: order.value }, custom_id: order.reference, final_capture: true,
      links: [{ rel: 'up', method: 'GET', href: `http://127.0.0.1:${port}/v2/checkout/orders/${order.id}` }] };
    return json(201, orderView(order));
  }
  const send = (res, status, type, body) => { res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
  const escape = v => String(v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  async function webhook(type, object) {
    const body = JSON.stringify({ id: 'evt_' + crypto.randomBytes(12).toString('hex'), type, data: { object } });
    const t = Math.floor(Date.now() / 1000);
    const v1 = crypto.createHmac('sha256', SECRET).update(t + '.' + body).digest('hex');
    await fetch(getOrigin() + '/api/payments/stripe/webhook', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${v1}` }, body });
  }
  const view = s => ({ id: s.id, status: s.status, payment_status: s.paid ? 'paid' : 'unpaid', amount_total: s.amount, currency: s.currency, client_reference_id: s.reference, payment_intent: s.intent });
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => { body += c; });
    req.on('end', async () => {
      const url = new URL(req.url, 'http://127.0.0.1');
      if (url.pathname.startsWith('/v1/oauth2/') || url.pathname.startsWith('/v1/notifications/') || url.pathname.startsWith('/v2/checkout/')) return paypal(req, res, url, body);
      const ppPage = url.pathname.match(/^\/paypal\/pay\/(SIMORDER[A-F0-9]+)(?:\/(approve|cancel))?$/), ppOrder = ppPage && orders.get(ppPage[1]);
      if (ppPage) {
        if (!ppOrder) return send(res, 404, 'text/plain', 'Not found');
        if (req.method === 'POST' && ppPage[2] === 'approve') {
          if (ppOrder.status === 'PAYER_ACTION_REQUIRED') { ppOrder.status = 'APPROVED'; await paypalWebhook('CHECKOUT.ORDER.APPROVED', orderView(ppOrder)); }
          res.writeHead(303, { Location: ppOrder.success + (ppOrder.success.includes('?') ? '&' : '?') + `token=${ppOrder.id}&PayerID=SIMPAYER` }); return res.end();
        }
        if (req.method === 'POST' && ppPage[2] === 'cancel') { res.writeHead(303, { Location: ppOrder.cancel + (ppOrder.cancel.includes('?') ? '&' : '?') + `token=${ppOrder.id}` }); return res.end(); }
        return send(res, 200, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulated PayPal</title>
<style>body{font:16px system-ui;max-width:460px;margin:48px auto;padding:0 20px}strong{display:block;border:2px dashed #993737;padding:12px;color:#993737}button{width:100%;padding:14px;margin-top:12px;font:inherit}a{display:block;margin-top:20px}</style>
<strong>SIMULATED PAYPAL — no PayPal account, money or bank is involved. محاكاة باي بال — لا يوجد مال حقيقي.</strong>
<h1>${escape(ppOrder.name)}</h1><p>${escape(ppOrder.value)} ${escape(ppOrder.currency)}</p>
<form method="post" action="/paypal/pay/${ppOrder.id}/approve"><button>Approve the payment — الموافقة على الدفع</button></form>
<form method="post" action="/paypal/pay/${ppOrder.id}/cancel"><button>Cancel and return — إلغاء ورجوع</button></form>`);
      }
      const api = url.pathname.match(/^\/v1\/checkout\/sessions(?:\/(cs_test_[a-f0-9]+))?$/);
      if (api) {
        if (!/^Bearer sk_test_local_trial$/.test(req.headers.authorization || '')) return send(res, 401, 'application/json', '{}');
        if (req.method === 'GET') return sessions.has(api[1]) ? send(res, 200, 'application/json', JSON.stringify(view(sessions.get(api[1])))) : send(res, 404, 'application/json', '{}');
        const form = Object.fromEntries(new URLSearchParams(body)), id = 'cs_test_' + crypto.randomBytes(8).toString('hex');
        sessions.set(id, { id, status: 'open', paid: false, amount: Number(form['line_items[0][price_data][unit_amount]']), currency: form['line_items[0][price_data][currency]'], reference: form.client_reference_id,
          name: form['line_items[0][price_data][product_data][name]'], success: form.success_url, cancel: form.cancel_url, intent: 'pi_sim_' + crypto.randomBytes(8).toString('hex') });
        return send(res, 200, 'application/json', JSON.stringify({ id, url: `http://127.0.0.1:${port}/pay/${id}` }));
      }
      const page = url.pathname.match(/^\/pay\/(cs_test_[a-f0-9]+)(?:\/(paid|failed))?$/), s = page && sessions.get(page[1]);
      if (!s) return send(res, 404, 'text/plain', 'Not found');
      if (req.method === 'POST' && page[2]) {
        if (s.status === 'open') {
          s.status = page[2] === 'paid' ? 'complete' : 'expired'; s.paid = page[2] === 'paid';
          await webhook(s.paid ? 'checkout.session.completed' : 'checkout.session.async_payment_failed', view(s));
        }
        res.writeHead(303, { Location: s.paid ? s.success : s.cancel }); return res.end();
      }
      const button = (action, label) => `<form method="post" action="/pay/${s.id}/${action}"><button>${label}</button></form>`;
      send(res, 200, 'text/html; charset=utf-8', `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Simulated payment</title>
<style>body{font:16px system-ui;max-width:460px;margin:48px auto;padding:0 20px}strong{display:block;border:2px dashed #993737;padding:12px;color:#993737}button{width:100%;padding:14px;margin-top:12px;font:inherit}a{display:block;margin-top:20px}</style>
<strong>SIMULATED PAYMENT — no money, card or bank is involved. محاكاة دفع — لا يوجد مال حقيقي.</strong>
<h1>${escape(s.name)}</h1><p>${(s.amount / 100).toFixed(2)} ${escape(s.currency.toUpperCase())}</p>
${button('paid', 'Simulate a successful payment — محاكاة دفع ناجح')}${button('failed', 'Simulate a failed payment — محاكاة فشل الدفع')}
<a href="${escape(s.cancel)}">Back without paying — رجوع دون دفع</a>`);
    });
  });
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve({ sessions, orders, pay, paypalWebhook, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) })); });
}

/** Starts the provider and a host on its own database, then takes one sample company as far as an unpaid invoice through the real API rules. */
async function startTrial({ appPort = APP_PORT, providerPort = PROVIDER_PORT, seed = true, paypal = false } = {}) {
  let origin = '';
  const provider = await simulatedProvider(providerPort, () => origin);
  let host;
  try {
    host = await startHost({ port: appPort, env: { Payments__Stripe__SecretKey: 'sk_test_local_trial', Payments__Stripe__WebhookSecret: SECRET, Payments__Stripe__ApiBase: `http://127.0.0.1:${providerPort}`, PublicBaseUrl: `http://127.0.0.1:${appPort}`,
      ...(paypal ? { Payments__PayPal__Enabled: 'true', Payments__PayPal__ClientId: PAYPAL.clientId, Payments__PayPal__ClientSecret: PAYPAL.secret, Payments__PayPal__WebhookId: PAYPAL.webhookId, Payments__PayPal__ApiBase: `http://127.0.0.1:${providerPort}`, Payments__ActiveProvider: 'PAYPAL' } : {}) } });
    origin = host.origin;
    const owner = host.createOwner();
    const world = await host.company();
    const ownerApi = host.session();
    await ownerApi.call('POST', '/api/auth/login', { email: owner.email, password: owner.password });
    const post = (who, path, body) => who.call('POST', path, body, { 'Idempotency-Key': crypto.randomUUID() });
    let invoice = null;
    if (seed) {
      const admin = world.sessions.admin;
      await admin.call('PUT', '/api/billing/profile', { legalName: 'Sample Industries (trial)', billingEmail: 'billing@sample.test', address: 'Amman' });
      const request = await post(admin, '/api/billing/requests', { kind: 'quotation', plan: 'business' });
      await post(ownerApi, '/api/owner/lead-events', { requestId: request.id, status: 'contacted', note: 'Sample follow-up for the trial.' });
      const company = await post(ownerApi, '/api/owner/companies', { requestId: request.id, name: 'Sample Industries (trial)', email: 'billing@sample.test' });
      const quote = await post(ownerApi, '/api/owner/quotes', { companyId: company.id, currency: 'USD', total: '100.00', sites: 3, users: 40, validUntil: day(30), scope: 'Sample figures for a local trial only, not a price. Annual agreement; setup and training listed separately.' });
      await post(ownerApi, '/api/owner/quote-decisions', { quoteId: quote.id, status: 'sent', note: 'Sample record of an external delivery.' });
      await post(ownerApi, '/api/owner/quote-decisions', { quoteId: quote.id, status: 'accepted', note: 'Sample record of a written acceptance.' });
      const agreement = await post(ownerApi, '/api/owner/agreements', { quoteId: quote.id, startDate: day(-1), endDate: day(365) });
      invoice = await post(ownerApi, '/api/owner/invoices', { subscriptionId: agreement.id, dueDate: day(14) });
    }
    return { host, owner, world, ownerApi, invoice, post, provider, async stop() { try { await host.stop(); } finally { await provider.close(); } } };
  } catch (error) {
    if (host) await host.stop().catch(stopError => console.error(stopError.message));
    await provider.close();
    throw error;
  }
}

module.exports = { startTrial, day };

if (require.main === module) (async () => {
  console.log('Starting a throwaway host (this creates a temporary database)...');
  const trial = await startTrial({ paypal: process.argv.includes('--paypal') });
  const { host, owner, world } = trial;
  console.log(`
Open in a private window. Sample accounts exist only in this temporary database.
  Plans page        ${host.origin}/pricing/
  Request form      ${host.origin}/request-demo/?plan=business
  Company sign-in   ${host.origin}/auth/login/          ${world.people.admin.email}  /  ${world.people.admin.password}
                    then open ${host.origin}/admin/subscription/
  Owner sign-in     ${host.origin}/platform-owner/login/  ${owner.email}  /  ${owner.password}

Payments go to a SIMULATED provider (card by default; PayPal with  node tools/commercial-trial.cjs --paypal). Press Enter (or Ctrl+C) to stop and drop the temporary database.`);
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await trial.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.stdin.once('data', stop);
})().catch(error => { console.error(error.message); process.exit(1); });
