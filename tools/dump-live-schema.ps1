# Read-only: dumps table, column, foreign key, check and index metadata of the database named in SAFEPERMIT_CONNECTION as JSON.
# Used by tools/verify-live-database.cjs. Never writes to the database.
param([Parameter(Mandatory = $true)][string]$Out)
Add-Type -AssemblyName System.Data
if (-not $env:SAFEPERMIT_CONNECTION) { throw 'Set SAFEPERMIT_CONNECTION first.' }
$c = New-Object System.Data.SqlClient.SqlConnection $env:SAFEPERMIT_CONNECTION
$c.Open()
function Q($sql) { $cmd = $c.CreateCommand(); $cmd.CommandText = $sql; $r = $cmd.ExecuteReader(); $rows = New-Object System.Collections.ArrayList
  while ($r.Read()) { $o = [ordered]@{}; for ($i = 0; $i -lt $r.FieldCount; $i++) { $o[$r.GetName($i)] = if ($r.IsDBNull($i)) { $null } else { $r[$i] } }; [void]$rows.Add($o) }; $r.Close(); return ,$rows }
$columns = Q "SELECT t.name AS tbl, c.name AS col, ty.name AS typ, c.max_length AS len, c.precision AS prec, c.scale AS scale, c.is_nullable AS nullable, c.is_identity AS identity_col, CASE WHEN c.default_object_id <> 0 THEN 1 ELSE 0 END AS has_default FROM sys.columns c JOIN sys.tables t ON t.object_id = c.object_id JOIN sys.types ty ON ty.user_type_id = c.user_type_id WHERE t.name <> '__EFMigrationsHistory' ORDER BY t.name, c.column_id"
$fks = Q "SELECT fk.name, pt.name AS child, pc.name AS child_col, rt.name AS parent, fk.delete_referential_action AS on_delete FROM sys.foreign_keys fk JOIN sys.tables pt ON pt.object_id = fk.parent_object_id JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id JOIN sys.tables rt ON rt.object_id = fk.referenced_object_id"
$checks = Q "SELECT cc.name, t.name AS tbl FROM sys.check_constraints cc JOIN sys.tables t ON t.object_id = cc.parent_object_id"
$indexes = Q "SELECT i.name, t.name AS tbl, i.is_unique AS uniq FROM sys.indexes i JOIN sys.tables t ON t.object_id = i.object_id WHERE i.is_primary_key = 0 AND i.type > 0 AND t.name <> '__EFMigrationsHistory'"
$pks = Q "SELECT kc.name, t.name AS tbl FROM sys.key_constraints kc JOIN sys.tables t ON t.object_id = kc.parent_object_id WHERE kc.type = 'PK' AND t.name <> '__EFMigrationsHistory'"
$rows = Q "SELECT SUM(p.rows) AS total FROM sys.partitions p JOIN sys.tables t ON t.object_id = p.object_id WHERE p.index_id IN (0,1) AND t.name <> '__EFMigrationsHistory'"
$hist = Q "SELECT MigrationId FROM __EFMigrationsHistory ORDER BY MigrationId"
$c.Close()
@{ columns = $columns; foreignKeys = $fks; checks = $checks; indexes = $indexes; primaryKeys = $pks; totalRows = $rows[0].total; migrations = @($hist | ForEach-Object { $_.MigrationId }) } | ConvertTo-Json -Depth 6 -Compress | Set-Content -Path $Out -Encoding UTF8
