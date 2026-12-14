namespace SafePermit.Data.Entities;

/// <summary>The ordered approval steps and required role for each permit type.</summary>
public class PermitTypeApprovalStep
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsActive { get; set; } = true;
    public string Name { get; set; } = string.Empty;
    public string PermitTypeId { get; set; } = string.Empty;
    public string RequiredRoleId { get; set; } = string.Empty;
    public int StepOrder { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public PermitType PermitType { get; set; } = null!;
    public Role RequiredRole { get; set; } = null!;
}
