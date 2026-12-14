/* Read-only audit of browser-local storage use and of the legacy browser tests. Prints JSON (or a summary with --summary); changes nothing.
   Classification of a storage key:
     preference  - language, theme, sidebar and similar choices that stay in the browser by design
     business    - data that belongs on the server (permits, tasks, accounts, safety records, reports, commercial records, messages)
     cache/temp  - drafts, recovery copies, one-shot handoff values
   Run: node tools/audit-legacy.cjs [--summary] */
const fs = require('fs'), path = require('path');
const root = path.resolve(__dirname, '..');
const www = path.join(root, 'src/SafePermit.Web/wwwroot');
const skip = /[\\/](vendor|archive)[\\/]|\.min\.js$/;

function walk(dir, ext, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!skip.test(p + path.sep)) walk(p, ext, out); } else if (ext.test(e.name) && !skip.test(p)) out.push(p);
  }
  return out;
}

const PREFERENCE = /(theme|language|lang|sidebar|pin|locale|motion|consent|cookie|tour|dismiss|collapsed|view-?mode|density|font)/i;
const BUSINESS = /(permit|task|assign|account|user|session|role|safety|gate|isolation|stop|resume|incident|corrective|passport|risk|report|audit|message|notification|commercial|owner|business|invoice|quote|subscription|site|area|history|lifecycle|completion|inspection|simops)/i;
const TEMP = /(draft|recover|handoff|pending|queue|context|return|next|flash|once|snapshot|scroll)/i;
const classify = full => { const key = full.replace(/^safepermit[:_-]?/i, ''); return (TEMP.test(key) && !PREFERENCE.test(key)) ? 'cache/temp' : PREFERENCE.test(key) && !BUSINESS.test(key) ? 'preference' : BUSINESS.test(key) ? 'business' : 'preference?'; };

const files = walk(www, /\.js$/);
const refs = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  const rel = path.relative(www, file).replace(/\\/g, '/');
  const count = (text.match(/\b(localStorage|sessionStorage)\b/g) || []).length;
  if (!count) continue;
  const keys = new Set();
  for (const m of text.matchAll(/(?:localStorage|sessionStorage)\s*\.\s*(?:getItem|setItem|removeItem)\s*\(\s*(['"`])([^'"`]+)\1/g)) keys.add(m[2]);
  for (const m of text.matchAll(/\b(?:key|KEY|storageKey|STORAGE_KEY)\s*=\s*(['"`])((?:safePermit|sp)[^'"`]+)\1/g)) keys.add(m[2]);
  const serverAware = /safepermit_mode=server/.test(text);
  refs.push({ file: rel, references: count, serverAware, keys: [...keys].sort().map(k => ({ key: k, kind: classify(k) })) });
}
refs.sort((a, b) => b.references - a.references);

const tests = fs.readdirSync(path.join(root, 'tests')).filter(f => /\.test\.cjs$/.test(f));
const testInfo = tests.map(f => {
  const text = fs.readFileSync(path.join(root, 'tests', f), 'utf8');
  const count = (text.match(/\b(?:test|it)\s*\(/g) || []).length;
  const skipped = (text.match(/\{\s*skip\s*:/g) || []).length;
  const usesLocalAccounts = /local-account|signInAs|safePermitAccount|localStorage/.test(text);
  const owner = /platform-owner|owner-|commercial|business-preview/.test(f + text.slice(0, 4000));
  return { file: f, tests: count, skipped, usesLocalAccounts, ownerOrCommercial: owner };
});

const businessKeys = new Map();
for (const r of refs) for (const k of r.keys) if (k.kind === 'business') { (businessKeys.get(k.key) || businessKeys.set(k.key, []).get(k.key)).push(r.file); }

// First matching rule wins. The category says what has to happen to the test before browser-local business storage can be removed:
//   P  independent of local business data (public pages, design system, static docs): keep as it is
//   S  the rules it checks are enforced and tested on the server (xUnit / server browser / E2E); the UI half still needs a server-mode smoke before the local test is retired
//   U  UI behaviour shared with server mode that is only tested with browser-local data: migrate to the server-mode harness before removal
//   L  tests browser-local-only behaviour (local accounts, local verifiers, per-account storage namespaces): retire together with local mode
const RULES = [
  ['L', /^(first-login-onboarding|account-permits|safety-account-data|account-identity|signin-gate-correction)/, 'local accounts, verifiers or per-account storage namespaces'],
  ['S', /^(permit-workflow|v13_1-permit-status|v12_5|v12_7|v12_8|v12_8_1|simops|risk-register-validation|safety-suite|safety-workflow|v10-contract|workflow-sync|expiry|v12_9_3|v12_9_6|closure-activation|task-hazards|work-assignment|supervisor-assignments|completion-report|contact-|admin-settings|login-gate|first-login-browser|account-email|platform-owner-cycle|commercial-pages|scope-reuse|backend-handoff)/, 'workflow rules now enforced and tested on the server'],
  ['P', /^(platform-owner-(dashboard|readiness)|admin-audit-csv)/, 'inject their own fixtures or exercise pure functions: independent of browser-local business data (verified in phase 13)'],
  ['P', /^(about|animated|database-docs|home-|mobile-navigation|page-loader|phase4-design|public-roles|v13-architecture|v13_2|v13_3|v13_4|v13_5|v13_7_1|v13_9|no-demo|secure-context)/, 'public pages, design system or static documentation'],
];
const categoryOf = file => { const name = file.replace('.test.cjs', ''); for (const [c, re, why] of RULES) if (re.test(name)) return { category: c, why }; return { category: 'U', why: 'shared UI behaviour tested only with browser-local data' }; };
for (const t of testInfo) Object.assign(t, categoryOf(t.file));

const result = { generatedFor: 'SafePermit legacy audit', wwwrootJsFilesWithStorage: refs.length, totalStorageReferences: refs.reduce((n, r) => n + r.references, 0), refs, businessKeys: Object.fromEntries(businessKeys), tests: testInfo };
if (process.argv.includes('--markdown')) {
  const out = [];
  out.push('# Legacy audit data (generated by `node tools/audit-legacy.cjs --markdown`; do not edit by hand)\n');
  out.push(`Browser-storage references in published scripts: **${result.totalStorageReferences}** in **${refs.length}** files (${refs.filter(r => r.serverAware).length} files have a server branch).\n`);
  out.push('## Storage references per file\n\n| File | Refs | Server branch | Key literals (kind) |\n|---|---|---|---|');
  for (const r of refs) out.push(`| ${r.file} | ${r.references} | ${r.serverAware ? 'yes' : 'no'} | ${r.keys.map(k => k.key + ' (' + k.kind + ')').join('; ') || '—'} |`);
  out.push('\n## Legacy browser tests per file\n\nCategories: P independent · S rules covered on the server · U UI only tested locally (migrate) · L local-only behaviour (retire with local mode).\n\n| File | test() calls | skipped | Category | Why |\n|---|---|---|---|---|');
  for (const t of testInfo) out.push(`| ${t.file} | ${t.tests} | ${t.skipped} | ${t.category} | ${t.why} |`);
  const byCat = {}; for (const t of testInfo) { byCat[t.category] = byCat[t.category] || { files: 0, tests: 0 }; byCat[t.category].files++; byCat[t.category].tests += t.tests; }
  out.push('\n## Totals by category (test() calls found by a text scan; the runner counts subtests, so its total differs)\n\n| Category | Files | test() calls |\n|---|---|---|');
  for (const c of ['P', 'S', 'U', 'L']) out.push(`| ${c} | ${(byCat[c] || {}).files || 0} | ${(byCat[c] || {}).tests || 0} |`);
  console.log(out.join('\n'));
} else if (process.argv.includes('--summary')) {
  console.log(`JS files with storage references: ${refs.length} (${result.totalStorageReferences} references)`);
  console.log(`Server-aware files (have a server branch): ${refs.filter(r => r.serverAware).length}`);
  const kinds = {}; for (const r of refs) for (const k of r.keys) kinds[k.kind] = (kinds[k.kind] || 0) + 1;
  console.log('Distinct key literals by kind:', JSON.stringify(kinds));
  console.log('Top files:'); for (const r of refs.slice(0, 25)) console.log(`  ${String(r.references).padStart(3)}  ${r.serverAware ? 'S' : '-'}  ${r.file}  ${r.keys.map(k => k.kind[0] + ':' + k.key).join(', ').slice(0, 110)}`);
  console.log(`Legacy test files: ${tests.length}, test() calls: ${testInfo.reduce((n, t) => n + t.tests, 0)}, skip options: ${testInfo.reduce((n, t) => n + t.skipped, 0)}`);
} else console.log(JSON.stringify(result, null, 1));
