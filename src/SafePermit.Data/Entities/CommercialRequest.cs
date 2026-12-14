namespace SafePermit.Data.Entities;

/// <summary>A public demo request or a company quotation/renewal request. No account, agreement or permit access is created by it.</summary>
public class CommercialRequest
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Kind { get; set; } = string.Empty;
    public string? OwnerKey { get; set; }
    public string CompanyName { get; set; } = string.Empty;
    public string? ContactName { get; set; }
    public string Email { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string? Address { get; set; }
    public string? Needs { get; set; }
    public int? Sites { get; set; }
    public int? People { get; set; }
    public bool? Consent { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
