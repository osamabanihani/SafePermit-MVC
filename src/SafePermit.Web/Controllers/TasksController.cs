using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record HazardInput(string? Hazard, string? Controls, int InitialLikelihood, int InitialSeverity, int ResidualLikelihood, int ResidualSeverity);
public sealed record HazardView(string Hazard, string Controls, int InitialLikelihood, int InitialSeverity, int InitialScore, int ResidualLikelihood, int ResidualSeverity, int ResidualScore);
public sealed record CreateTaskRequest(
    [Required, StringLength(80, MinimumLength = 1)] string Title,
    [Required, StringLength(500, MinimumLength = 1)] string Description,
    [Required] string PermitTypeId,
    [Required] string SiteId,
    [Required] string AreaId,
    DateTimeOffset PlannedStartAt,
    DateTimeOffset PlannedEndAt,
    [Required] IReadOnlyList<string> WorkerIds,
    [Required] IReadOnlyList<HazardInput> Hazards);
public sealed record UpdateTaskRequest(
    [Required, StringLength(80, MinimumLength = 1)] string Title,
    [Required, StringLength(500, MinimumLength = 1)] string Description,
    [Required] string PermitTypeId,
    [Required] string SiteId,
    [Required] string AreaId,
    DateTimeOffset PlannedStartAt,
    DateTimeOffset PlannedEndAt);
public sealed record RecommendRequest([Required] IReadOnlyList<HazardInput> Hazards, [StringLength(500)] string? Comment);
public sealed record ReturnRequest([Required, StringLength(500)] string Comment);
public sealed record ResendRequest([Required] IReadOnlyList<HazardInput> Hazards);
public sealed record TaskWorkerView(string Id, string Name);
public sealed record WorkerPermitView(string WorkerId, string PermitId, string PermitNumber, string Status);
public sealed record RecommendationView(string Decision, string? Comment, string By, DateTime At, bool Changed);
public sealed record TaskView(string Id, string Title, string Description, string PermitTypeId, string PermitTypeName, string SiteId, string SiteName, string AreaId, string AreaName,
    DateTime PlannedStartAt, DateTime PlannedEndAt, string SupervisorId, string SupervisorName, string Stage, DateTime? ReleasedAt, DateTime CreatedAt, int Version,
    IReadOnlyList<TaskWorkerView> Workers, IReadOnlyList<HazardView> Hazards, RecommendationView? Recommendation, IReadOnlyList<WorkerPermitView> Permits);
public sealed record WorkerCandidate(string Id, string FullName, string? EmployeeNumber, string? JobTitle);

/// <summary>
/// Supervisor tasks with named workers and planned hazards. A task starts awaiting the Safety Officer, who recommends it or returns it with a
/// reason; the supervisor fixes and resends, or releases a recommended task; only released tasks reach the named workers. Everything the browser module
/// enforced is enforced here, from the database: roles and their site scope, active workers, active site / area / permit type, schedule limits and
/// the planned-hazard scoring (the server computes every score, the browser's are never trusted).
/// </summary>
[ApiController]
[Route("api/tasks")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class TasksController(SafePermitDbContext db, AccessContext access, AuditWriter audit, SafePermit.Web.Email.EmailNotifier notifier) : ControllerBase
{
    private static readonly string[] Editable = ["DRAFT", "RETURNED_FOR_CORRECTION", "REJECTED", "CANCELLED", "EXPIRED"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;

    // ---------------------------------------------------------------- reading

    /// <summary>A worker sees the released tasks they are named on, a supervisor their own tasks, a Safety Officer the tasks waiting for a recommendation (queue=safety).</summary>
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? queue, CancellationToken cancel)
    {
        var tasks = db.Tasks.AsNoTracking().AsQueryable();
        if (queue == "safety")
        {
            var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
            if (scope is { Count: 0 }) return Denied();
            tasks = tasks.Where(t => t.Stage == "AWAITING_SAFETY");
            if (scope is not null) tasks = tasks.Where(t => scope.Contains(t.SiteId));
        }
        else
        {
            var supervisorScope = await access.SiteScopeAsync(UserId, RoleKeys.Supervisor, cancel);
            var isWorker = (await access.SiteScopeAsync(UserId, RoleKeys.Worker, cancel)) is not { Count: 0 };
            var isSupervisor = supervisorScope is not { Count: 0 };
            if (!isWorker && !isSupervisor) return Denied();
            var me = UserId;
            tasks = tasks.Where(t => (isSupervisor && t.SupervisorId == me) || (isWorker && t.Stage == "RELEASED" && db.TaskWorkers.Any(w => w.TaskId == t.Id && w.WorkerId == me)));
        }
        var rows = await tasks.OrderByDescending(t => t.CreatedAt).ToListAsync(cancel);
        var views = new List<TaskView>();
        foreach (var task in rows) views.Add(await ViewAsync(task, cancel));
        return Ok(views);
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> Get(string id, CancellationToken cancel)
    {
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (task is null || !await CanSeeAsync(task, cancel)) return NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task."));
        return Ok(await ViewAsync(task, cancel));
    }

    /// <summary>Active workers a supervisor may name (those who may work at the chosen site).</summary>
    [HttpGet("workers")]
    public async Task<IActionResult> Workers([FromQuery] string? siteId, CancellationToken cancel)
    {
        if (await access.SiteScopeAsync(UserId, RoleKeys.Supervisor, cancel) is { Count: 0 }) return Denied();
        var candidates = await ActiveWorkersAsync(cancel);
        var result = new List<WorkerCandidate>();
        foreach (var user in candidates)
        {
            if (siteId is not null && !await WorkerMayWorkAtAsync(user.Id, siteId, cancel)) continue;
            var number = await db.OrganizationMemberships.Where(m => m.UserId == user.Id && m.EmployeeNumber != null).Select(m => m.EmployeeNumber).FirstOrDefaultAsync(cancel);
            result.Add(new WorkerCandidate(user.Id, user.FullName, number, user.JobTitle));
        }
        return Ok(result.OrderBy(w => w.FullName));
    }

    // ---------------------------------------------------------------- supervisor

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateTaskRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return Problem400("INVALID_REQUEST", "Enter the work type, title (80 characters at most), description (500 at most), site, area and schedule.");
        var scopeCheck = await SupervisorScopeAsync(request.SiteId, cancel);
        if (scopeCheck is not null) return scopeCheck;
        var scope = await ValidateScopeAsync(request.PermitTypeId, request.SiteId, request.AreaId, request.PlannedStartAt, request.PlannedEndAt, cancel);
        if (scope.Error is not null) return scope.Error;
        var workerIds = request.WorkerIds.Distinct().ToList();
        if (workerIds.Count is 0 or > 50) return Problem400("WORKER_COUNT", "Choose between 1 and 50 named workers.");
        foreach (var workerId in workerIds)
        {
            var user = await db.Users.AsNoTracking().SingleOrDefaultAsync(u => u.Id == workerId, cancel);
            if (user is null || user.Status != "ACTIVE" || user.DeletedAt is not null || !await IsWorkerAsync(workerId, cancel) || !await WorkerMayWorkAtAsync(workerId, request.SiteId, cancel))
                return Problem400("WORKER_UNAVAILABLE", "A selected worker is no longer active or cannot work at this site. Refresh the list.");
        }
        var hazards = CleanHazards(request.Hazards, out var hazardError);
        if (hazardError is not null) return hazardError;

        var task = new WorkTask
        {
            OrganizationId = scope.Site!.OrganizationId, Title = request.Title.Trim(), Description = request.Description.Trim(), PermitTypeId = scope.Type!.Id,
            SiteId = scope.Site.Id, WorkAreaId = scope.Area!.Id, PlannedStartAt = scope.Start, PlannedEndAt = scope.End, SupervisorId = UserId, Stage = "AWAITING_SAFETY",
        };
        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancel);
            db.Tasks.Add(task);
            foreach (var workerId in workerIds) db.TaskWorkers.Add(new TaskWorker { TaskId = task.Id, WorkerId = workerId });
            AddHazardRows(task.Id, hazards!);
            audit.Add("TASK_CREATED", UserId, "task", task.Id);
            await db.SaveChangesAsync(cancel);
            await transaction.CommitAsync(cancel);
        });
        return Created($"/api/tasks/{task.Id}", await ViewAsync(task, cancel));
    }

    /// <summary>
    /// Corrects the scope. Refused while a worker permit of the task is under review or approved (it was judged against the old scope), and after
    /// release the work type, site and area can no longer change (the planned hazards were approved for them). A recommended task whose scope changes
    /// goes back to the Safety Officer.
    /// </summary>
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateTaskRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return Problem400("INVALID_REQUEST", "Enter the work type, title (80 characters at most), description (500 at most), site, area and schedule.");
        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (task is null || task.SupervisorId != UserId) return OwnerOnly(task);
        var scopeCheck = await SupervisorScopeAsync(request.SiteId, cancel);
        if (scopeCheck is not null) return scopeCheck;
        if (await db.Permits.AnyAsync(p => p.TaskId == id && !Editable.Contains(p.Status), cancel))
            return Conflict(new ErrorResponse("SCOPE_LOCKED", "The scope cannot be changed: a permit under review or approved exists for this task. Return it for correction or reject it first."));
        var scope = await ValidateScopeAsync(request.PermitTypeId, request.SiteId, request.AreaId, request.PlannedStartAt, request.PlannedEndAt, cancel);
        if (scope.Error is not null) return scope.Error;
        if (task.Stage == "RELEASED" && (scope.Type!.Id != task.PermitTypeId || scope.Site!.Id != task.SiteId || scope.Area!.Id != task.WorkAreaId))
            return Conflict(new ErrorResponse("SCOPE_LOCKED_AFTER_RELEASE", "The work type and location cannot change after release, because the hazards were approved for them. Create a new task."));
        var back = task.Stage == "RECOMMENDED";
        var changed = await AdvanceAsync(task, back ? "AWAITING_SAFETY" : task.Stage, cancel, t =>
        {
            t.Title = request.Title.Trim(); t.Description = request.Description.Trim(); t.PermitTypeId = scope.Type!.Id; t.SiteId = scope.Site!.Id;
            t.WorkAreaId = scope.Area!.Id; t.PlannedStartAt = scope.Start; t.PlannedEndAt = scope.End;
        });
        if (!changed) return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This task changed meanwhile. Reload and try again."));
        audit.Add("TASK_UPDATED", UserId, "task", id, back ? "{\"backToSafety\":true}" : null);
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(task, cancel));
    }

    /// <summary>Sends corrected hazards again after the Safety Officer returned the task.</summary>
    [HttpPost("{id}/resend")]
    public async Task<IActionResult> Resend(string id, [FromBody] ResendRequest request, CancellationToken cancel)
    {
        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (task is null || task.SupervisorId != UserId) return OwnerOnly(task);
        if (task.Stage != "RETURNED") return Conflict(new ErrorResponse("NOT_RETURNED", "Only a returned task can be sent again."));
        var hazards = CleanHazards(request.Hazards, out var hazardError);
        if (hazardError is not null) return hazardError;
        var result = await TransitionAsync(task, "AWAITING_SAFETY", hazards, cancel);
        return result ?? Ok(await ViewAsync(task, cancel));
    }

    [HttpPost("{id}/release")]
    public async Task<IActionResult> Release(string id, CancellationToken cancel)
    {
        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (task is null || task.SupervisorId != UserId) return OwnerOnly(task);
        if (task.Stage != "RECOMMENDED") return Conflict(new ErrorResponse("NOT_RECOMMENDED", "The safety officer must recommend the hazards before the task is released."));
        var ok = await AdvanceAsync(task, "RELEASED", cancel, t => t.ReleasedAt = DateTime.UtcNow);
        if (!ok) return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This task changed meanwhile. Reload and try again."));
        audit.Add("TASK_RELEASED", UserId, "task", id);
        var named = await db.TaskWorkers.Where(w => w.TaskId == id).Select(w => w.WorkerId).ToListAsync(cancel);
        var siteName = await db.Sites.Where(s => s.Id == task.SiteId).Select(s => s.Name).FirstOrDefaultAsync(cancel);
        var areaName = await db.WorkAreas.Where(a => a.Id == task.WorkAreaId).Select(a => a.Name).FirstOrDefaultAsync(cancel);
        await notifier.TaskReleasedAsync(task, named, siteName + " · " + areaName);
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(task, cancel));
    }

    // ---------------------------------------------------------------- Safety Officer

    [HttpPost("{id}/recommendation")]
    public async Task<IActionResult> Recommend(string id, [FromBody] RecommendRequest request, CancellationToken cancel)
    {
        var task = await SafetyTaskAsync(id, cancel);
        if (task.Error is not null) return task.Error;
        var hazards = CleanHazards(request.Hazards, out var hazardError);
        if (hazardError is not null) return hazardError;
        var sent = await HazardViewsAsync(id, cancel);
        var changed = !SameHazards(sent, hazards!);
        var snapshot = JsonSerializer.Serialize(new { sent, recommended = hazards }, Json);
        var result = await TransitionAsync(task.Task!, "RECOMMENDED", changed ? hazards : null, cancel, new TaskRecommendation
        {
            TaskId = id, Decision = "RECOMMENDED", Comment = string.IsNullOrWhiteSpace(request.Comment) ? null : request.Comment.Trim(), DecidedById = UserId, HazardsChanged = changed, HazardsSnapshot = snapshot,
        });
        return result ?? Ok(await ViewAsync(task.Task!, cancel));
    }

    [HttpPost("{id}/return")]
    public async Task<IActionResult> Return(string id, [FromBody] ReturnRequest request, CancellationToken cancel)
    {
        var task = await SafetyTaskAsync(id, cancel);
        if (task.Error is not null) return task.Error;
        var note = (request.Comment ?? "").Trim();
        if (note.Length < 5) return Problem400("COMMENT_REQUIRED", "Say what the supervisor should fix (5 characters or more).");
        var sent = await HazardViewsAsync(id, cancel);
        var result = await TransitionAsync(task.Task!, "RETURNED", null, cancel, new TaskRecommendation
        {
            TaskId = id, Decision = "RETURNED", Comment = note, DecidedById = UserId, HazardsChanged = false, HazardsSnapshot = JsonSerializer.Serialize(new { sent }, Json),
        });
        return result ?? Ok(await ViewAsync(task.Task!, cancel));
    }

    // ---------------------------------------------------------------- shared rules

    private async Task<(IActionResult? Error, WorkTask? Task)> SafetyTaskAsync(string id, CancellationToken cancel)
    {
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        if (scope is { Count: 0 }) return (StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Only a safety officer can recommend or return a task's hazards.")), null);
        var task = await db.Tasks.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (task is null || (scope is not null && !scope.Contains(task.SiteId))) return (NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task.")), null);
        if (task.Stage != "AWAITING_SAFETY") return (Conflict(new ErrorResponse("NOT_AWAITING_SAFETY", "This task is not waiting for a recommendation.")), null);
        return (null, task);
    }

    /// <summary>Moves a task to a new stage, optionally replacing its planned hazards and appending a recommendation record, in one transaction.</summary>
    private async Task<IActionResult?> TransitionAsync(WorkTask task, string stage, IReadOnlyList<HazardView>? newHazards, CancellationToken cancel, TaskRecommendation? record = null)
    {
        var fromVersion = task.Version;
        var ok = false;
        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancel);
            ok = await AdvanceAsync(task, stage, cancel, _ => { });
            if (!ok) return;
            if (newHazards is not null)
            {
                await db.TaskHazards.Where(h => h.TaskId == task.Id).ExecuteDeleteAsync(cancel);
                AddHazardRows(task.Id, newHazards);
            }
            if (record is not null) db.TaskRecommendations.Add(record);
            audit.Add("TASK_" + stage, UserId, "task", task.Id);
            await db.SaveChangesAsync(cancel);
            await transaction.CommitAsync(cancel);
        });
        return ok ? null : Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This task changed meanwhile (version " + fromVersion + "). Reload and try again."));
    }

    /// <summary>Optimistic stage change: succeeds only if nobody changed the task since it was read.</summary>
    private async Task<bool> AdvanceAsync(WorkTask task, string stage, CancellationToken cancel, Action<WorkTask> apply)
    {
        var expected = task.Version;
        apply(task);
        var now = DateTime.UtcNow;
        var rows = await db.Tasks.Where(t => t.Id == task.Id && t.Version == expected).ExecuteUpdateAsync(s => s
            .SetProperty(t => t.Stage, stage).SetProperty(t => t.Version, expected + 1).SetProperty(t => t.UpdatedAt, now)
            .SetProperty(t => t.Title, task.Title).SetProperty(t => t.Description, task.Description).SetProperty(t => t.PermitTypeId, task.PermitTypeId)
            .SetProperty(t => t.SiteId, task.SiteId).SetProperty(t => t.WorkAreaId, task.WorkAreaId).SetProperty(t => t.PlannedStartAt, task.PlannedStartAt)
            .SetProperty(t => t.PlannedEndAt, task.PlannedEndAt).SetProperty(t => t.ReleasedAt, task.ReleasedAt), cancel);
        if (rows == 0) return false;
        // Re-read the row so the entity matches what the database now holds (and carries no pending change).
        await db.Entry(task).ReloadAsync(cancel);
        return true;
    }

    private async Task<IActionResult?> SupervisorScopeAsync(string siteId, CancellationToken cancel)
    {
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.Supervisor, cancel);
        if (scope is { Count: 0 }) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Sign in as a supervisor before assigning work."));
        if (scope is not null && !scope.Contains(siteId)) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("SITE_NOT_IN_SCOPE", "You can assign work only at your own sites."));
        return null;
    }

    private sealed record ScopeResult(IActionResult? Error, PermitType? Type, Site? Site, WorkArea? Area, DateTime Start, DateTime End);

    private async Task<ScopeResult> ValidateScopeAsync(string permitTypeId, string siteId, string areaId, DateTimeOffset start, DateTimeOffset end, CancellationToken cancel)
    {
        ScopeResult Fail(string code, string message) => new(Problem400(code, message), null, null, null, default, default);
        var site = await db.Sites.AsNoTracking().SingleOrDefaultAsync(s => s.Id == siteId && s.Status == "ACTIVE", cancel);
        var area = site is null ? null : await db.WorkAreas.AsNoTracking().SingleOrDefaultAsync(a => a.Id == areaId && a.SiteId == site.Id && a.Status == "ACTIVE", cancel);
        if (site is null || area is null) return Fail("LOCATION_UNAVAILABLE", "Choose an active company site and work area.");
        var type = await db.PermitTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == permitTypeId && t.OrganizationId == site.OrganizationId && t.IsActive, cancel);
        if (type is null) return Fail("PERMIT_TYPE_UNAVAILABLE", "This work type is turned off or does not exist. Choose another one.");
        var s = start.UtcDateTime; var e = end.UtcDateTime;
        if (e <= s) return Fail("INVALID_SCHEDULE", "End date and time must be after the start.");
        if (e <= DateTime.UtcNow) return Fail("SCHEDULE_PASSED", "The task end time has already passed. Choose a current schedule.");
        var maximum = await db.OrganizationSettings.AsNoTracking().Where(x => x.OrganizationId == site.OrganizationId).Select(x => (int?)x.MaximumTaskHours).SingleOrDefaultAsync(cancel) ?? 24;
        if ((e - s).TotalHours > maximum) return Fail("SCHEDULE_TOO_LONG", $"The task is longer than the maximum permit duration set by the Admin ({maximum} hours). Shorten it.");
        return new(null, type, site, area, s, e);
    }

    /// <summary>Planned hazards: 1 to 20, a named hazard, specific controls, ratings 1 to 5, and controls that bring the residual score below 10 and below the starting score.</summary>
    private IReadOnlyList<HazardView>? CleanHazards(IReadOnlyList<HazardInput>? raw, out IActionResult? error)
    {
        error = null;
        if (raw is null || raw.Count == 0) { error = Problem400("HAZARDS_REQUIRED", "Add at least one hazard with its controls."); return null; }
        if (raw.Count > 20) { error = Problem400("TOO_MANY_HAZARDS", "At most 20 hazards."); return null; }
        var list = new List<HazardView>();
        for (var i = 0; i < raw.Count; i++)
        {
            var n = i + 1; var h = raw[i];
            var hazard = (h.Hazard ?? "").Trim(); var controls = (h.Controls ?? "").Trim();
            if (hazard.Length is < 3 or > 200) { error = Problem400("HAZARD_NAME", $"Hazard {n}: name the hazard (3 characters or more)."); return null; }
            if (controls.Length is < 10 or > 500) { error = Problem400("HAZARD_CONTROLS", $"Hazard {n}: write specific controls (10 characters or more)."); return null; }
            int[] ratings = [h.InitialLikelihood, h.InitialSeverity, h.ResidualLikelihood, h.ResidualSeverity];
            if (ratings.Any(r => r is < 1 or > 5)) { error = Problem400("HAZARD_RATINGS", $"Hazard {n}: rate likelihood and severity before and after the controls (1 to 5)."); return null; }
            var initial = h.InitialLikelihood * h.InitialSeverity; var residual = h.ResidualLikelihood * h.ResidualSeverity;
            if (residual >= 10 || residual >= initial) { error = Problem400("HAZARD_RESIDUAL", $"Hazard {n}: the controls must bring the risk below 10 and below the starting score."); return null; }
            list.Add(new HazardView(hazard, controls, h.InitialLikelihood, h.InitialSeverity, initial, h.ResidualLikelihood, h.ResidualSeverity, residual));
        }
        return list;
    }

    private void AddHazardRows(string taskId, IReadOnlyList<HazardView> hazards)
    {
        for (var i = 0; i < hazards.Count; i++)
        {
            var h = hazards[i];
            db.TaskHazards.Add(new TaskHazard
            {
                TaskId = taskId, Position = i + 1, HazardDescription = h.Hazard, ControlMeasures = h.Controls,
                Likelihood = h.InitialLikelihood, Severity = h.InitialSeverity, ResidualLikelihood = h.ResidualLikelihood, ResidualSeverity = h.ResidualSeverity,
            });
        }
    }

    private static bool SameHazards(IReadOnlyList<HazardView> a, IReadOnlyList<HazardView> b) => JsonSerializer.Serialize(a, Json) == JsonSerializer.Serialize(b, Json);

    private async Task<List<HazardView>> HazardViewsAsync(string taskId, CancellationToken cancel) =>
        (await db.TaskHazards.AsNoTracking().Where(h => h.TaskId == taskId).OrderBy(h => h.Position).ToListAsync(cancel))
            .Select(h => new HazardView(h.HazardDescription, h.ControlMeasures, h.Likelihood, h.Severity, h.Likelihood * h.Severity, h.ResidualLikelihood, h.ResidualSeverity, h.ResidualLikelihood * h.ResidualSeverity)).ToList();

    private async Task<List<User>> ActiveWorkersAsync(CancellationToken cancel)
    {
        var workerRole = await db.Roles.Where(r => r.Key == RoleKeys.Worker).Select(r => r.Id).SingleOrDefaultAsync(cancel);
        if (workerRole is null) return [];
        return await db.Users.AsNoTracking().Where(u => u.Status == "ACTIVE" && u.DeletedAt == null &&
            (db.UserRoles.Any(ur => ur.UserId == u.Id && ur.RoleId == workerRole) ||
             db.MembershipRoles.Any(mr => mr.RoleId == workerRole && mr.Membership.UserId == u.Id && mr.Membership.Status == "ACTIVE"))).OrderBy(u => u.FullName).ToListAsync(cancel);
    }

    private async Task<bool> IsWorkerAsync(string userId, CancellationToken cancel) => await access.SiteScopeAsync(userId, RoleKeys.Worker, cancel) is not { Count: 0 };

    private async Task<bool> WorkerMayWorkAtAsync(string userId, string siteId, CancellationToken cancel)
    {
        var scope = await new AccessContext(db).SiteScopeAsync(userId, RoleKeys.Worker, cancel);
        return scope is null || scope.Contains(siteId);
    }

    private async Task<bool> CanSeeAsync(WorkTask task, CancellationToken cancel)
    {
        if (task.SupervisorId == UserId) return true;
        if (task.Stage == "RELEASED" && await db.TaskWorkers.AnyAsync(w => w.TaskId == task.Id && w.WorkerId == UserId, cancel)) return true;
        var safety = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        if (safety is { Count: 0 }) return false;
        return safety is null || safety.Contains(task.SiteId);
    }

    private async Task<TaskView> ViewAsync(WorkTask task, CancellationToken cancel)
    {
        var type = await db.PermitTypes.AsNoTracking().Where(t => t.Id == task.PermitTypeId).Select(t => t.Name).SingleAsync(cancel);
        var site = await db.Sites.AsNoTracking().Where(s => s.Id == task.SiteId).Select(s => s.Name).SingleAsync(cancel);
        var area = await db.WorkAreas.AsNoTracking().Where(a => a.Id == task.WorkAreaId).Select(a => a.Name).SingleAsync(cancel);
        var supervisor = await db.Users.AsNoTracking().Where(u => u.Id == task.SupervisorId).Select(u => u.FullName).SingleAsync(cancel);
        var workers = await (from w in db.TaskWorkers.AsNoTracking() join u in db.Users on w.WorkerId equals u.Id where w.TaskId == task.Id orderby u.FullName select new TaskWorkerView(u.Id, u.FullName)).ToListAsync(cancel);
        var latest = await (from r in db.TaskRecommendations.AsNoTracking() join u in db.Users on r.DecidedById equals u.Id where r.TaskId == task.Id orderby r.CreatedAt descending select new { r, u.FullName }).FirstOrDefaultAsync(cancel);
        RecommendationView? recommendation = null;
        // The latest answer is shown only while it still applies to the current stage.
        if (latest is not null && ((latest.r.Decision == "RECOMMENDED" && task.Stage is "RECOMMENDED" or "RELEASED") || (latest.r.Decision == "RETURNED" && task.Stage == "RETURNED")))
            recommendation = new RecommendationView(latest.r.Decision, latest.r.Comment, latest.FullName, latest.r.CreatedAt, latest.r.HazardsChanged);
        var permits = await (from p in db.Permits.AsNoTracking() where p.TaskId == task.Id select new WorkerPermitView(p.RequestedById, p.Id, p.PermitNumber, p.Status)).ToListAsync(cancel);
        return new TaskView(task.Id, task.Title, task.Description, task.PermitTypeId, type, task.SiteId, site, task.WorkAreaId, area, task.PlannedStartAt, task.PlannedEndAt, task.SupervisorId, supervisor,
            task.Stage, task.ReleasedAt, task.CreatedAt, task.Version, workers, await HazardViewsAsync(task.Id, cancel), recommendation, permits);
    }

    private IActionResult Denied() => StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "This account does not have access to tasks in that role."));

    private ObjectResult Problem400(string code, string message) => StatusCode(StatusCodes.Status400BadRequest, new ErrorResponse(code, message));

    private IActionResult OwnerOnly(WorkTask? task) => task is null
        ? NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task."))
        : StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("NOT_OWNER", "Only the supervisor who assigned this task can change it."));
}
