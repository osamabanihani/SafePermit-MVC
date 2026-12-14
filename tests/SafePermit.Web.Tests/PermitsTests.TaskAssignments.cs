using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Fact]
    public async Task Two_named_workers_submit_separate_private_permits_for_the_same_task()
    {
        var flow = await ReleasedTaskAsync();
        var (secondWorker, secondUser) = await SignInAsync(RoleKeys.Worker, "paired-worker");
        var (stranger, _) = await SignInAsync(RoleKeys.Worker, "unassigned-worker");
        var created = await flow.Supervisor.PostJsonAsync("/api/tasks", new
        {
            title = "Two workers, separate permits",
            description = "Inspect separate valves in the assigned work area.",
            permitTypeId = flow.Scope.TypeId,
            siteId = flow.Scope.SiteId,
            areaId = flow.Scope.AreaId,
            plannedStartAt = DateTimeOffset.UtcNow.AddHours(-1),
            plannedEndAt = DateTimeOffset.UtcNow.AddHours(5),
            workerIds = new[] { flow.WorkerUser.Id, secondUser.Id },
            hazards = new[] { Hazard() }
        });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var taskId = (await Json(created)).GetProperty("id").GetString()!;

        foreach (var worker in new[] { flow.Worker, secondWorker })
        {
            Assert.Equal(HttpStatusCode.NotFound,
                (await worker.PostJsonAsync("/api/permits", new { taskId })).StatusCode);
        }

        Assert.Equal(HttpStatusCode.OK, (await flow.Safety.PostJsonAsync(
            $"/api/tasks/{taskId}/recommendation", new { hazards = new[] { Hazard() } })).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await flow.Supervisor.PostJsonAsync($"/api/tasks/{taskId}/release")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await stranger.PostJsonAsync("/api/permits", new { taskId })).StatusCode);

        var ids = new List<string>();
        var numbers = new List<string>();
        foreach (var worker in new[] { flow.Worker, secondWorker })
        {
            var response = await worker.PostJsonAsync("/api/permits", new { taskId });
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var draft = await Json(response);
            var id = draft.GetProperty("id").GetString()!;
            ids.Add(id);
            numbers.Add(draft.GetProperty("permitNumber").GetString()!);
            Assert.Equal(taskId, draft.GetProperty("taskId").GetString());
            Assert.Equal(1, draft.GetProperty("plannedWorkerCount").GetInt32());

            var duplicate = await worker.PostJsonAsync("/api/permits", new { taskId });
            Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
            Assert.Equal("PERMIT_EXISTS", await duplicate.ErrorCodeAsync());

            Assert.Equal(HttpStatusCode.OK,
                (await PutAsync(worker, $"/api/permits/{id}/details", Details(workers: 1))).StatusCode);
            Assert.Equal(HttpStatusCode.OK,
                (await PutAsync(worker, $"/api/permits/{id}/checklist", new { answers = Answers() })).StatusCode);
            Assert.Equal(HttpStatusCode.OK,
                (await worker.PostJsonAsync($"/api/permits/{id}/submit")).StatusCode);
            Assert.Equal("PENDING_SUPERVISOR_REVIEW", await StatusAsync(worker, id));
        }

        Assert.NotEqual(ids[0], ids[1]);
        Assert.NotEqual(numbers[0], numbers[1]);
        Assert.Equal(HttpStatusCode.NotFound,
            (await flow.Worker.GetAsync($"/api/permits/{ids[1]}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await secondWorker.GetAsync($"/api/permits/{ids[0]}")).StatusCode);

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var saved = await db.Permits.AsNoTracking().Where(p => p.TaskId == taskId).ToListAsync();
        Assert.Equal(2, saved.Count);
        Assert.Equal(
            new[] { flow.WorkerUser.Id, secondUser.Id }.OrderBy(id => id),
            saved.Select(p => p.RequestedById).OrderBy(id => id));
        Assert.All(saved, permit => Assert.Equal("PENDING_SUPERVISOR_REVIEW", permit.Status));
    }
}
