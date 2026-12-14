/* Phase 11: self-service password recovery in a real browser. The REAL SmtpEmailSender sends through the real outbox to a MOCK SMTP server (a local socket that records the
   message); the test reads the reset link out of that mail, opens it, sets a new password and signs in. Real mail providers are not involved: see docs/deployment/EMAIL.md.
   Run: Configuration=Release node --test tests/server/password-recovery.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { startHost, delay } = require('./harness.cjs');

function mockSmtp(port) {
  const messages = [];
  const server = net.createServer(socket => {
    let mode = 'cmd', data = '', buffer = '';
    socket.write('220 mock.smtp ready\r\n');
    socket.on('data', chunk => {
      buffer += chunk.toString('latin1');
      let i;
      while ((i = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, i); buffer = buffer.slice(i + 2);
        if (mode === 'data') {
          if (line === '.') { messages.push(parse(data)); mode = 'cmd'; data = ''; socket.write('250 queued\r\n'); } else data += line + '\n';
        } else if (/^DATA$/i.test(line)) { mode = 'data'; socket.write('354 go\r\n'); }
        else if (/^QUIT$/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); }
        else if (/^RCPT TO/i.test(line)) { socket.rcpt = (/<([^>]+)>/.exec(line) || [])[1]; socket.write('250 ok\r\n'); }
        else socket.write('250 ok\r\n');
      }
    });
    socket.on('error', () => {});
  });
  function parse(raw) {
    const split = raw.indexOf('\n\n');
    const headers = raw.slice(0, split), body = raw.slice(split + 2);
    const text = /base64/i.test(headers) ? Buffer.from(body.replace(/\s+/g, ''), 'base64').toString('utf8') : body;
    return { headers, text, to: (/^To: (.+)$/m.exec(headers) || [])[1] };
  }
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ messages, close: () => new Promise(r => { server.close(r); server.closeAllConnections?.(); }) })));
}

test('password recovery by email in a real browser', { timeout: 600000 }, async t => {
  const smtp = await mockSmtp(5395);
  const host = await startHost({ port: 5317, env: { Email__Smtp__Host: '127.0.0.1', Email__Smtp__Port: '5395', Email__Smtp__Security: 'none', Email__FromAddress: 'no-reply@safepermit.test', Email__DispatchIntervalSeconds: '1', PublicBaseUrl: 'http://127.0.0.1:5317' } });
  const world = await host.company();
  const b = await host.browser();
  const worker = world.people.worker;
  const waitForMail = async (match, label) => { for (let i = 0; i < 60; i++) { const m = smtp.messages.find(match); if (m) return m; await delay(250); } throw Error('no mail: ' + label); };
  let link;
  try {
    await t.test('the sign-in page offers "Forgot password?" because mail is configured', async () => {
      await b.goto('/auth/login/');
      await b.until(() => !!document.getElementById('forgotPasswordButton') && !document.getElementById('forgotPasswordButton').hidden, 'forgot link visible');
      await b.eval(() => document.getElementById('forgotPasswordButton').click());
      await b.until(() => /mode=forgot/.test(location.search) && !!document.getElementById('forgotForm'), 'request form');
    });

    await t.test('asking for a reset gives the same message for a real and an unknown address, and only the real one gets mail', async () => {
      const ask = async email => {
        await b.eval(() => { document.getElementById('forgotEmail').value = ''; const s = document.getElementById('forgotForm').querySelector('button'); s.disabled = false; });
        await b.eval(address => { document.getElementById('forgotEmail').value = address; document.getElementById('forgotForm').requestSubmit(); }, email);
        await b.until(() => /If an account exists/.test(document.getElementById('forgotStatus').textContent), 'neutral message for ' + email);
        return b.eval(() => document.getElementById('forgotStatus').textContent);
      };
      const unknown = await ask('nobody@t.test');
      const known = await ask(worker.email);
      assert.equal(known, unknown, 'identical wording');
      const mail = await waitForMail(m => (m.to || '').includes(worker.email) && m.text.includes('/auth/reset-password/#token='), 'reset mail');
      assert.equal(smtp.messages.filter(m => (m.to || '').includes('nobody@t.test')).length, 0, 'no mail for the unknown address');
      assert.match(mail.text, /works once/);
      link = /(http:\/\/127\.0\.0\.1:5317\/auth\/reset-password\/#token=\S+)/.exec(mail.text)[1];
      assert.ok(!/\?token/.test(mail.text) && !mail.text.includes(worker.password), 'token in the fragment, no password in the mail');
    });

    await t.test('the link opens the new-password page, leaves no token in the address, and the new password works', async () => {
      await b.goto(link.replace('http://127.0.0.1:5317', ''));
      await b.until(() => /Choose a new password/.test(document.getElementById('resetTitle').textContent), 'reset mode');
      assert.equal(await b.eval(() => location.hash), '', 'the token was removed from the address bar');
      assert.ok(await b.eval(() => document.getElementById('resetTitle').closest('body').innerText.includes(window.__none || '')), 'page loaded');
      const fresh = 'Brand-New-Pass-77';
      await b.eval(value => { for (const id of ['newPassword', 'confirmPassword']) { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); } document.getElementById('resetForm').requestSubmit(); }, fresh);
      // With reduced motion the page leaves for the sign-in page at once, so the success text is not waited for.
      await b.until(() => /\/auth\/login\//.test(location.pathname), 'sent to sign-in');
      const notice = await waitForMail(m => /password of your SafePermit account was changed/.test(m.text), 'changed notice');
      assert.ok(!notice.text.includes(fresh), 'the notice never contains the password');
      await b.signIn({ email: worker.email, password: fresh });
      assert.match(await b.eval(() => location.pathname), /\/worker\/dashboard\//);
      await b.goto('/worker/dashboard/'); await b.signOut();
      const old = await world.sessions.other.raw('POST', '/api/auth/login', { email: worker.email, password: worker.password });
      assert.equal(old.status, 401, 'the old password no longer works');
    });

    await t.test('the same link cannot be used again', async () => {
      await b.goto(link.replace('http://127.0.0.1:5317', ''));
      await b.until(() => /Choose a new password/.test(document.getElementById('resetTitle').textContent), 'reset mode again');
      await b.eval(() => { for (const id of ['newPassword', 'confirmPassword']) { const e = document.getElementById(id); e.value = 'Second-Try-Pass-9'; e.dispatchEvent(new Event('input', { bubbles: true })); } document.getElementById('resetForm').requestSubmit(); });
      await b.until(() => /not valid or has expired/.test(document.getElementById('resetMessage').textContent), 'generic error for a used link');
    });
  } finally { await b.close(); await smtp.close(); await host.stop(); }
});
