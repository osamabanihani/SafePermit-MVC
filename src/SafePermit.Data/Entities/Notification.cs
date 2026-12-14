namespace SafePermit.Data.Entities;

/// <summary>Messages shown to a user about a permit, incident or action.</summary>
public class Notification
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? CorrectiveActionId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? IncidentId { get; set; }
    public string Message { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? PermitId { get; set; }
    public DateTime? ReadAt { get; set; }
    public string RecipientId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Type { get; set; } = string.Empty;
    public CorrectiveAction? CorrectiveAction { get; set; }
    public Incident? Incident { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit? Permit { get; set; }
    public User Recipient { get; set; } = null!;
}
