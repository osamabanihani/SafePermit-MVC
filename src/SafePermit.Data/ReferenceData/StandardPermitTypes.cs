using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;

namespace SafePermit.Data.ReferenceData;

/// <summary>
/// The six permit categories SafePermit has always shipped with. They are reference data, not sample records, and are only inserted when an
/// installer asks (`--seed-standard-permit-types`); an installation may instead define its own types in the Admin workspace.
/// </summary>
public static class StandardPermitTypes
{
    public sealed record Definition(string Name, string Code, string ControlLevel, int ValidityHours, string Description);

    public static readonly IReadOnlyList<Definition> All =
    [
        new("Electrical Work", "ELEC", "HIGH", 8, "Electrical installation, isolation, inspection, maintenance, and energized-system related work."),
        new("Hot Work", "HOT", "HIGH", 8, "Welding, cutting, grinding, brazing, and other work that can create heat, sparks, or ignition sources."),
        new("Work at Height", "WAH", "HIGH", 8, "Work performed where a fall could cause injury and fall-prevention controls are required."),
        new("Confined Space Entry", "CSE", "HIGH", 4, "Entry into tanks, vessels, pits, chambers, or other restricted spaces requiring enhanced controls."),
        new("Excavation", "EXC", "STANDARD", 12, "Excavation, trenching, digging, and ground-disturbance activities."),
        new("General Maintenance", "GEN", "STANDARD", 12, "General maintenance activities that do not fall under a more specific permit category."),
    ];

    /// <summary>Adds the types whose code is not present yet. Never changes an existing type.</summary>
    public static async Task<int> SeedAsync(SafePermitDbContext db, string organizationId, CancellationToken cancel = default)
    {
        var existing = await db.PermitTypes.Where(t => t.OrganizationId == organizationId).Select(t => t.Code).ToListAsync(cancel);
        var added = 0;
        foreach (var d in All)
        {
            if (existing.Contains(d.Code, StringComparer.OrdinalIgnoreCase)) continue;
            db.PermitTypes.Add(new PermitType
            {
                OrganizationId = organizationId, Name = d.Name, Code = d.Code, Description = d.Description, ControlLevel = d.ControlLevel,
                DefaultValidityHours = d.ValidityHours, MaxValidityHours = Math.Max(12, d.ValidityHours), IsActive = true,
            });
            added++;
        }
        await db.SaveChangesAsync(cancel);
        return added;
    }
}
