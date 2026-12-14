/* Release A demo setup (A4): a small client for the application's own HTTP API, with a cookie jar and CSRF handling.
   The demo tools create every record through the real API, so every rule the application enforces applies to the demo data too. */
'use strict';

function session(origin, fetchImpl = (...args) => fetch(...args)) {
  const jar = new Map();
  const keep = response => { for (const c of response.headers.getSetCookie()) { const [pair] = c.split(';'); const [k, ...v] = pair.split('='); if (/expires=Thu, 01 Jan 1970/i.test(c)) jar.delete(k); else jar.set(k, v.join('=')); } };
  const cookie = () => [...jar].map(([k, v]) => k + '=' + v).join('; ');
  async function raw(method, url, body) {
    const csrfResponse = await fetchImpl(origin + '/api/auth/csrf', { headers: { cookie: cookie() } }); keep(csrfResponse);
    const token = (await csrfResponse.json()).token;
    const response = await fetchImpl(origin + url, { method, headers: { cookie: cookie(), 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(response);
    let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
    return { status: response.status, data };
  }
  async function call(method, url, body) {
    const result = await raw(method, url, body);
    // The message never includes a request body, so a password cannot reach a log through an error.
    if (result.status >= 400) throw Error(`${method} ${url} -> ${result.status} ${JSON.stringify(result.data)}`);
    return result.data;
  }
  return { call, raw, get: url => call('GET', url) };
}

module.exports = { session };
