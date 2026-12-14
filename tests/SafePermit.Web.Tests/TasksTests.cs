using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class TasksApiTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";
    private static async Task<JsonElement> Json(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    private async Task<(HttpClient Client, Data.Entities.User User)> SignInAsync(string role, string tag, string? siteScope = null)
    {
        var user = await app.CreateUserAsync(Email(tag));
        if (siteScope is null)
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.UserRoles.Add(new Data.Entities.UserRole { UserId = user.Id, RoleId = (await db.Roles.SingleAsync(r => r.Key == role)).Id });
            await db.SaveChangesAsync();
        }
        else await app.GrantSiteRoleAsync(user, role, siteScope);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return (client, user);
    }

    private static object Hazard(string name = "Falling objects", string controls = "Barrier tape and overhead exclusion zone", int il = 4, int isv = 4, int rl = 2, int rs = 2) =>
        new { hazard = name, controls, initialLikelihood = il, initialSeverity = isv, residualLikelihood = rl, residualSeverity = rs };

    private static object NewTask((string SiteId, string AreaId, string TypeId) scope, IEnumerable<string> workers, object[]? hazards = null, DateTimeOffset? start = null, DateTimeOffset? end = null, string title = "Replace valve") => new
    {
        title, description = "Replace the isolation valve on line 4.", permitTypeId = scope.TypeId, siteId = scope.SiteId, areaId = scope.AreaId,
        plannedStartAt = start ?? DateTimeOffset.UtcNow.AddHours(1), plannedEndAt = end ?? DateTimeOffset.UtcNow.AddHours(5), workerIds = workers.ToArray(), hazards = hazards ?? [Hazard()],
    };

    private async Task<string> CreateWorkerAsync(string tag = "task-worker") => (await app.CreateUserAsync(Email(tag), RoleKeys.Worker)).Id;

    [Fact]
    public async Task Only_supervisors_create_and_the_server_computes_the_hazard_scores()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/tasks")).StatusCode);
        var scope = await app.CreateScopeAsync();
        var worker = await CreateWorkerAsync();
        var (workerClient, _) = await SignInAsync(RoleKeys.Worker, "t-w");
        Assert.Equal(HttpStatusCode.Forbidden, (await workerClient.PostJsonAsync("/api/tasks", NewTask(scope, [worker]))).StatusCode);
        var (safety, _) = await SignInAsync(RoleKeys.SafetyOfficer, "t-s");
        Assert.Equal(HttpStatusCode.Forbidden, (await safety.PostJsonAsync("/api/tasks", NewTask(scope, [worker]))).StatusCode);

        var (supervisor, supervisorUser) = await SignInAsync(RoleKeys.Supervisor, "t-sup");
        var created = await supervisor.PostJsonAsync("/api/tasks", NewTask(scope, [worker]));
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var task = await Json(created);
        Assert.Equal("AWAITING_SAFETY", task.GetProperty("stage").GetString());
        Assert.Equal(supervisorUser.Id, task.GetProperty("supervisorId").GetString());
        var hazard = task.GetProperty("hazards")[0];
        Assert.Equal(16, hazard.GetProperty("initialScore").GetInt32());
        Assert.Equal(4, hazard.GetProperty("residualScore").GetInt32());
        Assert.Equal(1, task.GetProperty("workers").GetArrayLength());
        Assert.Equal(HttpStatusCode.BadRequest, (await supervisor.PostWithoutTokenAsync("/api/tasks", NewTask(scope, [worker]))).StatusCode);
    }

    [Fact]
    public async Task Invalid_tasks_are_refused_with_the_rule_that_failed()
    {
        var scope = await app.CreateScopeAsync();
        var worker = await CreateWorkerAsync();
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "t-inv");
        async Task<string> Refused(object body) => await (await supervisor.PostJsonAsync("/api/tasks", body)).ErrorCodeAsync();

        Assert.Equal("HAZARDS_REQUIRED", await Refused(NewTask(scope, [worker], hazards: [])));
        Assert.Equal("TOO_MANY_HAZARDS", await Refused(NewTask(scope, [worker], hazards: Enumerable.Range(0, 21).Select(i => Hazard("Hazard " + i)).ToArray())));
        Assert.Equal("HAZARD_NAME", await Refused(NewTask(scope, [worker], hazards: [Hazard(name: "ab")])));
        Assert.Equal("HAZARD_CONTROLS", await Refused(NewTask(scope, [worker], hazards: [Hazard(controls: "too short")])));
        Assert.Equal("HAZARD_RATINGS", await Refused(NewTask(scope, [worker], hazards: [Hazard(il: 6)])));
        Assert.Equal("HAZARD_RESIDUAL", await Refused(NewTask(scope, [worker], hazards: [Hazard(il: 5, isv: 5, rl: 4, rs: 3)]))); // residual 12 is not below 10
        Assert.Equal("HAZARD_RESIDUAL", await Refused(NewTask(scope, [worker], hazards: [Hazard(il: 2, isv: 2, rl: 2, rs: 2)]))); // residual equals the starting score
        Assert.Equal("WORKER_COUNT", await Refused(NewTask(scope, [])));
        Assert.Equal("WORKER_UNAVAILABLE", await Refused(NewTask(scope, ["no-such-user"])));
        var notWorker = await app.CreateUserAsync(Email("not-worker"), RoleKeys.Supervisor);
        Assert.Equal("WORKER_UNAVAILABLE", await Refused(NewTask(scope, [notWorker.Id])));
        var inactive = await app.CreateUserAsync(Email("inactive-worker"), RoleKeys.Worker, status: "INACTIVE");
        Assert.Equal("WORKER_UNAVAILABLE", await Refused(NewTask(scope, [inactive.Id])));
        var now = DateTimeOffset.UtcNow;
        Assert.Equal("INVALID_SCHEDULE", await Refused(NewTask(scope, [worker], start: now.AddHours(5), end: now.AddHours(2))));
        Assert.Equal("SCHEDULE_PASSED", await Refused(NewTask(scope, [worker], start: now.AddHours(-5), end: now.AddHours(-1))));
        Assert.Equal("SCHEDULE_TOO_LONG", await Refused(NewTask(scope, [worker], start: now.AddHours(1), end: now.AddHours(30))));
        Assert.Equal("LOCATION_UNAVAILABLE", await Refused(NewTask(await app.CreateScopeAsync(siteActive: false), [worker])));
        Assert.Equal("LOCATION_UNAVAILABLE", await Refused(NewTask(await app.CreateScopeAsync(areaActive: false), [worker])));
        Assert.Equal("PERMIT_TYPE_UNAVAILABLE", await Refused(NewTask(await app.CreateScopeAsync(typeActive: false), [worker])));
        var other = await app.CreateScopeAsync();
        Assert.Equal("LOCATION_UNAVAILABLE", await Refused(NewTask((scope.SiteId, other.AreaId, scope.TypeId), [worker]))); // the area belongs to another site
    }

    [Fact]
    public async Task A_supervisor_limited_to_one_site_assigns_work_only_there_and_only_to_workers_who_may_work_there()
    {
        var home = await app.CreateScopeAsync();
        var elsewhere = await app.CreateScopeAsync();
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "t-site", siteScope: home.SiteId);
        var worker = await CreateWorkerAsync();
        Assert.Equal(HttpStatusCode.Created, (await supervisor.PostJsonAsync("/api/tasks", NewTask(home, [worker]))).StatusCode);
        var denied = await supervisor.PostJsonAsync("/api/tasks", NewTask(elsewhere, [worker]));
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        Assert.Equal("SITE_NOT_IN_SCOPE", await denied.ErrorCodeAsync());

        var bound = await app.CreateUserAsync(Email("bound-worker"));
        await app.GrantSiteRoleAsync(bound, RoleKeys.Worker, elsewhere.SiteId);
        var company = await app.CreateUserAsync(Email("company-sup"), RoleKeys.Supervisor);
        var companyClient = app.NewClient();
        await companyClient.LoginAsync(company.Email!);
        Assert.Equal("WORKER_UNAVAILABLE", await (await companyClient.PostJsonAsync("/api/tasks", NewTask(home, [bound.Id]))).ErrorCodeAsync()); // that worker is limited to another site
        Assert.Equal(HttpStatusCode.Created, (await companyClient.PostJsonAsync("/api/tasks", NewTask(elsewhere, [bound.Id]))).StatusCode);

        var candidates = await Json(await companyClient.GetAsync($"/api/tasks/workers?siteId={home.SiteId}"));
        Assert.DoesNotContain(candidates.EnumerateArray(), c => c.GetProperty("id").GetString() == bound.Id);
        Assert.Contains(candidates.EnumerateArray(), c => c.GetProperty("id").GetString() == worker);
    }

    [Fact]
    public async Task The_review_cycle_recommend_release_return_and_resend_follows_the_stages_and_who_may_act()
    {
        var scope = await app.CreateScopeAsync();
        var workerId = await CreateWorkerAsync("flow-worker");
        var (worker, workerUser) = await SignInAsync(RoleKeys.Worker, "flow-w");
        var named = await app.CreateUserAsync(Email("named"), RoleKeys.Worker);
        var namedClient = app.NewClient();
        await namedClient.LoginAsync(named.Email!);
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "flow-sup");
        var (otherSupervisor, _) = await SignInAsync(RoleKeys.Supervisor, "flow-sup2");
        var (safety, safetyUser) = await SignInAsync(RoleKeys.SafetyOfficer, "flow-safety");

        var task = await Json(await supervisor.PostJsonAsync("/api/tasks", NewTask(scope, [named.Id, workerId])));
        var id = task.GetProperty("id").GetString()!;

        // not released: the named worker sees nothing, the safety queue has it
        Assert.Equal(0, (await Json(await namedClient.GetAsync("/api/tasks"))).GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, (await namedClient.GetAsync($"/api/tasks/{id}")).StatusCode);
        Assert.Contains((await Json(await safety.GetAsync("/api/tasks?queue=safety"))).EnumerateArray(), t => t.GetProperty("id").GetString() == id);
        Assert.Equal(HttpStatusCode.Forbidden, (await supervisor.GetAsync("/api/tasks?queue=safety")).StatusCode);

        // wrong people and wrong stages
        Assert.Equal("NOT_RECOMMENDED", await (await supervisor.PostJsonAsync($"/api/tasks/{id}/release")).ErrorCodeAsync());
        Assert.Equal("NOT_OWNER", await (await otherSupervisor.PostJsonAsync($"/api/tasks/{id}/release")).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Forbidden, (await supervisor.PostJsonAsync($"/api/tasks/{id}/recommendation", new { hazards = new[] { Hazard() } })).StatusCode);
        Assert.Equal("NOT_RETURNED", await (await supervisor.PostJsonAsync($"/api/tasks/{id}/resend", new { hazards = new[] { Hazard() } })).ErrorCodeAsync());

        // return needs a reason, then the supervisor fixes and resends
        Assert.Equal("COMMENT_REQUIRED", await (await safety.PostJsonAsync($"/api/tasks/{id}/return", new { comment = "no" })).ErrorCodeAsync());
        var returned = await Json(await safety.PostJsonAsync($"/api/tasks/{id}/return", new { comment = "Add a rescue plan to the controls." }));
        Assert.Equal("RETURNED", returned.GetProperty("stage").GetString());
        Assert.Equal("Add a rescue plan to the controls.", returned.GetProperty("recommendation").GetProperty("comment").GetString());
        Assert.Equal("NOT_AWAITING_SAFETY", await (await safety.PostJsonAsync($"/api/tasks/{id}/return", new { comment = "Again, please." })).ErrorCodeAsync());
        var resent = await Json(await supervisor.PostJsonAsync($"/api/tasks/{id}/resend", new { hazards = new[] { Hazard("Falling objects", "Barrier tape, exclusion zone and a written rescue plan") } }));
        Assert.Equal("AWAITING_SAFETY", resent.GetProperty("stage").GetString());
        Assert.Equal(JsonValueKind.Null, resent.GetProperty("recommendation").ValueKind);

        // the officer recommends with an edited hazard list: it replaces the planned hazards and is marked as changed
        var recommended = await Json(await safety.PostJsonAsync($"/api/tasks/{id}/recommendation", new { hazards = new[] { Hazard("Falling objects", "Barrier tape, exclusion zone and a written rescue plan"), Hazard("Hot surfaces", "Wait for cooling and use heat resistant gloves", 3, 3, 1, 2) }, comment = "Added the hot surface." }));
        Assert.Equal("RECOMMENDED", recommended.GetProperty("stage").GetString());
        Assert.Equal(2, recommended.GetProperty("hazards").GetArrayLength());
        Assert.True(recommended.GetProperty("recommendation").GetProperty("changed").GetBoolean());
        Assert.Equal(safetyUser.FullName, recommended.GetProperty("recommendation").GetProperty("by").GetString());
        Assert.Equal(0, (await Json(await namedClient.GetAsync("/api/tasks"))).GetArrayLength()); // still not released

        var released = await Json(await supervisor.PostJsonAsync($"/api/tasks/{id}/release"));
        Assert.Equal("RELEASED", released.GetProperty("stage").GetString());
        Assert.NotEqual(JsonValueKind.Null, released.GetProperty("releasedAt").ValueKind);
        var visible = await Json(await namedClient.GetAsync("/api/tasks"));
        Assert.Equal(1, visible.GetArrayLength());
        Assert.Equal(HttpStatusCode.OK, (await namedClient.GetAsync($"/api/tasks/{id}")).StatusCode);
        Assert.Equal(0, (await Json(await worker.GetAsync("/api/tasks"))).GetArrayLength()); // a worker who is not named sees nothing
        Assert.Equal("NOT_RECOMMENDED", await (await supervisor.PostJsonAsync($"/api/tasks/{id}/release")).ErrorCodeAsync());

        using var scopeDb = app.Services.CreateScope();
        var db = scopeDb.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(new[] { "RETURNED", "RECOMMENDED" }, await db.TaskRecommendations.Where(r => r.TaskId == id).OrderBy(r => r.CreatedAt).Select(r => r.Decision).ToArrayAsync());
        Assert.Equal(2, await db.TaskHazards.CountAsync(h => h.TaskId == id));
        Assert.True(await db.AuditLogs.AnyAsync(l => l.Action == "TASK_RELEASED" && l.EntityId == id));
        _ = workerUser;
    }

    [Fact]
    public async Task Scope_changes_follow_the_stage_the_permit_lock_and_the_release_rule()
    {
        var scope = await app.CreateScopeAsync();
        var other = await app.CreateScopeAsync();
        var worker = await app.CreateUserAsync(Email("scope-worker"), RoleKeys.Worker);
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "scope-sup");
        var (safety, _) = await SignInAsync(RoleKeys.SafetyOfficer, "scope-safety");
        var id = (await Json(await supervisor.PostJsonAsync("/api/tasks", NewTask(scope, [worker.Id])))).GetProperty("id").GetString()!;
        object Edit((string SiteId, string AreaId, string TypeId) target, string title) => new { title, description = "Replace the isolation valve on line 4.", permitTypeId = target.TypeId, siteId = target.SiteId, areaId = target.AreaId, plannedStartAt = DateTimeOffset.UtcNow.AddHours(1), plannedEndAt = DateTimeOffset.UtcNow.AddHours(6) };

        // awaiting safety: free to edit; recommended: an edit sends it back
        Assert.Equal(HttpStatusCode.OK, (await supervisor.PutJsonAsync($"/api/tasks/{id}", Edit(other, "Edited early"))).StatusCode);
        await safety.PostJsonAsync($"/api/tasks/{id}/recommendation", new { hazards = new[] { Hazard() } });
        var back = await Json(await supervisor.PutJsonAsync($"/api/tasks/{id}", Edit(other, "Edited after the recommendation")));
        Assert.Equal("AWAITING_SAFETY", back.GetProperty("stage").GetString());

        // a permit under review locks the scope; a returned one does not
        await safety.PostJsonAsync($"/api/tasks/{id}/recommendation", new { hazards = new[] { Hazard() } });
        await supervisor.PostJsonAsync($"/api/tasks/{id}/release");
        await app.CreatePermitForTaskAsync(id, worker.Id, "PENDING_SUPERVISOR_REVIEW");
        Assert.Equal("SCOPE_LOCKED", await (await supervisor.PutJsonAsync($"/api/tasks/{id}", Edit(other, "Locked"))).ErrorCodeAsync());

        // after release the work type, site and area can never change; a permit-free task can still change title and schedule
        var free = await Json(await supervisor.PostJsonAsync("/api/tasks", NewTask(scope, [worker.Id])));
        var freeId = free.GetProperty("id").GetString()!;
        await safety.PostJsonAsync($"/api/tasks/{freeId}/recommendation", new { hazards = new[] { Hazard() } });
        await supervisor.PostJsonAsync($"/api/tasks/{freeId}/release");
        Assert.Equal("SCOPE_LOCKED_AFTER_RELEASE", await (await supervisor.PutJsonAsync($"/api/tasks/{freeId}", Edit(other, "Moved"))).ErrorCodeAsync());
        var renamed = await supervisor.PutJsonAsync($"/api/tasks/{freeId}", Edit(scope, "Renamed after release"));
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);
        Assert.Equal("RELEASED", (await Json(renamed)).GetProperty("stage").GetString());
        var (otherSupervisor, _) = await SignInAsync(RoleKeys.Supervisor, "scope-other");
        Assert.Equal("NOT_OWNER", await (await otherSupervisor.PutJsonAsync($"/api/tasks/{freeId}", Edit(scope, "Hijack"))).ErrorCodeAsync());
    }

    [Fact]
    public async Task Two_safety_officers_cannot_both_decide_the_same_task()
    {
        var scope = await app.CreateScopeAsync();
        var worker = await app.CreateUserAsync(Email("race-worker"), RoleKeys.Worker);
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "race-sup");
        var (first, _) = await SignInAsync(RoleKeys.SafetyOfficer, "race-s1");
        var (second, _) = await SignInAsync(RoleKeys.SafetyOfficer, "race-s2");
        var id = (await Json(await supervisor.PostJsonAsync("/api/tasks", NewTask(scope, [worker.Id])))).GetProperty("id").GetString()!;
        var results = await Task.WhenAll(
            first.PostJsonAsync($"/api/tasks/{id}/recommendation", new { hazards = new[] { Hazard() } }),
            second.PostJsonAsync($"/api/tasks/{id}/return", new { comment = "Needs a rescue plan." }));
        var ok = results.Count(r => r.StatusCode == HttpStatusCode.OK);
        Assert.Equal(1, ok);
        Assert.All(results.Where(r => r.StatusCode != HttpStatusCode.OK), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));
        using var scopeDb = app.Services.CreateScope();
        Assert.Equal(1, await scopeDb.ServiceProvider.GetRequiredService<SafePermitDbContext>().TaskRecommendations.CountAsync(r => r.TaskId == id));
    }
}
