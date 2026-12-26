/* Phase 8: a supervisor creates a video meeting for a released task in the browser, the named worker sees the join link, and removing it cancels it at
   the provider. Zoom is replaced by a local server that answers OAuth and the meeting calls.
   Run: Configuration=Release node --test tests/server/meetings.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const crypto = require('crypto');
const { startHost, delay } = require('./harness.cjs');

function fakeZoom(port) {
  const created = [], deleted = []; let tokens = 0;
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', c => body += c);
    req.on('end', () => {
      const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(data === undefined ? '' : JSON.stringify(data)); };
      if (req.method === 'POST' && req.url.startsWith('/oauth/token')) {
        const ok = req.headers.authorization === 'Basic ' + Buffer.from('client-id:client-secret').toString('base64') && /grant_type=account_credentials&account_id=acct-1/.test(req.url);
        if (!ok) return send(401, { error: 'bad credentials' });
        tokens++; return send(200, { access_token: 'tok_' + tokens, expires_in: 3600 });
      }
      if (!/^Bearer tok_/.test(req.headers.authorization || '')) return send(401, { message: 'no token' });
      if (req.method === 'POST' && req.url === '/v2/users/me/meetings') {
        const id = 8000000000 + created.length; const data = JSON.parse(body);
        created.push(data);
        return send(201, { id, join_url: 'https://zoom.test/j/' + id + '?pwd=abc', start_url: 'https://zoom.test/s/secret-host-link', topic: data.topic });
      }
      if (req.method === 'DELETE' && /^\/v2\/meetings\/\d+$/.test(req.url)) { deleted.push(req.url.split('/').pop()); return send(204); }
      return send(404, {});
    });
  });
  return new Promise(resolve => server.listen(port, '127.0.0.1', () => resolve({ created, deleted, tokens: () => tokens, close: () => new Promise(r => server.close(r)) })));
}

test('server-mode task meetings through the browser', { timeout: 600000 }, async t => {
  const zoom = await fakeZoom(5393);
  const host = await startHost({ port: 5314, env: { Zoom__AccountId: 'acct-1', Zoom__ClientId: 'client-id', Zoom__ClientSecret: 'client-secret', Zoom__AllowedJoinHosts: 'zoom.test', Zoom__ApiBase: 'http://127.0.0.1:5393/v2', Zoom__OAuthBase: 'http://127.0.0.1:5393' } });
  const world = await host.company();
  const b = await host.browser();
  const task = await host.task(world, { title: 'Weld pump bracket' });
  try {
    await t.test('the supervisor creates a meeting from the assignments page', async () => {
      await b.signIn(world.people.supervisor);
      await b.goto('/supervisor/assignments/');
      await b.until(() => !!document.querySelector('.sp-task-meeting button'), 'create meeting button');
      await b.eval(() => document.querySelector('.sp-task-meeting button').click());
      await b.until(() => !!document.querySelector('.sp-task-meeting__form'), 'meeting form');
      await b.eval(() => { const f = document.querySelector('.sp-task-meeting__form'); f.querySelector('input[type=text]').value = 'Toolbox talk'; f.requestSubmit(); });
      await b.until(() => !!document.querySelector('.sp-task-meeting a[href*="zoom.test"]'), 'join link after creation');
      assert.match(await b.eval(() => document.querySelector('.sp-task-meeting').innerText), /Toolbox talk/);
      assert.equal(zoom.created.length, 1);
      assert.equal(zoom.created[0].topic, 'Toolbox talk');
      assert.equal(await b.eval(() => document.body.innerHTML.includes('secret-host-link')), false, 'the host start link is never sent to the page');
      await b.goto('/supervisor/dashboard/'); await b.signOut();
    });

    await t.test('the named worker sees the join link and cannot manage the meeting', async () => {
      await b.signIn(world.people.worker);
      await b.goto('/worker/tasks/');
      await b.until(() => !!document.querySelector('.sp-task-meeting a[href*="zoom.test"]'), 'worker join link');
      const link = await b.eval(() => { const a = document.querySelector('.sp-task-meeting a[href*="zoom.test"]'); return { href: a.href, target: a.target, rel: a.rel }; });
      assert.match(link.href, /^https:\/\/zoom\.test\/j\//); assert.equal(link.target, '_blank'); assert.match(link.rel, /noopener/);
      assert.equal(await b.eval(() => [...document.querySelectorAll('.sp-task-meeting button')].length), 0, 'no manage buttons for a worker');
      // On a phone the link stays inside the row and is tall enough for a finger.
      await b.command('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: false });
      const phone = await b.eval(() => { const a = document.querySelector('.sp-worker-table .sp-wt__meeting a'), link = a.getBoundingClientRect(), cell = a.closest('td').getBoundingClientRect(); return { tall: link.height >= 43.5, inside: link.left >= cell.left - 1 && link.right <= cell.right + 1, wide: document.documentElement.scrollWidth > innerWidth + 1 }; });
      assert.deepEqual(phone, { tall: true, inside: true, wide: false });
      await b.command('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      // The task's own page names the topic and offers the same link, still without manage buttons.
      await b.goto('/worker/tasks/?task=' + encodeURIComponent(task.id));
      await b.until(() => !!document.querySelector('article .sp-task-meeting a[href*="zoom.test"]'), 'join link on the task page');
      assert.match(await b.eval(() => document.querySelector('.sp-task-meeting').innerText), /Toolbox talk/);
      assert.equal(await b.eval(() => document.querySelectorAll('.sp-task-meeting button').length), 0);
      await b.goto('/worker/dashboard/'); await b.signOut();
      const other = await world.sessions.other.raw('GET', `/api/tasks/${task.id}/meeting`);
      assert.equal(other.status, 404, 'a worker who is not named sees nothing');
    });

    await t.test('removing the meeting cancels it at the provider', async () => {
      await b.signIn(world.people.supervisor);
      await b.goto('/supervisor/assignments/');
      await b.until(() => !![...document.querySelectorAll('.sp-task-meeting button')].find(x => /Cancel meeting/.test(x.textContent)), 'cancel button');
      await b.eval(() => [...document.querySelectorAll('.sp-task-meeting button')].find(x => /Cancel meeting/.test(x.textContent)).click());
      await b.until(() => !!document.querySelector('.sp-task-meeting button') && !document.querySelector('.sp-task-meeting a[href*="zoom.test"]'), 'create button again');
      for (let i = 0; i < 20 && zoom.deleted.length === 0; i++) await delay(150);
      assert.equal(zoom.deleted.length, 1);
      assert.equal(zoom.tokens(), 1, 'the OAuth token is reused');
      await b.goto('/supervisor/dashboard/'); await b.signOut();
    });
  } finally { await b.close(); await zoom.close(); await host.stop(); }
});
