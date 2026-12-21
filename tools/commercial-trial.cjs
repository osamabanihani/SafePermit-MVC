/* Local trial of the plans, billing and payment journey. Everything is throwaway and nothing is real:
     - a new SafePermit_T_* database created by the guarded test harness and dropped when this script ends (no saved database is touched);
     - a SIMULATED payment provider on this machine. It is not Stripe and no money, card or bank is involved;
     - sample companies, amounts and accounts made up for the trial.
   Run after a Release build:  node tools/commercial-trial.cjs      (press Enter or Ctrl+C to stop)
   Use a private browser window: cookies for 127.0.0.1 are shared between ports, so signing in here would sign you out of another local copy. */
const http = require('http');
const crypto = require('crypto');
const { startHost } = require('../tests/server/harness.cjs');

const APP_PORT = 5495, PROVIDER_PORT = 5496;
const SECRET = 'whsec_local_trial_only';
const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);

/** Stands in for the hosted checkout: the server creates and reads sessions here, and the person presses Pay or Fail on a page that says it is simulated. */
function simulatedProvider(port, getOrigin) {
  const sessions = new Map();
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
  return new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, '127.0.0.1', () => resolve({ sessions, close: () => new Promise(r => { server.closeAllConnections(); server.close(r); }) })); });
}

/** Starts the provider and a host on its own database, then takes one sample company as far as an unpaid invoice through the real API rules. */
async function startTrial({ appPort = APP_PORT, providerPort = PROVIDER_PORT, seed = true } = {}) {
  let origin = '';
  const provider = await simulatedProvider(providerPort, () => origin);
  let host;
  try {
    host = await startHost({ port: appPort, env: { Payments__Stripe__SecretKey: 'sk_test_local_trial', Payments__Stripe__WebhookSecret: SECRET, Payments__Stripe__ApiBase: `http://127.0.0.1:${providerPort}`, PublicBaseUrl: `http://127.0.0.1:${appPort}` } });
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
  const trial = await startTrial();
  const { host, owner, world } = trial;
  console.log(`
Open in a private window. Sample accounts exist only in this temporary database.
  Plans page        ${host.origin}/pricing/
  Request form      ${host.origin}/request-demo/?plan=business
  Company sign-in   ${host.origin}/auth/login/          ${world.people.admin.email}  /  ${world.people.admin.password}
                    then open ${host.origin}/admin/subscription/
  Owner sign-in     ${host.origin}/platform-owner/login/  ${owner.email}  /  ${owner.password}

Payments go to a SIMULATED provider. Press Enter (or Ctrl+C) to stop and drop the temporary database.`);
  let stopping = false;
  const stop = async () => { if (stopping) return; stopping = true; await trial.stop(); process.exit(0); };
  process.on('SIGINT', stop);
  process.stdin.once('data', stop);
})().catch(error => { console.error(error.message); process.exit(1); });
