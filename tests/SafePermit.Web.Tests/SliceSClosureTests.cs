using System.Data;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data.Migrations;
using SafePermit.Data.ReferenceData;
using SafePermit.Install;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>The web application over a database somebody else created: used only after the installation tool has installed it. Its own database is never created or dropped.</summary>
internal sealed class InstalledDatabaseFixture(string connection, bool structured = false) : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("ConnectionStrings:SafePermit", connection);
        // Installation leaves both switches off. A feature journey may explicitly opt in
        // against this separately owned test database without changing its migration history.
        builder.UseSetting(StructuredIsolationOptions.SettingName, structured ? "true" : "false");
        builder.UseSetting(Installer.DurableSwitch, "false");
    }
}

/// <summary>
/// Slice S closure coverage that needs no new principal and no existing database (document 78, section 4): S5-1 and S8-1, on one disposable database each, installed by the tool.
/// A refusal counts as seal evidence only when SQL Server names the seal column; a statement that fails on its own format proves nothing and is asserted not to be one.
/// </summary>
[Collection("disposable-database")]
public sealed class SliceSClosureTests : IDisposable
{
    private readonly InstallBench _bench = InstallBench.Create();
    public void Dispose() => _bench.Dispose();

    private const string Seal = AddIsolationPlanRetentionGuard.SealColumn, Revisions = "isolation_plan_revisions", Points = "isolation_plan_points";
    private static readonly string[] PlanTables = [Revisions, Points];

    private static void AssertInstalled(Receipt receipt) =>
        Assert.True(receipt.Status == Installer.Installed && receipt.HistoryAfter.SequenceEqual(Artifact.Chain), receipt.Status + Environment.NewLine + string.Join(Environment.NewLine, receipt.Problems));

    private static Task<int> FeatureRowsAsync(InstallDatabase db) => db.CountAsync(
        "SELECT (SELECT COUNT(*) FROM isolation_plan_revisions)+(SELECT COUNT(*) FROM isolation_plan_points)+(SELECT COUNT(*) FROM simops_advisory_notices)+(SELECT COUNT(*) FROM simops_advisory_scope_state)");

    [Fact]
    public async Task S5_1_A_database_installed_by_the_tool_from_the_legacy_release_keeps_the_recorded_LEGACY_contract()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));
        Assert.Equal(Artifact.Chain, await db.HistoryAsync());
        try
        {
            using var host = new InstalledDatabaseFixture(db.Connection);
            using (var scope = host.Services.CreateScope()) await scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
            // The journey that produced Golden/legacy-isolation-contract.json before M3-b1, with both switches off, over the installed database. It covers that file's isolation, gate, evidence and audit
            // responses, not every LEGACY behaviour, and it is a disposable database with synthetic data, not a production-sized one (S5-2 is open).
            await new PermitsApiTests(host).Legacy_isolation_gate_evidence_and_audit_responses_match_the_recorded_pre_M3b1_contract(switchedOn: false, guardDisabled: false);
        }
        finally { SqlConnection.ClearAllPools(); }
        Assert.True(await db.CountAsync("SELECT COUNT(*) FROM permits") > 0, "the journey did not run over the installed database");
        Assert.Equal(0, await FeatureRowsAsync(db));                                      // no plan, notice or scope row was written
        Assert.Equal(Artifact.Chain, await db.HistoryAsync());
    }

    private static async Task<DataTable> RowAsync(string connection, string table, bool includeSeal)
    {
        var data = new DataTable();
        await using (var c = await Retention.OpenAsync(connection))
        await using (var command = new SqlCommand($"SELECT * FROM {table}", c))
        await using (var reader = await command.ExecuteReaderAsync())
            for (var n = 0; n < reader.FieldCount; n++) if (reader.GetName(n) != Seal) data.Columns.Add(reader.GetName(n), reader.GetFieldType(n));
        if (includeSeal) data.Columns.Add(Seal, typeof(int));
        var id = Guid.NewGuid().ToString(); var row = data.NewRow();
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

    private static async Task BulkAsync(string connection, string table, DataTable data)
    {
        await using var c = await Retention.OpenAsync(connection);
        using var bulk = new SqlBulkCopy(c, SqlBulkCopyOptions.Default, null) { DestinationTableName = table, BulkCopyTimeout = 120 };
        foreach (DataColumn column in data.Columns) bulk.ColumnMappings.Add(column.ColumnName, column.ColumnName);   // correctly formatted: every column mapped by name
        await bulk.WriteToServerAsync(data);
    }

    private static string Insert(string table, string? seal)
    {
        var (columns, values) = table == Revisions
            ? ("id,organization_id,site_id,permit_id,isolation_id,revision_number,status,version,created_by_id,created_at,updated_at", "'{0}','o','s','p','{0}',NULL,N'DRAFT',1,'u',SYSUTCDATETIME(),SYSUTCDATETIME()")
            : ("id,revision_id,organization_id,sequence,label,energy_description", "'{0}','{0}','o',1,N'P',N'E'");
        return $"INSERT {table}({columns}{(seal is null ? "" : "," + Seal)}) VALUES ({string.Format(values, Guid.NewGuid())}{(seal is null ? "" : "," + seal)})";
    }

    private static async Task<(int Number, string Message)> RefusalAsync(Func<Task> write)
    {
        var error = await Assert.ThrowsAsync<SqlException>(write);
        return (error.Number, error.Message);
    }

    [Fact]
    public async Task S8_1_After_installation_by_the_tool_the_documented_rollback_seals_the_plan_tables_against_every_tested_writer_and_the_tool_completes_the_recovery()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));

        // Control on the installed (unsealed) tables: the same statements and a correctly formatted bulk copy are accepted, so a later refusal is the seal's and not a formatting failure.
        await db.ExecAsync($"ALTER TABLE {Revisions} NOCHECK CONSTRAINT ALL; ALTER TABLE {Points} NOCHECK CONSTRAINT ALL");   // nothing else may refuse a row
        foreach (var table in PlanTables)
        {
            await db.ExecAsync(Insert(table, null)); await BulkAsync(db.Connection, table, await RowAsync(db.Connection, table, false));
            Assert.Equal(2, await db.CountAsync($"SELECT COUNT(*) FROM {table}"));
        }
        await db.ExecAsync($"DELETE {Points}; DELETE {Revisions}");

        // The documented path: the operator's own rollback of the guard migration, which seals the (empty) plan tables.
        var down = await Retention.UpdateAsync(db.Connection, Retention.PlanTables);
        Assert.True(down.Exit == 0, down.Output);
        Assert.Equal(Artifact.Chain.Take(10), await db.HistoryAsync());
        Assert.Equal(2, await db.CountAsync($"SELECT COUNT(*) FROM sys.computed_columns WHERE name='{Seal}' AND is_persisted=1 AND is_nullable=0"));

        foreach (var table in PlanTables)
        {
            var plain = await RefusalAsync(() => db.ExecAsync(Insert(table, null)));
            var naming = await RefusalAsync(() => db.ExecAsync(Insert(table, "1")));
            var bulkWithout = await RefusalAsync(async () => await BulkAsync(db.Connection, table, await RowAsync(db.Connection, table, false)));
            var bulkWith = await RefusalAsync(async () => await BulkAsync(db.Connection, table, await RowAsync(db.Connection, table, true)));
            Assert.Equal(245, plain.Number); Assert.Equal(271, naming.Number); Assert.Equal(245, bulkWithout.Number); Assert.Equal(271, bulkWith.Number);
            // Each refusal is the seal's: SQL Server names the seal column. A different error (a format or constraint problem) would not be protection evidence.
            foreach (var refusal in new[] { plain, naming, bulkWithout, bulkWith }) Assert.Contains(Seal, refusal.Message);
            Assert.Equal(0, await db.CountAsync($"SELECT COUNT(*) FROM {table}"));
        }

        // Back to a state the tool can judge: constraints trusted again, then the tool completes the interrupted rollback situation and no seal remains.
        await db.ExecAsync($"ALTER TABLE {Revisions} WITH CHECK CHECK CONSTRAINT ALL; ALTER TABLE {Points} WITH CHECK CHECK CONSTRAINT ALL");
        await db.SettleAsync();
        Assert.Equal("RECOVERY_NOT_APPROVED", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db)));
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db, Preflight.RecoveryCorrectedSeal)));
        Assert.Equal(0, await db.CountAsync("SELECT COUNT(*) FROM sys.columns WHERE name='sealed_by_rollback'"));
        Assert.Equal(0, await FeatureRowsAsync(db));
    }

    [Fact]
    public async Task The_application_reports_the_identity_it_connects_as_and_the_tool_reads_that_report_as_operator_evidence()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        var facts = await TargetReader.ReadAsync(db.Target);
        var run = await Installer.RunAsync("dotnet", [Path.Combine(_bench.App, "SafePermit.Web.dll"), "--report-runtime-identity"], _bench.App, new Dictionary<string, string>
        {
            ["ASPNETCORE_ENVIRONMENT"] = "Production", ["DOTNET_ENVIRONMENT"] = "Production", ["ConnectionStrings__SafePermit"] = db.Connection,
        });
        var line = run.Output.Split('\n').Select(l => l.TrimEnd('\r')).Single(l => l.StartsWith("RUNTIME-IDENTITY ", StringComparison.Ordinal));
        using var report = JsonDocument.Parse(line["RUNTIME-IDENTITY ".Length..]);
        Assert.Equal(db.Name, report.RootElement.GetProperty("database").GetString());
        Assert.Equal(facts.LoginSid, report.RootElement.GetProperty("originalSid").GetString());
        Assert.DoesNotContain("Integrated Security", run.Output);                                   // no connection string is printed

        var file = Path.Combine(_bench.Root, "service-report.txt"); File.WriteAllText(file, run.Output);
        var evidence = RuntimeVerification.ReadServiceReport(file);
        var result = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, new(facts.Login, facts.LoginSid, "hash"), RuntimeVerification.RecordOnly, evidence, _bench.App, "Production");
        Assert.Equal("ATTESTED_MATCH", result.Blocks.Single(b => b.Id == "E").State);              // the report names this very connection ...
        Assert.Equal(RuntimeVerification.NotSeparate, result.Status);                              // ... which is the installer's own, so nothing is verified as a service
        Assert.Equal(evidence.Sha256, result.ServiceReportSha256);
    }
}
