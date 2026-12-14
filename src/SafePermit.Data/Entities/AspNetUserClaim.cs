using Microsoft.AspNetCore.Identity;

namespace SafePermit.Data.Entities;

/// <summary>ASP.NET Identity: extra claims attached to a user.</summary>
public class AspNetUserClaim : IdentityUserClaim<string>
{
    public User User { get; set; } = null!;
}
