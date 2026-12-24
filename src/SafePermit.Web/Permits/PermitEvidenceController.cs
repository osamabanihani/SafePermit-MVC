using System.Data;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

public sealed record PermitEvidenceItem(string Id, string Title, string Status, string State, string? Details = null,
    string? Evidence = null, DateTime? At = null, string? ValidUntil = null, int? InitialScore = null, int? ResidualScore = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] StructuredPlanSummary? Structured = null,
    [property: System.Text.Json.Serialization.JsonIgnore(Condition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull)] string? StructuredUnavailable = null);
public sealed record PermitEvidenceSection(string Key, string State, string ResponsibleRole, IReadOnlyList<PermitEvidenceItem> Items);

/// <summary>A read-only projection, not a new readiness/authorization engine. No policy, evidence or permit writes.</summary>
[ApiController, Route("api/permits"), Authorize(Policy = Policies.AnyRole)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PermitEvidenceController(SafePermitDbContext db, AccessContext access, OrganizationProvider organizations,
    PermitService permits, SafetyService safety, StructuredIsolationInfrastructure structuredPlan, PassportRequirements passportRequirements) : ControllerBase
{
    [HttpGet("{id}/safety-evidence")]
    public async Task<IActionResult> Get(string id, CancellationToken cancel)
    {
        try
        {
            // One consistent read, including current role grants and evidence. EF retries only the entire read.
            return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                await using var transaction = await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancel);
                var result = await ReadAsync(id, cancel);
                await transaction.CommitAsync(cancel);
                return result;
            });
        }
        catch (SqlException)
        {
            return StatusCode(503, new { code = "PERMIT_EVIDENCE_UNAVAILABLE", message = "Evidence could not be read. Retry; no evidence or authorization has been changed." });
        }
    }

    private async Task<IActionResult> ReadAsync(string id, CancellationToken ct)
    {
        var actor = User.FindFirstValue(ClaimTypes.NameIdentifier)!;
        if ((await access.GrantsAsync(actor, ct)).Any(g => g.RoleKey == RoleKeys.PlatformOwner)) return Forbid();
        var company = await organizations.FindAsync(ct);
        if (company == null || company.Status != "ACTIVE") return Missing();
        var p = await db.Permits.AsNoTracking().SingleOrDefaultAsync(p => p.OrganizationId == company.Id && (p.Id == id || p.PermitNumber == id), ct);
        if (p == null) return Missing();
        var roles = await RolesAsync(actor, company.Id, p.SiteId, ct);
        if (roles.Contains(RoleKeys.PlatformOwner)) return Forbid();
        var viewerRoles = roles.Where(role => role switch
        {
            RoleKeys.Worker => p.RequestedById == actor,
            RoleKeys.Supervisor => p.SupervisorId == actor,
            RoleKeys.SafetyOfficer => p.Status != PermitStatus.Draft,
            RoleKeys.Admin or RoleKeys.SystemAdmin => true,
            _ => false,
        }).ToArray();
        if (viewerRoles.Length == 0) return Missing();
        // Do not project corrupted cross-company links into the new resource.
        if (!await db.Sites.AnyAsync(s => s.Id == p.SiteId && s.OrganizationId == company.Id, ct)
            || !await db.WorkAreas.AnyAsync(a => a.Id == p.WorkAreaId && a.SiteId == p.SiteId, ct)) return Missing();
        var type = await db.PermitTypes.AsNoTracking().SingleOrDefaultAsync(t => t.Id == p.PermitTypeId && t.OrganizationId == company.Id, ct);
        if (type == null) return Missing();

        var hazards = await db.RiskAssessments.AsNoTracking().Where(r => r.PermitId == p.Id && r.OrganizationId == company.Id)
            .OrderBy(r => r.CreatedAt).Select(r => new PermitEvidenceItem(r.Id, r.HazardDescription, r.ResidualRiskLevel, "RECORDED",
                r.ControlMeasures, null, r.CreatedAt, null, r.RiskScore, r.ResidualRiskScore)).ToListAsync(ct);
        var checklist = await (from r in db.PermitChecklistResponses.AsNoTracking()
                               join item in db.ChecklistTemplateItems on r.TemplateItemId equals item.Id
                               join template in db.ChecklistTemplates on item.TemplateId equals template.Id
                               where r.PermitId == p.Id && template.OrganizationId == company.Id
                               orderby item.SortOrder
                               select new PermitEvidenceItem(r.Id, item.Prompt, r.YesNoNa ?? "UNANSWERED",
                                   r.CompletedAt == null ? "PENDING" : item.IsRequired && r.YesNoNa == "NO" ? "FAILED" : "RECORDED",
                                   item.Code, r.Notes, r.CompletedAt, null, null, null)).ToListAsync(ct);
        var gates = await db.PermitSafetyGates.AsNoTracking().Where(g => g.PermitId == p.Id && g.OrganizationId == company.Id)
            .OrderBy(g => g.CreatedAt).Select(g => new PermitEvidenceItem(g.Id, g.Title, g.Status,
                g.Status == "VERIFIED" ? "VERIFIED" : g.Status == "PENDING" ? "PENDING" : "FAILED",
                g.RequiredEvidence, g.VerificationEvidence, g.VerifiedAt, null, null, null)).ToListAsync(ct);
        var isolations = await db.PermitIsolations.AsNoTracking().Where(i => i.PermitId == p.Id && i.OrganizationId == company.Id)
            .OrderBy(i => i.CreatedAt).Select(i => new PermitEvidenceItem(i.Id, i.Title, i.Status,
                i.Status == "VERIFIED" ? "VERIFIED" : i.Status == "CLOSED" ? "RECORDED" : i.Status == "PENDING" ? "PENDING" : "FAILED",
                i.EnergyAndControlDetails, i.VerificationEvidence, i.VerifiedAt, null, null, null)).ToListAsync(ct);
        // Additive and optional. Switched on and installed: counts and a number only; no names, no drafts, no judgement. Otherwise: one word saying why, for the site's Safety Officer
        // and company administrators only; everyone else receives the LEGACY shape unchanged.
        var plan = await structuredPlan.StatusAsync(ct);
        if (!plan.Available && isolations.Count > 0 && (viewerRoles.Any(r => r is RoleKeys.Admin or RoleKeys.SystemAdmin)
            || viewerRoles.Contains(RoleKeys.SafetyOfficer) && await access.HasPermissionAsync(actor, PermissionKeys.SafetyManage, false, ct)))
            isolations = isolations.Select(i => i with { StructuredUnavailable = plan.Reason }).ToList();
        if (plan.Available && isolations.Count > 0)
        {
            var ids = isolations.Select(i => i.Id).ToList();
            var recorded = await db.IsolationPlanRevisions.AsNoTracking().Where(r => ids.Contains(r.IsolationId) && r.Status == IsolationPlanRevision.Recorded)
                .Select(r => new { r.Id, r.IsolationId, r.RevisionNumber, r.RecordedAt }).ToListAsync(ct);
            var counts = await db.IsolationPlanPoints.AsNoTracking().Where(p => recorded.Select(r => r.Id).Contains(p.RevisionId)).GroupBy(p => p.RevisionId).Select(g => new { g.Key, N = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.N, ct);
            isolations = isolations.Select(i =>
            {
                var latest = recorded.Where(r => r.IsolationId == i.Id).OrderByDescending(r => r.RevisionNumber).FirstOrDefault();
                return i with { Structured = new StructuredPlanSummary(latest?.RevisionNumber, latest is null ? 0 : counts.GetValueOrDefault(latest.Id), latest?.RecordedAt) };
            }).ToList();
        }
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var passportRows = await (from link in db.PermitPassports.AsNoTracking() join passport in db.SafetyPassports on link.PassportId equals passport.Id
                                  where link.PermitId == p.Id && link.OrganizationId == company.Id && link.SiteId == p.SiteId
                                      && passport.OrganizationId == company.Id && passport.SiteId == p.SiteId
                                  select passport).ToListAsync(ct);
        var passports = passportRows.Select(r => new PermitEvidenceItem(r.Id, r.Title, r.Status,
            r.ValidUntil < today ? "FAILED" : r.Status == "VERIFIED" ? "VERIFIED" : r.Status == "PENDING" ? "PENDING" : "FAILED",
            null, r.TrainingEvidence, r.VerifiedAt, r.ValidUntil.ToString("yyyy-MM-dd"))).ToList();
        var conflicts = await db.SimopsConflicts.AsNoTracking().Where(c => (c.PermitAId == p.Id || c.PermitBId == p.Id) && c.OrganizationId == company.Id && c.SiteId == p.SiteId)
            .OrderBy(c => c.CreatedAt).Select(c => new PermitEvidenceItem(c.Id, c.Title, c.Status, "RECORDED", c.DetectionBasis,
                c.ResolutionEvidence, c.ReviewedAt, null, null, null)).ToListAsync(ct);
        var stops = await db.StopWorkCases.AsNoTracking().Where(s => s.PermitId == p.Id && s.OrganizationId == company.Id)
            .OrderBy(s => s.CreatedAt).Select(s => new PermitEvidenceItem(s.Id, s.Title, s.Status, s.Status == "CLOSED" ? "RECORDED" : "PENDING",
                s.UnsafeCondition, s.ClosureEvidence, s.ClosedAt, null, null, null)).ToListAsync(ct);
        var suspensions = await db.PermitSuspensions.AsNoTracking().Where(s => s.PermitId == p.Id).OrderBy(s => s.SuspendedAt)
            .Select(s => new PermitEvidenceItem(s.Id, s.Reason, s.PreviousStatus, s.ResumedAt == null ? "PENDING" : "RECORDED",
                s.ResumeReason, null, s.SuspendedAt, null, null, null)).ToListAsync(ct);
        var resumes = await db.PermitResumeRequests.AsNoTracking().Where(r => r.PermitId == p.Id && r.OrganizationId == company.Id).OrderBy(r => r.RequestedAt)
            .Select(r => new PermitEvidenceItem(r.Id, r.Reason, r.Status, r.Status == "PENDING" ? "PENDING" : r.Status == "REJECTED" ? "FAILED" : "RECORDED",
                null, r.DecisionEvidence, r.DecidedAt, null, null, null)).ToListAsync(ct);
        var register = await db.RiskRegisterEntries.AsNoTracking().Where(r => r.PermitId == p.Id && r.OrganizationId == company.Id && r.SiteId == p.SiteId)
            .OrderBy(r => r.CreatedAt).Select(r => new PermitEvidenceItem(r.Id, r.Title, r.Status, "RECORDED", r.Controls, null,
                r.UpdatedAt, null, r.Severity * r.Likelihood, r.Severity * r.ResidualLikelihood)).ToListAsync(ct);

        // Use the exact existing predicates; never turn these into permission to start work.
        var review = await safety.ReviewAsync(p, ct);
        var passportRequired = p.RequiresCompetencyCheck == true || await passportRequirements.AppliesToAsync(p.PermitTypeId, ct);
        var riskAcceptable = await permits.RiskAcceptableAsync(p.Id, ct);
        var checklistComplete = await permits.ChecklistCompleteAsync(p.Id, ct);
        var now = DateTime.UtcNow;
        return Ok(new
        {
            checkedAt = DateTimeOffset.UtcNow, lifecycleModel = "LEGACY", isAuthorizationDecision = false,
            permit = new { p.Id, p.PermitNumber, p.Status, p.Version, p.UpdatedAt, p.PlannedStartAt, p.PlannedEndAt }, viewerRoles,
            validity = p.PlannedEndAt <= now ? "PAST_END" : p.PlannedStartAt > now ? "NOT_STARTED" : "IN_WINDOW",
            existingChecks = new { riskAcceptable, checklistComplete }, legacySafetyReview = review,
            requirements = new { typeRequiresIsolation = type.RequiresIsolation, competencyCheckRequired = passportRequired },
            nextRole = NextRole(p.Status),
            sections = new[] {
                Section("hazards", hazards, RoleKeys.Worker),
                Section("register", register, RoleKeys.SafetyOfficer),
                Section("checklist", checklist, RoleKeys.Worker, p.ChecklistTemplateId == null ? "NOT_CONFIGURED" : "NOT_ASSESSED"),
                Section("gates", gates, RoleKeys.SafetyOfficer),
                Section("isolations", isolations, RoleKeys.SafetyOfficer),
                Section("passports", passports, RoleKeys.SafetyOfficer, passportRequired ? "NOT_ASSESSED" : "NOT_CONFIGURED"),
                Section("conflicts", conflicts, RoleKeys.SafetyOfficer),
                Section("stopworks", stops, RoleKeys.SafetyOfficer),
                Section("suspensions", suspensions, RoleKeys.SafetyOfficer),
                Section("resumes", resumes, RoleKeys.SafetyOfficer),
            },
        });
    }

    private static PermitEvidenceSection Section(string key, List<PermitEvidenceItem> items, string role, string empty = "NOT_ASSESSED") =>
        new(key, items.Count == 0 ? empty : items.Any(i => i.State == "FAILED") ? "FAILED" : items.Any(i => i.State == "PENDING") ? "PENDING" : "RECORDED", role, items);
    private static string? NextRole(string status) => status switch
    {
        PermitStatus.Draft or PermitStatus.Returned => RoleKeys.Worker,
        PermitStatus.PendingSupervisor => RoleKeys.Supervisor,
        PermitStatus.PendingSafety or PermitStatus.Stopped => RoleKeys.SafetyOfficer,
        PermitStatus.PendingAdmin or PermitStatus.Approved => RoleKeys.Admin,
        PermitStatus.Active => RoleKeys.Worker,
        _ => null, // Unknown/proposed/terminal states never create a permissive action.
    };
    private NotFoundObjectResult Missing() => NotFound(new { code = "PERMIT_NOT_FOUND", message = "Permit evidence is not available to this account." });

    private async Task<List<string>> RolesAsync(string actor, string company, string site, CancellationToken ct)
    {
        var global = await (from grant in db.UserRoles join role in db.Roles on grant.RoleId equals role.Id
                            where grant.UserId == actor select role.Key).ToListAsync(ct);
        var scoped = await (from membership in db.OrganizationMemberships join grant in db.MembershipRoles on membership.Id equals grant.MembershipId
                            join role in db.Roles on grant.RoleId equals role.Id
                            join s in db.Sites on grant.SiteId equals s.Id into sites from s in sites.DefaultIfEmpty()
                            where membership.UserId == actor && membership.OrganizationId == company && membership.Status == "ACTIVE" && role.Scope == "ORGANIZATION"
                                && (grant.SiteId == null || (grant.SiteId == site && s.Status == "ACTIVE" && s.OrganizationId == company
                                    && role.Key != RoleKeys.Admin))
                            select role.Key).ToListAsync(ct);
        return global.Concat(scoped).Distinct().ToList();
    }
}
