using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// Plan 62, durable M2: a background pass that stores one advisory notice per recipient per pair identity, independent of any browser, safe with several workers, restarts, duplicates and out-of-order passes.
/// The background timer is switched off in the fixture; each test drives <see cref="SimopsAdvisoryProcessor"/> directly so the behavior is deterministic. Nothing here creates a conflict, approval, block or permit change.
/// </summary>
public sealed partial class PermitsApiTests
{
    private async Task ResetDurableAsync()
    {
        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.SimopsAdvisoryNotices.ExecuteDeleteAsync();
        await db.SimopsAdvisoryScopeStates.ExecuteDeleteAsync();
    }

    private async Task<SimopsRunResult> RunDurableAsync(string worker = "worker-1", Func<CancellationToken, Task>? beforeReconcile = null)
    {
        using var s = app.Services.CreateScope();
        var processor = s.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>();
        processor.BeforeReconcile = beforeReconcile;
        return await processor.RunOnceAsync(worker, CancellationToken.None);
    }

    /// <summary>One pass with some settings overridden (for example a small pair limit so coverage is limited without creating hundreds of permits).</summary>
    private async Task<SimopsRunResult> RunDurableWithAsync(Dictionary<string, string?> overrides, string worker = "worker-limit")
    {
        using var s = app.Services.CreateScope();
        var configuration = new ConfigurationBuilder().AddConfiguration(s.ServiceProvider.GetRequiredService<IConfiguration>()).AddInMemoryCollection(overrides).Build();
        var processor = new SimopsAdvisoryProcessor(s.ServiceProvider.GetRequiredService<SafePermitDbContext>(), s.ServiceProvider.GetRequiredService<SimopsAdvisoryService>(), s.ServiceProvider.GetRequiredService<SafePermit.Web.Security.AccessContext>(),
            s.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>(), configuration, NullLogger<SimopsAdvisoryProcessor>.Instance);
        return await processor.RunOnceAsync(worker, CancellationToken.None);
    }

    private async Task<List<SimopsAdvisoryNotice>> NoticesOfAsync(string userId)
    {
        using var s = app.Services.CreateScope();
        return await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryNotices.AsNoTracking().Where(n => n.RecipientId == userId).OrderBy(n => n.PairKey).ThenBy(n => n.CreatedAt).ToListAsync();
    }

    private async Task<SimopsAdvisoryScopeState> StateRowAsync()
    {
        using var s = app.Services.CreateScope();
        return await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.AsNoTracking().SingleAsync();
    }

    private static string PairKeyOf(Permit a, Permit b) => string.CompareOrdinal(a.Id, b.Id) < 0 ? a.Id + "+" + b.Id : b.Id + "+" + a.Id;

    private static async Task<JsonElement> NoticesOk(HttpClient client, bool history = false)
    {
        var response = await client.GetAsync("/api/safety/simops/notices" + (history ? "?history=true" : ""));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Contains("no-store", response.Headers.CacheControl?.ToString() ?? "");
        return await Json(response);
    }

    private static string Without(string snapshot) => snapshot[..snapshot.LastIndexOf('|')];   // everything except the audit count

    [Fact]
    public async Task Durable_first_activation_stores_existing_pairs_as_read_baseline_and_announces_only_later_pairs_without_touching_operational_records()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        var two = await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-base");
        await ResetDurableAsync();

        var before = Without(await StateSnapshotAsync());
        var first = await RunDurableAsync();
        Assert.Equal(SimopsRunOutcome.Reconciled, first.Outcome);
        Assert.True(first.Baseline);
        var baseline = Assert.Single(await NoticesOfAsync(officer.User.Id));                                  // processed with no browser open
        Assert.Equal("BASELINE", baseline.Origin); Assert.NotNull(baseline.ReadAt); Assert.Equal(PairKeyOf(one, two), baseline.PairKey);
        var listed = await NoticesOk(officer.Client);
        Assert.Equal(0, listed.GetProperty("unread").GetInt32());                                           // no flood of historical notices
        Assert.Equal("CURRENT", listed.GetProperty("status").GetProperty("code").GetString());
        Assert.True(listed.GetProperty("status").GetProperty("durable").GetBoolean());

        var three = await InsertPermitAsync(scope, "ACTIVE", start.AddMinutes(30), start.AddHours(2));
        Assert.Equal("PENDING", (await NoticesOk(officer.Client)).GetProperty("status").GetProperty("code").GetString());   // honest: changed, not yet processed
        var second = await RunDurableAsync();
        Assert.Equal(SimopsRunOutcome.Reconciled, second.Outcome); Assert.False(second.Baseline);
        var now = await NoticesOk(officer.Client);
        Assert.Equal("CURRENT", now.GetProperty("status").GetProperty("code").GetString());
        Assert.Equal(2, now.GetProperty("unread").GetInt32());                                              // one-three and two-three
        Assert.All(now.GetProperty("notices").EnumerateArray().Where(n => n.GetProperty("origin").GetString() == "NEW"), n => Assert.True(n.GetProperty("unread").GetBoolean()));
        Assert.Contains(now.GetProperty("notices").EnumerateArray(), n => n.GetProperty("pairKey").GetString() == PairKeyOf(one, three));
        Assert.Contains("advisory only", now.GetProperty("notice").GetString()!.ToLowerInvariant());

        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var entry = await db.AuditLogs.AsNoTracking().Where(a => a.Action == "SIMOPS_ADVISORY_NOTICES_UPDATED").OrderByDescending(a => a.Id).FirstAsync();
        Assert.Null(entry.ActorUserId); Assert.Contains("\"system\":true", entry.NewValues);                  // recorded as system activity, never as a human decision
        var after = Without(await StateSnapshotAsync());
        Assert.Equal(before.Split('|')[1], after.Split('|')[1]);                                             // no conflict record was created or changed
        Assert.Equal(before.Split('|')[2], after.Split('|')[2]); Assert.Equal(before.Split('|')[3], after.Split('|')[3]); Assert.Equal(before.Split('|')[4], after.Split('|')[4]);   // gates, isolations, approvals
    }

    [Fact]
    public async Task Durable_reprocessing_deduplicates_and_a_changed_or_ended_pair_supersedes_without_deleting()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        var two = await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-change");
        await ResetDurableAsync();
        await RunDurableAsync();                                                                            // baseline

        Assert.Equal(SimopsRunOutcome.Unchanged, (await RunDurableAsync()).Outcome);                         // nothing changed: nothing happens
        // Duplicate delivery: forget that this was reconciled and process it again. The unique identity prevents a second notice.
        using (var s = app.Services.CreateScope())
            await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.ExecuteUpdateAsync(x => x.SetProperty(y => y.LastFingerprint, "forgotten"));
        var again = await RunDurableAsync();
        Assert.Equal(SimopsRunOutcome.Reconciled, again.Outcome); Assert.Equal(0, again.Created); Assert.Equal(0, again.Superseded);
        Assert.Single(await NoticesOfAsync(officer.User.Id));

        // A change to either permit gives the pair a new identity: the old notice is superseded as CHANGED and kept, the new one is announced.
        await ChangePermitAsync(two.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(30));
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);
        var rows = await NoticesOfAsync(officer.User.Id);
        Assert.Equal(2, rows.Count);
        var old = rows.Single(r => r.SupersededAt != null); var current = rows.Single(r => r.SupersededAt == null);
        Assert.Equal("CHANGED", old.SupersededReason); Assert.Equal("NEW", current.Origin); Assert.Null(current.ReadAt);
        Assert.NotEqual(old.PairFingerprint, current.PairFingerprint); Assert.Equal(old.PairKey, current.PairKey);
        await ChangePermitAsync(one.Id, p => p.Title = "Title only: changes the version, so the identity too");
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);                        // the other side counts too
        Assert.Equal(3, (await NoticesOfAsync(officer.User.Id)).Count);

        var listed = await NoticesOk(officer.Client, history: true);
        Assert.Single(listed.GetProperty("notices").EnumerateArray());
        Assert.Equal(2, listed.GetProperty("history").GetArrayLength());                                    // superseded notices stay readable as history

        // The pair ends (a permit leaves the live set): ENDED, never described as safe.
        await ChangePermitAsync(two.Id, p => p.Status = "CLOSED");
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);
        Assert.Equal(3, (await NoticesOfAsync(officer.User.Id)).Count);                                      // nothing deleted, nothing new
        Assert.Single((await NoticesOfAsync(officer.User.Id)).Where(r => r.SupersededReason == "ENDED"));
        Assert.Empty((await NoticesOk(officer.Client)).GetProperty("notices").EnumerateArray());
    }

    [Fact]
    public async Task Durable_unique_identity_is_enforced_by_the_database_not_only_by_the_processor()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3)); await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-unique");
        await ResetDurableAsync(); await RunDurableAsync();
        var row = Assert.Single(await NoticesOfAsync(officer.User.Id));
        using var s = app.Services.CreateScope();
        var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        db.SimopsAdvisoryNotices.Add(new SimopsAdvisoryNotice { OrganizationId = row.OrganizationId, RecipientId = row.RecipientId, PairKey = row.PairKey, PairFingerprint = row.PairFingerprint, RuleVersion = row.RuleVersion,
            PermitAId = row.PermitAId, PermitBId = row.PermitBId, SiteId = row.SiteId, OverlapStart = row.OverlapStart, OverlapEnd = row.OverlapEnd });
        await Assert.ThrowsAsync<DbUpdateException>(() => db.SaveChangesAsync());
    }

    [Fact]
    public async Task Durable_pass_ignores_rolled_back_changes_and_recovers_after_a_failure_and_a_crashed_worker()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-recover");
        await ResetDurableAsync(); await RunDurableAsync();

        using (var s = app.Services.CreateScope())
        {
            var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                await using var tx = await db.Database.BeginTransactionAsync();
                var row = await db.Permits.SingleAsync(p => p.Id == one.Id);
                row.PlannedEndAt = row.PlannedEndAt.AddHours(5); row.Version += 1;
                await db.SaveChangesAsync();
                await tx.RollbackAsync();
            });
        }
        Assert.Equal(SimopsRunOutcome.Unchanged, (await RunDurableAsync()).Outcome);                         // a change that never committed is not processed

        // A change, then a failure while reconciling: nothing is stored, the failure is recorded as a category, the lease is released, and the next pass retries after a back-off.
        await ChangePermitAsync(one.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(10));
        var failed = await RunDurableAsync("worker-f", _ => throw new InvalidOperationException("injected"));
        Assert.Equal(SimopsRunOutcome.Failed, failed.Outcome);
        var afterFailure = await StateRowAsync();
        Assert.Equal(1, afterFailure.ConsecutiveFailures); Assert.Equal("InvalidOperationException", afterFailure.LastError); Assert.Null(afterFailure.LeaseOwner);
        Assert.Single(await NoticesOfAsync(officer.User.Id));                                               // the half-finished pass left no partial result
        Assert.Equal("FAILING", (await NoticesOk(officer.Client)).GetProperty("status").GetProperty("code").GetString());
        Assert.Equal(SimopsRunOutcome.BackingOff, (await RunDurableAsync()).Outcome);
        using (var s = app.Services.CreateScope())
            await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.ExecuteUpdateAsync(x => x.SetProperty(y => y.LastFailureAt, DateTime.UtcNow.AddHours(-1)));
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);
        Assert.Equal(2, (await NoticesOfAsync(officer.User.Id)).Count);
        var healthy = await StateRowAsync(); Assert.Equal(0, healthy.ConsecutiveFailures); Assert.Null(healthy.LastError);

        // A worker that died holding the lease blocks others only until the lease expires; a restart reads everything from the database.
        await ChangePermitAsync(one.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(10));
        using (var s = app.Services.CreateScope())
            await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.ExecuteUpdateAsync(x => x.SetProperty(y => y.LeaseOwner, "dead-worker").SetProperty(y => y.LeaseUntil, DateTime.UtcNow.AddMinutes(5)));
        Assert.Equal(SimopsRunOutcome.Contended, (await RunDurableAsync("new-process")).Outcome);
        using (var s = app.Services.CreateScope())
            await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.ExecuteUpdateAsync(x => x.SetProperty(y => y.LeaseUntil, DateTime.UtcNow.AddMinutes(-1)));
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync("new-process")).Outcome);
        Assert.Equal(3, (await NoticesOfAsync(officer.User.Id)).Count);
        Assert.Null((await StateRowAsync()).LeaseOwner);
        Assert.Equal(SimopsRunOutcome.Unchanged, (await RunDurableAsync("new-process")).Outcome);
    }

    [Fact]
    public async Task Durable_competing_workers_never_duplicate_and_a_stale_pass_cannot_overwrite_a_newer_one_and_a_change_during_a_pass_is_not_lost()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        var two = await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-compete");
        await ResetDurableAsync(); await RunDurableAsync();

        // Two workers, one change: the second cannot take the lease while the first is working.
        await ChangePermitAsync(two.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(5));
        var reached = new TaskCompletionSource(); var release = new TaskCompletionSource();
        var a = RunDurableAsync("worker-a", async _ => { reached.SetResult(); await release.Task; });
        await reached.Task;
        Assert.Equal(SimopsRunOutcome.Contended, (await RunDurableAsync("worker-b")).Outcome);
        release.SetResult();
        Assert.Equal(SimopsRunOutcome.Reconciled, (await a).Outcome);
        Assert.Equal(2, (await NoticesOfAsync(officer.User.Id)).Count);                                      // baseline (superseded) + one new: exactly one announcement
        Assert.Equal(SimopsRunOutcome.Unchanged, (await RunDurableAsync("worker-b")).Outcome);

        // Out of order: worker A evaluated version N, then lost its lease; worker B processed version N+1. A's late commit is refused.
        await ChangePermitAsync(two.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(5));
        var stale = await RunDurableAsync("worker-a", async ct =>
        {
            await ChangePermitAsync(two.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(5));
            using var s = app.Services.CreateScope();
            await s.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsAdvisoryScopeStates.ExecuteUpdateAsync(x => x.SetProperty(y => y.LeaseUntil, DateTime.UtcNow.AddMinutes(-1)), ct);   // A paused too long
            Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync("worker-b")).Outcome);
        });
        Assert.Equal(SimopsRunOutcome.LostRace, stale.Outcome);
        var rows = await NoticesOfAsync(officer.User.Id);
        Assert.Single(rows, r => r.SupersededAt == null);                                                    // only the newest identity is active
        using (var s = app.Services.CreateScope())
        {
            var fresh = await s.ServiceProvider.GetRequiredService<SimopsAdvisoryService>().FreshnessAsync(new AdvisoryScope(true, new HashSet<string>()), null, SimopsAdvisoryRules.DefaultMaxPermits, CancellationToken.None);
            Assert.Equal(fresh.CurrentFingerprint, (await StateRowAsync()).LastFingerprint);                  // the state matches the newest data, not A's older read
        }

    }

    [Fact]
    public async Task Durable_change_during_a_pass_is_picked_up_by_the_next_pass_and_a_burst_is_coalesced_into_the_latest_identity()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var one = await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3));
        await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-burst");
        await ResetDurableAsync(); await RunDurableAsync();

        for (var i = 0; i < 5; i++) await ChangePermitAsync(one.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(1));   // a burst of committed changes
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);
        Assert.Equal(2, (await NoticesOfAsync(officer.User.Id)).Count);                                      // one notice for the latest identity (plus the baseline), not five
        // The change lands after the pass has evaluated: the pass reconciles what it read, and the next pass reconciles the change.
        await ChangePermitAsync(one.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(1));
        var first = await RunDurableAsync("w", async _ => await ChangePermitAsync(one.Id, p => p.PlannedEndAt = p.PlannedEndAt.AddMinutes(1)));
        Assert.Equal(SimopsRunOutcome.Reconciled, first.Outcome);
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync("w")).Outcome);
        Assert.Equal(4, (await NoticesOfAsync(officer.User.Id)).Count);
        Assert.Equal(SimopsRunOutcome.Unchanged, (await RunDurableAsync("w")).Outcome);
        Assert.Single((await NoticesOfAsync(officer.User.Id)), r => r.SupersededAt == null);
    }

    [Fact]
    public async Task Durable_notices_respect_role_organization_and_site_scope_and_read_state_is_per_recipient_on_the_server()
    {
        var one = await app.CreateScopeAsync(); var other = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        var a1 = await InsertPermitAsync(one, "ACTIVE", start, start.AddHours(3)); var a2 = await InsertPermitAsync(one, "APPROVED", start.AddHours(1), start.AddHours(4));
        var b1 = await InsertPermitAsync(other, "ACTIVE", start, start.AddHours(3)); var b2 = await InsertPermitAsync(other, "APPROVED", start.AddHours(1), start.AddHours(4));
        var siteOne = await SiteOfficerAsync(one.SiteId, "dur-s1"); var siteTwo = await SiteOfficerAsync(other.SiteId, "dur-s2");
        var companyUser = await app.CreateUserAsync(Email("dur-company"), RoleKeys.SafetyOfficer); var company = app.NewClient(); await company.LoginAsync(companyUser.Email!);
        var (admin, adminUser) = await SignInAsync(RoleKeys.Admin, "dur-admin"); var (owner, ownerUser) = await SignInAsync(RoleKeys.PlatformOwner, "dur-owner");
        var (worker, workerUser) = await SignInAsync(RoleKeys.Worker, "dur-worker"); var (supervisor, supervisorUser) = await SignInAsync(RoleKeys.Supervisor, "dur-super");
        await ResetDurableAsync(); await RunDurableAsync();
        var c = await InsertPermitAsync(one, "ACTIVE", start.AddMinutes(10), start.AddHours(2));
        var d = await InsertPermitAsync(other, "ACTIVE", start.AddMinutes(10), start.AddHours(2));
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableAsync()).Outcome);

        var forOne = (await NoticesOk(siteOne.Client)).GetProperty("notices").EnumerateArray().Select(n => n.GetProperty("pairKey").GetString()).ToList();
        Assert.Contains(PairKeyOf(a1, c), forOne); Assert.Contains(PairKeyOf(a2, c), forOne); Assert.DoesNotContain(forOne, k => k!.Contains(b1.Id) || k.Contains(d.Id));   // site isolation
        var forTwo = (await NoticesOk(siteTwo.Client)).GetProperty("notices").EnumerateArray().Select(n => n.GetProperty("pairKey").GetString()).ToList();
        Assert.Contains(PairKeyOf(b1, d), forTwo); Assert.DoesNotContain(forTwo, k => k!.Contains(a1.Id) || k.Contains(c.Id));
        var forCompany = (await NoticesOk(company)).GetProperty("notices").EnumerateArray().Select(n => n.GetProperty("pairKey").GetString()).ToList();
        Assert.Contains(PairKeyOf(a1, c), forCompany); Assert.Contains(PairKeyOf(b1, d), forCompany); Assert.Contains(PairKeyOf(b2, d), forCompany);

        foreach (var (client, user) in new[] { (admin, adminUser), (owner, ownerUser), (worker, workerUser), (supervisor, supervisorUser) })
        {
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/safety/simops/notices")).StatusCode);   // wrong role: refused, and never a recipient
            Assert.Equal(HttpStatusCode.Forbidden, (await client.PostJsonAsync("/api/safety/simops/notices/read-all", new { })).StatusCode);
            Assert.Empty(await NoticesOfAsync(user.Id));
        }
        Assert.True((await app.NewClient().GetAsync("/api/safety/simops/notices")).StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden);

        // Defence in depth: a stored row outside the officer's current sites is not shown, whatever the processor stored.
        using (var s = app.Services.CreateScope())
        {
            var db = s.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var template = (await NoticesOfAsync(siteTwo.User.Id)).First();
            db.SimopsAdvisoryNotices.Add(new SimopsAdvisoryNotice { OrganizationId = template.OrganizationId, RecipientId = siteOne.User.Id, PairKey = "x+y", PairFingerprint = "outside-scope-fingerprint", RuleVersion = template.RuleVersion,
                PermitAId = template.PermitAId, PermitBId = template.PermitBId, SiteId = other.SiteId, OverlapStart = template.OverlapStart, OverlapEnd = template.OverlapEnd });
            await db.SaveChangesAsync();
        }
        Assert.DoesNotContain((await NoticesOk(siteOne.Client)).GetProperty("notices").EnumerateArray(), n => n.GetProperty("pairKey").GetString() == "x+y");

        // Read state belongs to the recipient and survives a new session; another recipient's copy stays unread; someone else's notice cannot be touched.
        var mine = (await NoticesOk(siteOne.Client)).GetProperty("notices").EnumerateArray().First(n => n.GetProperty("pairKey").GetString() == PairKeyOf(a1, c)).GetProperty("id").GetString()!;
        var read = await siteOne.Client.PostJsonAsync($"/api/safety/simops/notices/{mine}/read", new { });
        Assert.Equal(HttpStatusCode.OK, read.StatusCode);
        var readAt = (await Json(read)).GetProperty("readAt").GetString();
        Assert.Equal(readAt, (await Json(await siteOne.Client.PostJsonAsync($"/api/safety/simops/notices/{mine}/read", new { }))).GetProperty("readAt").GetString());   // idempotent
        var secondSession = app.NewClient(); await secondSession.LoginAsync(siteOne.User.Email!);
        var after = (await NoticesOk(secondSession)).GetProperty("notices").EnumerateArray().Single(n => n.GetProperty("id").GetString() == mine);
        Assert.False(after.GetProperty("unread").GetBoolean()); Assert.NotEqual(JsonValueKind.Null, after.GetProperty("readAt").ValueKind);
        Assert.Equal(HttpStatusCode.NotFound, (await siteTwo.Client.PostJsonAsync($"/api/safety/simops/notices/{mine}/read", new { })).StatusCode);
        Assert.Null((await NoticesOfAsync(siteTwo.User.Id)).FirstOrDefault(n => n.Id == mine));
        var companyCopy = (await NoticesOfAsync(companyUser.Id)).Single(n => n.PairKey == PairKeyOf(a1, c));
        Assert.Null(companyCopy.ReadAt);                                                                      // another recipient's copy is independent
        var all = await Json(await siteOne.Client.PostJsonAsync("/api/safety/simops/notices/read-all", new { }));
        Assert.True(all.GetProperty("marked").GetInt32() >= 1);
        Assert.Equal(0, (await NoticesOk(siteOne.Client)).GetProperty("unread").GetInt32());
        Assert.Contains((await NoticesOfAsync(siteTwo.User.Id)), n => n.ReadAt is null && n.Origin == "NEW");  // read-all touched only the caller's own notices
    }

    [Fact]
    public async Task Durable_reading_notices_writes_nothing_and_the_processor_reports_disabled_when_switched_off()
    {
        var scope = await app.CreateScopeAsync();
        var start = DateTime.UtcNow.AddHours(1);
        await InsertPermitAsync(scope, "ACTIVE", start, start.AddHours(3)); await InsertPermitAsync(scope, "APPROVED", start.AddHours(1), start.AddHours(4));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-readonly");
        await ResetDurableAsync(); await RunDurableAsync();
        var before = await StateSnapshotAsync(); var rowsBefore = await NoticesOfAsync(officer.User.Id);
        await NoticesOk(officer.Client); await NoticesOk(officer.Client, history: true);
        Assert.Equal(before, await StateSnapshotAsync());                                                    // GET changed nothing, audit included
        Assert.Equal(rowsBefore.Select(r => r.ReadAt), (await NoticesOfAsync(officer.User.Id)).Select(r => r.ReadAt));

        using var s = app.Services.CreateScope();
        var off = new SimopsAdvisoryProcessor(s.ServiceProvider.GetRequiredService<SafePermitDbContext>(), s.ServiceProvider.GetRequiredService<SimopsAdvisoryService>(), s.ServiceProvider.GetRequiredService<SafePermit.Web.Security.AccessContext>(),
            s.ServiceProvider.GetRequiredService<SimopsAdvisoryInfrastructure>(), new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["SimopsAdvisory:Durable:Enabled"] = "false" }).Build(), NullLogger<SimopsAdvisoryProcessor>.Instance);
        Assert.Equal(SimopsRunOutcome.Disabled, (await off.RunOnceAsync("w", CancellationToken.None)).Outcome);
        var status = await off.StatusAsync(CancellationToken.None);
        Assert.Equal("DISABLED", status.Code); Assert.False(status.Durable);
    }

    [Fact]
    public async Task Durable_limited_coverage_ends_only_pairs_that_really_ended_and_keeps_unchanged_pairs_that_merely_fell_outside_the_list()
    {
        var scope = await app.CreateScopeAsync();
        var origin = DateTime.UtcNow.AddYears(-5);                                                           // sorts before every other permit in the shared database, so the small limit cuts only this test's pairs
        var end = DateTime.UtcNow.AddYears(1);
        var p = new List<Permit>();
        for (var i = 0; i < 6; i++) p.Add(await InsertPermitAsync(scope, "ACTIVE", origin.AddMinutes(i * 10), end));
        var officer = await SiteOfficerAsync(scope.SiteId, "dur-limited");
        var limit = new Dictionary<string, string?> { ["SimopsAdvisory:Durable:MaxPairs"] = "6" };
        await ResetDurableAsync();
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableWithAsync(limit)).Outcome);              // fifteen pairs, only six are listed (the cut falls between groups of equal start, so which six is not a matter of chance): coverage is limited
        Assert.Equal(6, (await NoticesOfAsync(officer.User.Id)).Count);
        var listed = await NoticesOk(officer.Client);
        Assert.True(listed.GetProperty("status").GetProperty("limited").GetBoolean());                      // the page is told the list is partial

        // Permit 0 really ends: its pairs end although the list is limited, and the pairs that now enter the list are announced.
        await ChangePermitAsync(p[0].Id, x => x.Status = "CLOSED");
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableWithAsync(limit)).Outcome);
        var rows = await NoticesOfAsync(officer.User.Id);
        Assert.All(rows.Where(r => r.PairKey.Contains(p[0].Id)), r => Assert.Equal("ENDED", r.SupersededReason));
        Assert.Equal(3, rows.Count(r => r.SupersededReason == "ENDED"));
        Assert.DoesNotContain(rows, r => !r.PairKey.Contains(p[0].Id) && r.SupersededAt != null);
        Assert.Equal(6, rows.Count(r => r.SupersededAt == null));

        // A new, earlier permit pushes unchanged pairs out of the six-pair list. They still overlap and did not change, so their notices stay; nothing is called ended or changed.
        await InsertPermitAsync(scope, "ACTIVE", origin.AddMinutes(5), end);
        var before = rows.Count(r => r.SupersededAt == null);
        Assert.Equal(SimopsRunOutcome.Reconciled, (await RunDurableWithAsync(limit)).Outcome);
        var after = await NoticesOfAsync(officer.User.Id);
        Assert.Equal(before, after.Count(r => r.SupersededAt == null && r.CreatedAt <= rows.Max(x => x.CreatedAt)));   // none of the earlier active notices was superseded
        Assert.Equal(3, after.Count(r => r.SupersededReason == "ENDED"));
        Assert.DoesNotContain(after, r => r.SupersededReason == "CHANGED");
    }
}
