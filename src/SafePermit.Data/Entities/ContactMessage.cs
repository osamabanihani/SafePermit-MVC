namespace SafePermit.Data.Entities;

/// <summary>Messages sent from the public Contact form, with read state.</summary>
public class ContactMessage
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Email { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string? OrganizationId { get; set; }
    public DateTime? ReadAt { get; set; }
    public string? ReadById { get; set; }
    public string? SubmittedById { get; set; }
    public string Topic { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization? Organization { get; set; }
    public User? ReadBy { get; set; }
    public User? SubmittedBy { get; set; }
}
