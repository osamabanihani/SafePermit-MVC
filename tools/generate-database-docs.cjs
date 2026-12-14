const fs = require('fs'), path = require('path');
// Regenerates docs/database/README.md and docs/database/database.sql from database-data.js (the SQL is read from the page itself).
const root = path.resolve(__dirname, '..');
const dir = path.join(root, 'docs/database');
global.window = {}; require(path.join(dir, 'database-data.js')); const D = window.DB_DATA;
const { launch } = require(path.join(root, 'tests/helpers/browser.cjs'));

const by = Object.fromEntries(D.tables.map(t => [t.name, t]));
const gl = Object.fromEntries(D.groups.map(g => [g.id, g.label]));
const srcLabel = { both: 'Prototype + historical DB', historical: 'Historical DB only', 'proposed-prototype': 'Proposed (prototype stores it)' };
const left = { one: '||', zeroOne: '|o', many: '}|', zeroMany: '}o' }, right = { one: '||', zeroOne: 'o|', many: '|{', zeroMany: 'o{' };
const cardText = { one: 'exactly one', zeroOne: 'zero or one', many: 'one or more', zeroMany: 'zero or more' };
const esc = s => String(s).replace(/\|/g, '\\|').replace(/\n/g, ' ');
const base = t => t.replace(/\(.*\)/, '');
const rel = r => `    ${r.from} ${left[r.fromCard]}--${right[r.toCard]} ${r.to} : "${r.label.replace(/"/g, "'")}"`;

function entity(t, full) {
  const rows = (full ? t.columns : t.columns.filter(c => c.pk || c.fk || c.uq)).map(c => {
    const keys = [c.pk && 'PK', c.fk && 'FK', c.uq && 'UK'].filter(Boolean).join(', ');
    return `        ${base(c.type)} ${c.name}${keys ? ' ' + keys : ''}`;
  });
  return `    ${t.name} {\n${rows.join('\n')}\n    }`;
}

async function sqlFromPage() {
  const b = await launch(root);
  try {
    await b.goto('/docs/database/database.html'); await b.delay(500); await b.eval(() => document.querySelector('#tab-sql').click()); await b.delay(300);
    return await b.eval(() => document.querySelector('#sql-code').textContent);
  } finally { await b.close(); }
}

(async () => {
  const sql = await sqlFromPage();
  fs.writeFileSync(path.join(dir, 'database.sql'), sql.endsWith('\n') ? sql : sql + '\n');
  const cols = D.tables.reduce((n, t) => n + t.columns.length, 0);
  const incoming = {}, outgoing = {}; D.tables.forEach(t => { incoming[t.name] = new Set(); outgoing[t.name] = new Set(); });
  D.relationships.forEach(r => { outgoing[r.from].add(r.to); incoming[r.to].add(r.from); });
  const L = [];
  L.push('# SafePermit database design', '');
  L.push(`SQL Server (T-SQL) reference model: **${D.tables.length} tables, ${cols} columns, ${D.relationships.length} relationships, ${D.groups.length} groups.**`, '');
  L.push('This file is generated from [`database-data.js`](database-data.js), the single source of truth. The interactive version (ER diagram, schema diagram, tables explorer, SQL, rules) is [`database.html`](database.html); open it through a local web server. The SQL is in [`database.sql`](database.sql).', '');
  L.push('> **Status.** This is documentation and reference DDL. The SQL has **not been executed** against any database. The active application is a static frontend that stores its data in the browser; no database is connected to it.', '');
  L.push('## Contents', '', '1. [Where each table comes from](#1-where-each-table-comes-from)', '2. [ERD: overview of all relationships](#2-erd-overview)', '3. [ERD and schema by group](#3-erd-and-schema-by-group)', '4. [Tables](#4-tables)', '5. [Relations](#5-relations)', '6. [Files in this folder](#6-files-in-this-folder)', '');
  L.push('## 1. Where each table comes from', '');
  L.push('| Label | Meaning | Tables |', '|---|---|---|');
  D.project.legend.forEach(l => L.push(`| ${l.label} | ${esc(l.note)} | ${D.tables.filter(t => t.source === l.id).length} |`));
  L.push('', '- **Baseline:** one company per installation, SQL Server, ASP.NET Core MVC with EF Core and ASP.NET Identity.', '- **Platform Owner:** the commercial tables (group *Platform Owner (commercial)*) are a separate boundary. No foreign key links them to company tables; where they are deployed is an open decision.', '- Columns marked **new** in the tables below are part of the backend proposal and do not exist in the historical database.', '');
  L.push('## 2. ERD overview', '', 'Relationships between all tables (crow\'s-foot notation). Attributes are omitted here; see section 3. If your viewer cannot render a diagram this large, use `database.html`.', '', '```mermaid', 'erDiagram');
  D.relationships.forEach(r => L.push(rel(r)));
  L.push('```', '');
  L.push('Notation: `||` exactly one, `|o` / `o|` zero or one, `}o` / `o{` zero or more.', '');
  L.push('## 3. ERD and schema by group', '');
  D.groups.forEach((g, gi) => {
    const list = D.tables.filter(t => t.group === g.id); if (!list.length) return;
    const names = new Set(list.map(t => t.name));
    const inner = D.relationships.filter(r => names.has(r.from) && names.has(r.to));
    L.push(`### 3.${gi + 1} ${g.label} (${list.length} tables)`, '');
    L.push('```mermaid', 'erDiagram');
    list.forEach(t => L.push(entity(t, false)));
    inner.forEach(r => L.push(rel(r)));
    L.push('```', '', 'Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.', '');
    list.forEach(t => {
      const pk = t.columns.filter(c => c.pk).map(c => c.name).join(' + ');
      L.push(`#### \`${t.name}\``, '');
      L.push(`${t.desc} *(${srcLabel[t.source]}; ${t.columns.length} columns; key: ${pk})*`, '');
      L.push('| Column | Type | Null | Keys | Default / allowed values |', '|---|---|---|---|---|');
      t.columns.forEach(c => {
        const keys = [c.pk && 'PK', c.fk && 'FK', c.uq && 'UQ', c.origin === 'proposed' && '**new**'].filter(Boolean).join(', ');
        const extra = [c.def !== undefined ? '`' + c.def + '`' : '', c.enum ? 'one of: ' + c.enum.map(v => '`' + v + '`').join(', ') : ''].filter(Boolean).join('; ');
        L.push(`| \`${c.name}\` | \`${c.type}\` | ${c.null ? 'yes' : 'no'} | ${keys} | ${esc(extra)} |`);
      });
      const cons = [];
      (t.uniques || []).forEach(u => cons.push('unique (' + u.join(', ') + ')'));
      (t.checks || []).forEach(k => cons.push('check `' + k.name + '`: `' + k.expr + '`'));
      (t.indexes || []).forEach(ix => cons.push('index (' + ix.join(', ') + ')'));
      if (cons.length) L.push('', 'Constraints: ' + cons.map(esc).join(' · '));
      const out = D.relationships.filter(r => r.from === t.name), inn = D.relationships.filter(r => r.to === t.name);
      L.push('', `Points to: ${[...outgoing[t.name]].map(n => '`' + n + '`').join(', ') || 'nothing'}  `, `Referenced by: ${[...incoming[t.name]].map(n => '`' + n + '`').join(', ') || 'nothing'}`, '');
    });
  });
  L.push('## 4. Tables', '', `| # | Table | Group | Source | Columns | Key | Description |`, '|---|---|---|---|---|---|---|');
  D.tables.slice().sort((a, b) => a.name.localeCompare(b.name)).forEach((t, i) => L.push(`| ${i + 1} | \`${t.name}\` | ${gl[t.group]} | ${srcLabel[t.source]} | ${t.columns.length} | ${t.columns.filter(c => c.pk).map(c => c.name).join(' + ')} | ${esc(t.desc)} |`));
  L.push('', '## 5. Relations', '', 'Each row is one foreign key: the column on the child table that points to the primary key of the parent table.', '', '| # | Child table | Column | Parent table | Child side | Parent side | Meaning |', '|---|---|---|---|---|---|---|');
  D.relationships.forEach((r, i) => L.push(`| ${i + 1} | \`${r.from}\` | \`${r.col}\` | \`${r.to}\` | ${cardText[r.fromCard]} | ${cardText[r.toCard]} | ${esc(r.label)} |`));
  L.push('', 'Composite company/site consistency keys of the historical database are shown once, as the single logical link they protect.', '');
  L.push('## 6. Files in this folder', '', '| File | Purpose |', '|---|---|', '| `database-data.js` | The model: tables, columns, relationships, layout, rules, status maps, gaps. Edit this file; everything else follows. |', '| `database.html`, `database.css`, `database.js` | The interactive documentation (five views). |', '| `database.sql` | SQL Server DDL generated from the model, for review and download. Not executed. |', '| `README.md` | This document. |', '', 'After changing `database-data.js`, regenerate `README.md` and `database.sql` so they match the page. The browser test `tests/database-docs-browser.test.cjs` checks the page against the data file.', '');
  fs.writeFileSync(path.join(dir, 'README.md'), L.join('\n'));
  console.log('README bytes', fs.statSync(path.join(dir, 'README.md')).size, 'sql bytes', fs.statSync(path.join(dir, 'database.sql')).size, 'CREATE TABLE', (sql.match(/^CREATE TABLE /gm) || []).length);
})();
