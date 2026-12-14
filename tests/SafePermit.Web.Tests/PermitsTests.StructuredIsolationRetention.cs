using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Slice G (document 74): what people see while the guard is not verified, and a switch-off (soft) rollback that keeps every stored plan.</summary>
public sealed partial class PermitsApiTests
{
    private async Task<string> PlanRowsAsync(string iso)
    {
        using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var revisions = await db.IsolationPlanRevisions.AsNoTracking().Where(r => r.IsolationId == iso).OrderBy(r => r.Id).ToListAsync();
        var ids = revisions.Select(r => r.Id).ToList();
        var points = await db.IsolationPlanPoints.AsNoTracking().Where(p => ids.Contains(p.RevisionId)).OrderBy(p => p.Id).ToListAsync();
        return JsonSerializer.Serialize(new
        {
            revisions = revisions.Select(r => new { r.Id, r.Status, r.RevisionNumber, r.Version, r.CreatedById, r.RecordedById, r.RecordedAt, r.ContentHash, r.RecordNote }),
            points = points.Select(p => new { p.Id, p.RevisionId, p.Sequence, p.Label, p.EnergyDescription })
        });
    }

    [Fact]
    public async Task A_disabled_guard_makes_structured_plans_unavailable_without_touching_legacy_work()
    {
        var f = await ReleasedTaskAsync();
        var (iso, _, _) = await RecordedPlanAsync(f);
        var rows = await PlanRowsAsync(iso);
        async Task Guard(string action) { using var scope = app.Services.CreateScope(); await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Database.ExecuteSqlRawAsync(action + " TRIGGER TR_isolation_plan_retention ON DATABASE"); }
        await Guard("DISABLE");
        try
        {
            var read = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
            Assert.False(read.GetProperty("available").GetBoolean()); Assert.Equal("SCHEMA_MISSING", read.GetProperty("reason").GetString());
            var raw = await f.Worker.GetStringAsync(Base(iso) + "/structured");
            Assert.DoesNotContain("SCHEMA_MISSING", raw); Assert.DoesNotContain("GUARD", raw);
            var write = await f.Safety.PostJsonAsync(Base(iso) + "/plan/drafts", new { basedOnRevision = 1 });
            Assert.Equal(HttpStatusCode.ServiceUnavailable, write.StatusCode); Assert.Equal("STRUCTURED_LOTO_UNAVAILABLE", await write.ErrorCodeAsync());
            await SafetyOk(await f.Safety.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
            Assert.Equal(rows, await PlanRowsAsync(iso));
        }
        finally { await Guard("ENABLE"); }
        Assert.True((await Body(await f.Safety.GetAsync(Base(iso) + "/structured"))).GetProperty("available").GetBoolean());
    }

    [Fact]
    public async Task Switching_the_feature_off_keeps_every_plan_row_and_the_verifier_name_restriction_and_switching_it_on_shows_the_same_plans()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var (draft, v) = await NewDraftAsync(f, iso);
        v = await SaveDraftAsync(f, iso, draft, v, Point("Breaker 4A"));
        await RecordDraftAsync(f, iso, draft, v);
        var (open, openVersion) = await NewDraftAsync(f, iso, basedOn: 1);
        var (discarded, discardedVersion) = (open, openVersion);
        Assert.True((await DeleteWithTokenAsync(f.Safety, Base(iso) + $"/plan/drafts/{discarded}?expectedVersion={discardedVersion}")).IsSuccessStatusCode);
        await NewDraftAsync(f, iso, basedOn: 1);                                                            // recorded, discarded and draft rows all exist
        var rows = await PlanRowsAsync(iso);
        var before = (await Body(await f.Safety.GetAsync(Base(iso) + "/structured"))).GetRawText();

        using (var off = app.WithWebHostBuilder(b => b.UseSetting(StructuredIsolationOptions.SettingName, "false")))
        {
            using var officer = off.CreateClient(); await officer.LoginAsync(f.SafetyUser.Email!);
            using var worker = off.CreateClient(); await worker.LoginAsync(f.WorkerUser.Email!);
            foreach (var client in new[] { officer, worker })
            {
                var read = await client.GetStringAsync(Base(iso) + "/structured");
                Assert.Contains("\"available\":false", read); Assert.DoesNotContain(f.SafetyUser.FullName, read); Assert.DoesNotContain("Breaker", read);
            }
            await SafetyOk(await officer.PostJsonAsync(Base(iso) + "/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
            foreach (var (client, shown) in new[] { (officer, true), (worker, false) })
            {
                var row = (await Body(await client.GetAsync($"/api/safety/isolations?permit={id}"))).EnumerateArray().Single(r => r.GetProperty("id").GetString() == iso);
                Assert.Equal(shown ? JsonValueKind.String : JsonValueKind.Null, row.GetProperty("decidedByName").ValueKind);
            }
            Assert.Equal(rows, await PlanRowsAsync(iso));
        }

        Assert.Equal(rows, await PlanRowsAsync(iso));
        var after = await Body(await f.Safety.GetAsync(Base(iso) + "/structured"));
        Assert.True(after.GetProperty("available").GetBoolean());
        var earlier = JsonDocument.Parse(before).RootElement;
        foreach (var part in new[] { "currentRevision", "revisions", "draft" })
            Assert.Equal(earlier.GetProperty(part).GetRawText(), after.GetProperty(part).GetRawText());
    }
}
