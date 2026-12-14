namespace SafePermit.Data.Entities;

/// <summary>Hazards assessed for a permit: risk before and after controls.</summary>
public class RiskAssessment
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? Cause { get; set; }
    public string? Consequence { get; set; }
    public string ControlMeasures { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string CreatedById { get; set; } = string.Empty;
    public string HazardDescription { get; set; } = string.Empty;
    public string? HazardId { get; set; }
    public int Likelihood { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public int ResidualLikelihood { get; set; }
    public string ResidualRiskLevel { get; set; } = string.Empty;
    public int ResidualRiskScore { get; set; }
    public int ResidualSeverity { get; set; }
    public string? ResponsiblePersonId { get; set; }
    public string ReviewStatus { get; set; } = "PENDING";
    public DateTime? ReviewedAt { get; set; }
    public string? ReviewedById { get; set; }
    public string RiskLevel { get; set; } = string.Empty;
    public string RiskMatrixId { get; set; } = string.Empty;
    public int RiskScore { get; set; }
    public int Severity { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string Source { get; set; } = "WORKER";
    public string? TaskHazardId { get; set; }
    public Hazard? Hazard { get; set; }
    public Permit Permit { get; set; } = null!;
    public RiskMatrix RiskMatrix { get; set; } = null!;
    public User CreatedBy { get; set; } = null!;
    public User? ResponsiblePerson { get; set; }
    public User? ReviewedBy { get; set; }
    public TaskHazard? TaskHazard { get; set; }
}
