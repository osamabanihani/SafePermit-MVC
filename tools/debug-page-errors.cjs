/* Developer helper: opens a page of the site (static server, local mode) after seeding localStorage and prints console errors.
   Usage: node tools/debug-page-errors.cjs <path> [<json of localStorage entries>] */
const path = require('path');
const { launch } = require(path.resolve(__dirname, '../tests/helpers/browser.cjs'));
(async () => {
  const b = await launch(path.resolve(__dirname, '..'));
  try {
    await b.goto('/auth/login/');
    if (process.argv[3]) await b.eval(entries => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }, JSON.parse(process.argv[3]));
    await b.goto(process.argv[2]);
    await b.delay(1500);
    console.log('errors:', JSON.stringify(b.errors, null, 1));
    console.log('url:', await b.eval(() => location.href));
  } finally { await b.close(); }
})();
