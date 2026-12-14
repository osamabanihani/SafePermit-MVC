using System.Net;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Install;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// Slice S (document 77): the installer against disposable databases only, through sqlcmd as an operator would run it. Every identity here is the integrated login that creates and drops
/// these databases; nothing about a restricted installer or service principal is shown.
/// </summary>
[Collection("disposable-database")]
public sealed class InstallDatabaseTests : IDisposable
{
    private readonly InstallBench _bench = InstallBench.Create();
    public void Dispose() => _bench.Dispose();

    private static void AssertInstalled(Receipt receipt)
    {
        Assert.True(receipt.Status == Installer.Installed, receipt.Status + Environment.NewLine + string.Join(Environment.NewLine, receipt.Problems));
        Assert.Equal(0, receipt.SqlcmdExit); Assert.Equal(Artifact.Chain, receipt.HistoryAfter);
        Assert.StartsWith("NOT VERIFIED", receipt.RuntimeVerification); Assert.StartsWith("Not activated", receipt.Activation);
    }

    private static async Task AssertNoFeatureRowsAsync(InstallDatabase db) => Assert.Equal(0, await db.CountAsync(
        "SELECT (SELECT COUNT(*) FROM isolation_plan_revisions)+(SELECT COUNT(*) FROM isolation_plan_points)+(SELECT COUNT(*) FROM simops_advisory_notices)+(SELECT COUNT(*) FROM simops_advisory_scope_state)"));

    [Fact]
    public async Task The_pinned_schemas_are_the_ones_the_migrations_create()
    {
        await using var db = await InstallDatabase.CreateAsync();
        Assert.True((await db.AssessAsync()).Ok);
        for (var position = 6; position <= 11; position++)
        {
            await db.MigrateAsync(position);
            var state = await db.AssessAsync();
            Assert.True(state.Ok, position + ": " + string.Join("; ", state.Problems));
        }
        for (var position = 10; position >= 9; position--)   // after an empty rollback: #10 with the corrected seal, then #9
        {
            await db.MigrateAsync(position);
            var state = await db.AssessAsync();
            Assert.True(state.Ok, position + " again: " + string.Join("; ", state.Problems));
            Assert.Equal(position == 10 ? StartKind.CorrectedSealTen : StartKind.Upgrade, state.Kind);
        }
    }

    [Fact]
    public async Task An_empty_database_is_installed_verified_and_a_rerun_changes_nothing()
    {
        await using var db = await InstallDatabase.CreateAsync();
        var evidence = _bench.NewFolder();
        var receipt = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db), evidence: evidence);
        AssertInstalled(receipt); await AssertNoFeatureRowsAsync(db);
        foreach (var name in new[] { "receipt.json", "executed.sql", "sqlcmd.log", "facts-before.json", "data-before.json" }) Assert.True(File.Exists(Path.Combine(evidence, name)), name);
        var (ok, problems, _) = await Installer.VerifyAsync(db.Target, _bench.App, "Production");
        Assert.True(ok, string.Join("; ", problems));

        var manifest = await Retention.ManifestAsync(db.Connection);
        var again = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db));
        Assert.Equal(Installer.Verified, again.Status); Assert.Null(again.SqlcmdExit);                                                   // nothing is executed on an installed database
        var (exit, output) = await Retention.SqlCmdAsync(db.Connection, Path.Combine(evidence, "executed.sql"), "-b", "-I", "-X", "-x");  // and the script itself is repeatable
        Assert.True(exit == 0, output);
        Assert.Equal(manifest, await Retention.ManifestAsync(db.Connection));
        Assert.Equal("EVIDENCE_NOT_EMPTY", (await Assert.ThrowsAsync<RefusedException>(async () => await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db), evidence: evidence))).Code);
    }

    [Theory]
    [InlineData(6)]
    [InlineData(7)]
    [InlineData(8)]
    [InlineData(9)]
    public async Task An_upgrade_keeps_every_existing_row_and_adds_only_what_the_named_migrations_add(int position)
    {
        await using var db = await InstallDatabase.CreateAsync(position);
        await db.SeedLegacyAsync();
        if (position >= 9)
            await db.ExecAsync("INSERT permissions(id,[key],description,created_at) VALUES (CONVERT(char(36),NEWID()),N'test.kept',N'kept',SYSUTCDATETIME())");
        var before = await TargetReader.DataAsync(db.Target);

        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));

        await AssertNoFeatureRowsAsync(db);
        var after = await TargetReader.DataAsync(db.Target, before);
        foreach (var (table, data) in before.Where(t => t.Key != "dbo.permissions" && t.Key != "dbo.organization_lifecycle_settings")) Assert.Equal(data.Rows, after[table].Rows);
        // S5 gives each organisation that exists when it is applied a LEGACY row; applied earlier, on an empty table, it gave none.
        Assert.Equal(position < 8 ? 2 : 0, await db.CountAsync("SELECT COUNT(*) FROM organization_lifecycle_settings WHERE lifecycle_model=N'LEGACY'"));
        Assert.Equal(position >= 9 ? 1 : 0, await db.CountAsync("SELECT COUNT(*) FROM permissions WHERE [key]=N'test.kept'"));
    }

    [Fact]
    public async Task A_changed_existing_row_is_reported_as_a_failure_although_sqlcmd_succeeded()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        var receipt = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db), () => db.ExecAsync("UPDATE TOP (1) organizations SET display_name=N'changed'"));
        Assert.Equal(Installer.Failed, receipt.Status); Assert.Equal(0, receipt.SqlcmdExit);
        Assert.Contains(receipt.Problems, p => p.StartsWith("DATA:") && p.Contains("organizations"));
    }

    [Fact]
    public async Task A_wrong_target_is_refused_and_nothing_changes()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await using var other = await InstallDatabase.CreateAsync(6);
        var approval = await _bench.ApprovalAsync(db);
        Assert.Equal("APPROVAL_MISMATCH", await _bench.RefusalAsync(other, approval));                                       // an approval of another database
        Assert.Equal("APPROVAL_MISMATCH", await _bench.RefusalAsync(db, approval with { ServerName = "ANOTHER" }));
        Assert.Equal("APPROVAL_MISMATCH", await _bench.RefusalAsync(db, approval with { DatabaseCreated = "2020-01-01T00:00:00" }));   // same name, another database
        Assert.Equal("NOT_CONFIRMED", (await Assert.ThrowsAsync<RefusedException>(() => Installer.ApplyAsync(db.Target, _bench.Write(approval), _bench.Folder, _bench.App, _bench.NewFolder(), other.Name))).Code);
        var absent = new InstallDatabase();                                                                                  // a name that was never created
        Assert.Equal("CONNECT_FAILED", (await Assert.ThrowsAsync<RefusedException>(() => TargetReader.ReadAsync(absent.Target))).Code);
        Assert.Equal(Artifact.Chain.Take(6), await db.HistoryAsync()); Assert.Equal(Artifact.Chain.Take(6), await other.HistoryAsync());
    }

    [Fact]
    public async Task An_incompatible_or_ambiguous_database_is_refused_and_left_as_it_is()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        var approval = await _bench.ApprovalAsync(db);
        async Task Refused(string code, string change, string undo)
        {
            await db.ExecAsync(change);
            var manifest = await Retention.ManifestAsync(db.Connection);
            var observed = await _bench.ApprovalAsync(db);
            Assert.Equal(code, await _bench.RefusalAsync(db, observed));
            Assert.Equal(manifest, await Retention.ManifestAsync(db.Connection));
            await db.ExecAsync(undo);
        }
        const string Insert = "INSERT __EFMigrationsHistory(MigrationId,ProductVersion) VALUES ";
        await Refused("UNSUPPORTED_HISTORY", Insert + "(N'20270101000000_Unknown',N'10.0.14')", "DELETE __EFMigrationsHistory WHERE MigrationId=N'20270101000000_Unknown'");
        await Refused("UNSUPPORTED_HISTORY", Insert + $"(N'{Artifact.Chain[8]}',N'10.0.14')", $"DELETE __EFMigrationsHistory WHERE MigrationId=N'{Artifact.Chain[8]}'");   // a gap
        await Refused("UNSUPPORTED_HISTORY", $"DELETE __EFMigrationsHistory WHERE MigrationId=N'{Artifact.Chain[2]}'", Insert + $"(N'{Artifact.Chain[2]}',N'10.0.14')");
        await Refused("SCHEMA_MISMATCH", "ALTER TABLE organizations ADD stray int NULL", "ALTER TABLE organizations DROP COLUMN stray");
        await Refused("SCHEMA_MISMATCH", "CREATE TABLE isolation_plan_points(id int)", "DROP TABLE isolation_plan_points");                 // plan objects without their history
        await Refused("UNEXPECTED_DATABASE_TRIGGER", "EXEC(N'CREATE TRIGGER stray ON DATABASE FOR CREATE_VIEW AS PRINT 1')", "DROP TRIGGER stray ON DATABASE");
        await using (var session = await Retention.OpenAsync(db.Connection)) Assert.Equal("OTHER_SESSIONS", await _bench.RefusalAsync(db, approval, settle: false));
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));                                                        // the same database, once restored

        await using var stranger = await InstallDatabase.CreateAsync();
        await stranger.ExecAsync("CREATE TABLE something(id int)");
        Assert.Equal("OBJECTS_WITHOUT_HISTORY", await _bench.RefusalAsync(stranger, await _bench.ApprovalAsync(stranger)));
        await using var early = await InstallDatabase.CreateAsync(5);
        Assert.Equal("UNSUPPORTED_HISTORY", await _bench.RefusalAsync(early, await _bench.ApprovalAsync(early) with { MigrationsToApply = [] }));
    }

    [Fact]
    public async Task An_altered_or_foreign_artifact_is_refused_and_nothing_changes()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        var approval = await _bench.ApprovalAsync(db);

        string Copy(Func<byte[], byte[]> script, Func<Manifest, Manifest> manifest)
        {
            var folder = _bench.NewFolder("altered"); Directory.CreateDirectory(folder);
            File.WriteAllBytes(Path.Combine(folder, _bench.Manifest.ScriptFile), script(File.ReadAllBytes(Path.Combine(_bench.Folder, _bench.Manifest.ScriptFile))));
            Json.WriteNew(Path.Combine(folder, "manifest.json"), manifest(_bench.Manifest));
            return folder;
        }
        byte[] Added(byte[] bytes) => [.. bytes, .. "\nDROP TABLE users;\nGO\n"u8.ToArray()];
        Assert.Equal("SCRIPT_HASH", await _bench.RefusalAsync(db, approval, artifact: Copy(Added, m => m)));
        // Even an approval and a manifest that both carry the altered file's hash do not make it the script of this build.
        var altered = Copy(Added, m => m);
        var hash = Artifact.FileSha256(Path.Combine(altered, _bench.Manifest.ScriptFile));
        var forged = Copy(Added, m => m with { ScriptSha256 = hash });
        Assert.Equal("SCRIPT_CONTENT", await _bench.RefusalAsync(db, approval with { ScriptSha256 = hash }, artifact: forged));
        var oldCommit = "3b5f3e0bb8e0867094ca0aedd78a552f2708f12f";
        Assert.Equal("COMMIT_MISMATCH", await _bench.RefusalAsync(db, approval with { Commit = oldCommit }, artifact: Copy(b => b, m => m with { Commit = oldCommit })));
        Assert.Equal("APPLICATION_BUILD", await _bench.RefusalAsync(db, approval with { DataAssemblySha256 = new string('0', 64) }));

        var dll = Path.Combine(_bench.App, "SafePermit.Data.dll"); var original = await File.ReadAllBytesAsync(dll);
        await File.WriteAllBytesAsync(dll, [.. original, 0]);                                                               // another build in the application folder
        try
        {
            Assert.Equal("APPLICATION_BUILD", await _bench.RefusalAsync(db, approval));
            Assert.Equal("APPLICATION_BUILD", Assert.Throws<RefusedException>(() => Artifact.Create(_bench.App, _bench.NewFolder("made"), (Artifact.BuildCommit(), []))).Code);
        }
        finally { await File.WriteAllBytesAsync(dll, original); }

        Assert.Equal("SOURCE_NOT_CLEAN", Assert.Throws<RefusedException>(() => Artifact.Create(_bench.App, _bench.NewFolder("made"), (Artifact.BuildCommit(), [" M src/x.cs"]))).Code);
        Assert.Equal("BUILD_COMMIT", Assert.Throws<RefusedException>(() => Artifact.Create(_bench.App, _bench.NewFolder("made"), (oldCommit, []))).Code);
        Assert.Equal(Artifact.Chain.Take(6), await db.HistoryAsync());
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("false", null)]
    [InlineData("false", "true")]
    [InlineData("true", "false")]
    public async Task Nothing_is_installed_unless_both_switches_are_explicitly_off(string? structured, string? durable)
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        _bench.Switches(structured, durable);
        Assert.Equal("SWITCH_NOT_DISABLED", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db)));
        Assert.Equal(Artifact.Chain.Take(6), await db.HistoryAsync());
    }

    /// <summary>A conflict is created in the disposable database after the checks have passed, so that one chosen migration fails. The test then removes its own object and installs again.</summary>
    [Theory]
    [InlineData(7, "CREATE TABLE ptw_policy_documents(x int)", "DROP TABLE ptw_policy_documents")]
    [InlineData(8, "CREATE TABLE organization_lifecycle_settings(x int)", "DROP TABLE organization_lifecycle_settings")]
    [InlineData(9, "CREATE TABLE simops_advisory_scope_state(x int)", "DROP TABLE simops_advisory_scope_state")]
    [InlineData(10, "CREATE TABLE isolation_plan_points(x int)", "DROP TABLE isolation_plan_points")]
    // Stands in for an installer without the trigger permission: migration #11 cannot create its guard.
    [InlineData(11, "EXEC(N'CREATE TRIGGER blocker ON DATABASE FOR CREATE_TRIGGER AS IF EVENTDATA().value(''(/EVENT_INSTANCE/ObjectName)[1]'',''nvarchar(128)'')=N''TR_isolation_plan_retention'' ROLLBACK')", "DROP TRIGGER blocker ON DATABASE")]
    public async Task A_partly_executed_installation_is_reported_stays_where_it_stopped_and_can_be_completed(int failing, string conflict, string remove)
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        var receipt = await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db), () => db.ExecAsync(conflict));
        Assert.Equal(Installer.Failed, receipt.Status); Assert.NotEqual(0, receipt.SqlcmdExit);
        Assert.Equal(Artifact.Chain.Take(failing - 1), receipt.HistoryAfter);                       // earlier migrations stay, nothing of the failed one is recorded, nothing is rolled back
        await db.ExecAsync(remove);
        var state = await db.AssessAsync();
        Assert.True(state.Ok, string.Join("; ", state.Problems));                                   // no part of the failed migration remains

        if (failing == 7) { AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db))); return; }
        if (failing == 11)
        {
            Assert.Equal(StartKind.UnsealedTen, state.Kind);
            Assert.Equal("RECOVERY_NOT_APPROVED", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db)));
            AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db, Preflight.RecoveryUnsealed)));
        }
        else AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));
        await AssertNoFeatureRowsAsync(db);
        Assert.Equal(2, await db.CountAsync("SELECT COUNT(*) FROM organizations"));
    }

    [Fact]
    public async Task An_interrupted_rollback_with_the_corrected_seal_is_resumed_only_when_the_approval_says_so()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        await db.ExecAsync("CREATE TABLE blocker(id char(36) NOT NULL REFERENCES isolation_plan_revisions(id))");
        var (exit, output) = await Retention.UpdateAsync(db.Connection, Retention.Simops);          // the operator's rollback stops between the two migrations
        Assert.True(exit != 0, output);
        await db.ExecAsync("DROP TABLE blocker");
        Assert.Equal(Artifact.Chain.Take(10), await db.HistoryAsync());
        Assert.Equal("RECOVERY_NOT_APPROVED", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db)));
        Assert.Equal("RECOVERY_NOT_APPROVED", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db, Preflight.RecoveryUnsealed)));
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db, Preflight.RecoveryCorrectedSeal)));
        Assert.Equal(0, await db.CountAsync("SELECT COUNT(*) FROM sys.columns WHERE name='sealed_by_rollback'"));
    }

    [Fact]
    public async Task The_uncorrected_seal_and_plan_rows_without_a_guard_are_refused_and_not_repaired()
    {
        await using var db = await InstallDatabase.CreateAsync(10);
        // The statement migration #11 of commit 3b5f3e0 used.
        await db.ExecAsync("ALTER TABLE isolation_plan_revisions ADD sealed_by_rollback int NOT NULL; ALTER TABLE isolation_plan_points ADD sealed_by_rollback int NOT NULL;");
        foreach (var recovery in new[] { null, Preflight.RecoveryCorrectedSeal, Preflight.RecoveryUnsealed })
            Assert.Equal("UNRECOGNIZED_SEAL", await _bench.RefusalAsync(db, await _bench.ApprovalAsync(db, recovery) with { MigrationsToApply = [Artifact.Head] }));
        Assert.Equal(2, await db.CountAsync("SELECT COUNT(*) FROM sys.columns c WHERE c.name='sealed_by_rollback' AND c.is_computed=0"));
        Assert.Equal(Artifact.Chain.Take(10), await db.HistoryAsync());

        await using var unguarded = await InstallDatabase.CreateAsync(10);
        await Retention.SeedAsync(unguarded.Connection, "DRAFT");
        await unguarded.ExecAsync(string.Concat(new[] { "organizations_organization_id", "permit_isolations_isolation_id", "permits_permit_id", "users_created_by_id", "users_recorded_by_id" }
            .Select(k => $"ALTER TABLE isolation_plan_revisions CHECK CONSTRAINT FK_isolation_plan_revisions_{k};")));
        var facts = await TargetReader.ReadAsync(unguarded.Target);
        Assert.Equal(1, facts.PlanRows);
        var code = await _bench.RefusalAsync(unguarded, await _bench.ApprovalAsync(unguarded, Preflight.RecoveryUnsealed));
        Assert.Contains(code, new[] { "SCHEMA_MISMATCH", "PLAN_ROWS_AT_10" });          // the seed left its constraints untrusted; either way nothing runs
        Assert.Contains(Preflight.ForApply(facts, await _bench.ApprovalAsync(unguarded, Preflight.RecoveryUnsealed), unguarded.Target).Problems, p => p.Code == "PLAN_ROWS_AT_10");
        Assert.Equal(1, await unguarded.CountAsync("SELECT COUNT(*) FROM isolation_plan_revisions"));
    }

    [Fact]
    public async Task After_installation_from_the_legacy_release_the_application_runs_switched_off_and_writes_no_feature_rows()
    {
        await using var db = await InstallDatabase.CreateAsync(6);
        await db.SeedLegacyAsync();
        AssertInstalled(await _bench.ApplyAsync(db, await _bench.ApprovalAsync(db)));

        using var unused = new AppFixture();                                   // its own database is never created; only the derived host below is started
        using var host = unused.WithWebHostBuilder(b =>
        {
            b.UseSetting("ConnectionStrings:SafePermit", db.Connection);
            b.UseSetting(StructuredIsolationOptions.SettingName, "false");
            b.UseSetting(Installer.DurableSwitch, "false");
        });
        using (var scope = host.Services.CreateScope())
        {
            var services = scope.ServiceProvider;
            await services.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
            var users = services.GetRequiredService<Microsoft.AspNetCore.Identity.UserManager<User>>();
            var context = services.GetRequiredService<SafePermitDbContext>();
            var user = new User { UserName = "officer@install.test", Email = "officer@install.test", FullName = "Officer", Status = "ACTIVE", MustChangePassword = false, LockoutEnabled = true, EmailConfirmed = true };
            Assert.True((await users.CreateAsync(user, AppFixture.StrongPassword)).Succeeded);
            context.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = (await context.Roles.SingleAsync(r => r.Key == RoleKeys.SafetyOfficer)).Id });
            await context.SaveChangesAsync();
        }
        using var client = host.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, BaseAddress = new Uri("https://localhost") });
        await client.LoginAsync("officer@install.test");
        var list = await client.GetAsync("/api/safety/isolations");
        Assert.True(list.StatusCode == HttpStatusCode.OK, list.StatusCode + " " + await list.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/permits")).StatusCode);
        await AssertNoFeatureRowsAsync(db);
        SqlConnection.ClearAllPools();
    }

    [Fact]
    public async Task The_runtime_check_reports_separate_blocks_and_never_succeeds_under_the_installer_identity()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        var facts = await TargetReader.ReadAsync(db.Target);
        Assert.NotNull(facts.LoginSid);
        var claim = new ReceiptClaim(facts.Login, facts.LoginSid, "hash");
        var same = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, claim, RuntimeVerification.RecordOnly, null, _bench.App, "Production");
        Assert.Equal(RuntimeVerification.NotSeparate, same.Status); Assert.Equal(RuntimeVerification.Failed, same.Category);
        Assert.Equal(["OBSERVED", "SAME", "PASS"], same.Blocks.Take(3).Select(b => b.State));
        Assert.Contains(Installer.GuardLine, same.DeploymentCheck);
        Assert.Contains(RuntimeVerification.ConfigNotAttested, same.AlsoOpen);
        Assert.DoesNotContain("Integrated Security", same.DeploymentCheck + string.Join(" ", same.Blocks.SelectMany(b => b.Notes)));
        // A different name in the receipt does not change who this tool is: the SID of the connection is the SID of the tool, so the result is still SAME.
        var renamed = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, new("another-name", null, "hash"), RuntimeVerification.RecordOnly, null, _bench.App, "Production");
        Assert.Equal(RuntimeVerification.NotSeparate, renamed.Status);
        await db.ExecAsync("DISABLE TRIGGER TR_isolation_plan_retention ON DATABASE");
        var disabled = await Installer.VerifyRuntimeAsync(db.Target, db.Connection, new("another-name", null, "hash"), RuntimeVerification.RecordOnly, null, _bench.App, "Production");
        Assert.Equal("FAIL", disabled.Blocks.Single(b => b.Id == "C").State); Assert.Equal(RuntimeVerification.Failed, disabled.Category);
        Assert.False((await Installer.VerifyAsync(db.Target, _bench.App, "Production")).Ok);
        var elsewhere = new InstallDatabase();
        Assert.Equal("RUNTIME_TARGET", (await Assert.ThrowsAsync<RefusedException>(() => Installer.VerifyRuntimeAsync(db.Target, elsewhere.Connection, claim, null, null, _bench.App, "Production"))).Code);
    }

    [Fact]
    public async Task The_command_line_installs_verifies_and_reports_through_its_exit_codes()
    {
        await using var db = await InstallDatabase.CreateAsync();
        var approval = _bench.Write(await _bench.ApprovalAsync(db)); var evidence = _bench.NewFolder(); var snapshot = _bench.NewFolder("snapshot") + ".json";
        async Task<string> Run(int expected, params string[] arguments)
        {
            var output = new StringWriter(); var error = new StringWriter();
            var exit = await InstallCli.RunAsync([arguments[0], "--server", db.Target.Server, "--database", db.Name, .. arguments.Skip(1), "--trust-server-certificate"], output, error);
            Assert.True(exit == expected, arguments[0] + " exited " + exit + Environment.NewLine + output + error);
            return output.ToString() + error;
        }
        await db.SettleAsync();
        Assert.Contains("\"Empty\"", await Run(0, "inspect"));
        Assert.Contains(Installer.Installed, await Run(0, "apply", "--approval", approval, "--artifact", _bench.Folder, "--app", _bench.App, "--evidence", evidence, "--confirm", db.Name));
        Assert.Contains("APPROVAL_MISMATCH", await Run(2, "apply", "--approval", approval, "--artifact", _bench.Folder, "--app", _bench.App, "--evidence", _bench.NewFolder(), "--confirm", db.Name));   // the approval is of the empty database
        await Run(0, "verify", "--app", _bench.App, "--app-environment", "Production");
        await Run(0, "snapshot", "--out", snapshot);
        await Run(0, "soft-rollback-check", "--snapshot", snapshot, "--app", _bench.App, "--app-environment", "Production");
        var previous = Environment.GetEnvironmentVariable("SAFEPERMIT_RUNTIME_CONNECTION");
        try
        {
            Environment.SetEnvironmentVariable("SAFEPERMIT_RUNTIME_CONNECTION", db.Connection);
            var receipt = Path.Combine(evidence, "receipt.json");
            Assert.Contains(RuntimeVerification.NotSeparate, await Run(1, "verify-runtime", "--receipt", receipt, "--app", _bench.App, "--app-environment", "Production", "--r8", "record-only"));
            Assert.Contains("--r8 accepts", await Run(2, "verify-runtime", "--receipt", receipt, "--app", _bench.App, "--app-environment", "Production", "--r8", "allow"));
            Assert.Contains("SERVICE_REPORT", await Run(2, "verify-runtime", "--receipt", receipt, "--app", _bench.App, "--app-environment", "Production", "--service-report", Path.Combine(evidence, "missing.txt")));
            Assert.Contains("--bogus is not an option", await Run(2, "verify-runtime", "--receipt", receipt, "--app", _bench.App, "--app-environment", "Production", "--bogus", "x"));
        }
        finally { Environment.SetEnvironmentVariable("SAFEPERMIT_RUNTIME_CONNECTION", previous); }
    }

    [Fact]
    public async Task The_preflight_helper_waits_until_a_closing_session_is_gone()
    {
        await using var db = await InstallDatabase.CreateAsync();
        Task<Assessment> waiting;
        await using (await Retention.OpenAsync(db.Connection))
        {
            Assert.Contains(Preflight.Assess(await TargetReader.ReadAsync(db.Target)).Problems, p => p.Code == "OTHER_SESSIONS");   // the installer itself does not wait
            waiting = db.AssessAsync();
            await Task.Delay(500);
            Assert.False(waiting.IsCompleted);
        }
        Assert.True((await waiting).Ok);
    }

    [Fact]
    public async Task An_application_folder_of_another_build_is_never_started()
    {
        await using var db = await InstallDatabase.CreateAsync(11);
        var dll = Path.Combine(_bench.App, "SafePermit.Web.dll"); var original = await File.ReadAllBytesAsync(dll);
        File.Copy(typeof(SqlConnection).Assembly.Location, dll, true);
        try { Assert.Equal("APPLICATION_BUILD", (await Assert.ThrowsAsync<RefusedException>(() => Installer.VerifyAsync(db.Target, _bench.App, "Production"))).Code); }
        finally { await File.WriteAllBytesAsync(dll, original); }
    }
}
