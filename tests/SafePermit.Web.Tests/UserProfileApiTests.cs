using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class UserProfileApiTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";
    private static string Number(string prefix) => prefix + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();

    private async Task<HttpClient> AdminAsync()
    {
        var admin = await app.CreateUserAsync(Email("profile-admin"), RoleKeys.Admin);
        var client = app.NewClient();
        await client.LoginAsync(admin.Email!);
        return client;
    }

    private static async Task<JsonElement> Json(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    [Fact]
    public async Task Create_stores_profile_fields_and_rejects_bad_phone_duplicate_employee_id_and_bad_status()
    {
        var admin = await AdminAsync();
        var number = Number("WRK");
        var created = await admin.PostJsonAsync("/api/admin/users", new { fullName = "Profile Worker", email = Email("pw"), role = RoleKeys.Worker, employeeNumber = number, phone = "+962 7 9000 1101", jobTitle = "Maintenance", status = "ACTIVE" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var user = (await Json(created)).GetProperty("user");
        Assert.Equal(number, user.GetProperty("employeeNumber").GetString());
        Assert.Equal("Maintenance", user.GetProperty("jobTitle").GetString());
        Assert.Equal("+962 7 9000 1101", user.GetProperty("phone").GetString());
        Assert.Equal(JsonValueKind.Null, user.GetProperty("siteId").ValueKind);

        Assert.Equal("EMPLOYEE_NUMBER_IN_USE", await (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Dup Number", email = Email("dn"), role = RoleKeys.Worker, employeeNumber = number })).ErrorCodeAsync());
        Assert.Equal("INVALID_PHONE", await (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Bad Phone", email = Email("bp"), role = RoleKeys.Worker, phone = "12ab" })).ErrorCodeAsync());
        Assert.Equal("INVALID_STATUS", await (await admin.PostJsonAsync("/api/admin/users", new { fullName = "Bad Status", email = Email("bs"), role = RoleKeys.Worker, status = "DISABLED" })).ErrorCodeAsync());

        var inactive = await Json(await admin.PostJsonAsync("/api/admin/users", new { fullName = "Starts Inactive", email = Email("si"), role = RoleKeys.Worker, status = "INACTIVE" }));
        Assert.Equal("INACTIVE", inactive.GetProperty("user").GetProperty("status").GetString());
        var email = inactive.GetProperty("user").GetProperty("email").GetString()!;
        var temporary = inactive.GetProperty("temporaryPassword").GetString()!;
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(email, temporary)).StatusCode); // an inactive account cannot sign in

        var list = await Json(await admin.GetAsync($"/api/admin/users?q={number}&pageSize=500"));
        Assert.Equal(1, list.GetProperty("total").GetInt32());
        Assert.Equal(500, list.GetProperty("pageSize").GetInt32());
    }

    [Fact]
    public async Task Update_changes_profile_role_site_and_status_together_and_never_the_email()
    {
        var admin = await AdminAsync();
        var siteA = await app.CreateSiteAsync();
        var siteB = await app.CreateSiteAsync();
        var created = await Json(await admin.PostJsonAsync("/api/admin/users", new { fullName = "Move Me", email = Email("move"), role = RoleKeys.Worker, siteId = siteA, employeeNumber = Number("MOV") }));
        var id = created.GetProperty("user").GetProperty("id").GetString()!;
        var email = created.GetProperty("user").GetProperty("email").GetString()!;
        Assert.Equal(siteA, created.GetProperty("user").GetProperty("siteId").GetString());

        // profile-only edit with the same role and site: the grant stays as it is
        var profile = await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "Move Me Renamed", role = RoleKeys.Worker, siteId = siteA, phone = "0790001234", jobTitle = "Welding", status = "ACTIVE" });
        Assert.Equal(HttpStatusCode.OK, profile.StatusCode);
        var after = await Json(profile);
        Assert.Equal("Move Me Renamed", after.GetProperty("fullName").GetString());
        Assert.Equal(email, after.GetProperty("email").GetString());
        Assert.Equal(siteA, after.GetProperty("siteId").GetString());

        // role and site change leaves exactly one role
        var moved = await Json(await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "Move Me Renamed", role = RoleKeys.Supervisor, siteId = siteB, status = "ACTIVE" }));
        Assert.Equal(1, moved.GetProperty("roles").GetArrayLength());
        Assert.Equal("SITE_SUPERVISOR", moved.GetProperty("roles")[0].GetProperty("key").GetString());
        Assert.Equal(siteB, moved.GetProperty("siteId").GetString());

        // an Admin works company-wide
        Assert.Equal("ADMIN_NOT_SITE_SCOPED", await (await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "Move Me Renamed", role = RoleKeys.Admin, siteId = siteB, status = "ACTIVE" })).ErrorCodeAsync());
        var company = await Json(await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "Move Me Renamed", role = RoleKeys.Admin, status = "ACTIVE" }));
        Assert.Equal(JsonValueKind.Null, company.GetProperty("siteId").ValueKind);
        Assert.Equal("ORG_ADMIN", company.GetProperty("roles")[0].GetProperty("key").GetString());

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "X", role = RoleKeys.Worker, status = "ACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/admin/users/{id}", new { fullName = "Valid Name", role = RoleKeys.SystemAdmin, status = "ACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PutJsonAsync("/api/admin/users/no-such-id", new { fullName = "Valid Name", role = RoleKeys.Worker, status = "ACTIVE" })).StatusCode);
    }

    [Fact]
    public async Task Update_blocks_the_caller_and_the_installer_admin_and_a_status_change_ends_sessions()
    {
        var admin = await AdminAsync();
        var installer = await app.CreateUserAsync(Email("profile-installer"), RoleKeys.SystemAdmin);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.PutJsonAsync($"/api/admin/users/{installer.Id}", new { fullName = "Installer Admin", role = RoleKeys.Worker, status = "ACTIVE" })).StatusCode);

        var target = await app.CreateUserAsync(Email("profile-target"), RoleKeys.Worker);
        var session = app.NewClient();
        await session.LoginAsync(target.Email!);
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/auth/me")).StatusCode);
        // a profile-only edit keeps the session
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}", new { fullName = "Renamed Target", role = RoleKeys.Worker, status = "ACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await session.GetAsync("/api/auth/me")).StatusCode);
        // blocking ends it
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/admin/users/{target.Id}", new { fullName = "Renamed Target", role = RoleKeys.Worker, status = "BLOCKED" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await session.GetAsync("/api/auth/me")).StatusCode);
    }
}
