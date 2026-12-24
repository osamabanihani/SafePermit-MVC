using System.Net;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Migrations;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>The same host with the safety-passport requirement switched on (off by default). It has its own throwaway database.</summary>
public sealed class PassportsOnFixture : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting(PassportRequirements.Switch, "true");
    }
}

/// <summary>The company chooses which work types need a safety passport; the passport must be the permit worker's own, verified, and valid through the planned end.</summary>
public sealed partial class PermitsApiTests
{
    private IServiceProvider Services => app.Services;
    private const string PassportBlocker = "Safety Passport competency verification required";
    private static string InDays(int days) => DateTime.UtcNow.AddDays(days).ToString("yyyy-MM-dd");

    private static async Task WithPassportsOnAsync(Func<PermitsApiTests, Task> check)
    {
        await using var on = new PassportsOnFixture();
        await on.InitializeAsync();
        try { await check(new PermitsApiTests(on)); }
        finally { await ((IAsyncLifetime)on).DisposeAsync(); }
    }

    private async Task<HttpResponseMessage> RequirePassportAsync(HttpClient client, string typeId, bool? required)
    {
        var type = await PermitTypeAsync(client, typeId);
        return await PutAsync(client, $"/api/permit-types/{typeId}", new
        {
            name = type.GetProperty("name").GetString(), code = type.GetProperty("code").GetString(), status = "ACTIVE", controlLevel = type.GetProperty("controlLevel").GetString(),
            validityHours = type.GetProperty("validityHours").GetInt32(), description = "A permit type used by the test suite.", requiresPassport = required,
        });
    }

    private static async Task<string?[]> BlockersAsync(Flow f, string id) =>
        (await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"))).GetProperty("blockers").EnumerateArray().Select(x => x.GetString()).ToArray();

    private static Task<HttpResponseMessage> ApproveAsync(HttpClient reviewer, string id) => reviewer.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" });

    [Fact]
    public async Task A_passport_of_another_person_is_refused_on_a_permit_whatever_the_work_type()
    {
        var f = await ReleasedTaskAsync();
        var id = await SubmittedAndSupervisedAsync(f);
        object Body(string? owner) => new { title = "Hot work card", permitId = id, owner, due = InDays(60), controls = "Course certificate", status = "Verified" };
        Assert.Equal("PASSPORT_NOT_FOR_PERMIT_WORKER", await (await Record(f.Safety, "passports", Body(f.SafetyUser.Email))).ErrorCodeAsync());
        using (var scope = app.Services.CreateScope())
            Assert.False(await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().PermitPassports.AnyAsync(l => l.PermitId == id));

        // Nor can a passport already on the permit be renamed to somebody else.
        var own = (await SafetyOk(await Record(f.Safety, "passports", Body(f.WorkerUser.Email)))).GetProperty("id").GetString();
        Assert.Equal("PASSPORT_NOT_FOR_PERMIT_WORKER", await (await f.Safety.PutJsonAsync($"/api/safety/records/passports/{own}", Body(f.SafetyUser.Email))).ErrorCodeAsync());
    }

    [Fact]
    public async Task While_the_feature_is_off_the_requirement_cannot_be_set_and_nothing_changes()
    {
        var f = await ReleasedTaskAsync();
        Assert.Equal("PASSPORT_REQUIREMENT_UNAVAILABLE", await (await RequirePassportAsync(f.Admin, f.Scope.TypeId, true)).ErrorCodeAsync());
        var unchanged = await RequirePassportAsync(f.Admin, f.Scope.TypeId, null);
        Assert.Equal(HttpStatusCode.OK, unchanged.StatusCode);
        Assert.Equal(System.Text.Json.JsonValueKind.Null, (await Json(unchanged)).GetProperty("requiresPassport").ValueKind);   // the page then shows no such option
        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(f.Safety, await SubmittedAndSupervisedAsync(f))).StatusCode);
    }

    [Fact]
    public Task A_work_type_that_needs_a_passport_blocks_until_the_workers_own_is_verified_through_the_planned_end() => WithPassportsOnAsync(async t =>
    {
        var f = await t.ReleasedTaskAsync();
        var other = await t.ReleasedTaskAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await t.RequirePassportAsync(f.Safety, f.Scope.TypeId, true)).StatusCode);   // the Admin's decision only
        var set = await t.RequirePassportAsync(f.Admin, f.Scope.TypeId, true);
        Assert.True((await Json(set)).GetProperty("requiresPassport").GetBoolean());
        Assert.True((await Json(await t.RequirePassportAsync(f.Admin, f.Scope.TypeId, null))).GetProperty("requiresPassport").GetBoolean());   // omitted = unchanged

        var id = await t.SubmittedAndSupervisedAsync(f);   // the supervisor stage stays exempt
        using (var ends = t.Services.CreateScope())   // the planned end is two days away, so "valid today" and "valid through the end" differ at any hour the test runs
            await ends.ServiceProvider.GetRequiredService<SafePermitDbContext>().Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.PlannedEndAt, DateTime.UtcNow.AddDays(2)));
        Assert.Contains(PassportBlocker, await BlockersAsync(f, id));
        Assert.Equal("SAFETY_BLOCKED", await (await ApproveAsync(f.Safety, id)).ErrorCodeAsync());
        Assert.True((await Json(await f.Safety.GetAsync($"/api/permits/{id}/safety-evidence"))).GetProperty("requirements").GetProperty("competencyCheckRequired").GetBoolean());

        object Body(string due, string status) => new { title = "Hot work card", permitId = id, owner = f.WorkerUser.Email, due, controls = "Course certificate", status };
        var passport = (await SafetyOk(await Record(f.Safety, "passports", Body(InDays(60), "Pending")))).GetProperty("id").GetString();
        Assert.Contains(PassportBlocker, await BlockersAsync(f, id));                                                          // not verified
        await SafetyOk(await f.Safety.PutJsonAsync($"/api/safety/records/passports/{passport}", Body(InDays(1), "Verified")));
        Assert.Contains(PassportBlocker, await BlockersAsync(f, id));                                                          // valid today, but not through the end of the work
        await SafetyOk(await f.Safety.PutJsonAsync($"/api/safety/records/passports/{passport}", Body(InDays(60), "Verified")));
        Assert.DoesNotContain(PassportBlocker, await BlockersAsync(f, id));
        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(f.Safety, id)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(f.Admin, id)).StatusCode);

        // Activation checks again: a passport that is no longer verified stops it.
        await SafetyOk(await f.Safety.PutJsonAsync($"/api/safety/records/passports/{passport}", Body(InDays(60), "Pending")));
        Assert.Equal(HttpStatusCode.Conflict, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
        await SafetyOk(await f.Safety.PutJsonAsync($"/api/safety/records/passports/{passport}", Body(InDays(60), "Verified")));
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);

        // A type the Admin did not mark stays as it was, and both changes of the choice are audited.
        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(other.Safety, await t.SubmittedAndSupervisedAsync(other))).StatusCode);
        Assert.False((await Json(await t.RequirePassportAsync(f.Admin, f.Scope.TypeId, false))).GetProperty("requiresPassport").GetBoolean());
        using var scope = t.Services.CreateScope();
        Assert.Equal(2, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().AuditLogs.CountAsync(a => a.EntityId == f.Scope.TypeId && a.Action == "PERMIT_TYPE_PASSPORT_REQUIREMENT_CHANGED"));
    });

    [Fact]
    public Task Switched_on_without_its_migration_the_review_blocks_instead_of_passing_unchecked() => WithPassportsOnAsync(async t =>
    {
        var f = await t.ReleasedTaskAsync();
        var id = await t.SubmittedAndSupervisedAsync(f);
        Assert.DoesNotContain(PassportBlocker, await BlockersAsync(f, id));
        using var scope = t.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.Database.ExecuteSqlRawAsync("DELETE FROM dbo.__EFMigrationsHistory WHERE MigrationId = {0}", AddPassportRequirements.Id);   // this disposable test database only
        Assert.Contains(PassportBlocker, await BlockersAsync(f, id));
        Assert.Equal(HttpStatusCode.Conflict, (await ApproveAsync(f.Safety, id)).StatusCode);
        Assert.Equal("PASSPORT_REQUIREMENT_UNAVAILABLE", await (await t.RequirePassportAsync(f.Admin, f.Scope.TypeId, true)).ErrorCodeAsync());
    });
}
