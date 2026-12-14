namespace SafePermit.Data.Entities;

/// <summary>Descriptive risk indicators an analyst records for a site.</summary>
public class RiskIndicator
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string AnalystId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Interpretation { get; set; } = string.Empty;
    public string? LocationReference { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "OPEN";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User Analyst { get; set; } = null!;
}
