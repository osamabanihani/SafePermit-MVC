/* STAGE B SCRIPT: real Zoom (Server-to-Server OAuth) verification. PREPARED, NOT RUN (needs your Zoom app credentials in the HOST's server configuration and a non-production host).
   It signs in as a supervisor who owns a RELEASED task (and optionally as a worker named on it), creates a real Zoom meeting through the website's API, checks that only the join link
   is exposed, then cancels the meeting at Zoom. It never sees the Zoom secret.
   Usage (PowerShell):
     $env:BASE_URL="https://staging.example.com"; $env:CONFIRM_NON_PRODUCTION="yes"
     $env:SUPERVISOR_EMAIL="..."; $env:SUPERVISOR_PASSWORD="..."; $env:TASK_ID="<id of a released task of this supervisor>"
     optional: $env:WORKER_EMAIL, $env:WORKER_PASSWORD (a worker named on that task)
     node tools/integration/verify-zoom.cjs
   While it waits it prints the join link: open it to confirm the meeting is real (waiting room on), then press Enter-equivalent by letting the wait finish (WAIT_SECONDS, default 60). */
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
    keep(r); let data = null, raw = ''; try { raw = await r.text(); data = JSON.parse(raw); } catch (_) { /* none */ }
    return { status: r.status, data, raw };
  };
}
const results = [];
const check = (name, ok, detail = '') => { results.push([ok, name]); console.log((ok ? '[PASS] ' : '[FAIL] ') + name + (detail ? ' — ' + detail : '')); return ok; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const taskId = need('TASK_ID');
  const sup = client();
  check('Supervisor signs in', (await sup('POST', '/api/auth/login', { email: need('SUPERVISOR_EMAIL'), password: need('SUPERVISOR_PASSWORD') })).status === 200);
  const start = new Date(Date.now() + 15 * 60000).toISOString();
  const created = await sup('POST', `/api/tasks/${taskId}/meeting`, { topic: 'SafePermit integration check', startAt: start, durationMinutes: 15 });
  if (!check('A real meeting is created', created.status === 201, created.data && created.data.code)) {
    console.log('Hint: 503 MEETINGS_NOT_CONFIGURED = Zoom settings missing on the host; 502/504 = Zoom refused or timed out (see the host log for the category, never the secret); 409 MEETING_EXISTS = the task already has one.');
    process.exit(1);
  }
  const m = created.data;
  check('Only the four public fields are returned', JSON.stringify(Object.keys(m).sort()) === JSON.stringify(['durationMinutes', 'joinUrl', 'startAt', 'topic']));
  check('The join link is a Zoom https link', /^https:\/\/([a-z0-9-]+\.)*(zoom\.us|zoomgov\.com)\//i.test(m.joinUrl), m.joinUrl.split('?')[0]);
  check('No host/start link or token appears anywhere in the answer', !/\/s\/\d|zak=|access_token|start_url/i.test(created.raw));
  console.log('\nJoin link (open it to confirm the meeting exists, waiting room on):\n  ' + m.joinUrl + '\n');

  if (process.env.WORKER_EMAIL) {
    const worker = client();
    await worker('POST', '/api/auth/login', { email: process.env.WORKER_EMAIL, password: need('WORKER_PASSWORD') });
    const seen = await worker('GET', `/api/tasks/${taskId}/meeting`);
    check('The named worker sees the same join link', seen.status === 200 && seen.data.joinUrl === m.joinUrl);
    check('The worker view has no host link either', !/\/s\/\d|zak=|start_url/i.test(seen.raw));
    check('A worker cannot cancel it', (await worker('DELETE', `/api/tasks/${taskId}/meeting`)).status === 404);
  }
  const wait = Number(process.env.WAIT_SECONDS || 60); console.log(`Waiting ${wait}s before cancelling the meeting...`); await sleep(wait * 1000);
  const removed = await sup('DELETE', `/api/tasks/${taskId}/meeting`);
  check('The meeting is cancelled at Zoom and removed', removed.status === 204, removed.data && removed.data.code);
  check('It is gone for the supervisor', (await sup('GET', `/api/tasks/${taskId}/meeting`)).status === 404);
  const failed = results.filter(([ok]) => !ok).length;
  console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll checks passed. In the Zoom web portal (Meetings) confirm the meeting no longer exists, then record the result in docs/deployment/INTEGRATION-TESTING.md.');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error('Script error:', e.message); process.exit(1); });
