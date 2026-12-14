namespace SafePermit.Data.Entities;

/// <summary>Risk matrices: severity and likelihood levels and the acceptable residual score.</summary>
public class RiskMatrix
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsDefault { get; set; } = false;
    public int LikelihoodLevels { get; set; } = 5;
    public int MaxAcceptableResidual { get; set; } = 9;
    public string Name { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public int SeverityLevels { get; set; } = 5;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
}
