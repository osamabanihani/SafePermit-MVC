namespace SafePermit.Data.Entities;

/// <summary>Server sessions: token hash, expiry and revocation per user.</summary>
public class Session
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime ExpiresAt { get; set; }
    public string? IpAddress { get; set; }
    public DateTime? RevokedAt { get; set; }
    /// <summary>Server UTC time of the last counted user activity (idle timeout). Null until the first one after sign-in; written only while Auth:Sessions:Enabled is on.</summary>
    public DateTime? LastActivityAt { get; set; }
    public string TokenHash { get; set; } = string.Empty;
    public string? UserAgent { get; set; }
    public string UserId { get; set; } = string.Empty;
    public User User { get; set; } = null!;
}
