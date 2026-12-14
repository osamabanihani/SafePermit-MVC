namespace SafePermit.Data.Entities;

/// <summary>Findings recorded during an inspection.</summary>
public class InspectionFinding
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Description { get; set; } = string.Empty;
    public string InspectionId { get; set; } = string.Empty;
    public string Severity { get; set; } = string.Empty;
    public Inspection Inspection { get; set; } = null!;
}
