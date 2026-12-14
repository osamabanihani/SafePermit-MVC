using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace SafePermit.Install;

public sealed record SealColumn(string Table, string Type, bool Nullable, string? Computed, bool Persisted);

/// <summary>Everything read from the target. All of it is read only.</summary>
public sealed record Facts(
    string ServerName, string MachineName, string ProductVersion, int MajorVersion, string Edition, string Database, string DatabaseCreated, string RecoveryModel, int CompatibilityLevel, bool ReadOnly,
    string Login, string DatabaseUser,
    bool CanCreateTable, bool CanAlterSchema, bool CanManageDatabaseTriggers, bool CanViewDefinition, bool CanSeeSessions, int OtherSessions,
    bool HistoryTable, string[] History, int UserObjects, string[] DatabaseTriggers, SealColumn[] Seals, long PlanRows, string SchemaSha256, string? LoginSid = null);

/// <summary>
/// What a connection reports about itself, read on that connection (document 78, blocks A and D). <c>OriginalSid</c> is the SID of the login that authenticated, which stays that of the caller under EXECUTE AS.
/// A right that SQL Server could not answer is null, never false.
/// </summary>
public sealed record ObservedIdentity(
    string Login, string OriginalLogin, string? OriginalSid, string DatabaseUser, bool Impersonated,
    bool? CreateTable, bool? AlterSchema, bool? DdlTrigger, bool? Control, bool? DbOwner, bool? DdlAdmin, bool? Sysadmin);

/// <summary>Baseline of one table: the columns it had, and one hash per row over those columns, sorted.</summary>
public sealed record TableData(string[] Columns, string[] Rows);

public static class TargetReader
{
    public const string SealName = "sealed_by_rollback";

    private static async Task<List<string[]>> RowsAsync(SqlConnection connection, string sql)
    {
        await using var command = new SqlCommand(sql, connection) { CommandTimeout = 120 };
        await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<string[]>();
        while (await reader.ReadAsync())
            rows.Add([.. Enumerable.Range(0, reader.FieldCount).Select(i => reader.IsDBNull(i) ? "∅" : reader.GetValue(i) is byte[] bytes ? Convert.ToBase64String(bytes) : Convert.ToString(reader.GetValue(i), CultureInfo.InvariantCulture)!)]);
        return rows;
    }

    public static async Task<SqlConnection> OpenAsync(Target target)
    {
        var connection = new SqlConnection(target.ConnectionString);
        try { await connection.OpenAsync(); }
        catch (SqlException error) { await connection.DisposeAsync(); throw new RefusedException("CONNECT_FAILED", $"Cannot open {target.Database} on {target.Server} (SQL error {error.Number})."); }
        var name = (await RowsAsync(connection, "SELECT DB_NAME()"))[0][0];
        if (!name.Equals(target.Database, StringComparison.OrdinalIgnoreCase) || name.Equals("SafePermit_Dev", StringComparison.OrdinalIgnoreCase))
        {
            await connection.DisposeAsync();
            throw new RefusedException("WRONG_DATABASE", $"The connection reached {name}, not {target.Database}.");
        }
        if (target.ActAs is { } user)
        {
            if (!target.Database.StartsWith("SafePermit_Test_", StringComparison.Ordinal) || !Regex.IsMatch(user, @"\Asp_t_[a-z0-9_]{1,40}\z"))
            {
                await connection.DisposeAsync();
                throw new RefusedException("ACT_AS", "Acting as another database user is only for disposable test databases.");
            }
            await RowsAsync(connection, $"EXECUTE AS USER = N'{user}'; SELECT 1");   // lasts until this unpooled connection is closed
        }
        return connection;
    }

    public static async Task<Facts> ReadAsync(Target target)
    {
        await using var c = await OpenAsync(target);
        var identity = (await RowsAsync(c, """
SELECT CONVERT(nvarchar(256),SERVERPROPERTY('ServerName')), CONVERT(nvarchar(256),SERVERPROPERTY('MachineName')), CONVERT(nvarchar(64),SERVERPROPERTY('ProductVersion')),
       CONVERT(int,SERVERPROPERTY('ProductMajorVersion')), CONVERT(nvarchar(256),SERVERPROPERTY('Edition')),
       d.name, CONVERT(nvarchar(33),d.create_date,126), d.recovery_model_desc, CONVERT(int,d.compatibility_level), CONVERT(int,d.is_read_only), SUSER_SNAME(), USER_NAME(),
       ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CREATE TABLE'),0), ISNULL(HAS_PERMS_BY_NAME('dbo','SCHEMA','ALTER'),0),
       ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','ALTER ANY DATABASE DDL TRIGGER'),0), ISNULL(HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION'),0),
       CASE WHEN HAS_PERMS_BY_NAME(NULL,NULL,'VIEW SERVER STATE')=1 OR HAS_PERMS_BY_NAME(NULL,NULL,'VIEW SERVER PERFORMANCE STATE')=1 THEN 1 ELSE 0 END
FROM sys.databases d WHERE d.database_id=DB_ID()
"""))[0];
        var sessions = int.Parse((await RowsAsync(c, "SELECT COUNT(*) FROM sys.dm_exec_sessions WHERE database_id=DB_ID() AND session_id<>@@SPID AND is_user_process=1"))[0][0], CultureInfo.InvariantCulture);
        var historyTable = (await RowsAsync(c, "SELECT CASE WHEN OBJECT_ID(N'dbo.__EFMigrationsHistory',N'U') IS NULL THEN 0 ELSE 1 END"))[0][0] == "1";
        var history = historyTable ? (await RowsAsync(c, "SELECT MigrationId FROM dbo.__EFMigrationsHistory ORDER BY MigrationId")).Select(r => r[0]).ToArray() : [];
        var objects = int.Parse((await RowsAsync(c, "SELECT (SELECT COUNT(*) FROM sys.objects WHERE is_ms_shipped=0) + (SELECT COUNT(*) FROM sys.triggers WHERE parent_class=0)"))[0][0], CultureInfo.InvariantCulture);
        var triggers = (await RowsAsync(c, "SELECT name FROM sys.triggers WHERE parent_class=0 ORDER BY name")).Select(r => r[0]).ToArray();
        var seals = (await RowsAsync(c, $"""
SELECT t.name, TYPE_NAME(c.user_type_id), CONVERT(int,c.is_nullable), cc.definition, ISNULL(CONVERT(int,cc.is_persisted),0)
FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id LEFT JOIN sys.computed_columns cc ON cc.object_id=c.object_id AND cc.column_id=c.column_id
WHERE c.name=N'{SealName}' ORDER BY t.name
""")).Select(r => new SealColumn(r[0], r[1], r[2] == "1", r[3] == "∅" ? null : r[3], r[4] == "1")).ToArray();
        long planRows = 0;
        foreach (var table in new[] { "isolation_plan_revisions", "isolation_plan_points" })
            if ((await RowsAsync(c, $"SELECT CASE WHEN OBJECT_ID(N'dbo.{table}',N'U') IS NULL THEN 0 ELSE 1 END"))[0][0] == "1")
                planRows += long.Parse((await RowsAsync(c, $"SELECT COUNT_BIG(*) FROM dbo.{table}"))[0][0], CultureInfo.InvariantCulture);
        return new Facts(identity[0], identity[1], identity[2], int.Parse(identity[3], CultureInfo.InvariantCulture), identity[4], identity[5], identity[6], identity[7],
            int.Parse(identity[8], CultureInfo.InvariantCulture), identity[9] == "1", identity[10], identity[11],
            identity[12] == "1", identity[13] == "1", identity[14] == "1", identity[15] == "1", identity[16] == "1", sessions,
            historyTable, history, objects, triggers, seals, planRows, await SchemaSha256Async(c),
            (await RowsAsync(c, "SELECT CONVERT(varchar(200),SUSER_SID(ORIGINAL_LOGIN()),1)"))[0][0] is var sid && sid != "∅" ? sid : null);
    }

    /// <summary>Read only. The identity and rights of the connection as it is now, including an impersonated context if one is active.</summary>
    internal static async Task<ObservedIdentity> ObserveAsync(SqlConnection connection)
    {
        var r = (await RowsAsync(connection, """
SELECT SUSER_SNAME(), ORIGINAL_LOGIN(), CONVERT(varchar(200),SUSER_SID(ORIGINAL_LOGIN()),1), USER_NAME(),
       HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CREATE TABLE'), HAS_PERMS_BY_NAME('dbo','SCHEMA','ALTER'), HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','ALTER ANY DATABASE DDL TRIGGER'),
       HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','CONTROL'), IS_MEMBER('db_owner'), IS_MEMBER('db_ddladmin'), IS_SRVROLEMEMBER('sysadmin')
"""))[0];
        string? Text(int i) => r[i] == "∅" ? null : r[i];
        bool? Flag(int i) => r[i] == "∅" ? null : r[i] == "1";
        var login = Text(0) ?? ""; var original = Text(1) ?? "";
        return new ObservedIdentity(login, original, Text(2), Text(3) ?? "", !login.Equals(original, StringComparison.OrdinalIgnoreCase), Flag(4), Flag(5), Flag(6), Flag(7), Flag(8), Flag(9), Flag(10));
    }

    /// <summary>The identity this tool itself has on the target at this moment.</summary>
    public static async Task<ObservedIdentity> ObserveAsync(Target target)
    {
        await using var c = await OpenAsync(target);
        return await ObserveAsync(c);
    }

    /// <summary>
    /// A hash of the schema as the catalog describes it: tables, columns, indexes, constraints, triggers with state and text, and other modules. The seal column is left out and judged separately.
    /// Users, permissions, collation and database options are not part of it.
    /// </summary>
    public static async Task<string> SchemaSha256Async(SqlConnection c) => Hash(string.Join("\n", await SchemaLinesAsync(c)));

    public static async Task<IReadOnlyList<string>> SchemaLinesAsync(SqlConnection c)
    {
        var rows = await RowsAsync(c, $"""
SELECT 'T', SCHEMA_NAME(schema_id)+'.'+name, '', '' FROM sys.tables WHERE is_ms_shipped=0
UNION ALL SELECT 'C', OBJECT_NAME(c.object_id)+'.'+c.name,
  CONCAT(TYPE_NAME(c.user_type_id),'|',c.max_length,'|',c.precision,'|',c.scale,'|',c.is_nullable,'|',c.is_identity,'|',ISNULL(CONVERT(int,cc.is_persisted),-1)),
  CONCAT(cc.definition,'|',d.definition)
  FROM sys.columns c JOIN sys.tables t ON t.object_id=c.object_id AND t.is_ms_shipped=0
  LEFT JOIN sys.computed_columns cc ON cc.object_id=c.object_id AND cc.column_id=c.column_id
  LEFT JOIN sys.default_constraints d ON d.parent_object_id=c.object_id AND d.parent_column_id=c.column_id
  WHERE c.name<>N'{SealName}'
UNION ALL SELECT 'I', OBJECT_NAME(i.object_id)+'.'+i.name, CONCAT(i.type_desc COLLATE DATABASE_DEFAULT,'|',i.is_unique,'|',i.is_primary_key,'|',i.is_disabled,'|',i.filter_definition),
  (SELECT STRING_AGG(CONVERT(nvarchar(max),CONCAT(COL_NAME(ic.object_id,ic.column_id),':',ic.is_descending_key,':',ic.is_included_column)),',') WITHIN GROUP (ORDER BY ic.is_included_column,ic.key_ordinal,ic.index_column_id)
     FROM sys.index_columns ic WHERE ic.object_id=i.object_id AND ic.index_id=i.index_id)
  FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id AND t.is_ms_shipped=0 WHERE i.name IS NOT NULL
UNION ALL SELECT 'F', f.name, CONCAT(OBJECT_NAME(f.parent_object_id),'|',OBJECT_NAME(f.referenced_object_id),'|',f.delete_referential_action,'|',f.update_referential_action,'|',f.is_disabled,'|',f.is_not_trusted),
  (SELECT STRING_AGG(CONVERT(nvarchar(max),CONCAT(COL_NAME(k.parent_object_id,k.parent_column_id),'>',COL_NAME(k.referenced_object_id,k.referenced_column_id))),',') WITHIN GROUP (ORDER BY k.constraint_column_id)
     FROM sys.foreign_key_columns k WHERE k.constraint_object_id=f.object_id)
  FROM sys.foreign_keys f
UNION ALL SELECT 'K', name, CONCAT(OBJECT_NAME(parent_object_id),'|',is_disabled,'|',is_not_trusted), definition FROM sys.check_constraints
UNION ALL SELECT 'G', g.name, CONCAT(g.parent_class,'|',ISNULL(OBJECT_NAME(NULLIF(g.parent_id,0)),''),'|',g.is_disabled,'|',m.uses_quoted_identifier,'|',
  (SELECT STRING_AGG(e.type_desc COLLATE DATABASE_DEFAULT,',') WITHIN GROUP (ORDER BY e.type_desc) FROM sys.trigger_events e WHERE e.object_id=g.object_id)), m.definition
  FROM sys.triggers g LEFT JOIN sys.sql_modules m ON m.object_id=g.object_id WHERE g.is_ms_shipped=0
UNION ALL SELECT 'O', SCHEMA_NAME(o.schema_id)+'.'+o.name, o.type_desc COLLATE DATABASE_DEFAULT, m.definition FROM sys.objects o LEFT JOIN sys.sql_modules m ON m.object_id=o.object_id WHERE o.is_ms_shipped=0 AND o.type IN ('V','P','FN','IF','TF','SN','SO')
""");
        return [.. rows.Select(r => Regex.Replace(string.Join(" ¦ ", r), @"\s+", " ").Trim()).Order(StringComparer.Ordinal)];
    }

    private static string Hash(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();

    /// <summary>One hash per row of every user table except the migration history. With <paramref name="like"/>, exactly those tables are read, over exactly those columns.</summary>
    public static async Task<SortedDictionary<string, TableData>> DataAsync(Target target, IReadOnlyDictionary<string, TableData>? like = null)
    {
        await using var c = await OpenAsync(target);
        var columns = (await RowsAsync(c, $"""
SELECT SCHEMA_NAME(t.schema_id)+'.'+t.name, c.name FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id
WHERE t.is_ms_shipped=0 AND t.name<>N'__EFMigrationsHistory' AND c.name<>N'{SealName}' ORDER BY 1, c.column_id
""")).GroupBy(r => r[0]).ToDictionary(g => g.Key, g => g.Select(r => r[1]).ToArray(), StringComparer.Ordinal);
        var data = new SortedDictionary<string, TableData>(StringComparer.Ordinal);
        foreach (var table in like?.Keys ?? columns.Keys.AsEnumerable())
        {
            var selected = like?[table].Columns ?? columns[table];
            if (!columns.TryGetValue(table, out var present) || selected.Except(present).Any()) continue;   // reported by the comparison as missing
            static string Quote(string name) => "[" + name.Replace("]", "]]") + "]";
            var rows = await RowsAsync(c, $"SELECT {string.Join(",", selected.Select(Quote))} FROM {string.Join(".", table.Split('.', 2).Select(Quote))}");
            data[table] = new TableData(selected, [.. rows.Select(r => Hash(string.Join("", r.Select(v => v.Length.ToString(CultureInfo.InvariantCulture) + ":" + v)))).Order(StringComparer.Ordinal)]);
        }
        return data;
    }

    public static async Task<long> CountAsync(Target target, string sql)
    {
        await using var c = await OpenAsync(target);
        return long.Parse((await RowsAsync(c, sql))[0][0], CultureInfo.InvariantCulture);
    }
}
