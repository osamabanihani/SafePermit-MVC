using System.Diagnostics;
using System.Text;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Helpers for the retention-guard tests (documents 74, section 9). Every database here is one AppFixture created and will drop; nothing else is opened or changed.</summary>
internal static class Retention
{
    public const string Simops = "20261201113604_AddSimopsAdvisoryNotices", PlanTables = "20261202214849_AddIsolationPlanRevisions",
        S5 = "20261108192251_AddPtwReadinessFoundation", EmailOutbox = "20261106203634_AddEmailOutbox",
        ReviewedTarget = "20261204162114_AddIsolationPlanRetentionGuard";   // the install tool's head (Artifact.Head); newer feature migrations are beyond it
    private static readonly string[] ParentKeys = ["organizations_organization_id", "permit_isolations_isolation_id", "permits_permit_id", "users_created_by_id", "users_recorded_by_id"];

    public static string Connection(AppFixture app)
    {
        using var scope = app.Services.CreateScope();
        var text = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Database.GetConnectionString()!;
        Assert.StartsWith("SafePermit_Test_", new SqlConnectionStringBuilder(text).InitialCatalog, StringComparison.Ordinal);   // only a disposable fixture database
        return new SqlConnectionStringBuilder(text) { Pooling = false }.ConnectionString;
    }

    public static async Task<SqlConnection> OpenAsync(string connection) { var c = new SqlConnection(connection); await c.OpenAsync(); return c; }
    public static async Task ExecAsync(SqlConnection c, string sql, SqlTransaction? tx = null) { await using var cmd = new SqlCommand(sql, c, tx) { CommandTimeout = 120 }; await cmd.ExecuteNonQueryAsync(); }
    public static async Task ExecAsync(string connection, string sql) { await using var c = await OpenAsync(connection); await ExecAsync(c, sql); }
    public static async Task<T> ScalarAsync<T>(string connection, string sql) { await using var c = await OpenAsync(connection); await using var cmd = new SqlCommand(sql, c); return (T)(await cmd.ExecuteScalarAsync())!; }

    /// <summary>A revision row of the given status, without the surrounding permit records: the parent foreign keys of this disposable database are switched off for the seed.</summary>
    public static string RevisionSql(string id, string status) =>
        "INSERT isolation_plan_revisions(id,organization_id,site_id,permit_id,isolation_id,revision_number,status,version,created_by_id,created_at,updated_at,recorded_by_id,recorded_at,record_note,content_hash) VALUES " +
        $"('{id}','o','s','p','{id}',{(status == "RECORDED" ? "1" : "NULL")},N'{status}',1,'u',SYSUTCDATETIME(),SYSUTCDATETIME()," +
        (status == "RECORDED" ? $"'u',SYSUTCDATETIME(),N'kept',REPLICATE('a',64))" : "NULL,NULL,NULL,NULL)");
    public static Task AllowOrphansAsync(string connection) =>
        ExecAsync(connection, string.Concat(ParentKeys.Select(k => $"ALTER TABLE isolation_plan_revisions NOCHECK CONSTRAINT FK_isolation_plan_revisions_{k};")));
    public static async Task<string> SeedAsync(string connection, string status, int points = 0)
    {
        await AllowOrphansAsync(connection);
        var id = Guid.NewGuid().ToString();
        await ExecAsync(connection, RevisionSql(id, status));
        for (var n = 1; n <= points; n++)
            await ExecAsync(connection, $"INSERT isolation_plan_points(id,revision_id,organization_id,sequence,label,energy_description) VALUES ('{Guid.NewGuid()}','{id}','o',{n},N'Point {n}',N'Energy {n}')");
        return id;
    }

    /// <summary>History, plan tables, every trigger with its state and text, and every plan row. Two equal manifests mean the operation changed none of them.</summary>
    public static async Task<string> ManifestAsync(string connection)
    {
        var text = new StringBuilder();
        await using var c = await OpenAsync(connection);
        async Task Add(string title, string sql)
        {
            text.AppendLine("## " + title);
            await using var cmd = new SqlCommand(sql, c);
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync()) text.AppendLine(string.Join(" | ", Enumerable.Range(0, reader.FieldCount).Select(i => Convert.ToString(reader.GetValue(i), System.Globalization.CultureInfo.InvariantCulture))));
        }
        await Add("history", "SELECT MigrationId FROM __EFMigrationsHistory ORDER BY MigrationId");
        await Add("plan columns", "SELECT t.name,c.name,c.column_id FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id WHERE t.name LIKE 'isolation_plan_%' ORDER BY t.name,c.column_id");
        await Add("triggers", "SELECT t.name,t.parent_class,t.is_disabled,m.definition FROM sys.triggers t LEFT JOIN sys.sql_modules m ON m.object_id=t.object_id ORDER BY t.name");
        if (await ScalarAsync<int>(connection, "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'isolation_plan_%'") == 2)
        {
            await Add("revisions", "SELECT * FROM isolation_plan_revisions ORDER BY id");
            await Add("points", "SELECT * FROM isolation_plan_points ORDER BY id");
        }
        await Add("plan audit", "SELECT id,action,entity_id FROM audit_logs WHERE action LIKE 'ISOLATION_PLAN_%' ORDER BY id");
        return text.ToString();
    }

    public static string Repository()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        return root!.FullName;
    }

    public static async Task<(int Exit, string Output)> RunAsync(string file, IEnumerable<string> arguments, string connection)
    {
        var start = new ProcessStartInfo(file) { WorkingDirectory = Repository(), RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var a in arguments) start.ArgumentList.Add(a);
        start.Environment["SAFEPERMIT_CONNECTION"] = connection;
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var error = process.StandardError.ReadToEndAsync();
        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(5));
        try { await process.WaitForExitAsync(limit.Token); }
        catch (OperationCanceledException) { process.Kill(true); throw new TimeoutException(file + " did not finish"); }
        return (process.ExitCode, await output + await error);
    }

#if DEBUG
    private const string Configuration = "Debug";
#else
    private const string Configuration = "Release";
#endif
    private static string[] Ef(params string[] arguments) => ["tool", "run", "dotnet-ef", .. arguments, "--project", "src/SafePermit.Data", "--configuration", Configuration, "--no-build"];

    /// <summary>The operator's real path: <c>dotnet ef database update &lt;target&gt;</c> against the disposable database.</summary>
    public static Task<(int Exit, string Output)> UpdateAsync(string connection, string? target = null) =>
        RunAsync("dotnet", target is null ? Ef("database", "update") : Ef("database", "update", target), connection);

    public static async Task<string> ScriptAsync(string connection, string folder, params string[] arguments)
    {
        var file = Path.Combine(folder, Guid.NewGuid().ToString("N") + ".sql");
        var (exit, output) = await RunAsync("dotnet", Ef(["migrations", "script", .. arguments, "-o", file]), connection);
        Assert.True(exit == 0, output);
        return file;
    }

    public static Task<(int Exit, string Output)> SqlCmdAsync(string connection, string file, params string[] options)
    {
        var target = new SqlConnectionStringBuilder(connection);
        return RunAsync("sqlcmd", ["-S", target.DataSource, "-d", target.InitialCatalog, "-E", "-C", .. options, "-i", file], connection);
    }

    /// <summary>Waits until SQL Server itself reports a request of this database blocked by the given session. Nothing is inferred from elapsed time.</summary>
    public static async Task<int> BlockedByAsync(string connection, int holder, Task rival)
    {
        var database = new SqlConnectionStringBuilder(connection).InitialCatalog;
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < TimeSpan.FromMinutes(3))
        {
            Assert.False(rival.IsCompleted, "the rival finished without ever being blocked");
            var blocked = await ScalarAsync<int>(connection, $"SELECT CAST(ISNULL(MAX(session_id),0) AS int) FROM sys.dm_exec_requests WHERE blocking_session_id={holder} AND database_id=DB_ID(N'{database}')");
            if (blocked != 0) return blocked;
            await Task.Delay(50);
        }
        throw new TimeoutException("no request was observed blocked by session " + holder);
    }
}
