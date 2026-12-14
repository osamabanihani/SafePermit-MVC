namespace SafePermit.Data.Entities;

/// <summary>The single company that owns this installation: legal name, address, time zone.</summary>
public class Organization
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? AddressLine1 { get; set; }
    public string? AddressLine2 { get; set; }
    public string? City { get; set; }
    public string? CountryCode { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string DisplayName { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? Industry { get; set; }
    public string LegalName { get; set; } = string.Empty;
    public string? LogoUrl { get; set; }
    public string? Phone { get; set; }
    public string? PostalCode { get; set; }
    public string? Region { get; set; }
    public string Slug { get; set; } = string.Empty;
    public string Status { get; set; } = "ACTIVE";
    public string Timezone { get; set; } = "UTC";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
