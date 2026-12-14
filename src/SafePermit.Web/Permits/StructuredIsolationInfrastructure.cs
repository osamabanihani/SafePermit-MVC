using System.Data;
using System.Data.Common;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using Microsoft.EntityFrameworkCore.Storage;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.Migrations;

namespace SafePermit.Web.Permits;

/// <summary>Structured isolation plan switch (server configuration only, never read from the browser). It is OFF unless an operator turns it on.</summary>
public sealed record StructuredIsolationOptions(bool Enabled)
{
    public const string SettingName = "Safety:StructuredIsolation:Enabled";
    public static StructuredIsolationOptions From(IConfiguration c) => new(c.GetValue(SettingName, false));
}

/// <summary>Why the structured plan is unavailable. DISABLED: the setting is off. SCHEMA_MISSING: the two tables, their columns, the unique indexes, the migrations or the verified retention guard
/// are not all present; <see cref="StructuredIsolationStatus.Missing"/> says which (it is logged and reported by the deployment check, never sent to a browser).</summary>
public sealed record StructuredIsolationStatus(bool Available, string? Reason, string[] Missing);

/// <summary>What was read of the database trigger. A null definition means the text could not be seen.</summary>
public sealed record GuardRow(bool Disabled, string? Definition, bool QuotedIdentifier, int Events, int DropTableEvents);

/// <summary>
/// Read-only metadata probe for the structured isolation plan. It never migrates, seeds or queries a table that may be missing, so a database without the two tables keeps serving every LEGACY operation.
/// The result is cached for the request.
/// </summary>
public sealed class StructuredIsolationInfrastructure(SafePermitDbContext db, IConfiguration configuration, ILogger<StructuredIsolationInfrastructure>? log = null)
{
    public const string MigrationSuffix = "_AddIsolationPlanRevisions";
    public const string GuardMigrationSuffix = "_AddIsolationPlanRetentionGuard";
    public const string GuardMissing = "GUARD:MISSING", GuardDisabled = "GUARD:DISABLED", GuardAltered = "GUARD:ALTERED", GuardUnverifiable = "GUARD:UNVERIFIABLE", GuardSealed = "GUARD:SEAL_PRESENT";
    public const string Disabled = "DISABLED", SchemaMissing = "SCHEMA_MISSING";
    private Task<StructuredIsolationStatus>? _state;
    public Task<StructuredIsolationStatus> StatusAsync(CancellationToken cancel) => _state ??= ReadAsync(cancel);

    private async Task<StructuredIsolationStatus> ReadAsync(CancellationToken cancel)
    {
        if (!StructuredIsolationOptions.From(configuration).Enabled) return new StructuredIsolationStatus(false, Disabled, []);
        var missing = await InspectAsync(cancel);
        if (missing.Length == 0) return new StructuredIsolationStatus(true, null, []);
        log?.LogWarning("Structured isolation plans are switched on but unavailable. Missing or unverified: {Missing}", string.Join(", ", missing));
        return new StructuredIsolationStatus(false, SchemaMissing, missing);
    }

    /// <summary>What the database lacks for structured plans, whatever the switch says. Read-only metadata.</summary>
    public async Task<string[]> InspectAsync(CancellationToken cancel)
    {
        var required = new HashSet<string>(StringComparer.Ordinal);
        foreach (var type in new[] { typeof(IsolationPlanRevision), typeof(IsolationPlanPoint) })
        {
            var entity = db.Model.FindEntityType(type)!; var table = entity.GetTableName()!; var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
            required.Add("TABLE:dbo." + table);
            foreach (var property in entity.GetProperties()) required.Add("COLUMN:dbo." + table + "." + property.GetColumnName(store));
            foreach (var index in entity.GetIndexes().Where(index => index.IsUnique)) required.Add("INDEX:" + table + ":" + index.GetDatabaseName());
        }
        var objects = new HashSet<string>(StringComparer.Ordinal); var applied = new HashSet<string>(StringComparer.Ordinal);
        var connection = db.Database.GetDbConnection(); var opened = connection.State != ConnectionState.Open;
        var guard = new List<string>();
        try
        {
            if (opened) await connection.OpenAsync(cancel);
            await using var command = connection.CreateCommand();
            command.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();   // the evidence read runs inside a transaction
            command.CommandText = """
SELECT 'TABLE:dbo.'+t.name FROM sys.tables t WHERE SCHEMA_NAME(t.schema_id)='dbo' AND t.name LIKE 'isolation_plan_%'
UNION ALL SELECT 'COLUMN:dbo.'+t.name+'.'+c.name FROM sys.columns c JOIN sys.tables t ON c.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo' AND t.name LIKE 'isolation_plan_%'
UNION ALL SELECT 'INDEX:'+t.name+':'+i.name FROM sys.indexes i JOIN sys.tables t ON i.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo' AND i.is_unique=1 AND i.is_disabled=0 AND t.name LIKE 'isolation_plan_%';
IF OBJECT_ID(N'dbo.__EFMigrationsHistory',N'U') IS NOT NULL SELECT MigrationId FROM dbo.__EFMigrationsHistory;
ELSE SELECT CAST(NULL AS nvarchar(150)) AS MigrationId WHERE 1=0;
""";
            await using var reader = await command.ExecuteReaderAsync(cancel);
            while (await reader.ReadAsync(cancel)) objects.Add(reader.GetString(0));
            await reader.NextResultAsync(cancel);
            while (await reader.ReadAsync(cancel)) applied.Add(reader.GetString(0));
            await reader.CloseAsync();
            guard.AddRange(await GuardProblemsAsync(connection, cancel));
        }
        finally { if (opened) await connection.CloseAsync(); }
        var missing = required.Except(objects).Order(StringComparer.Ordinal).ToList();
        var position = 0;
        foreach (var suffix in new[] { MigrationSuffix, GuardMigrationSuffix })
        {
            var migration = db.Database.GetMigrations().SingleOrDefault(name => name.EndsWith(suffix, StringComparison.Ordinal));
            if (migration is null || !applied.Contains(migration)) missing.Insert(position++, "MIGRATION:" + (migration ?? "*" + suffix));
        }
        missing.AddRange(guard);
        return [.. missing];
    }

    /// <summary>
    /// Reads the retention guard itself; a history row proves nothing about it. Healthy only when the database trigger exists, is enabled, fires on DROP_TABLE alone and its stored text is the
    /// installed definition, and no rollback seal is present. A login that cannot see the trigger or its text gets UNVERIFIABLE (seeing a database trigger needs, for example, VIEW DEFINITION on
    /// the database, which data read and write roles do not include). The answer describes this moment only and cannot restrain anyone allowed to disable or drop triggers.
    /// </summary>
    private async Task<IReadOnlyList<string>> GuardProblemsAsync(DbConnection connection, CancellationToken cancel)
    {
        try
        {
            await using var command = connection.CreateCommand();
            command.Transaction = db.Database.CurrentTransaction?.GetDbTransaction();
            command.CommandText = $"""
SELECT ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION'),0), (SELECT COUNT(*) FROM sys.columns WHERE name=N'{AddIsolationPlanRetentionGuard.SealColumn}' AND object_id IN (OBJECT_ID(N'dbo.isolation_plan_revisions'),OBJECT_ID(N'dbo.isolation_plan_points')));
SELECT t.is_disabled, m.definition, m.uses_quoted_identifier,
       (SELECT COUNT(*) FROM sys.trigger_events e WHERE e.object_id=t.object_id), (SELECT COUNT(*) FROM sys.trigger_events e WHERE e.object_id=t.object_id AND e.type_desc=N'DROP_TABLE')
FROM sys.triggers t LEFT JOIN sys.sql_modules m ON m.object_id=t.object_id WHERE t.parent_class=0 AND t.name=N'{AddIsolationPlanRetentionGuard.GuardTrigger}';
""";
            await using var reader = await command.ExecuteReaderAsync(cancel);
            await reader.ReadAsync(cancel);
            var seesDefinitions = reader.GetInt32(0) == 1; var seals = reader.GetInt32(1);
            await reader.NextResultAsync(cancel);
            var row = await reader.ReadAsync(cancel)
                ? new GuardRow(reader.GetBoolean(0), reader.IsDBNull(1) ? null : reader.GetString(1), !reader.IsDBNull(2) && reader.GetBoolean(2), reader.GetInt32(3), reader.GetInt32(4))
                : null;
            return Assess(seesDefinitions, seals, row);
        }
        catch (DbException error)
        {
            log?.LogWarning(error, "The structured isolation plan retention guard could not be read.");
            return [GuardUnverifiable];
        }
    }

    /// <summary>The verdict on what the database showed: no problems only for the visible, enabled, unaltered guard without a seal. Anything that could not be seen is UNVERIFIABLE.</summary>
    public static IReadOnlyList<string> Assess(bool seesDefinitions, int sealColumns, GuardRow? row)
    {
        var problems = new List<string>();
        if (sealColumns > 0) problems.Add(GuardSealed);
        if (row is null) problems.Add(seesDefinitions ? GuardMissing : GuardUnverifiable);
        else if (row.Definition is null) problems.Add(GuardUnverifiable);
        else
        {
            if (row.Disabled) problems.Add(GuardDisabled);
            if (!row.QuotedIdentifier || row.Events != 1 || row.DropTableEvents != 1 || Normalized(row.Definition) != Normalized(AddIsolationPlanRetentionGuard.GuardDefinition))
                problems.Add(GuardAltered);
        }
        return problems;
    }

    private static string Normalized(string definition) => Regex.Replace(definition, @"\s+", " ").Trim();
}
