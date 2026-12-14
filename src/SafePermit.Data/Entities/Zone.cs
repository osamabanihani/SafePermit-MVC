namespace SafePermit.Data.Entities;

/// <summary>Named zones inside a site.</summary>
public class Zone
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Code { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? Description { get; set; }
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "ACTIVE";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Organization Organization { get; set; } = null!;
    public Site Site { get; set; } = null!;
}
