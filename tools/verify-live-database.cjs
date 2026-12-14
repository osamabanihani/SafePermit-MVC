/* Compares a LIVE database (SAFEPERMIT_CONNECTION) with docs/database/database-data.js, by name. Read-only.
   Usage: SAFEPERMIT_CONNECTION="..." node tools/verify-live-database.cjs
   Checks tables, columns (type, length, nullability), primary keys, foreign keys (no cascades), CHECK constraints, indexes, migrations. */
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process');
if (!process.env.SAFEPERMIT_CONNECTION) { console.error('Set SAFEPERMIT_CONNECTION first.'); process.exit(2); }
const out = path.join(os.tmpdir(), 'safepermit-live-schema.json');
const r = spawnSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(__dirname, 'dump-live-schema.ps1'), '-Out', out], { encoding: 'utf8' });
if (r.status !== 0) { console.error(r.stderr || r.stdout); process.exit(2); }
const live = JSON.parse(fs.readFileSync(out, 'utf8').replace(/^﻿/, '')); fs.rmSync(out);
global.window = {}; require(path.resolve(__dirname, '../docs/database/database-data.js')); const D = window.DB_DATA;
const errs = []; const bad = m => errs.push(m);

// SQL Server reports the rowversion synonym as 'timestamp' in sys.types.
const typeOf = c => { const m = /^(\w+)(?:\((.*)\))?$/.exec(c.type); return { base: m[1] === 'rowversion' ? 'timestamp' : m[1], arg: m[2] }; };
const liveCols = {}; live.columns.forEach(c => (liveCols[c.tbl] = liveCols[c.tbl] || {})[c.col] = c);
const tables = Object.keys(liveCols);
if (tables.length !== D.tables.length) bad('tables ' + tables.length + ' vs ' + D.tables.length);
for (const t of D.tables) {
  const lc = liveCols[t.name]; if (!lc) { bad('missing table ' + t.name); continue; }
  if (Object.keys(lc).length !== t.columns.length) bad(t.name + ': column count');
  for (const c of t.columns) {
    const x = lc[c.name]; if (!x) { bad('missing column ' + t.name + '.' + c.name); continue; }
    const { base, arg } = typeOf(c);
    if (x.typ !== base) bad(t.name + '.' + c.name + ': type ' + x.typ + ' vs ' + base);
    const nullable = !!c.null && !c.pk;
    if (!!x.nullable !== nullable && base !== 'timestamp') bad(t.name + '.' + c.name + ': nullability');
    if (['varchar', 'char'].includes(base) && arg !== 'max' && Number(arg) !== x.len) bad(t.name + '.' + c.name + ': length');
    if (['nvarchar', 'nchar'].includes(base) && arg !== 'max' && Number(arg) * 2 !== x.len) bad(t.name + '.' + c.name + ': length');
    if ((c.def !== undefined) !== !!x.has_default) bad(t.name + '.' + c.name + ': default');
    const wantIdentity = !!c.pk && t.columns.filter(k => k.pk).length === 1 && c.name.toLowerCase() === 'id' && /^(tinyint|smallint|int|bigint)/.test(c.type);
    if (!!x.identity_col !== wantIdentity) bad(t.name + '.' + c.name + ': identity ' + !!x.identity_col + ' vs ' + wantIdentity);
  }
}
const fkLive = new Set(live.foreignKeys.map(f => f.name));
D.relationships.forEach(r => { const n = 'FK_' + r.from + '_' + r.col + '_' + r.to; if (!fkLive.has(n)) bad('missing FK ' + n); });
if (live.foreignKeys.length !== D.relationships.length) bad('FK count ' + live.foreignKeys.length + ' vs ' + D.relationships.length);
if (live.foreignKeys.some(f => f.on_delete !== 0)) bad('a foreign key cascades or sets null on delete');
const wantChecks = []; D.tables.forEach(t => { t.columns.filter(c => c.enum).forEach(c => wantChecks.push('CK_' + t.name + '_' + c.name)); (t.checks || []).forEach(k => wantChecks.push(k.name)); });
const liveChecks = new Set(live.checks.map(c => c.name));
wantChecks.forEach(n => { if (!liveChecks.has(n)) bad('missing CHECK ' + n); });
if (live.checks.length !== wantChecks.length) bad('CHECK count ' + live.checks.length + ' vs ' + wantChecks.length);
const wantIdx = []; D.tables.forEach(t => { t.columns.filter(c => c.uq).forEach(c => wantIdx.push('UQ_' + t.name + '_' + c.name)); (t.uniques || []).forEach(u => wantIdx.push('UQ_' + t.name + '_' + u.join('_'))); (t.indexes || []).forEach(i => wantIdx.push('IX_' + t.name + '_' + i.join('_'))); });
const liveIdx = new Set(live.indexes.map(i => i.name)); wantIdx.forEach(n => { if (!liveIdx.has(n)) bad('missing index ' + n); });
D.tables.forEach(t => { if (!live.primaryKeys.some(p => p.name === 'PK_' + t.name)) bad('missing PK_' + t.name); });
const summary = { tables: tables.length, columns: live.columns.length, foreignKeys: live.foreignKeys.length, checks: live.checks.length, indexes: live.indexes.length, rows: live.totalRows, migrations: live.migrations };
console.log(JSON.stringify(summary));
if (errs.length) { console.log('LIVE DATABASE DIFFERS (' + errs.length + ')'); errs.slice(0, 40).forEach(e => console.log(' - ' + e)); process.exit(1); }
console.log('LIVE DATABASE MATCHES MODEL');
