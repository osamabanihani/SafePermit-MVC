using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record PermitTypeView(string Id, string Name, string Code, string Status, string ControlLevel, int ValidityHours, string SafetyReview,
    bool ChecklistRequired, bool RiskAssessmentRequired, string Description, DateTime CreatedAt, bool RequiresIsolation = false, bool RequiresGasTest = false, bool? RequiresPassport = null);
public sealed record PermitTypeRequest(
    [Required, StringLength(70, MinimumLength = 3)] string Name,
    [Required, StringLength(20, MinimumLength = 1)] string Code,
    string? Status,
    string? ControlLevel,
    int ValidityHours,
    [Required, StringLength(1000, MinimumLength = 10)] string Description,
    /// <summary>When true, a permit of this type cannot pass the Safety stage, final approval or activation without a verified LOTO isolation, whatever the worker answered on the checklist. Omitted = unchanged.</summary>
    bool? RequiresIsolation = null,
    /// <summary>When true, a permit of this type cannot pass the Safety stage without a verified safety gate (a written gas-test record). No limits or instruments are defined. Omitted = unchanged.</summary>
    bool? RequiresGasTest = null,
    /// <summary>When true, a permit of this type cannot pass the Safety stage, final approval or activation without the worker's own verified safety passport, valid through the planned end. Omitted = unchanged. Refused while the feature is off.</summary>
    bool? RequiresPassport = null);

/// <summary>
/// Work categories (electrical, hot work, ...). Everyone with a product role reads the active ones; only an Admin with settings.manage
/// changes them. Every type always needs a safety review, a checklist and a risk assessment (fixed rules, shown as such), so those are not stored.
/// </summary>
[ApiController]
[Route("api/permit-types")]
[AutoValidateAntiforgeryToken]
public sealed class PermitTypesController(SafePermitDbContext db, OrganizationProvider organizations, AccessContext access, AuditWriter audit, Permits.PassportRequirements passports) : ControllerBase
{
    private static readonly int[] Validities = [4, 8, 12, 24];
    private static readonly string[] Levels = ["STANDARD", "HIGH"];
    private static readonly string[] Statuses = ["ACTIVE", "INACTIVE"];

    [HttpGet]
    [Authorize(Policy = Policies.AnyRole)]
    public async Task<IActionResult> List([FromQuery] bool includeInactive = false, CancellationToken cancel = default)
    {
        var organization = await organizations.FindAsync(cancel);
        if (organization is null) return Ok(Array.Empty<PermitTypeView>());
        var admin = includeInactive && await access.CheckAsync(User, [RoleKeys.Admin, RoleKeys.SystemAdmin], true, false, PermissionKeys.SettingsManage, cancel) == AccessProblem.None;
        var rows = await db.PermitTypes.AsNoTracking().Where(t => t.OrganizationId == organization.Id && (admin || t.IsActive)).OrderBy(t => t.Name).ToListAsync(cancel);
        var required = await RequiredPassportsAsync(cancel);
        return Ok(rows.Select(t => ToView(t, required?.Contains(t.Id))));
    }

    [HttpPost]
    [Authorize(Policy = Policies.SettingsAdmin)]
    public async Task<IActionResult> Create([FromBody] PermitTypeRequest request, CancellationToken cancel)
    {
        var problem = Validate(request, out var status, out var level);
        if (problem is not null) return BadRequest(problem);
        if (await PassportProblemAsync(request, cancel) is { } refused) return refused;
        var organization = await organizations.GetOrCreateAsync(cancel);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.PermitTypes.AnyAsync(t => t.OrganizationId == organization.Id && t.Code == code, cancel)) return Conflict(new ErrorResponse("PERMIT_TYPE_CODE_IN_USE", "This permit type code already exists."));
        var type = new PermitType { OrganizationId = organization.Id };
        Apply(type, request, code, status, level);
        db.PermitTypes.Add(type);
        audit.Add("PERMIT_TYPE_CREATED", ActorId, "permit_type", type.Id);
        await SetPassportAsync(type.Id, request.RequiresPassport, cancel);
        await db.SaveChangesAsync(cancel);
        return Created($"/api/permit-types/{type.Id}", await ViewAsync(type, cancel));
    }

    [HttpPut("{id}")]
    [Authorize(Policy = Policies.SettingsAdmin)]
    public async Task<IActionResult> Update(string id, [FromBody] PermitTypeRequest request, CancellationToken cancel)
    {
        var problem = Validate(request, out var status, out var level);
        if (problem is not null) return BadRequest(problem);
        if (await PassportProblemAsync(request, cancel) is { } refused) return refused;
        var type = await db.PermitTypes.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (type is null) return NotFound(new ErrorResponse("PERMIT_TYPE_NOT_FOUND", "No such permit type."));
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.PermitTypes.AnyAsync(t => t.OrganizationId == type.OrganizationId && t.Code == code && t.Id != id, cancel)) return Conflict(new ErrorResponse("PERMIT_TYPE_CODE_IN_USE", "This permit type code already exists."));
        var isolationBefore = type.RequiresIsolation; var gasBefore = type.RequiresGasTest;
        Apply(type, request, code, status, level);
        audit.Add("PERMIT_TYPE_UPDATED", ActorId, "permit_type", id, type.RequiresIsolation != isolationBefore ? $"{{\"requiresIsolation\":{(type.RequiresIsolation ? "true" : "false")},\"was\":{(isolationBefore ? "true" : "false")}}}" : type.RequiresGasTest != gasBefore ? $"{{\"requiresGasTest\":{(type.RequiresGasTest ? "true" : "false")},\"was\":{(gasBefore ? "true" : "false")}}}" : null);
        await SetPassportAsync(id, request.RequiresPassport, cancel);
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(type, cancel));
    }

    [HttpPut("{id}/status")]
    [Authorize(Policy = Policies.SettingsAdmin)]
    public async Task<IActionResult> SetStatus(string id, [FromBody] StatusRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || !Statuses.Contains(request.Status)) return BadRequest(new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE or INACTIVE."));
        var type = await db.PermitTypes.SingleOrDefaultAsync(t => t.Id == id, cancel);
        if (type is null) return NotFound(new ErrorResponse("PERMIT_TYPE_NOT_FOUND", "No such permit type."));
        type.IsActive = request.Status == "ACTIVE";
        type.UpdatedAt = DateTime.UtcNow;
        audit.Add("PERMIT_TYPE_STATUS_CHANGED", ActorId, "permit_type", id, $"{{\"status\":\"{request.Status}\"}}");
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(type, cancel));
    }

    /// <summary>The types that need a safety passport, or null while the feature is off or not installed (the page then shows no such option).</summary>
    private async Task<HashSet<string>?> RequiredPassportsAsync(CancellationToken cancel) =>
        passports.Enabled && await passports.InstalledAsync(cancel) ? [.. await db.PermitTypePassportRequirements.AsNoTracking().Select(r => r.PermitTypeId).ToListAsync(cancel)] : null;

    private async Task<PermitTypeView> ViewAsync(PermitType type, CancellationToken cancel) => ToView(type, (await RequiredPassportsAsync(cancel))?.Contains(type.Id));

    private async Task<IActionResult?> PassportProblemAsync(PermitTypeRequest request, CancellationToken cancel) =>
        request.RequiresPassport is null || (passports.Enabled && await passports.InstalledAsync(cancel)) ? null
            : Conflict(new ErrorResponse("PASSPORT_REQUIREMENT_UNAVAILABLE", "Requiring a safety passport for a work type is not switched on for this installation."));

    private async Task SetPassportAsync(string typeId, bool? required, CancellationToken cancel)
    {
        if (required is not { } wanted) return;
        var row = await db.PermitTypePassportRequirements.SingleOrDefaultAsync(r => r.PermitTypeId == typeId, cancel);
        if (wanted == row is not null) return;
        if (row is null) db.PermitTypePassportRequirements.Add(new PermitTypePassportRequirement { PermitTypeId = typeId });
        else db.PermitTypePassportRequirements.Remove(row);
        audit.Add("PERMIT_TYPE_PASSPORT_REQUIREMENT_CHANGED", ActorId, "permit_type", typeId, $"{{\"requiresPassport\":{(wanted ? "true" : "false")},\"was\":{(wanted ? "false" : "true")}}}");
    }

    private string? ActorId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;

    private ErrorResponse? Validate(PermitTypeRequest request, out string status, out string level)
    {
        status = (request.Status ?? "ACTIVE").ToUpperInvariant();
        level = (request.ControlLevel ?? "STANDARD").ToUpperInvariant();
        if (!ModelState.IsValid) return new ErrorResponse("INVALID_REQUEST", "A name (3 or more characters), a code and a description (10 or more characters) are required.");
        if (!Statuses.Contains(status)) return new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE or INACTIVE.");
        if (!Levels.Contains(level)) return new ErrorResponse("INVALID_CONTROL_LEVEL", "Control level must be STANDARD or HIGH.");
        if (!Validities.Contains(request.ValidityHours)) return new ErrorResponse("INVALID_VALIDITY", "Default validity must be 4, 8, 12 or 24 hours.");
        return null;
    }

    private static void Apply(PermitType type, PermitTypeRequest request, string code, string status, string level)
    {
        type.Name = request.Name.Trim();
        type.Code = code;
        type.Description = request.Description.Trim();
        type.ControlLevel = level;
        type.IsActive = status == "ACTIVE";
        type.DefaultValidityHours = request.ValidityHours;
        // The maximum is never below the default and keeps the schema's usual floor of 12 hours.
        type.MaxValidityHours = Math.Max(12, request.ValidityHours);
        if (request.RequiresIsolation is { } isolation) type.RequiresIsolation = isolation;
        if (request.RequiresGasTest is { } gas) type.RequiresGasTest = gas;
        type.UpdatedAt = DateTime.UtcNow;
    }

    internal static PermitTypeView ToView(PermitType t, bool? requiresPassport) =>
        new(t.Id, t.Name, t.Code, t.IsActive ? "ACTIVE" : "INACTIVE", t.ControlLevel, t.DefaultValidityHours, "Required", true, true, t.Description ?? "", t.CreatedAt, t.RequiresIsolation, t.RequiresGasTest, requiresPassport);
}
