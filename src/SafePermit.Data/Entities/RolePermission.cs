namespace SafePermit.Data.Entities;

/// <summary>Which permissions each role holds.</summary>
public class RolePermission
{
    public string RoleId { get; set; } = string.Empty;
    public string PermissionId { get; set; } = string.Empty;
    public Permission Permission { get; set; } = null!;
    public Role Role { get; set; } = null!;
}
