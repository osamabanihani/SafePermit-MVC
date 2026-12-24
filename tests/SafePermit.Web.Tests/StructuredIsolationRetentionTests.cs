using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Migrations;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Cli;
using SafePermit.Web.Permits;
using Xunit.Abstractions;

namespace SafePermit.Web.Tests;

/// <summary>
/// Slice G (document 74): the retention guard of the structured isolation plan tables. Each test owns a disposable database created and dropped by the fixture.
/// Rollbacks go through the real <c>dotnet ef database update</c> and through generated scripts; concurrent writers are placed by observed lock blocking, never by waiting a fixed time.
/// </summary>
[Collection("disposable-database")]
public sealed class StructuredIsolationRetentionTests(ITestOutputHelper log)
{
    private const string Guard = AddIsolationPlanRetentionGuard.GuardTrigger, Seal = AddIsolationPlanRetentionGuard.SealColumn;
    private const string PlanTableCount = "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'isolation_plan_%'";
    private const string GuardCount = "SELECT COUNT(*) FROM sys.triggers WHERE parent_class=0 AND name='" + Guard + "' AND is_disabled=0";
    private const string SealCount = "SELECT COUNT(*) FROM sys.columns WHERE name='" + Seal + "'";
    private const string RowCount = "SELECT (SELECT COUNT(*) FROM isolation_plan_revisions)+(SELECT COUNT(*) FROM isolation_plan_points)";
    private const string History = "SELECT ISNULL(STRING_AGG(CAST(MigrationId AS nvarchar(max)),',') WITHIN GROUP (ORDER BY MigrationId),'') FROM __EFMigrationsHistory WHERE MigrationId LIKE '%IsolationPlan%'";

    private static async Task OnDisposableAsync(Func<AppFixture, string, Task> test)
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try { await test(fresh, Retention.Connection(fresh)); }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }
    /// <summary>
    /// A disposable database at the install tool's reviewed target, the newest migration an installation is supported at. The guard's promise
    /// ("refused before anything is reverted") is about the reviewed chain; a newer feature migration above it is reverted first by
    /// <c>dotnet ef database update</c>, as <see cref="T4_on_the_latest_head_the_newer_feature_migration_is_reverted_before_the_guard_refuses"/> pins.
    /// </summary>
    private static Task OnReviewedTargetAsync(Func<AppFixture, string, Task> test) => OnDisposableAsync(async (app, db) =>
    {
        var (exit, output) = await Retention.UpdateAsync(db, Retention.ReviewedTarget);
        Assert.True(exit == 0, output);
        Assert.Equal(Retention.ReviewedTarget, await Retention.ScalarAsync<string>(db, "SELECT MAX(MigrationId) FROM __EFMigrationsHistory"));
        await test(app, db);
    });
    private static Task<int> CountAsync(string db, string sql) => Retention.ScalarAsync<int>(db, sql);
    private static async Task<string[]> ProblemsAsync(AppFixture app)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().InspectAsync(default);
    }
    private static async Task<(int Exit, string Text)> VerifyDeploymentAsync(AppFixture app)
    {
        var output = new StringWriter();
        var exit = await DeploymentChecks.RunAsync(app.Services, app.Services.GetRequiredService<IConfiguration>(), "Development", ["--verify-deployment"], output);
        return (exit, output.ToString());
    }
    private static async Task AssertGuardedAsync(AppFixture app, string db)
    {
        Assert.Empty(await ProblemsAsync(app));
        Assert.Equal(1, await CountAsync(db, GuardCount)); Assert.Equal(0, await CountAsync(db, SealCount)); Assert.Equal(2, await CountAsync(db, PlanTableCount));
    }
    private static async Task AssertRemovedAsync(string db)
    {
        Assert.Equal(0, await CountAsync(db, PlanTableCount)); Assert.Equal(0, await CountAsync(db, GuardCount));
        Assert.Equal("", await Retention.ScalarAsync<string>(db, History));
    }
    private static async Task<int> RefusedAsync(string db, string sql) => (await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, sql))).Number;

    [Fact]
    public Task T1_a_new_database_has_the_verified_guard_and_no_seal() => OnDisposableAsync(async (app, db) =>
    {
        await AssertGuardedAsync(app, db);
        using var scope = app.Services.CreateScope();
        Assert.True((await scope.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().StatusAsync(default)).Available);
        Assert.Contains("[PASS] The structured isolation plan retention guard is present and verified.", (await VerifyDeploymentAsync(app)).Text);
    });

    [Theory]
    [InlineData("RECORDED", 0)]
    [InlineData("DRAFT", 0)]
    [InlineData("DISCARDED", 0)]
    [InlineData("RECORDED", 2)]
    public Task T2_database_update_below_the_plan_tables_is_refused_while_any_revision_or_point_exists(string status, int points) => OnReviewedTargetAsync(async (_, db) =>
    {
        await Retention.SeedAsync(db, status, points);
        var before = await Retention.ManifestAsync(db);
        var (exit, output) = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(exit != 0, "the rollback was not refused:\n" + output);
        Assert.Contains("51030", output);
        Assert.Equal(before, await Retention.ManifestAsync(db));
    });

    [Fact]
    public Task T2_a_point_alone_also_refuses_the_rollback() => OnReviewedTargetAsync(async (_, db) =>
    {
        // Only reachable by skipping the foreign key (as a default bulk load would); the count of points is checked on its own.
        await Retention.ExecAsync(db, "ALTER TABLE isolation_plan_points NOCHECK CONSTRAINT FK_isolation_plan_points_isolation_plan_revisions_revision_id;" +
            "INSERT isolation_plan_points(id,revision_id,organization_id,sequence,label,energy_description) VALUES ('orphan','none','o',1,N'P',N'E')");
        var before = await Retention.ManifestAsync(db);
        var (exit, output) = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(exit != 0, output); Assert.Contains("51030", output);
        Assert.Equal(before, await Retention.ManifestAsync(db));
    });

    [Fact]
    public Task T4_on_the_latest_head_the_newer_feature_migration_is_reverted_before_the_guard_refuses() => OnDisposableAsync(async (app, db) =>
    {
        // Not a promise, a measured fact for the install tool's review: EF reverts newer migrations one by one (each in its own transaction), so
        // the additive session migration is undone before the guard refuses. Its rows stay; only last_activity_at goes. Everything the guard
        // protects is unchanged, and a normal update puts the column back.
        var user = await app.CreateUserAsync("t4@retention.test", RoleKeys.Worker);
        await Retention.ExecAsync(db, $"INSERT sessions(id,user_id,token_hash,created_at,expires_at,last_activity_at) VALUES ('t4-session','{user.Id}',REPLICATE('b',64),SYSUTCDATETIME(),DATEADD(hour,12,SYSUTCDATETIME()),SYSUTCDATETIME())");
        await Retention.SeedAsync(db, "RECORDED", 1);
        var before = await Retention.ManifestAsync(db);
        var (exit, output) = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(exit != 0, output); Assert.Contains("51030", output);
        Assert.Equal(before.Replace(AddPassportRequirements.Id + "\r\n", "").Replace(AddPassportRequirements.Id + "\n", "").Replace(AddPayPalPayments.Id + "\r\n", "").Replace(AddPayPalPayments.Id + "\n", "").Replace(AddSessionLastActivity.Id + "\r\n", "").Replace(AddSessionLastActivity.Id + "\n", ""), await Retention.ManifestAsync(db));
        Assert.Equal(0, await CountAsync(db, "SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.sessions') AND name='last_activity_at'"));
        Assert.Equal(1, await CountAsync(db, "SELECT COUNT(*) FROM sessions WHERE id='t4-session'"));
        await AssertGuardedAsync(app, db);
        var (again, againOutput) = await Retention.UpdateAsync(db);
        Assert.True(again == 0, againOutput);
        Assert.Equal(1, await CountAsync(db, "SELECT COUNT(*) FROM sys.columns WHERE object_id=OBJECT_ID('dbo.sessions') AND name='last_activity_at'"));
        Assert.Equal(before, await Retention.ManifestAsync(db));
    });

    [Theory]
    [InlineData(Retention.S5)]
    [InlineData(Retention.EmailOutbox)]
    public Task T3_a_rollback_to_an_older_target_is_refused_before_anything_is_reverted(string target) => OnReviewedTargetAsync(async (app, db) =>
    {
        await Retention.SeedAsync(db, "RECORDED", 1);
        var before = await Retention.ManifestAsync(db);
        var (exit, output) = await Retention.UpdateAsync(db, target);
        Assert.True(exit != 0, output); Assert.Contains("51030", output);
        Assert.Equal(before, await Retention.ManifestAsync(db));
        Assert.Equal(2, await CountAsync(db, "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'simops_advisory_%'"));
        await AssertGuardedAsync(app, db);
    });

    [Fact]
    public Task T4_empty_tables_can_be_removed_and_installed_again() => OnDisposableAsync(async (app, db) =>
    {
        var down = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(down.Exit == 0, down.Output);
        await AssertRemovedAsync(db);
        var up = await Retention.UpdateAsync(db);
        Assert.True(up.Exit == 0, up.Output);
        await AssertGuardedAsync(app, db);
        await Retention.SeedAsync(db, "RECORDED", 1);
    });

    [Fact]
    public Task T5_stopping_between_the_two_migrations_leaves_sealed_reported_unavailable_tables_that_reapplying_restores() => OnDisposableAsync(async (app, db) =>
    {
        var down = await Retention.UpdateAsync(db, Retention.PlanTables);
        Assert.True(down.Exit == 0, down.Output);
        Assert.Equal(2, await CountAsync(db, PlanTableCount)); Assert.Equal(0, await CountAsync(db, GuardCount)); Assert.Equal(2, await CountAsync(db, SealCount));
        await Retention.AllowOrphansAsync(db);
        var refused = await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(db, Retention.RevisionSql("late", "DRAFT")));
        Assert.Equal(245, refused.Number); Assert.Contains(Seal, refused.Message);
        var problems = await ProblemsAsync(app);
        Assert.Contains(problems, p => p.EndsWith(StructuredIsolationInfrastructure.GuardMigrationSuffix, StringComparison.Ordinal));
        Assert.Contains(StructuredIsolationInfrastructure.GuardSealed, problems); Assert.Contains(StructuredIsolationInfrastructure.GuardMissing, problems);
        var check = await VerifyDeploymentAsync(app);
        Assert.Equal(1, check.Exit); Assert.Contains("[FAIL] Structured isolation plan retention guard:", check.Text); Assert.Contains(StructuredIsolationInfrastructure.GuardSealed, check.Text);
        var up = await Retention.UpdateAsync(db);
        Assert.True(up.Exit == 0, up.Output);
        await AssertGuardedAsync(app, db);
        await Retention.ExecAsync(db, Retention.RevisionSql("late", "DRAFT"));
    });

    [Fact]
    public Task T5_a_sealed_empty_installation_can_also_be_removed_completely() => OnDisposableAsync(async (_, db) =>
    {
        Assert.Equal(0, (await Retention.UpdateAsync(db, Retention.PlanTables)).Exit);
        var down = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(down.Exit == 0, down.Output);
        await AssertRemovedAsync(db); Assert.Equal(0, await CountAsync(db, SealCount));
    });

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public Task T6_dropping_either_table_directly_or_from_a_checkout_without_the_guard_migration_is_refused(bool populated) => OnDisposableAsync(async (app, db) =>
    {
        if (populated) await Retention.SeedAsync(db, "RECORDED", 1);
        var before = await Retention.ManifestAsync(db);
        // The first statement is what the older migration's Down runs first.
        Assert.Equal(51030, await RefusedAsync(db, "DROP TABLE [isolation_plan_points];"));
        // The revision table can only be reached once its referencing key is gone; the refusal takes the whole transaction, key removal included, back.
        Assert.Equal(51030, await RefusedAsync(db, "SET XACT_ABORT ON; BEGIN TRANSACTION; ALTER TABLE isolation_plan_points DROP CONSTRAINT FK_isolation_plan_points_isolation_plan_revisions_revision_id; DROP TABLE isolation_plan_revisions; COMMIT;"));
        Assert.Equal(before, await Retention.ManifestAsync(db));
        await AssertGuardedAsync(app, db);
    });

    [Fact]
    public Task T7_other_tables_can_still_be_dropped_including_by_the_reviewed_M2_rollback_script() => OnDisposableAsync(async (app, db) =>
    {
        await Retention.SeedAsync(db, "RECORDED", 2);
        var plans = (await Retention.ManifestAsync(db)).Split("## triggers")[1].Split("## revisions")[1];
        await Retention.ExecAsync(db, "CREATE TABLE unrelated_scratch(id int); DROP TABLE unrelated_scratch;");
        var script = Path.Combine(Retention.Repository(), "docs/ptw-audit/d3/68-simops-advisory-m2-durable-rollback.sql");
        var run = await Retention.SqlCmdAsync(db, script, "-b", "-I");
        Assert.True(run.Exit == 0, run.Output);
        Assert.Equal(0, await CountAsync(db, "SELECT COUNT(*) FROM sys.tables WHERE name LIKE 'simops_advisory_%'"));
        Assert.Equal(plans, (await Retention.ManifestAsync(db)).Split("## triggers")[1].Split("## revisions")[1]);
        await AssertGuardedAsync(app, db);
    });

    [Fact]
    public Task T8_a_writer_that_started_first_is_waited_for_and_its_row_refuses_the_rollback() => OnDisposableAsync(async (app, db) =>
    {
        await Retention.AllowOrphansAsync(db);
        await using var writer = await Retention.OpenAsync(db);
        var spid = await SpidAsync(writer);
        await using var tx = (SqlTransaction)await writer.BeginTransactionAsync();
        await Retention.ExecAsync(writer, Retention.RevisionSql("early", "DRAFT"), tx);
        var rollback = Retention.UpdateAsync(db, Retention.Simops);
        await Retention.BlockedByAsync(db, spid, rollback);
        await tx.CommitAsync();                                                       // the insert has now reported success
        var (exit, output) = await rollback;
        Assert.True(exit != 0, output); Assert.Contains("51030", output);
        Assert.Equal(1, await CountAsync(db, RowCount));
        await AssertGuardedAsync(app, db);
    });

    [Fact]
    public Task T8_a_writer_arriving_after_the_count_but_before_the_guard_removal_commits_cannot_succeed() => OnDisposableAsync(async (_, db) =>
    {
        await Retention.AllowOrphansAsync(db);
        // Holding the guard's history row stops the guard migration at its last statement: counted, sealed and unguarded, but not committed.
        await using var holder = await Retention.OpenAsync(db);
        var holderId = await SpidAsync(holder);
        await using var hold = (SqlTransaction)await holder.BeginTransactionAsync();
        await Retention.ExecAsync(holder, HoldHistory("IsolationPlanRetentionGuard"), hold);
        var rollback = Retention.UpdateAsync(db, Retention.Simops);
        var migrator = await Retention.BlockedByAsync(db, holderId, rollback);
        var write = Retention.ExecAsync(db, Retention.RevisionSql("during", "DRAFT"));
        await Retention.BlockedByAsync(db, migrator, write);
        await hold.RollbackAsync();
        var error = await Assert.ThrowsAsync<SqlException>(() => write);
        Assert.Contains(error.Number, new[] { 245, 208 });                             // sealed, or the table is already gone
        var (exit, output) = await rollback;
        Assert.True(exit == 0, output);
        await AssertRemovedAsync(db);
    });

    [Fact]
    public Task T8_a_writer_between_the_guard_removal_and_the_table_removal_cannot_succeed() => OnDisposableAsync(async (_, db) =>
    {
        await Retention.AllowOrphansAsync(db);
        await using var first = await Retention.OpenAsync(db);
        var firstId = await SpidAsync(first);
        await using var firstHold = (SqlTransaction)await first.BeginTransactionAsync();
        await Retention.ExecAsync(first, HoldHistory("IsolationPlanRetentionGuard"), firstHold);
        var rollback = Retention.UpdateAsync(db, Retention.Simops);
        var migrator = await Retention.BlockedByAsync(db, firstId, rollback);
        // A second session queues for the point table behind the guard migration, so it gets the table the moment that migration commits and before the next one drops it.
        await using var second = await Retention.OpenAsync(db);
        var secondId = await SpidAsync(second);
        await using var secondHold = (SqlTransaction)await second.BeginTransactionAsync();
        var queued = Retention.ExecAsync(second, "SELECT COUNT(*) FROM isolation_plan_points WITH (TABLOCK, HOLDLOCK)", secondHold);
        await Retention.BlockedByAsync(db, migrator, queued);
        await firstHold.RollbackAsync();
        await queued;
        await Retention.BlockedByAsync(db, secondId, rollback);
        // The window, observed: the guard migration has committed on its own, the guard is gone, the tables are still there.
        Assert.Equal(0, await Retention.ScalarAsync<int>(db, "SELECT COUNT(*) FROM __EFMigrationsHistory WITH (READCOMMITTEDLOCK) WHERE MigrationId LIKE '%IsolationPlanRetentionGuard'"));
        var revision = Retention.ExecAsync(db, Retention.RevisionSql("window", "DRAFT"));
        var revisionBlocked = !await CompletesOrBlocksAsync(db, revision);
        log.WriteLine("revision writer in the window was blocked: " + revisionBlocked);
        var supplied = await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(second,
            $"INSERT isolation_plan_points(id,revision_id,organization_id,sequence,label,energy_description,{Seal}) VALUES ('window','window','o',1,N'P',N'E',1)", secondHold));
        Assert.Equal(271, supplied.Number); Assert.Contains(Seal, supplied.Message);
        var point = await Assert.ThrowsAsync<SqlException>(() => Retention.ExecAsync(second,
            "INSERT isolation_plan_points(id,revision_id,organization_id,sequence,label,energy_description) VALUES ('window','window','o',1,N'P',N'E')", secondHold));
        Assert.Equal(245, point.Number); Assert.Contains(Seal, point.Message);
        try { await secondHold.RollbackAsync(); } catch (InvalidOperationException) { /* the failed insert already ended the transaction */ }
        await second.CloseAsync();
        var error = await Assert.ThrowsAsync<SqlException>(() => revision);
        Assert.Contains(error.Number, new[] { 245, 208 });
        var (exit, output) = await rollback;
        Assert.True(exit == 0, output);
        await AssertRemovedAsync(db);
    });

    [Fact]
    public Task T9_a_failed_guard_removal_leaves_the_guard_and_no_seal() => OnDisposableAsync(async (app, db) =>
    {
        // Fails at the very end of the guard migration's rollback, after the seal was added and the guard removed.
        await Retention.ExecAsync(db, "EXEC(N'CREATE TRIGGER TR_test_history ON __EFMigrationsHistory AFTER DELETE AS BEGIN ROLLBACK; THROW 51999, ''injected'', 1; END')");
        var before = await Retention.ManifestAsync(db);
        var (exit, output) = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(exit != 0, output); Assert.Contains("51999", output);
        Assert.Equal(before, await Retention.ManifestAsync(db));
        await Retention.ExecAsync(db, "DROP TRIGGER TR_test_history");
        await AssertGuardedAsync(app, db);
    });

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public Task T9_a_partly_executed_rollback_is_sealed_reported_and_recoverable(bool finishRemoving) => OnDisposableAsync(async (app, db) =>
    {
        // Something else still references the revision table, so the table migration's rollback fails after the guard migration's rollback has committed.
        await Retention.ExecAsync(db, "CREATE TABLE test_blocker(r char(36) REFERENCES isolation_plan_revisions(id))");
        var (exit, output) = await Retention.UpdateAsync(db, Retention.Simops);
        Assert.True(exit != 0, output);
        Assert.Equal(2, await CountAsync(db, PlanTableCount)); Assert.Equal(0, await CountAsync(db, GuardCount)); Assert.Equal(2, await CountAsync(db, SealCount));
        Assert.EndsWith("AddIsolationPlanRevisions", await Retention.ScalarAsync<string>(db, History));
        Assert.Contains(StructuredIsolationInfrastructure.GuardSealed, await ProblemsAsync(app));
        await Retention.ExecAsync(db, "DROP TABLE test_blocker");
        var recovery = await Retention.UpdateAsync(db, finishRemoving ? Retention.Simops : null);
        Assert.True(recovery.Exit == 0, recovery.Output);
        if (finishRemoving) await AssertRemovedAsync(db); else await AssertGuardedAsync(app, db);
    });

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public Task T9_the_generated_rollback_script_keeps_plan_data_with_or_without_stop_on_error(bool stopOnError) => OnDisposableAsync(async (app, db) =>
    {
        await Retention.SeedAsync(db, "RECORDED", 2);
        var folder = Directory.CreateTempSubdirectory("sp-retention-").FullName;
        var script = await Retention.ScriptAsync(db, folder, AddGuardId(), Retention.Simops);
        var before = await Retention.ManifestAsync(db);
        var run = await Retention.SqlCmdAsync(db, script, stopOnError ? ["-b", "-I"] : ["-I"]);
        log.WriteLine(await File.ReadAllTextAsync(script)); log.WriteLine($"stop on error {stopOnError}: exit {run.Exit}\n{run.Output}");
        Assert.Contains("51030", run.Output);
        if (stopOnError) { Assert.NotEqual(0, run.Exit); Assert.Equal(before, await Retention.ManifestAsync(db)); }
        var history = await Retention.ScalarAsync<string>(db, History);
        log.WriteLine("history afterwards: " + history);
        Assert.Equal(2, await CountAsync(db, PlanTableCount)); Assert.Equal(3, await CountAsync(db, RowCount));
        Assert.Equal(1, await CountAsync(db, GuardCount)); Assert.Equal(0, await CountAsync(db, SealCount));
        Assert.Contains("AddIsolationPlanRevisions", history);
        var up = await Retention.UpdateAsync(db);
        Assert.True(up.Exit == 0, up.Output);
        await AssertGuardedAsync(app, db); Assert.Equal(3, await CountAsync(db, RowCount));
        Directory.Delete(folder, true);
    });

    [Fact]
    public Task T9_the_generated_rollback_script_removes_empty_tables() => OnDisposableAsync(async (_, db) =>
    {
        var folder = Directory.CreateTempSubdirectory("sp-retention-").FullName;
        var script = await Retention.ScriptAsync(db, folder, AddGuardId(), Retention.Simops);
        var run = await Retention.SqlCmdAsync(db, script, "-b", "-I");
        Assert.True(run.Exit == 0, run.Output);
        await AssertRemovedAsync(db);
        Directory.Delete(folder, true);
    });

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public Task T10_the_idempotent_forward_script_installs_a_verified_guard_through_sqlcmd_which_needs_quoted_identifiers(bool quotedIdentifiers) => OnDisposableAsync(async (app, db) =>
    {
        Assert.Equal(0, (await Retention.UpdateAsync(db, Retention.Simops)).Exit);
        var folder = Directory.CreateTempSubdirectory("sp-retention-").FullName;
        var script = await Retention.ScriptAsync(db, folder, "--idempotent");
        string[] options = quotedIdentifiers ? ["-b", "-I"] : ["-b"];
        var run = await Retention.SqlCmdAsync(db, script, options);
        log.WriteLine($"-I {quotedIdentifiers}: exit {run.Exit}\n{run.Output}");
        if (!quotedIdentifiers)
        {
            // sqlcmd leaves QUOTED_IDENTIFIER off unless -I is given, and the plan tables' migration cannot create its filtered indexes that way. It stops cleanly: nothing of it, or of the guard, is installed.
            Assert.NotEqual(0, run.Exit); Assert.Contains("Msg 1934", run.Output);
            Assert.Equal(0, await CountAsync(db, PlanTableCount)); Assert.Equal(0, await CountAsync(db, GuardCount)); Assert.Equal("", await Retention.ScalarAsync<string>(db, History));
            Directory.Delete(folder, true);
            return;
        }
        Assert.True(run.Exit == 0, run.Output);
        await AssertGuardedAsync(app, db);
        var again = await Retention.SqlCmdAsync(db, script, options);
        Assert.True(again.Exit == 0, again.Output);
        await AssertGuardedAsync(app, db);
        Assert.Equal(51030, await RefusedAsync(db, "DROP TABLE isolation_plan_points"));
        Directory.Delete(folder, true);
    });

    [Fact]
    public Task T11_a_missing_disabled_altered_sealed_or_unreadable_guard_is_never_healthy() => OnDisposableAsync(async (app, db) =>
    {
        async Task Unhealthy(string expected)
        {
            var problems = await ProblemsAsync(app);
            Assert.Contains(expected, problems);
            using var scope = app.Services.CreateScope();
            var status = await scope.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().StatusAsync(default);
            Assert.False(status.Available); Assert.Equal(StructuredIsolationInfrastructure.SchemaMissing, status.Reason);
            var check = await VerifyDeploymentAsync(app);
            Assert.Equal(1, check.Exit); Assert.Contains(expected, check.Text);
        }
        async Task Reinstall()
        {
            await Retention.ExecAsync(db, $"IF EXISTS (SELECT 1 FROM sys.triggers WHERE parent_class=0 AND name='{Guard}') DROP TRIGGER {Guard} ON DATABASE");
            await Retention.ExecAsync(db, "SET QUOTED_IDENTIFIER ON; EXEC(N'" + AddIsolationPlanRetentionGuard.GuardDefinition.Replace("'", "''") + "')");
            await AssertGuardedAsync(app, db);
        }
        await Retention.ExecAsync(db, $"DISABLE TRIGGER {Guard} ON DATABASE"); await Unhealthy(StructuredIsolationInfrastructure.GuardDisabled);
        await Retention.ExecAsync(db, $"ENABLE TRIGGER {Guard} ON DATABASE"); await AssertGuardedAsync(app, db);
        // Same name and event, weaker text.
        await Retention.ExecAsync(db, $"EXEC(N'ALTER TRIGGER {Guard} ON DATABASE FOR DROP_TABLE AS BEGIN SET NOCOUNT ON; END')"); await Unhealthy(StructuredIsolationInfrastructure.GuardAltered);
        await Reinstall();
        // Same text, another event as well.
        await Retention.ExecAsync(db, "SET QUOTED_IDENTIFIER ON; EXEC(N'" + AddIsolationPlanRetentionGuard.GuardDefinition.Replace("CREATE TRIGGER", "ALTER TRIGGER").Replace("FOR DROP_TABLE", "FOR DROP_TABLE, DROP_VIEW").Replace("'", "''") + "')");
        await Unhealthy(StructuredIsolationInfrastructure.GuardAltered);
        await Reinstall();
        await Retention.ExecAsync(db, $"DROP TRIGGER {Guard} ON DATABASE"); await Unhealthy(StructuredIsolationInfrastructure.GuardMissing);
        await Reinstall();
        await Retention.ExecAsync(db, $"ALTER TABLE isolation_plan_points ADD {Seal} int NULL"); await Unhealthy(StructuredIsolationInfrastructure.GuardSealed);
        await Retention.ExecAsync(db, $"ALTER TABLE isolation_plan_points DROP COLUMN {Seal}"); await AssertGuardedAsync(app, db);
        // A correct guard without its history row is not accepted either.
        await Retention.ExecAsync(db, "DELETE FROM __EFMigrationsHistory WHERE MigrationId LIKE '%IsolationPlanRetentionGuard'");
        Assert.Contains(await ProblemsAsync(app), p => p.EndsWith(StructuredIsolationInfrastructure.GuardMigrationSuffix, StringComparison.Ordinal));
    });

    /// <summary>What a login without the right to see the trigger or its text gets. Exercised on the verdict itself: producing such a session would need a user or a grant on the SQL instance,
    /// which this slice is not authorized to make.</summary>
    [Fact]
    public void T11_whatever_cannot_be_seen_is_unverifiable_never_healthy()
    {
        var good = new GuardRow(false, AddIsolationPlanRetentionGuard.GuardDefinition, true, 1, 1);
        Assert.Empty(StructuredIsolationInfrastructure.Assess(true, 0, good));
        Assert.Empty(StructuredIsolationInfrastructure.Assess(true, 0, good with { Definition = "  " + AddIsolationPlanRetentionGuard.GuardDefinition.ReplaceLineEndings("\n").Replace("\n", "\r\n\r\n") }));
        Assert.Equal([StructuredIsolationInfrastructure.GuardUnverifiable], StructuredIsolationInfrastructure.Assess(false, 0, null));
        Assert.Equal([StructuredIsolationInfrastructure.GuardUnverifiable], StructuredIsolationInfrastructure.Assess(true, 0, good with { Definition = null }));
        Assert.Equal([StructuredIsolationInfrastructure.GuardMissing], StructuredIsolationInfrastructure.Assess(true, 0, null));
        foreach (var altered in new[] { good with { Definition = good.Definition!.Replace("ROLLBACK;", "-- ROLLBACK;") }, good with { Definition = good.Definition!.Replace("isolation_plan_points", "other") }, good with { QuotedIdentifier = false }, good with { Events = 2 }, good with { DropTableEvents = 0 } })
            Assert.Contains(StructuredIsolationInfrastructure.GuardAltered, StructuredIsolationInfrastructure.Assess(true, 0, altered));
    }

    [Fact]
    public Task T13_what_the_guard_and_seal_do_not_stop_is_shown_not_claimed() => OnDisposableAsync(async (_, db) =>
    {
        // Why the seal is not a trigger or a foreign key: a default bulk load skips both.
        await Retention.ExecAsync(db, "CREATE TABLE bulk_probe(id int NOT NULL)");
        await Retention.ExecAsync(db, "EXEC(N'CREATE TRIGGER TR_bulk_probe ON bulk_probe AFTER INSERT AS BEGIN ROLLBACK; THROW 51999, ''sealed'', 1; END')");
        Assert.Equal(51999, await RefusedAsync(db, "INSERT bulk_probe VALUES (1)"));
        using (var rows = new System.Data.DataTable())
        {
            rows.Columns.Add("id", typeof(int)); rows.Rows.Add(2);
            await using var connection = await Retention.OpenAsync(db);
            using var bulk = new SqlBulkCopy(connection) { DestinationTableName = "bulk_probe" };
            await bulk.WriteToServerAsync(rows);
        }
        Assert.Equal(1, await CountAsync(db, "SELECT COUNT(*) FROM bulk_probe"));
        // Row removal is not guarded.
        await Retention.SeedAsync(db, "RECORDED", 2);
        await Retention.ExecAsync(db, "TRUNCATE TABLE isolation_plan_points; DELETE FROM isolation_plan_revisions");
        Assert.Equal(0, await CountAsync(db, RowCount));
        // Renaming a table first defeats the name check; disabling the guard defeats it outright.
        await Retention.ExecAsync(db, "EXEC sp_rename 'isolation_plan_points', 'moved_points'");
        await Retention.ExecAsync(db, "DROP TABLE moved_points");
        await Retention.ExecAsync(db, $"DISABLE TRIGGER {Guard} ON DATABASE; DROP TABLE isolation_plan_revisions");
        Assert.Equal(0, await CountAsync(db, PlanTableCount));
    });

    [Fact]
    public Task T13_a_bulk_load_cannot_fill_a_sealed_table_by_default() => OnDisposableAsync(async (_, db) =>
    {
        Assert.Equal(0, (await Retention.UpdateAsync(db, Retention.PlanTables)).Exit);
        using var rows = new System.Data.DataTable();
        foreach (var column in new[] { "id", "revision_id", "organization_id", "label", "energy_description" }) rows.Columns.Add(column, typeof(string));
        rows.Columns.Add("sequence", typeof(int));
        rows.Rows.Add("bulk", "none", "o", "P", "E", 1);
        await using var connection = await Retention.OpenAsync(db);
        using var bulk = new SqlBulkCopy(connection) { DestinationTableName = "isolation_plan_points" };
        foreach (System.Data.DataColumn column in rows.Columns) bulk.ColumnMappings.Add(column.ColumnName, column.ColumnName);
        await Assert.ThrowsAnyAsync<Exception>(() => bulk.WriteToServerAsync(rows));
        Assert.Equal(0, await CountAsync(db, RowCount));
    });

    private static string AddGuardId() => "20261204162114_AddIsolationPlanRetentionGuard";
    private static string HoldHistory(string name) => $"DECLARE @id nvarchar(150) = (SELECT MigrationId FROM __EFMigrationsHistory WHERE MigrationId LIKE '%{name}'); SELECT MigrationId FROM __EFMigrationsHistory WITH (UPDLOCK, ROWLOCK, HOLDLOCK) WHERE MigrationId = @id";
    private static async Task<int> SpidAsync(SqlConnection connection) { await using var command = new SqlCommand("SELECT CAST(@@SPID AS int)", connection); return (int)(await command.ExecuteScalarAsync())!; }

    /// <summary>True when the writer ended; false once SQL Server reports two blocked requests in this database (the rollback and the writer).</summary>
    private static async Task<bool> CompletesOrBlocksAsync(string db, Task task)
    {
        var database = new SqlConnectionStringBuilder(db).InitialCatalog;
        var watch = System.Diagnostics.Stopwatch.StartNew();
        while (watch.Elapsed < TimeSpan.FromMinutes(1))
        {
            if (task.IsCompleted) return true;
            if (await Retention.ScalarAsync<int>(db, $"SELECT COUNT(*) FROM sys.dm_exec_requests WHERE blocking_session_id<>0 AND database_id=DB_ID(N'{database}')") >= 2) return false;
            await Task.Delay(50);
        }
        throw new TimeoutException("the writer neither finished nor was observed blocked");
    }
}
