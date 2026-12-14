namespace SafePermit.Data.Entities;

/// <summary>Checks a permit must clear (for example a gas test), with verification evidence.</summary>
public class PermitSafetyGate
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string RequiredEvidence { get; set; } = string.Empty;
    public string? ReviewerId { get; set; }
    public string Status { get; set; } = "PENDING";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? VerificationEvidence { get; set; }
    public DateTime? VerifiedAt { get; set; }
    public string? VerifiedById { get; set; }
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public User? Reviewer { get; set; }
    public User? VerifiedBy { get; set; }
}
