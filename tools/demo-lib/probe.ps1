# Release A demo setup (A4): READ-ONLY SQL Server probe. It only runs SELECT statements and never writes, creates or alters anything.
# Used by tools/demo-setup.cjs. Prints one JSON object. The server and database names are validated by demo-lib/target.cjs before this runs.
#   -Mode Instance   machine name, instance name and version of the server (connects to master)
#   -Mode Exists     whether a database of that name exists (connects to master, reads sys.databases only)
#   -Mode History    the EF migration history of that database
#   -Mode Counts     record counts of the demo tables and the permits by status
param(
  [Parameter(Mandatory = $true)][string]$Server,
  [Parameter(Mandatory = $true)][ValidateSet('Instance', 'Exists', 'History', 'Counts')][string]$Mode,
  [string]$Database
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Data
$b = New-Object System.Data.SqlClient.SqlConnectionStringBuilder
$b['Data Source'] = $Server
$b['Integrated Security'] = $true
$b['TrustServerCertificate'] = $true
$b['Connect Timeout'] = 15
$b['Application Name'] = 'SafePermit demo probe (read-only)'
$b['Initial Catalog'] = $(if ($Mode -in 'History', 'Counts') { $Database } else { 'master' })
$c = New-Object System.Data.SqlClient.SqlConnection $b.ConnectionString
$c.Open()
function Rows($sql, $params = @{}) {
  $cmd = $c.CreateCommand(); $cmd.CommandText = $sql
  foreach ($k in $params.Keys) { [void]$cmd.Parameters.AddWithValue('@' + $k, $params[$k]) }
  $r = $cmd.ExecuteReader(); $out = New-Object System.Collections.ArrayList
  while ($r.Read()) { $o = [ordered]@{}; for ($i = 0; $i -lt $r.FieldCount; $i++) { $o[$r.GetName($i)] = if ($r.IsDBNull($i)) { $null } else { $r[$i] } }; [void]$out.Add($o) }
  $r.Close(); return , $out
}
switch ($Mode) {
  'Instance' {
    $r = (Rows "SELECT CAST(SERVERPROPERTY('MachineName') AS nvarchar(128)) AS machine, CAST(SERVERPROPERTY('InstanceName') AS nvarchar(128)) AS instance, CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(64)) AS version, @@SERVERNAME AS serverName")[0]
    $r | ConvertTo-Json -Compress
  }
  'Exists' {
    $r = Rows 'SELECT name FROM sys.databases WHERE name = @name' @{ name = $Database }
    @{ exists = ($r.Count -gt 0) } | ConvertTo-Json -Compress
  }
  'History' {
    $has = Rows "SELECT 1 AS x FROM sys.tables WHERE name = '__EFMigrationsHistory'"
    $ids = @(); if ($has.Count -gt 0) { $ids = @((Rows 'SELECT MigrationId FROM [__EFMigrationsHistory] ORDER BY MigrationId') | ForEach-Object { $_.MigrationId }) }
    @{ history = $ids } | ConvertTo-Json -Compress
  }
  'Counts' {
    $tables = [ordered]@{ users = 'users'; roles = 'user_roles'; sites = 'sites'; areas = 'work_areas'; permitTypes = 'permit_types'; tasks = 'tasks'; permits = 'permits'; stopWorkCases = 'stop_work_cases'; auditEntries = 'audit_logs'; notifications = 'notifications' }
    $counts = [ordered]@{}
    foreach ($k in $tables.Keys) { $counts[$k] = [int](Rows ('SELECT COUNT(*) AS n FROM [' + $tables[$k] + ']'))[0].n }
    $status = [ordered]@{}
    foreach ($row in (Rows 'SELECT Status, COUNT(*) AS n FROM [permits] GROUP BY Status ORDER BY Status')) { $status[[string]$row.Status] = [int]$row.n }
    @{ counts = $counts; permitsByStatus = $status } | ConvertTo-Json -Compress -Depth 4
  }
}
$c.Close()
