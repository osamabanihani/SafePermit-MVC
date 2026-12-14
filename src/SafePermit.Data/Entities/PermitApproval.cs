namespace SafePermit.Data.Entities;

/// <summary>One approval step of a review cycle: who must decide and what they decided.</summary>
public class PermitApproval
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? AssignedReviewerId { get; set; }
    public string? Comments { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DecidedAt { get; set; }
    public string? DecidedById { get; set; }
    public string Decision { get; set; } = "PENDING";
    public string PermitId { get; set; } = string.Empty;
    public string? RejectionReason { get; set; }
    public string RequiredRoleId { get; set; } = string.Empty;
    public int ReviewCycle { get; set; }
    public string? ReviewCycleRecordId { get; set; }
    public int? ReviewedPermitVersion { get; set; }
    public string StepName { get; set; } = string.Empty;
    public int StepOrder { get; set; }
    public PermitReviewCycle? ReviewCycleRecord { get; set; }
    public Permit Permit { get; set; } = null!;
    public Role RequiredRole { get; set; } = null!;
    public User? AssignedReviewer { get; set; }
    public User? DecidedBy { get; set; }
}
