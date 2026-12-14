using Microsoft.AspNetCore.Identity;

namespace SafePermit.Data.Entities;

/// <summary>ASP.NET Identity: external login providers linked to a user.</summary>
public class AspNetUserLogin : IdentityUserLogin<string>
{
    public User User { get; set; } = null!;
}
