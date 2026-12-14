// Local preview server for the D2 ELEC prototype. Static, read-only, loopback only.
// It serves this folder at "/" and a short allow-list of existing wwwroot design assets at "/ref/" (never copied).
// It has no API, no database, no cookies and no connection to the SafePermit host or its configuration.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const here = __dirname;
const wwwroot = path.resolve(here, '../../src/SafePermit.Web/wwwroot');
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.woff2':'font/woff2','.svg':'image/svg+xml','.png':'image/png'};
const refAllow = [/^shared\/css\/tokens\.css$/, /^assets\/fonts\/cinematic\/[\w.-]+\.woff2$/];
const prototypeFiles = new Set(['index.html', 'proto.css', 'proto.js', 'proto-data.js']);
function resolve(pathname) {
  if (pathname.startsWith('/ref/')) {
    const rel = pathname.slice(5);
    if (!refAllow.some(r => r.test(rel))) return null;
    return path.resolve(wwwroot, rel);
  }
  const rel = pathname === '/' ? 'index.html' : pathname.slice(1);
  if (!prototypeFiles.has(rel)) return null;
  return path.resolve(here, rel);
}
function create() {
  return http.createServer((req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
      const file = resolve(decodeURIComponent(new URL(req.url, 'http://local').pathname));
      const ok = file && (file.startsWith(here + path.sep) || file.startsWith(wwwroot + path.sep)) && fs.statSync(file).isFile();
      if (!ok) { res.writeHead(404); return res.end('Not found'); }
      res.writeHead(200, {'content-type': mime[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store',
        'x-robots-tag': 'noindex', 'content-security-policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'none'; form-action 'none'; frame-ancestors 'none'"});
      fs.createReadStream(file).pipe(res);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}
module.exports = { create };
if (require.main === module) {
  const port = Number(process.env.PORT || 5179);
  create().listen(port, '127.0.0.1', () => console.log(`D2 ELEC prototype (synthetic, non-operational): http://127.0.0.1:${port}/`));
}
