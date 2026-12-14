namespace SafePermit.Data.Entities;

/// <summary>Two permits planned in the same area at overlapping times, and their review.</summary>
public class SimopsConflict
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string DetectionBasis { get; set; } = string.Empty;
    public string? LocationReference { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitAId { get; set; } = string.Empty;
    public string PermitBId { get; set; } = string.Empty;
    public string? ReportedById { get; set; }
    public string? ResolutionEvidence { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewedById { get; set; }
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "OPEN";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public string? WorkAreaId { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit PermitA { get; set; } = null!;
    public Permit PermitB { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User? ReportedBy { get; set; }
    public User? ReviewedBy { get; set; }
    public WorkArea? WorkArea { get; set; }
}
