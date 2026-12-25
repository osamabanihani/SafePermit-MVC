using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class WorkspacePageTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";

    [Fact]
    public async Task Mixed_case_workspace_routes_keep_the_same_live_role_boundary()
    {
        var roles = new[] { ("worker", RoleKeys.Worker), ("supervisor", RoleKeys.Supervisor),
            ("safety", RoleKeys.SafetyOfficer), ("admin", RoleKeys.Admin), ("platform-owner", RoleKeys.PlatformOwner) };
        using var anonymous = app.NewClient();
        foreach (var (workspace, role) in roles)
        {
            var user = await app.CreateUserAsync(Email("mixed-case"), role);
            using var signedIn = app.NewClient();
            await signedIn.LoginAsync(user.Email!);
            foreach (var (target, _) in roles)
            foreach (var prefix in new[] { target.ToUpperInvariant(), char.ToUpperInvariant(target[0]) + target[1..] })
            foreach (var suffix in new[] { "/dashboard/", "/dashboard/index.html" })
            {
                var path = "/" + prefix + suffix;
                using var visitor = await anonymous.GetAsync(path);
                Assert.Equal(HttpStatusCode.Redirect, visitor.StatusCode);
                Assert.Contains("/login/", visitor.Headers.Location!.OriginalString);
                using var response = await signedIn.GetAsync(path);
                Assert.Equal(target == workspace ? HttpStatusCode.OK : HttpStatusCode.Redirect, response.StatusCode);
                if (target != workspace) Assert.Equal($"/{workspace}/dashboard/", response.Headers.Location!.OriginalString);
            }
        }
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/PLATFORM-OWNER/LOGIN/")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync("/platform-owner/owner.js")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/API/permits")).StatusCode);
    }

    [Fact]
    public async Task Public_pages_stay_public_and_tell_the_browser_the_server_is_the_authority()
    {
        var client = app.NewClient();
        var first = await client.GetAsync("/auth/login/");
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Contains(first.Headers.GetValues("Set-Cookie"), c => c.StartsWith("safepermit_mode=server"));
        foreach (var path in new[] { "/", "/shared/js/shared.js", "/pricing/" })
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(path)).StatusCode);
    }

    [Fact]
    public async Task Anonymous_visitors_are_sent_to_sign_in_for_every_workspace()
    {
        var client = app.NewClient();
        foreach (var path in new[] { "/worker/dashboard/", "/supervisor/dashboard/", "/safety/dashboard/", "/admin/dashboard/", "/admin/users/" })
        {
            var response = await client.GetAsync(path);
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            Assert.StartsWith("/auth/login/?reason=sign-in-required", response.Headers.Location!.OriginalString);
        }
    }

    [Fact]
    public async Task A_signed_in_role_gets_its_own_workspace_and_is_redirected_away_from_the_others()
    {
        var worker = await app.CreateUserAsync(Email("page-worker"), RoleKeys.Worker);
        var client = app.NewClient();
        await client.LoginAsync(worker.Email!);
        var own = await client.GetAsync("/worker/dashboard/");
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        Assert.Contains("no-store", own.Headers.CacheControl!.ToString());
        foreach (var other in new[] { "/admin/dashboard/", "/supervisor/dashboard/", "/safety/dashboard/" })
        {
            var response = await client.GetAsync(other);
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            Assert.Equal("/worker/dashboard/", response.Headers.Location!.OriginalString);
        }
        var admin = await app.CreateUserAsync(Email("page-admin"), RoleKeys.Admin);
        var adminClient = app.NewClient();
        await adminClient.LoginAsync(admin.Email!);
        Assert.Equal(HttpStatusCode.OK, (await adminClient.GetAsync("/admin/dashboard/")).StatusCode);
        Assert.Equal(HttpStatusCode.Redirect, (await adminClient.GetAsync("/worker/dashboard/")).StatusCode);
    }

    [Fact]
    public async Task First_login_accounts_are_held_at_the_password_page_and_roleless_accounts_get_403()
    {
        var pending = await app.CreateUserAsync(Email("page-pending"), RoleKeys.Worker, mustChangePassword: true);
        var client = app.NewClient();
        await client.LoginAsync(pending.Email!);
        var held = await client.GetAsync("/worker/dashboard/");
        Assert.Equal(HttpStatusCode.Redirect, held.StatusCode);
        Assert.StartsWith("/auth/reset-password/", held.Headers.Location!.OriginalString);
        var none = await app.CreateUserAsync(Email("page-none"));
        var noneClient = app.NewClient();
        await noneClient.LoginAsync(none.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await noneClient.GetAsync("/worker/dashboard/")).StatusCode);
    }

    [Fact]
    public async Task Disabling_an_account_closes_the_workspace_on_the_next_page_request()
    {
        var user = await app.CreateUserAsync(Email("page-disable"), RoleKeys.Supervisor);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/supervisor/dashboard/")).StatusCode);
        await app.SetStatusAsync(user.Id, "DISABLED");
        var after = await client.GetAsync("/supervisor/dashboard/");
        Assert.Equal(HttpStatusCode.Redirect, after.StatusCode);
        Assert.StartsWith("/auth/login/?reason=account-inactive", after.Headers.Location!.OriginalString);
    }

    private static readonly string[] PlanPages = ["/pricing/", "/pricing/index.html", "/PRICING/", "/request-demo/", "/request-demo/index.html", "/request-demo/?plan=business"];

    private static async Task AssertPlansLinkAsync(HttpClient client, bool shown)
    {
        foreach (var component in new[] { "navbar", "footer" })
        {
            using var response = await client.GetAsync($"/shared/components/{component}.html");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.True(response.Headers.CacheControl?.NoStore, component + " differs by account, so no copy may be kept");
            Assert.Equal(shown, (await response.Content.ReadAsStringAsync()).Contains("data-sp-nav-pricing"));
        }
    }

    private async Task<HttpClient> SignedInAsync(string tag, string? role = null, bool mustChangePassword = false)
    {
        var user = role is null ? await app.CreateUserAsync(Email(tag)) : await app.CreateUserAsync(Email(tag), role, mustChangePassword: mustChangePassword);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return client;
    }

    [Fact]
    public async Task Plans_and_the_request_page_are_for_visitors_the_company_Admin_and_the_platform_owner()
    {
        using var visitor = app.NewClient();
        using var admin = await SignedInAsync("plans-admin", RoleKeys.Admin);
        using var systemAdmin = await SignedInAsync("plans-system", RoleKeys.SystemAdmin);
        using var owner = await SignedInAsync("plans-owner", RoleKeys.PlatformOwner);
        foreach (var client in new[] { visitor, admin, systemAdmin, owner })
        {
            foreach (var path in PlanPages) Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(path)).StatusCode);
            await AssertPlansLinkAsync(client, shown: true);
        }
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "worker")]
    [InlineData(RoleKeys.Supervisor, "supervisor")]
    [InlineData(RoleKeys.SafetyOfficer, "safety")]
    public async Task Other_signed_in_roles_get_neither_the_plans_link_nor_the_pages(string role, string workspace)
    {
        using var client = await SignedInAsync("plans-other", role);
        foreach (var path in PlanPages)
        {
            using var response = await client.GetAsync(path);
            Assert.Equal(HttpStatusCode.Redirect, response.StatusCode);
            Assert.Equal($"/{workspace}/dashboard/", response.Headers.Location!.OriginalString);
        }
        await AssertPlansLinkAsync(client, shown: false);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/about/")).StatusCode);
    }

    [Fact]
    public async Task Plans_follow_the_live_account_for_roleless_first_login_and_disabled_accounts()
    {
        using var none = await SignedInAsync("plans-none");
        var home = await none.GetAsync("/pricing/");
        Assert.Equal(HttpStatusCode.Redirect, home.StatusCode);
        Assert.Equal("/", home.Headers.Location!.OriginalString);
        await AssertPlansLinkAsync(none, shown: false);

        using var pending = await SignedInAsync("plans-pending", RoleKeys.Worker, mustChangePassword: true);
        Assert.Equal(HttpStatusCode.Redirect, (await pending.GetAsync("/pricing/")).StatusCode);
        await AssertPlansLinkAsync(pending, shown: false);

        // A disabled account is no longer signed in to anything: it is a visitor.
        var user = await app.CreateUserAsync(Email("plans-disabled"), RoleKeys.Worker);
        using var disabled = app.NewClient();
        await disabled.LoginAsync(user.Email!);
        await app.SetStatusAsync(user.Id, "DISABLED");
        Assert.Equal(HttpStatusCode.OK, (await disabled.GetAsync("/pricing/")).StatusCode);
    }
}

[Collection("app")]
public sealed class UsersApiTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";

    private async Task<HttpClient> AdminAsync()
    {
        var admin = await app.CreateUserAsync(Email("api-admin"), RoleKeys.Admin);
        var client = app.NewClient();
        await client.LoginAsync(admin.Email!);
        return client;
    }

    [Fact]
    public async Task Only_a_company_admin_can_use_the_employee_api()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/admin/users")).StatusCode);
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer })
        {
            var user = await app.CreateUserAsync(Email("api-" + role.ToLowerInvariant()), role);
            var client = app.NewClient();
            await client.LoginAsync(user.Email!);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/admin/users")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostJsonAsync("/api/admin/users", new { fullName = "X Y", email = Email("x"), role = RoleKeys.Worker })).StatusCode);
        }
        var siteAdmin = await app.CreateUserAsync(Email("api-site-admin"));
        await app.GrantThroughMembershipAsync(siteAdmin, RoleKeys.Admin);
        var siteClient = app.NewClient();
        await siteClient.LoginAsync(siteAdmin.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await siteClient.GetAsync("/api/admin/users")).StatusCode);
    }

    [Fact]
    public async Task Creating_an_employee_returns_a_one_time_temporary_password_that_must_be_changed()
    {
        var admin = await AdminAsync();
        var email = Email("new-worker");
        var response = await admin.PostJsonAsync("/api/admin/users", new { fullName = "New Worker", email, role = RoleKeys.Worker, organizationId = "ignored-forged-value" });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var temporary = body.GetProperty("temporaryPassword").GetString()!;
        Assert.Equal(12, temporary.Length);
        Assert.True(body.GetProperty("user").GetProperty("mustChangePassword").GetBoolean());

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            Assert.Equal(0, await db.OrganizationMemberships.CountAsync(m => m.User.Email == email));
            var stored = await db.Users.SingleAsync(u => u.Email == email);
            Assert.DoesNotContain(temporary, stored.PasswordHash);
            Assert.False(await db.AuditLogs.AnyAsync(a => a.NewValues != null && a.NewValues.Contains(temporary)));
            Assert.True(await db.AuditLogs.AnyAsync(a => a.Action == "USER_CREATED" && a.EntityId == stored.Id));
        }

        var employee = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await employee.LoginAsync(email, temporary)).StatusCode);
        Assert.Equal("PASSWORD_CHANGE_REQUIRED", await (await employee.GetAsync("/api/auth/workspace/worker")).ErrorCodeAsync());
        // The list never shows the password.
        var list = await (await admin.GetAsync("/api/admin/users?q=new-worker")).Content.ReadAsStringAsync();
        Assert.DoesNotContain(temporary, list);
        Assert.DoesNotContain("passwordHash", list, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Invalid_creations_are_refused()
    {
        var admin = await AdminAsync();
        var email = Email("dup");
        Assert.Equal(HttpStatusCode.Created, (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Dup One", email, role = RoleKeys.Worker })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Dup Two", email, role = RoleKeys.Worker })).StatusCode);
        var system = await admin.PostJsonAsync("/api/admin/users", new { fullName = "Sys Admin", email = Email("sys"), role = RoleKeys.SystemAdmin });
        Assert.Equal("ROLE_NOT_ASSIGNABLE", await system.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/admin/users", new { fullName = "No Role", email = Email("norole"), role = "NOPE" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Bad Mail", email = "not-an-email", role = RoleKeys.Worker })).StatusCode);
        var inactive = await app.CreateSiteAsync(active: false);
        Assert.Equal("SITE_NOT_AVAILABLE", await (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Bad Site", email = Email("badsite"), role = RoleKeys.Worker, siteId = inactive })).ErrorCodeAsync());
        var active = await app.CreateSiteAsync();
        Assert.Equal("ADMIN_NOT_SITE_SCOPED", await (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Site Admin", email = Email("siteadm"), role = RoleKeys.Admin, siteId = active })).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostWithoutTokenAsync("/api/admin/users", new { fullName = "No Token", email = Email("notoken"), role = RoleKeys.Worker })).StatusCode);
    }

    [Fact]
    public async Task A_site_scoped_employee_gets_a_membership_derived_from_the_site()
    {
        var admin = await AdminAsync();
        var siteId = await app.CreateSiteAsync();
        var email = Email("site-supervisor");
        var created = await admin.PostJsonAsync("/api/admin/users", new { fullName = "Site Supervisor", email, role = RoleKeys.Supervisor, siteId });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var temporary = (await created.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("temporaryPassword").GetString()!;
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var user = await db.Users.SingleAsync(u => u.Email == email);
        var membership = await db.OrganizationMemberships.SingleAsync(m => m.UserId == user.Id);
        var site = await db.Sites.SingleAsync(s => s.Id == siteId);
        Assert.Equal(site.OrganizationId, membership.OrganizationId);
        Assert.Equal(siteId, (await db.MembershipRoles.SingleAsync(r => r.MembershipId == membership.Id)).SiteId);
        var employee = app.NewClient();
        await employee.LoginAsync(email, temporary);
        await employee.PostJsonAsync("/api/auth/change-password", new { currentPassword = temporary, newPassword = "Chosen-Pass-77" });
        Assert.Equal(HttpStatusCode.OK, (await employee.GetAsync("/api/auth/workspace/supervisor")).StatusCode);
    }

    [Fact]
    public async Task Changing_a_role_moves_the_workspace_and_protects_the_caller_and_the_installer_admin()
    {
        var admin = await AdminAsync();
        var target = await app.CreateUserAsync(Email("role-target"), RoleKeys.Worker);
        var targetClient = app.NewClient();
        await targetClient.LoginAsync(target.Email!);
        Assert.Equal(HttpStatusCode.OK, (await targetClient.GetAsync("/api/auth/workspace/worker")).StatusCode);

        var changed = await admin.PutJsonAsync($"/api/admin/users/{target.Id}/role", new { role = RoleKeys.SafetyOfficer });
        Assert.Equal(HttpStatusCode.OK, changed.StatusCode);
        // the old session ends (security stamp) and the new role opens only the new workspace
        Assert.Equal(HttpStatusCode.Unauthorized, (await targetClient.GetAsync("/api/auth/workspace/safety")).StatusCode);
        var again = app.NewClient();
        await again.LoginAsync(target.Email!);
        Assert.Equal(HttpStatusCode.OK, (await again.GetAsync("/api/auth/workspace/safety")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await again.GetAsync("/api/auth/workspace/worker")).StatusCode);

        var installer = await app.CreateUserAsync(Email("installer"), RoleKeys.SystemAdmin);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutJsonAsync($"/api/admin/users/{installer.Id}/role", new { role = RoleKeys.Worker })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutJsonAsync($"/api/admin/users/{installer.Id}/status", new { status = "INACTIVE" })).StatusCode);

        var self = await AdminSelfAsync();
        Assert.Equal("OWN_ACCOUNT", await (await self.client.PutJsonAsync($"/api/admin/users/{self.id}/status", new { status = "INACTIVE" })).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}/role", new { role = RoleKeys.SystemAdmin })).StatusCode);
    }

    private async Task<(HttpClient client, string id)> AdminSelfAsync()
    {
        var admin = await app.CreateUserAsync(Email("self-admin"), RoleKeys.Admin);
        var client = app.NewClient();
        await client.LoginAsync(admin.Email!);
        return (client, admin.Id);
    }

    [Fact]
    public async Task Disabling_and_enabling_an_account_and_resetting_its_password()
    {
        var admin = await AdminAsync();
        var target = await app.CreateUserAsync(Email("status-target"), RoleKeys.Worker);
        var session = app.NewClient();
        await session.LoginAsync(target.Email!);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}/status", new { status = "BLOCKED" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(target.Email!)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}/status", new { status = "ACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.NewClient().LoginAsync(target.Email!)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}/status", new { status = "WHATEVER" })).StatusCode);

        var reset = await admin.PostJsonAsync($"/api/admin/users/{target.Id}/reset-password");
        Assert.Equal(HttpStatusCode.OK, reset.StatusCode);
        var temporary = (await reset.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("temporaryPassword").GetString()!;
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(target.Email!)).StatusCode);
        var fresh = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await fresh.LoginAsync(target.Email!, temporary)).StatusCode);
        Assert.Equal("PASSWORD_CHANGE_REQUIRED", await (await fresh.GetAsync("/api/auth/workspace/worker")).ErrorCodeAsync());
    }
}

public static class PutExtensions
{
    public static async Task<HttpResponseMessage> PutJsonAsync(this HttpClient client, string path, object body)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(HttpMethod.Put, path) { Content = JsonContent.Create(body) };
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }
}

[Collection("app")]
public sealed class FirstLoginAndIdentityCookieTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";

    [Fact]
    public async Task First_login_accepts_only_a_new_password_once_and_rejects_the_temporary_one()
    {
        var user = await app.CreateUserAsync(Email("initial"), RoleKeys.Worker, mustChangePassword: true);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/set-initial-password", new { newPassword = "short" })).StatusCode);
        Assert.Equal("PASSWORD_REUSED", await (await client.PostJsonAsync("/api/auth/set-initial-password", new { newPassword = AppFixture.StrongPassword })).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);
        var done = await client.PostJsonAsync("/api/auth/set-initial-password", new { newPassword = "Chosen-First-55" });
        Assert.Equal(HttpStatusCode.OK, done.StatusCode);
        Assert.False((await done.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("mustChangePassword").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/workspace/worker")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await client.PostJsonAsync("/api/auth/set-initial-password", new { newPassword = "Another-Pass-66" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(user.Email!)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.NewClient().LoginAsync(user.Email!, "Chosen-First-55")).StatusCode);
    }

    [Fact]
    public async Task The_display_identity_cookie_is_readable_carries_no_secret_and_is_removed_on_logout()
    {
        var user = await app.CreateUserAsync(Email("cookie"), RoleKeys.Supervisor);
        var client = app.NewClient();
        var login = await client.LoginAsync(user.Email!);
        var cookie = login.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("safepermit_identity="));
        Assert.DoesNotContain("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        var value = cookie["safepermit_identity=".Length..].Split(';')[0].Replace('-', '+').Replace('_', '/');
        value = value.PadRight(value.Length + (4 - value.Length % 4) % 4, '=');
        var json = System.Text.Encoding.UTF8.GetString(Convert.FromBase64String(value));
        var identity = JsonSerializer.Deserialize<JsonElement>(json);
        Assert.Equal(user.Email, identity.GetProperty("email").GetString());
        Assert.Equal("supervisor", identity.GetProperty("workspaces")[0].GetString());
        foreach (var secret in new[] { "hash", "stamp", "Test-Pass" }) Assert.DoesNotContain(secret, json, StringComparison.OrdinalIgnoreCase);
        var logout = await client.PostJsonAsync("/api/auth/logout");
        Assert.Contains(logout.Headers.GetValues("Set-Cookie"), c => c.StartsWith("safepermit_identity=") && c.Contains("expires=", StringComparison.OrdinalIgnoreCase));
    }
}
