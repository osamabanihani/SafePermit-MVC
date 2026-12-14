namespace SafePermit.Data.Entities;

/// <summary>Stop-work reports against a permit, with the conditions needed to resume.</summary>
public class StopWorkCase
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? ClosedAt { get; set; }
    public string? ClosedById { get; set; }
    public string? ClosureEvidence { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? LocationReference { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string ReportedById { get; set; } = string.Empty;
    public string? ResumptionConditions { get; set; }
    public string? ReviewerId { get; set; }
    public string Status { get; set; } = "OPEN";
    public string? SuspensionId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string UnsafeCondition { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public PermitSuspension? Suspension { get; set; }
    public Permit Permit { get; set; } = null!;
    public User? ClosedBy { get; set; }
    public User ReportedBy { get; set; } = null!;
    public User? Reviewer { get; set; }
}
