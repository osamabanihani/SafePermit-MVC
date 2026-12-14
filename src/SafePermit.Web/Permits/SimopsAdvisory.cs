using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

/// <summary>One live permit seen by the advisory evaluation (the fields a reader of a pair may see).</summary>
public sealed record AdvisoryPermitView(string Id, string PermitNumber, string Title, string Status, int Version, string Site, string WorkArea, DateTime PlannedStartAt, DateTime PlannedEndAt);
/// <summary>The overlapping part of the two schedules, [Start, End).</summary>
public sealed record AdvisoryOverlap(DateTime Start, DateTime End, int Minutes);
/// <summary>Why the pair is listed. Only one rule exists in this version: the same work area and overlapping planned schedules.</summary>
public sealed record AdvisoryReason(string Code, string WorkArea, string Text);
/// <summary>The human decision that already exists for the pair, shown as context only (never changed or reinterpreted).</summary>
public sealed record AdvisoryExistingRecord(string Id, string Status, int Version, string DetectionBasis);
/// <summary>PairKey names the two permits; PairFingerprint also changes when either permit's version, status, area, task or schedule changes, so a changed pair never inherits an earlier notice or interpretation.</summary>
public sealed record AdvisoryPair(AdvisoryPermitView PermitA, AdvisoryPermitView PermitB, AdvisoryOverlap Overlap, AdvisoryReason Reason, AdvisoryExistingRecord? ExistingRecord, bool HumanReviewRequired, string PairKey, string PairFingerprint);
/// <summary>The cheap freshness check: the fingerprint the evaluation would carry now, without building pairs. Outdated is true only when the caller sent a fingerprint and it differs.</summary>
public sealed record AdvisoryFreshness(string RuleVersion, DateTime CheckedAt, string CurrentFingerprint, bool Outdated);
public sealed record AdvisoryIncompletePermit(string PermitNumber, IReadOnlyList<string> Reasons);
public sealed record AdvisoryCoverage(string Scope, int LivePermitsInScope, int EvaluatedPermits, int MaxPermits, bool Limited, int PairsFound, int PairsReturned, int MaxPairs,
    IReadOnlyList<string> LiveStatuses, IReadOnlyList<AdvisoryIncompletePermit> IncompletePermits);
/// <summary>State is one of POTENTIAL_OVERLAP_FOUND, NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA or INCOMPLETE_DATA. It is never a statement that work is safe, approved or authorized.</summary>
public sealed record AdvisoryResult(string RuleVersion, DateTime EvaluatedAt, string State, string Notice, string InputFingerprint, AdvisoryCoverage Coverage, IReadOnlyList<AdvisoryPair> Pairs);

/// <summary>
/// Read-only SIMOPS advisory evaluation. It reuses the operational overlap predicate (<see cref="SafetyService.OverlappingPairs"/>: live statuses, same work area, overlapping planned schedules,
/// one task counts as one coordinated job) and only explains what it finds. It never writes: no conflict rows, no audit rows, no permit changes, no blockers.
/// </summary>
public static class SimopsAdvisoryRules
{
    public const string RuleVersion = "simops-overlap/1";
    public const int DefaultMaxPermits = 1000;
    public const int DefaultMaxPairs = 200;
    public const string Notice = "Advisory only. A potential overlap needs a human review; no result here means the work is safe, approved or authorized.";

    /// <summary>Data problems that make an overlap check unreliable for a permit. The permit is still evaluated with the operational predicate; the problem is reported, never hidden.</summary>
    public static IReadOnlyList<string> IncompleteReasons(Permit p)
    {
        var reasons = new List<string>();
        if (string.IsNullOrWhiteSpace(p.WorkAreaId)) reasons.Add("NO_WORK_AREA");
        if (p.PlannedEndAt <= p.PlannedStartAt) reasons.Add("SCHEDULE_NOT_A_POSITIVE_INTERVAL");
        return reasons;
    }

    /// <summary>The operational pairs, each with the overlapping interval, ordered by the start of the overlap then the permit ids. A is the smaller id.</summary>
    public static List<(Permit A, Permit B, DateTime Start, DateTime End)> Pairs(IReadOnlyList<Permit> permits) =>
        SafetyService.OverlappingPairs(permits)
            .Select(p => (p.A, p.B, Start: p.A.PlannedStartAt > p.B.PlannedStartAt ? p.A.PlannedStartAt : p.B.PlannedStartAt, End: p.A.PlannedEndAt < p.B.PlannedEndAt ? p.A.PlannedEndAt : p.B.PlannedEndAt))
            .OrderBy(p => p.Start).ThenBy(p => p.A.Id, StringComparer.Ordinal).ThenBy(p => p.B.Id, StringComparer.Ordinal).ToList();

    private static string Digest(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..24].ToLowerInvariant();
    private static void Append(StringBuilder text, Permit p) => text.Append('|').Append(p.Id).Append(':').Append(p.Version).Append(':').Append(p.Status).Append(':').Append(p.WorkAreaId).Append(':').Append(p.TaskId).Append(':').Append(p.PlannedStartAt.Ticks).Append(':').Append(p.PlannedEndAt.Ticks);
    public static string PairKey(Permit a, Permit b) => a.Id + "+" + b.Id;
    /// <summary>Identity of one pair as it is now: the rule and both permits' versions and schedule facts. It changes when either side changes.</summary>
    public static string PairFingerprint(Permit a, Permit b) { var t = new StringBuilder(RuleVersion); Append(t, a); Append(t, b); return Digest(t.ToString()); }

    /// <summary>A digest of everything the result depends on, so a client can tell when its result no longer matches the data.</summary>
    public static string Fingerprint(IEnumerable<Permit> permits, IEnumerable<SimopsConflict> records)
    {
        var text = new StringBuilder(SimopsAdvisoryRules.RuleVersion);
        foreach (var p in permits.OrderBy(p => p.Id, StringComparer.Ordinal)) text.Append('|').Append(p.Id).Append(':').Append(p.Version).Append(':').Append(p.Status).Append(':').Append(p.WorkAreaId).Append(':').Append(p.TaskId).Append(':').Append(p.PlannedStartAt.Ticks).Append(':').Append(p.PlannedEndAt.Ticks);
        foreach (var c in records.OrderBy(c => c.Id, StringComparer.Ordinal)) text.Append('|').Append(c.Id).Append(':').Append(c.Version).Append(':').Append(c.Status);
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text.ToString())))[..24].ToLowerInvariant();
    }
}

/// <summary>Where the caller may look: the whole company, or only these sites. Null from <see cref="SimopsAdvisoryService.ScopeAsync"/> means no access.</summary>
public sealed record AdvisoryScope(bool Company, IReadOnlySet<string> Sites);

public sealed class SimopsAdvisoryService(SafePermitDbContext db, AccessContext access, OrganizationProvider organizations)
{
    /// <summary>Company Admin / System Admin and a company-wide Safety Officer read the whole company; a site-scoped Safety Officer reads those sites. Everyone else (including Platform Owner) is refused.</summary>
    public async Task<AdvisoryScope?> ScopeAsync(string userId, CancellationToken cancel)
    {
        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var officer = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel);
        if (admin || officer is null) return new AdvisoryScope(true, new HashSet<string>());
        return officer.Count > 0 ? new AdvisoryScope(false, officer) : null;
    }

    /// <summary>The fingerprint an evaluation made now would carry, from the same scoped and bounded query, without building pairs or reading names. Read-only.</summary>
    public async Task<AdvisoryFreshness> FreshnessAsync(AdvisoryScope scope, string? known, int maxPermits, CancellationToken cancel)
    {
        var checkedAt = DateTime.UtcNow;
        var organization = await organizations.FindAsync(cancel);
        var orgId = organization?.Id ?? ""; var statuses = SafetyService.LiveStatuses; var company = scope.Company; var sites = scope.Sites.ToList();
        var query = db.Permits.AsNoTracking().Where(p => p.OrganizationId == orgId && statuses.Contains(p.Status) && (company || sites.Contains(p.SiteId)));
        var live = organization is null ? [] : await query.OrderBy(p => p.PlannedStartAt).ThenBy(p => p.Id).Take(maxPermits).ToListAsync(cancel);
        var liveIds = live.Select(p => p.Id).ToList();
        var records = live.Count == 0 ? [] : await db.SimopsConflicts.AsNoTracking().Where(c => liveIds.Contains(c.PermitAId) && liveIds.Contains(c.PermitBId)).ToListAsync(cancel);
        var current = SimopsAdvisoryRules.Fingerprint(live, records);
        return new AdvisoryFreshness(SimopsAdvisoryRules.RuleVersion, checkedAt, current, !string.IsNullOrEmpty(known) && !string.Equals(known, current, StringComparison.Ordinal));
    }

    public async Task<AdvisoryResult> EvaluateAsync(AdvisoryScope scope, int maxPermits, int maxPairs, CancellationToken cancel)
    {
        var evaluatedAt = DateTime.UtcNow;
        var organization = await organizations.FindAsync(cancel);
        var statuses = SafetyService.LiveStatuses;
        var orgId = organization?.Id ?? "";
        var company = scope.Company; var sites = scope.Sites.ToList();
        var query = db.Permits.AsNoTracking().Where(p => p.OrganizationId == orgId && statuses.Contains(p.Status) && (company || sites.Contains(p.SiteId)));
        var total = organization is null ? 0 : await query.CountAsync(cancel);
        var live = organization is null ? [] : await query.OrderBy(p => p.PlannedStartAt).ThenBy(p => p.Id).Take(maxPermits).ToListAsync(cancel);
        var pairs = SimopsAdvisoryRules.Pairs(live);
        var returned = pairs.Take(maxPairs).ToList();
        var ids = returned.SelectMany(p => new[] { p.A.Id, p.B.Id }).Distinct().ToList();
        var siteIds = live.Select(p => p.SiteId).Distinct().ToList(); var areaIds = live.Select(p => p.WorkAreaId).Distinct().ToList(); var liveIds = live.Select(p => p.Id).ToList();
        var siteNames = await db.Sites.AsNoTracking().Where(s => siteIds.Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Name, cancel);
        var areaNames = await db.WorkAreas.AsNoTracking().Where(a => areaIds.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, cancel);
        var records = ids.Count == 0 ? [] : await db.SimopsConflicts.AsNoTracking().Where(c => ids.Contains(c.PermitAId) && ids.Contains(c.PermitBId)).ToListAsync(cancel);
        AdvisoryPermitView View(Permit p) => new(p.Id, p.PermitNumber, p.Title, p.Status, p.Version, siteNames.GetValueOrDefault(p.SiteId, ""), areaNames.GetValueOrDefault(p.WorkAreaId, ""), p.PlannedStartAt, p.PlannedEndAt);
        var view = returned.Select(p =>
        {
            var area = areaNames.GetValueOrDefault(p.A.WorkAreaId, "");
            var record = records.FirstOrDefault(c => c.PermitAId == p.A.Id && c.PermitBId == p.B.Id);
            return new AdvisoryPair(View(p.A), View(p.B), new AdvisoryOverlap(p.Start, p.End, (int)Math.Max(0, (p.End - p.Start).TotalMinutes)),
                new AdvisoryReason("SAME_WORK_AREA_OVERLAPPING_SCHEDULE", area, "Both permits are live in the same work area and their planned schedules overlap."),
                record is null ? null : new AdvisoryExistingRecord(record.Id, record.Status, record.Version, record.DetectionBasis), true,
                SimopsAdvisoryRules.PairKey(p.A, p.B), SimopsAdvisoryRules.PairFingerprint(p.A, p.B));
        }).ToList();
        var incomplete = live.Select(p => (p, reasons: SimopsAdvisoryRules.IncompleteReasons(p))).Where(x => x.reasons.Count > 0).Select(x => new AdvisoryIncompletePermit(x.p.PermitNumber, x.reasons)).ToList();
        var allRecords = live.Count == 0 ? [] : await db.SimopsConflicts.AsNoTracking().Where(c => liveIds.Contains(c.PermitAId) && liveIds.Contains(c.PermitBId)).ToListAsync(cancel);
        var limited = total > live.Count || pairs.Count > returned.Count;
        var state = pairs.Count > 0 ? "POTENTIAL_OVERLAP_FOUND" : incomplete.Count > 0 ? "INCOMPLETE_DATA" : "NO_POTENTIAL_OVERLAP_IN_EVALUATED_DATA";
        var coverage = new AdvisoryCoverage(scope.Company ? "COMPANY" : "SITES", total, live.Count, maxPermits, limited, pairs.Count, returned.Count, maxPairs, statuses, incomplete);
        return new AdvisoryResult(SimopsAdvisoryRules.RuleVersion, evaluatedAt, state, SimopsAdvisoryRules.Notice, SimopsAdvisoryRules.Fingerprint(live, allRecords), coverage, view);
    }
}

/// <summary>GET only: opening or refreshing the evaluation never creates a conflict, a blocker, an approval or an audit row.</summary>
[ApiController]
[Route("api/safety/simops")]
[Authorize(Policy = Policies.AnyRole)]
public sealed class SimopsAdvisoryController(SimopsAdvisoryService service, IConfiguration configuration, ILogger<SimopsAdvisoryController> log) : ControllerBase
{
    [HttpGet("advisory")]
    public async Task<IActionResult> Advisory(CancellationToken cancel)
    {
        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (userId is null) return Unauthorized();
        if (configuration.GetValue("SimopsAdvisory:Enabled", true) is false)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("SIMOPS_ADVISORY_DISABLED", "The SIMOPS advisory evaluation is switched off."));
        try
        {
            var scope = await service.ScopeAsync(userId, cancel);
            if (scope is null) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Only a Safety Officer or an Admin can read the SIMOPS evaluation."));
            Response.Headers.CacheControl = "no-store";
            return Ok(await service.EvaluateAsync(scope, SimopsAdvisoryRules.DefaultMaxPermits, SimopsAdvisoryRules.DefaultMaxPairs, cancel));
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogError(ex, "SIMOPS advisory evaluation failed");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("SIMOPS_ADVISORY_UNAVAILABLE", "The evaluation could not be completed. Try again; nothing was changed."));
        }
    }
    /// <summary>Has the data behind a result changed? Read-only and cheaper than a full evaluation; the caller sends the fingerprint of the result it holds.</summary>
    [HttpGet("advisory/freshness")]
    public async Task<IActionResult> Freshness([FromQuery] string? fingerprint, CancellationToken cancel)
    {
        var userId = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
        if (userId is null) return Unauthorized();
        if (configuration.GetValue("SimopsAdvisory:Enabled", true) is false)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("SIMOPS_ADVISORY_DISABLED", "The SIMOPS advisory evaluation is switched off."));
        try
        {
            var scope = await service.ScopeAsync(userId, cancel);
            if (scope is null) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Only a Safety Officer or an Admin can read the SIMOPS evaluation."));
            Response.Headers.CacheControl = "no-store";
            return Ok(await service.FreshnessAsync(scope, fingerprint is { Length: <= 64 } ? fingerprint : null, SimopsAdvisoryRules.DefaultMaxPermits, cancel));
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogError(ex, "SIMOPS advisory freshness check failed");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("SIMOPS_ADVISORY_UNAVAILABLE", "The check could not be completed. Try again; nothing was changed."));
        }
    }
}
