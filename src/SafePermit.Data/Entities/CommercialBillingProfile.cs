namespace SafePermit.Data.Entities;

/// <summary>The latest billing details a company Admin saved (legal name, billing email, address). One row per billing key (the Admin account); it is copied into quotation and renewal requests and grants no operational access.</summary>
public class CommercialBillingProfile
{
    public string OwnerKey { get; set; } = string.Empty;
    public string LegalName { get; set; } = string.Empty;
    public string BillingEmail { get; set; } = string.Empty;
    public string? Address { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
