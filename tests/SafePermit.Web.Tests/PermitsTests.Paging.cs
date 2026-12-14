using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
namespace SafePermit.Web.Tests;
/// <summary>Gap register G07-a / slice S2: the paged permit contract (GET /api/permits/page). It must show exactly what GET /api/permits shows, one bounded page at a time.</summary>
public sealed partial class PermitsApiTests
{
    private async Task SeedPagingRowsAsync(Flow f, string anchorPermitId, string tag, int drafts, int pendingSafety, int sameTimeTies)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var original = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == anchorPermitId);
        var tie = DateTime.UtcNow.AddHours(-3);
        Permit Make(string number, string status, DateTime created) => new()
        {
            OrganizationId = original.OrganizationId, PermitTypeId = original.PermitTypeId, SiteId = original.SiteId, WorkAreaId = original.WorkAreaId,
            RequestedById = f.WorkerUser.Id, SupervisorId = f.SupervisorUser.Id, ChecklistTemplateId = original.ChecklistTemplateId,
            PermitNumber = number, Title = $"Synthetic paging item {number}", Status = status, CreatedAt = created,
            PlannedStartAt = DateTime.UtcNow.AddDays(1), PlannedEndAt = DateTime.UtcNow.AddDays(2)
        };
        for (var n = 0; n < drafts; n++) db.Permits.Add(Make($"PG-{tag}-D{n:D3}", "DRAFT", DateTime.UtcNow.AddMinutes(-n)));
        for (var n = 0; n < pendingSafety; n++) db.Permits.Add(Make($"PG-{tag}-S{n:D3}", "PENDING_SAFETY_REVIEW", DateTime.UtcNow.AddMinutes(-n - 500)));
        // Rows that share one exact timestamp: only the unique tie-breaker keeps a page boundary from repeating or skipping them.
        for (var n = 0; n < sameTimeTies; n++) db.Permits.Add(Make($"PG-{tag}-T{n:D3}", "PENDING_SAFETY_REVIEW", tie));
        await db.SaveChangesAsync();
    }

    private static async Task<(List<JsonElement> Items, JsonElement First, int Pages)> WalkAsync(HttpClient client, string query, int pageSize)
    {
        var items = new List<JsonElement>(); JsonElement first = default; var page = 1; int pages;
        do
        {
            var body = await Json(await client.GetAsync($"/api/permits/page?{query}{(query.Length > 0 ? "&" : "")}page={page}&pageSize={pageSize}"));
            if (page == 1) first = body.Clone();
            pages = body.GetProperty("pages").GetInt32();
            items.AddRange(body.GetProperty("items").EnumerateArray().Select(x => x.Clone()));
            page++;
        } while (page <= pages && page < 1000);
        return (items, first, pages);
    }

    [Fact]
    public async Task Paged_list_is_complete_deterministic_and_filtered_before_paging()
    {
        var f = await ReleasedTaskAsync();
        var anchor = await ApprovedAsync(f);
        var tag = Guid.NewGuid().ToString("N")[..6];
        await SeedPagingRowsAsync(f, anchor, tag, drafts: 130, pendingSafety: 60, sameTimeTies: 80);

        var all = (await Json(await f.Worker.GetAsync("/api/permits"))).EnumerateArray().Select(x => x.GetProperty("id").GetString()!).ToList();
        Assert.Equal(all.Count, all.Distinct().Count());

        // Walk every page: nothing missing, nothing repeated, the same permits as the full list, and the same sequence on a second walk.
        var (items, first, pages) = await WalkAsync(f.Worker, "", 37);
        var ids = items.Select(x => x.GetProperty("id").GetString()!).ToList();
        Assert.Equal(all.Count, first.GetProperty("total").GetInt32());
        Assert.Equal((int)Math.Ceiling(all.Count / 37.0), pages);
        Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.True(all.OrderBy(x => x).SequenceEqual(ids.OrderBy(x => x)), "the pages together hold exactly the permits the full list holds");
        var (again, _, _) = await WalkAsync(f.Worker, "", 37);
        Assert.Equal(ids, again.Select(x => x.GetProperty("id").GetString()!).ToList());
        var createdAt = items.Select(x => x.GetProperty("createdAt").GetDateTime()).ToList();
        Assert.True(createdAt.SequenceEqual(createdAt.OrderByDescending(x => x)), "newest first across page boundaries");

        // A different page size walks the same sequence (the order does not depend on where the pages are cut).
        var (otherSize, _, _) = await WalkAsync(f.Worker, "", 11);
        Assert.Equal(ids, otherSize.Select(x => x.GetProperty("id").GetString()!).ToList());

        // Boundaries and clamps: an oversized page is capped, a page past the end is empty with the true total, page 0 behaves as page 1.
        var capped = await Json(await f.Worker.GetAsync("/api/permits/page?pageSize=100000"));
        Assert.Equal(200, capped.GetProperty("pageSize").GetInt32());
        Assert.Equal(200, capped.GetProperty("items").GetArrayLength());
        var beyond = await Json(await f.Worker.GetAsync($"/api/permits/page?page=9999&pageSize=50"));
        Assert.Equal(0, beyond.GetProperty("items").GetArrayLength());
        Assert.Equal(all.Count, beyond.GetProperty("total").GetInt32());
        var zero = await Json(await f.Worker.GetAsync("/api/permits/page?page=0&pageSize=5"));
        Assert.Equal(1, zero.GetProperty("page").GetInt32());

        // Filters apply before paging: the status total is the whole filtered set, and the per-status counts describe the whole searched set.
        var draftTotal = (await Json(await f.Worker.GetAsync("/api/permits?status=DRAFT"))).GetArrayLength();
        var drafts = await Json(await f.Worker.GetAsync("/api/permits/page?status=DRAFT&pageSize=10"));
        Assert.Equal(draftTotal, drafts.GetProperty("total").GetInt32());
        Assert.Equal(10, drafts.GetProperty("items").GetArrayLength());
        Assert.All(drafts.GetProperty("items").EnumerateArray(), x => Assert.Equal("DRAFT", x.GetProperty("status").GetString()));
        Assert.Equal(all.Count, first.GetProperty("counts").EnumerateObject().Sum(c => c.Value.GetInt32()));
        var searched = await Json(await f.Worker.GetAsync($"/api/permits/page?q=PG-{tag}-T0&pageSize=500"));
        Assert.Equal(80, searched.GetProperty("total").GetInt32());
        Assert.Equal(80, searched.GetProperty("counts").GetProperty("PENDING_SAFETY_REVIEW").GetInt32());
        var none = await Json(await f.Worker.GetAsync("/api/permits/page?q=no-such-permit-anywhere"));
        Assert.Equal(0, none.GetProperty("total").GetInt32());
        Assert.Equal(0, none.GetProperty("items").GetArrayLength());

        // A row in a page is the same record the detail endpoint returns.
        var sample = items[items.Count / 2]; var sampleId = sample.GetProperty("id").GetString()!;
        Assert.Equal((await Json(await f.Worker.GetAsync($"/api/permits/{sampleId}"))).GetRawText(), sample.GetRawText());
    }

    [Fact]
    public async Task Paged_list_keeps_role_isolation_and_refuses_anonymous_callers()
    {
        var f = await ReleasedTaskAsync();
        var anchor = await ApprovedAsync(f);
        var tag = Guid.NewGuid().ToString("N")[..6];
        await SeedPagingRowsAsync(f, anchor, tag, drafts: 40, pendingSafety: 25, sameTimeTies: 10);

        async Task<(int Total, List<string> Ids)> Both(HttpClient c)
        {
            var full = (await Json(await c.GetAsync("/api/permits"))).EnumerateArray().Select(x => x.GetProperty("id").GetString()!).ToList();
            var (items, first, _) = await WalkAsync(c, "", 9);
            var ids = items.Select(x => x.GetProperty("id").GetString()!).ToList();
            Assert.Equal(full.Count, first.GetProperty("total").GetInt32());
            Assert.True(full.OrderBy(x => x).SequenceEqual(ids.OrderBy(x => x)), "a page can never reach a permit the full list would not show");
            return (first.GetProperty("total").GetInt32(), ids);
        }
        var worker = await Both(f.Worker); var supervisor = await Both(f.Supervisor); var safety = await Both(f.Safety); var admin = await Both(f.Admin);
        Assert.True(admin.Total >= worker.Total);
        Assert.True(safety.Total < admin.Total, "the Safety Officer never sees other people's drafts");
        var safetyBody = await Json(await f.Safety.GetAsync("/api/permits/page?status=DRAFT&pageSize=5"));
        Assert.Equal(0, safetyBody.GetProperty("total").GetInt32());

        var (other, _) = await SignInAsync(Data.ReferenceData.RoleKeys.Worker, "paging-other");
        var otherBody = await Json(await other.GetAsync("/api/permits/page"));
        Assert.Equal(0, otherBody.GetProperty("total").GetInt32());
        Assert.Equal(0, otherBody.GetProperty("items").GetArrayLength());

        var anonymous = await app.NewClient().GetAsync("/api/permits/page");
        Assert.Equal(System.Net.HttpStatusCode.Unauthorized, anonymous.StatusCode);
    }
}
