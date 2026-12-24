using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using SafePermit.Data;
using SafePermit.Web.Cli;
using SafePermit.Web.PolicyRecords;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Installation of the durable SIMOPS advisory migration on its own disposable database, and the behavior of the application without it.</summary>
[Collection("disposable-database")]
public sealed class SimopsDurableInstallationTests
{
    [Fact]
    public async Task Durable_capability_is_installed_by_its_migration_and_missing_infrastructure_disables_only_it_on_a_disposable_database()
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try
        {
            var officer = await fresh.CreateUserAsync("missing@durable.test", RoleKeys.SafetyOfficer);
            using var client = fresh.NewClient(); await client.LoginAsync(officer.Email!);
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            // A "latest migrations" expectation (not the install tool's target): the durable advisory migration, then the two structured isolation plan
            // migrations (newer and independent), then the session feature migration (newest; FeatureMigrations), all applied in this order.
            var tail = applied.TakeLast(6).ToArray();
            Assert.EndsWith(SimopsAdvisoryInfrastructure.MigrationSuffix, tail[0]);
            Assert.EndsWith(StructuredIsolationInfrastructure.MigrationSuffix, tail[1]);
            Assert.EndsWith(StructuredIsolationInfrastructure.GuardMigrationSuffix, tail[2]);
            Assert.Equal(SafePermit.Data.Migrations.AddSessionLastActivity.Id, tail[3]);
            Assert.Equal(SafePermit.Data.Migrations.AddPayPalPayments.Id, tail[4]);
            Assert.Equal(SafePermit.Data.Migrations.AddPassportRequirements.Id, tail[5]);
            Assert.True((await scope.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);

            await migrator.MigrateAsync("20261106203634_AddEmailOutbox");                                  // the six LEGACY migrations only (this disposable database)
            using var old = fresh.Services.CreateScope();
            var infra = await old.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default);
            Assert.False(infra.Available); Assert.Contains(infra.Missing, m => m.StartsWith("MIGRATION:")); Assert.Contains("TABLE:dbo.simops_advisory_notices", infra.Missing);
            var processor = old.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>();
            Assert.Equal(SimopsRunOutcome.SchemaMissing, (await processor.RunOnceAsync("w", default)).Outcome);   // no exception, no write
            Assert.Equal("SCHEMA_MISSING", (await processor.StatusAsync(default)).Code);
            var list = await client.GetAsync("/api/safety/simops/notices");
            Assert.Equal(HttpStatusCode.OK, list.StatusCode);
            var body = await list.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("SCHEMA_MISSING", body.GetProperty("status").GetProperty("code").GetString()); Assert.False(body.GetProperty("status").GetProperty("durable").GetBoolean());
            Assert.Empty(body.GetProperty("notices").EnumerateArray());                                      // no claim of durable operation
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await client.PostJsonAsync("/api/safety/simops/notices/read-all", new { })).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/safety/simops/advisory")).StatusCode);          // the on-demand advisory and the LEGACY workflow keep working
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/permits")).StatusCode);

            await migrator.MigrateAsync();                                                                  // installing it again on the disposable database
            using var installed = fresh.Services.CreateScope();
            Assert.True((await installed.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);
            Assert.Equal("NOT_ACTIVATED", (await installed.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>().StatusAsync(default)).Code);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }

    private const string EmailOutbox = "20261106203634_AddEmailOutbox";
    private const string PlanMigration = "20261202214849_AddIsolationPlanRevisions";   // M3-b1; newer than every migration these tests install by script
    private const string GuardMigration = "20261204162114_AddIsolationPlanRetentionGuard";
    private const string S4 = "20261108181636_AddInertPtwPolicies";
    private const string S5 = "20261108192251_AddPtwReadinessFoundation";
    private const string Durable = "20261201113604_AddSimopsAdvisoryNotices";

    private static async Task RunScriptAsync(SafePermitDbContext db, string file)
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        Assert.NotNull(root);
        var sql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "docs/ptw-audit/d3", file));
        await using var connection = new SqlConnection(db.Database.GetConnectionString());
        await connection.OpenAsync();
        foreach (var batch in System.Text.RegularExpressions.Regex.Split(sql, @"(?m)^\s*GO\s*$"))
        {
            if (string.IsNullOrWhiteSpace(batch)) continue;
            await using var command = new SqlCommand(batch, connection);
            await command.ExecuteNonQueryAsync();
        }
    }

    [Fact]
    public async Task Durable_defaults_are_on_and_a_switched_off_worker_never_touches_the_database()
    {
        var defaults = SimopsDurableOptions.From(new ConfigurationBuilder().Build());
        Assert.True(defaults.Enabled);                       // the capability is ON by default: the first start after installation activates it
        Assert.Equal(15, defaults.IntervalSeconds);
        var off = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:SafePermit"] = "Server=x;Database=y", ["SimopsAdvisory:Durable:Enabled"] = "false" }).Build();
        var worker = new SimopsAdvisoryWorker(new ThrowingScopes(), off, NullLogger<SimopsAdvisoryWorker>.Instance);
        await worker.StartAsync(CancellationToken.None); await Task.Delay(300); await worker.StopAsync(CancellationToken.None);   // a scope would have thrown
        var zero = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["ConnectionStrings:SafePermit"] = "Server=x;Database=y", ["SimopsAdvisory:Durable:IntervalSeconds"] = "0" }).Build();
        var stopped = new SimopsAdvisoryWorker(new ThrowingScopes(), zero, NullLogger<SimopsAdvisoryWorker>.Instance);
        await stopped.StartAsync(CancellationToken.None); await Task.Delay(300); await stopped.StopAsync(CancellationToken.None);
    }

    private sealed class ThrowingScopes : IServiceScopeFactory
    {
        public IServiceScope CreateScope() => throw new InvalidOperationException("a switched-off worker must not open a scope");
    }

    [Fact]
    public async Task Standalone_script_on_a_release_A_history_is_recorded_leaves_S4_and_S5_pending_and_a_later_update_applies_only_those_without_disturbing_it()
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try
        {
            var officer = await fresh.CreateUserAsync("standalone@durable.test", RoleKeys.SafetyOfficer);
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(EmailOutbox);                                                        // a Release A history: six LEGACY migrations
            Assert.Equal(6, (await db.Database.GetAppliedMigrationsAsync()).Count());

            await RunScriptAsync(db, "68-simops-advisory-m2-durable.sql");                                  // the reviewed script on its own, skipping S4/S5
            var applied = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            Assert.Equal(7, applied.Count); Assert.EndsWith("AddSimopsAdvisoryNotices", applied[^1]);
            var durable = applied[^1];
            Assert.DoesNotContain(S4, applied); Assert.DoesNotContain(S5, applied);                          // EF history holds the new migration without its predecessors
            Assert.Equal([S4, S5, PlanMigration, GuardMigration, SafePermit.Data.Migrations.AddSessionLastActivity.Id, SafePermit.Data.Migrations.AddPayPalPayments.Id, SafePermit.Data.Migrations.AddPassportRequirements.Id], (await db.Database.GetPendingMigrationsAsync()).ToArray());   // what EF reports: S4, S5, the structured plan migrations and the newer session feature migration stay pending, in order; the durable one is not pending

            using (var s = fresh.Services.CreateScope())
            {
                Assert.True((await s.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);   // the probe is satisfied by the tables, the unique index and the history row
                var infra = await s.ServiceProvider.GetRequiredService<PtwInfrastructure>().ReadAsync(default);
                Assert.Equal(4, infra.MissingMigrations.Length); Assert.False(infra.PoliciesAvailable);        // readiness keeps reporting S4/S5 (and the not-yet-applied structured plan migrations) as missing, as for any Release A database; the pending session feature migration is not PTW infrastructure and is not counted
                Assert.DoesNotContain(SafePermit.Data.Migrations.AddSessionLastActivity.Id, infra.MissingMigrations); Assert.DoesNotContain(SafePermit.Data.Migrations.AddPayPalPayments.Id, infra.MissingMigrations); Assert.DoesNotContain(SafePermit.Data.Migrations.AddPassportRequirements.Id, infra.MissingMigrations);
                Assert.Equal("NOT_ACTIVATED", (await s.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>().StatusAsync(default)).Code);
            }
            var output = new StringWriter();
            await DeploymentChecks.RunAsync(fresh.Services, fresh.Services.GetRequiredService<IConfiguration>(), "Development", ["--verify-deployment"], output);
            var text = output.ToString();
            Assert.Contains("4 migration(s) not applied", text); Assert.Contains("AddIsolationPlanRetentionGuard", text); Assert.Contains("AddInertPtwPolicies", text); Assert.Contains("AddPtwReadinessFoundation", text); Assert.Contains("AddIsolationPlanRevisions", text);   // the deployment check still fails for S4/S5, exactly as it does for any Release A database
            Assert.DoesNotContain("AddSimopsAdvisoryNotices", text[text.IndexOf("migration(s) not applied", StringComparison.Ordinal)..]);
            Assert.Contains("[WARN] Migration " + SafePermit.Data.Migrations.AddSessionLastActivity.Id + " is not applied. Only Auth:Sessions:Enabled needs it, and it is off", text);
            Assert.Contains("[WARN] Migration " + SafePermit.Data.Migrations.AddPayPalPayments.Id + " is not applied. Only Payments:PayPal:Enabled needs it, and it is off", text);
            Assert.Contains("[WARN] Migration " + SafePermit.Data.Migrations.AddPassportRequirements.Id + " is not applied. Only Safety:PassportRequirements:Enabled needs it, and it is off", text);   // a feature migration whose switch is off is reported, not counted as a failure

            var company = new SafePermit.Data.Entities.Organization { Slug = "standalone", DisplayName = "Synthetic", LegalName = "Synthetic" };
            db.Add(company); await db.SaveChangesAsync();
            // Activate it, store a notice, then run the normal update to head: only S4 and S5 are applied and the stored rows survive.
            using (var s = fresh.Services.CreateScope()) Assert.NotEqual(SimopsRunOutcome.SchemaMissing, (await s.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>().RunOnceAsync("w", default)).Outcome);
            db.SimopsAdvisoryNotices.Add(new SafePermit.Data.Entities.SimopsAdvisoryNotice { OrganizationId = company.Id, RecipientId = officer.Id, PairKey = "a+b", PairFingerprint = "survives-update", RuleVersion = "simops-overlap/1", PermitAId = "a", PermitBId = "b", SiteId = "s", OverlapStart = DateTime.UtcNow, OverlapEnd = DateTime.UtcNow.AddHours(1) });
            await db.SaveChangesAsync();
            await migrator.MigrateAsync();
            var all = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            Assert.Equal(14, all.Count);   // the normal update to head: the eleven migrations of the install tool's chain and the three feature migrations
            Assert.Contains(S4, all); Assert.Contains(S5, all); Assert.Empty(await db.Database.GetPendingMigrationsAsync());
            Assert.Equal(1, await db.SimopsAdvisoryNotices.CountAsync(n => n.PairFingerprint == "survives-update"));
            Assert.Equal(1, await db.SimopsAdvisoryScopeStates.CountAsync());

            // Rolling back only the new migration once S4/S5 exist: target S5. (Targeting AddEmailOutbox would also run S5's own down, which refuses while lifecycle configuration exists.)
            await migrator.MigrateAsync(S5);
            Assert.DoesNotContain(durable, await db.Database.GetAppliedMigrationsAsync());
            using var after = fresh.Services.CreateScope();
            Assert.False((await after.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }

    [Fact]
    public async Task Standalone_installation_can_be_rolled_back_by_the_reviewed_SQL_or_by_EF_to_the_Release_A_target_and_installed_again()
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try
        {
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync(EmailOutbox);
            await RunScriptAsync(db, "68-simops-advisory-m2-durable.sql");
            Assert.Equal(7, (await db.Database.GetAppliedMigrationsAsync()).Count());

            await RunScriptAsync(db, "68-simops-advisory-m2-durable-rollback.sql");                         // the reviewed rollback SQL
            Assert.Equal(6, (await db.Database.GetAppliedMigrationsAsync()).Count());
            using (var s = fresh.Services.CreateScope()) Assert.False((await s.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);
            // Back to the Release A history: the durable migration is pending again, in its place, with everything after it (now including the session feature migration).
            Assert.Equal([S4, S5, Durable, PlanMigration, GuardMigration, SafePermit.Data.Migrations.AddSessionLastActivity.Id, SafePermit.Data.Migrations.AddPayPalPayments.Id, SafePermit.Data.Migrations.AddPassportRequirements.Id], (await db.Database.GetPendingMigrationsAsync()).ToArray());

            await RunScriptAsync(db, "68-simops-advisory-m2-durable.sql");                                  // installed again
            Assert.Equal(7, (await db.Database.GetAppliedMigrationsAsync()).Count());
            await migrator.MigrateAsync(EmailOutbox);                                                        // EF can also roll it back to the Release A target
            Assert.Equal(6, (await db.Database.GetAppliedMigrationsAsync()).Count());
            using (var s = fresh.Services.CreateScope()) Assert.False((await s.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>().ReadAsync(default)).Available);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }
}
