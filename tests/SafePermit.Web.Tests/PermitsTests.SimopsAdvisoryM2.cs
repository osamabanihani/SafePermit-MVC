using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// Plan 62, M2: advisory re-evaluation. A pair has an identity that changes when either permit changes (so an old notice or reading is never inherited), and a read-only freshness check says whether
/// the data behind a result changed. Nothing here writes: no conflict rows, no audit rows, no notification rows, no permit changes.
/// </summary>
public sealed partial class PermitsApiTests
{
    [Fact]
    public void Advisory_pair_identity_changes_when_either_side_changes_and_not_otherwise()
    {
        var a = Mem("a", "z1", T0, T0.AddHours(2)); var b = Mem("b", "z1", T0.AddHours(1), T0.AddHours(3));
        var same = SimopsAdvisoryRules.PairFingerprint(a, b);
        Assert.Equal("a+b", SimopsAdvisoryRules.PairKey(a, b));
        Assert.Equal(same, SimopsAdvisoryRules.PairFingerprint(Mem("a", "z1", T0, T0.AddHours(2)), Mem("b", "z1", T0.AddHours(1), T0.AddHours(3))));   // the same facts give the same identity
        a.Version = 2;
        Assert.NotEqual(same, SimopsAdvisoryRules.PairFingerprint(a, b));                                    // side A changed
        a.Version = 0; b.PlannedEndAt = b.PlannedEndAt.AddMinutes(1);
        Assert.NotEqual(same, SimopsAdvisoryRules.PairFingerprint(a, b));                                    // side B's schedule changed
        b.PlannedEndAt = b.PlannedEndAt.AddMinutes(-1); b.Status = "ACTIVE";
        Assert.NotEqual(same, SimopsAdvisoryRules.PairFingerprint(a, b));                                    // side B's status changed
        b.Status = "APPROVED"; b.WorkAreaId = "z2";
        Assert.NotEqual(same, SimopsAdvisoryRules.PairFingerprint(a, b));                                    // a work-area change
    }

    private async Task ChangePermitAsync(string id, Action<Permit> change)
    {
        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await db.Permits.SingleAsync(p => p.Id == id);
        change(permit); permit.Version += 1;
        await db.SaveChangesAsync();
    }

    private static async Task<JsonElement> FreshnessOk(HttpClient client, string? known)
    {
        var response = await client.GetAsync("/api/safety/simops/advisory/freshness" + (known is null ? "" : "?fingerprint=" + Uri.EscapeDataString(known)));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString() ?? "");
        return await Json(response);
    }

    [Fact]
    public async Task The_advisory_freshness_check_says_when_either_permit_of_a_pair_changed_and_writes_nothing()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        var two = await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "adv-fresh");
        var held = await AdvisoryOk(officer.Client);
        var fingerprint = held.GetProperty("inputFingerprint").GetString()!;
        var pairBefore = held.GetProperty("pairs").EnumerateArray().Single().GetProperty("pairFingerprint").GetString();
        Assert.Equal(one.Id.CompareTo(two.Id) < 0 ? one.Id + "+" + two.Id : two.Id + "+" + one.Id, held.GetProperty("pairs").EnumerateArray().Single().GetProperty("pairKey").GetString());

        var before = await StateSnapshotAsync();
        var current = await FreshnessOk(officer.Client, fingerprint);
        Assert.False(current.GetProperty("outdated").GetBoolean());
        Assert.Equal(fingerprint, current.GetProperty("currentFingerprint").GetString());                    // the same digest an evaluation carries
        Assert.Equal("simops-overlap/1", current.GetProperty("ruleVersion").GetString());
        Assert.False((await FreshnessOk(officer.Client, null)).GetProperty("outdated").GetBoolean());       // no fingerprint sent: nothing to compare, so it is not called outdated
        Assert.False((await FreshnessOk(officer.Client, new string('x', 200))).GetProperty("outdated").GetBoolean());   // an oversized value is ignored
        Assert.Equal(before, await StateSnapshotAsync());                                                    // checking freshness wrote nothing at all

        // A change to either side makes the held result outdated and gives the pair a new identity, so nothing earlier is inherited.
        await ChangePermitAsync(two.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(30));
        var changed = await FreshnessOk(officer.Client, fingerprint);
        Assert.True(changed.GetProperty("outdated").GetBoolean());
        Assert.NotEqual(fingerprint, changed.GetProperty("currentFingerprint").GetString());
        var fresh = await AdvisoryOk(officer.Client);
        Assert.Equal(changed.GetProperty("currentFingerprint").GetString(), fresh.GetProperty("inputFingerprint").GetString());
        Assert.NotEqual(pairBefore, fresh.GetProperty("pairs").EnumerateArray().Single().GetProperty("pairFingerprint").GetString());
        var second = fresh.GetProperty("inputFingerprint").GetString()!;
        await ChangePermitAsync(one.Id, p => p.Title = "Changed by another person");
        Assert.True((await FreshnessOk(officer.Client, second)).GetProperty("outdated").GetBoolean());       // the other side changing counts too
    }

    [Fact]
    public async Task The_advisory_freshness_ignores_rolled_back_changes_and_changes_outside_the_callers_scope()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "adv-rb");
        var fingerprint = (await AdvisoryOk(officer.Client)).GetProperty("inputFingerprint").GetString()!;

        using (var s = app.Services.CreateScope())
        {
            var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                await using var tx = await db.Database.BeginTransactionAsync();
                var row = await db.Permits.SingleAsync(p => p.Id == one.Id);
                row.PlannedEndAt = row.PlannedEndAt.AddHours(5); row.Version += 1;
                await db.SaveChangesAsync();
                await tx.RollbackAsync();                                                                    // the change never became real
            });
        }
        Assert.False((await FreshnessOk(officer.Client, fingerprint)).GetProperty("outdated").GetBoolean());

        var otherScope = await app.CreateScopeAsync();
        await InsertPermitAsync(otherScope, "ACTIVE", start, start.AddHours(2));                            // another site: not this officer's data
        Assert.False((await FreshnessOk(officer.Client, fingerprint)).GetProperty("outdated").GetBoolean());
    }

    [Fact]
    public async Task The_advisory_freshness_check_is_refused_for_other_roles_and_reports_when_it_is_switched_off_or_failed()
    {
        var f = await ReleasedTaskAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Worker.GetAsync("/api/safety/simops/advisory/freshness")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Supervisor.GetAsync("/api/safety/simops/advisory/freshness")).StatusCode);
        var (owner, _) = await SignInAsync(RoleKeys.PlatformOwner, "adv-fresh-owner");
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/safety/simops/advisory/freshness")).StatusCode);
        Assert.True((await app.NewClient().GetAsync("/api/safety/simops/advisory/freshness")).StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden);
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.GetAsync("/api/safety/simops/advisory/freshness")).StatusCode);

        // Switched off and failed behave like the evaluation: a 503 with its own code, never a result.
        using var s = app.Services.CreateScope();
        var off = new SimopsAdvisoryController(s.ServiceProvider.GetRequiredService<SimopsAdvisoryService>(), new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["SimopsAdvisory:Enabled"] = "false" }).Build(), NullLogger<SimopsAdvisoryController>.Instance)
        { ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity([new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "u")], "test")) } } };
        var disabled = Assert.IsType<ObjectResult>(await off.Freshness(null, CancellationToken.None));
        Assert.Equal(503, disabled.StatusCode); Assert.Equal("SIMOPS_ADVISORY_DISABLED", Assert.IsType<SafePermit.Web.Controllers.ErrorResponse>(disabled.Value).Code);
    }
}
