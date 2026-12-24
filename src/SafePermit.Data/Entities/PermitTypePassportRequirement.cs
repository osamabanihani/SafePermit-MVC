namespace SafePermit.Data.Entities;

/// <summary>Work types for which the company requires a safety passport of the permit's own worker. A row means required; no row means not required.</summary>
public class PermitTypePassportRequirement
{
    public string PermitTypeId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public PermitType PermitType { get; set; } = null!;
}
