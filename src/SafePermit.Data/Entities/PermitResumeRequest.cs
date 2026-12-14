namespace SafePermit.Data.Entities;

/// <summary>A request to resume a suspended permit and the decision with its evidence.</summary>
public class PermitResumeRequest
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DecidedAt { get; set; }
    public string? DecidedById { get; set; }
    public string? DecisionEvidence { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public DateTime RequestedAt { get; set; } = DateTime.UtcNow;
    public string RequestedById { get; set; } = string.Empty;
    public int? ReviewedPermitVersion { get; set; }
    public string Status { get; set; } = "PENDING";
    public string SuspensionId { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public PermitSuspension Suspension { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public User? DecidedBy { get; set; }
    public User RequestedBy { get; set; } = null!;
}
