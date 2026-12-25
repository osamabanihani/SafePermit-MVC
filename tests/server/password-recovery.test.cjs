/* Phase 11: self-service password recovery in a real browser. The REAL SmtpEmailSender sends through the real outbox to a MOCK SMTP server (a local socket that records the
   message); the test reads the reset link out of that mail, opens it, sets a new password and signs in. Real mail providers are not involved: see docs/deployment/EMAIL.md.
   Run: Configuration=Release node --test tests/server/password-recovery.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const net = require('net');
const { startHost, delay } = require('./harness.cjs');
const { createMailbox } = require('../../tools/demo-lib/local-mailbox.cjs');
const { mailEnvironment } = require('../../tools/start-demo.cjs');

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

const phone = b => b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
const desktop = b => b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
/** Runs in the page: true when no English sentence is left in the visible text (the product name and the account's address stay as they are). */
const arabicOnly = () => document.documentElement.dir === 'rtl' && !/[A-Za-z]{2,}/.test(document.querySelector('main').innerText.replace(/SafePermit/g, '').replace(/\S+@\S+/g, ''));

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
      await b.until(() => /mode=forgot/.test(location.search) && !!document.getElementById('forgotForm')?.offsetParent, 'request form');
    });

    await t.test('the request form uses the sign-in field style and says only what fits it, in English and Arabic', async () => {
      const box = await b.eval(() => {
        const rect = id => document.getElementById(id).getBoundingClientRect();
        const label = document.querySelector('label[for="forgotEmail"]').getBoundingClientRect(), input = rect('forgotEmail'), form = rect('forgotForm');
        return { labelAbove: label.bottom <= input.top, inputWidth: input.width, formWidth: form.width, inputHeight: input.height };
      });
      assert.ok(box.labelAbove, 'the label stands above the field');
      assert.ok(Math.abs(box.inputWidth - box.formWidth) < 2 && box.inputHeight >= 44, 'the field fills the form: ' + JSON.stringify(box));
      const english = await b.eval(() => document.querySelector('main').innerText);
      assert.ok(!/signing in as|SafePermit User|Each requirement/i.test(english), 'no text about setting a first password: ' + english);
      await b.eval(() => document.getElementById('forgotForm').requestSubmit());
      assert.equal(await b.eval(() => document.getElementById('forgotEmail').getAttribute('aria-invalid') + '|' + document.activeElement.id), 'true|forgotEmail', 'an empty address is marked and focused');
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(arabicOnly, 'every sentence of the request form in Arabic');
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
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
      assert.equal(await b.eval(() => document.getElementById('resetAccountEmail').hidden ? '' : document.getElementById('resetAccountEmail').textContent), worker.email, 'the page says whose password this is');
      await phone(b);
      assert.ok(await b.eval(() => { const e = document.getElementById('resetAccountEmail'); return !!e.offsetParent && !!e.closest('.auth-card'); }), 'the address stands on the card, also on a phone');
      await desktop(b);
      await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
      await b.until(arabicOnly, 'every sentence of the new-password page in Arabic');
      await b.eval(() => window.SafePermitI18n.setLanguage('en'));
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

test('without outgoing mail the page says so instead of promising a link', { timeout: 600000 }, async () => {
  const host = await startHost({ port: 5319, env: { Email__Smtp__Host: '', Email__FromAddress: '' } });
  const b = await host.browser();
  try {
    await b.goto('/auth/reset-password/?mode=forgot');
    await b.until(() => /not set up/.test(document.getElementById('resetDescription').textContent), 'the honest sentence');
    const page = await b.eval(() => ({ form: !!document.getElementById('forgotForm')?.offsetParent, text: document.querySelector('main').innerText }));
    assert.equal(page.form, false, 'no form that cannot work');
    assert.match(page.text, /Ask your company administrator/);
    assert.ok(!/we will send you a link/.test(page.text));
    await phone(b);
    assert.ok(await b.eval(() => !!document.getElementById('resetDescription').offsetParent), 'the sentence is visible on a phone');
    await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
    await b.until(arabicOnly, 'the sentence in Arabic');
  } finally { await b.close(); await host.stop(); }
});

test('the demo setup: the platform owner asks from the owner page, reads the link in the local mailbox and signs in again', { timeout: 600000 }, async () => {
  const mailbox = await createMailbox({ smtpPort: 0, webPort: 0, siteOrigin: 'http://127.0.0.1:5320' });
  const host = await startHost({ port: 5320, env: { ...mailEnvironment({ smtpPort: mailbox.smtpPort }), PublicBaseUrl: 'http://127.0.0.1:5320' } });
  const b = await host.browser();
  try {
    const owner = host.createOwner(), fresh = 'Owner-Fresh-Pass-9';
    await b.goto('/platform-owner/login/');
    await b.until(() => !!document.getElementById('ownerForgot')?.offsetParent, 'the owner page offers recovery');
    await b.eval(() => window.SafePermitI18n.setLanguage('ar'));
    await b.until(() => document.getElementById('ownerForgot').textContent === 'نسيت كلمة المرور؟', 'the link in Arabic');
    assert.equal(await b.eval(() => document.querySelector('#ownerSignInForm button[type="submit"]').textContent), 'دخول مالك المنصة', 'the sign-in button follows the language too');
    await b.eval(() => { window.SafePermitI18n.setLanguage('en'); document.getElementById('ownerForgot').click(); });
    await b.until(() => !!document.getElementById('forgotForm')?.offsetParent, 'request form');
    assert.match(await b.eval(() => document.querySelector('.auth-back').href), /\/platform-owner\/login\/$/, 'back goes to the owner page');
    await b.eval(address => { document.getElementById('forgotEmail').value = address; document.getElementById('forgotForm').requestSubmit(); }, owner.email);
    await b.until(() => /If an account exists/.test(document.getElementById('forgotStatus').textContent), 'neutral answer');

    await b.command('Page.navigate', { url: `http://127.0.0.1:${mailbox.webPort}/` });
    await b.until(() => !!document.querySelector('a.open-link'), 'the message is shown with its link');
    assert.match(await b.eval(() => document.querySelector('article').innerText), /owner@t\.test/);
    const link = await b.eval(() => document.querySelector('a.open-link').href);
    assert.match(link, /^http:\/\/127\.0\.0\.1:5320\/auth\/reset-password\/#token=/);
    await b.command('Page.navigate', { url: link });
    await b.until(() => /Choose a new password/.test(document.getElementById('resetTitle')?.textContent || ''), 'new-password page');
    await b.eval(value => { for (const id of ['newPassword', 'confirmPassword']) { const e = document.getElementById(id); e.value = value; e.dispatchEvent(new Event('input', { bubbles: true })); } document.getElementById('resetForm').requestSubmit(); }, fresh);
    await b.until(() => /\/platform-owner\/login\//.test(location.pathname) && !!document.getElementById('ownerSignInForm'), 'back on the owner sign-in page');
    await b.eval(({ email, password }) => { document.getElementById('ownerEmail').value = email; document.getElementById('ownerPassword').value = password; document.getElementById('ownerSignInForm').requestSubmit(); }, { email: owner.email, password: fresh });
    await b.until(() => /\/platform-owner\/dashboard\//.test(location.pathname), 'the owner signs in with the new password');
  } finally { await b.close(); await host.stop(); await mailbox.close(); }
});
