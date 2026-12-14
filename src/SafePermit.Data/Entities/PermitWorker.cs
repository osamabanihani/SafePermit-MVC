namespace SafePermit.Data.Entities;

/// <summary>Workers named on a permit, with briefing acknowledgement and attendance. briefing_review_cycle records which review cycle the briefing belongs to (a composite link to permit_review_cycles, not drawn as a single-column key).</summary>
public class PermitWorker
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string AssignedRole { get; set; } = "WORKER";
    public string AttendanceStatus { get; set; } = "EXPECTED";
    public bool BriefingAcknowledged { get; set; } = false;
    public DateTime? BriefingAcknowledgedAt { get; set; }
    public int? BriefingReviewCycle { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string PermitId { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string WorkerId { get; set; } = string.Empty;
    public Permit Permit { get; set; } = null!;
    public User Worker { get; set; } = null!;
}
