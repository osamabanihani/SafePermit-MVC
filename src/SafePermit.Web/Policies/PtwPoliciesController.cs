using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;
using SafePermit.Web.Permits;
namespace SafePermit.Web.PolicyRecords;

[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PolicyCreateRequest([Required, StringLength(60)] string Code, [Required] string Kind, string? SiteId, [Required, StringLength(160, MinimumLength = 3)] string Title, [Required] string ContentJson);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PolicyVersionRequest(int ExpectedDocumentRevision, [Required, StringLength(160, MinimumLength = 3)] string Title, [Required] string ContentJson, string? SupersedesVersionId = null);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PolicySubmitRequest(int ExpectedRevision);
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PolicySignRequest([Required] string Action, [Required, StringLength(80)] string KeyId, [StringLength(1000)] string? Reason = "");
[JsonUnmappedMemberHandling(JsonUnmappedMemberHandling.Disallow)]
public sealed record PolicyAttestRequest([Required] string Action, [Required, StringLength(80)] string KeyId, int ExpectedRevision, DateTimeOffset SignedAt, [Required, StringLength(200)] string Signature, [StringLength(1000)] string? Reason = "");

// Intentionally no consumer in PermitService, lifecycle, AI, billing or safety evaluation.
[ApiController, Route("api/ptw-policies"), AutoValidateAntiforgeryToken, RequestSizeLimit(150000)]
[Authorize(Policy = Security.Policies.AnyRole)]
[ServiceFilter(typeof(PtwPolicyAvailabilityFilter))]
public sealed class PtwPoliciesController(SafePermitDbContext db, OrganizationProvider organizations, AccessContext access, AuditWriter audit, IConfiguration config) : ControllerBase
{
    private string Actor => User.FindFirstValue(ClaimTypes.NameIdentifier)!;
    private static readonly string[] CompanyRoles = [RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.SystemAdmin];
    private static readonly string[] AdminRoles = [RoleKeys.Admin, RoleKeys.SystemAdmin];
    private static readonly string[] Kinds = ["REGULATORY_PROFILE", "INDUSTRY_PACK", "PROCEDURE_SETTINGS"];
    private ObjectResult Error(int status, string code) => StatusCode(status, new { code, message = code });
    private async Task<bool> Scope(string org, string? site, bool admin, CancellationToken ct, string? actorId = null)
    {
        var userId = actorId ?? Actor;
        if (!await db.Users.AnyAsync(u => u.Id == userId && u.Status == "ACTIVE" && u.DeletedAt == null && !u.MustChangePassword, ct)) return false;
        if ((await access.GrantsAsync(userId, ct)).Any(g => g.RoleKey == RoleKeys.PlatformOwner)) return false;
        var roles = admin ? AdminRoles : CompanyRoles;
        if (await (from u in db.UserRoles join r in db.Roles on u.RoleId equals r.Id where u.UserId == userId && roles.Contains(r.Key) select r.Id).AnyAsync(ct)) return true;
        return await (from m in db.OrganizationMemberships
                      join o in db.Organizations on m.OrganizationId equals o.Id
                      join mr in db.MembershipRoles on m.Id equals mr.MembershipId
                      join r in db.Roles on mr.RoleId equals r.Id
                      join s in db.Sites on mr.SiteId equals s.Id into sites
                      from activeSite in sites.DefaultIfEmpty()
                      where m.UserId == userId && m.OrganizationId == org && m.Status == "ACTIVE"
                          && o.Status == "ACTIVE" && r.Scope == "ORGANIZATION" && roles.Contains(r.Key)
                          && (mr.SiteId == null || (!admin && site != null && mr.SiteId == site
                              && activeSite.Status == "ACTIVE" && activeSite.OrganizationId == org))
                      select m.Id).AnyAsync(ct);
    }
    private async Task<PtwPolicyDocument?> Document(string id, CancellationToken ct)
    {
        var org = await organizations.FindAsync(ct); if (org is null || org.Status != "ACTIVE") return null;
        return await db.PtwPolicyDocuments.SingleOrDefaultAsync(d => d.Id == id && d.OrganizationId == org.Id, ct);
    }
    private List<PolicyReviewerTrust> Roots()
    {
        try { return config.GetSection("PtwPolicies:Reviewers").Get<List<PolicyReviewerTrust>>() ?? []; }
        catch (InvalidOperationException) { return []; }
    }
    private PolicyReviewerTrust? Trust(PtwPolicyDocument d, string keyId, string action, DateTimeOffset now, string? actorId = null)
    {
        var all = Roots();
        var relevant = all.Where(x => x.OrganizationId == d.OrganizationId).ToList();
        var keys = relevant.Select(x => PtwPolicyIntegrity.Key(x.PublicKey)).ToList();
        if (keys.Any(x => x == null) || keys.Distinct().Count() != keys.Count || relevant.Select(x => x.KeyId).Distinct().Count() != relevant.Count) return null;
        var t = relevant.SingleOrDefault(x => x.UserId == (actorId ?? Actor) && x.KeyId == keyId);
        if (t == null || !(t.Actions ?? []).Contains(action) || !(t.Kinds ?? []).Contains(d.Kind) || t.ValidFrom.Year < 2000 || t.ValidFrom > now || t.ValidUntil <= now || t.ValidUntil <= t.ValidFrom || string.IsNullOrWhiteSpace(t.AuthorizationReference) || t.AuthorizationReference.Length > 200 || string.IsNullOrWhiteSpace(t.CompetenceReference) || t.CompetenceReference.Length > 200 || (t.EvidenceSha256 ?? "").Length != 64 || !(t.EvidenceSha256 ?? "").All(Uri.IsHexDigit)) return null;
        if (d.SiteId == null ? !t.CompanyWide : !t.CompanyWide && !(t.SiteIds ?? []).Contains(d.SiteId)) return null;
        t.PublicKey = PtwPolicyIntegrity.Key(t.PublicKey)!; return t;
    }
    private static string? StateError(PtwPolicyVersion v, string actor, string action, IReadOnlyList<PtwPolicyAttestation> records, string? reason)
    {
        if (!new[] { "REVIEW", "APPROVE", "REVOKE" }.Contains(action)) return "POLICY_ACTION_UNKNOWN";
        if (action == "REVOKE") return v.Status != "APPROVED" ? "POLICY_NOT_APPROVED" : (reason ?? "").Trim().Length < 5 ? "POLICY_REASON_REQUIRED" : null;
        if (v.CreatedById == actor) return "POLICY_SELF_APPROVAL";
        if (action == "REVIEW") return v.Status == "IN_REVIEW" ? null : "POLICY_NOT_IN_REVIEW";
        var review = records.SingleOrDefault(a => a.Action == "REVIEW");
        return v.Status != "REVIEWED" || review == null ? "POLICY_REVIEW_REQUIRED" : review.ActorUserId == actor ? "POLICY_INDEPENDENCE_REQUIRED" : null;
    }
    private static PtwPolicyAttestation Attestation(PtwPolicyVersion v, string actor, PolicyReviewerTrust t, string action, int revision, DateTimeOffset at, string? reason, string signature = "") => new() { VersionId = v.Id, ActorUserId = actor, KeyId = t.KeyId, PublicKey = t.PublicKey, AuthorizationReference = t.AuthorizationReference, CompetenceReference = t.CompetenceReference, EvidenceSha256 = t.EvidenceSha256, TrustValidUntil = t.ValidUntil, Action = action, ExpectedRevision = revision, SignedAt = at.ToUniversalTime(), Reason = (reason ?? "").Trim(), Signature = signature };
    private void Event(PtwPolicyVersion v, string action) { db.PtwPolicyEvents.Add(new() { VersionId = v.Id, Sequence = v.Revision, Action = action, ActorUserId = Actor, ContentHash = v.ContentHash }); audit.Add("PTW_POLICY_" + action, Actor, "ptw_policy_version", v.Id, JsonSerializer.Serialize(new { documentId = v.DocumentId, revision = v.Revision, hash = v.ContentHash, operational = false })); }
    private async Task<bool> CurrentTrust(PtwPolicyDocument document, IReadOnlyList<PtwPolicyAttestation> records, CancellationToken ct)
    {
        if (records.Count == 0) return false;
        foreach (var record in records)
        {
            var trust = Trust(document, record.KeyId, record.Action, DateTimeOffset.UtcNow, record.ActorUserId);
            if (trust == null || trust.PublicKey != record.PublicKey || trust.AuthorizationReference != record.AuthorizationReference
                || trust.CompetenceReference != record.CompetenceReference || trust.EvidenceSha256 != record.EvidenceSha256
                || !await Scope(document.OrganizationId, document.SiteId, false, ct, record.ActorUserId)) return false;
        }
        return true;
    }
    private async Task<object> View(PtwPolicyDocument d, PtwPolicyVersion v, CancellationToken ct)
    {
        var records = await db.PtwPolicyAttestations.AsNoTracking().Where(a => a.VersionId == v.Id).OrderBy(a => a.ExpectedRevision).ToListAsync(ct);
        var integrity = PtwPolicyIntegrity.RecordValid(d, v, records);
        var trustNow = await CurrentTrust(d, records, ct);
        var events = await db.PtwPolicyEvents.AsNoTracking().Where(e => e.VersionId == v.Id).OrderBy(e => e.Sequence).ToListAsync(ct);
        integrity = integrity && events.Count == v.Revision && events.Select(e => e.Sequence).SequenceEqual(Enumerable.Range(1, v.Revision)) && events.All(e => e.ContentHash == v.ContentHash);
        return new { document = d, version = v, integrityValid = integrity, currentTrustValid = trustNow, technicalApprovalValid = integrity && trustNow && v.Status == "APPROVED", professionalHseValidityVerified = false, operational = false, lifecycleModel = "LEGACY", eligibleForOperationalUse = false, attestations = records.Select(a => new { a.Id, a.Action, a.ActorUserId, a.KeyId, a.SignedAt, a.RecordedAt, a.AuthorizationReference, a.CompetenceReference, a.EvidenceSha256 }), events };
    }
    [HttpGet, Authorize(Policy = Security.Policies.SettingsAdmin)]
    public async Task<IActionResult> List(CancellationToken ct)
    {
        var org = await organizations.FindAsync(ct); if (org == null) return Ok(Array.Empty<object>());
        if (!await Scope(org.Id, null, true, ct)) return Forbid();
        return Ok(new { operational = false, lifecycleModel = "LEGACY", documents = await db.PtwPolicyDocuments.AsNoTracking().Where(d => d.OrganizationId == org.Id).OrderBy(d => d.Code).ToListAsync(ct) });
    }
    [HttpPost, Authorize(Policy = Security.Policies.SettingsAdmin)]
    public async Task<IActionResult> Create(PolicyCreateRequest r, CancellationToken ct)
    {
        var org = await organizations.FindAsync(ct); if (org == null || org.Status != "ACTIVE") return Error(409, "POLICY_COMPANY_REQUIRED"); if (!await Scope(org.Id, null, true, ct)) return Forbid();
        if (!Kinds.Contains(r.Kind) || r.Code.Length < 2 || r.Code.Any(c => !char.IsAsciiLetterOrDigit(c) && c != '-' && c != '_')) return Error(400, "POLICY_IDENTITY_INVALID");
        if (r.SiteId != null && !await db.Sites.AnyAsync(s => s.Id == r.SiteId && s.OrganizationId == org.Id && s.Status == "ACTIVE", ct)) return Error(400, "POLICY_SITE_INVALID");
        string json; try { json = PtwPolicyIntegrity.Canonical(r.ContentJson); } catch (Exception e) when (e is JsonException or ArgumentException) { return Error(400, "POLICY_CONTENT_INVALID"); }
        var d = new PtwPolicyDocument { OrganizationId = org.Id, SiteId = r.SiteId, Code = r.Code.ToUpperInvariant(), Kind = r.Kind, CreatedById = Actor }; var v = new PtwPolicyVersion { DocumentId = d.Id, Number = 1, Title = r.Title.Trim(), ContentJson = json, ContentHash = PtwPolicyIntegrity.Hash(json), CreatedById = Actor };
        try { await PermitTransactions.ExecuteAsync(db, async () => { db.AddRange(d, v); Event(v, "DRAFT_CREATED"); await db.SaveChangesAsync(ct); return true; }, x => x, ct); } catch (DbUpdateException) { return Error(409, "POLICY_CODE_IN_USE"); }
        return Created("/api/ptw-policies/" + d.Id + "/versions/1", await View(d, v, ct));
    }
    [HttpGet("{id}/versions/{number:int}")]
    public async Task<IActionResult> Get(string id, int number, CancellationToken ct)
    {
        var d = await Document(id, ct); if (d == null) return NotFound(); if (!await Scope(d.OrganizationId, d.SiteId, false, ct)) return NotFound();
        var isAdmin = await access.CheckAsync(User, AdminRoles, true, false, PermissionKeys.SettingsManage, ct) == AccessProblem.None;
        var configured = Roots();
        if (!isAdmin && !configured.Any(t => t.UserId == Actor && Trust(d, t.KeyId, "REVIEW", DateTimeOffset.UtcNow) != null || t.UserId == Actor && Trust(d, t.KeyId, "APPROVE", DateTimeOffset.UtcNow) != null || t.UserId == Actor && Trust(d, t.KeyId, "REVOKE", DateTimeOffset.UtcNow) != null)) return Forbid();
        var v = await db.PtwPolicyVersions.SingleOrDefaultAsync(v => v.DocumentId == id && v.Number == number, ct); return v == null ? NotFound() : Ok(await View(d, v, ct));
    }
    [HttpPost("{id}/versions"), Authorize(Policy = Security.Policies.SettingsAdmin)]
    public async Task<IActionResult> AddVersion(string id, PolicyVersionRequest r, CancellationToken ct)
    {
        var d = await Document(id, ct); if (d == null) return NotFound(); if (!await Scope(d.OrganizationId, null, true, ct)) return Forbid(); if (d.Revision != r.ExpectedDocumentRevision) return Error(409, "POLICY_STALE");
        string json; try { json = PtwPolicyIntegrity.Canonical(r.ContentJson); } catch (Exception e) when (e is JsonException or ArgumentException) { return Error(400, "POLICY_CONTENT_INVALID"); }
        if (r.SupersedesVersionId != null && !await db.PtwPolicyVersions.AnyAsync(v => v.Id == r.SupersedesVersionId && v.DocumentId == id && v.Status == "APPROVED", ct)) return Error(409, "POLICY_SUPERSESSION_INVALID");
        var v = new PtwPolicyVersion { DocumentId = id, Number = d.NextVersion, Title = r.Title.Trim(), ContentJson = json, ContentHash = PtwPolicyIntegrity.Hash(json), CreatedById = Actor, SupersedesVersionId = r.SupersedesVersionId };
        try { await PermitTransactions.ExecuteAsync(db, async () => { d.NextVersion++; d.Revision++; db.Add(v); Event(v, "DRAFT_CREATED"); await db.SaveChangesAsync(ct); return true; }, x => x, ct); } catch (DbUpdateConcurrencyException) { return Error(409, "POLICY_STALE"); } catch (DbUpdateException) { return Error(409, "POLICY_CONFLICT"); }
        return Created("/api/ptw-policies/" + id + "/versions/" + v.Number, await View(d, v, ct));
    }
    [HttpPost("{id}/versions/{number:int}/submit"), Authorize(Policy = Security.Policies.SettingsAdmin)]
    public async Task<IActionResult> Submit(string id, int number, PolicySubmitRequest r, CancellationToken ct)
    {
        var d = await Document(id, ct); if (d == null) return NotFound(); if (!await Scope(d.OrganizationId, null, true, ct)) return Forbid(); var v = await db.PtwPolicyVersions.SingleOrDefaultAsync(v => v.DocumentId == id && v.Number == number, ct); if (v == null) return NotFound(); if (v.Status != "DRAFT" || v.Revision != r.ExpectedRevision) return Error(409, "POLICY_STALE"); if (!PtwPolicyIntegrity.ContentValid(v)) return Error(409, "POLICY_INTEGRITY_FAILED");
        try { await PermitTransactions.ExecuteAsync(db, async () => { v.Status = "IN_REVIEW"; v.Revision++; Event(v, "SUBMITTED"); await db.SaveChangesAsync(ct); return true; }, x => x, ct); } catch (DbUpdateConcurrencyException) { return Error(409, "POLICY_STALE"); }
        return Ok(await View(d, v, ct));
    }
    [HttpPost("{id}/versions/{number:int}/signing-payload")]
    public async Task<IActionResult> SigningPayload(string id, int number, PolicySignRequest r, CancellationToken ct)
    {
        var d = await Document(id, ct); if (d == null) return NotFound(); if (!await Scope(d.OrganizationId, d.SiteId, false, ct)) return NotFound(); var v = await db.PtwPolicyVersions.SingleOrDefaultAsync(v => v.DocumentId == id && v.Number == number, ct); if (v == null) return NotFound(); var now = DateTimeOffset.UtcNow; var t = Trust(d, r.KeyId, r.Action, now); if (t == null) return Error(403, "POLICY_TRUST_NOT_CONFIGURED_OR_AUTHORIZED"); var rows = await db.PtwPolicyAttestations.Where(a => a.VersionId == v.Id).ToListAsync(ct); var problem = StateError(v, Actor, r.Action, rows, r.Reason); if (problem != null) return Error(409, problem); if (!PtwPolicyIntegrity.RecordValid(d, v, rows)) return Error(409, "POLICY_INTEGRITY_FAILED"); if (r.Action == "APPROVE" && !await CurrentTrust(d, rows, ct)) return Error(409, "POLICY_PRIOR_TRUST_INVALID"); var a = Attestation(v, Actor, t, r.Action, v.Revision, now, r.Reason);
        return Ok(new { payload = PtwPolicyIntegrity.Payload(d, v, a), algorithm = PtwPolicyIntegrity.Algorithm, expectedRevision = v.Revision, signedAt = a.SignedAt, operational = false });
    }
    [HttpPost("{id}/versions/{number:int}/attestations")]
    public async Task<IActionResult> Attest(string id, int number, PolicyAttestRequest r, CancellationToken ct)
    {
        var d = await Document(id, ct); if (d == null) return NotFound(); if (!await Scope(d.OrganizationId, d.SiteId, false, ct)) return NotFound(); var v = await db.PtwPolicyVersions.SingleOrDefaultAsync(v => v.DocumentId == id && v.Number == number, ct); if (v == null) return NotFound(); if (v.Revision != r.ExpectedRevision) return Error(409, "POLICY_STALE"); var now = DateTimeOffset.UtcNow; var t = Trust(d, r.KeyId, r.Action, now); if (t == null) return Error(403, "POLICY_TRUST_NOT_CONFIGURED_OR_AUTHORIZED"); if (r.SignedAt > now.AddMinutes(1) || r.SignedAt < now.AddMinutes(-10) || r.SignedAt < t.ValidFrom || r.SignedAt >= t.ValidUntil) return Error(400, "POLICY_SIGNATURE_EXPIRED"); var rows = await db.PtwPolicyAttestations.Where(a => a.VersionId == v.Id).ToListAsync(ct); var problem = StateError(v, Actor, r.Action, rows, r.Reason); if (problem != null) return Error(409, problem); if (!PtwPolicyIntegrity.RecordValid(d, v, rows)) return Error(409, "POLICY_INTEGRITY_FAILED"); if (r.Action == "APPROVE" && !await CurrentTrust(d, rows, ct)) return Error(409, "POLICY_PRIOR_TRUST_INVALID"); var a = Attestation(v, Actor, t, r.Action, r.ExpectedRevision, r.SignedAt, r.Reason, r.Signature); if (!PtwPolicyIntegrity.Verify(PtwPolicyIntegrity.Payload(d, v, a), a.Signature, a.PublicKey)) return Error(400, "POLICY_SIGNATURE_INVALID");
        try
        {
            await PermitTransactions.ExecuteAsync(db, async () =>
            {
                v.Status = r.Action == "REVIEW" ? "REVIEWED" : r.Action == "APPROVE" ? "APPROVED" : "REVOKED"; v.Revision++; db.Add(a); Event(v, r.Action + "_RECORDED");
                if (r.Action == "APPROVE" && v.SupersedesVersionId != null) { var old = await db.PtwPolicyVersions.SingleAsync(x => x.Id == v.SupersedesVersionId && x.DocumentId == d.Id, ct); if (old.Status != "APPROVED") return false; old.Status = "SUPERSEDED"; old.Revision++; Event(old, "SUPERSEDED"); }
                await db.SaveChangesAsync(ct); return true;
            }, x => x, ct);
        }
        catch (DbUpdateConcurrencyException) { return Error(409, "POLICY_STALE"); }
        catch (DbUpdateException) { return Error(409, "POLICY_CONFLICT"); }
        // A rolled-back supersession must not claim success.
        var saved = await db.PtwPolicyAttestations.AsNoTracking().AnyAsync(x => x.Id == a.Id, ct); if (!saved) return Error(409, "POLICY_SUPERSESSION_INVALID");
        return Ok(await View(d, v, ct));
    }
}
