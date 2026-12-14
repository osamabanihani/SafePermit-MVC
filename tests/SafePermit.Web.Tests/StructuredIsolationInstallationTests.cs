using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
namespace SafePermit.Web.Tests;

/// <summary>
/// Plan 62 / M3-b1: installing the structured isolation plan migration on its own disposable database, how the application behaves without it, and what removing it does.
/// Nothing here touches an existing database, and nothing about the standalone-script question is decided: only the EF migration is exercised, on a throwaway database.
/// </summary>
[Collection("disposable-database")]
public sealed class StructuredIsolationInstallationTests
{
    private static async Task<int> PlanTablesAsync(SafePermitDbContext db) =>
        await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM sys.tables WHERE name LIKE 'isolation_plan_%'").SingleAsync();

    [Fact]
    public async Task Missing_tables_disable_only_the_structured_plan_and_the_migration_installs_and_removes_only_its_two_tables()
    {
        await using var fresh = new AppFixture(); await fresh.InitializeAsync();
        try
        {
            var officer = await fresh.CreateUserAsync("missing@plan.test", RoleKeys.SafetyOfficer);
            using var client = fresh.NewClient(); await client.LoginAsync(officer.Email!);
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            Assert.True((await scope.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().StatusAsync(default)).Available);
            Assert.Equal(2, await PlanTablesAsync(db));
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/safety/isolations/none/structured")).StatusCode);          // installed: an unknown record is simply not found

            await migrator.MigrateAsync("20261201113604_AddSimopsAdvisoryNotices");                       // remove the two plan migrations, and the newer independent session feature migration with them (disposable database)
            Assert.Equal(0, await PlanTablesAsync(db));
            Assert.True(await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM sys.tables WHERE name IN ('permit_isolations','permits','simops_advisory_notices')").SingleAsync() == 3);   // legacy and M2 tables untouched
            using var old = fresh.Services.CreateScope();
            var status = await old.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().StatusAsync(default);
            Assert.False(status.Available); Assert.Equal("SCHEMA_MISSING", status.Reason);
            Assert.Contains(status.Missing, m => m.StartsWith("MIGRATION:")); Assert.Contains("TABLE:dbo.isolation_plan_revisions", status.Missing);
            // A record that does not exist is simply not found: the reason is told only about a record the caller may see (covered with real records in the browser tests).
            foreach (var path in new[] { "/api/safety/isolations/anything/structured", "/api/safety/isolations/anything/structured/revisions/1" })
            {
                var read = await client.GetAsync(path);
                Assert.Equal(HttpStatusCode.NotFound, read.StatusCode); Assert.DoesNotContain("SCHEMA_MISSING", await read.Content.ReadAsStringAsync());   // no 500, nothing about the installation
            }
            var write = await client.PostJsonAsync("/api/safety/isolations/anything/plan/drafts", new { basedOnRevision = (int?)null });
            Assert.Equal(HttpStatusCode.NotFound, write.StatusCode); Assert.Equal("RECORD_NOT_FOUND", await write.ErrorCodeAsync());
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/safety/isolations")).StatusCode);                              // legacy isolation list keeps working
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/safety/simops/advisory")).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/permits")).StatusCode);

            await migrator.MigrateAsync();                                                                 // installing it again on the disposable database
            Assert.Equal(2, await PlanTablesAsync(db));
            using var installed = fresh.Services.CreateScope();
            Assert.True((await installed.ServiceProvider.GetRequiredService<StructuredIsolationInfrastructure>().StatusAsync(default)).Available);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }
}
