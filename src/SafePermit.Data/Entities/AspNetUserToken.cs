using Microsoft.AspNetCore.Identity;

namespace SafePermit.Data.Entities;

/// <summary>ASP.NET Identity: stored tokens for a user.</summary>
public class AspNetUserToken : IdentityUserToken<string>
{
    public User User { get; set; } = null!;
}
