namespace SafePermit.Data.Entities;

/// <summary>Kinds of work permit (code, validity hours, whether isolation or gas test is required).</summary>
public class PermitType
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Code { get; set; } = string.Empty;
    public string? ColorHex { get; set; }
    public string ControlLevel { get; set; } = "STANDARD";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int DefaultValidityHours { get; set; } = 8;
    public string? Description { get; set; }
    public bool IsActive { get; set; } = true;
    public int MaxValidityHours { get; set; } = 12;
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public bool RequiresGasTest { get; set; } = false;
    public bool RequiresIsolation { get; set; } = false;
    public string? RiskMatrixId { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public Organization Organization { get; set; } = null!;
    public RiskMatrix? RiskMatrix { get; set; }
}
