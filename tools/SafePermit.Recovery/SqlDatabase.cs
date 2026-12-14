using System.Data;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Data.SqlClient;

namespace SafePermit.Recovery;

public sealed record Statement(string Text, IReadOnlyDictionary<string, object> Parameters);
public static class RecoverySql
{
    public static Statement TableRead(string schema, string table, string[] columns)
    {
        Guard.Require(columns.Length > 0 && columns.Distinct(StringComparer.Ordinal).Count() == columns.Length, "INCOMPLETE_COLUMN_VISIBILITY");
        return new("SELECT " + string.Join(",", columns.Select(Guard.Identifier)) + " FROM " + Guard.Identifier(schema) + "." + Guard.Identifier(table) + ";", new Dictionary<string, object>());
    }
    public static Statement Backup(string source, string artifact, string set) => new(
        "BACKUP DATABASE @source TO DISK=@artifact WITH COPY_ONLY,CHECKSUM,NOINIT,NOSKIP,NOFORMAT,MEDIANAME=@set,NAME=@set,STOP_ON_ERROR;",
        new Dictionary<string, object> { ["@source"] = source, ["@artifact"] = artifact, ["@set"] = set });
    public static Statement Restore(string target, string artifact, Move[] moves)
    {
        var parameters = new Dictionary<string, object> { ["@target"] = target, ["@artifact"] = artifact };
        // MOVE's names/paths are string-literal grammar, not general SQL expressions. Bind them as parameters,
        // then escape their values inside the server-side builder. No sqlcmd/shell substitution is used.
        var sql = new StringBuilder("IF DB_ID(@target) IS NOT NULL THROW 51000,'EXISTING_DATABASE_REFUSED',1; DECLARE @command nvarchar(max)=N'RESTORE DATABASE ' + QUOTENAME(@target) + N' FROM DISK=@file WITH FILE=1,CHECKSUM,STOP_ON_ERROR,RECOVERY'");
        for (var i = 0; i < moves.Length; i++)
        {
            parameters["@logical" + i] = moves[i].LogicalName; parameters["@path" + i] = moves[i].Path;
            sql.Append($" + N', MOVE N''' + REPLACE(@logical{i},N'''',N'''''') + N''' TO N''' + REPLACE(@path{i},N'''',N'''''') + N''''");
        }
        sql.Append("; EXEC sys.sp_executesql @command,N'@file nvarchar(4000)',@file=@artifact;");
        return new(sql.ToString(), parameters);
    }
}

public sealed class SqlDatabase(Settings settings) : IDatabase
{
    private SqlConnection? master;
    private readonly Func<Statement, Task<List<Dictionary<string, object>>>>? fixtureCatalogueReader;
    internal const string ServerMetadataPermissionSql = "SELECT HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DEFINITION') AS definitions,HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DATABASE') AS databases;";
    // Internal test seam for these SELECT-only gates; no CLI setting or alternative connection/TLS path.
    internal SqlDatabase(Settings settings, Func<Statement, Task<List<Dictionary<string, object>>>> fixtureCatalogueReader) : this(settings)
        => this.fixtureCatalogueReader = fixtureCatalogueReader;
    private Task<List<Dictionary<string, object>>> CatalogueRows(Statement query) => fixtureCatalogueReader != null
        ? fixtureCatalogueReader(query) : ReadCatalogue(query);
    private async Task<List<Dictionary<string, object>>> ReadCatalogue(Statement query) => await Rows(await Master(), query);
    private string ConnectionString(string database) => new SqlConnectionStringBuilder
    {
        DataSource = settings.Server, InitialCatalog = database, IntegratedSecurity = true, Encrypt = true,
        TrustServerCertificate = false, Pooling = false, ConnectRetryCount = 0, ConnectTimeout = 15,
        ApplicationName = "SafePermit.Recovery"
    }.ConnectionString;
    private async Task<SqlConnection> Master()
    {
        if (master != null) return master;
        master = new SqlConnection(ConnectionString("master")); await master.OpenAsync(); return master;
    }
    private SqlCommand Command(SqlConnection connection, Statement statement)
    {
        var command = connection.CreateCommand(); command.CommandText = statement.Text; command.CommandTimeout = settings.CommandTimeoutSeconds;
        foreach (var (name, value) in statement.Parameters)
        {
            var parameter = command.Parameters.Add(name, value is int ? SqlDbType.Int : value is Guid ? SqlDbType.UniqueIdentifier : SqlDbType.NVarChar);
            if (value is string) parameter.Size = 4000;
            parameter.Value = value;
        }
        return command;
    }
    private static Statement Query(string text, params (string, object)[] values) => new(text, values.ToDictionary(v => v.Item1, v => v.Item2));
    private async Task<List<Dictionary<string, object>>> Rows(SqlConnection connection, Statement query)
    {
        await using var command = Command(connection, query); await using var reader = await command.ExecuteReaderAsync();
        var rows = new List<Dictionary<string, object>>();
        while (await reader.ReadAsync())
        {
            var row = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);
            for (var i = 0; i < reader.FieldCount; i++) row.Add(reader.GetName(i), reader.GetValue(i));
            rows.Add(row);
        }
        return rows;
    }
    private async Task Execute(Statement query) { await using var command = Command(await Master(), query); await command.ExecuteNonQueryAsync(); }
    public async Task<ServerIdentity> Identity()
    {
        var rows = await Rows(await Master(), Query("SELECT CONVERT(nvarchar(128),SERVERPROPERTY('ServerName')) AS name,CONVERT(nvarchar(128),SERVERPROPERTY('MachineName')) AS machine,CONVERT(int,SERVERPROPERTY('ProductMajorVersion')) AS major;"));
        var r = rows.Single();
        // File access is local; SQL metadata must describe this physical Windows host, never a remote alias.
        return new((string)r["name"], (string)r["machine"], (int)r["major"]);
    }
    public Task Lock() => Execute(Query("DECLARE @r int; EXEC @r=sys.sp_getapplock @Resource=N'SafePermitRecovery/v1',@LockMode=N'Exclusive',@LockOwner=N'Session',@LockTimeout=0; IF @r<0 THROW 51000,'OPERATION_ALREADY_RUNNING',1;"));
    private async Task MetadataPermission()
    {
        List<Dictionary<string, object>> rows;
        try { rows = await CatalogueRows(Query(ServerMetadataPermissionSql)); }
        catch (Exception error) when (error is SqlException or InvalidOperationException or DataException or TimeoutException)
        {
            // A failed/unknown probe is not a grant. Do not disclose provider diagnostics or continue the catalogue read.
            throw new Refusal("SERVER_METADATA_PERMISSION_UNAVAILABLE");
        }
        if (rows is not { Count: 1 } || rows[0] is not { Count: 2 } row
            || !row.TryGetValue("definitions", out var definitionValue) || definitionValue is not int definitions
            || !row.TryGetValue("databases", out var databaseValue) || databaseValue is not int databases
            || definitions is < 0 or > 1 || databases is < 0 or > 1)
            throw new Refusal("SERVER_METADATA_PERMISSION_UNAVAILABLE");
        Guard.Require(definitions == 1 && databases == 1, "SERVER_METADATA_PERMISSION_REQUIRED");
    }
    public async Task<DatabaseIdentity?> Database(string name)
    {
        await MetadataPermission();
        var rows = await CatalogueRows(Query("SELECT d.name,r.database_guid,r.family_guid,d.create_date,d.is_read_only,d.state_desc,d.is_encrypted FROM sys.databases d LEFT JOIN sys.database_recovery_status r ON r.database_id=d.database_id WHERE d.name=@name;", ("@name", name)));
        if (rows.Count == 0) return null;
        var r = rows.Single();
        Guard.Require(r["database_guid"] is Guid && r["family_guid"] is Guid, "DATABASE_IDENTITY_NOT_VISIBLE");
        return new((string)r["name"], (Guid)r["database_guid"], (Guid)r["family_guid"], (DateTime)r["create_date"], (bool)r["is_read_only"], (string)r["state_desc"], (bool)r["is_encrypted"]);
    }
    public async Task<string[]> PhysicalFiles()
    {
        await MetadataPermission();
        return (await CatalogueRows(Query("SELECT physical_name FROM sys.master_files;"))).Select(r => (string)r["physical_name"]).ToArray();
    }
    public Task Backup(string source, string artifact, string setName) => Execute(RecoverySql.Backup(source, artifact, setName));
    public Task Restore(string target, string artifact, Move[] moves) => Execute(RecoverySql.Restore(target, artifact, moves));
    public Task CheckArtifact(string artifact) => Execute(Query("RESTORE VERIFYONLY FROM DISK=@file WITH FILE=1,CHECKSUM,STOP_ON_ERROR;", ("@file", artifact)));
    public async Task<Inspection> Inspect(string artifact)
    {
        var headers = await Rows(await Master(), Query("RESTORE HEADERONLY FROM DISK=@file WITH CHECKSUM,STOP_ON_ERROR;", ("@file", artifact)));
        Guard.Require(headers.Count == 1, "MULTISET_OR_MISSING_BACKUP_REFUSED");
        var h = headers.Single();
        var header = new Header((string)h["DatabaseName"], (Guid)h["BindingID"], (Guid)h["FamilyGUID"], (Guid)h["BackupSetGUID"], Convert.ToInt32(h["Position"]),
            Convert.ToInt32(h["BackupType"]), (bool)h["HasBackupChecksums"], (bool)h["IsDamaged"], (bool)h["IsCopyOnly"],
            h.TryGetValue("EncryptorThumbprint", out var thumbprint) && thumbprint is not DBNull, (bool)h["IsReadOnly"], (string)h["ServerName"], (DateTime)h["DatabaseCreationDate"], (string)h["BackupName"]);
        var files = await Rows(await Master(), Query("RESTORE FILELISTONLY FROM DISK=@file WITH FILE=1,CHECKSUM,STOP_ON_ERROR;", ("@file", artifact)));
        return new(header, files.Select(f => new LogicalFile(Convert.ToInt64(f["FileId"]), (string)f["LogicalName"], (string)f["Type"], (bool)f["IsPresent"])).OrderBy(f => f.Id).ToArray());
    }
    public async Task CheckDatabase(string target)
    {
        Guard.Target(target, settings.SourceDatabase);
        var rows = await Rows(await Master(), Query("DBCC CHECKDB (" + Guard.Identifier(target) + ") WITH NO_INFOMSGS,ALL_ERRORMSGS,TABLERESULTS;"));
        Guard.Require(rows.Count == 0, "CHECKDB_REPORTED_ERRORS");
    }
    public async Task<bool> HasRestoreOrigin(string target, Guid setId)
    {
        var rows = await Rows(await Master(), Query("SELECT TOP(1) b.backup_set_uuid FROM msdb.dbo.restorehistory r JOIN msdb.dbo.backupset b ON b.backup_set_id=r.backup_set_id WHERE r.destination_database_name=@target AND r.restore_type='D' ORDER BY r.restore_history_id DESC;", ("@target", target)));
        return rows.Count == 1 && rows[0]["backup_set_uuid"] is Guid actual && actual == setId;
    }

    public async Task<Manifest> Capture(string name, Documents documents, int maxRows)
    {
        await using var db = new SqlConnection(ConnectionString(name)); await db.OpenAsync();
        var permission = (await Rows(db, Query("SELECT HAS_PERMS_BY_NAME(DB_NAME(),'DATABASE','VIEW DEFINITION') AS definitions;"))).Single();
        Guard.Require(Convert.ToInt32(permission["definitions"]) == 1, "COMPLETE_DATABASE_VISIBILITY_REQUIRED");
        var unsafeMetadata = await Rows(db, Query("SELECT name FROM sys.security_policies UNION ALL SELECT CONVERT(nvarchar(128),object_id) FROM sys.sql_modules WHERE definition IS NULL UNION ALL SELECT name FROM sys.columns WHERE encryption_type IS NOT NULL UNION ALL SELECT name FROM sys.filegroups WHERE type<>'FG' UNION ALL SELECT name FROM sys.assemblies WHERE is_user_defined=1 UNION ALL SELECT name FROM sys.masked_columns WHERE is_masked=1;"));
        Guard.Require(unsafeMetadata.Count == 0, "RLS_ENCRYPTED_OR_INVISIBLE_METADATA_REFUSED");
        var metadata = new StringBuilder();
        foreach (var query in SchemaQueries)
        {
            var values = await Rows(db, Query(query));
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            foreach (var row in values)
            {
                hash.AppendData(BitConverter.GetBytes(row.Count));
                foreach (var value in row)
                {
                    var bytes = Encoding.UTF8.GetBytes(value.Key + ":" + Canonical(value.Value));
                    hash.AppendData(BitConverter.GetBytes(bytes.Length)); hash.AppendData(bytes);
                }
            }
            metadata.Append(Convert.ToHexString(hash.GetHashAndReset()));
        }
        var tables = await Rows(db, Query("SELECT s.name AS [schema],t.name FROM sys.tables t JOIN sys.schemas s ON t.schema_id=s.schema_id WHERE t.is_ms_shipped=0 ORDER BY s.name,t.name;"));
        var digests = new List<TableDigest>();
        foreach (var table in tables)
        {
            var schema = (string)table["schema"]; var tableName = (string)table["name"];
            var columns = await Rows(db, Query("SELECT name FROM sys.columns WHERE object_id=OBJECT_ID(QUOTENAME(@schema)+N'.'+QUOTENAME(@table),'U') ORDER BY column_id;", ("@schema", schema), ("@table", tableName)));
            // Explicit columns also fingerprint HIDDEN temporal/generated columns omitted by SELECT *.
            await using var command = Command(db, RecoverySql.TableRead(schema, tableName, columns.Select(c => (string)c["name"]).ToArray()));
            await using var reader = await command.ExecuteReaderAsync();
            var hashes = new List<string>();
            while (await reader.ReadAsync())
            {
                Guard.Require(hashes.Count < maxRows, "FINGERPRINT_ROW_LIMIT_EXCEEDED");
                using var hash = IncrementalHash.CreateHMAC(HashAlgorithmName.SHA256, documents.Key);
                for (var i = 0; i < reader.FieldCount; i++)
                {
                    var bytes = Encoding.UTF8.GetBytes(reader.GetName(i) + ":" + reader.GetDataTypeName(i) + ":" + Canonical(reader.GetValue(i)));
                    Guard.Require(bytes.Length <= 8_000_000, "FINGERPRINT_CELL_LIMIT_EXCEEDED");
                    hash.AppendData(BitConverter.GetBytes(bytes.Length)); hash.AppendData(bytes);
                }
                hashes.Add(Convert.ToHexString(hash.GetHashAndReset()));
            }
            hashes.Sort(StringComparer.Ordinal);
            digests.Add(new(schema, tableName, hashes.Count, Convert.ToHexString(HMACSHA256.HashData(documents.Key, Encoding.UTF8.GetBytes(string.Concat(hashes))))));
        }
        Guard.Require(tables.Any(t => (string)t["schema"] == "dbo" && (string)t["name"] == "__EFMigrationsHistory"), "MIGRATION_HISTORY_REQUIRED");
        var migrations = await Rows(db, Query("SELECT MigrationId FROM dbo.__EFMigrationsHistory ORDER BY MigrationId;"));
        return new(1, Guard.Hash(metadata.ToString()), digests.ToArray(), migrations.Select(r => (string)r["MigrationId"]).ToArray(), documents.KeyId);
    }
    private static string Canonical(object value) => value switch
    {
        DBNull => "null", byte[] bytes => "binary:" + Convert.ToHexString(bytes), string text => "string:" + text,
        DateTime date => "datetime:" + date.ToString("O", CultureInfo.InvariantCulture),
        DateTimeOffset date => "offset:" + date.ToString("O", CultureInfo.InvariantCulture),
        TimeSpan time => "time:" + time.ToString("c", CultureInfo.InvariantCulture), Guid id => "guid:" + id.ToString("D"),
        double d => "double:" + d.ToString("R", CultureInfo.InvariantCulture), float f => "float:" + f.ToString("R", CultureInfo.InvariantCulture),
        decimal d => "decimal:" + d.ToString("G29", CultureInfo.InvariantCulture),
        bool or byte or short or int or long => value.GetType().Name + ":" + Convert.ToString(value, CultureInfo.InvariantCulture),
        _ => throw new Refusal("UNSUPPORTED_SQL_VALUE_TYPE")
    };
    private static readonly string[] SchemaQueries = [
        "SELECT s.name AS schema_name,t.name AS table_name,t.temporal_type,t.is_memory_optimized,t.durability,t.is_tracked_by_cdc FROM sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id WHERE t.is_ms_shipped=0 ORDER BY s.name,t.name;",
        "SELECT s.name AS schema_name,t.name AS table_name,c.column_id,c.name,y.name AS type_name,c.max_length,c.precision,c.scale,c.is_nullable,c.is_identity,c.is_computed,c.collation_name,c.generated_always_type,cc.definition,dc.definition AS default_definition,CONVERT(nvarchar(100),ic.seed_value) AS seed,CONVERT(nvarchar(100),ic.increment_value) AS increment FROM sys.tables t JOIN sys.schemas s ON s.schema_id=t.schema_id JOIN sys.columns c ON c.object_id=t.object_id JOIN sys.types y ON y.user_type_id=c.user_type_id LEFT JOIN sys.computed_columns cc ON cc.object_id=c.object_id AND cc.column_id=c.column_id LEFT JOIN sys.default_constraints dc ON dc.object_id=c.default_object_id LEFT JOIN sys.identity_columns ic ON ic.object_id=c.object_id AND ic.column_id=c.column_id WHERE t.is_ms_shipped=0 ORDER BY s.name,t.name,c.column_id;",
        "SELECT OBJECT_SCHEMA_NAME(i.object_id) AS schema_name,OBJECT_NAME(i.object_id) AS table_name,i.name,i.type_desc,i.is_unique,i.is_primary_key,i.is_unique_constraint,i.is_disabled,i.has_filter,i.filter_definition,i.fill_factor,ds.name AS data_space,ic.index_column_id,COL_NAME(ic.object_id,ic.column_id) AS column_name,ic.key_ordinal,ic.is_descending_key,ic.is_included_column FROM sys.indexes i JOIN sys.tables t ON t.object_id=i.object_id LEFT JOIN sys.index_columns ic ON ic.object_id=i.object_id AND ic.index_id=i.index_id LEFT JOIN sys.data_spaces ds ON ds.data_space_id=i.data_space_id WHERE t.is_ms_shipped=0 ORDER BY i.object_id,i.index_id,ic.index_column_id;",
        "SELECT OBJECT_SCHEMA_NAME(f.parent_object_id) AS schema_name,OBJECT_NAME(f.parent_object_id) AS table_name,f.name,f.is_disabled,f.is_not_trusted,f.delete_referential_action,f.update_referential_action,c.constraint_column_id,COL_NAME(c.parent_object_id,c.parent_column_id) AS column_name,OBJECT_SCHEMA_NAME(c.referenced_object_id) AS reference_schema,OBJECT_NAME(c.referenced_object_id) AS reference_table,COL_NAME(c.referenced_object_id,c.referenced_column_id) AS reference_column FROM sys.foreign_keys f JOIN sys.foreign_key_columns c ON c.constraint_object_id=f.object_id ORDER BY f.object_id,c.constraint_column_id;",
        "SELECT OBJECT_SCHEMA_NAME(parent_object_id) AS schema_name,OBJECT_NAME(parent_object_id) AS table_name,name,definition,is_disabled,is_not_trusted FROM sys.check_constraints ORDER BY object_id;",
        "SELECT OBJECT_SCHEMA_NAME(o.object_id) AS schema_name,o.name,o.type,m.definition,m.uses_ansi_nulls,m.uses_quoted_identifier,m.is_schema_bound,m.execute_as_principal_id,tr.is_disabled FROM sys.objects o LEFT JOIN sys.sql_modules m ON m.object_id=o.object_id LEFT JOIN sys.triggers tr ON tr.object_id=o.object_id WHERE o.is_ms_shipped=0 AND o.type IN ('P','V','FN','IF','TF','TR','SO','TT') ORDER BY o.object_id;",
        "SELECT p.name,p.type_desc,p.authentication_type_desc,p.default_schema_name,p.sid FROM sys.database_principals p WHERE p.principal_id>4 ORDER BY p.principal_id;",
        "SELECT p.class,p.major_id,p.minor_id,p.grantee_principal_id,p.grantor_principal_id,p.type,p.state FROM sys.database_permissions p ORDER BY p.class,p.major_id,p.minor_id,p.grantee_principal_id,p.grantor_principal_id,p.type;",
        "SELECT role_principal_id,member_principal_id FROM sys.database_role_members ORDER BY role_principal_id,member_principal_id;",
        "SELECT compatibility_level,collation_name,containment,is_trustworthy_on,is_db_chaining_on,is_read_committed_snapshot_on,snapshot_isolation_state FROM sys.databases WHERE database_id=DB_ID();",
        "SELECT p.object_id,p.index_id,p.partition_number,p.data_compression FROM sys.partitions p JOIN sys.tables t ON t.object_id=p.object_id WHERE t.is_ms_shipped=0 ORDER BY p.object_id,p.index_id,p.partition_number;",
        "SELECT name,principal_id FROM sys.schemas ORDER BY schema_id;",
        "SELECT SCHEMA_NAME(schema_id) AS schema_name,name,CONVERT(nvarchar(100),start_value) AS start_value,CONVERT(nvarchar(100),increment) AS increment_value,CONVERT(nvarchar(100),minimum_value) AS minimum_value,CONVERT(nvarchar(100),maximum_value) AS maximum_value,is_cycling,is_cached,CONVERT(nvarchar(100),cache_size) AS cache_size,CONVERT(nvarchar(100),current_value) AS current_value FROM sys.sequences ORDER BY object_id;",
        "SELECT object_id,column_id,CONVERT(nvarchar(100),last_value) AS last_value,is_not_for_replication FROM sys.identity_columns ORDER BY object_id,column_id;",
        "SELECT SCHEMA_NAME(schema_id) AS schema_name,name,base_object_name FROM sys.synonyms ORDER BY object_id;",
        "SELECT SCHEMA_NAME(schema_id) AS schema_name,name,system_type_id,user_type_id,max_length,precision,scale,is_nullable,is_table_type,collation_name FROM sys.types WHERE is_user_defined=1 ORDER BY user_type_id;",
        "SELECT object_id,parent_class,is_disabled,is_not_for_replication FROM sys.triggers WHERE is_ms_shipped=0 ORDER BY object_id;"
    ];
    public async ValueTask DisposeAsync() { if (master != null) await master.DisposeAsync(); }
}
