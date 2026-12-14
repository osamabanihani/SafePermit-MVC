using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.PolicyRecords;
using SafePermit.Web.Security;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class PtwReadinessTests(AppFixture app)
{
    private async Task<HttpClient> Client(string role)
    {
        var user = await app.CreateUserAsync(Guid.NewGuid().ToString("N") + "@readiness.test", role);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return client;
    }
    private static async Task<JsonElement> Read(HttpResponseMessage response)
    {
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<JsonElement>();
    }

    [Fact]
    public async Task Readiness_reports_actual_schema_and_reserved_keys_without_writes_or_operational_authority()
    {
        using var admin = await Client(RoleKeys.SystemAdmin);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var org = await scope.ServiceProvider.GetRequiredService<OrganizationProvider>().GetOrCreateAsync();
        var settingsBefore = await db.OrganizationLifecycleSettings.CountAsync();
        var grantsBefore = await db.RolePermissions.CountAsync();
        var result = await Read(await admin.GetAsync("/api/ptw-readiness?organizationId=foreign&siteId=foreign"));
        Assert.Equal("LEGACY", result.GetProperty("lifecycle").GetProperty("effectiveMode").GetString());
        Assert.False(result.GetProperty("lifecycle").GetProperty("modeChangeAllowed").GetBoolean());
        Assert.False(result.GetProperty("lifecycle").GetProperty("stagedActivationAvailable").GetBoolean());
        Assert.True(result.GetProperty("infrastructure").GetProperty("policiesAvailable").GetBoolean());
        Assert.True(result.GetProperty("infrastructure").GetProperty("configurationAvailable").GetBoolean());
        Assert.Empty(result.GetProperty("infrastructure").GetProperty("missingMigrations").EnumerateArray());
        Assert.False(result.GetProperty("hse").GetProperty("verificationImplemented").GetBoolean());
        Assert.Equal(12, result.GetProperty("hse").GetProperty("unresolvedDecisions").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, result.GetProperty("issuer").GetProperty("verifiedAppointmentCount").ValueKind);
        foreach (var row in result.GetProperty("referencePermissions").EnumerateArray())
        {
            Assert.True(row.GetProperty("present").GetBoolean());
            Assert.Equal(0, row.GetProperty("roleGrantCount").GetInt32());
            Assert.False(row.GetProperty("operational").GetBoolean());
        }
        Assert.Equal(settingsBefore, await db.OrganizationLifecycleSettings.CountAsync());
        Assert.Equal(grantsBefore, await db.RolePermissions.CountAsync());
    }

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Supervisor)]
    [InlineData(RoleKeys.SafetyOfficer)]
    [InlineData(RoleKeys.PlatformOwner)]
    public async Task Non_admin_workspaces_cannot_read_company_readiness(string role)
    {
        using var client = await Client(role);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/ptw-readiness")).StatusCode);
        var page = await client.GetAsync("/admin/ptw-readiness/");
        Assert.Equal(HttpStatusCode.Found, page.StatusCode);
        Assert.EndsWith("/dashboard/", page.Headers.Location!.OriginalString);
        Assert.DoesNotContain("ptw-readiness", page.Headers.Location.OriginalString);
    }

    [Fact]
    public async Task Anonymous_site_scoped_admin_and_mixed_owner_are_refused()
    {
        using var anonymous = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/ptw-readiness")).StatusCode);
        var user = await app.CreateUserAsync(Guid.NewGuid().ToString("N") + "@scope.test");
        await app.GrantSiteRoleAsync(user, RoleKeys.Admin, await app.CreateSiteAsync());
        using var scoped = app.NewClient(); await scoped.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.GetAsync("/api/ptw-readiness")).StatusCode);
        var mixed = await app.CreateUserAsync(Guid.NewGuid().ToString("N") + "@mixed.test", RoleKeys.SystemAdmin);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        db.UserRoles.Add(new UserRole { UserId = mixed.Id, RoleId = (await db.Roles.SingleAsync(role => role.Key == RoleKeys.PlatformOwner)).Id });
        await db.SaveChangesAsync();
        using var client = app.NewClient(); await client.LoginAsync(mixed.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/ptw-readiness")).StatusCode);
        var page = await client.GetAsync("/admin/ptw-readiness/");
        Assert.Equal(HttpStatusCode.Found, page.StatusCode);
        Assert.EndsWith("/dashboard/", page.Headers.Location!.OriginalString);
        Assert.DoesNotContain("ptw-readiness", page.Headers.Location.OriginalString);
    }

    [Fact]
    public async Task Foreign_company_wide_admin_membership_does_not_read_the_installation_company()
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await scope.ServiceProvider.GetRequiredService<OrganizationProvider>().GetOrCreateAsync();
        var foreign = new Organization { Slug = "foreign-ready-" + Guid.NewGuid().ToString("N"), LegalName = "Foreign synthetic", DisplayName = "Foreign synthetic", CreatedAt = DateTime.UtcNow.AddMinutes(1) };
        var user = await app.CreateUserAsync(Guid.NewGuid().ToString("N") + "@foreign.test");
        var membership = new OrganizationMembership { UserId = user.Id, OrganizationId = foreign.Id };
        db.AddRange(foreign, membership);
        db.MembershipRoles.Add(new MembershipRole { MembershipId = membership.Id, RoleId = (await db.Roles.SingleAsync(role => role.Key == RoleKeys.Admin)).Id });
        await db.SaveChangesAsync();
        using var client = app.NewClient(); await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/ptw-readiness")).StatusCode);
        Assert.Equal(HttpStatusCode.Found, (await client.GetAsync("/admin/ptw-readiness/")).StatusCode);
    }

    [Fact]
    public async Task Unexpected_reserved_grants_are_reported_not_hidden_or_turned_into_authority()
    {
        using var admin = await Client(RoleKeys.SystemAdmin);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permission = await db.Permissions.SingleAsync(row => row.Key == PermissionKeys.PermitIssue);
        var role = await db.Roles.SingleAsync(row => row.Key == RoleKeys.Admin);
        var link = new RolePermission { RoleId = role.Id, PermissionId = permission.Id };
        db.RolePermissions.Add(link); await db.SaveChangesAsync();
        try
        {
            var result = await Read(await admin.GetAsync("/api/ptw-readiness"));
            var reference = result.GetProperty("referencePermissions").EnumerateArray().Single(row => row.GetProperty("key").GetString() == PermissionKeys.PermitIssue);
            Assert.Equal(1, reference.GetProperty("roleGrantCount").GetInt32());
            Assert.Contains(result.GetProperty("blockers").EnumerateArray(), row => row.GetString() == "UNEXPECTED_REFERENCE_PERMISSION_GRANTS");
            Assert.False(result.GetProperty("lifecycle").GetProperty("stagedActivationAvailable").GetBoolean());
            Assert.True(await db.RolePermissions.AnyAsync(row => row.RoleId == role.Id && row.PermissionId == permission.Id));
        }
        finally { db.RolePermissions.Remove(link); await db.SaveChangesAsync(); }
    }

    [Fact]
    public async Task Mode_is_defaulted_and_locked_in_SQL_and_HTTP_without_changing_existing_settings()
    {
        using var admin = await Client(RoleKeys.Admin);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var org = await scope.ServiceProvider.GetRequiredService<OrganizationProvider>().GetOrCreateAsync();
        if (!await db.OrganizationLifecycleSettings.AnyAsync(row => row.OrganizationId == org.Id))
        {
            db.OrganizationLifecycleSettings.Add(new() { OrganizationId = org.Id });
            await db.SaveChangesAsync();
        }
        var result = await Read(await admin.GetAsync("/api/ptw-readiness"));
        Assert.Equal("DATABASE", result.GetProperty("lifecycle").GetProperty("source").GetString());
        Assert.Equal("LEGACY", result.GetProperty("lifecycle").GetProperty("configuredMode").GetString());
        foreach (var value in new[] { "STAGED", "ACTIVE", "legacy", "LEGACY " })
            Assert.Equal(547, (await Assert.ThrowsAsync<SqlException>(() => db.Database.ExecuteSqlInterpolatedAsync($"UPDATE organization_lifecycle_settings SET lifecycle_model={value} WHERE organization_id={org.Id}"))).Number);
        var before = await admin.GetStringAsync("/api/settings");
        foreach (var name in new[] { "lifecycleModel", "lifecycle_model", "LIFECYCLE-MODEL" })
        {
            var body = new Dictionary<string, object?> { [name] = "STAGED", ["supportEmail"] = "safe@readiness.test", ["defaultPermitValidity"] = 8, ["maximumPermitDuration"] = 24,
                ["notifications"] = new { reviewAssignment = true, returnedRejected = true, finalApproval = true, permitExpiry = true, expiryAlertMinutes = 30 }, ["version"] = null };
            Assert.Equal(HttpStatusCode.Conflict, (await admin.PutJsonAsync("/api/settings", body)).StatusCode);
        }
        Assert.Equal(before, await admin.GetStringAsync("/api/settings"));
        Assert.Equal(HttpStatusCode.MethodNotAllowed, (await admin.PutJsonAsync("/api/ptw-readiness", new { lifecycleModel = "STAGED" })).StatusCode);
    }
}

[Collection("disposable-database")]
public sealed class PtwReadinessCompatibilityTests
{
    [Fact]
    public async Task Missing_S4_and_S5_keep_readiness_honest_and_legacy_settings_working_on_a_disposable_database()
    {
        await using var app = new AppFixture(); await app.InitializeAsync();
        try
        {
            var user = await app.CreateUserAsync("compat@readiness.test", RoleKeys.SystemAdmin);
            using var admin = app.NewClient(); await admin.LoginAsync(user.Email!);
            using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            await migrator.MigrateAsync("20261106203634_AddEmailOutbox");
            var companyRows = await db.Organizations.CountAsync();
            var response = await admin.GetAsync("/api/ptw-readiness");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var result = await response.Content.ReadFromJsonAsync<JsonElement>();
            Assert.Equal("LEGACY", result.GetProperty("lifecycle").GetProperty("effectiveMode").GetString());
            Assert.Equal(JsonValueKind.Null, result.GetProperty("lifecycle").GetProperty("configuredMode").ValueKind);
            Assert.False(result.GetProperty("infrastructure").GetProperty("policiesAvailable").GetBoolean());
            Assert.False(result.GetProperty("infrastructure").GetProperty("configurationAvailable").GetBoolean());
            Assert.Equal(5, result.GetProperty("infrastructure").GetProperty("missingMigrations").GetArrayLength());   // S4, S5, the durable SIMOPS advisory tables, the structured isolation plan and its retention guard
            Assert.Equal(JsonValueKind.Null, result.GetProperty("policies").GetProperty("documentCount").ValueKind);
            Assert.Equal(companyRows, await db.Organizations.CountAsync());
            Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync("/api/settings")).StatusCode);
            var saved = await admin.PutJsonAsync("/api/settings", new { supportEmail = "compat@readiness.test", defaultPermitValidity = 8, maximumPermitDuration = 24,
                notifications = new { reviewAssignment = true, returnedRejected = true, finalApproval = true, permitExpiry = true, expiryAlertMinutes = 30 }, version = (int?)null });
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await admin.GetAsync("/api/ptw-policies")).StatusCode);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await admin.PostJsonAsync("/api/ptw-policies", new { code = "UNINSTALLED", kind = "PROCEDURE_SETTINGS", title = "Do not save this", contentJson = "{}" })).StatusCode);
            Assert.DoesNotContain(PtwInfrastructure.S4Migration, await db.Database.GetAppliedMigrationsAsync());
        }
        finally { await ((IAsyncLifetime)app).DisposeAsync(); }
    }

    [Fact]
    public async Task Disabled_history_protection_is_not_reported_as_available_and_blocks_policy_API()
    {
        await using var app = new AppFixture(); await app.InitializeAsync();
        try
        {
            var user = await app.CreateUserAsync("protection@readiness.test", RoleKeys.SystemAdmin);
            using var admin = app.NewClient(); await admin.LoginAsync(user.Email!);
            using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Database.ExecuteSqlRawAsync("DISABLE TRIGGER TR_ptw_policy_events_append_only ON ptw_policy_events");
            var result = await (await admin.GetAsync("/api/ptw-readiness")).Content.ReadFromJsonAsync<JsonElement>();
            Assert.False(result.GetProperty("infrastructure").GetProperty("policiesAvailable").GetBoolean());
            Assert.Empty(result.GetProperty("infrastructure").GetProperty("missingMigrations").EnumerateArray());
            Assert.Contains(result.GetProperty("infrastructure").GetProperty("missingPolicyObjects").EnumerateArray(), row => row.GetString()!.Contains("events_append_only"));
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await admin.GetAsync("/api/ptw-policies")).StatusCode);
        }
        finally { await ((IAsyncLifetime)app).DisposeAsync(); }
    }
}
