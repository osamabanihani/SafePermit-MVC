namespace SafePermit.Data.Entities;

/// <summary>A user asking to change their sign-in email, with its status and expiry.</summary>
public class EmailChangeRequest
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? CancelledAt { get; set; }
    public DateTime? CompletedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string CurrentEmail { get; set; } = string.Empty;
    public DateTime ExpiresAt { get; set; }
    public string NewEmail { get; set; } = string.Empty;
    public string Status { get; set; } = "PENDING";
    public string UserId { get; set; } = string.Empty;
    public User User { get; set; } = null!;
}
