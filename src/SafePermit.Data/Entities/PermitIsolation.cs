namespace SafePermit.Data.Entities;

/// <summary>Isolation (lock-out / tag-out) records for a permit and their verification.</summary>
public class PermitIsolation
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string EnergyAndControlDetails { get; set; } = string.Empty;
    public string? LocationReference { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string Status { get; set; } = "PENDING";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? VerificationEvidence { get; set; }
    public DateTime? VerifiedAt { get; set; }
    public string? VerifiedById { get; set; }
    public string? VerifierId { get; set; }
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public User? VerifiedBy { get; set; }
    public User? Verifier { get; set; }
}
