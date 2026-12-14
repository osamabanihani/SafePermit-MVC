using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Signed permit QR codes: only the server can issue one, a scan shows live standing without any personal data, and a forged code verifies as nothing.</summary>
[Collection("app")]
public sealed class PermitQrTests(AppFixture app)
{
    private async Task<(string PermitId, HttpClient Worker, User WorkerUser)> ActivePermitAsync(string status = "ACTIVE")
    {
        var (siteId, areaId, typeId) = await app.CreateScopeAsync();
        var email = $"qr-{Guid.NewGuid():N}@t.test";
        var worker = await app.CreateUserAsync(email, RoleKeys.Worker);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.AsNoTracking().SingleAsync(s => s.Id == siteId);
        var permit = new Permit
        {
            OrganizationId = site.OrganizationId, PermitTypeId = typeId, SiteId = siteId, WorkAreaId = areaId, RequestedById = worker.Id, PermitNumber = "PTW-QR-" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant(),
            Title = "Weld a bracket", Description = "Private description that a scan must never show", PlannedStartAt = DateTime.UtcNow.AddHours(-1), PlannedEndAt = DateTime.UtcNow.AddHours(2),
            PlannedWorkerCount = 1, RequiredPpe = "", Status = status,
        };
        db.Permits.Add(permit);
        await db.SaveChangesAsync();
        var client = app.NewClient();
        await client.LoginAsync(email);
        return (permit.Id, client, worker);
    }

    private static string TokenOf(JsonElement qr) => Uri.UnescapeDataString(qr.GetProperty("url").GetString()!.Split("?t=")[1]);

    [Fact]
    public async Task A_worker_gets_a_real_signed_QR_and_a_scan_shows_the_live_standing_without_personal_data()
    {
        var (id, worker, user) = await ActivePermitAsync();
        var response = await worker.GetAsync($"/api/permits/{id}/qr");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var qr = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.StartsWith("<svg", qr.GetProperty("svg").GetString());
        Assert.Contains("/permit-verify/?t=" + id + ".", qr.GetProperty("url").GetString());

        var scan = await app.NewClient().GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(TokenOf(qr)));
        Assert.Equal(HttpStatusCode.OK, scan.StatusCode);
        Assert.Contains("no-store", scan.Headers.CacheControl!.ToString());
        var body = await scan.Content.ReadAsStringAsync();
        var json = JsonDocument.Parse(body).RootElement;
        Assert.True(json.GetProperty("verified").GetBoolean());
        Assert.True(json.GetProperty("authorized").GetBoolean());
        Assert.Equal("ACTIVE", json.GetProperty("status").GetString());
        Assert.DoesNotContain(user.FullName, body);
        Assert.DoesNotContain("Private description", body);
        Assert.DoesNotContain(user.Email!, body);
    }

    [Fact]
    public async Task A_scan_follows_the_permit_it_is_never_a_stored_approval()
    {
        var (id, worker, _) = await ActivePermitAsync();
        var token = TokenOf(await (await worker.GetAsync($"/api/permits/{id}/qr")).Content.ReadFromJsonAsync<JsonElement>());
        async Task<JsonElement> Scan() => await (await app.NewClient().GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(token))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.True((await Scan()).GetProperty("authorized").GetBoolean());
        foreach (var status in new[] { "STOPPED", "EXPIRED", "CLOSED", "CANCELLED" })
        {
            using var scope = app.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, status));
            var view = await Scan();
            Assert.False(view.GetProperty("authorized").GetBoolean(), status);
            Assert.Equal(status, view.GetProperty("status").GetString());
        }
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, "ACTIVE").SetProperty(p => p.PlannedEndAt, DateTime.UtcNow.AddMinutes(-1)));
        }
        Assert.False((await Scan()).GetProperty("authorized").GetBoolean(), "an Active permit past its end time is not authorized");
    }

    [Fact]
    public async Task Forged_altered_and_malformed_codes_verify_as_nothing()
    {
        var (id, worker, _) = await ActivePermitAsync();
        var token = TokenOf(await (await worker.GetAsync($"/api/permits/{id}/qr")).Content.ReadFromJsonAsync<JsonElement>());
        var (otherId, _, _) = await ActivePermitAsync();
        var mac = token[(token.IndexOf('.') + 1)..];
        var client = app.NewClient();
        foreach (var bad in new[] { otherId + "." + mac, id + "." + mac[..^2] + (mac.EndsWith("AA") ? "BB" : "AA"), id + ".", id, "", "abc.def", new string('x', 300), Guid.NewGuid() + ".AAAAAAAAAAAAAAAAAAAAAA" })
        {
            var r = await client.GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(bad));
            Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
            Assert.Equal("NOT_VERIFIED", await r.ErrorCodeAsync());
        }
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/verify/permit")).StatusCode);
        // A genuine signature for a permit that does not exist answers the same way.
        var service = app.Services.GetRequiredService<PermitQrService>();
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(service.Token(Guid.NewGuid().ToString())))).StatusCode);
        Assert.Equal(id, service.Verify(token));
    }

    [Fact]
    public async Task Only_people_who_may_see_the_permit_get_its_QR()
    {
        var (id, _, _) = await ActivePermitAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync($"/api/permits/{id}/qr")).StatusCode);
        var (_, stranger, _) = await ActivePermitAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/permits/{id}/qr")).StatusCode);
    }
}
