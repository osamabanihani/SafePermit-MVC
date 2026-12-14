namespace SafePermit.Data.Entities;

/// <summary>The risk register: hazards found on site with severity, likelihood and controls.</summary>
public class RiskRegisterEntry
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Controls { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int Likelihood { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string OwnerUserId { get; set; } = string.Empty;
    public string? PermitId { get; set; }
    public int ResidualLikelihood { get; set; }
    public string RiskMatrixId { get; set; } = string.Empty;
    public int Severity { get; set; }
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "OPEN";
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public string? WorkAreaId { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit? Permit { get; set; }
    public RiskMatrix RiskMatrix { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User OwnerUser { get; set; } = null!;
    public WorkArea? WorkArea { get; set; }
}
