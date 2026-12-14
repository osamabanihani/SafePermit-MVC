namespace SafePermit.Data.Entities;

/// <summary>Times a permit was suspended, why, and when it resumed.</summary>
public class PermitSuspension
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string PermitId { get; set; } = string.Empty;
    public string PreviousStatus { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string? ResumeReason { get; set; }
    public string? ResumeRequestedById { get; set; }
    public DateTime? ResumedAt { get; set; }
    public string? ResumedById { get; set; }
    public DateTime SuspendedAt { get; set; } = DateTime.UtcNow;
    public string SuspendedById { get; set; } = string.Empty;
    public Permit Permit { get; set; } = null!;
    public User? ResumeRequestedBy { get; set; }
    public User? ResumedBy { get; set; }
    public User SuspendedBy { get; set; } = null!;
}
