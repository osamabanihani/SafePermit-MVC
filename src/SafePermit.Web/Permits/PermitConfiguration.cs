using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Permits;

/// <summary>Status values stored in permits.status (the exact names shown to people are in docs/database).</summary>
public static class PermitStatus
{
    public const string Draft = "DRAFT";
    public const string PendingSupervisor = "PENDING_SUPERVISOR_REVIEW";
    public const string PendingSafety = "PENDING_SAFETY_REVIEW";
    public const string PendingAdmin = "PENDING_ADMIN_APPROVAL";
    public const string Approved = "APPROVED";
    public const string Active = "ACTIVE";
    public const string Returned = "RETURNED_FOR_CORRECTION";
    public const string Rejected = "REJECTED";
    public const string Stopped = "STOPPED";
    public const string Expired = "EXPIRED";
    public const string Closed = "CLOSED";
    public const string Cancelled = "CANCELLED";

    /// <summary>A worker may hold only one of these per task; finished ones free the task for a new permit.</summary>
    public static readonly string[] Finished = [Rejected, Cancelled, Expired];
    /// <summary>The ordered review chain. Each stage is decided by exactly one product role.</summary>
    public static readonly (string Status, int Step, string RoleKey, string Name, string Next)[] Chain =
    [
        (PendingSupervisor, 1, RoleKeys.Supervisor, "Supervisor review", PendingSafety),
        (PendingSafety, 2, RoleKeys.SafetyOfficer, "Safety review", PendingAdmin),
        (PendingAdmin, 3, RoleKeys.Admin, "Admin approval", Approved),
    ];
}

public sealed record ChecklistItemDefinition(string Code, string Prompt, bool Required);

/// <summary>
/// The configuration a permit needs (default risk matrix, the three approval steps, the ten-item checklist of the wizard). It is reference data,
/// created the first time a permit of a type is made and never overwritten afterwards, so an administrator can still tune it in the database.
/// </summary>
public sealed class PermitConfiguration(SafePermitDbContext db)
{
    /// <summary>The ten checklist items of the worker wizard, in order. Items 7 and 9 are not mandatory.</summary>
    public static readonly IReadOnlyList<ChecklistItemDefinition> Checklist =
    [
        new("ppe", "Required PPE is available and suitable", true),
        new("isolation", "Energy sources are isolated where required", true),
        new("loto", "LOTO requirements are confirmed", true),
        new("barricade", "Work area is barricaded and identified", true),
        new("tools", "Tools and equipment are fit for use", true),
        new("access", "Safe access and escape routes are available", true),
        new("lighting", "Lighting is adequate for the work", false),
        new("emergency", "Emergency arrangements are understood", true),
        new("housekeeping", "Housekeeping is acceptable", false),
        new("toolbox", "Toolbox talk will be completed before work", true),
    ];

    // The first permits of a company create its default configuration. Parallel first requests must not create it twice, so creation is serialized
    // in this process and, for another instance, the unique indexes make the loser re-read what the winner wrote.
    private static readonly SemaphoreSlim Gate = new(1, 1);

    public sealed record Ready(RiskMatrix Matrix, IReadOnlyList<RiskMatrixBand> Bands, ChecklistTemplate Template, IReadOnlyList<ChecklistTemplateItem> Items);

    /// <summary>The company's default 5x5 matrix (created with its four bands on first use).</summary>
    public async Task<RiskMatrix> EnsureMatrixAsync(string organizationId, CancellationToken cancel = default)
    {
        var matrix = await db.RiskMatrices.FirstOrDefaultAsync(m => m.OrganizationId == organizationId && m.IsDefault, cancel);
        if (matrix is not null) return matrix;
        await Gate.WaitAsync(cancel);
        try { return await CreateMatrixAsync(organizationId, cancel); }
        finally { Gate.Release(); }
    }

    private async Task<RiskMatrix> CreateMatrixAsync(string organizationId, CancellationToken cancel)
    {
        var matrix = await db.RiskMatrices.FirstOrDefaultAsync(m => m.OrganizationId == organizationId && m.IsDefault, cancel);
        if (matrix is not null) return matrix;
        matrix = new RiskMatrix { OrganizationId = organizationId, Name = "Default 5x5", IsDefault = true, LikelihoodLevels = 5, SeverityLevels = 5, MaxAcceptableResidual = 9 };
        db.RiskMatrices.Add(matrix);
        foreach (var (level, min, max) in new[] { ("LOW", 1, 4), ("MEDIUM", 5, 9), ("HIGH", 10, 16), ("CRITICAL", 17, 25) })
            db.RiskMatrixBands.Add(new RiskMatrixBand { MatrixId = matrix.Id, Level = level, MinScore = min, MaxScore = max });
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateException)
        {
            db.ChangeTracker.Clear(); // another instance created it first
            return await db.RiskMatrices.FirstAsync(m => m.OrganizationId == organizationId && m.IsDefault, cancel);
        }
        return matrix;
    }

    public async Task<Ready> EnsureAsync(string organizationId, string permitTypeId, CancellationToken cancel = default)
    {
        await Gate.WaitAsync(cancel);
        try
        {
            try { return await EnsureCoreAsync(organizationId, permitTypeId, cancel); }
            catch (DbUpdateException)
            {
                // Another instance created the same rows first (unique indexes): start again from what it wrote.
                db.ChangeTracker.Clear();
                return await EnsureCoreAsync(organizationId, permitTypeId, cancel);
            }
        }
        finally { Gate.Release(); }
    }

    private async Task<Ready> EnsureCoreAsync(string organizationId, string permitTypeId, CancellationToken cancel)
    {
        var matrix = await db.RiskMatrices.FirstOrDefaultAsync(m => m.OrganizationId == organizationId && m.IsDefault, cancel);
        if (matrix is null)
        {
            matrix = new RiskMatrix { OrganizationId = organizationId, Name = "Default 5x5", IsDefault = true, LikelihoodLevels = 5, SeverityLevels = 5, MaxAcceptableResidual = 9 };
            db.RiskMatrices.Add(matrix);
            foreach (var (level, min, max) in new[] { ("LOW", 1, 4), ("MEDIUM", 5, 9), ("HIGH", 10, 16), ("CRITICAL", 17, 25) })
                db.RiskMatrixBands.Add(new RiskMatrixBand { MatrixId = matrix.Id, Level = level, MinScore = min, MaxScore = max });
            await db.SaveChangesAsync(cancel);
        }
        var bands = await db.RiskMatrixBands.AsNoTracking().Where(b => b.MatrixId == matrix.Id).ToListAsync(cancel);

        if (!await db.PermitTypeApprovalSteps.AnyAsync(s => s.PermitTypeId == permitTypeId, cancel))
        {
            var roles = await db.Roles.Where(r => r.Key == RoleKeys.Supervisor || r.Key == RoleKeys.SafetyOfficer || r.Key == RoleKeys.Admin).ToDictionaryAsync(r => r.Key, cancel);
            foreach (var (_, step, roleKey, name, _) in PermitStatus.Chain)
                db.PermitTypeApprovalSteps.Add(new PermitTypeApprovalStep { PermitTypeId = permitTypeId, StepOrder = step, Name = name, RequiredRoleId = roles[roleKey].Id });
            await db.SaveChangesAsync(cancel);
        }

        var template = await db.ChecklistTemplates.Where(t => t.PermitTypeId == permitTypeId && t.IsActive).OrderByDescending(t => t.Version).FirstOrDefaultAsync(cancel);
        if (template is null)
        {
            template = new ChecklistTemplate { OrganizationId = organizationId, PermitTypeId = permitTypeId, Name = "Standard safety checklist", Version = 1, IsActive = true, PublishedAt = DateTime.UtcNow };
            db.ChecklistTemplates.Add(template);
            for (var i = 0; i < Checklist.Count; i++)
                db.ChecklistTemplateItems.Add(new ChecklistTemplateItem
                {
                    TemplateId = template.Id, Code = Checklist[i].Code, Prompt = Checklist[i].Prompt, IsRequired = Checklist[i].Required, ResponseType = "YES_NO_NA", AllowNotApplicable = true, SortOrder = i + 1,
                });
            await db.SaveChangesAsync(cancel);
        }
        var items = await db.ChecklistTemplateItems.AsNoTracking().Where(i => i.TemplateId == template.Id).OrderBy(i => i.SortOrder).ToListAsync(cancel);
        return new Ready(matrix, bands, template, items);
    }

    public static string LevelOf(IReadOnlyList<RiskMatrixBand> bands, int score) =>
        bands.FirstOrDefault(b => score >= b.MinScore && score <= b.MaxScore)?.Level ?? "CRITICAL";
}
