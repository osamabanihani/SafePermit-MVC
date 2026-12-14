namespace SafePermit.Data.Entities;

/// <summary>Versioned safety checklists attached to a permit type.</summary>
public class ChecklistTemplate
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsActive { get; set; } = true;
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitTypeId { get; set; } = string.Empty;
    public DateTime? PublishedAt { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public PermitType PermitType { get; set; } = null!;
}
