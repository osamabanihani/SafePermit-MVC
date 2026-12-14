using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>M3-b1 user-facing gaps: who learns why the structured plan is unavailable, and reading exactly one earlier recorded revision. Disposable database only.</summary>
public sealed partial class PermitsApiTests
{
    private static string[] Labels(JsonElement revision) => revision.GetProperty("points").EnumerateArray().Select(p => p.GetProperty("label").GetString()!).ToArray();

    [Fact]
    public async Task An_earlier_revision_is_read_exactly_as_recorded_by_those_who_may_see_the_isolation_and_nothing_else_is_exposed()
    {
        var f = await ReleasedTaskAsync();
        var (iso, _, _) = await RecordedPlanAsync(f, "First plan");
        var (second, v) = await NewDraftAsync(f, iso, basedOn: 1);
        v = await SaveDraftAsync(f, iso, second, v, Point("Replacement breaker 9Z"));
        await RecordDraftAsync(f, iso, second, v, "Second plan");
        var (third, tv) = await NewDraftAsync(f, iso, basedOn: 2);
        await SaveDraftAsync(f, iso, third, tv, Point("Unrecorded draft point"));
        var (_, otherIso) = await NewIsolationAsync(await ReleasedTaskAsync());
        var before = await PlanCountsAsync(iso);
        var (_, system) = await SignInAsync(RoleKeys.SystemAdmin, "p-hist-system");
        var systemClient = app.NewClient(); await systemClient.LoginAsync(system.Email!);

        foreach (var (client, named) in new[] { (f.Worker, false), (f.Supervisor, false), (f.Safety, true), (f.Admin, true), (systemClient, true) })
        {
            var response = await client.GetAsync(Base(iso) + "/structured/revisions/1");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            Assert.True(response.Headers.CacheControl!.NoStore);
            var text = await response.Content.ReadAsStringAsync();
            Assert.DoesNotContain("Replacement breaker", text); Assert.DoesNotContain("Unrecorded draft", text); Assert.DoesNotContain("draft", text, StringComparison.OrdinalIgnoreCase);
            var body = JsonDocument.Parse(text).RootElement;
            var revision = body.GetProperty("revision");
            Assert.Equal((1, "RECORDED", "First plan"), (revision.GetProperty("revisionNumber").GetInt32(), revision.GetProperty("status").GetString(), revision.GetProperty("recordNote").GetString()));
            Assert.Equal(["Breaker 4A", "Valve V-12"], Labels(revision));
            Assert.Equal(2, body.GetProperty("supersededBy").GetInt32()); Assert.False(body.GetProperty("isCurrent").GetBoolean()); Assert.True(body.GetProperty("recordedNotApproved").GetBoolean());
            var name = revision.GetProperty("recordedByName");
            if (named) Assert.Equal(f.SafetyUser.FullName, name.GetString()); else { Assert.Equal(JsonValueKind.Null, name.ValueKind); Assert.DoesNotContain(f.SafetyUser.FullName, text); }
        }
        var current = await Body(await f.Worker.GetAsync(Base(iso) + "/structured/revisions/2"));
        Assert.True(current.GetProperty("isCurrent").GetBoolean()); Assert.Equal(JsonValueKind.Null, current.GetProperty("supersededBy").ValueKind);

        foreach (var number in new[] { "3", "0", "99" })                                     // the open draft is not a revision
        {
            var missing = await f.Safety.GetAsync(Base(iso) + "/structured/revisions/" + number);
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode); Assert.Equal("REVISION_NOT_FOUND", await missing.ErrorCodeAsync());
        }
        Assert.Equal(HttpStatusCode.NotFound, (await f.Safety.GetAsync(Base(otherIso) + "/structured/revisions/1")).StatusCode);   // numbers never cross records
        var (stranger, _) = await SignInAsync(RoleKeys.Worker, "p-hist-stranger");
        var refused = await stranger.GetAsync(Base(iso) + "/structured/revisions/1");
        Assert.Equal(HttpStatusCode.NotFound, refused.StatusCode); Assert.Equal("RECORD_NOT_FOUND", await refused.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync(Base(iso) + "/structured/revisions/1")).StatusCode);
        Assert.Equal(before, await PlanCountsAsync(iso));                                    // reading writes nothing
    }

    [Fact]
    public async Task Why_the_plan_is_unavailable_is_told_only_to_the_site_safety_officer_and_company_administrators()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var (_, strangerUser) = await SignInAsync(RoleKeys.Worker, "p-off-stranger");
        using var off = app.WithWebHostBuilder(b => b.UseSetting(StructuredIsolationOptions.SettingName, "false"));
        async Task<HttpClient> As(string email) { var c = off.CreateClient(); await c.LoginAsync(email); return c; }

        foreach (var (email, told) in new[] { (f.SafetyUser.Email!, true), (f.AdminUser.Email!, true), (f.WorkerUser.Email!, false), (f.SupervisorUser.Email!, false) })
        {
            var client = await As(email);
            foreach (var path in new[] { "/structured", "/structured/revisions/1" })
            {
                var read = await Body(await client.GetAsync(Base(iso) + path));
                Assert.False(read.GetProperty("available").GetBoolean());
                Assert.Equal(told ? ["available", "reason"] : new[] { "available" }, read.EnumerateObject().Select(p => p.Name).ToArray());
                if (told) Assert.Equal("DISABLED", read.GetProperty("reason").GetString());
            }
            var item = (await Body(await client.GetAsync($"/api/permits/{id}/safety-evidence"))).GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("key").GetString() == "isolations").GetProperty("items")[0];
            Assert.False(item.TryGetProperty("structured", out _));
            Assert.Equal(told, item.TryGetProperty("structuredUnavailable", out var why));
            if (told) Assert.Equal("DISABLED", why.GetString());
        }

        var stranger = await As(strangerUser.Email!);
        var hidden = await stranger.GetAsync(Base(iso) + "/structured");
        Assert.Equal(HttpStatusCode.NotFound, hidden.StatusCode); Assert.DoesNotContain("DISABLED", await hidden.Content.ReadAsStringAsync());
        foreach (var (email, status) in new[] { (strangerUser.Email!, HttpStatusCode.NotFound), (f.WorkerUser.Email!, HttpStatusCode.Forbidden), (f.AdminUser.Email!, HttpStatusCode.Forbidden), (f.SafetyUser.Email!, HttpStatusCode.ServiceUnavailable) })
        {
            var write = await (await As(email)).PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null });
            Assert.Equal(status, write.StatusCode);
            if (status != HttpStatusCode.ServiceUnavailable) Assert.DoesNotContain("DISABLED", await write.Content.ReadAsStringAsync());
        }
        Assert.Equal((0, 0, 0, 0), await PlanCountsAsync(iso));
    }
}
