namespace SafePermit.Data.Entities;

/// <summary>Who did what to which record, with before and after values.</summary>
public class AuditLog
{
    public long Id { get; set; }
    public string Action { get; set; } = string.Empty;
    public string? ActorUserId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string EntityId { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string? IpAddress { get; set; }
    public string? NewValues { get; set; }
    public string? OrganizationId { get; set; }
    public string? PreviousValues { get; set; }
    public string? RequestId { get; set; }
    public string? UserAgent { get; set; }
    public Organization? Organization { get; set; }
    public User? ActorUser { get; set; }
}
