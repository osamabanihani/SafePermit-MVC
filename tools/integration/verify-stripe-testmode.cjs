/* STAGE B SCRIPT: real Stripe TEST-MODE verification. PREPARED, NOT RUN (it needs your Stripe test account and a running non-production host).
   It uses only the website's own API as a company Admin, plus you paying with Stripe's TEST card in the hosted page. It never sees a Stripe key.
   Steps it checks: (1) the Admin has an issued USD invoice and online payment is on, (2) a hosted checkout opens, (3) after you pay with 4242 4242 4242 4242 the invoice
   becomes paid within the wait time, (4) it reports whether the webhook or the reconciliation settled it (look at the owner audit: ONLINE_PAYMENT_CONFIRMED actor), (5) paying twice is impossible.
   Usage (PowerShell):
     $env:BASE_URL="https://staging.example.com"; $env:CONFIRM_NON_PRODUCTION="yes"; $env:ADMIN_EMAIL="..."; $env:ADMIN_PASSWORD="..."
     node tools/integration/verify-stripe-testmode.cjs
   Optional: OWNER_EMAIL / OWNER_PASSWORD to read the audit trail and run the owner reconciliation at the end; WAIT_MINUTES (default 10). */
const base = (process.env.BASE_URL || '').replace(/\/$/, '');
const need = k => { if (!process.env[k]) { console.error('Missing ' + k); process.exit(2); } return process.env[k]; };
if (!base) { console.error('Set BASE_URL to the STAGING or local host.'); process.exit(2); }
if (process.env.CONFIRM_NON_PRODUCTION !== 'yes') { console.error('Set CONFIRM_NON_PRODUCTION=yes to confirm this is not a production system.'); process.exit(2); }

function client() {
  const jar = new Map();
  const keep = r => { for (const c of r.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  return async (method, path, body, headers = {}) => {
    const c = await fetch(base + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(c);
    const token = (await c.json()).token;
    const r = await fetch(base + path, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(r); let data = null; try { data = await r.json(); } catch (_) { /* none */ }
    return { status: r.status, data };
  };
}
const results = [];
const check = (name, ok, detail = '') => { results.push([ok, name]); console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail ? ' — ' + detail : '')); return ok; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const admin = client();
  const login = await admin('POST', '/api/auth/login', { email: need('ADMIN_EMAIL'), password: need('ADMIN_PASSWORD') });
  if (!check('Admin signs in', login.status === 200)) process.exit(1);
  let billing = (await admin('GET', '/api/billing')).data;
  check('Online payment is switched on', billing && billing.onlinePayments === true, 'if false: Stripe keys are not configured on the host');
  const invoice = billing && billing.invoices.find(i => i.status === 'issued' && i.canPayOnline);
  if (!check('An issued USD invoice exists for this Admin', !!invoice, 'create one through the owner workspace first')) process.exit(1);

  const checkout = await admin('POST', `/api/billing/invoices/${invoice.id}/checkout`);
  check('Hosted checkout opens', checkout.status === 200 && /^https:\/\/checkout\.stripe\.com\//.test(checkout.data && checkout.data.url), checkout.data && checkout.data.code);
  if (checkout.status !== 200) process.exit(1);
  console.log('\nOPEN THIS URL and pay with the TEST card 4242 4242 4242 4242 (any future date, any CVC):\n  ' + checkout.data.url + '\n');

  const deadline = Date.now() + Number(process.env.WAIT_MINUTES || 10) * 60000; let status = 'issued', started = Date.now();
  while (Date.now() < deadline && status !== 'paid') { await sleep(5000); billing = (await admin('GET', '/api/billing')).data; status = billing.invoices.find(i => i.id === invoice.id).status; }
  const seconds = Math.round((Date.now() - started) / 1000);
  check('Invoice becomes paid after the test payment', status === 'paid', status === 'paid' ? `after ${seconds}s (webhook latency or reconciliation)` : 'still issued: check the webhook endpoint, signing secret, and `payment_webhook_events`');
  const refresh = await admin('POST', `/api/billing/invoices/${invoice.id}/refresh`);
  check('Refresh after payment is harmless', refresh.status === 200 && refresh.data.status === 'paid');
  const again = await admin('POST', `/api/billing/invoices/${invoice.id}/checkout`);
  check('A paid invoice cannot be paid again', again.status === 409 && again.data && again.data.code === 'INVOICE_NOT_PAYABLE');

  if (process.env.OWNER_EMAIL) {
    const owner = client();
    await owner('POST', '/api/auth/login', { email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD });
    const snap = (await owner('GET', '/api/owner/commercial-snapshot')).data;
    const payments = snap.payments.filter(p => p.invoiceId === invoice.id);
    check('Exactly one online payment is recorded', payments.length === 1 && payments[0].method === 'online-card');
    const audit = snap.audit.filter(a => a.type === 'ONLINE_PAYMENT_CONFIRMED').slice(-1)[0];
    console.log('Settled by: ' + (audit ? audit.actor : 'unknown') + '  (payment-provider:stripe = webhook, payment-reconciliation = found by the server)');
    const rec = await owner('POST', '/api/owner/payments/reconcile', {});
    check('Owner reconciliation runs and changes nothing', rec.status === 200 && rec.data.applied === 0, JSON.stringify(rec.data));
  }
  const failed = results.filter(([ok]) => !ok).length;
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed. Record the date, host and result in docs/deployment/INTEGRATION-TESTING.md (evidence log).');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Script error:', e.message); process.exit(1); });
