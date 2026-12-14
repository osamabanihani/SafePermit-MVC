namespace SafePermit.Data.Entities;

/// <summary>The hazard library with typical controls.</summary>
public class Hazard
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string CategoryId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? TypicalControls { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public HazardCategory Category { get; set; } = null!;
    public Organization Organization { get; set; } = null!;
}
