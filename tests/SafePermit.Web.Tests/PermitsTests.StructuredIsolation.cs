using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
namespace SafePermit.Web.Tests;

/// <summary>
/// Plan 62 / M3-b1: the structured isolation plan (draft, record, read). Disposable database only. Nothing here approves a plan, and every test that records
/// a revision also proves that the legacy isolation, the permit and the gates did not move.
/// </summary>
public sealed partial class PermitsApiTests
{
    private static object Point(string label, string? equipment = null, string energy = "Electrical supply 400 V at panel 7") =>
        new { label, equipmentReference = equipment, locationText = (string?)null, energyType = "Electrical", energyDescription = energy, isolationMethod = (string?)null, requiredState = (string?)null, lockTagReference = (string?)null };
    private static string Base(string iso) => $"/api/safety/isolations/{iso}";
    private static async Task<HttpResponseMessage> DeleteWithTokenAsync(HttpClient client, string path)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(HttpMethod.Delete, path);
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }
    private static async Task<JsonElement> Body(HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();
    private async Task<(string Draft, int Version)> NewDraftAsync(Flow f, string iso, int? basedOn = null)
    {
        var r = await f.Safety.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = basedOn });
        Assert.Equal(HttpStatusCode.Created, r.StatusCode);
        var b = await Body(r);
        return (b.GetProperty("id").GetString()!, b.GetProperty("version").GetInt32());
    }
    private async Task<int> SaveDraftAsync(Flow f, string iso, string draft, int version, params object[] points)
    {
        var r = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = version, points });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return (await Body(r)).GetProperty("version").GetInt32();
    }
    private async Task<JsonElement> RecordDraftAsync(Flow f, string iso, string draft, int version, string? note = null)
    {
        var r = await f.Safety.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = version, recordNote = note });
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return await Body(r);
    }
    private async Task<(string Iso, string Draft, int Version)> RecordedPlanAsync(Flow f, string? note = "First plan")
    {
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A", "MCC-4"), Point("Valve V-12", null, "Pressurized steam line"));
        await RecordDraftAsync(f, iso, draft, v, note);
        return (iso, draft, v + 1);
    }
    private async Task<(int Revisions, int Drafts, int Points, int Audit)> PlanCountsAsync(string iso)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var ids = await db.IsolationPlanRevisions.Where(r => r.IsolationId == iso).Select(r => r.Id).ToListAsync();
        return (await db.IsolationPlanRevisions.CountAsync(r => r.IsolationId == iso && r.Status == "RECORDED"), await db.IsolationPlanRevisions.CountAsync(r => r.IsolationId == iso && r.Status == "DRAFT"),
            await db.IsolationPlanPoints.CountAsync(p => ids.Contains(p.RevisionId)), await db.AuditLogs.CountAsync(a => ids.Contains(a.EntityId!) && a.Action.StartsWith("ISOLATION_PLAN_")));
    }
    private sealed class FailPlanAudit(string action) : SaveChangesInterceptor
    {
        public bool Triggered { get; private set; }
        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (!Triggered && eventData.Context!.ChangeTracker.Entries<AuditLog>().Any(e => e.State == EntityState.Added && e.Entity.Action == action)) { Triggered = true; throw new InvalidOperationException("Injected plan audit failure."); }
            return ValueTask.FromResult(result);
        }
    }

    [Fact]
    public async Task A_plan_is_drafted_saved_and_recorded_without_approving_anything_or_moving_the_legacy_record()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var legacyBefore = await IsolationSnapshotAsync(iso);
        var review = await Body(await f.Safety.GetAsync($"/api/safety/review/{id}"));
        var (draft, v) = await NewDraftAsync(f, iso);
        Assert.Equal(1, v);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A", "MCC-4"), Point("Valve V-12", null, "Pressurized steam line"));
        Assert.Equal(2, v);
        var recorded = await RecordDraftAsync(f, iso, draft, v, "  Initial plan  ");
        Assert.Equal(1, recorded.GetProperty("revisionNumber").GetInt32());
        Assert.Equal("RECORDED", recorded.GetProperty("status").GetString());
        Assert.True(recorded.GetProperty("recordedNotApproved").GetBoolean());
        Assert.Equal(64, recorded.GetProperty("contentHash").GetString()!.Length);
        Assert.Equal("Initial plan", recorded.GetProperty("recordNote").GetString());
        Assert.DoesNotContain("approv", recorded.GetRawText().Replace("recordedNotApproved", "", StringComparison.Ordinal), StringComparison.OrdinalIgnoreCase);
        // The legacy record, the permit and the gate answer did not move (same row, same version, no audit of the legacy kind).
        Assert.Equal(legacyBefore, await IsolationSnapshotAsync(iso));
        Assert.Equal(review.GetRawText(), (await Body(await f.Safety.GetAsync($"/api/safety/review/{id}"))).GetRawText());
        Assert.Equal((1, 0, 2, 3), await PlanCountsAsync(iso));      // one recorded revision, no open draft, two points, three audit rows (created, saved, recorded)
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var row = await db.IsolationPlanRevisions.AsNoTracking().Include(r => r.Points).SingleAsync(r => r.Id == draft);
        Assert.Equal(f.SafetyUser.Id, row.RecordedById); Assert.Equal(f.SafetyUser.Id, row.CreatedById);
        Assert.Equal(StructuredIsolationController.HashOf(row.Points), row.ContentHash);
    }

    [Fact]
    public async Task A_recorded_revision_is_immutable_and_a_change_makes_another_revision_that_supersedes_it()
    {
        var f = await ReleasedTaskAsync();
        var (iso, draft1, _) = await RecordedPlanAsync(f);
        using (var scope = app.Services.CreateScope())
        {
            var first = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().IsolationPlanRevisions.AsNoTracking().SingleAsync(r => r.Id == draft1);
            // Every route that edits a draft refuses a recorded one and says which revision it became.
            var save = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft1}", new { expectedVersion = first.Version, points = new[] { Point("Changed label") } });
            Assert.Equal(HttpStatusCode.Conflict, save.StatusCode); Assert.Equal("DRAFT_ALREADY_RECORDED", await save.ErrorCodeAsync());
            var discard = await DeleteWithTokenAsync(f.Safety, Base(iso) + $"/plan/drafts/{draft1}?expectedVersion={first.Version}");
            Assert.Equal(HttpStatusCode.Conflict, discard.StatusCode); Assert.Equal("DRAFT_ALREADY_RECORDED", await discard.ErrorCodeAsync());
        }
        var (draft2, v) = await NewDraftAsync(f, iso, basedOn: 1);
        var copied = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.Equal(2, copied.GetProperty("draft").GetProperty("points").GetArrayLength());           // copied from revision 1
        v = await SaveDraftAsync(f, iso, draft2, v, Point("Breaker 4A", "MCC-4"), Point("Valve V-12"), Point("Isolator I-3"));
        var second = await RecordDraftAsync(f, iso, draft2, v, "Scope grew");
        Assert.Equal(2, second.GetProperty("revisionNumber").GetInt32());
        var read = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.Equal(2, read.GetProperty("currentRevision").GetProperty("revisionNumber").GetInt32());
        Assert.Equal(3, read.GetProperty("currentRevision").GetProperty("points").GetArrayLength());
        Assert.Equal(2, read.GetProperty("revisions").GetArrayLength());
        Assert.Equal(2, read.GetProperty("revisions")[0].GetProperty("supersededBy").GetInt32());
        using var check = app.Services.CreateScope(); var db = check.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var rows = await db.IsolationPlanRevisions.AsNoTracking().Include(r => r.Points).Where(r => r.IsolationId == iso).OrderBy(r => r.RevisionNumber).ToListAsync();
        Assert.Equal(2, rows[0].Points.Count);                                                          // revision 1 untouched
        Assert.Equal(StructuredIsolationController.HashOf(rows[0].Points), rows[0].ContentHash);
        Assert.Equal(rows[0].Id, rows[1].SupersedesRevisionId);
    }

    [Fact]
    public async Task Recording_twice_makes_one_revision_and_the_duplicate_says_which_one()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A"));
        await RecordDraftAsync(f, iso, draft, v);
        var again = await f.Safety.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = v });
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        var body = await Body(again);
        Assert.Equal("DRAFT_ALREADY_RECORDED", body.GetProperty("code").GetString()); Assert.Equal(1, body.GetProperty("revisionNumber").GetInt32());
        Assert.Equal((1, 0, 1, 3), await PlanCountsAsync(iso));
    }

    [Fact]
    public async Task Only_the_site_safety_officer_writes_plans_and_nobody_else_gets_past_the_door()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        var (systemAdmin, _) = await SignInAsync(RoleKeys.SystemAdmin, "plan-sysadmin");
        var (elsewhere, _) = await SignInAtSiteAsync(RoleKeys.SafetyOfficer, await app.CreateSiteAsync(), "plan-elsewhere");
        foreach (var (name, client, expected) in new[] { ("worker", f.Worker, HttpStatusCode.Forbidden), ("supervisor", f.Supervisor, HttpStatusCode.Forbidden), ("admin", f.Admin, HttpStatusCode.Forbidden), ("system admin", systemAdmin, HttpStatusCode.Forbidden), ("other-site officer", elsewhere, HttpStatusCode.NotFound) })
        {
            Assert.Equal(expected, (await client.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null })).StatusCode);
            Assert.Equal(expected, (await client.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = v, points = new[] { Point("Breaker 4A") } })).StatusCode);
            Assert.Equal(expected, (await client.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = v })).StatusCode);
            Assert.Equal(expected, (await DeleteWithTokenAsync(client, Base(iso) + $"/plan/drafts/{draft}?expectedVersion={v}")).StatusCode);
        }
        Assert.Equal(HttpStatusCode.NotFound, (await elsewhere.GetAsync(Base(iso) + "/structured")).StatusCode);
        // The platform owner has no operational access at all, and an anonymous caller is not signed in.
        var owner = await app.CreateUserAsync($"plan-owner-{Guid.NewGuid():N}@example.test", RoleKeys.PlatformOwner);
        using var ownerClient = app.NewClient(); await ownerClient.LoginAsync(owner.Email!);
        Assert.Equal(HttpStatusCode.Forbidden, (await ownerClient.GetAsync(Base(iso) + "/structured")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await ownerClient.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null })).StatusCode);
        using var anonymous = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Base(iso) + "/structured")).StatusCode);
        Assert.Equal((0, 1, 0, 1), await PlanCountsAsync(iso));     // nothing changed through any of the refused calls
        // A request that omits the CSRF token is refused as every other write.
        Assert.False((await f.Safety.PostWithoutTokenAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = v })).IsSuccessStatusCode);
    }

    [Fact]
    public async Task Names_and_drafts_are_visible_only_where_the_owner_decided_and_the_list_hides_the_verifier_from_workers_and_supervisors()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A"));
        await RecordDraftAsync(f, iso, draft, v);
        var (open, ov) = await NewDraftAsync(f, iso, basedOn: 1);                                         // an open draft exists as well
        var (systemAdmin, _) = await SignInAsync(RoleKeys.SystemAdmin, "plan-names-sys");
        var name = f.SafetyUser.FullName;
        var officer = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.Equal(name, officer.GetProperty("currentRevision").GetProperty("recordedByName").GetString());
        Assert.Equal(open, officer.GetProperty("draft").GetProperty("id").GetString());
        Assert.True(officer.GetProperty("canRecord").GetBoolean());
        foreach (var admin in new[] { f.Admin, systemAdmin })
        {
            var read = await Body(await admin.GetAsync(Base(iso) + "/structured"));
            Assert.Equal(name, read.GetProperty("currentRevision").GetProperty("recordedByName").GetString());   // administrators may read recorded revisions with names ...
            Assert.Equal(JsonValueKind.Null, read.GetProperty("draft").ValueKind);                              // ... but never a draft
            Assert.False(read.GetProperty("canRecord").GetBoolean());
            Assert.DoesNotContain("Breaker", read.GetProperty("draft").GetRawText());
        }
        foreach (var other in new[] { f.Worker, f.Supervisor })
        {
            var response = await other.GetAsync(Base(iso) + "/structured");
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            var raw = await response.Content.ReadAsStringAsync(); var read = JsonDocument.Parse(raw).RootElement;
            Assert.Equal("Safety Officer", read.GetProperty("currentRevision").GetProperty("recordedByRole").GetString());      // role and time, not the name
            Assert.NotEqual(JsonValueKind.Null, read.GetProperty("currentRevision").GetProperty("recordedAt").ValueKind);
            Assert.Equal(JsonValueKind.Null, read.GetProperty("currentRevision").GetProperty("recordedByName").ValueKind);
            Assert.Equal(JsonValueKind.Null, read.GetProperty("draft").ValueKind);
            Assert.DoesNotContain(name, raw); Assert.DoesNotContain(f.SafetyUser.Id, raw);
        }
        // The existing isolation list: the verifier's name is hidden from the worker and the supervisor and kept for the officer and the administrators.
        await SafetyOk(await f.Safety.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        foreach (var (client, shown) in new[] { (f.Safety, true), (f.Admin, true), (systemAdmin, true), (f.Worker, false), (f.Supervisor, false) })
        {
            var list = await Body(await client.GetAsync($"/api/safety/isolations?permit={id}"));
            var row = list.EnumerateArray().Single(r => r.GetProperty("id").GetString() == iso);
            Assert.Equal("VERIFIED", row.GetProperty("status").GetString());
            Assert.NotEqual(JsonValueKind.Null, row.GetProperty("decidedAt").ValueKind);                       // the time stays for everyone who may see the record
            if (shown) Assert.Equal(name, row.GetProperty("decidedByName").GetString()); else Assert.Equal(JsonValueKind.Null, row.GetProperty("decidedByName").ValueKind);
        }
    }

    [Fact]
    public async Task Invalid_input_is_refused_with_field_errors_and_nothing_from_the_body_sets_the_recorder_or_scope()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        var tooMany = Enumerable.Range(1, 51).Select(i => Point("Point " + i)).ToArray();
        var cases = new object[][]
        {
            [Point("ab")],                                            // label too short
            [Point("Breaker 4A", null, "xx")],                        // description too short
            [Point("Break\u0007er 4A")],                              // control character
            [Point(new string('x', 161))],                            // label too long
            tooMany,                                                  // more than 50 points
        };
        foreach (var points in cases)
        {
            var r = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = v, points });
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            var body = await Body(r);
            Assert.Equal("INVALID_REQUEST", body.GetProperty("code").GetString()); Assert.True(body.GetProperty("fields").GetArrayLength() >= 1);
        }
        Assert.Contains("points[0].label", (await Body(await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = v, points = new[] { Point("ab") } }))).GetProperty("fields").GetRawText());
        var missing = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { points = new[] { Point("Breaker 4A") } });
        Assert.Equal(HttpStatusCode.BadRequest, missing.StatusCode); Assert.Equal("EXPECTED_VERSION_REQUIRED", await missing.ErrorCodeAsync());
        var empty = await f.Safety.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = v });
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode); Assert.Equal("NO_POINTS", await empty.ErrorCodeAsync());
        Assert.Equal((0, 1, 0, 1), await PlanCountsAsync(iso));
        // Fields the server owns are ignored when sent.
        var forged = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = v, organizationId = "x", siteId = "other-site", recordedById = f.WorkerUser.Id, revisionNumber = 99, contentHash = "forged", points = new[] { Point("Breaker 4A") } });
        Assert.Equal(HttpStatusCode.OK, forged.StatusCode);
        await RecordDraftAsync(f, iso, draft, v + 1);
        using var scope = app.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().IsolationPlanRevisions.AsNoTracking().SingleAsync(r => r.Id == draft);
        Assert.Equal(f.SafetyUser.Id, row.RecordedById); Assert.Equal(f.Scope.SiteId, row.SiteId); Assert.Equal(1, row.RevisionNumber); Assert.NotEqual("forged", row.ContentHash);
    }

    [Fact]
    public async Task Two_simultaneous_drafts_saves_and_records_produce_exactly_one_winner_each()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        using var second = app.NewClient(); await second.LoginAsync(f.SafetyUser.Email!);
        var created = await Task.WhenAll(f.Safety.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null }), second.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null }));
        Assert.Single(created, r => r.StatusCode == HttpStatusCode.Created);
        var loser = created.Single(r => r.StatusCode != HttpStatusCode.Created);
        Assert.Equal(HttpStatusCode.Conflict, loser.StatusCode); Assert.Equal("DRAFT_EXISTS", await loser.ErrorCodeAsync());
        Assert.Equal((0, 1, 0, 1), await PlanCountsAsync(iso));
        var draft = (await Body(created.Single(r => r.StatusCode == HttpStatusCode.Created))).GetProperty("id").GetString()!;
        var saves = await Task.WhenAll(f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = 1, points = new[] { Point("From the first window") } }),
            second.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = 1, points = new[] { Point("From the second window") } }));
        Assert.Single(saves, r => r.StatusCode == HttpStatusCode.OK);
        var stale = saves.Single(r => r.StatusCode != HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var staleBody = await Body(stale);
        Assert.Equal("CONCURRENT_UPDATE", staleBody.GetProperty("code").GetString());
        Assert.Equal(2, staleBody.GetProperty("current").GetProperty("version").GetInt32());                  // the page can show the current draft without a blind retry
        var records = await Task.WhenAll(f.Safety.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = 2 }), second.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = 2 }));
        Assert.Single(records, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Equal(HttpStatusCode.Conflict, records.Single(r => r.StatusCode != HttpStatusCode.OK).StatusCode);
        Assert.Equal((1, 0, 1, 3), await PlanCountsAsync(iso));       // one revision, one point; audit rows: created, the one winning save, recorded
        // A record racing a discard also ends with exactly one outcome.
        var (draft2, v2) = await NewDraftAsync(f, iso, basedOn: 1);
        var raced = await Task.WhenAll(f.Safety.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft2}/record", new { expectedVersion = v2 }), DeleteWithTokenAsync(second, Base(iso) + $"/plan/drafts/{draft2}?expectedVersion={v2}"));
        Assert.Single(raced, r => r.StatusCode == HttpStatusCode.OK);
        var counts = await PlanCountsAsync(iso);
        Assert.Equal(0, counts.Drafts);                                                                       // the draft is either recorded or discarded, never both and never left open
        Assert.Equal(raced[0].StatusCode == HttpStatusCode.OK ? 2 : 1, counts.Revisions);
    }

    [Theory]
    [InlineData("ISOLATION_PLAN_DRAFT_CREATED")]
    [InlineData("ISOLATION_PLAN_DRAFT_SAVED")]
    [InlineData("ISOLATION_PLAN_RECORDED")]
    [InlineData("ISOLATION_PLAN_DISCARDED")]
    public async Task A_failed_audit_save_rolls_back_the_whole_plan_write_and_the_same_request_then_succeeds_once(string action)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        string? draft = null; var version = 1;
        if (action != "ISOLATION_PLAN_DRAFT_CREATED")
        {
            (draft, version) = await NewDraftAsync(f, iso);
            if (action == "ISOLATION_PLAN_RECORDED") version = await SaveDraftAsync(f, iso, draft, version, Point("Breaker 4A"));
        }
        var before = await PlanCountsAsync(iso);
        var failure = new FailPlanAudit(action);
        using var failingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services => services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));
        using var client = failingApp.CreateClient(); await client.LoginAsync(f.SafetyUser.Email!);
        Task<HttpResponseMessage> Send(HttpClient c) => action switch
        {
            "ISOLATION_PLAN_DRAFT_CREATED" => c.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null }),
            "ISOLATION_PLAN_DRAFT_SAVED" => c.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = version, points = new[] { Point("Breaker 4A") } }),
            "ISOLATION_PLAN_RECORDED" => c.PostJsonAsync(Base(iso) + $"/plan/drafts/{draft}/record", new { expectedVersion = version }),
            _ => DeleteWithTokenAsync(c, Base(iso) + $"/plan/drafts/{draft}?expectedVersion={version}"),
        };
        Assert.Equal(HttpStatusCode.InternalServerError, (await Send(client)).StatusCode);
        Assert.True(failure.Triggered, "The failure must occur when saving the audit row.");
        Assert.Equal(before, await PlanCountsAsync(iso));                       // data change and audit row are one unit
        if (draft is not null) { using var scope = app.Services.CreateScope(); Assert.Equal(version, (await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().IsolationPlanRevisions.AsNoTracking().SingleAsync(r => r.Id == draft)).Version); }
        Assert.True((await Send(f.Safety)).IsSuccessStatusCode);                // the same request, same version, now succeeds once
        var after = await PlanCountsAsync(iso);
        Assert.Equal(before.Audit + 1, after.Audit);
    }

    [Fact]
    public async Task Recording_never_changes_the_legacy_isolation_and_legacy_verify_and_release_still_work_beside_a_recorded_plan()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A"));
        await RecordDraftAsync(f, iso, draft, v);
        Assert.Equal("PENDING", (await IsolationSnapshotAsync(iso)).Status);                // a recorded plan is not a verification
        await SafetyOk(await f.Safety.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        await SafetyOk(await f.Safety.PostJsonAsync(Base(iso) + "/release", new { evidence = "Locks removed and returned", expectedVersion = 2 }));
        var after = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.Equal(1, after.GetProperty("currentRevision").GetProperty("revisionNumber").GetInt32());   // the plan is untouched by the legacy decisions
        Assert.False(after.GetProperty("linkage").GetProperty("legacyEvidenceLinkedToRevision").GetBoolean());
        Assert.False(after.GetProperty("canRecord").GetBoolean());
        var closed = await f.Safety.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null });
        Assert.Equal(HttpStatusCode.Conflict, closed.StatusCode); Assert.Equal("ISOLATION_CLOSED", await closed.ErrorCodeAsync());
    }

    [Fact]
    public async Task A_discarded_draft_stays_as_a_row_and_a_new_draft_can_be_started()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        var stale = await DeleteWithTokenAsync(f.Safety, Base(iso) + $"/plan/drafts/{draft}?expectedVersion={v + 5}");
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode); Assert.Equal("CONCURRENT_UPDATE", await stale.ErrorCodeAsync());
        var missing = await DeleteWithTokenAsync(f.Safety, Base(iso) + $"/plan/drafts/{draft}");
        Assert.Equal("EXPECTED_VERSION_REQUIRED", await missing.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.OK, (await DeleteWithTokenAsync(f.Safety, Base(iso) + $"/plan/drafts/{draft}?expectedVersion={v}")).StatusCode);
        using (var scope = app.Services.CreateScope()) Assert.Equal("DISCARDED", (await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().IsolationPlanRevisions.AsNoTracking().SingleAsync(r => r.Id == draft)).Status);
        var again = await f.Safety.PutJsonAsync(Base(iso) + $"/plan/drafts/{draft}", new { expectedVersion = v + 1, points = new[] { Point("Breaker 4A") } });
        Assert.Equal("DRAFT_NOT_OPEN", await again.ErrorCodeAsync());
        await NewDraftAsync(f, iso);
        var read = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.Equal(JsonValueKind.Null, read.GetProperty("currentRevision").ValueKind);                      // discarded drafts never appear as revisions
        Assert.Equal(0, read.GetProperty("revisions").GetArrayLength());
    }

    [Fact]
    public async Task Reading_writes_nothing_and_the_evidence_summary_is_additive_for_every_role()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var item = async (HttpClient c) => (await Body(await c.GetAsync($"/api/permits/{id}/safety-evidence"))).GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("key").GetString() == "isolations").GetProperty("items")[0];
        var none = await item(f.Worker);
        Assert.Equal(JsonValueKind.Null, none.GetProperty("structured").GetProperty("currentRevisionNumber").ValueKind); Assert.Equal(0, none.GetProperty("structured").GetProperty("pointCount").GetInt32());
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A"), Point("Valve V-12"));
        await RecordDraftAsync(f, iso, draft, v);
        var db0 = await RowCountsAsync();
        foreach (var client in new[] { f.Worker, f.Supervisor, f.Safety, f.Admin })
        {
            var s = (await item(client)).GetProperty("structured");
            Assert.Equal(1, s.GetProperty("currentRevisionNumber").GetInt32()); Assert.Equal(2, s.GetProperty("pointCount").GetInt32());
            Assert.Equal(3, s.EnumerateObject().Count());                                                    // a number, a count and a time: no names or roles in the summary
            await client.GetAsync(Base(iso) + "/structured");
        }
        Assert.Equal(db0, await RowCountsAsync());                                                            // no GET changed a row, an audit entry or a version
        // The summary adds a property; every legacy property of the item keeps its value.
        var legacy = await item(f.Worker);
        Assert.Equal("Versioned isolation", legacy.GetProperty("title").GetString()); Assert.Equal("PENDING", legacy.GetProperty("status").GetString()); Assert.Equal("Electrical supply locked at panel 7", legacy.GetProperty("details").GetString());
    }
    private async Task<(int, int, int, int)> RowCountsAsync()
    {
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        return (await db.IsolationPlanRevisions.CountAsync(), await db.IsolationPlanPoints.CountAsync(), await db.AuditLogs.CountAsync(), (int)await db.PermitIsolations.SumAsync(i => (long)i.Version));
    }

    [Fact]
    public async Task The_feature_is_off_unless_switched_on_and_off_means_unavailable_with_no_evidence_summary_and_untouched_legacy_flows()
    {
        Assert.False(StructuredIsolationOptions.From(new ConfigurationBuilder().Build()).Enabled);          // the default
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        using var off = app.WithWebHostBuilder(b => b.UseSetting(StructuredIsolationOptions.SettingName, "false"));
        using var client = off.CreateClient(); await client.LoginAsync(f.SafetyUser.Email!);
        var read = await Body(await client.GetAsync(Base(iso) + "/structured"));
        Assert.False(read.GetProperty("available").GetBoolean()); Assert.Equal("DISABLED", read.GetProperty("reason").GetString());
        var write = await client.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = (int?)null });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, write.StatusCode); Assert.Equal("STRUCTURED_LOTO_UNAVAILABLE", await write.ErrorCodeAsync());
        var evidence = await client.GetStringAsync($"/api/permits/{id}/safety-evidence");
        Assert.DoesNotContain("\"structured\":", evidence);                                                 // no summary; the only addition is the reason, and only for authorised viewers
        Assert.Contains("\"structuredUnavailable\":\"DISABLED\"", evidence);
        using var worker = off.CreateClient(); await worker.LoginAsync(f.WorkerUser.Email!);
        Assert.DoesNotContain("structured", await worker.GetStringAsync($"/api/permits/{id}/safety-evidence"));   // exactly the legacy shape
        Assert.Equal((0, 0, 0, 0), await PlanCountsAsync(iso));
        await SafetyOk(await client.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));   // legacy decisions are untouched
    }

    [Fact]
    public async Task The_database_itself_refuses_a_recorded_revision_that_lacks_its_recorder_or_hash()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var (draft, _) = await NewDraftAsync(f, iso);
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await Assert.ThrowsAnyAsync<Exception>(() => db.IsolationPlanRevisions.Where(r => r.Id == draft).ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "RECORDED")));
        await Assert.ThrowsAnyAsync<Exception>(() => db.IsolationPlanRevisions.Where(r => r.Id == draft).ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "APPROVED")));    // there is no approved status
        await Assert.ThrowsAnyAsync<Exception>(async () => { db.IsolationPlanRevisions.Add(new IsolationPlanRevision { OrganizationId = (await db.Permits.AsNoTracking().FirstAsync()).OrganizationId, SiteId = f.Scope.SiteId, PermitId = (await db.PermitIsolations.AsNoTracking().SingleAsync(i => i.Id == iso)).PermitId, IsolationId = iso, CreatedById = f.SafetyUser.Id }); await db.SaveChangesAsync(); });   // a second open draft
    }
}
