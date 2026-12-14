namespace SafePermit.Data.Entities;

/// <summary>Roles granted to a membership, optionally limited to one site.</summary>
public class MembershipRole
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? GrantedById { get; set; }
    public string MembershipId { get; set; } = string.Empty;
    public string RoleId { get; set; } = string.Empty;
    public string? SiteId { get; set; }
    public OrganizationMembership Membership { get; set; } = null!;
    public Role Role { get; set; } = null!;
    public Site? Site { get; set; }
    public User? GrantedBy { get; set; }
}
