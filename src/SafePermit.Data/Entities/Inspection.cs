namespace SafePermit.Data.Entities;

/// <summary>Scheduled and completed inspections of a site or work area.</summary>
public class Inspection
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? CompletedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? InspectedAt { get; set; }
    public string InspectionType { get; set; } = string.Empty;
    public string InspectorId { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? PermitId { get; set; }
    public DateTime? ScheduledFor { get; set; }
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "SCHEDULED";
    public string? Summary { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? WorkAreaId { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit? Permit { get; set; }
    public Site Site { get; set; } = null!;
    public User Inspector { get; set; } = null!;
    public WorkArea? WorkArea { get; set; }
}
