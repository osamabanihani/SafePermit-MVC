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
/// Plan 62, M1: the read-only SIMOPS advisory evaluation (GET /api/safety/simops/advisory). It reuses the operational overlap predicate, explains each pair, reports coverage honestly,
/// and never writes: no conflict rows, no audit rows, no permit or gate changes, no blockers. The operational scan and blockers stay exactly as they were.
/// </summary>
public sealed partial class PermitsApiTests
{
    private static Permit Mem(string id, string area, DateTime start, DateTime end, string? taskId = null, string status = "APPROVED") => new()
    {
        Id = id, PermitNumber = "PN-" + id, OrganizationId = "o", SiteId = "s", WorkAreaId = area, PlannedStartAt = start, PlannedEndAt = end, TaskId = taskId, Status = status,
    };
    private static readonly DateTime T0 = new(2030, 1, 1, 8, 0, 0, DateTimeKind.Utc);

    [Fact]
    public void Advisory_rules_reuse_the_operational_predicate_exactly_including_boundaries_areas_and_the_same_task_exception()
    {
        // Touching schedules do not overlap (the operational predicate is strict on both sides).
        Assert.Empty(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(2)), Mem("b", "z1", T0.AddHours(2), T0.AddHours(4))]));
        // One second of overlap is an overlap, and the interval is the exact intersection.
        var one = Assert.Single(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(2)), Mem("b", "z1", T0.AddHours(2).AddSeconds(-1), T0.AddHours(4))]));
        Assert.Equal(T0.AddHours(2).AddSeconds(-1), one.Start); Assert.Equal(T0.AddHours(2), one.End);
        // A schedule fully inside another overlaps for its whole length.
        var inside = Assert.Single(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(8)), Mem("b", "z1", T0.AddHours(1), T0.AddHours(2))]));
        Assert.Equal((T0.AddHours(1), T0.AddHours(2)), (inside.Start, inside.End));
        // Different work areas: no pair. The same task: one coordinated job, no pair.
        Assert.Empty(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(2)), Mem("b", "z2", T0, T0.AddHours(2))]));
        Assert.Empty(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(2), "task-1"), Mem("b", "z1", T0, T0.AddHours(2), "task-1")]));
        Assert.Single(SimopsAdvisoryRules.Pairs([Mem("a", "z1", T0, T0.AddHours(2), "task-1"), Mem("b", "z1", T0, T0.AddHours(2), "task-2")]));
    }

    [Fact]
    public void Advisory_pairs_are_ordered_unique_and_identical_to_the_operational_pairs()
    {
        var permits = new[] { Mem("d", "z1", T0.AddHours(3), T0.AddHours(9)), Mem("a", "z1", T0, T0.AddHours(4)), Mem("c", "z1", T0.AddHours(1), T0.AddHours(5)), Mem("b", "z2", T0, T0.AddHours(9)), Mem("e", "z2", T0.AddHours(8), T0.AddHours(10)) };
        var advisory = SimopsAdvisoryRules.Pairs(permits);
        var operational = SafetyService.OverlappingPairs(permits).Select(p => (p.A.Id, p.B.Id)).OrderBy(x => x).ToList();
        Assert.Equal(operational, advisory.Select(p => (p.A.Id, p.B.Id)).OrderBy(x => x).ToList());   // same pairs as the operational scan
        Assert.Equal(advisory.Count, advisory.Select(p => (p.A.Id, p.B.Id)).Distinct().Count());        // no duplicates
        Assert.All(advisory, p => Assert.True(string.CompareOrdinal(p.A.Id, p.B.Id) < 0));            // A is the smaller id
        Assert.Equal(advisory.Select(p => p.Start).OrderBy(x => x), advisory.Select(p => p.Start));    // ordered by the start of the overlap
        Assert.Equal(advisory.Select(p => (p.A.Id, p.B.Id)), SimopsAdvisoryRules.Pairs(permits.Reverse().ToArray()).Select(p => (p.A.Id, p.B.Id)));   // input order does not matter
    }

    [Fact]
    public void Advisory_reports_incomplete_permit_data_and_never_hides_it()
    {
        Assert.Empty(SimopsAdvisoryRules.IncompleteReasons(Mem("a", "z1", T0, T0.AddHours(1))));
        Assert.Contains("NO_WORK_AREA", SimopsAdvisoryRules.IncompleteReasons(Mem("a", "", T0, T0.AddHours(1))));
        Assert.Contains("SCHEDULE_NOT_A_POSITIVE_INTERVAL", SimopsAdvisoryRules.IncompleteReasons(Mem("a", "z1", T0, T0)));
        var fingerprint = SimopsAdvisoryRules.Fingerprint([Mem("a", "z1", T0, T0.AddHours(1))], []);
        Assert.Equal(fingerprint, SimopsAdvisoryRules.Fingerprint([Mem("a", "z1", T0, T0.AddHours(1))], []));
        Assert.NotEqual(fingerprint, SimopsAdvisoryRules.Fingerprint([Mem("a", "z1", T0, T0.AddHours(2))], []));   // a schedule change makes an old result outdated
    }

    private async Task<(HttpClient Client, User User)> SiteOfficerAsync(string siteId, string tag)
    {
        var user = await app.CreateUserAsync(Email(tag));
        await app.GrantSiteRoleAsync(user, RoleKeys.SafetyOfficer, siteId);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return (client, user);
    }

    private async Task<Permit> InsertPermitAsync((string SiteId, string AreaId, string TypeId) scope, string status, DateTime start, DateTime end, string? areaId = null, string? taskId = null, string? organizationId = null)
    {
        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.AsNoTracking().SingleAsync(x => x.Id == scope.SiteId);
        var requester = await app.CreateUserAsync(Email("adv-req"));
        var permit = new Permit
        {
            OrganizationId = organizationId ?? site.OrganizationId, PermitTypeId = scope.TypeId, SiteId = scope.SiteId, WorkAreaId = areaId ?? scope.AreaId, RequestedById = requester.Id,
            PermitNumber = "ADV-" + Guid.NewGuid().ToString("N")[..8], Title = "Advisory fixture", Description = "Advisory fixture permit", PlannedStartAt = start, PlannedEndAt = end, PlannedWorkerCount = 1,
            RequiredPpe = "", Status = status, TaskId = taskId,
        };
        db.Permits.Add(permit);
        await db.SaveChangesAsync();
        return permit;
    }

    private static async Task<JsonElement> AdvisoryOk(HttpClient client)
    {
        var response = await client.GetAsync("/api/safety/simops/advisory");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString() ?? "");
        return await Json(response);
    }

    /// <summary>Everything an evaluation must leave alone, as one comparable string.</summary>
    private async Task<string> StateSnapshotAsync()
    {
        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permits = string.Join(",", (await db.Permits.AsNoTracking().OrderBy(p => p.Id).Select(p => p.Id + ":" + p.Status + ":" + p.Version + ":" + p.UpdatedAt.Ticks).ToListAsync()));
        var conflicts = string.Join(",", (await db.SimopsConflicts.AsNoTracking().OrderBy(c => c.Id).Select(c => c.Id + ":" + c.Status + ":" + c.Version + ":" + c.UpdatedAt.Ticks).ToListAsync()));
        var gates = string.Join(",", (await db.PermitSafetyGates.AsNoTracking().OrderBy(g => g.Id).Select(g => g.Id + ":" + g.Status + ":" + g.Version).ToListAsync()));
        var isolations = string.Join(",", (await db.PermitIsolations.AsNoTracking().OrderBy(i => i.Id).Select(i => i.Id + ":" + i.Status + ":" + i.Version).ToListAsync()));
        var approvals = await db.PermitApprovals.AsNoTracking().CountAsync();
        var audit = await db.AuditLogs.AsNoTracking().CountAsync();
        return string.Join("|", permits, conflicts, gates, isolations, approvals, audit);
    }

    [Fact]
    public async Task The_advisory_evaluation_explains_an_overlap_and_changes_nothing_while_the_operational_scan_and_blockers_stay_as_before()
    {
        var a = await ReleasedTaskAsync();
        var b = await ReleasedTaskAsync(sharedScope: a.Scope);
        var idA = await SubmittedAsync(a);
        var idB = await SubmittedAsync(b);
        var officer = await SiteOfficerAsync(a.Scope.SiteId, "adv-officer");

        var before = await StateSnapshotAsync();
        var first = await AdvisoryOk(officer.Client);
        var second = await AdvisoryOk(officer.Client);
        Assert.Equal(before, await StateSnapshotAsync());                                              // two evaluations wrote nothing at all (no conflict, audit, permit, gate, approval)
        Assert.Equal(first.GetProperty("inputFingerprint").GetString(), second.GetProperty("inputFingerprint").GetString());

        Assert.Equal("POTENTIAL_OVERLAP_FOUND", first.GetProperty("state").GetString());
        Assert.Equal("simops-overlap/1", first.GetProperty("ruleVersion").GetString());
        Assert.Contains("no result here means the work is safe", first.GetProperty("notice").GetString());
        Assert.DoesNotContain("\"safe\"", first.GetProperty("state").GetString());
        var pair = Assert.Single(first.GetProperty("pairs").EnumerateArray());
        Assert.Equal("SAME_WORK_AREA_OVERLAPPING_SCHEDULE", pair.GetProperty("reason").GetProperty("code").GetString());
        Assert.True(pair.GetProperty("humanReviewRequired").GetBoolean());
        Assert.Equal(JsonValueKind.Null, pair.GetProperty("existingRecord").ValueKind);
        var ids = new[] { pair.GetProperty("permitA").GetProperty("id").GetString(), pair.GetProperty("permitB").GetProperty("id").GetString() };
        Assert.True(string.CompareOrdinal(ids[0], ids[1]) < 0);
        Assert.Equal(new[] { idA, idB }.OrderBy(x => x, StringComparer.Ordinal), ids.OrderBy(x => x, StringComparer.Ordinal));
        Assert.True(pair.GetProperty("overlap").GetProperty("minutes").GetInt32() > 0);
        Assert.True(pair.GetProperty("permitA").GetProperty("version").GetInt32() > 0);
        var coverage = first.GetProperty("coverage");
        Assert.Equal("SITES", coverage.GetProperty("scope").GetString());
        Assert.Equal(2, coverage.GetProperty("livePermitsInScope").GetInt32());
        Assert.False(coverage.GetProperty("limited").GetBoolean());

        // The operational behaviour is untouched: the review still blocks, the scan still records exactly one OPEN AUTO conflict, and the advisory then shows that human-reviewable record as context.
        Assert.Contains("SIMOPS conflict review required", (await Json(await a.Safety.GetAsync($"/api/safety/review/{idA}"))).GetProperty("blockers").EnumerateArray().Select(x => x.GetString()));
        Assert.True((await Json(await a.Safety.PostJsonAsync("/api/safety/records/conflicts/scan"))).GetProperty("added").GetInt32() >= 1);   // a company-wide officer scans the whole installation, so other tests' permits may add rows too
        var after = await AdvisoryOk(officer.Client);
        var record = Assert.Single(after.GetProperty("pairs").EnumerateArray()).GetProperty("existingRecord");
        Assert.Equal("OPEN", record.GetProperty("status").GetString());
        Assert.Equal("AUTO", record.GetProperty("detectionBasis").GetString());
        Assert.NotEqual(first.GetProperty("inputFingerprint").GetString(), after.GetProperty("inputFingerprint").GetString());   // the earlier result is now outdated
        var beforeAgain = await StateSnapshotAsync();
        await AdvisoryOk(officer.Client);
        Assert.Equal(beforeAgain, await StateSnapshotAsync());
    }

    [Fact]
    public async Task The_advisory_evaluation_covers_live_statuses_only_and_distinguishes_no_overlap_from_incomplete_data()
    {
        var scope = await app.CreateScopeAsync();
        var officer = await SiteOfficerAsync(scope.SiteId, "adv-officer2");
        var start = DateTime.UtcNow.AddHours(1);
        var empty = await AdvisoryOk(officer.Client);
        Assert.Equal("NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA", empty.GetProperty("state").GetString());
        Assert.Equal(0, empty.GetProperty("coverage").GetProperty("livePermitsInScope").GetInt32());

        var live = await InsertPermitAsync(scope, "APPROVED", start, start.AddHours(2));
        foreach (var status in new[] { "DRAFT", "RETURNED_FOR_CORRECTION", "CLOSED", "REJECTED", "CANCELLED", "EXPIRED", "STOPPED" })
            await InsertPermitAsync(scope, status, start, start.AddHours(2));                          // not live (the same set the operational scan ignores)
        var one = await AdvisoryOk(officer.Client);
        Assert.Equal("NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA", one.GetProperty("state").GetString());
        Assert.Equal(1, one.GetProperty("coverage").GetProperty("evaluatedPermits").GetInt32());

        await InsertPermitAsync(scope, "PENDING_SUPERVISOR_REVIEW", start.AddHours(2), start.AddHours(4));    // touches only at the boundary
        Assert.Equal(0, (await AdvisoryOk(officer.Client)).GetProperty("pairs").GetArrayLength());
        var other = await InsertPermitAsync(scope, "ACTIVE", start.AddHours(1), start.AddHours(3));
        var found = await AdvisoryOk(officer.Client);
        Assert.Equal("POTENTIAL_OVERLAP_FOUND", found.GetProperty("state").GetString());
        Assert.All(found.GetProperty("pairs").EnumerateArray(), p => Assert.Contains(other.PermitNumber, new[] { p.GetProperty("permitA").GetProperty("permitNumber").GetString(), p.GetProperty("permitB").GetProperty("permitNumber").GetString() }));

        // Same task: one coordinated job, not a pair. A permit with a broken schedule is reported as incomplete data instead of being silently trusted.
        var taskScope = await app.CreateScopeAsync();
        var taskOfficer = await SiteOfficerAsync(taskScope.SiteId, "adv-officer3");
        await InsertPermitAsync(taskScope, "ACTIVE", start, start.AddHours(2), taskId: null);
        var broken = await InsertPermitAsync(taskScope, "ACTIVE", start.AddHours(5), start.AddHours(5));
        var incomplete = await AdvisoryOk(taskOfficer.Client);
        Assert.Equal("INCOMPLETE_DATA", incomplete.GetProperty("state").GetString());
        var item = Assert.Single(incomplete.GetProperty("coverage").GetProperty("incompletePermits").EnumerateArray());
        Assert.Equal(broken.PermitNumber, item.GetProperty("permitNumber").GetString());
        Assert.Contains("SCHEDULE_NOT_A_POSITIVE_INTERVAL", item.GetProperty("reasons").EnumerateArray().Select(x => x.GetString()));
        Assert.NotNull(live);
    }

    [Fact]
    public async Task The_advisory_evaluation_ignores_other_work_areas_and_never_reaches_other_sites_or_organizations()
    {
        var scope = await app.CreateScopeAsync();
        var foreign = await app.CreateScopeAsync();                                                     // another site of the installation
        var officer = await SiteOfficerAsync(scope.SiteId, "adv-scope");
        var start = DateTime.UtcNow.AddHours(1);
        string secondArea;
        using (var s = app.Services.CreateScope())
        {
            var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var site = await db.Sites.AsNoTracking().SingleAsync(x => x.Id == scope.SiteId);
            var area = new WorkArea { OrganizationId = site.OrganizationId, SiteId = scope.SiteId, Code = "B" + Guid.NewGuid().ToString("N")[..6].ToUpperInvariant(), Name = "Second area", Status = "ACTIVE" };
            db.WorkAreas.Add(area); await db.SaveChangesAsync(); secondArea = area.Id;
        }
        await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(2));
        await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(2), areaId: secondArea);        // same site and time, different work area
        Assert.Equal("NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA", (await AdvisoryOk(officer.Client)).GetProperty("state").GetString());

        // An overlapping pair at another site is invisible to this officer: not in the pairs, not in the counts.
        var hiddenA = await InsertPermitAsync(foreign, "ACTIVE", start, start.AddHours(2));
        var hiddenB = await InsertPermitAsync(foreign, "ACTIVE", start, start.AddHours(2));
        var seen = await AdvisoryOk(officer.Client);
        Assert.Equal(0, seen.GetProperty("pairs").GetArrayLength());
        Assert.Equal(2, seen.GetProperty("coverage").GetProperty("livePermitsInScope").GetInt32());
        var text = seen.GetRawText();
        Assert.DoesNotContain(hiddenA.PermitNumber, text); Assert.DoesNotContain(hiddenB.PermitNumber, text);

        // A permit of another organization is never evaluated, even for a company-wide reader.
        string foreignOrg;
        using (var s = app.Services.CreateScope())
        {
            var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var suffix = Guid.NewGuid().ToString("N")[..6];
            var org = new Organization { LegalName = "Other " + suffix, DisplayName = "Other", Slug = "other-" + suffix };
            var site = new Site { OrganizationId = org.Id, Code = "X" + suffix, Name = "Other site", Status = "ACTIVE" };
            var area = new WorkArea { OrganizationId = org.Id, SiteId = site.Id, Code = "XA" + suffix, Name = "Other area", Status = "ACTIVE" };
            var type = new PermitType { OrganizationId = org.Id, Code = "XT" + suffix, Name = "Other type", Description = "Other organization type", IsActive = true };
            db.AddRange(org, site); await db.SaveChangesAsync(); db.AddRange(area, type); await db.SaveChangesAsync();
            foreignOrg = org.Id;
            var requester = await app.CreateUserAsync(Email("adv-foreign"));
            foreach (var n in new[] { 1, 2 })
                db.Permits.Add(new Permit { OrganizationId = org.Id, PermitTypeId = type.Id, SiteId = site.Id, WorkAreaId = area.Id, RequestedById = requester.Id, PermitNumber = "FOREIGN-" + n + suffix, Title = "Foreign", Description = "Foreign org permit", PlannedStartAt = start, PlannedEndAt = start.AddHours(2), PlannedWorkerCount = 1, RequiredPpe = "", Status = "ACTIVE" });
            await db.SaveChangesAsync();
        }
        var (admin, _) = await SignInAsync(RoleKeys.Admin, "adv-admin");
        var company = await AdvisoryOk(admin);
        Assert.Equal("COMPANY", company.GetProperty("coverage").GetProperty("scope").GetString());
        Assert.DoesNotContain("FOREIGN-", company.GetRawText());
        Assert.NotNull(foreignOrg);
    }

    [Fact]
    public async Task The_advisory_evaluation_is_refused_for_roles_that_may_not_read_it()
    {
        var f = await ReleasedTaskAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Worker.GetAsync("/api/safety/simops/advisory")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Supervisor.GetAsync("/api/safety/simops/advisory")).StatusCode);
        var (owner, _) = await SignInAsync(RoleKeys.PlatformOwner, "adv-owner");
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/safety/simops/advisory")).StatusCode);   // the platform owner stays outside company operational data
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.GetAsync("/api/safety/simops/advisory")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.GetAsync("/api/safety/simops/advisory")).StatusCode);
        var anonymous = app.NewClient();
        Assert.True((await anonymous.GetAsync("/api/safety/simops/advisory")).StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden);
        // The client cannot widen its own scope: organization and site words in the query string are ignored.
        var scope = await app.CreateScopeAsync();
        var officer = await SiteOfficerAsync(scope.SiteId, "adv-widen");
        var widened = await Json(await officer.Client.GetAsync($"/api/safety/simops/advisory?organizationId=x&siteId={f.Scope.SiteId}&scope=COMPANY"));
        Assert.Equal("SITES", widened.GetProperty("coverage").GetProperty("scope").GetString());
    }

    [Fact]
    public async Task The_advisory_evaluation_says_when_it_is_switched_off_or_failed_and_never_returns_a_result_then()
    {
        var principal = new System.Security.Claims.ClaimsPrincipal(new System.Security.Claims.ClaimsIdentity([new System.Security.Claims.Claim(System.Security.Claims.ClaimTypes.NameIdentifier, "u1")], "test"));
        ControllerContext Ctx() => new() { HttpContext = new DefaultHttpContext { User = principal } };
        var off = new SimopsAdvisoryController(null!, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["SimopsAdvisory:Enabled"] = "false" }).Build(), NullLogger<SimopsAdvisoryController>.Instance) { ControllerContext = Ctx() };
        var disabled = Assert.IsType<ObjectResult>(await off.Advisory(CancellationToken.None));
        Assert.Equal(503, disabled.StatusCode);
        Assert.Equal("SIMOPS_ADVISORY_DISABLED", Assert.IsType<SafePermit.Web.Controllers.ErrorResponse>(disabled.Value).Code);

        SimopsAdvisoryService broken;
        using (var s = app.Services.CreateScope()) { broken = ActivatorUtilities.CreateInstance<SimopsAdvisoryService>(s.ServiceProvider); }   // its scope (and database context) is disposed: every call fails
        var failing = new SimopsAdvisoryController(broken, new ConfigurationBuilder().Build(), NullLogger<SimopsAdvisoryController>.Instance) { ControllerContext = Ctx() };
        var failed = Assert.IsType<ObjectResult>(await failing.Advisory(CancellationToken.None));
        Assert.Equal(503, failed.StatusCode);
        Assert.Equal("SIMOPS_ADVISORY_UNAVAILABLE", Assert.IsType<SafePermit.Web.Controllers.ErrorResponse>(failed.Value).Code);
    }

    [Fact]
    public async Task The_advisory_evaluation_declares_limited_coverage_instead_of_implying_the_whole_site_was_checked()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        for (var i = 0; i < 4; i++) await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(2));   // four live permits, six overlapping pairs
        using var s = app.Services.CreateScope();
        var service = s.ServiceProvider.GetRequiredService<SimopsAdvisoryService>();
        var siteOnly = new AdvisoryScope(false, new HashSet<string> { scope.SiteId });
        var full = await service.EvaluateAsync(siteOnly, SimopsAdvisoryRules.DefaultMaxPermits, SimopsAdvisoryRules.DefaultMaxPairs, CancellationToken.None);
        Assert.False(full.Coverage.Limited); Assert.Equal(6, full.Coverage.PairsFound); Assert.Equal(6, full.Pairs.Count);
        var fewPairs = await service.EvaluateAsync(siteOnly, SimopsAdvisoryRules.DefaultMaxPermits, 2, CancellationToken.None);
        Assert.True(fewPairs.Coverage.Limited); Assert.Equal(6, fewPairs.Coverage.PairsFound); Assert.Equal(2, fewPairs.Coverage.PairsReturned); Assert.Equal(2, fewPairs.Pairs.Count);
        var fewPermits = await service.EvaluateAsync(siteOnly, 3, SimopsAdvisoryRules.DefaultMaxPairs, CancellationToken.None);
        Assert.True(fewPermits.Coverage.Limited); Assert.Equal(4, fewPermits.Coverage.LivePermitsInScope); Assert.Equal(3, fewPermits.Coverage.EvaluatedPermits); Assert.Equal(3, fewPermits.Coverage.PairsFound);
    }
}
