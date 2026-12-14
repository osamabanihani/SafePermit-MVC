using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class SitesApiTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";
    private static string Code(string prefix) => (prefix + Guid.NewGuid().ToString("N")[..6]).ToUpperInvariant();

    private async Task<HttpClient> SignedInAsync(string role)
    {
        var user = await app.CreateUserAsync(Email("sites-" + role.ToLowerInvariant()), role);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return client;
    }

    private static async Task<JsonElement> JsonOf(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    [Fact]
    public async Task Reading_needs_a_role_and_changing_needs_an_admin_with_site_manage()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/sites")).StatusCode);
        var body = new { name = "Denied Site", code = Code("DEN") };
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().PostJsonAsync("/api/sites", body)).StatusCode);
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer })
        {
            var client = await SignedInAsync(role);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sites")).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostJsonAsync("/api/sites", body)).StatusCode);
        }
        var noRole = await app.CreateUserAsync(Email("sites-norole"));
        var none = app.NewClient();
        await none.LoginAsync(noRole.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await none.GetAsync("/api/sites")).StatusCode);
    }

    [Fact]
    public async Task An_admin_creates_updates_and_deactivates_sites_and_areas_with_unique_codes()
    {
        var admin = await SignedInAsync(RoleKeys.Admin);
        var siteCode = Code("SITE");
        var created = await admin.PostJsonAsync("/api/sites", new { name = "Factory Test", code = siteCode.ToLowerInvariant(), description = "Main plant", status = "ACTIVE" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var site = await JsonOf(created);
        Assert.Equal(siteCode, site.GetProperty("code").GetString()); // stored upper-case
        var siteId = site.GetProperty("id").GetString()!;

        Assert.Equal("SITE_CODE_IN_USE", await (await admin.PostJsonAsync("/api/sites", new { name = "Other", code = siteCode.ToLowerInvariant() })).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/sites", new { name = "X", code = Code("SHORT") })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostJsonAsync("/api/sites", new { name = "Bad Status", code = Code("BAD"), status = "PAUSED" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostWithoutTokenAsync("/api/sites", new { name = "No Token", code = Code("NTK") })).StatusCode);

        var areaCode = Code("AREA");
        var area = await admin.PostJsonAsync($"/api/sites/{siteId}/areas", new { name = "Electrical Room", code = areaCode });
        Assert.Equal(HttpStatusCode.Created, area.StatusCode);
        var areaId = (await JsonOf(area)).GetProperty("id").GetString()!;
        Assert.Equal("AREA_CODE_IN_USE", await (await admin.PostJsonAsync($"/api/sites/{siteId}/areas", new { name = "Duplicate", code = areaCode.ToLowerInvariant() })).ErrorCodeAsync());

        // another site: the area code is unique across the company, so it cannot be reused there either
        var second = await JsonOf(await admin.PostJsonAsync("/api/sites", new { name = "Plant Two", code = Code("TWO") }));
        var secondId = second.GetProperty("id").GetString()!;
        Assert.Equal("AREA_CODE_IN_USE", await (await admin.PostJsonAsync($"/api/sites/{secondId}/areas", new { name = "Same Code", code = areaCode })).ErrorCodeAsync());

        // move the area to the second site and rename it
        var moved = await admin.PutJsonAsync($"/api/areas/{areaId}", new { name = "Electrical Room 2", code = areaCode, status = "ACTIVE", siteId = secondId });
        Assert.Equal(HttpStatusCode.OK, moved.StatusCode);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            Assert.Equal(secondId, (await db.WorkAreas.SingleAsync(a => a.Id == areaId)).SiteId);
            Assert.True(await db.AuditLogs.AnyAsync(l => l.Action == "SITE_CREATED" && l.EntityId == siteId));
        }
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PutJsonAsync($"/api/areas/{areaId}", new { name = "Lost", code = areaCode, siteId = "no-such-site" })).StatusCode);

        // deactivate: hidden from a worker, still listed for the admin
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/sites/{siteId}/status", new { status = "INACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await admin.PutJsonAsync($"/api/areas/{areaId}/status", new { status = "INACTIVE" })).StatusCode);
        var worker = await SignedInAsync(RoleKeys.Worker);
        var workerView = await JsonOf(await worker.GetAsync("/api/sites?includeInactive=true"));
        Assert.DoesNotContain(workerView.EnumerateArray(), s => s.GetProperty("id").GetString() == siteId);
        var secondForWorker = workerView.EnumerateArray().Single(s => s.GetProperty("id").GetString() == secondId);
        Assert.Empty(secondForWorker.GetProperty("areas").EnumerateArray()); // the inactive area is hidden too
        var adminView = await JsonOf(await admin.GetAsync("/api/sites?includeInactive=true"));
        Assert.Contains(adminView.EnumerateArray(), s => s.GetProperty("id").GetString() == siteId && s.GetProperty("status").GetString() == "INACTIVE");
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PutJsonAsync($"/api/sites/{siteId}/status", new { status = "WHATEVER" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await admin.PutJsonAsync("/api/sites/no-such/status", new { status = "ACTIVE" })).StatusCode);
    }
}

/// <summary>Needs a database with no organization yet, so it uses its own throwaway database.</summary>
public sealed class FreshOrganizationFixture : AppFixture;

public sealed class OrganizationCreationTests(FreshOrganizationFixture app) : IClassFixture<FreshOrganizationFixture>
{
    [Fact]
    public async Task The_first_site_creates_exactly_one_neutral_organization_record()
    {
        var admin = await app.CreateUserAsync($"org-admin-{Guid.NewGuid().ToString("N")[..6]}@example.test", RoleKeys.Admin);
        var client = app.NewClient();
        await client.LoginAsync(admin.Email!);
        using (var scope = app.Services.CreateScope())
            Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Organizations.CountAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/sites")).StatusCode);
        using (var scope = app.Services.CreateScope())
            Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Organizations.CountAsync()); // reading creates nothing
        Assert.Equal(HttpStatusCode.Created, (await client.PostJsonAsync("/api/sites", new { name = "First Site", code = "FIRST" })).StatusCode);
        Assert.Equal(HttpStatusCode.Created, (await client.PostJsonAsync("/api/sites", new { name = "Second Site", code = "SECOND" })).StatusCode);
        using var check = app.Services.CreateScope();
        var db = check.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var organization = await db.Organizations.SingleAsync();
        Assert.Equal("Company", organization.DisplayName);
        Assert.Equal(2, await db.Sites.CountAsync(s => s.OrganizationId == organization.Id));
    }
}
