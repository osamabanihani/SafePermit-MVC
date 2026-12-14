/* Compares the SQL produced by `dotnet ef migrations script` with docs/database/database-data.js.
   Usage: node tools/verify-migration.cjs <script.sql>
   Offline: reads two files, never connects to a database. Exits 1 on any difference. */
const fs = require('fs'), path = require('path');
const sql = fs.readFileSync(process.argv[2], 'utf8').replace(/^﻿/, '').replace(/\r/g, '');
global.window = {}; require(path.resolve(__dirname, '../docs/database/database-data.js')); const D = window.DB_DATA;
const errs = []; const bad = m => errs.push(m);
const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();

const tables = {};
for (const m of sql.matchAll(/CREATE TABLE \[([^\]]+)\] \(\n([\s\S]*?)\n\s*\);/g)) {
  if (m[1] === '__EFMigrationsHistory') continue;
  const cols = {}, consts = [];
  for (const line of m[2].split('\n').map(l => l.trim().replace(/,$/, ''))) {
    let c;
    if ((c = /^\[([^\]]+)\] (.+?)( NOT NULL| NULL)( IDENTITY(?:\(.*\))?)?( DEFAULT .+)?$/.exec(line))) cols[c[1]] = { type: c[2], nullable: c[3].trim() === 'NULL', def: c[5] ? c[5].trim() : null, identity: !!c[4] };
    else if (/^CONSTRAINT /.test(line)) consts.push(line);
    else if ((c = /^\[([^\]]+)\] (rowversion)/i.exec(line))) cols[c[1]] = { type: 'rowversion', nullable: false, def: null };
    else bad(m[1] + ': unparsed line ' + line);
  }
  tables[m[1]] = { cols, consts };
}
const idx = {}; for (const m of sql.matchAll(/CREATE (UNIQUE )?INDEX \[([^\]]+)\] ON \[([^\]]+)\] \(([^)]*)\)/g)) idx[m[2]] = { unique: !!m[1], table: m[3], cols: m[4].split(',').map(s => s.trim().replace(/[\[\]]/g, '')) };

if (Object.keys(tables).length !== D.tables.length) bad('table count ' + Object.keys(tables).length + ' vs ' + D.tables.length);
// Constraint and index names must be unique database-wide; EF silently keeps only one of two equal check names.
const allNames = []; D.tables.forEach(t => { t.columns.filter(c => c.enum).forEach(c => allNames.push('CK_' + t.name + '_' + c.name)); (t.checks || []).forEach(k => allNames.push(k.name)); });
allNames.filter((n, i) => allNames.indexOf(n) !== i).forEach(n => bad('duplicate check constraint name in the model: ' + n));
let fkSql = 0, checks = 0;
for (const t of D.tables) {
  const s = tables[t.name]; if (!s) { bad('missing table ' + t.name); continue; }
  const names = t.columns.map(c => c.name);
  if (JSON.stringify(Object.keys(s.cols).sort()) !== JSON.stringify(names.slice().sort())) bad(t.name + ': column set differs');
  for (const c of t.columns) {
    const x = s.cols[c.name]; if (!x) continue;
    if (norm(x.type) !== norm(c.type)) bad(t.name + '.' + c.name + ': type ' + x.type + ' vs ' + c.type);
    const nullable = !!c.null && !c.pk;
    if (x.nullable !== nullable && c.type !== 'rowversion') bad(t.name + '.' + c.name + ': nullability');
    if ((c.def !== undefined) !== (x.def !== null)) bad(t.name + '.' + c.name + ': default presence');
    const wantIdentity = !!c.pk && t.columns.filter(k => k.pk).length === 1 && c.name.toLowerCase() === 'id' && /^(tinyint|smallint|int|bigint)/.test(c.type);
    if (!!x.identity !== wantIdentity) bad(t.name + '.' + c.name + ': identity ' + !!x.identity + ' vs ' + wantIdentity);
  }
  const pk = s.consts.find(l => l.startsWith('CONSTRAINT [PK_' + t.name + '] PRIMARY KEY'));
  const want = t.columns.filter(c => c.pk).map(c => c.name);
  if (!pk) bad(t.name + ': no primary key'); else { const got = /\(([^)]*)\)/.exec(pk)[1].split(',').map(s => s.trim().replace(/[\[\]]/g, '')); if (JSON.stringify(got) !== JSON.stringify(want)) bad(t.name + ': PK columns ' + got + ' vs ' + want); }
  // foreign keys: model relationships only, checked against the script by column and parent table
  for (const r of D.relationships.filter(r => r.from === t.name)) {
    const hit = s.consts.some(l => l.includes('[FK_' + t.name + '_' + r.col + '_' + r.to + ']') && l.includes('FOREIGN KEY ([' + r.col + '])') && l.includes('REFERENCES [' + r.to + ']'));
    if (!hit) bad('missing FK ' + t.name + '.' + r.col + ' -> ' + r.to);
  }
  fkSql += s.consts.filter(l => /FOREIGN KEY/.test(l)).length;
  // checks
  const expectChecks = [...t.columns.filter(c => c.enum).map(c => 'CK_' + t.name + '_' + c.name), ...(t.checks || []).map(k => k.name)];
  expectChecks.forEach(n => { checks++; if (!sql.includes('CONSTRAINT [' + n + '] CHECK')) bad('missing CHECK ' + n); });
  // unique and plain indexes
  const wantIdx = [...t.columns.filter(c => c.uq).map(c => ['UQ_' + t.name + '_' + c.name, true, [c.name]]), ...(t.uniques || []).map(u => ['UQ_' + t.name + '_' + u.join('_'), true, u]), ...(t.indexes || []).map(i => ['IX_' + t.name + '_' + i.join('_'), false, i])];
  for (const [n, uniq, cols] of wantIdx) { const g = idx[n]; if (!g) bad('missing index ' + n); else { if (g.unique !== uniq) bad('index uniqueness ' + n); if (g.table !== t.name || JSON.stringify(g.cols) !== JSON.stringify(cols)) bad('index columns ' + n); } }
}
if (fkSql !== D.relationships.length) bad('FK count ' + fkSql + ' vs ' + D.relationships.length);
const cols = D.tables.reduce((n, t) => n + t.columns.length, 0);
const sqlChecks = (sql.match(/CONSTRAINT \[CK_[^\]]+\] CHECK/g) || []).length;
if (sqlChecks !== checks) bad('CHECK count in script ' + sqlChecks + ' vs model ' + checks);
console.log(JSON.stringify({ tables: Object.keys(tables).length, columns: cols, foreignKeys: fkSql, checks, indexes: Object.keys(idx).length }));
if (errs.length) { console.log('MIGRATION DIFFERS (' + errs.length + ')'); errs.slice(0, 40).forEach(e => console.log(' - ' + e)); process.exit(1); }
console.log('MIGRATION MATCHES MODEL');
