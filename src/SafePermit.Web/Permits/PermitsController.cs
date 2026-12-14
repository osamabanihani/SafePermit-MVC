using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

public sealed record CreatePermitRequest([Required] string TaskId);
public sealed record PermitDetailsRequest(
    [StringLength(1000)] string? WorkDetails, int PlannedWorkerCount, [StringLength(500)] string? ToolsAndEquipment,
    [StringLength(500)] string? RequiredPpe, [StringLength(1000)] string? EmergencyInstructions, int? Version);
public sealed record PermitRiskRequest(IReadOnlyList<HazardInput>? Hazards);
public sealed record PermitChecklistRequest(IReadOnlyList<ChecklistAnswerInput>? Answers);
public sealed record PermitVersionRequest(int? Version);
public sealed record PermitDecisionRequest([Required] string Decision, [StringLength(1000)] string? Comment, int? Version);
public sealed record ClosePermitRequest([StringLength(1000)] string? Note, bool WithoutReport, int? Version);
public sealed record ReportHazardInput(string? ControlsWorked, string? Comment);
public sealed record ReportInput(string? WorkCompleted, IReadOnlyList<ReportHazardInput>? Hazards, string? UnplannedHad, string? UnplannedDescription, string? IncidentLevel, string? IncidentDescription, bool SiteSafe, string? Notes);
public sealed record ReportReviewInput(string? Decision, string? Comment, string? ReportId = null);
public sealed record ReportIdentityInput(string? ReportId);
public sealed record CancelPermitRequest([StringLength(1000)] string? Reason, int? Version);

/// <summary>
/// Permits on the server: a worker prepares one from a released task, submits it, three roles review it in a fixed order, an Admin activates it
/// after approval, and it closes or expires. Every rule of the browser prototype is enforced here from the database and the browser's version of
/// the facts is never trusted (scores, numbers, statuses, who may decide).
/// </summary>
[ApiController]
[Route("api/permits")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class PermitsController(SafePermitDbContext db, AccessContext access, AuditWriter audit, PermitService service, PermitConfiguration configuration, SafetyService safety, SafePermit.Web.Email.EmailNotifier notifier) : ControllerBase
{
    // Creating a permit checks "one live permit per worker per task" and then inserts; parallel requests must not both pass the check.
    private static readonly SemaphoreSlim CreateGate = new(1, 1);

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly string[] Editable = [PermitStatus.Draft, PermitStatus.Returned];

    private string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;

    // ---------------------------------------------------------------- reading

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? status, CancellationToken cancel)
    {
        var (scoped, denied) = await ScopedPermitsAsync(cancel);
        if (denied is not null) return denied;
        var query = scoped!;
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(p => p.Status == status);
        var rows = await query.OrderByDescending(p => p.CreatedAt).ToListAsync(cancel);
        var views = await PermitListReader.ReadAsync(db, rows, cancel);
        return Ok(views);
    }

    /// <summary>The permits the caller may see, before any filter, order or page. List and Page share this one definition of scope, so a page can never reach
    /// a record the full list would not show. A Safety Officer sees every permit at their sites except other people's drafts; company-wide (scope null) means every site.</summary>
    private async Task<(IQueryable<Permit>? Rows, IActionResult? Denied)> ScopedPermitsAsync(CancellationToken cancel)
    {
        var me = UserId;
        var safety = await access.SiteScopeAsync(me, RoleKeys.SafetyOfficer, cancel);
        var admin = await IsAdminAsync(me, cancel);
        var supervises = await access.SiteScopeAsync(me, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var works = await access.SiteScopeAsync(me, RoleKeys.Worker, cancel) is not { Count: 0 };
        if (!admin && safety is { Count: 0 } && !supervises && !works) return (null, Denied());
        var safetyOn = safety is not { Count: 0 }; var safetyAll = safety is null; var safetySites = safety?.ToList() ?? [];
        var rows = db.Permits.AsNoTracking().Where(p =>
                admin
                || (works && p.RequestedById == me)
                || (supervises && p.SupervisorId == me)
                || (safetyOn && p.Status != PermitStatus.Draft && (safetyAll || safetySites.Contains(p.SiteId))));
        return (rows, null);
    }

    /// <summary>A bounded page of the same permits List returns. Scope first, then the search term, then the status, then the order, then the page: the total and the
    /// per-status counts describe the whole filtered set, never just the page. Order is newest first with the permit id as a tie-breaker, so a page boundary never
    /// repeats or skips a row. A page past the end is an empty page with the true total, not an error. List itself is unchanged for existing pages.</summary>
    [HttpGet("page")]
    public async Task<IActionResult> Page([FromQuery] string? status, [FromQuery] string? q, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken cancel = default)
    {
        var (scoped, denied) = await ScopedPermitsAsync(cancel);
        if (denied is not null) return denied;
        page = Math.Max(page, 1); pageSize = Math.Clamp(pageSize, 1, 200);
        var searched = scoped!;
        var term = q?.Trim();
        if (!string.IsNullOrEmpty(term)) searched = searched.Where(p => p.PermitNumber.Contains(term) || p.Title.Contains(term));
        // Counts by status for the searched set (not narrowed by the status filter), so every status tab can show a true number.
        var counts = await searched.GroupBy(p => p.Status).Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(cancel);
        var filtered = string.IsNullOrWhiteSpace(status) ? searched : searched.Where(p => p.Status == status);
        var total = string.IsNullOrWhiteSpace(status) ? counts.Sum(c => c.Count) : counts.Where(c => c.Status == status).Sum(c => c.Count);
        var rows = await filtered.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(cancel);
        var items = await PermitListReader.ReadAsync(db, rows, cancel);
        return Ok(new { total, page, pageSize, pages = (int)Math.Ceiling(total / (double)pageSize), counts = counts.ToDictionary(c => c.Status, c => c.Count), items });
    }

    [HttpGet("{id}")]
    public async Task<IActionResult> Get(string id, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        return Ok(await ViewAsync(permit, cancel));
    }

    /// <summary>The signed QR code of a permit the caller may see: a link to the public verification page with the permit id and its signature.</summary>
    [HttpGet("{id}/qr")]
    public async Task<IActionResult> Qr(string id, [FromServices] PermitQrService qr, [FromServices] IConfiguration configuration, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        if (!qr.Configured) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("QR_NOT_CONFIGURED", "Permit QR codes are not configured."));
        var baseUrl = (configuration["PublicBaseUrl"] ?? $"{Request.Scheme}://{Request.Host}").TrimEnd('/');
        var url = $"{baseUrl}/permit-verify/?t={qr.Token(permit.Id)}";
        return Ok(new { permitNumber = permit.PermitNumber, url, svg = PermitQrService.Svg(url) });
    }

    // ---------------------------------------------------------------- worker: prepare

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreatePermitRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return Bad("INVALID_REQUEST", "Choose the task to prepare a permit for.");
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == request.TaskId, cancel);
        var named = task is not null && await db.TaskWorkers.AnyAsync(w => w.TaskId == task.Id && w.WorkerId == UserId, cancel);
        if (task is null || task.Stage != "RELEASED" || !named) return NotFound(new ErrorResponse("TASK_NOT_FOUND", "No released task with you named on it."));
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.Worker, cancel);
        if (scope is { Count: 0 } || (scope is not null && !scope.Contains(task.SiteId)) || !await access.HasPermissionAsync(UserId, PermissionKeys.PermitCreate, false, cancel))
            return Forbidden("FORBIDDEN", "Your account cannot prepare permits at this site.");
        if (task.PlannedEndAt <= DateTime.UtcNow) return Bad("SCHEDULE_PASSED", "The task end time has already passed.");
        var type = await db.PermitTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == task.PermitTypeId && t.OrganizationId == task.OrganizationId && t.IsActive, cancel);
        if (type is null) return Bad("PERMIT_TYPE_UNAVAILABLE", "This work type is turned off.");
        var me = UserId;
        await CreateGate.WaitAsync(cancel);
        try
        {
        var live = await db.Permits.AsNoTracking().Where(p => p.TaskId == task.Id && p.RequestedById == me && !PermitStatus.Finished.Contains(p.Status)).Select(p => p.Id).FirstOrDefaultAsync(cancel);
        if (live is not null) return Conflict(new ErrorResponse("PERMIT_EXISTS", "You already have a permit for this task."));

        var ready = await configuration.EnsureAsync(task.OrganizationId, task.PermitTypeId, cancel);
        var number = await service.NextNumberAsync(task.OrganizationId, cancel);
        var permit = new Permit
        {
            OrganizationId = task.OrganizationId, PermitNumber = number, PermitTypeId = task.PermitTypeId, SiteId = task.SiteId, WorkAreaId = task.WorkAreaId,
            Title = task.Title, Description = task.Description, RequestedById = me, SupervisorId = task.SupervisorId, TaskId = task.Id,
            PlannedStartAt = task.PlannedStartAt, PlannedEndAt = task.PlannedEndAt, PlannedWorkerCount = 1, Status = PermitStatus.Draft,
            ChecklistTemplateId = ready.Template.Id, RequiredPpe = string.Empty,
        };
        var hazards = await db.TaskHazards.AsNoTracking().Where(h => h.TaskId == task.Id).OrderBy(h => h.Position).ToListAsync(cancel);
        await InTransactionAsync(async () =>
        {
            db.Permits.Add(permit);
            foreach (var h in hazards) db.RiskAssessments.Add(RiskRow(permit, ready, "BASELINE", h.HazardDescription, h.ControlMeasures, h.Likelihood, h.Severity, h.ResidualLikelihood, h.ResidualSeverity, h.Id));
            audit.Add("PERMIT_CREATED", me, "permit", permit.Id, JsonSerializer.Serialize(new { permit.PermitNumber, taskId = task.Id }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        return Created($"/api/permits/{permit.Id}", await ViewAsync(permit, cancel));
        }
        finally { CreateGate.Release(); }
    }

    [HttpPut("{id}/details")]
    public async Task<IActionResult> Details(string id, [FromBody] PermitDetailsRequest request, CancellationToken cancel)
    {
        var (permit, error) = await EditableAsync(id, request.Version, cancel);
        if (error is not null) return error;
        if (request.PlannedWorkerCount is < 1 or > 50) return Bad("WORKER_COUNT", "The number of workers must be between 1 and 50.");
        // The wizard of the browser module has no PPE, emergency or work-detail fields (the checklist covers them), so they are optional here.
        var ppe = (request.RequiredPpe ?? "").Trim(); var emergency = string.IsNullOrWhiteSpace(request.EmergencyInstructions) ? null : request.EmergencyInstructions.Trim();
        var work = string.IsNullOrWhiteSpace(request.WorkDetails) ? null : request.WorkDetails.Trim();
        var tools = string.IsNullOrWhiteSpace(request.ToolsAndEquipment) ? null : request.ToolsAndEquipment.Trim();
        var expected = permit!.Version; var now = DateTime.UtcNow;
        var rows = await db.Permits.Where(p => p.Id == permit.Id && p.Version == expected).ExecuteUpdateAsync(s => s
            .SetProperty(p => p.WorkConditions, work).SetProperty(p => p.PlannedWorkerCount, request.PlannedWorkerCount).SetProperty(p => p.ToolsAndEquipment, tools)
            .SetProperty(p => p.RequiredPpe, ppe).SetProperty(p => p.EmergencyInstructions, emergency).SetProperty(p => p.Version, expected + 1).SetProperty(p => p.UpdatedAt, now), cancel);
        if (rows == 0) return Stale();
        audit.Add("PERMIT_DETAILS_SAVED", UserId, "permit", permit.Id);
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    [HttpPut("{id}/risk")]
    public async Task<IActionResult> Risk(string id, [FromBody] PermitRiskRequest request, CancellationToken cancel)
    {
        var (permit, error) = await EditableAsync(id, null, cancel);
        if (error is not null) return error;
        var (hazards, bad) = PermitService.CleanExtraHazards(request.Hazards);
        if (bad is not null) return Bad(bad.Code, bad.Message);
        var ready = await configuration.EnsureAsync(permit!.OrganizationId, permit.PermitTypeId, cancel);
        await InTransactionAsync(async () =>
        {
            await db.RiskAssessments.Where(r => r.PermitId == permit.Id && r.Source == "WORKER").ExecuteDeleteAsync(cancel);
            foreach (var h in hazards!) db.RiskAssessments.Add(RiskRow(permit, ready, "WORKER", h.Hazard!.Trim(), h.Controls!.Trim(), h.InitialLikelihood, h.InitialSeverity, h.ResidualLikelihood, h.ResidualSeverity, null));
            audit.Add("PERMIT_RISK_SAVED", UserId, "permit", permit.Id);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        await Touch(permit.Id, cancel);
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    [HttpPut("{id}/checklist")]
    public async Task<IActionResult> Checklist(string id, [FromBody] PermitChecklistRequest request, CancellationToken cancel)
    {
        var (permit, error) = await EditableAsync(id, null, cancel);
        if (error is not null) return error;
        var (answers, bad) = PermitService.CleanChecklist(request.Answers);
        if (bad is not null) return Bad(bad.Code, bad.Message);
        var ready = await configuration.EnsureAsync(permit!.OrganizationId, permit.PermitTypeId, cancel);
        var items = ready.Items.ToDictionary(i => i.Code);
        var now = DateTime.UtcNow;
        await InTransactionAsync(async () =>
        {
            await db.PermitChecklistResponses.Where(r => r.PermitId == permit.Id).ExecuteDeleteAsync(cancel);
            foreach (var a in answers!)
            {
                var answer = a.Answer!.Trim().ToUpperInvariant();
                db.PermitChecklistResponses.Add(new PermitChecklistResponse
                {
                    PermitId = permit.Id, TemplateItemId = items[a.Item].Id, YesNoNa = answer, Notes = answer == "NO" ? a.Comment!.Trim() : (string.IsNullOrWhiteSpace(a.Comment) ? null : a.Comment.Trim()),
                    CompletedAt = now, CompletedById = UserId,
                });
            }
            audit.Add("PERMIT_CHECKLIST_SAVED", UserId, "permit", permit.Id);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        await Touch(permit.Id, cancel);
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    /// <summary>Starts (or restarts after a return) the review cycle: validates everything again, snapshots what the reviewers will judge, and creates the three approval steps.</summary>
    [HttpPost("{id}/submit")]
    public async Task<IActionResult> Submit(string id, [FromBody] PermitVersionRequest? request, CancellationToken cancel)
    {
        var (permit, error) = await EditableAsync(id, request?.Version, cancel);
        if (error is not null) return error;
        var problem = await ReadinessAsync(permit!, cancel);
        if (problem is not null) return problem;
        var named = await db.TaskWorkers.AnyAsync(w => w.TaskId == permit!.TaskId && w.WorkerId == permit.RequestedById, cancel);
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == permit!.TaskId, cancel);
        if (!named || task is null || task.Stage != "RELEASED") return Conflict(new ErrorResponse("TASK_NOT_RELEASED", "The task this permit belongs to is no longer released for you."));
        var type = await db.PermitTypes.AsNoTracking().AnyAsync(t => t.Id == permit!.PermitTypeId && t.IsActive, cancel);
        if (!type) return Bad("PERMIT_TYPE_UNAVAILABLE", "This work type is turned off.");

        var ready = await configuration.EnsureAsync(permit!.OrganizationId, permit.PermitTypeId, cancel);
        var steps = await db.PermitTypeApprovalSteps.AsNoTracking().Where(s => s.PermitTypeId == permit.PermitTypeId).OrderBy(s => s.StepOrder).ToListAsync(cancel);
        var resubmission = permit.ReviewCycle > 0;
        var cycle = permit.ReviewCycle + 1;
        var revision = resubmission ? permit.RevisionNumber + 1 : permit.RevisionNumber;
        var snapshot = JsonSerializer.Serialize(await ViewAsync(permit, cancel), Json);
        var config = JsonSerializer.Serialize(new { matrixId = ready.Matrix.Id, ready.Matrix.MaxAcceptableResidual, bands = ready.Bands.Select(b => new { b.Level, b.MinScore, b.MaxScore }), templateId = ready.Template.Id, templateVersion = ready.Template.Version, steps = steps.Select(s => new { s.StepOrder, s.Name }) }, Json);
        var now = DateTime.UtcNow;
        var expected = permit.Version;
        var conflict = false;
        var response = await InTransactionAsync(async () =>
        {
            if (!await service.TransitionAsync(permit!, PermitStatus.PendingSupervisor, s => s.SetProperty(p => p.ReviewCycle, cycle).SetProperty(p => p.RevisionNumber, revision).SetProperty(p => p.SubmittedAt, now), cancel, reload: false))
            { conflict = true; return null; }
            var record = new PermitReviewCycle
            {
                OrganizationId = permit.OrganizationId, PermitId = permit.Id, CycleNumber = cycle, PermitVersion = expected + 1,
                Reason = resubmission ? "Resubmitted after correction" : "First submission", StartedById = UserId, SubmissionSnapshot = snapshot, ConfigurationSnapshot = config,
            };
            db.PermitReviewCycles.Add(record);
            foreach (var (_, step, roleKey, name, _) in PermitStatus.Chain)
            {
                var template = steps.FirstOrDefault(s => s.StepOrder == step);
                if (template is null) continue;
                db.PermitApprovals.Add(new PermitApproval
                {
                    PermitId = permit.Id, ReviewCycle = cycle, ReviewCycleRecordId = record.Id, StepOrder = step, StepName = name, RequiredRoleId = template.RequiredRoleId,
                    AssignedReviewerId = step == 1 ? permit.SupervisorId : null, Decision = "PENDING",
                });
            }
            if (resubmission)
                db.PermitRevisions.Add(new PermitRevision { PermitId = permit.Id, RevisionNumber = revision, ChangedById = UserId, Reason = "Corrected after return", Changes = snapshot });
            audit.Add(resubmission ? "PERMIT_RESUBMITTED" : "PERMIT_SUBMITTED", UserId, "permit", permit.Id, JsonSerializer.Serialize(new { cycle, revision }, Json));
            await notifier.PermitAsync(permit, PermitStatus.PendingSupervisor);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (conflict) return Stale();
        if (response is not null) return response;
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    // ---------------------------------------------------------------- reviews

    [HttpPost("{id}/decision")]
    public async Task<IActionResult> Decide(string id, [FromBody] PermitDecisionRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return Bad("INVALID_REQUEST", "Choose approve, return or reject.");
        var permit = await db.Permits.SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var stage = PermitStatus.Chain.FirstOrDefault(c => c.Status == permit.Status);
        if (stage.Status is null) return Conflict(new ErrorResponse("NOT_UNDER_REVIEW", "This permit is not waiting for a review decision."));
        if (request.Version is not null && request.Version != permit.Version) return Stale();
        var decision = request.Decision.Trim().ToLowerInvariant();
        if (decision is not ("approve" or "return" or "reject")) return Bad("INVALID_DECISION", "Choose approve, return or reject.");
        var comment = (request.Comment ?? "").Trim();
        if (decision != "approve" && comment.Length < 5) return Bad("RATIONALE_REQUIRED", "Write the reason for returning or rejecting (5 characters or more).");
        if (permit.RequestedById == UserId) return Forbidden("SELF_REVIEW", "You cannot review your own permit.");
        var denied = await MayDecideAsync(permit, stage.RoleKey, cancel);
        if (denied is not null) return denied;

        var approvals = await db.PermitApprovals.Where(a => a.PermitId == permit.Id && a.ReviewCycle == permit.ReviewCycle).OrderBy(a => a.StepOrder).ToListAsync(cancel);
        var step = approvals.SingleOrDefault(a => a.StepOrder == stage.Step);
        if (step is null || step.Decision != "PENDING" || approvals.Any(a => a.StepOrder < stage.Step && a.Decision != "APPROVED"))
            return Conflict(new ErrorResponse("STEP_NOT_OPEN", "This review step is not open."));
        if (approvals.Any(a => a.DecidedById == UserId)) return Conflict(new ErrorResponse("REVIEWER_ALREADY_DECIDED", "The same person cannot decide two steps of one review."));
        if (decision == "approve")
        {
            if (permit.PlannedEndAt <= DateTime.UtcNow) return Bad("SCHEDULE_PASSED", "The scheduled end has passed; this permit can no longer be approved.");
            if (!await service.RiskAcceptableAsync(permit.Id, cancel)) return Bad("RISK_NOT_ACCEPTABLE", "The recorded risk is not acceptable (residual risk must be below 10 and below the starting score).");
            if (!await service.ChecklistCompleteAsync(permit.Id, cancel)) return Bad("CHECKLIST_INCOMPLETE", "The safety checklist is not complete.");
            var review = await safety.ReviewAsync(permit, cancel);
            if (!review.Eligible) return Conflict(new ErrorResponse("SAFETY_BLOCKED", "Safety review blocked: " + string.Join("; ", review.Blockers)));
        }

        var finalStep = decision == "approve" && stage.Next == PermitStatus.Approved;
        var target = decision switch { "approve" => stage.Next, "return" => PermitStatus.Returned, _ => PermitStatus.Rejected };
        var now = DateTime.UtcNow; var expected = permit.Version; var conflict = false; var reviewerId = UserId;
        var failure = await InTransactionAsync(async () =>
        {
            if (!await service.TransitionAsync(permit, target, s => s.SetProperty(p => p.ApprovedAt, finalStep ? now : (DateTime?)null), cancel, reload: false))
            { conflict = true; return null; }
            step.Decision = decision switch { "approve" => "APPROVED", "return" => "RETURNED", _ => "REJECTED" };
            step.DecidedById = reviewerId; step.DecidedAt = now; step.Comments = string.IsNullOrEmpty(comment) ? null : comment; step.ReviewedPermitVersion = expected;
            if (decision == "reject") step.RejectionReason = comment;
            if (decision == "approve" && stage.Step == 1) { var next = approvals.FirstOrDefault(a => a.StepOrder == 2); if (next is not null) next.AssignedReviewerId = null; }
            if (decision != "approve" || finalStep)
                await db.PermitReviewCycles.Where(c => c.PermitId == permit.Id && c.CycleNumber == permit.ReviewCycle).ExecuteUpdateAsync(s => s.SetProperty(c => c.ClosedAt, now), cancel);
            audit.Add("PERMIT_" + decision.ToUpperInvariant(), reviewerId, "permit", permit.Id, JsonSerializer.Serialize(new { step = stage.Step, from = permit.Status, to = target }, Json));
            await notifier.PermitAsync(permit, target, decision == "approve" ? null : comment);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (conflict) return Stale();
        if (failure is not null) return failure;
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    // ---------------------------------------------------------------- Admin: activate, close, cancel

    [HttpPost("{id}/activate")]
    public async Task<IActionResult> Activate(string id, [FromBody] PermitVersionRequest? request, CancellationToken cancel)
    {
        var permit = await db.Permits.SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var denied = await AdminAsync(PermissionKeys.PermitActivate, cancel);
        if (denied is not null) return denied;
        if (permit.RequestedById == UserId) return Forbidden("SELF_AUTHORIZATION", "You cannot activate a permit you requested yourself.");
        if (request?.Version is not null && request.Version != permit.Version) return Stale();
        if (permit.Status != PermitStatus.Approved) return Conflict(new ErrorResponse("NOT_APPROVED", "Only an approved permit can be activated."));
        var now = DateTime.UtcNow;
        if (permit.PlannedStartAt > now) return Conflict(new ErrorResponse("NOT_STARTED", "The scheduled start time has not been reached."));
        if (permit.PlannedEndAt <= now) return Conflict(new ErrorResponse("SCHEDULE_PASSED", "The scheduled end has passed."));
        var approvals = await db.PermitApprovals.AsNoTracking().Where(a => a.PermitId == permit.Id && a.ReviewCycle == permit.ReviewCycle).ToListAsync(cancel);
        if (approvals.Count != PermitStatus.Chain.Length || approvals.Any(a => a.Decision != "APPROVED")) return Conflict(new ErrorResponse("APPROVALS_INCOMPLETE", "The approval record is incomplete."));
        if (!await service.RiskAcceptableAsync(permit.Id, cancel)) return Conflict(new ErrorResponse("RISK_NOT_ACCEPTABLE", "The recorded risk is not acceptable."));
        if (!await service.ChecklistCompleteAsync(permit.Id, cancel)) return Conflict(new ErrorResponse("CHECKLIST_INCOMPLETE", "The safety checklist is not complete."));
        var review = await safety.ReviewAsync(permit, cancel);
        if (!review.Eligible) return Conflict(new ErrorResponse("SAFETY_BLOCKED", "Safety blockers: " + string.Join("; ", review.Blockers)));
        var by = UserId;
        var failure = await InTransactionAsync(async () =>
        {
            if (!await service.TransitionAsync(permit, PermitStatus.Active, s => s.SetProperty(p => p.ActualStartAt, now).SetProperty(p => p.IssuedAt, now).SetProperty(p => p.IssuedById, by), cancel)) return Stale();
            audit.Add("PERMIT_ACTIVATED", by, "permit", permit.Id);
            await notifier.PermitAsync(permit, PermitStatus.Active);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (failure is not null) return failure;
        return Ok(await ViewAsync(permit, cancel));
    }

    [HttpPost("{id}/close")]
    public async Task<IActionResult> Close(string id, [FromBody] ClosePermitRequest request, CancellationToken cancel)
    {
        var permit = await db.Permits.SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var denied = await AdminAsync(PermissionKeys.PermitClose, cancel);
        if (denied is not null) return denied;
        if (permit.RequestedById == UserId) return Forbidden("SELF_AUTHORIZATION", "You cannot close a permit you requested yourself.");
        if (request.Version is not null && request.Version != permit.Version) return Stale();
        if (permit.Status != PermitStatus.Active) return Conflict(new ErrorResponse("NOT_ACTIVE", "Only an active permit can be closed."));
        var closureBlocker = await safety.ClosureBlockerAsync(permit, cancel);
        if (closureBlocker is not null) return Conflict(new ErrorResponse("CLOSURE_BLOCKED", closureBlocker));
        var note = (request.Note ?? "").Trim();
        if (note.Length < 10) return Bad("CLOSURE_NOTE_REQUIRED", "Write a closure note (10 characters or more).");
        var withoutReport = false;
        if (permit.TaskId is not null)
        {
            var acknowledged = await db.PermitCompletionReports.AnyAsync(r => r.PermitId == permit.Id && r.Status == "ACKNOWLEDGED", cancel);
            if (!acknowledged && !request.WithoutReport) return Conflict(new ErrorResponse("REPORT_REQUIRED", "This permit needs an acknowledged completion report. Close it without a report only as an explicit exception."));
            withoutReport = !acknowledged;
        }
        var now = DateTime.UtcNow; var by = UserId;
        var failure = await InTransactionAsync(async () =>
        {
            if (!await service.TransitionAsync(permit, PermitStatus.Closed, s => s.SetProperty(p => p.ClosedAt, now).SetProperty(p => p.ClosedById, by).SetProperty(p => p.ClosureNotes, note).SetProperty(p => p.ActualEndAt, now).SetProperty(p => p.ClosedWithoutReport, withoutReport), cancel)) return Stale();
            audit.Add(withoutReport ? "PERMIT_CLOSED_WITHOUT_REPORT" : "PERMIT_CLOSED", by, "permit", permit.Id);
            await notifier.PermitAsync(permit, PermitStatus.Closed);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (failure is not null) return failure;
        return Ok(await ViewAsync(permit, cancel));
    }

    [HttpPost("{id}/cancel")]
    public async Task<IActionResult> Cancel(string id, [FromBody] CancelPermitRequest request, CancellationToken cancel)
    {
        var permit = await db.Permits.SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var denied = await AdminAsync(PermissionKeys.PermitClose, cancel);
        if (denied is not null) return denied;
        if (request.Version is not null && request.Version != permit.Version) return Stale();
        if (permit.Status is not (PermitStatus.Approved or PermitStatus.Stopped)) return Conflict(new ErrorResponse("NOT_CANCELLABLE", "Only an approved or stopped permit can be cancelled."));
        var reason = (request.Reason ?? "").Trim();
        if (reason.Length < 3) return Bad("REASON_REQUIRED", "Write the reason for cancelling (3 characters or more).");
        var failure = await InTransactionAsync(async () =>
        {
            if (!await service.TransitionAsync(permit, PermitStatus.Cancelled, s => s.SetProperty(p => p.CancellationReason, reason), cancel)) return Stale();
            audit.Add("PERMIT_CANCELLED", UserId, "permit", permit.Id, JsonSerializer.Serialize(new { reason }, Json));
            await notifier.PermitAsync(permit, PermitStatus.Cancelled, reason);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (failure is not null) return failure;
        return Ok(await ViewAsync(permit, cancel));
    }

    // ---------------------------------------------------------------- final work report

    /// <summary>The worker's account of what actually happened. Allowed on an Active or Expired permit, one at a time (a returned report is rewritten as the next revision). An incident or near miss opens an incident record automatically.</summary>
    [HttpPost("{id}/report")]
    public async Task<IActionResult> SubmitReport(string id, [FromBody] ReportInput input, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        if (permit.RequestedById != UserId) return Forbidden("FORBIDDEN", "Only the worker who owns this permit can report on it.");
        if (permit.Status is not (PermitStatus.Active or PermitStatus.Expired)) return Conflict(new ErrorResponse("NOT_REPORTABLE", "A final report can be written only for an active or expired permit."));
        var reports = await db.PermitCompletionReports.AsNoTracking().Where(r => r.PermitId == id).OrderBy(r => r.Revision).ToListAsync(cancel);
        if (reports.Count > 0 && reports[^1].Status is "SUBMITTED" or "ACKNOWLEDGED") return Conflict(new ErrorResponse("REPORT_EXISTS", "A report is already submitted for this permit."));
        var planned = await db.RiskAssessments.AsNoTracking().Where(r => r.PermitId == id).OrderBy(r => r.Source).ThenBy(r => r.CreatedAt).ToListAsync(cancel);
        var work = (input.WorkCompleted ?? "").Trim().ToLowerInvariant();
        if (work is not ("yes" or "partial")) return Bad("WORK_COMPLETED", "Say whether the work was completed.");
        var given = input.Hazards ?? [];
        if (given.Count != planned.Count) return Bad("HAZARDS_INCOMPLETE", "Answer for every hazard of the permit.");
        for (var i = 0; i < planned.Count; i++)
        {
            var worked = (given[i].ControlsWorked ?? "").Trim().ToLowerInvariant();
            if (worked is not ("yes" or "partly" or "no")) return Bad("CONTROLS_WORKED", "Say whether the controls worked.");
            if (worked != "yes" && (given[i].Comment ?? "").Trim().Length < 5) return Bad("CONTROLS_COMMENT", "Explain what happened (5 characters or more).");
        }
        var unplannedHad = (input.UnplannedHad ?? "").Trim().ToLowerInvariant();
        if (unplannedHad is not ("yes" or "none")) return Bad("UNPLANNED", "Say whether any hazard appeared that was not planned for.");
        var unplanned = (input.UnplannedDescription ?? "").Trim();
        if (unplannedHad == "yes" && unplanned.Length < 5) return Bad("UNPLANNED_DESCRIPTION", "Describe the new hazard (5 characters or more).");
        var level = (input.IncidentLevel ?? "").Trim().ToLowerInvariant();
        if (level is not ("none" or "near-miss" or "incident")) return Bad("INCIDENT_LEVEL", "Say whether there was an incident or a near miss.");
        var incidentText = (input.IncidentDescription ?? "").Trim();
        if (level != "none" && incidentText.Length < 10) return Bad("INCIDENT_DESCRIPTION", "Describe what happened (10 characters or more).");
        if (!input.SiteSafe) return Bad("SITE_SAFE", "Confirm the site was left safe before you submit.");
        var notes = (input.Notes ?? "").Trim();
        if (notes.Length > 500) return Bad("NOTES_LONG", "Keep notes under 500 characters.");

        var now = DateTime.UtcNow; var me = UserId;
        // One incident per permit for what was reported at completion, even when the report is withdrawn and filed again.
        string? incidentId = await db.Incidents.AsNoTracking().Where(i => i.PermitId == id && i.Title.Contains("reported at completion")).Select(i => i.Id).FirstOrDefaultAsync(cancel);
        var report = new PermitCompletionReport
        {
            OrganizationId = permit.OrganizationId, PermitId = id, Revision = (reports.Count == 0 ? 0 : reports[^1].Revision) + 1, Status = "SUBMITTED", WorkCompleted = work == "yes" ? "YES" : "PARTIAL",
            UnplannedHazardDescription = unplannedHad == "yes" ? unplanned : null, IncidentLevel = level == "none" ? "NONE" : level == "incident" ? "INCIDENT" : "NEAR_MISS", SiteLeftSafe = true, Notes = notes.Length == 0 ? null : notes,
            SubmittedById = me, SubmittedAt = now,
        };
        await InTransactionAsync(async () =>
        {
            if (level != "none" && incidentId is null)
            {
                var incident = new Incident
                {
                    OrganizationId = permit.OrganizationId, SiteId = permit.SiteId, WorkAreaId = permit.WorkAreaId, PermitId = id, ReportedById = me, OccurredAt = now, IncidentType = level == "incident" ? "INCIDENT" : "NEAR_MISS", Severity = "MEDIUM",
                    InvestigationStatus = "OPEN", Title = (level == "incident" ? "Incident" : "Near miss") + " reported at completion — " + permit.PermitNumber, Description = incidentText,
                };
                db.Incidents.Add(incident); incidentId = incident.Id;
            }
            report.IncidentId = level == "none" ? null : incidentId;
            db.PermitCompletionReports.Add(report);
            for (var i = 0; i < planned.Count; i++)
            {
                var worked = given[i].ControlsWorked!.Trim().ToLowerInvariant(); var comment = (given[i].Comment ?? "").Trim();
                db.PermitCompletionReportHazards.Add(new PermitCompletionReportHazard
                {
                    ReportId = report.Id, RiskAssessmentId = planned[i].Id, HazardDescription = planned[i].HazardDescription.Length > 500 ? planned[i].HazardDescription[..500] : planned[i].HazardDescription,
                    ControlsWorked = worked.ToUpperInvariant(), Comment = comment.Length == 0 ? null : comment,
                });
            }
            audit.Add(reports.Count > 0 ? "COMPLETION_REPORT_RESUBMITTED" : "COMPLETION_REPORT_SUBMITTED", me, "permit", id, JsonSerializer.Serialize(new { revision = report.Revision, incident = report.IncidentLevel }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        return Ok(await ViewAsync(await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id, cancel), cancel));
    }

    [HttpPost("{id}/report/withdraw")]
    public async Task<IActionResult> WithdrawReport(string id, [FromBody] ReportIdentityInput? input, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || permit.RequestedById != UserId) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var latest = await db.PermitCompletionReports.Where(r => r.PermitId == id).OrderByDescending(r => r.Revision).FirstOrDefaultAsync(cancel);
        if (latest is null || latest.Status != "SUBMITTED") return Conflict(new ErrorResponse("NOT_WITHDRAWABLE", "Only a submitted report can be withdrawn."));
        if (input?.ReportId is not null && input.ReportId != latest.Id) return Stale();
        var failure = await InTransactionAsync(async () =>
        {
            // Take the same row lock as review before removing its children. A concurrent
            // acknowledgment must either win first or see the row gone, never be undone.
            var claimed = await db.PermitCompletionReports.Where(r => r.Id == latest.Id && r.Status == "SUBMITTED")
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, "SUBMITTED"), cancel);
            if (claimed != 1) return Stale();
            await db.PermitCompletionReportHazards.Where(h => h.ReportId == latest.Id).ExecuteDeleteAsync(cancel);
            await db.PermitCompletionReports.Where(r => r.Id == latest.Id).ExecuteDeleteAsync(cancel);
            audit.Add("COMPLETION_REPORT_WITHDRAWN", UserId, "permit", id);
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (failure is not null) return failure;
        return Ok(await ViewAsync(permit, cancel));
    }

    /// <summary>The assigned supervisor acknowledges the report or sends it back with a reason. The Admin can close a task permit only after an acknowledgment (or the explicit exception).</summary>
    [HttpPost("{id}/report/review")]
    public async Task<IActionResult> ReviewReport(string id, [FromBody] ReportReviewInput input, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.Supervisor, cancel);
        if (permit.SupervisorId != UserId || scope is { Count: 0 } || (scope is not null && !scope.Contains(permit.SiteId)) || !await access.HasPermissionAsync(UserId, PermissionKeys.CompletionReview, false, cancel))
            return Forbidden("NOT_ASSIGNED_SUPERVISOR", "Only the supervisor assigned to this permit can review its report.");
        if (permit.Status is not (PermitStatus.Active or PermitStatus.Expired)) return Conflict(new ErrorResponse("NOT_REPORTABLE", "The permit is no longer in a state that allows this."));
        var decision = (input.Decision ?? "").Trim().ToLowerInvariant();
        if (decision is not ("acknowledge" or "return")) return Bad("INVALID_DECISION", "Choose acknowledge or return.");
        var comment = (input.Comment ?? "").Trim();
        if (decision == "return" && comment.Length < 5) return Bad("RATIONALE_REQUIRED", "Say what the worker should clarify (5 characters or more).");
        var latest = await db.PermitCompletionReports.Where(r => r.PermitId == id).OrderByDescending(r => r.Revision).FirstOrDefaultAsync(cancel);
        if (latest is null || latest.Status != "SUBMITTED") return Conflict(new ErrorResponse("NO_SUBMITTED_REPORT", "There is no submitted report to review."));
        if (input.ReportId is not null && input.ReportId != latest.Id) return Stale();
        var now = DateTime.UtcNow;
        var reviewer = UserId;
        var failure = await InTransactionAsync(async () =>
        {
            var changed = await db.PermitCompletionReports.Where(r => r.Id == latest.Id && r.Status == "SUBMITTED")
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, decision == "acknowledge" ? "ACKNOWLEDGED" : "RETURNED")
                    .SetProperty(r => r.ReviewDecision, decision == "acknowledge" ? "ACKNOWLEDGE" : "RETURN")
                    .SetProperty(r => r.ReviewComment, comment.Length == 0 ? null : comment)
                    .SetProperty(r => r.ReviewedById, reviewer).SetProperty(r => r.ReviewedAt, now), cancel);
            if (changed != 1) return Stale();
            audit.Add(decision == "acknowledge" ? "COMPLETION_REPORT_ACKNOWLEDGED" : "COMPLETION_REPORT_RETURNED", reviewer, "permit", id, JsonSerializer.Serialize(new { reason = comment.Length == 0 ? null : comment }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, cancel);
        if (failure is not null) return failure;
        return Ok(await ViewAsync(permit, cancel));
    }

    // ---------------------------------------------------------------- helpers

    private async Task<(Permit? Permit, IActionResult? Error)> EditableAsync(string id, int? version, CancellationToken cancel)
    {
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == id, cancel);
        if (permit is null || permit.RequestedById != UserId) return (null, NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit.")));
        if (!Editable.Contains(permit.Status)) return (null, Conflict(new ErrorResponse("PERMIT_LOCKED", "This permit can no longer be edited.")));
        if (version is not null && version != permit.Version) return (null, Stale());
        if (permit.PlannedEndAt <= DateTime.UtcNow) return (null, Conflict(new ErrorResponse("SCHEDULE_PASSED", "The scheduled end has passed.")));
        return (permit, null);
    }

    /// <summary>Everything a permit must have before it goes to review.</summary>
    private async Task<IActionResult?> ReadinessAsync(Permit permit, CancellationToken cancel)
    {
        if (permit.PlannedWorkerCount is < 1 or > 50) return Bad("WORKER_COUNT", "The number of workers must be between 1 and 50.");
        if (!await service.RiskAcceptableAsync(permit.Id, cancel)) return Bad("RISK_NOT_ACCEPTABLE", "The recorded risk is not acceptable (residual risk must be below 10 and below the starting score).");
        if (!await service.ChecklistCompleteAsync(permit.Id, cancel)) return Bad("CHECKLIST_INCOMPLETE", "Answer the safety checklist before submitting.");
        return null;
    }

    private async Task Touch(string permitId, CancellationToken cancel)
    {
        var now = DateTime.UtcNow;
        await db.Permits.Where(p => p.Id == permitId).ExecuteUpdateAsync(s => s.SetProperty(p => p.Version, p => p.Version + 1).SetProperty(p => p.UpdatedAt, now), cancel);
    }

    private RiskAssessment RiskRow(Permit permit, PermitConfiguration.Ready ready, string source, string hazard, string controls, int l, int s, int rl, int rs, string? taskHazardId) => new()
    {
        OrganizationId = permit.OrganizationId, PermitId = permit.Id, RiskMatrixId = ready.Matrix.Id, Source = source, TaskHazardId = taskHazardId, HazardDescription = hazard, ControlMeasures = controls,
        Likelihood = l, Severity = s, RiskScore = l * s, RiskLevel = PermitConfiguration.LevelOf(ready.Bands, l * s),
        ResidualLikelihood = rl, ResidualSeverity = rs, ResidualRiskScore = rl * rs, ResidualRiskLevel = PermitConfiguration.LevelOf(ready.Bands, rl * rs), CreatedById = UserId,
    };

    private Task<IActionResult?> InTransactionAsync(Func<Task<IActionResult?>> work, CancellationToken cancel) =>
        PermitTransactions.ExecuteAsync(db, work, result => result is null, cancel);

    private async Task<bool> IsAdminAsync(string userId, CancellationToken cancel) =>
        await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;

    private async Task<IActionResult?> AdminAsync(string permission, CancellationToken cancel) =>
        await IsAdminAsync(UserId, cancel) && await access.HasPermissionAsync(UserId, permission, true, cancel) ? null : Forbidden("FORBIDDEN", "Only a company-wide Admin can do this.");

    private async Task<IActionResult?> MayDecideAsync(Permit permit, string roleKey, CancellationToken cancel)
    {
        const string message = "Your account is not the reviewer for this step.";
        if (roleKey == RoleKeys.Admin) return await AdminAsync(PermissionKeys.PermitApproveAdmin, cancel);
        var scope = await access.SiteScopeAsync(UserId, roleKey, cancel);
        if (scope is { Count: 0 } || (scope is not null && !scope.Contains(permit.SiteId))) return Forbidden("NOT_REVIEWER", message);
        var permission = roleKey == RoleKeys.Supervisor ? PermissionKeys.PermitReviewSupervisor : PermissionKeys.PermitReviewSafety;
        if (!await access.HasPermissionAsync(UserId, permission, false, cancel)) return Forbidden("NOT_REVIEWER", message);
        if (roleKey == RoleKeys.Supervisor && permit.SupervisorId != UserId) return Forbidden("NOT_ASSIGNED_SUPERVISOR", "Only the supervisor assigned to this permit can review it.");
        return null;
    }

    private async Task<bool> CanSeeAsync(Permit permit, CancellationToken cancel)
    {
        if (permit.RequestedById == UserId || permit.SupervisorId == UserId) return true;
        if (await IsAdminAsync(UserId, cancel)) return true;
        if (permit.Status == PermitStatus.Draft) return false;
        var safety = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        return safety is null || safety.Contains(permit.SiteId);
    }

    private async Task<PermitView> ViewAsync(Permit p, CancellationToken cancel)
    {
        var type = await db.PermitTypes.AsNoTracking().Where(t => t.Id == p.PermitTypeId).Select(t => t.Name).SingleAsync(cancel);
        var site = await db.Sites.AsNoTracking().Where(s => s.Id == p.SiteId).Select(s => s.Name).SingleAsync(cancel);
        var area = await db.WorkAreas.AsNoTracking().Where(a => a.Id == p.WorkAreaId).Select(a => a.Name).SingleAsync(cancel);
        var requester = await db.Users.AsNoTracking().Where(u => u.Id == p.RequestedById).Select(u => u.FullName).SingleAsync(cancel);
        var supervisor = p.SupervisorId is null ? null : await db.Users.AsNoTracking().Where(u => u.Id == p.SupervisorId).Select(u => u.FullName).SingleOrDefaultAsync(cancel);
        var hazards = (await db.RiskAssessments.AsNoTracking().Where(r => r.PermitId == p.Id).OrderBy(r => r.Source).ThenBy(r => r.CreatedAt).ToListAsync(cancel))
            .Select(r => new HazardRecord(r.Source, r.HazardDescription, r.ControlMeasures, r.Likelihood, r.Severity, r.RiskScore, r.RiskLevel, r.ResidualLikelihood, r.ResidualSeverity, r.ResidualRiskScore, r.ResidualRiskLevel)).ToList();
        var checklist = await (from i in db.ChecklistTemplateItems.AsNoTracking()
                               where i.TemplateId == p.ChecklistTemplateId
                               join r in db.PermitChecklistResponses.AsNoTracking().Where(x => x.PermitId == p.Id) on i.Id equals r.TemplateItemId into responses
                               from r in responses.DefaultIfEmpty()
                               orderby i.SortOrder
                               select new ChecklistAnswer(i.Code, i.Prompt, i.IsRequired, r == null ? null : r.YesNoNa, r == null ? null : r.Notes)).ToListAsync(cancel);
        var approvals = await (from a in db.PermitApprovals.AsNoTracking() where a.PermitId == p.Id orderby a.ReviewCycle, a.StepOrder
                               join u in db.Users on a.DecidedById equals u.Id into who from u in who.DefaultIfEmpty()
                               select new ApprovalRecord(a.ReviewCycle, a.StepOrder, a.StepName, a.Decision, u == null ? null : u.FullName, a.DecidedAt, a.Comments, a.DecidedById)).ToListAsync(cancel);
        var confirmed = await service.ChecklistCompleteAsync(p.Id, cancel);
        string? previousBeforeStop = null, caseId = null; ResumeInfo? resume = null;
        if (p.Status == PermitStatus.Stopped)
        {
            var suspension = await db.PermitSuspensions.AsNoTracking().Where(x => x.PermitId == p.Id && x.ResumedAt == null).OrderByDescending(x => x.SuspendedAt).FirstOrDefaultAsync(cancel);
            previousBeforeStop = suspension?.PreviousStatus;
            caseId = suspension is null ? null : await db.StopWorkCases.AsNoTracking().Where(c => c.SuspensionId == suspension.Id).Select(c => c.Id).FirstOrDefaultAsync(cancel);
        }
        var latestResume = await (from r in db.PermitResumeRequests.AsNoTracking() where r.PermitId == p.Id orderby r.RequestedAt descending
                                  join u in db.Users on r.DecidedById equals u.Id into d from u in d.DefaultIfEmpty()
                                  select new ResumeInfo(r.Id, r.Reason, r.Status, r.RequestedAt, u == null ? null : u.FullName, r.DecidedAt, r.DecisionEvidence)).FirstOrDefaultAsync(cancel);
        if (latestResume is not null && (p.Status == PermitStatus.Stopped || latestResume.Status != SafetyStatus.ResumePending)) resume = latestResume;
        return new PermitView(p.Id, p.PermitNumber, p.Status, p.RevisionNumber, p.Version, p.ReviewCycle, p.Title, p.Description, p.TaskId, p.PermitTypeId, type, p.SiteId, site, p.WorkAreaId, area,
            p.PlannedStartAt, p.PlannedEndAt, p.RequestedById, requester, p.SupervisorId, supervisor, p.WorkConditions, p.PlannedWorkerCount, p.ToolsAndEquipment, p.RequiredPpe, p.EmergencyInstructions,
            hazards, checklist, confirmed, approvals, p.CreatedAt, p.SubmittedAt, p.ApprovedAt, p.ActualStartAt, p.ExpiredAt, p.ClosedAt, p.ClosureNotes, p.ClosedWithoutReport, p.CancellationReason, new PermitSafetyInfo(previousBeforeStop, caseId, resume), await ReportAsync(p.Id, cancel), await TrailAsync(p.Id, cancel));
    }

    private async Task<ReportView?> ReportAsync(string permitId, CancellationToken cancel)
    {
        var rows = await (from r in db.PermitCompletionReports.AsNoTracking() where r.PermitId == permitId orderby r.Revision
                          join u in db.Users on r.SubmittedById equals u.Id
                          join rv in db.Users on r.ReviewedById equals rv.Id into rr from rv in rr.DefaultIfEmpty()
                          join i in db.Incidents on r.IncidentId equals i.Id into ii from i in ii.DefaultIfEmpty()
                          select new { r, Name = u.FullName, Reviewer = rv == null ? null : rv.FullName, IncidentText = i == null ? null : i.Description }).ToListAsync(cancel);
        if (rows.Count == 0) return null;
        var ids = rows.Select(x => x.r.Id).ToList();
        var hazards = await db.PermitCompletionReportHazards.AsNoTracking().Where(h => ids.Contains(h.ReportId)).ToListAsync(cancel);
        ReportView Build(int index, bool withHistory)
        {
            var x = rows[index]; var r = x.r;
            return new ReportView(r.Id, r.Revision, r.Status, r.WorkCompleted, hazards.Where(h => h.ReportId == r.Id).Select(h => new ReportHazardView(h.HazardDescription, h.ControlsWorked, h.Comment)).ToList(),
                r.UnplannedHazardDescription is not null, r.UnplannedHazardDescription, r.IncidentLevel, x.IncidentText, r.IncidentId, r.SiteLeftSafe, r.Notes, r.SubmittedById, x.Name, r.SubmittedAt,
                r.ReviewedAt is null ? null : new ReportReviewView(r.ReviewDecision ?? "", r.ReviewComment, x.Reviewer ?? "", r.ReviewedById ?? "", r.ReviewedAt.Value),
                withHistory ? Enumerable.Range(0, index).Select(k => Build(k, false)).ToList() : []);
        }
        return Build(rows.Count - 1, true);
    }

    private async Task<IReadOnlyList<AuditEntry>> TrailAsync(string permitId, CancellationToken cancel) =>
        await (from a in db.AuditLogs.AsNoTracking() where a.EntityType == "permit" && a.EntityId == permitId orderby a.CreatedAt
               join u in db.Users on a.ActorUserId equals u.Id into uu from u in uu.DefaultIfEmpty()
               select new AuditEntry(a.Action, a.CreatedAt, u == null ? null : u.FullName, a.NewValues)).ToListAsync(cancel);

    private ObjectResult Bad(string code, string message) => StatusCode(StatusCodes.Status400BadRequest, new ErrorResponse(code, message));
    private ObjectResult Forbidden(string code, string message) => StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse(code, message));
    private IActionResult Denied() => Forbidden("FORBIDDEN", "This account does not have access to permits in that role.");
    private ObjectResult Stale() => StatusCode(StatusCodes.Status409Conflict, new ErrorResponse("CONCURRENT_UPDATE", "This permit changed meanwhile. Reload and try again."));
}
