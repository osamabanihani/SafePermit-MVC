using System.Diagnostics;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Fact]
    public async Task Batched_list_matches_authoritative_details_without_per_permit_queries()
    {
        var f = await ReleasedTaskAsync();
        var activeId = await ApprovedAsync(f);
        Assert.True((await f.Admin.PostJsonAsync($"/api/permits/{activeId}/activate")).IsSuccessStatusCode);
        var active = await Json(await f.Worker.GetAsync($"/api/permits/{activeId}"));
        object Body() => new { workCompleted = "yes", hazards = active.GetProperty("hazards").EnumerateArray().Select(_ => new { controlsWorked = "yes" }).ToArray(), unplannedHad = "none", incidentLevel = "none", siteSafe = true };
        // SQL Server accepts the canonical GUID with either casing. The list
        // lookup must not lose children written through an upper-case route.
        var first = await Json(await f.Worker.PostJsonAsync($"/api/permits/{activeId.ToUpperInvariant()}/report", Body()));
        Assert.True((await f.Supervisor.PostJsonAsync($"/api/permits/{activeId}/report/review", new { decision = "return", comment = "Clarify the final handback", reportId = first.GetProperty("report").GetProperty("id").GetString() })).IsSuccessStatusCode);
        var second = await Json(await f.Worker.PostJsonAsync($"/api/permits/{activeId.ToUpperInvariant()}/report", Body()));
        Assert.True((await f.Supervisor.PostJsonAsync($"/api/permits/{activeId}/report/review", new { decision = "acknowledge", reportId = second.GetProperty("report").GetProperty("id").GetString() })).IsSuccessStatusCode);
        string database;
        var seedIds = new List<string>();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            database = db.Database.GetDbConnection().Database;
            var original = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == activeId);
            var tag = Guid.NewGuid().ToString("N")[..8];
            for (var n = 0; n < 1000; n++)
            {
                var p = new Permit { OrganizationId = original.OrganizationId, PermitTypeId = original.PermitTypeId, SiteId = original.SiteId, WorkAreaId = original.WorkAreaId,
                    RequestedById = f.WorkerUser.Id, SupervisorId = f.SupervisorUser.Id, ChecklistTemplateId = original.ChecklistTemplateId,
                    PermitNumber = $"BATCH-{tag}-{n:D3}", Title = $"Synthetic batch item {n}", Status = "DRAFT", CreatedAt = DateTime.UtcNow.AddMinutes(n),
                    PlannedStartAt = DateTime.UtcNow.AddDays(1), PlannedEndAt = DateTime.UtcNow.AddDays(2) };
                db.Permits.Add(p); seedIds.Add(p.Id);
            }
            await db.SaveChangesAsync();
        }
        JsonElement listed;
        using (var counter = new PermitReadCounter(database))
        {
            listed = await Json(await f.Worker.GetAsync("/api/permits"));
            Assert.Equal(1001, listed.GetArrayLength());
            var commands = counter.Count;
            Assert.InRange(commands, 1, 130); // six 200-item batches, plus role lookup and expiry-job noise
            Console.WriteLine($"BATCHED_PERMIT_LIST records=1001 sqlCommands={commands}");
        }
        var samples = new[] { activeId, seedIds[0], seedIds[199], seedIds[999] };
        foreach (var id in samples)
        {
            var detail = await Json(await f.Worker.GetAsync($"/api/permits/{id}"));
            var row = listed.EnumerateArray().Single(x => x.GetProperty("id").GetString() == id);
            Assert.Equal(detail.GetRawText(), row.GetRawText());
        }
        foreach (var client in new[] { f.Supervisor, f.Safety, f.Admin })
        {
            var rows = await Json(await client.GetAsync("/api/permits"));
            var detail = await Json(await client.GetAsync($"/api/permits/{activeId}"));
            Assert.Equal(detail.GetRawText(), rows.EnumerateArray().Single(x => x.GetProperty("id").GetString() == activeId).GetRawText());
        }
        var filtered = await Json(await f.Worker.GetAsync("/api/permits?status=ACTIVE"));
        Assert.Single(filtered.EnumerateArray());
        var (other, _) = await SignInAsync(Data.ReferenceData.RoleKeys.Worker, "batch-other");
        Assert.Empty((await Json(await other.GetAsync("/api/permits"))).EnumerateArray());
    }

    private sealed class PermitReadCounter : IObserver<DiagnosticListener>, IObserver<KeyValuePair<string, object?>>, IDisposable
    {
        private readonly string database;
        private readonly IDisposable discovery;
        private readonly List<IDisposable> subscriptions = [];
        private int count;
        public int Count => Volatile.Read(ref count);
        public PermitReadCounter(string database) { this.database = database; discovery = DiagnosticListener.AllListeners.Subscribe(this); }
        public void OnNext(DiagnosticListener listener) { if (listener.Name == "Microsoft.EntityFrameworkCore") subscriptions.Add(listener.Subscribe(this)); }
        public void OnNext(KeyValuePair<string, object?> item) { if (item.Value is CommandExecutedEventData data && data.Command.Connection?.Database == database) Interlocked.Increment(ref count); }
        public void OnCompleted() { }
        public void OnError(Exception error) { }
        public void Dispose() { discovery.Dispose(); foreach (var subscription in subscriptions) subscription.Dispose(); }
    }
}
