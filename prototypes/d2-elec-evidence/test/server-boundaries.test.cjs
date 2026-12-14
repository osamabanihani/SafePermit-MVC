const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { create } = require('../serve.cjs');

test('D2 static preview serves only the prototype and the explicit design-asset allow-list', async t => {
  const server = create(); await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  for (const route of ['/', '/index.html', '/proto.css', '/proto.js', '/proto-data.js', '/ref/shared/css/tokens.css']) {
    await t.test('allows ' + route, async () => { const response = await fetch(origin + route); assert.equal(response.status, 200); assert.equal(response.headers.get('set-cookie'), null); assert.match(response.headers.get('content-security-policy'), /connect-src 'none'/); await response.arrayBuffer(); });
  }
  await t.test('allows a bundled cinematic font', async () => {
    const fonts = fs.readdirSync(path.resolve(__dirname, '../../../src/SafePermit.Web/wwwroot/assets/fonts/cinematic')).filter(name => name.endsWith('.woff2'));
    assert.ok(fonts.length > 0);
    const response = await fetch(origin + '/ref/assets/fonts/cinematic/' + fonts[0]);
    assert.equal(response.status, 200); assert.match(response.headers.get('content-type'), /font\/woff2/); await response.arrayBuffer();
  });
  for (const route of ['/api/permits', '/worker/', '/serve.cjs', '/test/run.cjs', '/test-output/results.json', '/README.md', '/screenshots/role-worker-c2-en.png', '/ref/shared/js/data-adapter.js', '/..%2F..%2Fsrc%2FSafePermit.Web%2Fwwwroot%2Fauth%2Flogin%2Findex.html', '/..%5C..%5Csrc%5CSafePermit.Web%5Cwwwroot%5Cauth%5Clogin%5Cindex.html', '/ref/assets/fonts/cinematic/..%2F..%2F..%2Fshared%2Fjs%2Fdata-adapter.js']) {
    await t.test('refuses ' + route, async () => { const response = await fetch(origin + route); assert.equal(response.status, 404); assert.equal(response.headers.get('location'), null); await response.arrayBuffer(); });
  }
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    await t.test('refuses ' + method, async () => { const response = await fetch(origin, { method }); assert.equal(response.status, 405); await response.arrayBuffer(); });
  }
  await t.test('HEAD has no response body', async () => { const response = await fetch(origin, { method: 'HEAD' }); assert.equal(response.status, 200); assert.equal((await response.arrayBuffer()).byteLength, 0); });
});
