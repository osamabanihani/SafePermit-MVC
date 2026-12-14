namespace SafePermit.Data.Entities;

/// <summary>Risk observations recorded for a zone.</summary>
public class ZoneRiskObservation
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? Controls { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int Likelihood { get; set; }
    public string? LocationReference { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string RecordedById { get; set; } = string.Empty;
    public int Severity { get; set; }
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "OPEN";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public string? ZoneId { get; set; }
    public Organization Organization { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User RecordedBy { get; set; } = null!;
    public Zone? Zone { get; set; }
}
