using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Storage;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Install;

namespace SafePermit.Web.Tests;

/// <summary>A database this class creates under the guarded test prefix and drops again. Nothing else is opened.</summary>
internal sealed class InstallDatabase : IAsyncDisposable
{
    public static readonly string Server = Environment.GetEnvironmentVariable("SAFEPERMIT_TEST_SERVER") ?? "localhost";
    public string Name { get; } = "SafePermit_Test_" + Guid.NewGuid().ToString("N")[..8];
    public Target Target => Target.Create(Server, Name, true);
    public string Connection => Target.ConnectionString;
    public SafePermitDbContext Context() => new(new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(Connection).Options);

    /// <summary>An empty database, then optionally the chain up to the given position.</summary>
    public static async Task<InstallDatabase> CreateAsync(int position = 0)
    {
        var database = new InstallDatabase();
        await using (var db = database.Context()) await db.GetService<IRelationalDatabaseCreator>().CreateAsync();
        try { if (position > 0) await database.MigrateAsync(position); }
        catch { await database.DisposeAsync(); throw; }
        return database;
    }

    public async Task MigrateAsync(int position)
    {
        await using var db = Context();
        await db.GetService<IMigrator>().MigrateAsync(Artifact.Chain[position - 1]);
    }

    public Task ExecAsync(string sql) => Retention.ExecAsync(Connection, sql);
    public Task<int> CountAsync(string sql) => Retention.ScalarAsync<int>(Connection, sql);
    /// <summary>
    /// Database users without a login, created inside this one disposable database and dropped with it. Document 77, section 8.5: they are a way to observe restricted rights through
    /// EXECUTE AS; they do not show that a separately launched process authenticated as them.
    /// </summary>
    public const string PrincipalsSql = """
CREATE USER sp_t_nothing WITHOUT LOGIN;
CREATE USER sp_t_runtime WITHOUT LOGIN; ALTER ROLE db_datareader ADD MEMBER sp_t_runtime; ALTER ROLE db_datawriter ADD MEMBER sp_t_runtime;
CREATE USER sp_t_runtime_view WITHOUT LOGIN; ALTER ROLE db_datareader ADD MEMBER sp_t_runtime_view; ALTER ROLE db_datawriter ADD MEMBER sp_t_runtime_view; GRANT VIEW DEFINITION TO sp_t_runtime_view;
CREATE USER sp_t_runtime_deny WITHOUT LOGIN; ALTER ROLE db_datareader ADD MEMBER sp_t_runtime_deny; ALTER ROLE db_datawriter ADD MEMBER sp_t_runtime_deny; DENY VIEW DEFINITION TO sp_t_runtime_deny;
CREATE USER sp_t_ddl WITHOUT LOGIN; ALTER ROLE db_ddladmin ADD MEMBER sp_t_ddl; ALTER ROLE db_datareader ADD MEMBER sp_t_ddl; ALTER ROLE db_datawriter ADD MEMBER sp_t_ddl;
CREATE USER sp_t_ddl_notrigger WITHOUT LOGIN; ALTER ROLE db_ddladmin ADD MEMBER sp_t_ddl_notrigger; ALTER ROLE db_datareader ADD MEMBER sp_t_ddl_notrigger; ALTER ROLE db_datawriter ADD MEMBER sp_t_ddl_notrigger; DENY ALTER ANY DATABASE DDL TRIGGER TO sp_t_ddl_notrigger;
CREATE USER sp_t_ddl_only WITHOUT LOGIN; ALTER ROLE db_ddladmin ADD MEMBER sp_t_ddl_only;
""";

    public Task CreatePrincipalsAsync() { Assert.StartsWith("SafePermit_Test_", Name, StringComparison.Ordinal); return ExecAsync(PrincipalsSql); }

    /// <summary>Runs the work on one connection of this database that acts as the given user, and always reverts before the connection is closed.</summary>
    public async Task AsUserAsync(string user, Func<SqlConnection, Task> work)
    {
        Assert.StartsWith("SafePermit_Test_", Name, StringComparison.Ordinal);
        await using var connection = new SqlConnection(Connection);
        await connection.OpenAsync();
        await Retention.ExecAsync(connection, $"EXECUTE AS USER = N'{user}'");
        try { await work(connection); }
        finally { await Retention.ExecAsync(connection, "REVERT"); }
    }

    /// <summary>Null when the statement was allowed, otherwise the SQL Server error number.</summary>
    public static async Task<int?> TryAsync(SqlConnection connection, string sql)
    {
        try { await Retention.ExecAsync(connection, sql); return null; }
        catch (SqlException error) { return error.Number; }
    }

    public async Task<string[]> HistoryAsync() => (await TargetReader.ReadAsync(Target)).History;

    /// <summary>
    /// SQL Server can still count a session for a moment after its client has closed it, and the installer rightly refuses a database that shows another session.
    /// Waits, from outside the database, until none is counted. A session that stays is a failure.
    /// </summary>
    public async Task SettleAsync()
    {
        await using var observer = new SqlConnection(new SqlConnectionStringBuilder(Connection) { InitialCatalog = "master" }.ConnectionString);
        await observer.OpenAsync();
        await using var count = new SqlCommand("SELECT COUNT(*) FROM sys.dm_exec_sessions WHERE database_id=DB_ID(@name) AND is_user_process=1", observer);
        count.Parameters.AddWithValue("@name", Name);
        var clock = System.Diagnostics.Stopwatch.StartNew();
        while ((int)(await count.ExecuteScalarAsync())! > 0)
        {
            Assert.True(clock.Elapsed < TimeSpan.FromSeconds(30), "A session stayed in " + Name + ".");
            await Task.Delay(10);
        }
    }

    /// <summary>The installer's preflight, once the sessions of the test's own earlier statements are gone.</summary>
    public async Task<Assessment> AssessAsync()
    {
        await SettleAsync();
        return Preflight.Assess(await TargetReader.ReadAsync(Target));
    }

    /// <summary>Synthetic LEGACY records that exist from #1 onwards.</summary>
    public async Task SeedLegacyAsync()
    {
        await using var db = Context();
        for (var n = 1; n <= 2; n++)
        {
            var organization = new Organization { LegalName = $"Synthetic {n} شركة", DisplayName = $"Synthetic {n}", Slug = "synthetic-" + n };
            db.Add(organization);
            db.Add(new Site { OrganizationId = organization.Id, Code = "S" + n, Name = "Synthetic site " + n, Status = "ACTIVE" });
        }
        await db.SaveChangesAsync();
    }

    public async ValueTask DisposeAsync()
    {
        Assert.StartsWith("SafePermit_Test_", Name, StringComparison.Ordinal);
        await using var db = Context();
        await db.Database.EnsureDeletedAsync();
    }
}

/// <summary>A copy of the built application with its own configuration file, an artifact made from this build, and approvals written from what is observed.</summary>
internal sealed class InstallBench : IDisposable
{
#if DEBUG
    private const string Configuration = "Debug";
#else
    private const string Configuration = "Release";
#endif
    public string Root { get; } = Directory.CreateTempSubdirectory("sp-install-").FullName;
    public string App => Path.Combine(Root, "app");
    public string Folder => Path.Combine(Root, "artifact");
    public Manifest Manifest { get; private set; } = null!;
    private int _next;

    public static InstallBench Create()
    {
        var bench = new InstallBench();
        var built = Path.Combine(Retention.Repository(), "src", "SafePermit.Web", "bin", Configuration, "net10.0");
        foreach (var file in Directory.EnumerateFiles(built, "*", SearchOption.AllDirectories))
        {
            var target = Path.Combine(bench.App, Path.GetRelativePath(built, file));
            Directory.CreateDirectory(Path.GetDirectoryName(target)!);
            File.Copy(file, target);
        }
        bench.Switches("false", "false");
        // The revision is supplied: whether the checkout is clean is the CLI's question and is tested on its own.
        bench.Manifest = Artifact.Create(bench.App, bench.Folder, (Artifact.BuildCommit(), []));
        return bench;
    }

    /// <summary>The runtime configuration of the copied application. A null value leaves the setting out.</summary>
    public void Switches(string? structured, string? durable)
    {
        static string Section(string? value) => value is null ? "{}" : $"{{ \"Enabled\": \"{value}\" }}";
        File.WriteAllText(Path.Combine(App, "appsettings.Production.json"), $"{{ \"Safety\": {{ \"StructuredIsolation\": {Section(structured)} }}, \"SimopsAdvisory\": {{ \"Durable\": {Section(durable)} }} }}");
    }

    public string NewFolder(string name = "evidence") => Path.Combine(Root, name + "-" + Interlocked.Increment(ref _next));

    public async Task<Approval> ApprovalAsync(InstallDatabase database, string? recovery = null)
    {
        var f = await TargetReader.ReadAsync(database.Target);
        return new Approval(database.Target.Server, database.Name, f.ServerName, f.MachineName, f.ProductVersion, f.Edition, f.DatabaseCreated, f.RecoveryModel,
            f.History, [.. Artifact.Chain.Skip(f.History.Length)], Manifest.Commit, Manifest.ScriptSha256, Manifest.WebAssemblySha256, Manifest.DataAssemblySha256,
            "Production", "disposable test database", "not applicable: disposable", "test", recovery);
    }

    public string Write(Approval approval) { var file = NewFolder("approval") + ".json"; Json.WriteNew(file, approval); return file; }

    /// <summary>
    /// The installer rightly refuses a database that still shows a session, and SQL Server can count the test's own just-closed connection for a moment.
    /// So the helper waits, from outside the database, until none is counted before it hands the database to the installer.
    /// A test that holds a session on purpose passes <paramref name="settle"/> = false.
    /// </summary>
    public async Task<Receipt> ApplyAsync(InstallDatabase database, Approval approval, Func<Task>? beforeExecute = null, string? evidence = null, string? artifact = null, string? app = null, bool settle = true)
    {
        if (settle) await database.SettleAsync();
        return await Installer.ApplyAsync(database.Target, Write(approval), artifact ?? Folder, app ?? App, evidence ?? NewFolder(), database.Name, beforeExecute);
    }

    public async Task<string> RefusalAsync(InstallDatabase database, Approval approval, string? artifact = null, string? app = null, bool settle = true)
    {
        var evidence = NewFolder();
        var refused = await Assert.ThrowsAsync<RefusedException>(() => ApplyAsync(database, approval, evidence: evidence, artifact: artifact, app: app, settle: settle));
        Assert.False(Directory.Exists(evidence), "a refusal wrote evidence of an execution");
        return refused.Code;
    }

    public void Dispose()
    {
        SqlConnection.ClearAllPools();
        try { Directory.Delete(Root, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
}
