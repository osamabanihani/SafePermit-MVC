// Page discovery follows the published Razor catalog, never the asset-only wwwroot.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const repo = path.resolve(__dirname, '../..');
const catalog = fs.readFileSync(path.join(repo, 'src/SafePermit.Web/Models/PageCatalog.cs'), 'utf8');
const pages = [...catalog.matchAll(/new\("([^"]+)", "([^"]+)", "([^"]+)", "~\/Views\/([^"]+)"/g)]
  .map(([, key, route, alias, view]) => ({ key, route, alias, view }));
// Same count as MvcRenderingTests: 77 since the orphan /admin/resume-permit/ redirect was removed.
assert.equal(pages.length, 77, 'discover the complete MVC catalog, never a vacuous page loop');
assert.equal(new Set(pages.map(p => p.route)).size, pages.length);
function pagesOf(area) {
  const routes = pages.filter(p => p.route.startsWith('/' + area + '/') && p.route !== '/' + area + '/').map(p => p.route);
  assert.ok(routes.length > 0, 'nonempty MVC workspace: ' + area);
  return routes;
}
function pageSource(alias) {
  const page = pages.find(p => p.alias === '/' + alias.replace(/^\//, ''));
  assert.ok(page, 'cataloged Razor page: ' + alias);
  return fs.readFileSync(path.join(repo, 'src/SafePermit.Web/Views', page.view), 'utf8');
}
module.exports = { pages, pagesOf, pageSource };
