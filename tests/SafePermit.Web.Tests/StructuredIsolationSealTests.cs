using System.Data;
using Microsoft.Data.SqlClient;
using SafePermit.Data.Migrations;
using Xunit.Abstractions;

namespace SafePermit.Web.Tests;

/// <summary>
/// The rollback seal (document 76): what can still be written to the plan tables once migration #11's rollback has sealed them, on disposable databases.
/// Every write form is first shown to work on the unsealed table, so a later refusal is the seal's. All other constraints of these databases are switched off, so nothing else can refuse a row.
/// </summary>
[Collection("disposable-database")]
public sealed class StructuredIsolationSealTests(ITestOutputHelper log)
{
    private const string Seal = AddIsolationPlanRetentionGuard.SealColumn, Revisions = "isolation_plan_revisions", Points = "isolation_plan_points";
    private const string Rows = "SELECT (SELECT COUNT(*) FROM isolation_plan_revisions)+(SELECT COUNT(*) FROM isolation_plan_points)";
    private static readonly (string Table, string Columns, string Values)[] Tables =
    [
        (Revisions, "id,organization_id,site_id,permit_id,isolation_id,revision_number,status,version,created_by_id,created_at,updated_at", "'{0}','o','s','p','{0}',NULL,N'DRAFT',1,'u',SYSUTCDATETIME(),SYSUTCDATETIME()"),
        (Points, "id,revision_id,organization_id,sequence,label,energy_description", "'{0}','{0}','o',1,N'P',N'E'"),
    ];

    private static async Task OnDisposableAsync(Func<string, Task> test)
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try
        {
            var db = Retention.Connection(fresh);
            await Retention.ExecAsync(db, $"ALTER TABLE {Revisions} NOCHECK CONSTRAINT ALL; ALTER TABLE {Points} NOCHECK CONSTRAINT ALL");
            await test(db);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }

    private static Task<int> CountAsync(string db, string sql) => Retention.ScalarAsync<int>(db, sql);
    private static string NewId() => Guid.NewGuid().ToString();
    private static string Plain(string table) { var t = Tables.Single(x => x.Table == table); return $"INSERT {table}({t.Columns}) VALUES ({string.Format(t.Values, NewId())})"; }
    private static string Naming(string table, string seal) { var t = Tables.Single(x => x.Table == table); return $"INSERT {table}({t.Columns},{Seal}) VALUES ({string.Format(t.Values, NewId())},{seal})"; }

    /// <summary>Leaves the database between the two migrations, both empty tables sealed by migration #11's own rollback.</summary>
    private static async Task SealAsync(string db)
    {
        var down = await Retention.UpdateAsync(db, Retention.PlanTables);
        Assert.True(down.Exit == 0, down.Output);
    }

    private async Task<string> OutcomeAsync(Func<Task> write)
    {
        try { await write(); return "OK"; }
        catch (SqlException e) { return $"SqlException {e.Number}: {e.Message.Split('\n')[0].Trim()}"; }
        catch (Exception e) { return $"{e.GetType().Name}: {e.Message.Split('\n')[0].Trim()}"; }
    }

    private static IEnumerable<(string Name, string Sql, bool NamesSeal)> Statements(string table)
    {
        var t = Tables.Single(x => x.Table == table);
        string V() => string.Format(t.Values, NewId());
        yield return ("insert", Plain(table), false);
        yield return ("insert naming the seal, number", Naming(table, "1"), true);
        yield return ("insert naming the seal, NULL", Naming(table, "NULL"), true);
        yield return ("insert naming the seal, DEFAULT", Naming(table, "DEFAULT"), true);
        yield return ("default values", $"INSERT {table} DEFAULT VALUES", false);
        yield return ("insert select", $"INSERT {table}({t.Columns}) SELECT {V()}", false);
        yield return ("insert select naming the seal", $"INSERT {table}({t.Columns},{Seal}) SELECT {V()},1", true);
        yield return ("insert select with table lock", $"INSERT {table} WITH (TABLOCK) ({t.Columns}) SELECT {V()}", false);
        yield return ("multi row", $"INSERT {table}({t.Columns}) VALUES ({V()}),({V()})", false);
        yield return ("merge", $"MERGE {table} AS target USING (SELECT 1 AS x) AS source ON 1=0 WHEN NOT MATCHED THEN INSERT ({t.Columns}) VALUES ({V()});", false);
        yield return ("merge naming the seal", $"MERGE {table} AS target USING (SELECT 1 AS x) AS source ON 1=0 WHEN NOT MATCHED THEN INSERT ({t.Columns},{Seal}) VALUES ({V()},1);", true);
        yield return ("inside a transaction without abort", $"SET XACT_ABORT OFF; BEGIN TRANSACTION; {Plain(table)}; COMMIT", false);
        yield return ("error swallowed by try catch", $"BEGIN TRY {Plain(table)} END TRY BEGIN CATCH IF @@TRANCOUNT>0 ROLLBACK END CATCH", false);
    }

    [Fact]
    public Task A_sealed_table_refuses_a_writer_that_names_the_seal_column_and_nothing_is_lost() => OnDisposableAsync(async db =>
    {
        await SealAsync(db);
        foreach (var table in Tables.Select(x => x.Table)) Assert.Equal(271, (await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, Naming(table, "1")))).Number);
        Assert.Equal(0, await CountAsync(db, Rows));
        var finish = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(finish.Exit == 0, finish.Output);
    });

    [Fact]
    public Task Sealed_is_created_on_empty_tables_and_refuses_every_statement_form() => OnDisposableAsync(async db =>
    {
        foreach (var t in Tables)
            foreach (var form in Statements(t.Table).Where(f => !f.NamesSeal && f.Name != "default values"))
                Assert.Equal("OK", await OutcomeAsync(() => Retention.ExecAsync(db, form.Sql)));   // control: the same forms work without a seal
        await Retention.ExecAsync(db, $"DELETE {Points}; DELETE {Revisions}");
        await SealAsync(db);
        Assert.Equal(2, await CountAsync(db, $"SELECT COUNT(*) FROM sys.computed_columns WHERE name='{Seal}' AND is_persisted=1 AND is_nullable=0"));
        Assert.Equal(0, await CountAsync(db, Rows));   // reading the sealed empty tables works
        var wrong = new List<string>();
        foreach (var t in Tables)
            foreach (var form in Statements(t.Table))
            {
                var outcome = await OutcomeAsync(() => Retention.ExecAsync(db, form.Sql));
                var rows = await CountAsync(db, Rows);
                log.WriteLine($"{t.Table} | {form.Name} | {outcome} | rows {rows}");
                var expected = form.Name switch { "error swallowed by try catch" => "OK", "default values" => "SqlException 515:", _ => form.NamesSeal ? "SqlException 271:" : "SqlException 245:" };
                if (rows != 0 || !outcome.StartsWith(expected, StringComparison.Ordinal) || (expected is "SqlException 245:" or "SqlException 271:" && !outcome.Contains(Seal))) wrong.Add(t.Table + " " + form.Name + " " + outcome);
            }
        Assert.Empty(wrong);
        Assert.Equal("OK", await OutcomeAsync(() => Retention.ExecAsync(db, $"INSERT {Points}({Tables[1].Columns}) SELECT {string.Format(Tables[1].Values, NewId())} WHERE 1=0")));   // no row, nothing to lose
        var finish = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(finish.Exit == 0, finish.Output);
        Assert.Equal(0, await CountAsync(db, "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'isolation_plan_%'"));
    });

    [Fact]
    public Task Sealed_refuses_writes_under_other_session_settings_and_from_statements_prepared_before_the_seal() => OnDisposableAsync(async db =>
    {
        string[] settings =
        [
            "SET QUOTED_IDENTIFIER OFF", "SET ANSI_NULLS OFF", "SET ANSI_PADDING OFF", "SET ANSI_WARNINGS OFF", "SET ARITHABORT OFF", "SET ANSI_WARNINGS OFF; SET ARITHABORT OFF",
            "SET CONCAT_NULL_YIELDS_NULL OFF", "SET NUMERIC_ROUNDABORT ON", "SET XACT_ABORT ON", "SET ANSI_DEFAULTS OFF", "SET ARITHABORT ON",
        ];
        await using var held = await Retention.OpenAsync(db);
        await using var prepared = new SqlCommand($"INSERT {Points}(id,revision_id,organization_id,sequence,label,energy_description) VALUES (@id,@id,'o',1,N'P',N'E')", held);
        prepared.Parameters.Add("@id", SqlDbType.Char, 36).Value = NewId();
        await prepared.PrepareAsync();
        Assert.Equal(1, await prepared.ExecuteNonQueryAsync());
        await Retention.ExecAsync(db, $"DELETE {Points}");
        await SealAsync(db);
        prepared.Parameters["@id"].Value = NewId();
        var afterSeal = await OutcomeAsync(() => prepared.ExecuteNonQueryAsync());
        log.WriteLine("prepared before the seal | " + afterSeal);
        Assert.StartsWith("SqlException 245:", afterSeal);
        var accepted = new List<string>();
        foreach (var setting in settings)
            foreach (var t in Tables)
                foreach (var (name, sql) in new[] { ("insert", Plain(t.Table)), ("naming the seal", Naming(t.Table, "1")) })
                {
                    await using var c = await Retention.OpenAsync(db);   // pooling is off: a fresh session each time
                    await Retention.ExecAsync(c, setting);
                    var outcome = await OutcomeAsync(() => Retention.ExecAsync(c, sql));
                    var rows = await CountAsync(db, Rows);
                    log.WriteLine($"{setting} | {t.Table} | {name} | {outcome} | rows {rows}");
                    // 1934: SQL Server refuses to write such a table at all under that setting
                    var expected = name == "insert" ? new[] { "SqlException 245:", "SqlException 1934:" } : ["SqlException 271:"];
                    if (rows != 0 || !expected.Any(e => outcome.StartsWith(e, StringComparison.Ordinal))) accepted.Add(setting + " " + t.Table + " " + name + " " + outcome);
                }
        Assert.Empty(accepted);
    });

    private static async Task<DataTable> RowAsync(string db, string table, bool includeSeal)
    {
        var data = new DataTable();
        await using (var c = await Retention.OpenAsync(db))
        await using (var command = new SqlCommand($"SELECT * FROM {table}", c))
        await using (var reader = await command.ExecuteReaderAsync())
            for (var n = 0; n < reader.FieldCount; n++) if (reader.GetName(n) != Seal) data.Columns.Add(reader.GetName(n), reader.GetFieldType(n));
        if (includeSeal) data.Columns.Add(Seal, typeof(int));
        var id = NewId(); var row = data.NewRow();
        foreach (DataColumn column in data.Columns)
            row[column] = column.ColumnName switch
            {
                "id" or "isolation_id" or "revision_id" => id,
                "status" => "DRAFT",
                "sequence" or "version" or Seal => 1,
                "organization_id" or "site_id" or "permit_id" or "created_by_id" => "o",
                "label" or "energy_description" => "x",
                "created_at" or "updated_at" => DateTime.UtcNow,
                _ => DBNull.Value,
            };
        data.Rows.Add(row);
        return data;
    }

    private static async Task BulkAsync(string db, string table, DataTable data, bool mapByName, SqlBulkCopyOptions options)
    {
        await using var c = await Retention.OpenAsync(db);
        using var bulk = new SqlBulkCopy(c, options, null) { DestinationTableName = table, BulkCopyTimeout = 120 };
        if (mapByName) foreach (DataColumn column in data.Columns) bulk.ColumnMappings.Add(column.ColumnName, column.ColumnName);
        await bulk.WriteToServerAsync(data);
    }

    [Fact]
    public Task Sealed_refuses_bulk_loads() => OnDisposableAsync(async db =>
    {
        SqlBulkCopyOptions[] options =
        [
            SqlBulkCopyOptions.Default, SqlBulkCopyOptions.KeepNulls, SqlBulkCopyOptions.TableLock, SqlBulkCopyOptions.KeepNulls | SqlBulkCopyOptions.TableLock,
            SqlBulkCopyOptions.CheckConstraints, SqlBulkCopyOptions.FireTriggers, SqlBulkCopyOptions.KeepIdentity, SqlBulkCopyOptions.UseInternalTransaction,
        ];
        var folder = Directory.CreateTempSubdirectory("sp-seal-").FullName;
        var files = new Dictionary<string, (string Data, string Extra)>();
        foreach (var t in Tables)
        {
            await BulkAsync(db, t.Table, await RowAsync(db, t.Table, false), true, SqlBulkCopyOptions.Default);   // control
            var data = Path.Combine(folder, t.Table + ".dat");
            var export = await Retention.RunAsync("bcp", [t.Table, "out", data, .. Bcp(db), "-c", "-q"], db);
            Assert.True(export.Exit == 0, export.Output);
            var extra = Path.Combine(folder, t.Table + ".extra.dat");
            await File.WriteAllTextAsync(extra, (await File.ReadAllTextAsync(data)).TrimEnd('\r', '\n') + "\t1\r\n");
            await Retention.ExecAsync(db, $"DELETE {t.Table}");
            var control = await Retention.RunAsync("bcp", [t.Table, "in", data, .. Bcp(db), "-c", "-q"], db);
            log.WriteLine($"control bcp {t.Table}: {control.Output}");
            Assert.Equal(1, await CountAsync(db, $"SELECT COUNT(*) FROM {t.Table}"));
            await Retention.ExecAsync(db, $"DELETE {t.Table}");
            files[t.Table] = (data, extra);
        }
        await SealAsync(db);
        var accepted = new List<string>();
        async Task Record(string name, string outcome)
        {
            var rows = await CountAsync(db, Rows);
            log.WriteLine($"{name} | {outcome} | rows {rows}");
            if (rows != 0) accepted.Add(name);
        }
        foreach (var t in Tables)
        {
            foreach (var option in options)
                foreach (var (name, includeSeal, byName) in new[] { ("mapped by name without the seal", false, true), ("mapped by name with the seal", true, true), ("by position without the seal", false, false), ("by position with the seal", true, false) })
                {
                    var data = await RowAsync(db, t.Table, includeSeal);
                    var outcome = await OutcomeAsync(() => BulkAsync(db, t.Table, data, byName, option));
                    Assert.StartsWith(includeSeal ? "SqlException 271:" : "SqlException 245:", outcome);
                    await Record($"SqlBulkCopy {t.Table} {option} {name}", outcome);
                }
            foreach (var (name, file, extraOptions) in new[] { ("quoted", files[t.Table].Data, new[] { "-q" }), ("default quoting", files[t.Table].Data, Array.Empty<string>()), ("with a seal field", files[t.Table].Extra, new[] { "-q" }), ("keep nulls and table lock", files[t.Table].Data, new[] { "-q", "-k", "-h", "TABLOCK" }), ("with a seal field, keep nulls and table lock", files[t.Table].Extra, new[] { "-q", "-k", "-h", "TABLOCK" }) })
            {
                var run = await Retention.RunAsync("bcp", [t.Table, "in", file, .. Bcp(db), "-c", .. extraOptions], db);
                if (file == files[t.Table].Extra) Assert.Contains("NativeError = 245", run.Output);   // the file with a field for the seal reaches the table and is refused there
                await Record($"bcp {t.Table} {name}", $"exit {run.Exit}: {run.Output.ReplaceLineEndings(" ").Trim()}");
            }
            foreach (var (name, file, more) in new[] { ("plain file", files[t.Table].Data, ""), ("file with a seal field", files[t.Table].Extra, ""), ("file with a seal field, keep nulls and table lock", files[t.Table].Extra, ", KEEPNULLS, TABLOCK") })
            {
                var statement = $"BULK INSERT {t.Table} FROM '{file}' WITH (DATAFILETYPE='char', FIELDTERMINATOR='\\t', ROWTERMINATOR='\\n'{more})";
                var outcome = await OutcomeAsync(() => Retention.ExecAsync(db, statement));
                Assert.StartsWith(file == files[t.Table].Extra ? "SqlException 245:" : "SqlException 4832:", outcome);   // 4832: a file without a field for the seal does not even fit the table
                await Record($"BULK INSERT {t.Table} {name}", outcome);
            }
        }
        Assert.Empty(accepted);
        Directory.Delete(folder, true);
    });

    private static async Task<(int Exit, string Output)> ScriptRunAsync(string db, string folder, string[] script, params string[] options) =>
        await Retention.SqlCmdAsync(db, await Retention.ScriptAsync(db, folder, script), options);

    private const string Guard = "20261204162114_AddIsolationPlanRetentionGuard";
    private const string Guards = "SELECT COUNT(*) FROM sys.triggers WHERE parent_class=0 AND name='" + AddIsolationPlanRetentionGuard.GuardTrigger + "' AND is_disabled=0";
    private const string Seals = "SELECT COUNT(*) FROM sys.computed_columns WHERE name='" + Seal + "' AND is_persisted=1";
    private const string Tablecount = "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'isolation_plan_%'";
    private const string PlanHistory = "SELECT ISNULL(STRING_AGG(CAST(MigrationId AS nvarchar(max)),',') WITHIN GROUP (ORDER BY MigrationId),'') FROM __EFMigrationsHistory WHERE MigrationId LIKE '%IsolationPlan%'";

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public Task Sealed_by_a_generated_script_and_reinstalled_by_a_generated_script(bool removeFirst) => OnDisposableAsync(async db =>
    {
        var folder = Directory.CreateTempSubdirectory("sp-seal-").FullName;
        var down = await ScriptRunAsync(db, folder, [Guard, Retention.PlanTables], "-b", "-I");
        Assert.True(down.Exit == 0, down.Output);
        Assert.Equal(2, await CountAsync(db, Seals)); Assert.Equal(0, await CountAsync(db, Guards));
        Assert.Equal(271, (await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, Naming(Points, "1")))).Number);
        if (removeFirst)
        {
            var rest = await ScriptRunAsync(db, folder, [Retention.PlanTables, Retention.Simops], "-b", "-I");
            Assert.True(rest.Exit == 0, rest.Output);
            Assert.Equal(0, await CountAsync(db, Tablecount));
        }
        var up = await ScriptRunAsync(db, folder, ["--idempotent"], "-b", "-I");
        Assert.True(up.Exit == 0, up.Output);
        Assert.Equal(1, await CountAsync(db, Guards)); Assert.Equal(0, await CountAsync(db, Seals)); Assert.Equal(2, await CountAsync(db, Tablecount));
        await Retention.ExecAsync(db, $"ALTER TABLE {Revisions} NOCHECK CONSTRAINT ALL; ALTER TABLE {Points} NOCHECK CONSTRAINT ALL");   // recreated tables have their constraints on again
        foreach (var t in Tables) await Retention.ExecAsync(db, Plain(t.Table));
        Assert.Equal(2, await CountAsync(db, Rows));
        Directory.Delete(folder, true);
    });

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public Task Sealed_tables_survive_an_empty_rollback_script_interrupted_between_the_migrations(bool stopOnError) => OnDisposableAsync(async db =>
    {
        await Retention.ExecAsync(db, "CREATE TABLE test_blocker(r char(36) REFERENCES isolation_plan_revisions(id))");
        var folder = Directory.CreateTempSubdirectory("sp-seal-").FullName;
        var run = await ScriptRunAsync(db, folder, [Guard, Retention.Simops], stopOnError ? ["-b", "-I"] : ["-I"]);
        var history = await Retention.ScalarAsync<string>(db, PlanHistory);
        var tables = await CountAsync(db, Tablecount); var seals = await CountAsync(db, Seals);
        log.WriteLine($"stop on error {stopOnError}: exit {run.Exit}; tables {tables}; seals {seals}; history '{history}'\n{run.Output}");
        Assert.Equal(2, tables); Assert.Equal(2, seals); Assert.Equal(0, await CountAsync(db, Guards));
        Assert.Equal(271, (await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, Naming(Revisions, "1")))).Number);
        if (stopOnError) { Assert.NotEqual(0, run.Exit); Assert.EndsWith("AddIsolationPlanRevisions", history); }
        await Retention.ExecAsync(db, "DROP TABLE test_blocker");
        if (stopOnError)
        {
            var recovery = await Retention.UpdateAsync(db);
            Assert.True(recovery.Exit == 0, recovery.Output);
            Assert.Equal(1, await CountAsync(db, Guards)); Assert.Equal(0, await CountAsync(db, Seals));
        }
        Directory.Delete(folder, true);
    });

    [Fact]
    public Task The_seal_cannot_be_added_to_a_table_that_holds_a_row() => OnDisposableAsync(async db =>
    {
        await Retention.ExecAsync(db, Plain(Revisions));
        var statement = $"ALTER TABLE dbo.{Revisions} ADD {Seal} AS (CONVERT(int, '{Seal}:' + id)) PERSISTED NOT NULL";
        Assert.Equal(245, (await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, statement))).Number);
        Assert.Equal(1, await CountAsync(db, Rows)); Assert.Equal(0, await CountAsync(db, Seals));
    });

    private static string[] Bcp(string db)
    {
        var target = new SqlConnectionStringBuilder(db);
        return ["-S", target.DataSource, "-d", target.InitialCatalog, "-T"];
    }

    private static async Task<int> SpidAsync(SqlConnection connection) { await using var command = new SqlCommand("SELECT CAST(@@SPID AS int)", connection); return (int)(await command.ExecuteScalarAsync())!; }

    /// <summary>Waits until SQL Server reports that many blocked requests in this database.</summary>
    private static async Task BlockedCountAsync(string db, int expected, params Task[] rivals)
    {
        var database = new SqlConnectionStringBuilder(db).InitialCatalog;
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (watch.Elapsed < TimeSpan.FromMinutes(1))
        {
            Assert.DoesNotContain(rivals, r => r.IsCompleted);
            if (await CountAsync(db, $"SELECT COUNT(*) FROM sys.dm_exec_requests WHERE blocking_session_id<>0 AND database_id=DB_ID(N'{database}')") >= expected) return;
            await Task.Delay(50);
        }
        throw new TimeoutException("the expected blocked requests were not observed");
    }

    /// <summary>Migration #11's rollback, stopped at its last statement by holding its history row: counted, sealed and unguarded, but not committed.</summary>
    [Theory]
    [InlineData(Revisions)]
    [InlineData(Points)]
    public Task Sealed_writers_arriving_while_the_seal_is_being_added_cannot_succeed(string table) => OnDisposableAsync(async db =>
    {
        var data = await RowAsync(db, table, false);   // the row's shape is read before anything is locked
        await using var holder = await Retention.OpenAsync(db);
        var holderId = await SpidAsync(holder);
        await using var hold = (SqlTransaction)await holder.BeginTransactionAsync();
        await Retention.ExecAsync(holder, "DECLARE @id nvarchar(150) = (SELECT MigrationId FROM __EFMigrationsHistory WHERE MigrationId LIKE '%IsolationPlanRetentionGuard'); SELECT MigrationId FROM __EFMigrationsHistory WITH (UPDLOCK, ROWLOCK, HOLDLOCK) WHERE MigrationId=@id", hold);
        var rollback = Retention.UpdateAsync(db, Retention.Simops);
        var migrator = await Retention.BlockedByAsync(db, holderId, rollback);
        var plain = Retention.ExecAsync(db, Plain(table));
        await Retention.BlockedByAsync(db, migrator, plain);
        var naming = Retention.ExecAsync(db, Naming(table, "1"));
        await BlockedCountAsync(db, 3, plain, naming);
        var bulk = BulkAsync(db, table, data, true, SqlBulkCopyOptions.Default);
        await BlockedCountAsync(db, 4, plain, naming, bulk);
        await hold.RollbackAsync();
        var first = await OutcomeAsync(() => plain); var second = await OutcomeAsync(() => naming); var third = await OutcomeAsync(() => bulk);
        var (exit, output) = await rollback;
        log.WriteLine($"{table}\nplain: {first}\nnaming: {second}\nbulk: {third}\nrollback exit {exit}");
        // Refused by the seal, or the table was already gone (208). None reports success.
        Assert.True(first.StartsWith("SqlException 245:") || first.StartsWith("SqlException 208:"), first);
        Assert.True(second.StartsWith("SqlException 271:") || second.StartsWith("SqlException 208:"), second);
        Assert.NotEqual("OK", third);
        Assert.True(exit == 0, output);
        Assert.Equal(0, await CountAsync(db, "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'isolation_plan_%'"));
    });

    [Theory]
    [InlineData(Revisions)]
    [InlineData(Points)]
    public Task Sealed_a_writer_that_started_first_is_waited_for_and_refuses_the_rollback(string table) => OnDisposableAsync(async db =>
    {
        await using var writer = await Retention.OpenAsync(db);
        var writerId = await SpidAsync(writer);
        await using var tx = (SqlTransaction)await writer.BeginTransactionAsync();
        await Retention.ExecAsync(writer, Plain(table), tx);
        var rollback = Retention.UpdateAsync(db, Retention.Simops);
        await Retention.BlockedByAsync(db, writerId, rollback);
        await tx.CommitAsync();
        var (exit, output) = await rollback;
        Assert.True(exit != 0, output); Assert.Contains("51030", output);
        Assert.Equal(1, await CountAsync(db, Rows));
    });
}
