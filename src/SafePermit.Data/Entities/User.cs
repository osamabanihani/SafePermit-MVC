using Microsoft.AspNetCore.Identity;

namespace SafePermit.Data.Entities;

/// <summary>Every person who can sign in, with login security fields and profile details.</summary>
public class User : IdentityUser<string>
{
    public User()
    {
        Id = Guid.NewGuid().ToString();
        SecurityStamp = Guid.NewGuid().ToString();
    }

    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? DeletedAt { get; set; }
    public DateTime? EmailVerifiedAt { get; set; }
    public int FailedLoginCount { get; set; } = 0;
    public string FullName { get; set; } = string.Empty;
    public string? JobTitle { get; set; }
    public DateTime? LastLoginAt { get; set; }
    public DateTime? LockedUntil { get; set; }
    public bool MustChangePassword { get; set; } = true;
    public DateTime? PasswordChangedAt { get; set; }
    public string? Phone { get; set; }
    public string? ProfileImageUrl { get; set; }
    public string Status { get; set; } = "INVITED";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
}
