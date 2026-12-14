namespace SafePermit.Data.Entities;

/// <summary>Each review round of a permit, with a snapshot of what was submitted.</summary>
public class PermitReviewCycle
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? ClosedAt { get; set; }
    public string ConfigurationSnapshot { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int CycleNumber { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public int PermitVersion { get; set; }
    public string Reason { get; set; } = string.Empty;
    public DateTime StartedAt { get; set; } = DateTime.UtcNow;
    public string StartedById { get; set; } = string.Empty;
    public string SubmissionSnapshot { get; set; } = string.Empty;
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public User StartedBy { get; set; } = null!;
}
