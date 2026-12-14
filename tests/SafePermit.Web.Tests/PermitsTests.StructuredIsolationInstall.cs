using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Install;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Slice S (document 77): the installer's read-only confirmation of a data-preserving soft rollback, over plans recorded through the application.</summary>
public sealed partial class PermitsApiTests
{
    [Fact]
    public async Task A_soft_rollback_is_confirmed_only_with_the_switch_off_and_every_plan_row_in_place()
    {
        // The shared application fixture includes the optional session migration (#12).
        // This installer deliberately supports only #11. Prepare its own guarded database
        // through the real installer; never downgrade the shared fixture or relax the guard.
        await using var database = await InstallDatabase.CreateAsync(6);
        using var installer = InstallBench.Create();
        var receipt = await installer.ApplyAsync(database, await installer.ApprovalAsync(database));
        Assert.True(receipt.Status == Installer.Installed, string.Join("; ", receipt.Problems));
        Assert.Equal(Artifact.Chain, await database.HistoryAsync());
        using var installed = new InstalledDatabaseFixture(database.Connection, structured: true);
        using (var scope = installed.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
        await new PermitsApiTests(installed).Check_soft_rollback_at_the_supported_installation_target();
        Assert.Equal(Artifact.Chain, await database.HistoryAsync());
    }

    private async Task Check_soft_rollback_at_the_supported_installation_target()
    {
        var f = await ReleasedTaskAsync();
        var (iso, _, _) = await RecordedPlanAsync(f);
        var rows = await PlanRowsAsync(iso);
        Target target;
        using (var scope = app.Services.CreateScope())
        {
            var connection = new Microsoft.Data.SqlClient.SqlConnectionStringBuilder(scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Database.GetConnectionString());
            Assert.StartsWith("SafePermit_Test_", connection.InitialCatalog, StringComparison.Ordinal);
            target = Target.Create(connection.DataSource, connection.InitialCatalog, true);
        }
        using var bench = InstallBench.Create();
        var snapshot = await Installer.SnapshotAsync(target);

        bench.Switches("true", "false");
        Assert.Equal("SWITCH_NOT_DISABLED", (await Assert.ThrowsAsync<RefusedException>(() => Installer.SoftRollbackCheckAsync(target, snapshot, bench.App, "Production"))).Code);
        bench.Switches("false", "false");
        using (var off = app.WithWebHostBuilder(b => b.UseSetting(StructuredIsolationOptions.SettingName, "false")))
        {
            using var officer = off.CreateClient(); await officer.LoginAsync(f.SafetyUser.Email!);
            Assert.Contains("\"available\":false", await officer.GetStringAsync(Base(iso) + "/structured"));
            var (ok, problems, _) = await Installer.SoftRollbackCheckAsync(target, snapshot, bench.App, "Production");
            Assert.True(ok, string.Join("; ", problems));
            await SafetyOk(await officer.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));   // LEGACY work goes on
            var (stillOk, _, others) = await Installer.SoftRollbackCheckAsync(target, snapshot, bench.App, "Production");
            Assert.True(stillOk); Assert.Contains("dbo.permit_isolations", others);
        }
        Assert.Equal(rows, await PlanRowsAsync(iso));
        Assert.Contains("\"available\":true", await f.Safety.GetStringAsync(Base(iso) + "/structured"));

        await NewDraftAsync(f, iso, basedOn: 1);                                  // a plan row changes after the snapshot
        var (changed, found, _) = await Installer.SoftRollbackCheckAsync(target, snapshot, bench.App, "Production");
        Assert.False(changed); Assert.Contains(found, p => p.StartsWith("dbo.isolation_plan_revisions"));
    }
}
