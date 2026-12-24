using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.PolicyRecords;

namespace SafePermit.Web.Tests;

[Collection("disposable-database")]
public sealed class PtwReadinessMigrationTests
{
    [Fact]
    public async Task S5_SQL_adds_only_ungranted_references_and_legacy_configuration_and_refuses_data_loss()
    {
        await using var app = new AppFixture(); await app.InitializeAsync();
        try
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            var appliedAtStart = (await db.Database.GetAppliedMigrationsAsync()).ToList();
            // A "latest migrations" expectation: S5, then the durable SIMOPS advisory migration (newer than S5 and independent of it), the plan migrations
            // and their retention guard (independent of S4, S5 and durable M2), and the session feature migration, the newest, which is independent of all of them.
            Assert.Equal(SafePermit.Data.Migrations.AddPassportRequirements.Id, appliedAtStart[^1]);   // the safety-passport feature migration, newest of all
            Assert.Equal(SafePermit.Data.Migrations.AddPayPalPayments.Id, appliedAtStart[^2]);   // the PayPal feature migration (payment provider checks only)
            Assert.Equal(SafePermit.Data.Migrations.AddSessionLastActivity.Id, appliedAtStart[^3]);
            Assert.EndsWith("AddIsolationPlanRetentionGuard", appliedAtStart[^4]);
            Assert.EndsWith("AddIsolationPlanRevisions", appliedAtStart[^5]);
            Assert.EndsWith("AddSimopsAdvisoryNotices", appliedAtStart[^6]);
            var last = appliedAtStart[^7];
            Assert.EndsWith("AddPtwReadinessFoundation", last);
            var permissions = await db.Permissions.ToDictionaryAsync(row => row.Key, row => row.Id);
            var links = await db.RolePermissions.Select(row => row.RoleId + ":" + row.PermissionId).ToListAsync();
            await migrator.MigrateAsync(PtwInfrastructure.S4Migration); // only this disposable database
            Assert.All(PermissionKeys.StagedReferenceKeys, key => Assert.Contains(key, permissions.Keys));
            var company = new Organization { Slug = "s5-migration", DisplayName = "Synthetic", LegalName = "Synthetic" };
            db.Add(company); await db.SaveChangesAsync();
            var root = new DirectoryInfo(AppContext.BaseDirectory);
            while (root != null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
            Assert.NotNull(root);
            var sql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "docs/ptw-audit/d3/s5-readiness-foundation.sql"));
            await using (var connection = new SqlConnection(db.Database.GetConnectionString()))
            {
                await connection.OpenAsync();
                foreach (var batch in System.Text.RegularExpressions.Regex.Split(sql, @"(?m)^\s*GO\s*$"))
                {
                    if (string.IsNullOrWhiteSpace(batch)) continue;
                    await using var command = new SqlCommand(batch, connection);
                    await command.ExecuteNonQueryAsync();
                }
            }
            Assert.Equal("LEGACY", (await db.OrganizationLifecycleSettings.SingleAsync(row => row.OrganizationId == company.Id)).LifecycleModel);
            foreach (var (key, id) in permissions) Assert.Equal(id, (await db.Permissions.SingleAsync(row => row.Key == key)).Id);
            Assert.Equal(links.Order(), (await db.RolePermissions.Select(row => row.RoleId + ":" + row.PermissionId).ToListAsync()).Order());
            var reservedIds = await db.Permissions.Where(row => PermissionKeys.StagedReferenceKeys.Contains(row.Key)).Select(row => row.Id).ToListAsync();
            Assert.Equal(4, reservedIds.Count);
            Assert.False(await db.RolePermissions.AnyAsync(row => reservedIds.Contains(row.PermissionId)));
            var seed = await scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
            Assert.Equal((0, 0, 0), seed);
            Assert.Equal(51021, (await Assert.ThrowsAsync<SqlException>(() => migrator.MigrateAsync(PtwInfrastructure.S4Migration))).Number);
            Assert.Contains(last, await db.Database.GetAppliedMigrationsAsync());
            Assert.Single(await db.OrganizationLifecycleSettings.ToListAsync());
        }
        finally { await ((IAsyncLifetime)app).DisposeAsync(); }
    }
}
