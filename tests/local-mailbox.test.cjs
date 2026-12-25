/* The demo's local mailbox (tools/demo-lib/local-mailbox.cjs) and the settings tools/start-demo.cjs gives the site. No database, no browser, no real mail provider. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), http = require('node:http'), net = require('node:net'), path = require('node:path');
const repo = path.resolve(__dirname, '..');
const { createMailbox } = require('../tools/demo-lib/local-mailbox.cjs');
const { siteEnvironment, DATABASE, SITE } = require('../tools/start-demo.cjs');

const box = options => createMailbox({ smtpPort: 0, webPort: 0, siteOrigin: 'http://safepermit.localhost:5285', ...options });

/** Speaks SMTP one line at a time and returns every reply. */
function smtp(port, lines) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1'), replies = []; let i = 0, buffer = '';
    socket.on('error', reject); socket.on('close', () => resolve(replies));
    socket.on('data', chunk => {
      buffer += chunk; let at;
      while ((at = buffer.indexOf('\r\n')) >= 0) {
        replies.push(buffer.slice(0, at)); buffer = buffer.slice(at + 2);
        if (i < lines.length) socket.write(lines[i++] + '\r\n'); else socket.end();
      }
    });
  });
}
const mail = (to, message) => ['EHLO test', 'MAIL FROM:<no-reply@demo.safepermit.test>', `RCPT TO:<${to}>`, 'DATA', message + '\r\n.', 'QUIT'];
const get = (port, route, headers = {}, method = 'GET') => new Promise((resolve, reject) => {
  http.request({ port, host: '127.0.0.1', path: route, method, headers }, response => { let text = ''; response.on('data', d => { text += d; }); response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, text })); }).on('error', reject).end();
});

test('a message sent to the mailbox can be read on its page, decoded, newest first', async () => {
  const m = await box();
  try {
    const body = 'رابطك: http://safepermit.localhost:5285/auth/reset-password/#token=abc%2B1&email=a%40b.test\r\n';
    await smtp(m.smtpPort, mail('worker@demo.safepermit.test', ['To: worker@demo.safepermit.test', 'Subject: =?utf-8?B?' + Buffer.from('إعادة كلمة المرور').toString('base64') + '?=',
      'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', Buffer.from(body).toString('base64').replace(/(.{70})/g, '$1\r\n')].join('\r\n')));
    await smtp(m.smtpPort, mail('owner@demo.safepermit.test', ['Subject: Plain', ' folded', 'Content-Transfer-Encoding: quoted-printable', '', 'caf=C3=A9 long=', ' line', '..dot'].join('\r\n')));
    const list = JSON.parse((await get(m.webPort, '/messages')).text);
    assert.deepEqual(list.map(x => [x.to, x.subject]), [['owner@demo.safepermit.test', 'Plain folded'], ['worker@demo.safepermit.test', 'إعادة كلمة المرور']]);
    assert.equal(list[0].text, 'café long line\n.dot');
    assert.equal(list[1].text, body.trim());
  } finally { await m.close(); }
});

test('the mailbox answers this computer only, by its own names, and nothing can be changed through its page', async () => {
  const m = await box();
  try {
    assert.equal(m.address, '127.0.0.1', 'loopback only');
    // A page elsewhere that points its own name at 127.0.0.1 (DNS rebinding), or a tunnel, brings another Host.
    assert.equal((await get(m.webPort, '/messages', { Host: 'evil.example' })).status, 403);
    assert.equal((await get(m.webPort, '/', { Host: 'evil.example:' + m.webPort })).status, 403);
    assert.equal((await get(m.webPort, '/messages', {}, 'POST')).status, 405);
    assert.equal((await get(m.webPort, '/other')).status, 404);
    const page = await get(m.webPort, '/');
    assert.equal(page.status, 200);
    assert.match(page.headers['content-security-policy'], /default-src 'none'/);
    assert.equal(page.headers['access-control-allow-origin'], undefined);
    assert.equal(page.headers['cache-control'], 'no-store');
    assert.equal(page.headers['referrer-policy'], 'no-referrer');
    assert.ok(!/innerHTML/.test(page.text), 'message text is never written as HTML');
  } finally { await m.close(); }
});

test('an oversized message is refused and old messages make room', async () => {
  const m = await box({ maxBytes: 2000, maxMessages: 2 });
  try {
    const replies = await smtp(m.smtpPort, mail('a@b.test', 'Subject: big\r\n\r\n' + ('x'.repeat(70) + '\r\n').repeat(60)));
    assert.ok(replies.some(r => /^552 /.test(r)), replies.join(' | '));
    for (const n of [1, 2, 3]) await smtp(m.smtpPort, mail('a@b.test', `Subject: ${n}\r\n\r\nhello`));
    assert.deepEqual(JSON.parse((await get(m.webPort, '/messages')).text).map(x => x.subject), ['3', '2']);
  } finally { await m.close(); }
});

test('a taken port is reported instead of a half-started mailbox', async () => {
  const taken = net.createServer(); await new Promise(r => taken.listen(0, '127.0.0.1', r));
  try { await assert.rejects(box({ webPort: taken.address().port }), /already in use/); }
  finally { await new Promise(r => taken.close(r)); }
});

test('the demo starter keeps the approved database and sends mail only to the local mailbox', () => {
  const profile = JSON.parse(fs.readFileSync(path.join(repo, 'src/SafePermit.Web/Properties/launchSettings.json'), 'utf8')).profiles['MVC Demo'].environmentVariables;
  const env = siteEnvironment({ PATH: 'keep', Email__Smtp__Username: 'someone', email__smtp__password: 'ambient', Payments__Stripe__SecretKey: 'ambient', ConnectionStrings__SafePermit: 'Server=elsewhere' }, { smtpPort: 5286 });
  assert.equal(env.PATH, 'keep');
  assert.match(env.ConnectionStrings__SafePermit, new RegExp(`Server=localhost;Database=${DATABASE};`));
  assert.equal(DATABASE, 'SafePermit_Demo_MVC20261213');
  assert.deepEqual([env.Email__Smtp__Host, env.Email__Smtp__Port, env.Email__Smtp__Security, env.Email__Smtp__Username, env.Email__Smtp__Password], ['127.0.0.1', '5286', 'none', '', '']);
  assert.equal(env.email__smtp__password, undefined, 'nothing from the shell reaches the mail settings');
  assert.equal(env.Payments__Stripe__SecretKey, '');
  assert.equal(env.PublicBaseUrl, SITE); assert.equal(env.ASPNETCORE_URLS, 'http://127.0.0.1:5285');
  // Without the mailbox nobody would receive the link, so the plain profile keeps mail off and the page says so.
  assert.equal(profile.Email__Smtp__Host, ''); assert.equal(profile.Email__FromAddress, '');
});
