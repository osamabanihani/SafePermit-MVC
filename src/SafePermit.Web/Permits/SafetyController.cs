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

public sealed record SafetyRecordView(string Id, string PermitId, string PermitNumber, string Title, string? Details, string? Location, string Status, string? Evidence, string? DecidedByName, DateTime? DecidedAt,
    string? ReportedByName, string? ResumptionConditions, int Version, DateTime CreatedAt, DateTime UpdatedAt);
public sealed record GateRequest([Required] string Permit, [Required, StringLength(160)] string Title, [Required, StringLength(2000)] string RequiredEvidence);
public sealed record IsolationRequest([Required] string Permit, [Required, StringLength(160)] string Title, [StringLength(300)] string? Location, [Required, StringLength(4000)] string EnergyAndControlDetails);
/// <summary>`ExpectedVersion` is required by the isolation verify/release routes (the version of the record the user was shown); the gate routes ignore it.</summary>
public sealed record EvidenceRequest([StringLength(4000)] string? Evidence, int? ExpectedVersion = null);
public sealed record StopWorkRequest([Required] string Permit, [Required, StringLength(160)] string Title, [Required, StringLength(4000)] string UnsafeCondition, [StringLength(300)] string? Location);
public sealed record CloseCaseRequest([StringLength(4000)] string? Evidence, [StringLength(4000)] string? ResumptionConditions);
public sealed record ResumeRequestBody([Required] string Permit, [StringLength(1000)] string? Reason);
public sealed record ResumeDecisionBody([Required] string Permit, [Required] string Decision, [StringLength(4000)] string? Evidence);

/// <summary>
/// The safety records that decide whether a permit may continue: gates, isolations (LOTO), stop-work cases and controlled resume. Only a Safety Officer (at the
/// permit's site) records or verifies gates and isolations and closes a stop-work case or decides a resume; the worker, the assigned supervisor, the Safety
/// Officer and the Admin may stop work. Approval, activation, resume and closure of a permit all consult the same blockers.
/// </summary>
[ApiController]
[Route("api/safety")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class SafetyController(SafePermitDbContext db, AccessContext access, AuditWriter audit, PermitService permits, SafetyService safety, SafePermit.Web.Email.EmailNotifier notifier) : ControllerBase
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;

    // ---------------------------------------------------------------- reading

    [HttpGet("review/{permit}")]
    public async Task<IActionResult> Review(string permit, CancellationToken cancel)
    {
        var p = await FindAsync(permit, cancel);
        if (p is null || !await CanSeeAsync(p, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        return Ok(await safety.ReviewAsync(p, cancel));
    }

    [HttpGet("gates")]
    public async Task<IActionResult> Gates([FromQuery] string? permit, CancellationToken cancel) => Ok(await ListAsync(permit, "gate", cancel));
    [HttpGet("isolations")]
    public async Task<IActionResult> Isolations([FromQuery] string? permit, CancellationToken cancel) => Ok(await ListAsync(permit, "isolation", cancel));
    [HttpGet("stop-work")]
    public async Task<IActionResult> StopWork([FromQuery] string? permit, CancellationToken cancel) => Ok(await ListAsync(permit, "stop", cancel));

    // ---------------------------------------------------------------- gates and isolations: Safety Officer

    [HttpPost("gates")]
    public async Task<IActionResult> CreateGate([FromBody] GateRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || request.Title.Trim().Length < 3 || request.RequiredEvidence.Trim().Length < 3) return Bad("INVALID_REQUEST", "Name the gate (3 characters or more) and the evidence it requires.");
        var (p, error) = await OfficerPermitAsync(request.Permit, cancel);
        if (error is not null) return error;
        var gate = new PermitSafetyGate { OrganizationId = p!.OrganizationId, PermitId = p.Id, Title = request.Title.Trim(), RequiredEvidence = request.RequiredEvidence.Trim(), ReviewerId = UserId, Status = SafetyStatus.Pending };
        db.PermitSafetyGates.Add(gate);
        audit.Add("GATE_CREATED", UserId, "permit_safety_gate", gate.Id, JsonSerializer.Serialize(new { permit = p.PermitNumber }, Json));
        await db.SaveChangesAsync(cancel);
        return Created($"/api/safety/gates/{gate.Id}", (await ListAsync(p.PermitNumber, "gate", cancel)).Single(r => r.Id == gate.Id));
    }

    [HttpPost("gates/{id}/verify")]
    public async Task<IActionResult> VerifyGate(string id, [FromBody] EvidenceRequest request, CancellationToken cancel)
    {
        var gate = await db.PermitSafetyGates.SingleOrDefaultAsync(g => g.Id == id, cancel);
        if (gate is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var (p, error) = await OfficerPermitAsync(gate.PermitId, cancel);
        if (error is not null) return error;
        var evidence = (request.Evidence ?? "").Trim();
        if (evidence.Length < 10) return Bad("EVIDENCE_REQUIRED", "Write the verification evidence (10 characters or more).");
        if (gate.Status == SafetyStatus.Verified) return Conflict(new ErrorResponse("ALREADY_VERIFIED", "This gate is already verified."));
        var now = DateTime.UtcNow; var expected = gate.Version; var by = UserId;
        var rows = await db.PermitSafetyGates.Where(g => g.Id == id && g.Version == expected).ExecuteUpdateAsync(s => s.SetProperty(g => g.Status, SafetyStatus.Verified).SetProperty(g => g.VerificationEvidence, evidence)
            .SetProperty(g => g.VerifiedAt, now).SetProperty(g => g.VerifiedById, by).SetProperty(g => g.Version, expected + 1).SetProperty(g => g.UpdatedAt, now), cancel);
        if (rows == 0) return Stale();
        audit.Add("GATE_VERIFIED", by, "permit_safety_gate", id, JsonSerializer.Serialize(new { permit = p!.PermitNumber }, Json));
        await db.SaveChangesAsync(cancel);
        return Ok((await ListAsync(p.PermitNumber, "gate", cancel)).Single(r => r.Id == id));
    }

    [HttpPost("isolations")]
    public async Task<IActionResult> CreateIsolation([FromBody] IsolationRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || request.Title.Trim().Length < 3 || request.EnergyAndControlDetails.Trim().Length < 3) return Bad("INVALID_REQUEST", "Name the isolation (3 characters or more) and describe the energy sources and controls.");
        var (p, error) = await OfficerPermitAsync(request.Permit, cancel);
        if (error is not null) return error;
        var row = new PermitIsolation { OrganizationId = p!.OrganizationId, PermitId = p.Id, Title = request.Title.Trim(), EnergyAndControlDetails = request.EnergyAndControlDetails.Trim(), LocationReference = string.IsNullOrWhiteSpace(request.Location) ? null : request.Location.Trim(), VerifierId = UserId, Status = SafetyStatus.Pending };
        db.PermitIsolations.Add(row);
        audit.Add("ISOLATION_CREATED", UserId, "permit_isolation", row.Id, JsonSerializer.Serialize(new { permit = p.PermitNumber }, Json));
        await db.SaveChangesAsync(cancel);
        return Created($"/api/safety/isolations/{row.Id}", (await ListAsync(p.PermitNumber, "isolation", cancel)).Single(r => r.Id == row.Id));
    }

    [HttpPost("isolations/{id}/verify")]
    public Task<IActionResult> VerifyIsolation(string id, [FromBody] EvidenceRequest request, CancellationToken cancel) => MoveIsolationAsync(id, request, SafetyStatus.Pending, SafetyStatus.Verified, "ISOLATION_VERIFIED", cancel);

    /// <summary>Releases an isolation that was applied for the work; a permit cannot close while one is still applied.</summary>
    [HttpPost("isolations/{id}/release")]
    public Task<IActionResult> ReleaseIsolation(string id, [FromBody] EvidenceRequest request, CancellationToken cancel) => MoveIsolationAsync(id, request, SafetyStatus.Verified, SafetyStatus.Released, "ISOLATION_RELEASED", cancel);

    private async Task<IActionResult> MoveIsolationAsync(string id, EvidenceRequest request, string from, string to, string action, CancellationToken cancel)
    {
        var row = await db.PermitIsolations.SingleOrDefaultAsync(i => i.Id == id, cancel);
        if (row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var (p, error) = await OfficerPermitAsync(row.PermitId, cancel);
        if (error is not null) return error;
        // The decision is bound to the version the user was looking at. Omitting it would let a stale page decide on a newer record, so it is required, not optional.
        if (request.ExpectedVersion is not > 0) return Bad("EXPECTED_VERSION_REQUIRED", "Reload the record and decide again: this request did not say which version of the record it was made for.");
        var evidence = (request.Evidence ?? "").Trim();
        if (evidence.Length < 10) return Bad("EVIDENCE_REQUIRED", "Write the evidence (10 characters or more).");
        var expected = request.ExpectedVersion.Value;
        if (row.Version != expected) return Stale();
        if (row.Status != from) return Conflict(new ErrorResponse("WRONG_STATE", to == SafetyStatus.Verified ? "Only a pending isolation can be verified." : "Only a verified isolation can be released."));
        var now = DateTime.UtcNow; var by = UserId; var releasedEvidence = row.VerificationEvidence + "\nRelease: " + evidence; var verifiedAt = row.VerifiedAt; var verifiedBy = row.VerifiedById;
        // State change and audit row commit together or not at all (execution-strategy aware: a transient failure re-runs the whole unit once). The version guard makes a lost race write nothing.
        var refused = await PermitTransactions.ExecuteAsync<IActionResult?>(db, async () =>
        {
            var rows = await db.PermitIsolations.Where(i => i.Id == id && i.Version == expected).ExecuteUpdateAsync(s => s.SetProperty(i => i.Status, to)
                .SetProperty(i => i.VerificationEvidence, to == SafetyStatus.Verified ? evidence : releasedEvidence).SetProperty(i => i.VerifiedAt, to == SafetyStatus.Verified ? now : verifiedAt)
                .SetProperty(i => i.VerifiedById, to == SafetyStatus.Verified ? by : verifiedBy).SetProperty(i => i.Version, expected + 1).SetProperty(i => i.UpdatedAt, now), cancel);
            if (rows == 0) return Stale();
            audit.Add(action, by, "permit_isolation", id, JsonSerializer.Serialize(new { permit = p!.PermitNumber }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, outcome => outcome is null, cancel);
        if (refused is not null) return refused;
        return Ok((await ListAsync(p!.PermitNumber, "isolation", cancel)).Single(r => r.Id == id));
    }

    // ---------------------------------------------------------------- stop-work and controlled resume

    /// <summary>Stops work: records the case, suspends the permit (keeping its previous stage) and blocks approval, activation and closing until the case is closed and a resume is authorized.</summary>
    [HttpPost("stop-work")]
    public async Task<IActionResult> Stop([FromBody] StopWorkRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || request.Title.Trim().Length < 3 || request.UnsafeCondition.Trim().Length < 3) return Bad("INVALID_REQUEST", "Give the case a title and describe the unsafe condition (3 characters or more).");
        var p = await FindAsync(request.Permit, cancel);
        if (p is null || !await CanSeeAsync(p, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var denied = await MayStopAsync(p, cancel);
        if (denied is not null) return denied;
        if (!SafetyStatus.Stoppable.Contains(p.Status)) return Conflict(new ErrorResponse("NOT_STOPPABLE", "This permit cannot be stopped in its current state."));
        if (await db.StopWorkCases.AnyAsync(c => c.PermitId == p.Id && c.Status != SafetyStatus.CaseClosed, cancel)) return Conflict(new ErrorResponse("CASE_OPEN", "An active stop-work case already exists for this permit."));
        var now = DateTime.UtcNow; var by = UserId; var previous = p.Status;
        var suspension = new PermitSuspension { PermitId = p.Id, PreviousStatus = previous, Reason = request.UnsafeCondition.Trim(), SuspendedById = by, SuspendedAt = now };
        var row = new StopWorkCase { OrganizationId = p.OrganizationId, PermitId = p.Id, ReportedById = by, Title = request.Title.Trim(), UnsafeCondition = request.UnsafeCondition.Trim(), LocationReference = string.IsNullOrWhiteSpace(request.Location) ? null : request.Location.Trim(), SuspensionId = suspension.Id, Status = SafetyStatus.CaseOpen };
        var stale = false;
        await InTransactionAsync(async () =>
        {
            if (!await permits.TransitionAsync(p, PermitStatus.Stopped, _ => { }, cancel)) { stale = true; return; }
            db.PermitSuspensions.Add(suspension);
            db.StopWorkCases.Add(row);
            audit.Add("PERMIT_STOPPED", by, "permit", p.Id, JsonSerializer.Serialize(new { from = previous, caseId = row.Id }, Json));
            await notifier.PermitAsync(p, PermitStatus.Stopped);
            await db.SaveChangesAsync(cancel);
        }, cancel);
        if (stale) return Stale();
        return Created($"/api/safety/stop-work/{row.Id}", (await ListAsync(p.PermitNumber, "stop", cancel)).Single(r => r.Id == row.Id));
    }

    /// <summary>The Safety Officer closes the case once the controls are verified. Closing the case does not resume the permit.</summary>
    [HttpPost("stop-work/{id}/close")]
    public async Task<IActionResult> CloseCase(string id, [FromBody] CloseCaseRequest request, CancellationToken cancel)
    {
        var row = await db.StopWorkCases.SingleOrDefaultAsync(c => c.Id == id, cancel);
        if (row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var (p, error) = await OfficerPermitAsync(row.PermitId, cancel);
        if (error is not null) return error;
        var evidence = (request.Evidence ?? "").Trim();
        if (evidence.Length < 10) return Bad("EVIDENCE_REQUIRED", "Write the evidence that the controls are verified (10 characters or more).");
        if (row.Status == SafetyStatus.CaseClosed) return Conflict(new ErrorResponse("ALREADY_CLOSED", "This case is already closed."));
        var now = DateTime.UtcNow; var expected = row.Version; var by = UserId; var conditions = string.IsNullOrWhiteSpace(request.ResumptionConditions) ? row.ResumptionConditions : request.ResumptionConditions.Trim();
        var rows = await db.StopWorkCases.Where(c => c.Id == id && c.Version == expected).ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, SafetyStatus.CaseClosed).SetProperty(c => c.ClosureEvidence, evidence)
            .SetProperty(c => c.ClosedAt, now).SetProperty(c => c.ClosedById, by).SetProperty(c => c.ResumptionConditions, conditions).SetProperty(c => c.Version, expected + 1).SetProperty(c => c.UpdatedAt, now), cancel);
        if (rows == 0) return Stale();
        audit.Add("STOP_WORK_CLOSED", by, "stop_work_case", id, JsonSerializer.Serialize(new { permit = p!.PermitNumber }, Json));
        await db.SaveChangesAsync(cancel);
        return Ok((await ListAsync(p.PermitNumber, "stop", cancel)).Single(r => r.Id == id));
    }

    [HttpPost("resume/request")]
    public async Task<IActionResult> RequestResume([FromBody] ResumeRequestBody request, CancellationToken cancel)
    {
        var p = await FindAsync(request.Permit, cancel);
        if (p is null || !await CanSeeAsync(p, cancel)) return NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit."));
        var denied = await MayStopAsync(p, cancel);
        if (denied is not null) return denied;
        var reason = (request.Reason ?? "").Trim();
        if (reason.Length < 5) return Bad("RATIONALE_REQUIRED", "Write the resumption rationale (5 characters or more).");
        if (p.Status != PermitStatus.Stopped) return Conflict(new ErrorResponse("NOT_STOPPED", "Only a stopped permit can request resumption."));
        if (await db.StopWorkCases.AnyAsync(c => c.PermitId == p.Id && c.Status != SafetyStatus.CaseClosed, cancel)) return Conflict(new ErrorResponse("CASE_OPEN", "The stop-work case must be closed after the controls are verified."));
        if (await db.PermitResumeRequests.AnyAsync(r => r.PermitId == p.Id && r.Status == SafetyStatus.ResumePending, cancel)) return Conflict(new ErrorResponse("RESUME_PENDING", "A resume request is already pending."));
        var suspension = await db.PermitSuspensions.Where(s => s.PermitId == p.Id && s.ResumedAt == null).OrderByDescending(s => s.SuspendedAt).FirstOrDefaultAsync(cancel);
        if (suspension is null) return Conflict(new ErrorResponse("NO_SUSPENSION", "No open suspension was found for this permit."));
        db.PermitResumeRequests.Add(new PermitResumeRequest { OrganizationId = p.OrganizationId, PermitId = p.Id, SuspensionId = suspension.Id, Reason = reason, RequestedById = UserId, Status = SafetyStatus.ResumePending });
        audit.Add("RESUME_REQUESTED", UserId, "permit", p.Id);
        await db.SaveChangesAsync(cancel);
        return Ok(new { permitId = p.PermitNumber, status = SafetyStatus.ResumePending });
    }

    /// <summary>The Safety Officer authorizes or refuses the resumption. Work that was Active goes back to Safety review: the decisions it was authorized under no longer apply.</summary>
    [HttpPost("resume/decide")]
    public async Task<IActionResult> DecideResume([FromBody] ResumeDecisionBody request, CancellationToken cancel)
    {
        var (p, error) = await OfficerPermitAsync(request.Permit, cancel, requireResumeAuthority: true);
        if (error is not null) return error;
        var decision = request.Decision.Trim().ToLowerInvariant();
        if (decision is not ("approve" or "reject")) return Bad("INVALID_DECISION", "Choose approve or reject.");
        var evidence = (request.Evidence ?? "").Trim();
        if (evidence.Length < 5) return Bad("EVIDENCE_REQUIRED", "Write the review evidence (5 characters or more).");
        var pending = await db.PermitResumeRequests.Where(r => r.PermitId == p!.Id && r.Status == SafetyStatus.ResumePending).OrderByDescending(r => r.RequestedAt).FirstOrDefaultAsync(cancel);
        if (p!.Status != PermitStatus.Stopped || pending is null) return Conflict(new ErrorResponse("NO_PENDING_RESUME", "There is no pending resume request for a stopped permit."));
        if (await db.StopWorkCases.AnyAsync(c => c.PermitId == p.Id && c.Status != SafetyStatus.CaseClosed, cancel)) return Conflict(new ErrorResponse("CASE_OPEN", "The stop-work case remains open."));
        var suspension = await db.PermitSuspensions.SingleAsync(s => s.Id == pending.SuspensionId, cancel);
        var previous = suspension.PreviousStatus;
        var now = DateTime.UtcNow; var by = UserId; var expected = p.Version; var conflict = false;
        if (decision == "approve")
        {
            if (!SafetyStatus.Resumable.Contains(previous)) return Conflict(new ErrorResponse("UNSAFE_PREVIOUS_STATE", "The previous workflow state is unknown or unsafe to resume."));
            if (p.PlannedEndAt <= now) return Conflict(new ErrorResponse("SCHEDULE_PASSED", "The permit end time has passed. Cancel the permit instead."));
            var probe = new Permit { Id = p.Id, PermitNumber = p.PermitNumber, Status = previous, WorkAreaId = p.WorkAreaId, TaskId = p.TaskId, PlannedStartAt = p.PlannedStartAt, PlannedEndAt = p.PlannedEndAt, RequiresCompetencyCheck = p.RequiresCompetencyCheck };
            var review = await safety.ReviewAsync(probe, cancel);
            var other = review.Blockers.Where(b => b is not (SafetyService.Stopped or SafetyService.ResumePendingBlocker)).ToList();
            if (other.Count > 0) return Conflict(new ErrorResponse("BLOCKED", "Cannot resume: " + string.Join("; ", other)));
        }
        var target = decision == "reject" ? PermitStatus.Stopped : previous == PermitStatus.Active ? PermitStatus.PendingSafety : previous;
        await InTransactionAsync(async () =>
        {
            if (decision == "approve")
            {
                if (!await permits.TransitionAsync(p, target, _ => { }, cancel)) { conflict = true; return; }
                if (previous == PermitStatus.Active)
                {
                    // Re-authorization: keep what was decided as history, then reopen the Safety and Admin steps of the current review cycle.
                    var steps = await db.PermitApprovals.Where(a => a.PermitId == p.Id && a.ReviewCycle == p.ReviewCycle && a.StepOrder >= 2).ToListAsync(cancel);
                    var history = JsonSerializer.Serialize(steps.Select(a => new { a.StepOrder, a.StepName, a.Decision, a.DecidedById, a.DecidedAt, a.Comments }), Json);
                    var revision = p.RevisionNumber + 1;
                    await db.Permits.Where(x => x.Id == p.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevisionNumber, revision), cancel);
                    db.PermitRevisions.Add(new PermitRevision { PermitId = p.Id, RevisionNumber = revision, ChangedById = by, Reason = "Resumed work must be re-authorized", Changes = history });
                    foreach (var step in steps) { step.Decision = "PENDING"; step.DecidedById = null; step.DecidedAt = null; step.Comments = null; step.RejectionReason = null; step.ReviewedPermitVersion = null; }
                }
                var open = await db.PermitSuspensions.SingleAsync(s => s.Id == suspension.Id, cancel);
                open.ResumedAt = now; open.ResumedById = by; open.ResumeReason = evidence;
            }
            pending.Status = decision == "approve" ? SafetyStatus.ResumeApproved : SafetyStatus.ResumeRejected;
            pending.DecidedById = by; pending.DecidedAt = now; pending.DecisionEvidence = evidence; pending.ReviewedPermitVersion = expected; pending.Version += 1; pending.UpdatedAt = now;
            audit.Add("RESUME_" + decision.ToUpperInvariant(), by, "permit", p.Id, JsonSerializer.Serialize(new { from = PermitStatus.Stopped, to = target }, Json));
            await notifier.PermitAsync(p, target, decision == "approve" ? "Controlled resume approved." : "Resume request rejected: the permit stays stopped.");
            await db.SaveChangesAsync(cancel);
        }, cancel);
        if (conflict) return Stale();
        return Ok(new { permitId = p.PermitNumber, decision, status = target });
    }

    // ---------------------------------------------------------------- helpers

    private async Task<Permit?> FindAsync(string idOrNumber, CancellationToken cancel) =>
        await db.Permits.SingleOrDefaultAsync(p => p.Id == idOrNumber || p.PermitNumber == idOrNumber, cancel);

    /// <summary>Finds the permit and checks the caller is a Safety Officer for its site; recording evidence on a finished permit is refused.</summary>
    private async Task<(Permit? Permit, IActionResult? Error)> OfficerPermitAsync(string idOrNumber, CancellationToken cancel, bool requireResumeAuthority = false)
    {
        var p = await FindAsync(idOrNumber, cancel);
        if (p is null || !await CanSeeAsync(p, cancel)) return (null, NotFound(new ErrorResponse("PERMIT_NOT_FOUND", "No such permit.")));
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        var permission = requireResumeAuthority ? PermissionKeys.StopResumeDecide : PermissionKeys.SafetyManage;
        if (scope is { Count: 0 } || (scope is not null && !scope.Contains(p.SiteId)) || !await access.HasPermissionAsync(UserId, permission, false, cancel))
            return (null, Forbidden("FORBIDDEN", "Only a Safety Officer for this site can do this."));
        if (SafetyStatus.Finished.Contains(p.Status)) return (null, Conflict(new ErrorResponse("PERMIT_FINISHED", "This permit is finished; safety records can no longer change.")));
        return (p, null);
    }

    /// <summary>Workers stop their own live permit; the assigned supervisor, a Safety Officer at the site and the Admin may stop any live permit they can see.</summary>
    private async Task<IActionResult?> MayStopAsync(Permit p, CancellationToken cancel)
    {
        var me = UserId;
        if (p.RequestedById == me) return await access.HasPermissionAsync(me, PermissionKeys.PermitStop, false, cancel) ? null : Forbidden("FORBIDDEN", "Your account cannot stop work.");
        if (p.SupervisorId == me) return null;
        var scope = await access.SiteScopeAsync(me, RoleKeys.SafetyOfficer, cancel);
        if (scope is null || (scope is { Count: > 0 } && scope.Contains(p.SiteId))) return null;
        return await IsAdminAsync(me, cancel) ? null : Forbidden("FORBIDDEN", "You cannot stop or resume work on this permit.");
    }

    private async Task<bool> IsAdminAsync(string userId, CancellationToken cancel) =>
        await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;

    private async Task<bool> CanSeeAsync(Permit p, CancellationToken cancel)
    {
        if (p.RequestedById == UserId || p.SupervisorId == UserId || await IsAdminAsync(UserId, cancel)) return true;
        if (p.Status == PermitStatus.Draft) return false;
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        return scope is null || scope.Contains(p.SiteId);
    }

    /// <summary>Records of the permits the caller may see, newest first.</summary>
    private async Task<List<SafetyRecordView>> ListAsync(string? permitFilter, string kind, CancellationToken cancel)
    {
        var me = UserId;
        var admin = await IsAdminAsync(me, cancel);
        var safetyScope = await access.SiteScopeAsync(me, RoleKeys.SafetyOfficer, cancel);
        var safetyOn = safetyScope is not { Count: 0 }; var safetyAll = safetyScope is null; var sites = safetyScope?.ToList() ?? [];
        var visible = db.Permits.AsNoTracking().Where(p => admin || p.RequestedById == me || p.SupervisorId == me || (safetyOn && p.Status != PermitStatus.Draft && (safetyAll || sites.Contains(p.SiteId))));
        if (!string.IsNullOrWhiteSpace(permitFilter)) visible = visible.Where(p => p.Id == permitFilter || p.PermitNumber == permitFilter);
        var users = db.Users.AsNoTracking();
        if (kind == "gate")
            return (await (from g in db.PermitSafetyGates.AsNoTracking() join p in visible on g.PermitId equals p.Id join u in users on g.VerifiedById equals u.Id into v from u in v.DefaultIfEmpty() orderby g.CreatedAt descending
                           select new SafetyRecordView(g.Id, p.Id, p.PermitNumber, g.Title, g.RequiredEvidence, null, g.Status, g.VerificationEvidence, u == null ? null : u.FullName, g.VerifiedAt, null, null, g.Version, g.CreatedAt, g.UpdatedAt)).ToListAsync(cancel));
        if (kind == "isolation")
        {
            var rows = await (from i in db.PermitIsolations.AsNoTracking() join p in visible on i.PermitId equals p.Id join u in users on i.VerifiedById equals u.Id into v from u in v.DefaultIfEmpty() orderby i.CreatedAt descending
                              select new { p.SiteId, View = new SafetyRecordView(i.Id, p.Id, p.PermitNumber, i.Title, i.EnergyAndControlDetails, i.LocationReference, i.Status, i.VerificationEvidence, u == null ? null : u.FullName, i.VerifiedAt, null, null, i.Version, i.CreatedAt, i.UpdatedAt) }).ToListAsync(cancel);
            // Product decision (M3-b1): a verifier's name is shown to administrators and to Safety Officers (safety.manage, for the permit's site); workers and supervisors see the time and the record, not the name.
            var officerHere = safetyOn && await access.HasPermissionAsync(me, PermissionKeys.SafetyManage, false, cancel);
            return rows.Select(r => admin || (officerHere && (safetyAll || sites.Contains(r.SiteId))) ? r.View : r.View with { DecidedByName = null }).ToList();
        }
        return await (from c in db.StopWorkCases.AsNoTracking() join p in visible on c.PermitId equals p.Id join r in users on c.ReportedById equals r.Id join u in users on c.ClosedById equals u.Id into v from u in v.DefaultIfEmpty() orderby c.CreatedAt descending
                      select new SafetyRecordView(c.Id, p.Id, p.PermitNumber, c.Title, c.UnsafeCondition, c.LocationReference, c.Status, c.ClosureEvidence, u == null ? null : u.FullName, c.ClosedAt, r.FullName, c.ResumptionConditions, c.Version, c.CreatedAt, c.UpdatedAt)).ToListAsync(cancel);
    }

    private Task InTransactionAsync(Func<Task> work, CancellationToken cancel) =>
        PermitTransactions.ExecuteAsync(db, async () => { await work(); return true; }, _ => true, cancel);

    private ObjectResult Bad(string code, string message) => StatusCode(StatusCodes.Status400BadRequest, new ErrorResponse(code, message));
    private ObjectResult Forbidden(string code, string message) => StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse(code, message));
    private ObjectResult Stale() => StatusCode(StatusCodes.Status409Conflict, new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again."));
}
