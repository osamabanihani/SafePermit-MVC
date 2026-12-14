using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Cli;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class AuthTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";

    [Fact]
    public async Task Wrong_password_and_unknown_email_get_the_same_generic_answer()
    {
        var user = await app.CreateUserAsync(Email("generic"), RoleKeys.Worker);
        var client = app.NewClient();
        var wrong = await client.LoginAsync(user.Email!, "Wrong-Pass-1");
        var unknown = await client.LoginAsync(Email("nobody"));
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, unknown.StatusCode);
        Assert.Equal(await wrong.Content.ReadAsStringAsync(), await unknown.Content.ReadAsStringAsync());
    }

    [Fact]
    public async Task Login_sets_an_HttpOnly_cookie_and_me_returns_roles_but_never_secrets()
    {
        var user = await app.CreateUserAsync(Email("worker"), RoleKeys.Worker);
        var client = app.NewClient();
        var login = await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var cookie = login.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("safepermit.auth="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        var meResponse = await client.GetAsync("/api/auth/me");
        var json = await meResponse.Content.ReadAsStringAsync();
        Assert.Equal(HttpStatusCode.OK, meResponse.StatusCode);
        var me = JsonSerializer.Deserialize<JsonElement>(json);
        Assert.Equal("WORKER", me.GetProperty("roles")[0].GetProperty("key").GetString());
        Assert.Equal("worker", me.GetProperty("workspaces")[0].GetString());
        foreach (var secret in new[] { "hash", "securityStamp", "passwordHash", "Test-Pass" })
            Assert.DoesNotContain(secret, json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Anonymous_requests_get_401_not_a_redirect_and_unsafe_requests_need_the_csrf_token()
    {
        var client = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);
        var noToken = await client.PostWithoutTokenAsync("/api/auth/login", new { email = "a@example.test", password = "x" });
        Assert.Equal(HttpStatusCode.BadRequest, noToken.StatusCode);
        var user = await app.CreateUserAsync(Email("csrf"), RoleKeys.Worker);
        await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostWithoutTokenAsync("/api/auth/logout", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/auth/logout")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Account_locks_after_repeated_failures_even_for_the_right_password()
    {
        var user = await app.CreateUserAsync(Email("lock"), RoleKeys.Worker);
        var client = app.NewClient();
        for (var i = 0; i < 5; i++) Assert.Equal(HttpStatusCode.Unauthorized, (await client.LoginAsync(user.Email!, "Wrong-Pass-" + i)).StatusCode);
        var correct = await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.Unauthorized, correct.StatusCode);
        Assert.Equal("INVALID_CREDENTIALS", await correct.ErrorCodeAsync());
    }

    [Fact]
    public async Task First_login_password_change_is_enforced_then_old_password_stops_working()
    {
        var user = await app.CreateUserAsync(Email("first"), RoleKeys.Worker, mustChangePassword: true);
        var client = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(user.Email!)).StatusCode);
        var blocked = await client.GetAsync("/api/auth/workspace/worker");
        Assert.Equal(HttpStatusCode.Forbidden, blocked.StatusCode);
        Assert.Equal("PASSWORD_CHANGE_REQUIRED", await blocked.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);

        var same = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = AppFixture.StrongPassword });
        Assert.Equal("PASSWORD_REUSED", await same.ErrorCodeAsync());
        var weak = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "short" });
        Assert.Equal(HttpStatusCode.BadRequest, weak.StatusCode);
        var wrongCurrent = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = "Not-The-Pass-1", newPassword = "Brand-New-Pass-9" });
        Assert.Equal("CURRENT_PASSWORD_INCORRECT", await wrongCurrent.ErrorCodeAsync());
        // still pending after every failed attempt
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);

        var changed = await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Brand-New-Pass-9" });
        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);

        var fresh = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await fresh.LoginAsync(user.Email!, AppFixture.StrongPassword)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await fresh.LoginAsync(user.Email!, "Brand-New-Pass-9")).StatusCode);
    }

    [Fact]
    public async Task Each_role_opens_only_its_own_workspace()
    {
        var cases = new[]
        {
            (RoleKeys.Worker, "worker"), (RoleKeys.Supervisor, "supervisor"), (RoleKeys.SafetyOfficer, "safety"),
            (RoleKeys.Admin, "admin"), (RoleKeys.SystemAdmin, "admin"),
        };
        foreach (var (role, own) in cases)
        {
            var user = await app.CreateUserAsync(Email(role.ToLowerInvariant()), role);
            var client = app.NewClient();
            await client.LoginAsync(user.Email!);
            foreach (var workspace in new[] { "worker", "supervisor", "safety", "admin" })
            {
                var response = await client.GetAsync("/api/auth/workspace/" + workspace);
                Assert.Equal(workspace == own ? HttpStatusCode.OK : HttpStatusCode.Forbidden, response.StatusCode);
            }
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/auth/workspace/owner")).StatusCode);
        }
    }

    [Fact]
    public async Task A_user_without_any_role_opens_nothing()
    {
        var user = await app.CreateUserAsync(Email("norole"));
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        foreach (var workspace in new[] { "worker", "supervisor", "safety", "admin" })
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/auth/workspace/" + workspace)).StatusCode);
    }

    [Fact]
    public async Task Disabling_an_account_ends_its_existing_session_on_the_next_request()
    {
        var user = await app.CreateUserAsync(Email("disable"), RoleKeys.Worker);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);
        await app.SetStatusAsync(user.Id, "DISABLED");
        var after = await client.GetAsync("/api/auth/workspace/worker");
        Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);
        Assert.Equal("ACCOUNT_INACTIVE", await after.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(user.Email!)).StatusCode);
    }

    [Fact]
    public async Task Site_scoped_grants_need_an_active_membership_and_site_and_never_make_an_admin()
    {
        var ok = await app.CreateUserAsync(Email("scoped"));
        await app.GrantThroughMembershipAsync(ok, RoleKeys.Worker);
        var inactiveSite = await app.CreateUserAsync(Email("inactive-site"));
        await app.GrantThroughMembershipAsync(inactiveSite, RoleKeys.Worker, siteActive: false);
        var inactiveMembership = await app.CreateUserAsync(Email("inactive-membership"));
        await app.GrantThroughMembershipAsync(inactiveMembership, RoleKeys.Worker, membershipStatus: "SUSPENDED");
        var siteAdmin = await app.CreateUserAsync(Email("site-admin"));
        await app.GrantThroughMembershipAsync(siteAdmin, RoleKeys.Admin);
        var companyAdmin = await app.CreateUserAsync(Email("company-admin"));
        await app.GrantThroughMembershipAsync(companyAdmin, RoleKeys.Admin, scopeToSite: false);

        async Task<HttpStatusCode> Open(User u, string workspace)
        {
            var client = app.NewClient();
            await client.LoginAsync(u.Email!);
            return (await client.GetAsync("/api/auth/workspace/" + workspace)).StatusCode;
        }
        Assert.Equal(HttpStatusCode.OK, await Open(ok, "worker"));
        Assert.Equal(HttpStatusCode.Forbidden, await Open(inactiveSite, "worker"));
        Assert.Equal(HttpStatusCode.Forbidden, await Open(inactiveMembership, "worker"));
        Assert.Equal(HttpStatusCode.Forbidden, await Open(siteAdmin, "admin"));
        Assert.Equal(HttpStatusCode.OK, await Open(companyAdmin, "admin"));
    }

    [Fact]
    public async Task Reference_data_seeding_is_idempotent_and_the_roles_exist_once()
    {
        using var scope = app.Services.CreateScope();
        var seeder = scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var before = (await db.Roles.CountAsync(), await db.Permissions.CountAsync(), await db.RolePermissions.CountAsync());
        var again = await seeder.SeedAsync();
        Assert.Equal((0, 0, 0), again);
        Assert.Equal(before, (await db.Roles.CountAsync(), await db.Permissions.CountAsync(), await db.RolePermissions.CountAsync()));
        Assert.Equal(6, before.Item1);
        Assert.Equal(new[] { "ORG_ADMIN", "PLATFORM_OWNER", "SAFETY_MANAGER", "SITE_SUPERVISOR", "SYSTEM_ADMIN", "WORKER" }, await db.Roles.OrderBy(r => r.Key).Select(r => r.Key).ToArrayAsync());
    }

    [Fact]
    public async Task First_admin_command_refuses_on_a_database_that_already_has_users()
    {
        await app.CreateUserAsync(Email("existing"));
        using var scope = app.Services.CreateScope();
        var output = new StringWriter();
        var code = await InstallerCommands.CreateFirstAdminAsync(scope.ServiceProvider, new StringReader("a@example.test\nA Name\n"), output, _ => "Test-Pass-1234", null);
        Assert.Equal(1, code);
        Assert.Contains("already has users", output.ToString());
    }
}

/// <summary>Needs an EMPTY database, so it runs against its own factory instance.</summary>
public sealed class FirstAdminTests : IClassFixture<EmptyDatabaseFixture>
{
    private readonly EmptyDatabaseFixture _app;
    public FirstAdminTests(EmptyDatabaseFixture app) => _app = app;

    [Fact]
    public async Task First_admin_command_creates_exactly_one_active_system_admin_with_an_audit_record()
    {
        using var scope = _app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.False(await db.Users.AnyAsync(u => u.Email == "first.admin@example.test"));
        Assert.False(await db.Users.AnyAsync(), "this fixture must start with an empty users table");
        var output = new StringWriter();
        var code = await InstallerCommands.CreateFirstAdminAsync(scope.ServiceProvider, new StringReader("first.admin@example.test\nFirst Admin\n"), output, _ => "Test-Pass-1234", null);
        Assert.Equal(0, code);
        var admin = await db.Users.SingleAsync();
        Assert.Equal("ACTIVE", admin.Status);
        Assert.False(admin.MustChangePassword);
        Assert.NotNull(admin.PasswordHash);
        Assert.NotEqual("Test-Pass-1234", admin.PasswordHash);
        Assert.Single(await db.UserRoles.Where(r => r.UserId == admin.Id).ToListAsync());
        Assert.True(await db.AuditLogs.AnyAsync(a => a.Action == "FIRST_ADMIN_CREATED" && a.ActorUserId == admin.Id));
        // a second run is refused
        var second = await InstallerCommands.CreateFirstAdminAsync(scope.ServiceProvider, new StringReader("x@example.test\nX\n"), new StringWriter(), _ => "Test-Pass-1234", null);
        Assert.Equal(1, second);
    }
}
