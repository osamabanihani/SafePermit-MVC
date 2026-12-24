using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Install;
using SafePermit.Web.Cli;

namespace SafePermit.Web.Tests;

/// <summary>
/// Slice S (document 77): the judgements that need no database. Facts are constructed here, so missing permissions, other platforms and other states are judged without creating any user or grant;
/// that SQL Server reports those facts for a restricted principal is NOT shown by these tests.
/// </summary>
public sealed class InstallRefusalTests
{
    private static Facts At(int position) => new("SERVER", "MACHINE", "17.0.1000.7", 17, "Developer", "Db", "2026-01-01T00:00:00", "FULL", 170, false, "installer", "dbo",
        true, true, true, true, true, 0, position > 0, [.. Artifact.Chain.Take(position)], position > 0 ? 100 : 0,
        position == 11 ? ["TR_isolation_plan_retention"] : [], [], 0, position > 0 ? Preflight.SchemaPins[position] : "");

    private static string[] Codes(Facts facts) => [.. Preflight.Assess(facts).Problems.Select(p => p.Code)];

    [Theory]
    [InlineData(null, "Db", "SERVER_REQUIRED")]
    [InlineData("localhost", null, "DATABASE_REQUIRED")]
    [InlineData("localhost", "", "DATABASE_REQUIRED")]
    [InlineData("localhost", "SafePermit_Dev", "DATABASE_REFUSED")]
    [InlineData("localhost", "safepermit_dev", "DATABASE_REFUSED")]
    [InlineData("localhost", "master", "DATABASE_REFUSED")]
    [InlineData("localhost", "msdb", "DATABASE_REFUSED")]
    [InlineData("localhost", "SafePermit_Dev ", "DATABASE_NAME")]
    [InlineData("localhost", "[SafePermit_Dev]", "DATABASE_NAME")]
    [InlineData("localhost", "x;Database=SafePermit_Dev", "DATABASE_NAME")]
    [InlineData("localhost;Database=x", "Db", "SERVER_NAME")]
    public void A_target_is_named_explicitly_and_some_names_are_never_accepted(string? server, string? database, string code) =>
        Assert.Equal(code, Assert.Throws<RefusedException>(() => Target.Create(server, database, false)).Code);

    [Theory]
    [InlineData("inspect")]
    [InlineData("inspect --server no-such-server.invalid")]
    [InlineData("inspect --server no-such-server.invalid --database SafePermit_Dev")]
    [InlineData("apply --server no-such-server.invalid --database SafePermit_Dev --approval a --artifact b --app c --evidence d --confirm SafePermit_Dev")]
    [InlineData("rollback --server no-such-server.invalid --database Db")]
    [InlineData("activate --server no-such-server.invalid --database Db")]
    [InlineData("apply --server no-such-server.invalid --database Db --force yes")]
    public async Task The_command_line_refuses_before_any_connection(string line)
    {
        var output = new StringWriter(); var error = new StringWriter();
        Assert.Equal(2, await InstallCli.RunAsync(line.Split(' '), output, error));
        Assert.StartsWith("Refused (", error.ToString()); Assert.DoesNotContain("CONNECT_FAILED", error.ToString());
    }

    [Fact]
    public void Every_supported_position_is_accepted_and_says_exactly_what_is_pending()
    {
        foreach (var (position, kind) in new[] { (0, StartKind.Empty), (6, StartKind.Upgrade), (7, StartKind.Upgrade), (8, StartKind.Upgrade), (9, StartKind.Upgrade), (10, StartKind.UnsealedTen), (11, StartKind.Installed) })
        {
            var state = Preflight.Assess(At(position));
            Assert.True(state.Ok, position + ": " + string.Join(",", state.Problems)); Assert.Equal(kind, state.Kind);
            Assert.Equal(Artifact.Chain.Skip(position), state.Pending);
        }
    }

    [Fact]
    public void Missing_permissions_other_platforms_and_other_sessions_are_refused()
    {
        var ok = At(6);
        Assert.Contains("MISSING_PERMISSION_SCHEMA", Codes(ok with { CanCreateTable = false }));
        Assert.Contains("MISSING_PERMISSION_SCHEMA", Codes(ok with { CanAlterSchema = false }));
        Assert.Contains("MISSING_PERMISSION_DDL_TRIGGER", Codes(ok with { CanManageDatabaseTriggers = false }));
        Assert.Contains("MISSING_PERMISSION_VIEW_DEFINITION", Codes(ok with { CanViewDefinition = false }));
        Assert.Contains("CANNOT_SEE_SESSIONS", Codes(ok with { CanSeeSessions = false }));
        Assert.Contains("OTHER_SESSIONS", Codes(ok with { OtherSessions = 1 }));
        Assert.Contains("UNTESTED_PLATFORM", Codes(ok with { MajorVersion = 16 }));
        Assert.Contains("UNTESTED_PLATFORM", Codes(ok with { CompatibilityLevel = 160 }));
        Assert.Contains("DATABASE_READ_ONLY", Codes(ok with { ReadOnly = true }));
    }

    [Fact]
    public void Ambiguous_or_unknown_histories_schemas_and_triggers_are_refused()
    {
        Assert.Contains("OBJECTS_WITHOUT_HISTORY", Codes(At(0) with { UserObjects = 1 }));
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(0) with { HistoryTable = true }));
        for (var position = 1; position < 6; position++) Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(6) with { History = [.. Artifact.Chain.Take(position)] }));
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(9) with { History = [.. Artifact.Chain.Take(9).Where((_, i) => i != 6)] }));        // a gap
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(9) with { History = [.. Artifact.Chain.Take(6), Artifact.Chain[8]] }));          // durable advisory installed on its own
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(11) with { History = [.. Artifact.Chain, "20270101000000_Later"] }));
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(At(7) with { History = [.. Artifact.Chain.Take(6), "20261108181636_AddInertPtwPolicies2"] }));
        Assert.Contains("SCHEMA_MISMATCH", Codes(At(8) with { SchemaSha256 = Preflight.SchemaPins[7] }));
        Assert.Contains("UNEXPECTED_DATABASE_TRIGGER", Codes(At(6) with { DatabaseTriggers = ["TR_isolation_plan_retention"] }));
        Assert.Contains("UNEXPECTED_DATABASE_TRIGGER", Codes(At(11) with { DatabaseTriggers = ["TR_isolation_plan_retention", "TR_other"] }));
        Assert.Contains("UNEXPECTED_SEAL", Codes(At(9) with { Seals = Corrected }));
    }

    private static readonly SealColumn[] Corrected =
    [
        new("isolation_plan_points", "int", false, "(CONVERT([int],'sealed_by_rollback:'+[id]))", true),
        new("isolation_plan_revisions", "int", false, "(CONVERT([int],'sealed_by_rollback:'+[id]))", true),
    ];

    [Fact]
    public void At_number_ten_only_the_corrected_seal_is_recognised()
    {
        Assert.Equal(StartKind.CorrectedSealTen, Preflight.Assess(At(10) with { Seals = Corrected }).Kind);
        var plain = Corrected.Select(s => s with { Computed = null, Persisted = false }).ToArray();                                           // the column of commit 3b5f3e0
        foreach (var seals in new[] { plain, [Corrected[0]], [Corrected[0], plain[1]], Corrected.Select(s => s with { Computed = "((0))" }).ToArray(), Corrected.Select(s => s with { Nullable = true }).ToArray(), Corrected.Select(s => s with { Persisted = false }).ToArray() })
        {
            var state = Preflight.Assess(At(10) with { Seals = seals });
            Assert.Equal(StartKind.Unsupported, state.Kind); Assert.Empty(state.Pending);
            Assert.Contains(state.Problems, p => p.Code == "UNRECOGNIZED_SEAL");
        }
    }

    private static Approval For(Facts f, string? recovery = null) => new("localhost", f.Database, f.ServerName, f.MachineName, f.ProductVersion, f.Edition, f.DatabaseCreated, f.RecoveryModel,
        f.History, [.. Artifact.Chain.Skip(f.History.Length)], "c", "s", "w", "d", "Production", "backup 1", "rehearsal 1", "owner", recovery);
    private static readonly Target Db = Target.Create("localhost", "Db", false);
    private static string[] Apply(Facts f, Approval a) => [.. Preflight.ForApply(f, a, Db).Problems.Select(p => p.Code)];

    [Fact]
    public void An_approval_must_describe_exactly_the_observed_database_and_name_every_pending_migration()
    {
        var f = At(6); var good = For(f);
        Assert.Empty(Apply(f, good));
        foreach (var other in new[] { good with { Server = "elsewhere" }, good with { Database = "Other" }, good with { ServerName = "X" }, good with { MachineName = "X" }, good with { ProductVersion = "17.0.1" },
                     good with { Edition = "X" }, good with { DatabaseCreated = "2025-01-01T00:00:00" }, good with { RecoveryModel = "SIMPLE" }, good with { StartingHistory = [.. Artifact.Chain.Take(7)] } })
            Assert.Contains("APPROVAL_MISMATCH", Apply(f, other));
        // S4, S5 and the durable advisory migration cannot be left out of the approval and installed anyway.
        Assert.Contains("MIGRATIONS_NOT_NAMED", Apply(f, good with { MigrationsToApply = [.. Artifact.Chain.Skip(9)] }));
        Assert.Contains("MIGRATIONS_NOT_NAMED", Apply(f, good with { MigrationsToApply = [] }));
        foreach (var blank in new[] { good with { BackupReference = " " }, good with { RestoreRehearsal = "" }, good with { ApprovedBy = "" }, good with { AppEnvironment = "" } })
            Assert.Contains("APPROVAL_INCOMPLETE", Apply(f, blank));
        Assert.Contains("RECOVERY_NOT_APPLICABLE", Apply(f, good with { Recovery = Preflight.RecoveryUnsealed }));
    }

    [Fact]
    public void Number_ten_is_resumed_only_by_an_approval_that_names_the_observed_state_and_only_without_plan_rows()
    {
        foreach (var (facts, name, wrong) in new[] { (At(10), Preflight.RecoveryUnsealed, Preflight.RecoveryCorrectedSeal), (At(10) with { Seals = Corrected }, Preflight.RecoveryCorrectedSeal, Preflight.RecoveryUnsealed) })
        {
            Assert.Contains("RECOVERY_NOT_APPROVED", Apply(facts, For(facts)));
            Assert.Contains("RECOVERY_NOT_APPROVED", Apply(facts, For(facts, wrong)));
            Assert.Empty(Apply(facts, For(facts, name)));
            Assert.Contains("PLAN_ROWS_AT_10", Apply(facts with { PlanRows = 1 }, For(facts, name)));
        }
    }

    [Fact]
    public void Security_patch_changes_only_EF_history_product_versions_in_the_reviewed_SQL()
    {
        var (forward, rollback, _) = Artifact.Generate();
        Assert.Contains("10.0.16", forward);
        Assert.Equal("63231545b4c8392d46b2ba04156a15e5ead85c1e803e3f47f399d1d01bace232",
            Artifact.ContentSha256(forward.Replace("10.0.16", "10.0.14")));
        Assert.Equal("6f73b60e27e523aa5c5910b03a5db4360238923cebd35b5993dfaeb07f7a9669", Artifact.ContentSha256(rollback));
    }

    [Fact]
    public void The_build_is_recognised_only_with_the_corrected_rollback_step()
    {
        var (forward, rollback, migrations) = Artifact.Generate();
        Assert.Null(Artifact.Problem(forward, rollback, migrations));
        // The uncorrected migration #11 has the same identifier and the same forward script; only its rollback step differs.
        var old = rollback.Replace("AS (CONVERT(int, ''sealed_by_rollback:'' + id)) PERSISTED NOT NULL", "int NOT NULL");
        Assert.NotEqual(rollback, old);
        Assert.Equal("UNCORRECTED_SEAL", Artifact.Problem(forward, old, migrations));
        Assert.Equal("UNRECOGNIZED_ROLLBACK_STEP", Artifact.Problem(forward, rollback + "SELECT 1;", migrations));
        Assert.Equal("UNRECOGNIZED_FORWARD_SCRIPT", Artifact.Problem(forward + "SELECT 1;", rollback, migrations));
        Assert.Equal("UNKNOWN_MIGRATION_CHAIN", Artifact.Problem(forward, rollback, [.. migrations, "20270101000000_Later"]));
    }

    [Fact]
    public void The_feature_migrations_are_beyond_the_tools_target_and_never_installed_by_it()
    {
        var feature = SafePermit.Data.Migrations.AddSessionLastActivity.Id;
        var paypal = SafePermit.Data.Migrations.AddPayPalPayments.Id;                                         // the second feature migration: payment provider checks only
        var passport = SafePermit.Data.Migrations.AddPassportRequirements.Id;                                 // the third: the work types that need a safety passport
        Assert.Equal(Artifact.Head, Artifact.Chain[^1]);                                                      // the reviewed target is unchanged
        Assert.Equal([feature, paypal, passport], Artifact.BeyondTarget);
        var (forward, rollback, migrations) = Artifact.Generate();
        Assert.Equal([.. Artifact.Chain, feature, paypal, passport], migrations);
        Assert.DoesNotContain("last_activity_at", forward); Assert.DoesNotContain("ONLINE_PAYPAL", forward); Assert.DoesNotContain("permit_type_passport_requirements", forward);                                                   // both scripts stop at the target: the pins hold
        Assert.Null(Artifact.Problem(forward, rollback, migrations));
        Assert.Equal("UNKNOWN_MIGRATION_CHAIN", Artifact.Problem(forward, rollback, [.. Artifact.Chain]));   // the build must carry exactly the declared migrations
        Assert.Equal("UNKNOWN_MIGRATION_CHAIN", Artifact.Problem(forward, rollback, [.. Artifact.Chain, "20270101000000_Later", feature, paypal, passport]));
        Assert.Equal("UNKNOWN_MIGRATION_CHAIN", Artifact.Problem(forward, rollback, [.. Artifact.Chain, feature, paypal]));       // one of the three missing is no longer the declared chain
        Assert.Empty(Preflight.Assess(At(11)).Pending);                                                       // installed to its target, the tool has nothing left to apply
        var withFeature = At(11) with { History = [.. Artifact.Chain, feature] };                             // a database that already has the feature migration
        Assert.Equal(StartKind.Unsupported, Preflight.Assess(withFeature).Kind);
        Assert.Empty(Preflight.Assess(withFeature).Pending);
        Assert.Contains("UNSUPPORTED_HISTORY", Codes(withFeature));
        var withPayPal = At(11) with { History = [.. Artifact.Chain, feature, paypal] };                      // a database that has both
        Assert.Equal(StartKind.Unsupported, Preflight.Assess(withPayPal).Kind); Assert.Empty(Preflight.Assess(withPayPal).Pending);
        // The application's check: every migration applied, or every required one with the switched-off feature migration reported; both pass, a FAIL does not.
        Assert.Equal("PASS", RuntimeVerification.JudgeDeployment(Installer.MigrationsLine + "\n" + Installer.GuardLine));
        Assert.Equal("PASS", RuntimeVerification.JudgeDeployment(Installer.RequiredMigrationsLine + "\r\n[WARN] Migration " + feature + " is not applied.\r\n[WARN] Migration " + paypal + " is not applied.\r\n" + Installer.GuardLine));
        Assert.Equal("FAIL", RuntimeVerification.JudgeDeployment("[FAIL] 1 migration(s) not applied: " + feature + ". Apply them before starting the new version.\n" + Installer.GuardLine));
        Assert.Equal("FAIL", RuntimeVerification.JudgeDeployment("[FAIL] 1 migration(s) not applied: " + paypal + ". Apply them before starting the new version.\n" + Installer.GuardLine));
    }

    [Fact]
    public async Task The_scripts_of_the_build_are_those_of_the_operator_tool()
    {
        var folder = Directory.CreateTempSubdirectory("sp-script-").FullName;
        try
        {
            const string nowhere = "Server=(local);Database=SafePermit_Design_Only;Integrated Security=True";           // scripting never connects
            var (forward, rollback, _) = Artifact.Generate();
            var up = await Retention.ScriptAsync(nowhere, folder, "0", Artifact.Head, "--idempotent");
            var down = await Retention.ScriptAsync(nowhere, folder, Artifact.Head, Artifact.RevisionsMigration);
            Assert.Equal(Artifact.ContentSha256(forward), Artifact.ContentSha256(await File.ReadAllTextAsync(up)));
            Assert.Equal(Artifact.ContentSha256(rollback), Artifact.ContentSha256(await File.ReadAllTextAsync(down)));
        }
        finally { Directory.Delete(folder, true); }
    }

    [Theory]
    [InlineData(null, null, 0)]
    [InlineData("false", null, 1)]
    [InlineData(null, "false", 1)]
    [InlineData("true", "false", 1)]
    [InlineData("false", "true", 1)]
    [InlineData("", "false", 1)]
    [InlineData("False", "false", 2)]
    public async Task A_switch_counts_as_disabled_only_when_it_is_explicitly_false(string? structured, string? durable, int passed)
    {
        var configuration = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
        {
            [Installer.StructuredSwitch] = structured, [Installer.DurableSwitch] = durable,
        }).Build();
        var output = new StringWriter();
        var exit = await DeploymentChecks.RunAsync(new ServiceCollection().BuildServiceProvider(), configuration, "Development", [DeploymentChecks.InstallationSwitches], output);
        var lines = output.ToString().Split('\n').Select(l => l.TrimEnd('\r')).ToList();
        Assert.Equal(passed, new[] { Installer.StructuredSwitch, Installer.DurableSwitch }.Count(key => lines.Contains(Installer.SwitchLine(key))));
        if (passed < 2) Assert.Equal(1, exit);
    }
}
