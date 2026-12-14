/* STAGE B SCRIPT: real email provider verification. PREPARED, NOT RUN (needs your SMTP account configured on a non-production host).
   It signs in as the company Admin, asks the server to send a test mail to the Admin's own address, and waits until the outbox reports it sent. It then starts a password
   reset for RESET_EMAIL (a mailbox YOU control) so you can finish the flow by hand: open the mail, follow the link, set a password, try the link again.
   It never sees the SMTP password or the reset token.
   Usage (PowerShell):
     $env:BASE_URL="https://staging.example.com"; $env:CONFIRM_NON_PRODUCTION="yes"; $env:ADMIN_EMAIL="..."; $env:ADMIN_PASSWORD="..."
     optional: $env:RESET_EMAIL="a mailbox you control (an existing active account)"
     node tools/integration/verify-email.cjs */
const base = (process.env.BASE_URL || '').replace(/\/$/, '');
const need = k => { if (!process.env[k]) { console.error('Missing ' + k); process.exit(2); } return process.env[k]; };
if (!base) { console.error('Set BASE_URL to the STAGING or local host.'); process.exit(2); }
if (process.env.CONFIRM_NON_PRODUCTION !== 'yes') { console.error('Set CONFIRM_NON_PRODUCTION=yes to confirm this is not a production system.'); process.exit(2); }

function client() {
  const jar = new Map();
  const keep = r => { for (const c of r.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  return async (method, path, body) => {
    const c = await fetch(base + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(c);
    const token = (await c.json()).token;
    const r = await fetch(base + path, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(r); let data = null; try { data = await r.json(); } catch (_) { /* none */ }
    return { status: r.status, data };
  };
}
const results = [];
const check = (name, ok, detail = '') => { results.push([ok, name]); console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail ? ' — ' + detail : '')); return ok; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const admin = client();
  check('Admin signs in', (await admin('POST', '/api/auth/login', { email: need('ADMIN_EMAIL'), password: need('ADMIN_PASSWORD') })).status === 200);
  const caps = await (await fetch(base + '/api/auth/capabilities')).json();
  check('Password recovery is offered (email and PublicBaseUrl are configured)', caps.passwordRecovery === true, 'if false: Email__* or PublicBaseUrl are missing on the host');
  const before = (await admin('GET', '/api/admin/email/summary')).data;
  check('Mail is switched on', before && before.enabled === true);
  const test = await admin('POST', '/api/admin/email/test');
  check('A test mail is queued', test.status === 202, test.data && (test.data.code || test.data.status));
  let summary = before, deadline = Date.now() + 120000;
  while (Date.now() < deadline) { await sleep(3000); summary = (await admin('GET', '/api/admin/email/summary')).data; if (summary.pending === 0) break; }
  check('The outbox is empty (nothing stuck, retrying or waiting)', summary.pending === 0, 'pending=' + summary.pending);
  check('No message was given up on in the last 24 hours', summary.deadLast24h === (before.deadLast24h || 0), 'dead=' + summary.deadLast24h + ' (a dead message means the provider refused it; see the log categories)');
  check('At least one message was sent in the last 24 hours', summary.sentLast24h > (before.sentLast24h || 0), 'sent=' + summary.sentLast24h);
  console.log('\nNOW CHECK BY HAND: the Admin inbox received "SafePermit email test" (look in spam, and read the headers for spf/dkim/dmarc = pass).');

  if (process.env.RESET_EMAIL) {
    const asked = await client()('POST', '/api/auth/forgot-password', { email: process.env.RESET_EMAIL });
    check('A password reset was requested', asked.status === 202);
    const unknown = await client()('POST', '/api/auth/forgot-password', { email: 'nobody-' + Date.now() + '@example.invalid' });
    check('An unknown address gets the same answer', unknown.status === 202 && JSON.stringify(unknown.data) === JSON.stringify(asked.data));
    console.log('\nNOW BY HAND with the mailbox ' + process.env.RESET_EMAIL + ': open "Reset your SafePermit password", follow the link, choose a new password, then open the same link again (it must say it is not valid). Nothing should arrive for the unknown address.');
  }
  const failed = results.filter(([ok]) => !ok).length;
  console.log(failed ? `\n${failed} automatic check(s) FAILED` : '\nAutomatic checks passed. Finish the manual steps above and record the results in docs/deployment/EMAIL.md (evidence log).');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Script error:', e.message); process.exit(1); });
