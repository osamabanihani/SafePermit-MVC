namespace SafePermit.Data.Entities;

/// <summary>External contractor companies with approval, certification and insurance details.</summary>
public class Contractor
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateOnly? ApprovalExpiresAt { get; set; }
    public string ApprovalStatus { get; set; } = "PENDING";
    public DateTime? ApprovedAt { get; set; }
    public string? ApprovedById { get; set; }
    public DateOnly? CertificationExpiresAt { get; set; }
    public string CertificationStatus { get; set; } = "NOT_PROVIDED";
    public string CompanyName { get; set; } = string.Empty;
    public string ContactName { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
    public string Email { get; set; } = string.Empty;
    public decimal? InsuranceCoverageAmount { get; set; }
    public DateOnly? InsuranceExpiresAt { get; set; }
    public string? InsurancePolicyNumber { get; set; }
    public string? InsuranceProvider { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string? Phone { get; set; }
    public string RegistrationNumber { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Organization Organization { get; set; } = null!;
    public User? ApprovedBy { get; set; }
}
