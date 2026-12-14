namespace SafePermit.Data.Entities;

/// <summary>Numbered revisions of a permit with what changed and why.</summary>
public class PermitRevision
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? ApprovedAt { get; set; }
    public string? ApprovedById { get; set; }
    public string ChangedById { get; set; } = string.Empty;
    public string Changes { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string PermitId { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public int RevisionNumber { get; set; }
    public Permit Permit { get; set; } = null!;
    public User? ApprovedBy { get; set; }
    public User ChangedBy { get; set; } = null!;
}
