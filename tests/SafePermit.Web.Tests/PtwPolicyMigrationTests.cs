using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
namespace SafePermit.Web.Tests;

[Collection("disposable-database")]
public sealed class PtwPolicyMigrationTests
{
    [Fact]
    public async Task Disposable_empty_roundtrip_works_but_populated_policy_rollback_is_refused()
    {
        await using var app = new AppFixture(); await app.InitializeAsync();
        try
        {
            using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>(); await db.GetService<IMigrator>().MigrateAsync(Web.PolicyRecords.PtwInfrastructure.S4Migration); var applied = (await db.Database.GetAppliedMigrationsAsync()).ToArray(); var previous = applied[^2]; var last = applied[^1]; Assert.EndsWith("AddInertPtwPolicies", last); var roles = await db.Roles.CountAsync();
            var migrator = db.GetService<IMigrator>(); await migrator.MigrateAsync(previous); Assert.DoesNotContain(last, await db.Database.GetAppliedMigrationsAsync()); Assert.Equal(roles, await db.Roles.CountAsync()); // Exercise the review SQL as well as the EF Up path already applied by AppFixture.
            var root = new DirectoryInfo(AppContext.BaseDirectory);
            while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
            Assert.NotNull(root);
            var sql = await File.ReadAllTextAsync(Path.Combine(root.FullName, "docs/ptw-audit/d3/s4-policy-foundation.sql"));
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
            Assert.Contains(last, await db.Database.GetAppliedMigrationsAsync());
            Assert.Empty(await db.PtwPolicyDocuments.ToListAsync());
            var user = await app.CreateUserAsync("migration@policy.test", RoleKeys.SystemAdmin); var org = new Organization { Slug = "policy-migration", DisplayName = "Synthetic", LegalName = "Synthetic" }; db.Add(org); db.Add(new PtwPolicyDocument { OrganizationId = org.Id, Code = "MIGRATION", Kind = "PROCEDURE_SETTINGS", CreatedById = user.Id }); await db.SaveChangesAsync();
            var error = await Assert.ThrowsAsync<SqlException>(() => migrator.MigrateAsync(previous)); Assert.Equal(51020, error.Number); Assert.Single(await db.PtwPolicyDocuments.ToListAsync()); Assert.Contains(last, await db.Database.GetAppliedMigrationsAsync()); Assert.Equal(roles, await db.Roles.CountAsync());
        }
        finally { await ((IAsyncLifetime)app).DisposeAsync(); }
    }
}
