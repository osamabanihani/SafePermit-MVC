namespace SafePermit.Data.Entities;

/// <summary>Physical sites of the company, with code, address, coordinates and status.</summary>
public class Site
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? Address { get; set; }
    public string Code { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? Description { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public byte[] RowVersion { get; set; } = [];
    public string Status { get; set; } = "ACTIVE";
    public string? Timezone { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Organization Organization { get; set; } = null!;
}
