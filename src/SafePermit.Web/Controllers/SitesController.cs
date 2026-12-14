using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record AreaView(string Id, string Name, string Code, string Status);
public sealed record SiteView(string Id, string Name, string Code, string Status, string? Description, DateTime CreatedAt, IReadOnlyList<AreaView> Areas);
public sealed record SiteRequest([Required, StringLength(160, MinimumLength = 2)] string Name, [Required, StringLength(30, MinimumLength = 1)] string Code, string? Status, [StringLength(500)] string? Description);
public sealed record AreaRequest([Required, StringLength(160, MinimumLength = 2)] string Name, [Required, StringLength(30, MinimumLength = 1)] string Code, string? Status, string? SiteId);
public sealed record StatusRequest([Required] string Status);

/// <summary>
/// Company locations. Everyone with a product role may read the active ones (task and permit forms need them); only an Admin with
/// site.manage may change them. Codes are unique (case-insensitive); area codes are unique across the company, as the page always required.
/// </summary>
[ApiController]
[Route("api/sites")]
[AutoValidateAntiforgeryToken]
public sealed class SitesController(SafePermitDbContext db, OrganizationProvider organizations, AccessContext access, AuditWriter audit) : ControllerBase
{
    private static readonly string[] Statuses = ["ACTIVE", "INACTIVE"];

    [HttpGet]
    [Authorize(Policy = Policies.AnyRole)]
    public async Task<IActionResult> List([FromQuery] bool includeInactive = false, CancellationToken cancel = default)
    {
        var organization = await organizations.FindAsync(cancel);
        if (organization is null) return Ok(Array.Empty<SiteView>());
        var admin = includeInactive && await IsSiteAdminAsync(cancel);
        var sites = await db.Sites.AsNoTracking().Where(s => s.OrganizationId == organization.Id && (admin || s.Status == "ACTIVE")).OrderBy(s => s.Name).ToListAsync(cancel);
        var ids = sites.Select(s => s.Id).ToList();
        var areas = await db.WorkAreas.AsNoTracking().Where(a => ids.Contains(a.SiteId) && (admin || a.Status == "ACTIVE")).OrderBy(a => a.Name).ToListAsync(cancel);
        return Ok(sites.Select(s => ToView(s, areas.Where(a => a.SiteId == s.Id))));
    }

    [HttpPost]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> Create([FromBody] SiteRequest request, CancellationToken cancel)
    {
        var invalid = Validate(request.Status, out var status);
        if (!ModelState.IsValid || invalid is not null) return BadRequest(invalid ?? new ErrorResponse("INVALID_REQUEST", "A site name (2 or more characters) and a code are required."));
        var organization = await organizations.GetOrCreateAsync(cancel);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Sites.AnyAsync(s => s.OrganizationId == organization.Id && s.Code == code, cancel)) return Conflict(new ErrorResponse("SITE_CODE_IN_USE", "This site code already exists."));
        var site = new Site { OrganizationId = organization.Id, Name = request.Name.Trim(), Code = code, Description = Clean(request.Description), Status = status };
        db.Sites.Add(site);
        audit.Add("SITE_CREATED", ActorId, "site", site.Id);
        await db.SaveChangesAsync(cancel);
        return Created($"/api/sites/{site.Id}", ToView(site, []));
    }

    [HttpPut("{id}")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> Update(string id, [FromBody] SiteRequest request, CancellationToken cancel)
    {
        var invalid = Validate(request.Status, out var status);
        if (!ModelState.IsValid || invalid is not null) return BadRequest(invalid ?? new ErrorResponse("INVALID_REQUEST", "A site name (2 or more characters) and a code are required."));
        var site = await db.Sites.SingleOrDefaultAsync(s => s.Id == id, cancel);
        if (site is null) return NotFound(new ErrorResponse("SITE_NOT_FOUND", "No such site."));
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Sites.AnyAsync(s => s.OrganizationId == site.OrganizationId && s.Code == code && s.Id != id, cancel)) return Conflict(new ErrorResponse("SITE_CODE_IN_USE", "This site code already exists."));
        site.Name = request.Name.Trim(); site.Code = code; site.Description = Clean(request.Description); site.Status = status; site.UpdatedAt = DateTime.UtcNow;
        audit.Add("SITE_UPDATED", ActorId, "site", id);
        return await SaveAsync(async () => Ok(await ViewAsync(site, cancel)), cancel);
    }

    [HttpPut("{id}/status")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> SetStatus(string id, [FromBody] StatusRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || !Statuses.Contains(request.Status)) return BadRequest(new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE or INACTIVE."));
        var site = await db.Sites.SingleOrDefaultAsync(s => s.Id == id, cancel);
        if (site is null) return NotFound(new ErrorResponse("SITE_NOT_FOUND", "No such site."));
        site.Status = request.Status; site.UpdatedAt = DateTime.UtcNow;
        audit.Add("SITE_STATUS_CHANGED", ActorId, "site", id, $"{{\"status\":\"{request.Status}\"}}");
        return await SaveAsync(async () => Ok(await ViewAsync(site, cancel)), cancel);
    }

    [HttpPost("{siteId}/areas")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> CreateArea(string siteId, [FromBody] AreaRequest request, CancellationToken cancel)
    {
        var invalid = Validate(request.Status, out var status);
        if (!ModelState.IsValid || invalid is not null) return BadRequest(invalid ?? new ErrorResponse("INVALID_REQUEST", "An area name (2 or more characters) and a code are required."));
        var site = await db.Sites.SingleOrDefaultAsync(s => s.Id == siteId, cancel);
        if (site is null) return NotFound(new ErrorResponse("SITE_NOT_FOUND", "No such site."));
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.WorkAreas.AnyAsync(a => a.OrganizationId == site.OrganizationId && a.Code == code, cancel)) return Conflict(new ErrorResponse("AREA_CODE_IN_USE", "This area code already exists."));
        var area = new WorkArea { OrganizationId = site.OrganizationId, SiteId = site.Id, Name = request.Name.Trim(), Code = code, Status = status };
        db.WorkAreas.Add(area);
        audit.Add("AREA_CREATED", ActorId, "area", area.Id);
        await db.SaveChangesAsync(cancel);
        return Created($"/api/areas/{area.Id}", new AreaView(area.Id, area.Name, area.Code, area.Status));
    }

    [HttpPut("/api/areas/{id}")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> UpdateArea(string id, [FromBody] AreaRequest request, CancellationToken cancel)
    {
        var invalid = Validate(request.Status, out var status);
        if (!ModelState.IsValid || invalid is not null) return BadRequest(invalid ?? new ErrorResponse("INVALID_REQUEST", "An area name (2 or more characters) and a code are required."));
        var area = await db.WorkAreas.SingleOrDefaultAsync(a => a.Id == id, cancel);
        if (area is null) return NotFound(new ErrorResponse("AREA_NOT_FOUND", "No such area."));
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.WorkAreas.AnyAsync(a => a.OrganizationId == area.OrganizationId && a.Code == code && a.Id != id, cancel)) return Conflict(new ErrorResponse("AREA_CODE_IN_USE", "This area code already exists."));
        if (!string.IsNullOrWhiteSpace(request.SiteId) && request.SiteId != area.SiteId)
        {
            if (!await db.Sites.AnyAsync(s => s.Id == request.SiteId && s.OrganizationId == area.OrganizationId, cancel)) return NotFound(new ErrorResponse("SITE_NOT_FOUND", "No such site."));
            area.SiteId = request.SiteId;
        }
        area.Name = request.Name.Trim(); area.Code = code; area.Status = status; area.UpdatedAt = DateTime.UtcNow;
        audit.Add("AREA_UPDATED", ActorId, "area", id);
        return await SaveAsync(() => Task.FromResult<IActionResult>(Ok(new AreaView(area.Id, area.Name, area.Code, area.Status))), cancel);
    }

    [HttpPut("/api/areas/{id}/status")]
    [Authorize(Policy = Policies.SiteAdmin)]
    public async Task<IActionResult> SetAreaStatus(string id, [FromBody] StatusRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || !Statuses.Contains(request.Status)) return BadRequest(new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE or INACTIVE."));
        var area = await db.WorkAreas.SingleOrDefaultAsync(a => a.Id == id, cancel);
        if (area is null) return NotFound(new ErrorResponse("AREA_NOT_FOUND", "No such area."));
        area.Status = request.Status; area.UpdatedAt = DateTime.UtcNow;
        audit.Add("AREA_STATUS_CHANGED", ActorId, "area", id, $"{{\"status\":\"{request.Status}\"}}");
        return await SaveAsync(() => Task.FromResult<IActionResult>(Ok(new AreaView(area.Id, area.Name, area.Code, area.Status))), cancel);
    }

    private string? ActorId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;

    private async Task<bool> IsSiteAdminAsync(CancellationToken cancel) =>
        await access.CheckAsync(User, [RoleKeys.Admin, RoleKeys.SystemAdmin], true, false, PermissionKeys.SiteManage, cancel) == AccessProblem.None;

    private static ErrorResponse? Validate(string? requested, out string status)
    {
        status = (requested ?? "ACTIVE").ToUpperInvariant();
        return Statuses.Contains(status) ? null : new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE or INACTIVE.");
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<IActionResult> SaveAsync(Func<Task<IActionResult>> ok, CancellationToken cancel)
    {
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateConcurrencyException) { return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "Someone else changed this record. Reload and try again.")); }
        return await ok();
    }

    private async Task<SiteView> ViewAsync(Site site, CancellationToken cancel) =>
        ToView(site, await db.WorkAreas.AsNoTracking().Where(a => a.SiteId == site.Id).OrderBy(a => a.Name).ToListAsync(cancel));

    private static SiteView ToView(Site site, IEnumerable<WorkArea> areas) =>
        new(site.Id, site.Name, site.Code, site.Status, site.Description, site.CreatedAt, [.. areas.Select(a => new AreaView(a.Id, a.Name, a.Code, a.Status))]);
}
