namespace SafePermit.Data.Entities;

/// <summary>Company-wide roles granted to a user, and who granted them.</summary>
public class UserRole
{
    public string UserId { get; set; } = string.Empty;
    public string RoleId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? GrantedById { get; set; }
    public Role Role { get; set; } = null!;
    public User? GrantedBy { get; set; }
    public User User { get; set; } = null!;
}
