using System.Globalization;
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

public sealed record RecordInput(string? Title, string? PermitId, string? OtherPermitId, string? Site, string? Area, string? Owner, string? Controls, string? Status, int? Severity, int? Likelihood,
    int? ResidualLikelihood, string? Due, string? IncidentId, string? Priority, bool? Mandatory, string? Level);
public sealed record SafetyItem(string Id, string Kind, string Title, string? PermitId, string? OtherPermitId, string? Site, string? Area, string? Owner, string Controls, string Status, int? Severity, int? Likelihood,
    int? ResidualLikelihood, string? Due, string? Evidence, string? VerifiedBy, DateTime? VerifiedAt, string? IncidentId, string? Priority, bool? Mandatory, int Version, DateTime CreatedAt, DateTime UpdatedAt);
public sealed record VerifyInput(string? Evidence);

/// <summary>
/// The remaining safety records: risk register, risk map observations, risk indicators, SIMOPS conflicts, safety passports, incidents and corrective actions.
/// Only a Safety Officer (at the site) writes them; the Admin reads them. Risks, SIMOPS conflicts and passports linked to a permit feed its blockers.
/// People are given by exact name, employee number or email and resolved to active employees; sites and work areas by name.
/// </summary>
[ApiController]
[Route("api/safety/records")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class SafetyRecordsController(SafePermitDbContext db, AccessContext access, AuditWriter audit, PermitConfiguration configuration) : ControllerBase
{
    private static readonly string[] Kinds = ["risks", "zones", "indicators", "conflicts", "passports", "incidents", "actions"];
    private static readonly string[] Done = ["CONTROLLED", "VERIFIED", "RESOLVED", "CLOSED"];
    private static readonly string[] Allowed = ["OPEN", "PENDING", "IN_REVIEW", "CONTROLLED", "VERIFIED", "RESOLVED", "CLOSED"];
    private string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;

    private static string Code(string? label) => (label ?? "").Trim().ToUpperInvariant().Replace(' ', '_');
    private static string Label(string code) => string.Join(' ', code.ToLowerInvariant().Split('_').Select(w => w.Length == 0 ? w : char.ToUpperInvariant(w[0]) + w[1..]));
    private static string? Iso(DateOnly? d) => d?.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    // ---------------------------------------------------------------- reading

    [HttpGet("{kind}")]
    public async Task<IActionResult> List(string kind, CancellationToken cancel)
    {
        if (!Kinds.Contains(kind)) return NotFound(new ErrorResponse("UNKNOWN_KIND", "Unknown record type."));
        var visible = await VisibleAsync(cancel);
        if (visible is null) return Forbidden("FORBIDDEN", "This account cannot read safety records.");
        return Ok(await ItemsAsync(kind, visible, cancel));
    }

    // ---------------------------------------------------------------- writing

    [HttpPost("{kind}")]
    public Task<IActionResult> Create(string kind, [FromBody] RecordInput input, CancellationToken cancel) => UpsertAsync(kind, null, input, cancel);

    [HttpPut("{kind}/{id}")]
    public Task<IActionResult> Update(string kind, string id, [FromBody] RecordInput input, CancellationToken cancel) => UpsertAsync(kind, id, input, cancel);

    private async Task<IActionResult> UpsertAsync(string kind, string? id, RecordInput input, CancellationToken cancel)
    {
        if (!Kinds.Contains(kind)) return NotFound(new ErrorResponse("UNKNOWN_KIND", "Unknown record type."));
        var scope = await OfficerScopeAsync(cancel);
        if (scope is { Count: 0 }) return Forbidden("FORBIDDEN", "Only a Safety Officer can record safety information.");
        // An existing record is judged by its own site, not by the permit or site named in the request.
        if (id is not null && scope is not null && !await RecordInScopeAsync(kind, id, scope, cancel)) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var title = (input.Title ?? "").Trim();
        if (title.Length < 3 || title.Length > 160) return Bad("TITLE_REQUIRED", "Give the record a title (3 to 160 characters).");
        var status = string.IsNullOrWhiteSpace(input.Status) ? "OPEN" : Code(input.Status);
        if (!Allowed.Contains(status)) return Bad("INVALID_STATUS", "Choose a valid status.");
        var controls = (input.Controls ?? "").Trim();

        // permit and site
        Permit? permit = null;
        if (!string.IsNullOrWhiteSpace(input.PermitId))
        {
            permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == input.PermitId!.Trim() || p.PermitNumber == input.PermitId!.Trim(), cancel);
            if (permit is null) return Bad("PERMIT_NOT_FOUND", "The permit does not exist.");
            if (SafetyStatus.Finished.Contains(permit.Status) && kind is "risks" or "conflicts" or "passports") return Conflict(new ErrorResponse("PERMIT_FINISHED", "This permit is finished; safety records can no longer change."));
        }
        string? siteId = permit?.SiteId;
        if (siteId is null && kind != "conflicts" && !(kind == "actions" && !string.IsNullOrWhiteSpace(input.IncidentId)))
        {
            var (resolved, siteError) = await ResolveSiteAsync(input.Site, cancel);
            if (siteError is not null) return siteError;
            siteId = resolved;
        }
        if (siteId is not null && scope is not null && !scope.Contains(siteId)) return Forbidden("SITE_NOT_IN_SCOPE", "You can record safety information only for your own sites.");
        var organizationId = permit?.OrganizationId ?? (siteId is null ? null : await db.Sites.AsNoTracking().Where(s => s.Id == siteId).Select(s => s.OrganizationId).SingleOrDefaultAsync(cancel));
        var now = DateTime.UtcNow; var me = UserId;

        IActionResult? error = null;
        string newId = id ?? Guid.NewGuid().ToString();
        switch (kind)
        {
            case "risks": error = await SaveRiskAsync(id, newId, organizationId!, siteId!, permit, input, title, controls, status, cancel); break;
            case "zones": error = await SaveZoneAsync(id, newId, organizationId!, siteId!, input, title, controls, status, cancel); break;
            case "indicators": error = await SaveIndicatorAsync(id, newId, organizationId!, siteId!, input, title, controls, status, cancel); break;
            case "conflicts": error = await SaveConflictAsync(id, newId, permit, input, title, controls, status, scope, cancel); break;
            case "passports": error = await SavePassportAsync(id, newId, organizationId!, siteId!, permit, input, title, controls, status, cancel); break;
            case "incidents": error = await SaveIncidentAsync(id, newId, organizationId!, siteId!, permit, input, title, controls, status, cancel); break;
            case "actions": error = await SaveActionAsync(id, newId, organizationId, siteId, input, title, controls, status, cancel); break;
        }
        if (error is not null) return error;
        audit.Add(id is null ? "SAFETY_RECORD_CREATED" : "SAFETY_RECORD_UPDATED", me, "safety_" + kind, newId);
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateConcurrencyException) { return Stale(); }
        catch (DbUpdateException) { return Conflict(new ErrorResponse("DUPLICATE", "A matching record already exists.")); }
        var all = await VisibleAsync(cancel);
        return id is null ? Created($"/api/safety/records/{kind}/{newId}", (await ItemsAsync(kind, all!, cancel)).Single(r => r.Id == newId)) : Ok((await ItemsAsync(kind, all!, cancel)).Single(r => r.Id == newId));
    }

    // ---- risk register
    private async Task<IActionResult?> SaveRiskAsync(string? id, string newId, string orgId, string siteId, Permit? permit, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (input.Severity is not (>= 1 and <= 5) || input.Likelihood is not (>= 1 and <= 5) || input.ResidualLikelihood is not (>= 1 and <= 5)) return Bad("RATINGS", "Severity, likelihood and residual likelihood must be whole numbers from 1 to 5.");
        if (controls.Length < 3) return Bad("CONTROLS_REQUIRED", "Describe the mitigation and controls.");
        var initial = input.Severity.Value * input.Likelihood.Value; var residual = input.Severity.Value * input.ResidualLikelihood.Value;
        if (Done.Contains(status) && residual > initial) return Bad("RESIDUAL_ABOVE_INITIAL", "Residual risk exceeds initial risk. Select In Review/Open and reassess the controls before marking this risk controlled.");
        if (Done.Contains(status) && residual >= 10) return Bad("RESIDUAL_HIGH", "High or critical residual risk requires review before a controlled or closed status can be assigned.");
        var (owner, ownerError) = await ResolvePersonAsync(input.Owner, UserId, cancel); if (ownerError is not null) return ownerError;
        var (areaId, areaError) = await ResolveAreaAsync(input.Area, siteId, cancel); if (areaError is not null) return areaError;
        var matrix = await configuration.EnsureMatrixAsync(orgId, cancel);
        var row = id is null ? null : await db.RiskRegisterEntries.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row is null) { row = new RiskRegisterEntry { Id = newId, OrganizationId = orgId, SiteId = siteId, RiskMatrixId = matrix.Id }; db.RiskRegisterEntries.Add(row); }
        row.Title = title; row.Controls = controls; row.Severity = input.Severity.Value; row.Likelihood = input.Likelihood.Value; row.ResidualLikelihood = input.ResidualLikelihood.Value; row.OwnerUserId = owner!;
        row.PermitId = permit?.Id; row.WorkAreaId = areaId; row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        return null;
    }

    // ---- risk map observations
    private async Task<IActionResult?> SaveZoneAsync(string? id, string newId, string orgId, string siteId, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (input.Severity is not (>= 1 and <= 5) || input.Likelihood is not (>= 1 and <= 5)) return Bad("RATINGS", "Severity and likelihood must be whole numbers from 1 to 5.");
        var row = id is null ? null : await db.ZoneRiskObservations.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row is null) { row = new ZoneRiskObservation { Id = newId, OrganizationId = orgId, SiteId = siteId, RecordedById = UserId }; db.ZoneRiskObservations.Add(row); }
        row.Title = title; row.Controls = string.IsNullOrEmpty(controls) ? null : controls; row.Severity = input.Severity.Value; row.Likelihood = input.Likelihood.Value; row.LocationReference = Text(input.Area, 300);
        row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        return null;
    }

    // ---- risk indicators
    private async Task<IActionResult?> SaveIndicatorAsync(string? id, string newId, string orgId, string siteId, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (controls.Length < 3) return Bad("INTERPRETATION_REQUIRED", "Describe the pattern or interpretation.");
        var (analyst, analystError) = await ResolvePersonAsync(input.Owner, UserId, cancel); if (analystError is not null) return analystError;
        var row = id is null ? null : await db.RiskIndicators.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row is null) { row = new RiskIndicator { Id = newId, OrganizationId = orgId, SiteId = siteId }; db.RiskIndicators.Add(row); }
        row.Title = title; row.Interpretation = controls; row.AnalystId = analyst!; row.LocationReference = Text(input.Area, 300); row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        return null;
    }

    // ---- SIMOPS conflicts
    private async Task<IActionResult?> SaveConflictAsync(string? id, string newId, Permit? permitA, RecordInput input, string title, string controls, string status, IReadOnlySet<string>? scope, CancellationToken cancel)
    {
        var row = id is null ? null : await db.SimopsConflicts.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (Done.Contains(status) && controls.Length < 10) return Bad("EVIDENCE_REQUIRED", "Write the resolution evidence (10 characters or more) before resolving a conflict.");
        if (row is null)
        {
            var other = string.IsNullOrWhiteSpace(input.OtherPermitId) ? null : await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == input.OtherPermitId!.Trim() || p.PermitNumber == input.OtherPermitId!.Trim(), cancel);
            if (permitA is null || other is null || permitA.Id == other.Id) return Bad("PERMITS_REQUIRED", "Name two different existing permits.");
            if (scope is not null && !scope.Contains(other.SiteId)) return Forbidden("SITE_NOT_IN_SCOPE", "You can record safety information only for your own sites.");
            var (a, b) = string.CompareOrdinal(permitA.Id, other.Id) < 0 ? (permitA, other) : (other, permitA);
            if (await db.SimopsConflicts.AnyAsync(c => c.PermitAId == a.Id && c.PermitBId == b.Id, cancel)) return Conflict(new ErrorResponse("DUPLICATE", "A conflict record for these two permits already exists."));
            row = new SimopsConflict { Id = newId, OrganizationId = a.OrganizationId, PermitAId = a.Id, PermitBId = b.Id, SiteId = a.SiteId, WorkAreaId = a.WorkAreaId, DetectionBasis = "MANUAL", ReportedById = UserId };
            db.SimopsConflicts.Add(row);
        }
        row.Title = title; row.LocationReference = Text(input.Area, 300) ?? row.LocationReference; row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        if (Done.Contains(status)) { row.ResolutionEvidence = controls; row.ReviewedById = UserId; row.ReviewedAt = DateTime.UtcNow; }
        else if (controls.Length > 0) row.ResolutionEvidence = controls;
        return null;
    }

    /// <summary>Records every pair of live permits in the same work area whose schedules overlap and that are not parts of one task. Existing records are left alone.</summary>
    [HttpPost("conflicts/scan")]
    public async Task<IActionResult> Scan(CancellationToken cancel)
    {
        var scope = await OfficerScopeAsync(cancel);
        if (scope is { Count: 0 }) return Forbidden("FORBIDDEN", "Only a Safety Officer can run the SIMOPS scan.");
        var live = await db.Permits.AsNoTracking().Where(p => SafetyService.LiveStatuses.Contains(p.Status) && (scope == null || scope.Contains(p.SiteId))).ToListAsync(cancel);
        var found = 0; var added = 0;
        foreach (var pair in SafetyService.OverlappingPairs(live))
        {
            found++;
            if (await db.SimopsConflicts.AnyAsync(c => c.PermitAId == pair.A.Id && c.PermitBId == pair.B.Id, cancel)) continue;
            db.SimopsConflicts.Add(new SimopsConflict { OrganizationId = pair.A.OrganizationId, PermitAId = pair.A.Id, PermitBId = pair.B.Id, SiteId = pair.A.SiteId, WorkAreaId = pair.A.WorkAreaId, DetectionBasis = "AUTO", Title = "SIMOPS potential conflict — HSE review", Status = "OPEN" });
            added++;
        }
        audit.Add("SIMOPS_SCAN", UserId, "simops", "scan", JsonSerializer.Serialize(new { found, added }, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        await db.SaveChangesAsync(cancel);
        return Ok(new { detected = found, added });
    }

    // ---- passports
    private async Task<IActionResult?> SavePassportAsync(string? id, string newId, string orgId, string siteId, Permit? permit, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (!DateOnly.TryParseExact(input.Due ?? "", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var due)) return Bad("DUE_REQUIRED", "Enter the competency expiry date as YYYY-MM-DD.");
        if (controls.Length < 3) return Bad("EVIDENCE_REQUIRED", "Describe the training or certificate evidence.");
        var (subject, subjectError) = await ResolvePersonAsync(input.Owner, null, cancel); if (subjectError is not null) return subjectError;
        if (subject is null) return Bad("PERSON_REQUIRED", "Enter the employee number, name or email of the worker.");
        // Each worker has a separate permit, so a passport linked to a permit is always that permit's own worker's.
        if (permit is not null && subject != permit.RequestedById) return Bad("PASSPORT_NOT_FOR_PERMIT_WORKER", "The safety passport must belong to the worker who holds this permit.");
        var row = id is null ? null : await db.SafetyPassports.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row is null) { row = new SafetyPassport { Id = newId, OrganizationId = orgId, SiteId = siteId }; db.SafetyPassports.Add(row); }
        if (status == "VERIFIED" && row.Status != "VERIFIED") { row.VerifiedAt = DateTime.UtcNow; row.VerifiedById = UserId; }
        else if (status != "VERIFIED") { row.VerifiedAt = null; row.VerifiedById = null; }
        row.Title = title; row.SubjectUserId = subject; row.EmployeeIdentifier = Text(input.Owner, 60); row.TrainingEvidence = controls; row.ValidUntil = due; row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        if (permit is not null && !await db.PermitPassports.AnyAsync(l => l.PermitId == permit.Id && l.PassportId == row.Id, cancel))
            db.PermitPassports.Add(new PermitPassport { OrganizationId = orgId, PermitId = permit.Id, PassportId = row.Id, SiteId = siteId, LinkedById = UserId });
        return null;
    }

    // ---- incidents
    private async Task<IActionResult?> SaveIncidentAsync(string? id, string newId, string orgId, string siteId, Permit? permit, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (controls.Length < 3) return Bad("DESCRIPTION_REQUIRED", "Describe what happened.");
        if (status == "CLOSED") return Bad("USE_CLOSE", "Close incidents from the investigation after verifying the corrective actions.");
        var (lead, leadError) = await ResolvePersonAsync(input.Owner, null, cancel); if (leadError is not null) return leadError;
        var row = id is null ? null : await db.Incidents.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row?.InvestigationStatus == "CLOSED") return Conflict(new ErrorResponse("INCIDENT_CLOSED", "A closed incident cannot be changed."));
        if (row is null) { row = new Incident { Id = newId, OrganizationId = orgId, SiteId = siteId, ReportedById = UserId, OccurredAt = DateTime.UtcNow, IncidentType = Code(input.Level) is "NEAR_MISS" ? "NEAR_MISS" : "INCIDENT", Severity = "MEDIUM" }; db.Incidents.Add(row); }
        row.Title = title; row.Description = controls; row.InvestigationLeadId = lead; row.LocationDetail = Text(input.Area, 300); row.PermitId = permit?.Id; row.InvestigationStatus = status; row.UpdatedAt = DateTime.UtcNow;
        return null;
    }

    // ---- corrective actions
    private async Task<IActionResult?> SaveActionAsync(string? id, string newId, string? orgId, string? siteId, RecordInput input, string title, string controls, string status, CancellationToken cancel)
    {
        if (controls.Length < 3) return Bad("DESCRIPTION_REQUIRED", "Describe the corrective action and evidence.");
        if (!DateOnly.TryParseExact(input.Due ?? "", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var due)) return Bad("DUE_REQUIRED", "Enter a valid due date (YYYY-MM-DD).");
        if (status is "VERIFIED" or "CLOSED" or "RESOLVED") return Bad("USE_VERIFY", "Use HSE verification to approve a finding; a status change cannot do it.");
        var (owner, ownerError) = await ResolvePersonAsync(input.Owner, null, cancel); if (ownerError is not null) return ownerError;
        if (owner is null) return Bad("PERSON_REQUIRED", "Name the responsible person.");
        var row = id is null ? null : await db.CorrectiveActions.SingleOrDefaultAsync(r => r.Id == id, cancel);
        if (id is not null && row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row?.Status is "VERIFIED" or "CLOSED" or "RESOLVED") return Conflict(new ErrorResponse("ALREADY_VERIFIED", "A verified action cannot be changed."));
        Incident? incident = null;
        if (row is null && !string.IsNullOrWhiteSpace(input.IncidentId))
        {
            incident = await db.Incidents.AsNoTracking().SingleOrDefaultAsync(i => i.Id == input.IncidentId, cancel);
            if (incident is null || incident.InvestigationStatus == "CLOSED") return Bad("INCIDENT_UNAVAILABLE", "The incident does not exist or is closed.");
            orgId = incident.OrganizationId; siteId = incident.SiteId;
        }
        if (orgId is null || siteId is null) return Bad("SITE_REQUIRED", "Choose the site for this action.");
        if (row is null) { row = new CorrectiveAction { Id = newId, OrganizationId = orgId, SiteId = siteId, IncidentId = incident?.Id, SourceType = incident is null ? "AUDIT" : "INCIDENT", Mandatory = input.Mandatory ?? true }; db.CorrectiveActions.Add(row); }
        row.Title = title; row.Description = controls; row.DueDate = due; row.ResponsiblePersonId = owner; row.Severity = Code(input.Priority) is "LOW" or "HIGH" ? Code(input.Priority) : "MEDIUM";
        row.StandardReference = Text(input.Area, 300); row.Status = status; row.UpdatedAt = DateTime.UtcNow; row.Version += id is null ? 0 : 1;
        return null;
    }

    /// <summary>HSE verification of an action: a reviewer other than nobody in particular (the signed-in Safety Officer) with written evidence. Writes the verification record.</summary>
    [HttpPost("actions/{id}/verify")]
    public async Task<IActionResult> VerifyAction(string id, [FromBody] VerifyInput input, CancellationToken cancel)
    {
        var scope = await OfficerScopeAsync(cancel);
        if (scope is { Count: 0 }) return Forbidden("FORBIDDEN", "Only a Safety Officer can verify actions.");
        var row = await db.CorrectiveActions.SingleOrDefaultAsync(a => a.Id == id, cancel);
        if (row is null || (scope is not null && row.SiteId is not null && !scope.Contains(row.SiteId))) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var evidence = (input.Evidence ?? "").Trim();
        if (row.Status is "VERIFIED" or "CLOSED" or "RESOLVED") return Conflict(new ErrorResponse("ALREADY_VERIFIED", "This action is already verified."));
        if (row.IncidentId is not null)
        {
            var incident = await db.Incidents.AsNoTracking().SingleOrDefaultAsync(i => i.Id == row.IncidentId, cancel);
            if (incident is null || incident.InvestigationStatus == "CLOSED") return Conflict(new ErrorResponse("INCIDENT_CLOSED", "Cannot modify a closed or missing incident."));
            if (evidence.Length < 3) return Bad("EVIDENCE_REQUIRED", "Verification evidence is required.");
        }
        else
        {
            if (evidence.Length < 20) return Bad("EVIDENCE_REQUIRED", "Specific verification evidence (20 characters or more) is required.");
            if (string.IsNullOrWhiteSpace(row.Description)) return Bad("DETAILS_REQUIRED", "The finding needs corrective action details before review.");
        }
        var now = DateTime.UtcNow; var expected = row.Version;
        db.CorrectiveActionVerifications.Add(new CorrectiveActionVerification { OrganizationId = row.OrganizationId, CorrectiveActionId = row.Id, VerificationCycle = row.VerificationCycle, ReviewerId = UserId, Decision = "VERIFIED", Evidence = evidence, ReviewedActionVersion = expected, DecidedAt = now });
        var rows = await db.CorrectiveActions.Where(a => a.Id == id && a.Version == expected).ExecuteUpdateAsync(s => s.SetProperty(a => a.Status, "VERIFIED").SetProperty(a => a.CompletedAt, now).SetProperty(a => a.CompletedById, UserId)
            .SetProperty(a => a.CompletionNotes, evidence).SetProperty(a => a.Version, expected + 1).SetProperty(a => a.UpdatedAt, now), cancel);
        if (rows == 0) return Stale();
        audit.Add("ACTION_VERIFIED", UserId, "corrective_action", id);
        try { await db.SaveChangesAsync(cancel); } catch (DbUpdateException) { return Conflict(new ErrorResponse("ALREADY_VERIFIED", "This action cycle was already verified.")); }
        return Ok((await ItemsAsync("actions", (await VisibleAsync(cancel))!, cancel)).Single(r => r.Id == id));
    }

    [HttpPost("incidents/{id}/close")]
    public async Task<IActionResult> CloseIncident(string id, [FromBody] VerifyInput input, CancellationToken cancel)
    {
        var scope = await OfficerScopeAsync(cancel);
        if (scope is { Count: 0 }) return Forbidden("FORBIDDEN", "Only a Safety Officer can close an incident.");
        var row = await db.Incidents.SingleOrDefaultAsync(i => i.Id == id, cancel);
        if (row is null || (scope is not null && !scope.Contains(row.SiteId))) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        if (row.InvestigationStatus == "CLOSED") return Conflict(new ErrorResponse("INCIDENT_CLOSED", "This incident is already closed."));
        var evidence = (input.Evidence ?? "").Trim();
        if (evidence.Length < 3) return Bad("EVIDENCE_REQUIRED", "Closure rationale and supporting evidence are required.");
        var actions = await db.CorrectiveActions.AsNoTracking().Where(a => a.IncidentId == id).ToListAsync(cancel);
        if (actions.Count == 0) return Conflict(new ErrorResponse("ACTION_REQUIRED", "At least one verified corrective action is required before closure."));
        if (actions.Any(a => a.Mandatory && a.Status != "VERIFIED")) return Conflict(new ErrorResponse("ACTIONS_OPEN", "All mandatory corrective actions must be verified before closure."));
        var now = DateTime.UtcNow;
        row.InvestigationStatus = "CLOSED"; row.ClosedAt = now; row.ClosedById = UserId; row.ClosureEvidence = evidence; row.UpdatedAt = now;
        audit.Add("INCIDENT_CLOSED", UserId, "incident", id);
        await db.SaveChangesAsync(cancel);
        return Ok((await ItemsAsync("incidents", (await VisibleAsync(cancel))!, cancel)).Single(r => r.Id == id));
    }

    // ---------------------------------------------------------------- helpers

    private sealed record Visibility(bool All, IReadOnlyList<string> Sites, IReadOnlyList<string> PermitIds);

    /// <summary>Safety Officers see their sites, Admins everything; others only records linked to permits they can see.</summary>
    private async Task<Visibility?> VisibleAsync(CancellationToken cancel)
    {
        var me = UserId;
        var scope = await RecordScope.OversightSitesAsync(access, me, cancel);
        if (scope is null) return new Visibility(true, [], []);
        if (scope.Count > 0) return new Visibility(false, scope.ToList(), []);
        var permitIds = await db.Permits.AsNoTracking().Where(p => p.RequestedById == me || p.SupervisorId == me).Select(p => p.Id).ToListAsync(cancel);
        return permitIds.Count == 0 && await access.SiteScopeAsync(me, RoleKeys.Worker, cancel) is { Count: 0 } && await access.SiteScopeAsync(me, RoleKeys.Supervisor, cancel) is { Count: 0 } ? null : new Visibility(false, [], permitIds);
    }

    private Task<IReadOnlySet<string>?> OfficerScopeAsync(CancellationToken cancel) => OfficerScopeCoreAsync(cancel);
    private async Task<IReadOnlySet<string>?> OfficerScopeCoreAsync(CancellationToken cancel)
    {
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        if (scope is { Count: 0 } || !await access.HasPermissionAsync(UserId, PermissionKeys.SafetyManage, false, cancel)) return new HashSet<string>();
        return scope;
    }

    /// <summary>Whether a stored record belongs to one of the officer's sites (an action without a site is not limited to one).</summary>
    private Task<bool> RecordInScopeAsync(string kind, string id, IReadOnlySet<string> scope, CancellationToken cancel) => kind switch
    {
        "risks" => db.RiskRegisterEntries.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "zones" => db.ZoneRiskObservations.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "indicators" => db.RiskIndicators.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "conflicts" => db.SimopsConflicts.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "passports" => db.SafetyPassports.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "incidents" => db.Incidents.AnyAsync(r => r.Id == id && scope.Contains(r.SiteId), cancel),
        "actions" => db.CorrectiveActions.AnyAsync(r => r.Id == id && (r.SiteId == null || scope.Contains(r.SiteId)), cancel),
        _ => Task.FromResult(false),
    };

    private static string? Text(string? value, int max) { var t = (value ?? "").Trim(); return t.Length == 0 ? null : t.Length > max ? t[..max] : t; }

    private async Task<(string? Id, IActionResult? Error)> ResolvePersonAsync(string? text, string? fallbackUserId, CancellationToken cancel)
    {
        var t = (text ?? "").Trim();
        if (t.Length == 0) return (fallbackUserId, null);
        var lower = t.ToLowerInvariant();
        var byNumber = await db.OrganizationMemberships.AsNoTracking().Where(m => m.EmployeeNumber == t && m.Status == "ACTIVE").Select(m => m.UserId).ToListAsync(cancel);
        var candidates = await db.Users.AsNoTracking().Where(u => u.Status == "ACTIVE" && u.DeletedAt == null && (byNumber.Contains(u.Id) || u.FullName.ToLower() == lower || (u.Email != null && u.Email.ToLower() == lower))).Select(u => u.Id).ToListAsync(cancel);
        return candidates.Count == 1 ? (candidates[0], null) : (null, Bad("PERSON_NOT_FOUND", candidates.Count == 0 ? $"No active employee matches \"{t}\". Enter the exact name, employee number or email." : $"More than one employee matches \"{t}\". Use the employee number."));
    }

    private async Task<(string? Id, IActionResult? Error)> ResolveSiteAsync(string? name, CancellationToken cancel)
    {
        var sites = await db.Sites.AsNoTracking().Where(s => s.Status == "ACTIVE").Select(s => new { s.Id, s.Name }).ToListAsync(cancel);
        var t = (name ?? "").Trim();
        if (t.Length == 0) return sites.Count == 1 ? (sites[0].Id, null) : (null, Bad("SITE_REQUIRED", "Enter the site name."));
        var match = sites.Where(s => string.Equals(s.Name, t, StringComparison.OrdinalIgnoreCase)).ToList();
        return match.Count == 1 ? (match[0].Id, null) : (null, Bad(match.Count == 0 ? "SITE_NOT_FOUND" : "SITE_AMBIGUOUS", match.Count == 0 ? $"No active site is named \"{t}\"." : $"More than one active site is named \"{t}\"."));
    }

    private async Task<(string? Id, IActionResult? Error)> ResolveAreaAsync(string? name, string siteId, CancellationToken cancel)
    {
        var t = (name ?? "").Trim();
        if (t.Length == 0) return (null, null);
        var match = await db.WorkAreas.AsNoTracking().Where(a => a.SiteId == siteId && a.Status == "ACTIVE" && a.Name.ToLower() == t.ToLower()).Select(a => a.Id).ToListAsync(cancel);
        return match.Count == 1 ? (match[0], null) : (null, Bad("AREA_NOT_FOUND", $"No active work area at this site is named \"{t}\"."));
    }

    private async Task<List<SafetyItem>> ItemsAsync(string kind, Visibility v, CancellationToken cancel)
    {
        var users = db.Users.AsNoTracking(); var sites = db.Sites.AsNoTracking(); var permits = db.Permits.AsNoTracking();
        bool SiteOk(string? s) => v.All || (s is not null && v.Sites.Contains(s));
        switch (kind)
        {
            case "risks":
                return (await (from r in db.RiskRegisterEntries.AsNoTracking() join u in users on r.OwnerUserId equals u.Id join s in sites on r.SiteId equals s.Id
                               join a in db.WorkAreas on r.WorkAreaId equals a.Id into aa from a in aa.DefaultIfEmpty() join p in permits on r.PermitId equals p.Id into pp from p in pp.DefaultIfEmpty() orderby r.CreatedAt descending
                               select new { r, u, s, a, p }).ToListAsync(cancel)).Where(x => v.All || SiteOk(x.r.SiteId) || (x.r.PermitId != null && v.PermitIds.Contains(x.r.PermitId)))
                    .Select(x => new SafetyItem(x.r.Id, kind, x.r.Title, x.p?.PermitNumber, null, x.s.Name, x.a?.Name, x.u.FullName, x.r.Controls, Label(x.r.Status), x.r.Severity, x.r.Likelihood, x.r.ResidualLikelihood, null, null, null, null, null, null, null, x.r.Version, x.r.CreatedAt, x.r.UpdatedAt)).ToList();
            case "zones":
                return (await (from r in db.ZoneRiskObservations.AsNoTracking() join s in sites on r.SiteId equals s.Id orderby r.CreatedAt descending select new { r, s }).ToListAsync(cancel)).Where(x => SiteOk(x.r.SiteId))
                    .Select(x => new SafetyItem(x.r.Id, kind, x.r.Title, null, null, x.s.Name, x.r.LocationReference, null, x.r.Controls ?? "", Label(x.r.Status), x.r.Severity, x.r.Likelihood, null, null, null, null, null, null, null, null, x.r.Version, x.r.CreatedAt, x.r.UpdatedAt)).ToList();
            case "indicators":
                return (await (from r in db.RiskIndicators.AsNoTracking() join s in sites on r.SiteId equals s.Id join u in users on r.AnalystId equals u.Id orderby r.CreatedAt descending select new { r, s, u }).ToListAsync(cancel)).Where(x => SiteOk(x.r.SiteId))
                    .Select(x => new SafetyItem(x.r.Id, kind, x.r.Title, null, null, x.s.Name, x.r.LocationReference, x.u.FullName, x.r.Interpretation, Label(x.r.Status), null, null, null, null, null, null, null, null, null, null, x.r.Version, x.r.CreatedAt, x.r.UpdatedAt)).ToList();
            case "conflicts":
                return (await (from c in db.SimopsConflicts.AsNoTracking() join a in permits on c.PermitAId equals a.Id join b in permits on c.PermitBId equals b.Id orderby c.CreatedAt descending select new { c, a, b }).ToListAsync(cancel))
                    .Where(x => SiteOk(x.c.SiteId) || v.PermitIds.Contains(x.c.PermitAId) || v.PermitIds.Contains(x.c.PermitBId))
                    .Select(x => new SafetyItem(x.c.Id, kind, x.c.Title, x.a.PermitNumber, x.b.PermitNumber, null, x.c.LocationReference, null, x.c.ResolutionEvidence ?? "", Label(x.c.Status), null, null, null, null, x.c.ResolutionEvidence, null, x.c.ReviewedAt, null, null, null, x.c.Version, x.c.CreatedAt, x.c.UpdatedAt)).ToList();
            case "passports":
                return (await (from r in db.SafetyPassports.AsNoTracking() join s in sites on r.SiteId equals s.Id join vu in users on r.VerifiedById equals vu.Id into vv from vu in vv.DefaultIfEmpty()
                               join l in db.PermitPassports on r.Id equals l.PassportId into ll from l in ll.DefaultIfEmpty() join p in permits on l.PermitId equals p.Id into pp from p in pp.DefaultIfEmpty() orderby r.CreatedAt descending select new { r, s, vu, p }).ToListAsync(cancel))
                    .Where(x => SiteOk(x.r.SiteId) || (x.p != null && v.PermitIds.Contains(x.p.Id)))
                    .Select(x => new SafetyItem(x.r.Id, kind, x.r.Title, x.p?.PermitNumber, null, x.s.Name, x.s.Name, x.r.EmployeeIdentifier, x.r.TrainingEvidence, Label(x.r.Status), null, null, null, Iso(x.r.ValidUntil), null, x.vu?.FullName, x.r.VerifiedAt, null, null, null, x.r.Version, x.r.CreatedAt, x.r.UpdatedAt)).ToList();
            case "incidents":
                return (await (from i in db.Incidents.AsNoTracking() join s in sites on i.SiteId equals s.Id join lu in users on i.InvestigationLeadId equals lu.Id into ll from lu in ll.DefaultIfEmpty() join p in permits on i.PermitId equals p.Id into pp from p in pp.DefaultIfEmpty() orderby i.CreatedAt descending select new { i, s, lu, p }).ToListAsync(cancel))
                    .Where(x => SiteOk(x.i.SiteId) || (x.i.PermitId != null && v.PermitIds.Contains(x.i.PermitId)))
                    .Select(x => new SafetyItem(x.i.Id, kind, x.i.Title, x.p?.PermitNumber, null, x.s.Name, x.i.LocationDetail, x.lu?.FullName, x.i.Description, Label(x.i.InvestigationStatus), null, null, null, null, x.i.ClosureEvidence, null, x.i.ClosedAt, null, null, null, 1, x.i.CreatedAt, x.i.UpdatedAt)).ToList();
            default:
                return (await (from a in db.CorrectiveActions.AsNoTracking() join ru in users on a.ResponsiblePersonId equals ru.Id
                               join s in sites on a.SiteId equals s.Id into ss from s in ss.DefaultIfEmpty() orderby a.CreatedAt descending select new { a, ru, s }).ToListAsync(cancel)).Where(x => SiteOk(x.a.SiteId) || x.a.ResponsiblePersonId == UserId)
                    .Select(x => new SafetyItem(x.a.Id, kind, x.a.Title ?? "", null, null, x.s?.Name, x.a.StandardReference, x.ru.FullName, x.a.Description, Label(x.a.Status), null, null, null, Iso(x.a.DueDate), x.a.CompletionNotes, null, x.a.CompletedAt, x.a.IncidentId, Label(x.a.Severity), x.a.Mandatory, x.a.Version, x.a.CreatedAt, x.a.UpdatedAt)).ToList();
        }
    }

    private ObjectResult Bad(string code, string message) => StatusCode(StatusCodes.Status400BadRequest, new ErrorResponse(code, message));
    private ObjectResult Forbidden(string code, string message) => StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse(code, message));
    private ObjectResult Stale() => StatusCode(StatusCodes.Status409Conflict, new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again."));
}
