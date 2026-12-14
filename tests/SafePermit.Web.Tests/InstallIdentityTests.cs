using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using SafePermit.Data;
using SafePermit.Install;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// Slice S, restricted identities (document 77, section 8.5), inside one disposable database per test. The principals are database users WITHOUT LOGIN reached with EXECUTE AS, so these
/// tests show what SQL Server and the existing code report for restricted rights. They do NOT show that an application, sqlcmd or the command line authenticated as such a user, and no
/// database-level user can hold the server-level right to see other sessions.
/// </summary>
[Collection("disposable-database")]
public sealed class InstallIdentityTests : IDisposable
{
    private readonly InstallBench _bench = InstallBench.Create();
    public void Dispose() => _bench.Dispose();

    private static string[] Gaps(Assessment state) => [.. state.Problems.Select(p => p.Code).Where(c => c.StartsWith("MISSING_PERMISSION", StringComparison.Ordinal) || c == "CANNOT_SEE_SESSIONS").Order(StringComparer.Ordinal)];
    private const string Schema = "MISSING_PERMISSION_SCHEMA", Trigger = "MISSING_PERMISSION_DDL_TRIGGER", View = "MISSING_PERMISSION_VIEW_DEFINITION", Sessions = "CANNOT_SEE_SESSIONS";

    /// <summary>History, catalog hash and the retention manifest, read as the harness owner.</summary>
    private static async Task<string> FingerprintAsync(InstallDatabase db)
    {
        await db.SettleAsync();
        var facts = await TargetReader.ReadAsync(db.Target);
        return string.Join("|", facts.History) + "#" + facts.SchemaSha256 + "#" + facts.UserObjects + "#" + string.Join(",", facts.DatabaseTriggers) + "#" + await Retention.ManifestAsync(db.Connection);
    }

    [Fact]
    public async Task The_real_preflight_names_each_missing_right_of_a_restricted_user_and_the_tool_changes_nothing()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        await db.CreatePrincipalsAsync();
        var approval = await _bench.ApprovalAsync(db);                         // written from what the owner sees
        var before = await FingerprintAsync(db);

        // The harness owner (an instance administrator) lacks none of them; no database user can hold the server-level right to see sessions.
        Assert.Empty(Gaps(await db.AssessAsync()));

        // user -> exactly the gaps the preflight reports
        var expected = new (string User, string[] Gaps)[]
        {
            ("sp_t_nothing", [Schema, Trigger, View, Sessions]),
            ("sp_t_runtime", [Schema, Trigger, View, Sessions]),
            ("sp_t_runtime_view", [Schema, Trigger, Sessions]),
            ("sp_t_runtime_deny", [Schema, Trigger, View, Sessions]),
            ("sp_t_ddl", [View, Sessions]),                       // db_ddladmin and the data roles do not include VIEW DEFINITION
            ("sp_t_ddl_notrigger", [Trigger, View, Sessions]),
        };
        foreach (var (user, gaps) in expected)
        {
            var target = db.Target with { ActAs = user };
            Assert.Equal(gaps.Order(StringComparer.Ordinal), Gaps(Preflight.Assess(await TargetReader.ReadAsync(target))));
            var evidence = _bench.NewFolder();
            var refused = await Assert.ThrowsAsync<RefusedException>(() => Installer.ApplyAsync(target, _bench.Write(approval), _bench.Folder, _bench.App, evidence, db.Name));
            foreach (var code in gaps) Assert.Contains(code, refused.Message);
            Assert.False(Directory.Exists(evidence), user + ": a refusal wrote evidence of an execution");
            Assert.Equal(before, await FingerprintAsync(db));
        }

        // A principal whose only right is to change schema cannot even read the history: the read fails and nothing is executed.
        var blind = db.Target with { ActAs = "sp_t_ddl_only" };
        var failure = await Assert.ThrowsAsync<SqlException>(() => Installer.ApplyAsync(blind, _bench.Write(approval), _bench.Folder, _bench.App, _bench.NewFolder(), db.Name));
        Assert.Equal(229, failure.Number);
        Assert.Equal(before, await FingerprintAsync(db));

        // Without the database right to act as a user the hook itself is refused, and a name outside the test prefix never reaches SQL.
        foreach (var name in new[] { "dbo", "sp_t_x'; DROP TABLE organizations; --", "Sp_T_runtime" })
            Assert.Equal("ACT_AS", (await Assert.ThrowsAsync<RefusedException>(() => TargetReader.ReadAsync(db.Target with { ActAs = name }))).Code);
        Assert.Equal(before, await FingerprintAsync(db));
    }

    [Theory]
    [InlineData("sp_t_runtime")]
    [InlineData("sp_t_ddl_notrigger")]
    public async Task The_verified_script_run_by_a_user_without_the_rights_stops_at_a_migration_boundary(string user)
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        await db.CreatePrincipalsAsync();
        var script = await File.ReadAllTextAsync(Path.Combine(_bench.Folder, "install-0-to-11.sql"));
        var file = Path.Combine(_bench.Root, "as-" + user + ".sql");
        await File.WriteAllTextAsync(file, $"EXECUTE AS USER = N'{user}';\nGO\n" + script);            // the verified bytes, behind one line that lowers the rights
        var run = await Installer.RunAsync("sqlcmd", ["-S", db.Target.Server, "-d", db.Name, "-E", "-C", "-b", "-I", "-X", "-x", "-i", file], _bench.Root);
        Assert.NotEqual(0, run.Exit);

        var stopped = (await db.HistoryAsync()).Length;
        if (user == "sp_t_runtime") Assert.Equal(6, stopped);                                         // not one migration of the script could start
        else Assert.Equal(10, stopped);                                                               // everything but the guard: #11 needs the trigger right
        var state = await db.AssessAsync();                                                           // no part of the failed migration remains
        Assert.True(state.Ok == (stopped == 6) || state.Kind == StartKind.UnsealedTen, string.Join("; ", state.Problems));
        Assert.Equal(stopped == 6 ? StartKind.Upgrade : StartKind.UnsealedTen, state.Kind);
        Assert.Equal(2, await db.CountAsync("SELECT COUNT(*) FROM organizations"));

        // The owner's own installation then completes it from the observed state.
        var recovery = stopped == 6 ? null : Preflight.RecoveryUnsealed;
        var receipt = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db, recovery));
        Assert.True(receipt.Status == Installer.Installed, receipt.Status + string.Join("; ", receipt.Problems));
    }

    [Fact]
    public async Task A_runtime_identity_without_ddl_cannot_perform_installation_operations_and_the_guard_stays()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        await db.CreatePrincipalsAsync();
        var before = await FingerprintAsync(db);
        string[] operations =
        [
            "CREATE TABLE sp_probe_t(x int)", "ALTER TABLE organizations ADD sp_probe int NULL", "DROP TABLE isolation_plan_points", "DROP TABLE organizations",
            "DISABLE TRIGGER TR_isolation_plan_retention ON DATABASE", "DROP TRIGGER TR_isolation_plan_retention ON DATABASE", "EXEC(N'CREATE TRIGGER sp_probe_trg ON DATABASE FOR CREATE_VIEW AS PRINT 1')",
            "INSERT __EFMigrationsHistory(MigrationId,ProductVersion) VALUES (N'20270101000000_Unknown',N'10.0.14')" + "; DELETE __EFMigrationsHistory WHERE MigrationId=N'20270101000000_Unknown'",
        ];
        foreach (var user in new[] { "sp_t_runtime", "sp_t_runtime_view", "sp_t_runtime_deny" })
            await db.AsUserAsync(user, async connection =>
            {
                foreach (var sql in operations.Take(7)) Assert.True(await InstallDatabase.TryAsync(connection, sql) is not null, user + " was allowed: " + sql);
                Assert.Null(await InstallDatabase.TryAsync(connection, "UPDATE organizations SET display_name=display_name"));          // what the data roles are for still works
            });
        Assert.Equal(before, await FingerprintAsync(db));
        Assert.True((await db.AssessAsync()).Ok);

        // The same statements are possible for a user who may change schema: the difference is the right, not the statement.
        await db.AsUserAsync("sp_t_ddl", async connection =>
        {
            Assert.Null(await InstallDatabase.TryAsync(connection, "DISABLE TRIGGER TR_isolation_plan_retention ON DATABASE"));
            Assert.Null(await InstallDatabase.TryAsync(connection, "ENABLE TRIGGER TR_isolation_plan_retention ON DATABASE"));
        });
        await db.AsUserAsync("sp_t_ddl_notrigger", async connection =>
            Assert.NotNull(await InstallDatabase.TryAsync(connection, "DISABLE TRIGGER TR_isolation_plan_retention ON DATABASE")));
        Assert.Equal(before, await FingerprintAsync(db));
    }

    private static async Task<string[]> GuardAsync(InstallDatabase db, string? user)
    {
        string[] found = [];
        Task Work(SqlConnection connection) => Inspect(connection).ContinueWith(task => found = task.Result);
        static async Task<string[]> Inspect(SqlConnection connection)
        {
            await using var context = new SafePermitDbContext(new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(connection).Options);
            var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { [StructuredIsolationOptions.SettingName] = "true" }).Build();
            return await new StructuredIsolationInfrastructure(context, configuration).InspectAsync(default);   // the application's own check, on this connection
        }
        if (user is null) { await using var owner = new SqlConnection(db.Connection); await owner.OpenAsync(); await Work(owner); }
        else await db.AsUserAsync(user, Work);
        return found;
    }

    [Fact]
    public async Task What_a_restricted_user_cannot_see_of_the_guard_is_unverifiable_and_not_reported_as_missing()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        await db.CreatePrincipalsAsync();
        const string Unverifiable = StructuredIsolationInfrastructure.GuardUnverifiable, Missing = StructuredIsolationInfrastructure.GuardMissing, Off = StructuredIsolationInfrastructure.GuardDisabled;

        // The guard stands.
        Assert.Empty(await GuardAsync(db, null));
        Assert.Equal([Unverifiable], await GuardAsync(db, "sp_t_runtime"));                  // data roles only: the trigger is invisible
        Assert.Empty(await GuardAsync(db, "sp_t_runtime_view"));                             // VIEW DEFINITION is enough to verify it
        Assert.Contains(Unverifiable, await GuardAsync(db, "sp_t_runtime_deny"));            // an explicit DENY hides it again
        Assert.DoesNotContain(Missing, await GuardAsync(db, "sp_t_runtime_deny"));

        // The guard is disabled: only a user who can see it says so.
        await db.ExecAsync("DISABLE TRIGGER TR_isolation_plan_retention ON DATABASE");
        Assert.Equal([Off], await GuardAsync(db, "sp_t_runtime_view"));
        Assert.Equal([Off], await GuardAsync(db, null));
        Assert.Equal([Unverifiable], await GuardAsync(db, "sp_t_runtime"));

        // The guard is gone: a user who can see definitions reports it missing; one who cannot, never claims that.
        await db.ExecAsync("DROP TRIGGER TR_isolation_plan_retention ON DATABASE");
        Assert.Equal([Missing], await GuardAsync(db, "sp_t_runtime_view"));
        Assert.Equal([Missing], await GuardAsync(db, null));
        Assert.Equal([Unverifiable], await GuardAsync(db, "sp_t_runtime"));
        Assert.DoesNotContain(Missing, await GuardAsync(db, "sp_t_runtime_deny"));
    }

    [Fact]
    public async Task Installer_success_is_not_runtime_verification_and_a_verified_runtime_is_bound_to_the_identity_checked()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        var installed = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db));
        Assert.Equal(Installer.Installed, installed.Status);
        Assert.StartsWith("NOT VERIFIED", installed.RuntimeVerification);
        var again = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db));                     // a finished database is only verified
        Assert.Equal(Installer.Verified, again.Status);
        Assert.StartsWith("NOT VERIFIED", again.RuntimeVerification);

        var facts = await TargetReader.ReadAsync(db.Target); var owner = facts.Login;
        var actual = await Retention.ScalarAsync<string>(db.Connection, "SELECT SUSER_SNAME()");
        Assert.Equal(owner, actual);
        var claim = new ReceiptClaim(owner, facts.LoginSid, "hash");
        var same = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, claim, RuntimeVerification.RequireNoDdl, null, _bench.App, "Production");
        Assert.Equal(RuntimeVerification.NotSeparate, same.Status); Assert.Equal(actual, same.Login);
        // A claimed installer name does not change who was checked: the result carries the login the server reported for the connection that was used, and a name that differs is not a separate identity.
        var other = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, new("someone-else", null, "hash"), RuntimeVerification.RequireNoDdl, null, _bench.App, "Production");
        Assert.NotEqual(RuntimeVerification.Complete, other.Status); Assert.Equal(actual, other.Login); Assert.NotEqual("someone-else", other.Login);
        Assert.Equal("DDL_CAPABLE", other.Blocks.Single(b => b.Id == "D").State);   // this identity owns the database: it is recorded and judged by the stated policy, not praised
        Assert.Contains(RuntimeVerification.PrivilegeNotAccepted, other.AlsoOpen.Append(other.Status));

        // The boundary: a database user acted as with EXECUTE AS reports another login name but keeps the original login. The observation says so, and the comparison calls it INDETERMINATE:
        // such a session is not evidence of a separately authenticated identity, and the hook of these tests is not available to verify-runtime.
        await db.CreatePrincipalsAsync();
        await db.AsUserAsync("sp_t_runtime", async connection =>
        {
            await using var command = new SqlCommand("SELECT SUSER_SNAME(), ORIGINAL_LOGIN(), USER_NAME()", connection);
            await using (var reader = await command.ExecuteReaderAsync())
            {
                Assert.True(await reader.ReadAsync());
                Assert.NotEqual(owner, reader.GetString(0)); Assert.Equal(owner, reader.GetString(1)); Assert.Equal("sp_t_runtime", reader.GetString(2));
            }
            var seen = await TargetReader.ObserveAsync(connection);
            Assert.True(seen.Impersonated); Assert.Equal(owner, seen.OriginalLogin); Assert.Equal("sp_t_runtime", seen.DatabaseUser); Assert.Equal(facts.LoginSid, seen.OriginalSid);
            var report = RuntimeVerification.Classify(seen, await TargetReader.ObserveAsync(db.Target), claim with { Sid = "0xFFFF" }, "UNVERIFIABLE", RuntimeVerification.RecordOnly, null, db.Name);
            Assert.Equal("INDETERMINATE", report.Blocks.Single(b => b.Id == "B").State); Assert.NotEqual(RuntimeVerification.Complete, report.Status);
        });
    }
}
