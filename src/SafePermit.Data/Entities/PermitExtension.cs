namespace SafePermit.Data.Entities;

/// <summary>Requests to extend a permit past its planned end, and the decision.</summary>
public class PermitExtension
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DecidedAt { get; set; }
    public string? DecidedById { get; set; }
    public string? DecisionComment { get; set; }
    public string PermitId { get; set; } = string.Empty;
    public DateTime PreviousEndAt { get; set; }
    public string Reason { get; set; } = string.Empty;
    public string RequestedById { get; set; } = string.Empty;
    public DateTime RequestedEndAt { get; set; }
    public string Status { get; set; } = "PENDING";
    public Permit Permit { get; set; } = null!;
    public User? DecidedBy { get; set; }
    public User RequestedBy { get; set; } = null!;
}
