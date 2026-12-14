/* Generates src/SafePermit.Data/Entities/*.cs and Configurations/ModelConfiguration.cs from docs/database/database-data.js.
   The documentation model is the single source of truth: change it, run `node tools/generate-data-model.cjs`, then add a migration.
   Output is deterministic. Nothing here talks to a database. */
const fs = require('fs'), path = require('path');
const repo = path.resolve(__dirname, '..');
global.window = {}; require(path.join(repo, 'docs/database/database-data.js')); const D = window.DB_DATA;
const outDir = path.join(repo, 'src/SafePermit.Data');
const entDir = path.join(outDir, 'Entities'), cfgDir = path.join(outDir, 'Configurations');
for (const d of [entDir, cfgDir]) { fs.rmSync(d, { recursive: true, force: true }); fs.mkdirSync(d, { recursive: true }); }

const pascal = s => s.split('_').filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join('');
const singular = w => w.replace(/ies$/, 'y').replace(/ices$/, 'ix').replace(/sses$/, 'ss').replace(/([^s])s$/, '$1');
// 'Task' would collide with System.Threading.Tasks.Task.
const OVERRIDE = { tasks: 'WorkTask' };
const className = t => OVERRIDE[t.name] || (/^[A-Z]/.test(t.name) ? singular(t.name) : singular(pascal(t.name)));
const setName = t => pascal(t.name);
const q = s => JSON.stringify(s);
const by = Object.fromEntries(D.tables.map(t => [t.name, t]));
const cls = Object.fromEntries(D.tables.map(t => [t.name, className(t)]));
if (new Set(Object.values(cls)).size !== D.tables.length) throw Error('entity class names collide');

function clr(c) {
  const m = /^(\w+)(?:\((.*)\))?$/.exec(c.type), base = m[1], arg = m[2];
  const map = { int: 'int', bigint: 'long', bit: 'bool', tinyint: 'byte', smallint: 'short', datetime2: 'DateTime', datetimeoffset: 'DateTimeOffset', date: 'DateOnly', decimal: 'decimal', varbinary: 'byte[]', rowversion: 'byte[]', char: 'string', nchar: 'string', nvarchar: 'string' };
  if (!(base in map)) throw Error('unmapped type ' + c.type);
  return { base, arg, type: map[base] };
}
function literal(c, t) {
  if (c.def === undefined) return null;
  if (/^N'.*'$/.test(c.def)) return q(c.def.slice(2, -1).replace(/''/g, "'"));
  if (/^-?\d+$/.test(c.def)) return t === 'bool' ? (c.def === '0' ? 'false' : 'true') : c.def + (t === 'long' ? 'L' : '');
  if (/^SYSUTCDATETIME\(\)$/.test(c.def)) return t === 'DateTimeOffset' ? 'DateTimeOffset.UtcNow' : 'DateTime.UtcNow';
  if (/NEWID\(\)/.test(c.def)) return 'Guid.NewGuid().ToString()';
  throw Error('unsupported default ' + c.def);
}
const prop = (t, c) => { const p = /^[A-Z]/.test(c.name) ? c.name : pascal(c.name); return p === cls[t.name] ? p + 'Value' : p; };
function navName(t, c, used) {
  let n = pascal(c.name.replace(/_id$/, '')); if (/^[A-Z]/.test(c.name) && !/_/.test(c.name)) n = c.name.replace(/Id$/, '');
  while (used.has(n)) n += 'Navigation'; used.add(n); return n;
}

// ASP.NET Identity owns these tables. Their classes derive from the Identity base types (which already declare the columns
// listed in INHERITED), so UserManager/SignInManager work on the existing schema without any schema change.
const BASES = { users: 'IdentityUser<string>', AspNetUserClaims: 'IdentityUserClaim<string>', AspNetUserLogins: 'IdentityUserLogin<string>', AspNetUserTokens: 'IdentityUserToken<string>' };
const INHERITED = {
  users: new Set(['id', 'user_name', 'normalized_user_name', 'email', 'normalized_email', 'EmailConfirmed', 'password_hash', 'SecurityStamp', 'ConcurrencyStamp', 'PhoneNumber', 'PhoneNumberConfirmed', 'TwoFactorEnabled', 'LockoutEnd', 'LockoutEnabled', 'AccessFailedCount']),
  AspNetUserClaims: new Set(['Id', 'ClaimType', 'ClaimValue', 'UserId']),
  AspNetUserLogins: new Set(['LoginProvider', 'ProviderKey', 'ProviderDisplayName', 'UserId']),
  AspNetUserTokens: new Set(['UserId', 'LoginProvider', 'Name', 'Value'])
};
const rels = D.relationships;
const relsBy = {}; rels.forEach(r => (relsBy[r.from] = relsBy[r.from] || []).push(r));
const pkRow = t => { const pk = t.columns.filter(c => c.pk).map(c => c.name); return pk.includes('id') ? 'id' : pk.includes('Id') ? 'Id' : pk[0]; };

const entityFiles = [], cfg = [], sets = [];
for (const t of D.tables) {
  const C = cls[t.name], used = new Set(t.columns.map(c => prop(t, c)));
  const lines = [];
  lines.push(...(BASES[t.name] ? ['using Microsoft.AspNetCore.Identity;', ''] : []), 'namespace SafePermit.Data.Entities;', '', `/// <summary>${t.desc.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</summary>`, `public class ${C}${BASES[t.name] ? ' : ' + BASES[t.name] : ''}`, '{');
  if (t.name === 'users') lines.push('    public User()', '    {', '        Id = Guid.NewGuid().ToString();', '        SecurityStamp = Guid.NewGuid().ToString();', '    }', '');
  for (const c of t.columns) {
    if (INHERITED[t.name] && INHERITED[t.name].has(c.name)) continue;
    const k = clr(c), p = prop(t, c); let type = k.type; const nullable = !!c.null && !c.pk;
    let init = '';
    const lit = literal(c, k.type);
    if (lit !== null) init = ` = ${lit};`;
    else if (type === 'string' && !nullable) init = ' = string.Empty;';
    else if (type === 'byte[]' && !nullable) init = ' = [];';
    lines.push(`    public ${type}${nullable ? '?' : ''} ${p} { get; set; }${init}`);
  }
  const navs = [];
  for (const r of relsBy[t.name] || []) {
    const col = t.columns.find(c => c.name === r.col), n = navName(t, col, used);
    navs.push({ r, col, n });
    lines.push(`    public ${cls[r.to]}${col.null ? '?' : ''} ${n} { get; set; }${col.null ? '' : ' = null!;'}`);
  }
  lines.push('}', '');
  entityFiles.push([C + '.cs', lines.join('\n')]);

  // ---- configuration
  const v = [];
  v.push(`        b.Entity<${C}>(e =>`, '        {');
  v.push(`            e.ToTable(${q(t.name)}, tb =>`, '            {');
  for (const c of t.columns) if (c.enum) v.push(`                tb.HasCheckConstraint(${q('CK_' + t.name + '_' + c.name)}, ${q('[' + c.name + '] IN (' + c.enum.map(x => "N'" + x + "'").join(', ') + ')')});`);
  for (const k of t.checks || []) v.push(`                tb.HasCheckConstraint(${q(k.name)}, ${q(k.expr)});`);
  v.push('            });');
  const pks = t.columns.filter(c => c.pk);
  v.push(`            e.HasKey(${pks.length === 1 ? 'x => x.' + prop(t, pks[0]) : 'x => new { ' + pks.map(c => 'x.' + prop(t, c)).join(', ') + ' }'}).HasName(${q('PK_' + t.name)});`);
  for (const c of t.columns) {
    const k = clr(c), p = prop(t, c), nullable = !!c.null && !c.pk, ch = [];
    ch.push(`HasColumnName(${q(c.name)})`);
    ch.push(`HasColumnType(${q(c.type)})`);
    if (k.base === 'rowversion') ch.push('IsRowVersion()');
    else {
      if (!nullable && k.type === 'string') ch.push('IsRequired()');
      if (c.def !== undefined) {
        const sql = /^(N'.*'|-?\d+)$/.test(c.def) ? c.def : '(' + c.def + ')';
        ch.push(`HasDefaultValueSql(${q(sql)})`); ch.push('ValueGeneratedNever()');
      } else if (c.pk && pks.length === 1 && c.name.toLowerCase() === 'id' && /^(tinyint|smallint|int|bigint)$/.test(k.base)) ch.push('UseIdentityColumn()');
      else if (c.pk) ch.push('ValueGeneratedNever()');
    }
    v.push(`            e.Property(x => x.${p}).${ch.join('.')};`);
  }
  if (t.name === 'users') v.push('            e.Property(x => x.ConcurrencyStamp).IsConcurrencyToken();');
  for (const c of t.columns.filter(c => c.uq)) v.push(`            e.HasIndex(x => x.${prop(t, c)}).IsUnique().HasDatabaseName(${q('UQ_' + t.name + '_' + c.name)});`);
  for (const u of t.uniques || []) v.push(`            e.HasIndex(${u.length === 1 ? 'x => x.' + prop(t, t.columns.find(c => c.name === u[0])) : 'x => new { ' + u.map(n => 'x.' + prop(t, t.columns.find(c => c.name === n))).join(', ') + ' }'}).IsUnique().HasDatabaseName(${q('UQ_' + t.name + '_' + u.join('_'))});`);
  for (const ix of t.indexes || []) v.push(`            e.HasIndex(${ix.length === 1 ? 'x => x.' + prop(t, t.columns.find(c => c.name === ix[0])) : 'x => new { ' + ix.map(n => 'x.' + prop(t, t.columns.find(c => c.name === n))).join(', ') + ' }'}).HasDatabaseName(${q('IX_' + t.name + '_' + ix.join('_'))});`);
  for (const { r, col, n } of navs) {
    const target = by[r.to], one = !!col.uq || (pks.length === 1 && col.pk);
    const fkName = q('FK_' + t.name + '_' + r.col + '_' + r.to);
    const principal = prop(target, target.columns.find(c => c.name === pkRow(target)));
    const prefix = `            e.HasOne(x => x.${n}).${one ? 'WithOne()' : 'WithMany()'}`;
    v.push(`${prefix}.${one ? `HasForeignKey<${C}>(x => x.${prop(t, col)})` : `HasForeignKey(x => x.${prop(t, col)})`}.HasPrincipalKey${one ? '<' + cls[r.to] + '>' : ''}(x => x.${principal}).HasConstraintName(${fkName}).OnDelete(DeleteBehavior.Restrict);`);
  }
  v.push('        });', '');
  cfg.push(v.join('\n'));
  sets.push(`    public DbSet<${C}> ${setName(t)} => Set<${C}>();`);
}
for (const [f, s] of entityFiles) fs.writeFileSync(path.join(entDir, f), s);
fs.writeFileSync(path.join(cfgDir, 'ModelConfiguration.cs'), `// <auto-generated> by tools/generate-data-model.cjs from docs/database/database-data.js. Do not edit by hand. </auto-generated>
using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;

namespace SafePermit.Data.Configurations;

internal static class ModelConfiguration
{
    internal static void Apply(ModelBuilder b)
    {
${cfg.join('\n')}    }
}
`);
fs.writeFileSync(path.join(outDir, 'SafePermitDbContext.cs'), `// <auto-generated> by tools/generate-data-model.cjs. Do not edit by hand. </auto-generated>
using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Configurations;
using SafePermit.Data.Entities;

namespace SafePermit.Data;

public class SafePermitDbContext(DbContextOptions<SafePermitDbContext> options) : DbContext(options)
{
${sets.join('\n')}

    protected override void OnModelCreating(ModelBuilder modelBuilder) => ModelConfiguration.Apply(modelBuilder);
}
`);
console.log('entities', entityFiles.length, 'columns', D.tables.reduce((n, t) => n + t.columns.length, 0), 'relationships', rels.length);
