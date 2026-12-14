using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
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

public sealed record PlanPointInput(string? Label, string? EquipmentReference, string? LocationText, string? EnergyType, string? EnergyDescription, string? IsolationMethod, string? RequiredState, string? LockTagReference);
public sealed record CreateDraftRequest(int? BasedOnRevision);
public sealed record SaveDraftRequest(int? ExpectedVersion, List<PlanPointInput>? Points);
public sealed record RecordDraftRequest(int? ExpectedVersion, string? RecordNote);
public sealed record StructuredPlanSummary(int? CurrentRevisionNumber, int PointCount, DateTime? RecordedAt);

/// <summary>
/// Plan 62 / M3-b1: the structured isolation plan. A Safety Officer (for the permit's site, holding safety.manage) drafts, saves, records and discards a plan; everyone who may see the isolation reads recorded
/// revisions. A recorded revision is only "recorded": nothing here approves a plan, applies a lock, verifies or releases an isolation, changes the legacy isolation status or version, feeds a permit gate or
/// reads the legacy free text. Names of recorders are shown only to Safety Officers and company administrators; drafts only to Safety Officers.
/// </summary>
[ApiController]
[Route("api/safety")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class StructuredIsolationController(SafePermitDbContext db, AccessContext access, AuditWriter audit, StructuredIsolationInfrastructure infrastructure) : ControllerBase
{
    private const int MaxPoints = 50;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private string UserId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    // ---------------------------------------------------------------- read

    [HttpGet("isolations/{id}/structured")]
    public async Task<IActionResult> Read(string id, CancellationToken cancel)
    {
        // Who the caller is comes first: someone who may not see the record learns nothing, not even why structured plans are unavailable.
        var (iso, permit) = await FindAsync(id, cancel);
        if (iso is null || permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var status = await infrastructure.StatusAsync(cancel);
        if (!status.Available) return await UnavailableAsync(permit, status, cancel);
        var officer = await IsOfficerAsync(permit, cancel);
        var names = officer || await IsAdminAsync(cancel);
        var recorded = await db.IsolationPlanRevisions.AsNoTracking().Where(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Recorded).OrderBy(r => r.RevisionNumber).ToListAsync(cancel);
        var userIds = recorded.Select(r => r.RecordedById!).ToList();
        IsolationPlanRevision? draft = null;
        if (officer)
        {
            draft = await db.IsolationPlanRevisions.AsNoTracking().Include(r => r.Points).SingleOrDefaultAsync(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Draft, cancel);
            if (draft is not null) userIds.Add(draft.CreatedById);
        }
        var users = names ? await db.Users.AsNoTracking().Where(u => userIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.FullName, cancel) : [];
        var current = recorded.LastOrDefault();
        var points = current is null ? [] : await db.IsolationPlanPoints.AsNoTracking().Where(p => p.RevisionId == current.Id).OrderBy(p => p.Sequence).ToListAsync(cancel);
        var role = RoleKeys.Labels[RoleKeys.SafetyOfficer];
        string? NameOf(string? userId) => names && userId is not null && users.TryGetValue(userId, out var name) ? name : null;
        return Ok(new
        {
            available = true, isolationId = iso.Id, permitNumber = permit.PermitNumber, legacyStatus = iso.Status, isolationVersion = iso.Version, canRecord = officer && !SafetyStatus.Finished.Contains(permit.Status) && iso.Status != SafetyStatus.Released,
            recordedNotApproved = true,
            currentRevision = current is null ? null : new
            {
                id = current.Id, revisionNumber = current.RevisionNumber, status = current.Status, recordedAt = current.RecordedAt, recordedByRole = role,
                recordedByName = NameOf(current.RecordedById),
                recordNote = current.RecordNote, contentHash = current.ContentHash, points = points.Select(PointView).ToList(),
            },
            draft = draft is null ? null : DraftView(draft, users),
            revisions = recorded.Select(r => new { revisionNumber = r.RevisionNumber, recordedAt = r.RecordedAt, recordedByRole = role, recordedByName = NameOf(r.RecordedById), supersededBy = recorded.FirstOrDefault(n => n.SupersedesRevisionId == r.Id)?.RevisionNumber }).ToList(),
            linkage = new { legacyEvidenceLinkedToRevision = false, statement = "Legacy verification is not linked to a plan revision." },
        });
    }

    /// <summary>One recorded revision exactly as it was recorded. Drafts and discarded drafts have no revision number and can never be read here.</summary>
    [HttpGet("isolations/{id}/structured/revisions/{number:int}")]
    public async Task<IActionResult> Revision(string id, int number, CancellationToken cancel)
    {
        var (iso, permit) = await FindAsync(id, cancel);
        if (iso is null || permit is null || !await CanSeeAsync(permit, cancel)) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record."));
        var status = await infrastructure.StatusAsync(cancel);
        if (!status.Available) return await UnavailableAsync(permit, status, cancel);
        var recorded = db.IsolationPlanRevisions.AsNoTracking().Where(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Recorded);
        var revision = await recorded.SingleOrDefaultAsync(r => r.RevisionNumber == number, cancel);
        if (revision is null) return NotFound(new ErrorResponse("REVISION_NOT_FOUND", "No such recorded revision."));
        var supersededBy = await recorded.Where(r => r.SupersedesRevisionId == revision.Id).Select(r => r.RevisionNumber).FirstOrDefaultAsync(cancel);
        var isCurrent = !await recorded.AnyAsync(r => r.RevisionNumber > number, cancel);
        var points = await db.IsolationPlanPoints.AsNoTracking().Where(p => p.RevisionId == revision.Id).OrderBy(p => p.Sequence).ToListAsync(cancel);
        string? name = null;
        if (await MayKnowAsync(permit, cancel)) name = await db.Users.AsNoTracking().Where(u => u.Id == revision.RecordedById).Select(u => u.FullName).SingleOrDefaultAsync(cancel);
        return Ok(new
        {
            available = true, isolationId = iso.Id, permitNumber = permit.PermitNumber, recordedNotApproved = true, isCurrent, supersededBy,
            revision = new
            {
                id = revision.Id, revisionNumber = revision.RevisionNumber, status = revision.Status, recordedAt = revision.RecordedAt, recordedByRole = RoleKeys.Labels[RoleKeys.SafetyOfficer],
                recordedByName = name, recordNote = revision.RecordNote, contentHash = revision.ContentHash, points = points.Select(PointView).ToList(),
            },
        });
    }

    // ---------------------------------------------------------------- write

    [HttpPost("isolations/{id}/plan/drafts")]
    public async Task<IActionResult> CreateDraft(string id, [FromBody] CreateDraftRequest request, CancellationToken cancel)
    {
        var (iso, permit, error) = await WritableAsync(id, cancel);
        if (error is not null) return error;
        if (iso!.Status == SafetyStatus.Released) return Conflict(new ErrorResponse("ISOLATION_CLOSED", "This isolation is already released; a new plan draft cannot be started."));
        var open = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Draft, cancel);
        if (open is not null) return DraftExists(open.Id);
        var copied = new List<IsolationPlanPoint>();
        if (request.BasedOnRevision is { } number)
        {
            var source = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Recorded && r.RevisionNumber == number, cancel);
            if (source is null) return NotFound(new ErrorResponse("REVISION_NOT_FOUND", "No such recorded revision."));
            copied = await db.IsolationPlanPoints.AsNoTracking().Where(p => p.RevisionId == source.Id).OrderBy(p => p.Sequence).ToListAsync(cancel);
        }
        var now = DateTime.UtcNow; var by = UserId;
        var draft = new IsolationPlanRevision { OrganizationId = permit!.OrganizationId, SiteId = permit.SiteId, PermitId = permit.Id, IsolationId = iso.Id, CreatedById = by, CreatedAt = now, UpdatedAt = now };
        var seq = 0;
        foreach (var p in copied) draft.Points.Add(new IsolationPlanPoint { RevisionId = draft.Id, OrganizationId = draft.OrganizationId, Sequence = ++seq, Label = p.Label, EquipmentReference = p.EquipmentReference, LocationText = p.LocationText, EnergyType = p.EnergyType, EnergyDescription = p.EnergyDescription, IsolationMethod = p.IsolationMethod, RequiredState = p.RequiredState, LockTagReference = p.LockTagReference });
        try
        {
            await PermitTransactions.ExecuteAsync(db, async () =>
            {
                db.IsolationPlanRevisions.Add(draft);
                audit.Add("ISOLATION_PLAN_DRAFT_CREATED", by, "isolation_plan_revision", draft.Id, JsonSerializer.Serialize(new { permit = permit.PermitNumber, isolation = iso.Id, copiedPoints = copied.Count }, Json));
                await db.SaveChangesAsync(cancel);
                return true;
            }, _ => true, cancel);
        }
        catch (DbUpdateException ex) when (ex.ToString().Contains("UX_isolation_plan_revisions_one_draft", StringComparison.Ordinal))
        {
            db.ChangeTracker.Clear();
            var winner = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Draft, cancel);
            return winner is null ? Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again.")) : DraftExists(winner.Id);
        }
        return Created($"/api/safety/isolations/{iso.Id}/plan/drafts/{draft.Id}", await DraftViewAsync(draft.Id, cancel));
    }

    [HttpPut("isolations/{id}/plan/drafts/{draftId}")]
    public async Task<IActionResult> SaveDraft(string id, string draftId, [FromBody] SaveDraftRequest request, CancellationToken cancel)
    {
        var (iso, permit, error) = await WritableAsync(id, cancel);
        if (error is not null) return error;
        if (request.ExpectedVersion is not > 0) return Bad("EXPECTED_VERSION_REQUIRED", "Reload the draft and save again: this request did not say which version of the draft it was made for.");
        var fields = new List<object>(); var points = Validate(request.Points, fields);
        if (fields.Count > 0) return StatusCode(StatusCodes.Status400BadRequest, new { code = "INVALID_REQUEST", message = "Check the highlighted fields.", fields });
        var (draft, notOpen) = await OpenDraftAsync(iso!, draftId, cancel);
        if (notOpen is not null) return notOpen;
        if (iso!.Status == SafetyStatus.Released) return Conflict(new ErrorResponse("ISOLATION_CLOSED", "This isolation is already released; the plan draft cannot change."));
        var expected = request.ExpectedVersion.Value;
        if (draft!.Version != expected) return await StaleAsync(draft.Id, cancel);
        var by = UserId; var now = DateTime.UtcNow;
        var refused = await PermitTransactions.ExecuteAsync<IActionResult?>(db, async () =>
        {
            var rows = await db.IsolationPlanRevisions.Where(r => r.Id == draft.Id && r.Version == expected && r.Status == IsolationPlanRevision.Draft)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Version, expected + 1).SetProperty(r => r.UpdatedAt, now), cancel);
            if (rows == 0) return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again."));
            await db.IsolationPlanPoints.Where(p => p.RevisionId == draft.Id).ExecuteDeleteAsync(cancel);
            var seq = 0;
            foreach (var p in points) db.IsolationPlanPoints.Add(new IsolationPlanPoint { RevisionId = draft.Id, OrganizationId = draft.OrganizationId, Sequence = ++seq, Label = p.Label!, EquipmentReference = p.EquipmentReference, LocationText = p.LocationText, EnergyType = p.EnergyType, EnergyDescription = p.EnergyDescription!, IsolationMethod = p.IsolationMethod, RequiredState = p.RequiredState, LockTagReference = p.LockTagReference });
            audit.Add("ISOLATION_PLAN_DRAFT_SAVED", by, "isolation_plan_revision", draft.Id, JsonSerializer.Serialize(new { permit = permit!.PermitNumber, isolation = iso.Id, points = points.Count }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, outcome => outcome is null, cancel);
        if (refused is not null) return await StaleAsync(draft.Id, cancel);
        return Ok(await DraftViewAsync(draft.Id, cancel));
    }

    [HttpPost("isolations/{id}/plan/drafts/{draftId}/record")]
    public async Task<IActionResult> Record(string id, string draftId, [FromBody] RecordDraftRequest request, CancellationToken cancel)
    {
        var (iso, permit, error) = await WritableAsync(id, cancel);
        if (error is not null) return error;
        if (request.ExpectedVersion is not > 0) return Bad("EXPECTED_VERSION_REQUIRED", "Reload the draft and record again: this request did not say which version of the draft it was made for.");
        var note = string.IsNullOrWhiteSpace(request.RecordNote) ? null : request.RecordNote.Trim();
        if (note is not null && (note.Length > 1000 || note.Any(c => char.IsControl(c) && c is not ('\n' or '\r' or '\t'))))
            return StatusCode(StatusCodes.Status400BadRequest, new { code = "INVALID_REQUEST", message = "Check the highlighted fields.", fields = new object[] { new { field = "recordNote", message = "At most 1000 characters, without control characters." } } });
        var (draft, notOpen) = await OpenDraftAsync(iso!, draftId, cancel);
        if (notOpen is not null) return notOpen;
        if (iso!.Status == SafetyStatus.Released) return Conflict(new ErrorResponse("ISOLATION_CLOSED", "This isolation is already released; the plan cannot be recorded."));
        var expected = request.ExpectedVersion.Value;
        if (draft!.Version != expected) return await StaleAsync(draft.Id, cancel);
        var points = await db.IsolationPlanPoints.AsNoTracking().Where(p => p.RevisionId == draft.Id).OrderBy(p => p.Sequence).ToListAsync(cancel);
        if (points.Count == 0) return Bad("NO_POINTS", "Add at least one isolation point before recording the plan.");
        var hash = HashOf(points); var by = UserId; var now = DateTime.UtcNow;
        var result = await PermitTransactions.ExecuteAsync<(IActionResult? Refused, int Number)>(db, async () =>
        {
            var latest = await db.IsolationPlanRevisions.Where(r => r.IsolationId == iso.Id && r.Status == IsolationPlanRevision.Recorded).OrderByDescending(r => r.RevisionNumber).Select(r => new { r.Id, r.RevisionNumber }).FirstOrDefaultAsync(cancel);
            var number = (latest?.RevisionNumber ?? 0) + 1; var previous = latest?.Id;
            var rows = await db.IsolationPlanRevisions.Where(r => r.Id == draft.Id && r.Version == expected && r.Status == IsolationPlanRevision.Draft)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, IsolationPlanRevision.Recorded).SetProperty(r => r.RevisionNumber, number).SetProperty(r => r.RecordedById, by).SetProperty(r => r.RecordedAt, now)
                    .SetProperty(r => r.RecordNote, note).SetProperty(r => r.SupersedesRevisionId, previous).SetProperty(r => r.ContentHash, hash).SetProperty(r => r.Version, expected + 1).SetProperty(r => r.UpdatedAt, now), cancel);
            if (rows == 0) return (Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again.")), 0);
            audit.Add("ISOLATION_PLAN_RECORDED", by, "isolation_plan_revision", draft.Id, JsonSerializer.Serialize(new { permit = permit!.PermitNumber, isolation = iso.Id, revision = number, hash }, Json));
            await db.SaveChangesAsync(cancel);
            return (null, number);
        }, outcome => outcome.Refused is null, cancel);
        if (result.Refused is not null)
        {
            db.ChangeTracker.Clear();
            var now2 = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.Id == draft.Id, cancel);
            return now2 is { Status: IsolationPlanRevision.Recorded } ? AlreadyRecorded(now2) : await StaleAsync(draft.Id, cancel);
        }
        var revision = await db.IsolationPlanRevisions.AsNoTracking().SingleAsync(r => r.Id == draft.Id, cancel);
        return Ok(new { id = revision.Id, revisionNumber = revision.RevisionNumber, status = revision.Status, recordedAt = revision.RecordedAt, recordedByRole = RoleKeys.Labels[RoleKeys.SafetyOfficer], recordedByName = (string?)null, recordNote = revision.RecordNote, contentHash = revision.ContentHash, recordedNotApproved = true });
    }

    [HttpDelete("isolations/{id}/plan/drafts/{draftId}")]
    public async Task<IActionResult> Discard(string id, string draftId, [FromQuery] int? expectedVersion, CancellationToken cancel)
    {
        var (iso, permit, error) = await WritableAsync(id, cancel);
        if (error is not null) return error;
        if (expectedVersion is not > 0) return Bad("EXPECTED_VERSION_REQUIRED", "Reload the draft and discard again: this request did not say which version of the draft it was made for.");
        var (draft, notOpen) = await OpenDraftAsync(iso!, draftId, cancel);
        if (notOpen is not null) return notOpen;
        var expected = expectedVersion.Value;
        if (draft!.Version != expected) return await StaleAsync(draft.Id, cancel);
        var by = UserId; var now = DateTime.UtcNow;
        var refused = await PermitTransactions.ExecuteAsync<IActionResult?>(db, async () =>
        {
            var rows = await db.IsolationPlanRevisions.Where(r => r.Id == draft.Id && r.Version == expected && r.Status == IsolationPlanRevision.Draft)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, IsolationPlanRevision.Discarded).SetProperty(r => r.Version, expected + 1).SetProperty(r => r.UpdatedAt, now), cancel);
            if (rows == 0) return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "This record changed meanwhile. Reload and try again."));
            audit.Add("ISOLATION_PLAN_DISCARDED", by, "isolation_plan_revision", draft.Id, JsonSerializer.Serialize(new { permit = permit!.PermitNumber, isolation = iso!.Id }, Json));
            await db.SaveChangesAsync(cancel);
            return null;
        }, outcome => outcome is null, cancel);
        if (refused is not null)
        {
            db.ChangeTracker.Clear();
            var now2 = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.Id == draft.Id, cancel);
            return now2 is { Status: IsolationPlanRevision.Recorded } ? AlreadyRecorded(now2) : await StaleAsync(draft.Id, cancel);
        }
        return Ok(new { id = draft.Id, status = IsolationPlanRevision.Discarded });
    }

    // ---------------------------------------------------------------- authorization and lookup

    private async Task<(PermitIsolation? Isolation, Permit? Permit)> FindAsync(string isolationId, CancellationToken cancel)
    {
        var iso = await db.PermitIsolations.AsNoTracking().SingleOrDefaultAsync(i => i.Id == isolationId, cancel);
        if (iso is null) return (null, null);
        var permit = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.Id == iso.PermitId && p.OrganizationId == iso.OrganizationId, cancel);
        return (iso, permit);
    }

    /// <summary>The same people who may see recorder names: the site's Safety Officer and company administrators.</summary>
    private async Task<bool> MayKnowAsync(Permit p, CancellationToken cancel) => await IsOfficerAsync(p, cancel) || await IsAdminAsync(cancel);
    private async Task<IActionResult> UnavailableAsync(Permit p, StructuredIsolationStatus status, CancellationToken cancel) =>
        await MayKnowAsync(p, cancel) ? Ok(new { available = false, reason = status.Reason }) : Ok(new { available = false });
    private async Task<bool> IsAdminAsync(CancellationToken cancel) =>
        await access.SiteScopeAsync(UserId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(UserId, RoleKeys.SystemAdmin, cancel) is null;

    /// <summary>Same visibility rule as the isolation list: the requester, the assigned supervisor, an administrator, or a Safety Officer for the permit's site (a draft permit is visible to its own people only).</summary>
    private async Task<bool> CanSeeAsync(Permit p, CancellationToken cancel)
    {
        if (p.RequestedById == UserId || p.SupervisorId == UserId || await IsAdminAsync(cancel)) return true;
        if (p.Status == PermitStatus.Draft) return false;
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        return scope is null || scope.Contains(p.SiteId);
    }

    /// <summary>The existing authority to record isolation evidence: a Safety Officer for this permit's site who holds safety.manage.</summary>
    private async Task<bool> IsOfficerAsync(Permit p, CancellationToken cancel)
    {
        var scope = await access.SiteScopeAsync(UserId, RoleKeys.SafetyOfficer, cancel);
        return !(scope is { Count: 0 } || (scope is not null && !scope.Contains(p.SiteId))) && await access.HasPermissionAsync(UserId, PermissionKeys.SafetyManage, false, cancel);
    }

    private async Task<(PermitIsolation? Isolation, Permit? Permit, IActionResult? Error)> WritableAsync(string isolationId, CancellationToken cancel)
    {
        var (iso, permit) = await FindAsync(isolationId, cancel);
        if (iso is null || permit is null || !await CanSeeAsync(permit, cancel)) return (null, null, NotFound(new ErrorResponse("RECORD_NOT_FOUND", "No such record.")));
        if (!await IsOfficerAsync(permit, cancel)) return (null, null, StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Only a Safety Officer for this site can do this.")));
        var status = await infrastructure.StatusAsync(cancel);
        if (!status.Available) return (null, null, StatusCode(StatusCodes.Status503ServiceUnavailable, new { code = "STRUCTURED_LOTO_UNAVAILABLE", message = "Structured isolation plans are not available on this installation. Nothing was changed.", reason = status.Reason }));
        if (SafetyStatus.Finished.Contains(permit.Status)) return (null, null, Conflict(new ErrorResponse("PERMIT_FINISHED", "This permit is finished; safety records can no longer change.")));
        return (iso, permit, null);
    }

    /// <summary>The draft must belong to this isolation and still be open. A recorded draft answers with the revision it became, so a repeated click never makes a second revision.</summary>
    private async Task<(IsolationPlanRevision? Draft, IActionResult? Error)> OpenDraftAsync(PermitIsolation iso, string draftId, CancellationToken cancel)
    {
        var draft = await db.IsolationPlanRevisions.AsNoTracking().SingleOrDefaultAsync(r => r.Id == draftId && r.IsolationId == iso.Id, cancel);
        if (draft is null) return (null, NotFound(new ErrorResponse("DRAFT_NOT_FOUND", "No such draft.")));
        if (draft.Status == IsolationPlanRevision.Recorded) return (null, AlreadyRecorded(draft));
        if (draft.Status != IsolationPlanRevision.Draft) return (null, Conflict(new ErrorResponse("DRAFT_NOT_OPEN", "This draft was discarded.")));
        return (draft, null);
    }

    // ---------------------------------------------------------------- views and helpers

    private ObjectResult Bad(string code, string message) => StatusCode(StatusCodes.Status400BadRequest, new ErrorResponse(code, message));
    private ObjectResult DraftExists(string draftId) => StatusCode(StatusCodes.Status409Conflict, new { code = "DRAFT_EXISTS", message = "An open draft already exists for this isolation.", draftId });
    private ObjectResult AlreadyRecorded(IsolationPlanRevision revision) => StatusCode(StatusCodes.Status409Conflict, new { code = "DRAFT_ALREADY_RECORDED", message = "This draft was already recorded; no second revision was made.", revisionId = revision.Id, revisionNumber = revision.RevisionNumber });
    private async Task<IActionResult> StaleAsync(string draftId, CancellationToken cancel) =>
        StatusCode(StatusCodes.Status409Conflict, new { code = "CONCURRENT_UPDATE", message = "This draft changed meanwhile. Review the current version before deciding.", current = await DraftViewAsync(draftId, cancel) });

    private static object PointView(IsolationPlanPoint p) => new { sequence = p.Sequence, label = p.Label, equipmentReference = p.EquipmentReference, locationText = p.LocationText, energyType = p.EnergyType, energyDescription = p.EnergyDescription, isolationMethod = p.IsolationMethod, requiredState = p.RequiredState, lockTagReference = p.LockTagReference };

    private static object DraftView(IsolationPlanRevision r, IReadOnlyDictionary<string, string> users) => new
    {
        id = r.Id, version = r.Version, status = r.Status, createdAt = r.CreatedAt, updatedAt = r.UpdatedAt,
        createdByName = users.TryGetValue(r.CreatedById, out var name) ? name : null,
        points = r.Points.OrderBy(p => p.Sequence).Select(PointView).ToList(),
    };

    private async Task<object?> DraftViewAsync(string draftId, CancellationToken cancel)
    {
        db.ChangeTracker.Clear();
        var draft = await db.IsolationPlanRevisions.AsNoTracking().Include(r => r.Points).SingleOrDefaultAsync(r => r.Id == draftId, cancel);
        return draft is null ? null : DraftView(draft, new Dictionary<string, string>());
    }

    /// <summary>SHA-256 over the canonical points (fixed field order, no whitespace), so a recorded revision whose rows were later altered can be detected.</summary>
    public static string HashOf(IEnumerable<IsolationPlanPoint> points) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(points.OrderBy(p => p.Sequence).Select(p =>
            new object?[] { p.Sequence, p.Label, p.EquipmentReference, p.LocationText, p.EnergyType, p.EnergyDescription, p.IsolationMethod, p.RequiredState, p.LockTagReference }))))).ToLowerInvariant();

    private static List<PlanPointInput> Validate(List<PlanPointInput>? input, List<object> fields)
    {
        var result = new List<PlanPointInput>();
        if (input is null) { fields.Add(new { field = "points", message = "Send the list of points (it may be empty while drafting)." }); return result; }
        if (input.Count > MaxPoints) fields.Add(new { field = "points", message = $"At most {MaxPoints} points." });
        for (var i = 0; i < Math.Min(input.Count, MaxPoints); i++)
        {
            var p = input[i];
            if (p is null) { fields.Add(new { field = $"points[{i}]", message = "Empty point." }); continue; }
            string? Text(string name, string? value, int max, int min, bool required, bool multiline = false)
            {
                var v = string.IsNullOrWhiteSpace(value) ? null : value.Trim();
                if (v is null) { if (required) fields.Add(new { field = $"points[{i}].{name}", message = $"Required ({min} characters or more)." }); return null; }
                if (v.Length < min) fields.Add(new { field = $"points[{i}].{name}", message = $"At least {min} characters." });
                else if (v.Length > max) fields.Add(new { field = $"points[{i}].{name}", message = $"At most {max} characters." });
                else if (v.Any(c => char.IsControl(c) && !(multiline && c is '\n' or '\r' or '\t'))) fields.Add(new { field = $"points[{i}].{name}", message = "No control characters." });
                return v;
            }
            result.Add(new PlanPointInput(Text("label", p.Label, 160, 3, true), Text("equipmentReference", p.EquipmentReference, 200, 1, false), Text("locationText", p.LocationText, 300, 1, false), Text("energyType", p.EnergyType, 40, 1, false),
                Text("energyDescription", p.EnergyDescription, 1000, 3, true, multiline: true), Text("isolationMethod", p.IsolationMethod, 300, 1, false), Text("requiredState", p.RequiredState, 200, 1, false), Text("lockTagReference", p.LockTagReference, 100, 1, false)));
        }
        return result;
    }
}
