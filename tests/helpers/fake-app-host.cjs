/* A stand-in for the application process, used only by tests/app-host.test.cjs. FAKE_MODE selects one deterministic behaviour. */
const http = require('node:http');
const { spawn } = require('node:child_process');
const url = new URL(process.env.ASPNETCORE_URLS), mode = process.env.FAKE_MODE || 'ok';
const announce = () => console.log('info: Microsoft.Hosting.Lifetime[14]\n      Now listening on: ' + url.origin);
const alive = () => setInterval(() => {}, 1000);

function serve(done) {
  http.createServer((request, response) => {
    if (request.url === '/die') { response.end('bye'); setImmediate(() => process.exit(7)); return; }
    if (request.url === '/healthz/db' && mode === 'db-down') { response.writeHead(503); response.end('{"status":"unreachable"}'); return; }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(mode === 'other-body' ? '{"status":"ok","app":"another"}' : '{"status":"ok"}');
  }).listen(Number(url.port), url.hostname, done);
}

if (mode === 'exit') { console.error('Startup stopped: fake failure with ' + process.env.FAKE_PASSWORD + ' Password=hunter2secret;'); process.exit(3); }
else if (mode === 'never') alive();
else if (mode === 'claims') { announce(); alive(); }                       // says it listens, never does
else if (mode === 'delegate') {                                            // a grandchild listens instead of the launched process
  const inner = spawn(process.execPath, [__filename], { env: { ...process.env, FAKE_MODE: 'inner' }, stdio: 'ignore' });
  console.log('inner ' + inner.pid); announce(); alive();
} else if (mode === 'inner') serve(() => {});
else serve(() => { console.log('secret in output: ' + process.env.FAKE_PASSWORD); announce(); });
