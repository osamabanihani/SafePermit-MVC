namespace SafePermit.Data.Entities;

/// <summary>Incidents and near misses, with investigation, root cause and closure.</summary>
public class Incident
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? ClosedAt { get; set; }
    public string? ClosedById { get; set; }
    public string? ClosureEvidence { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Description { get; set; } = string.Empty;
    public string? ImmediateAction { get; set; }
    public string IncidentType { get; set; } = string.Empty;
    public string? InvestigationLeadId { get; set; }
    public string InvestigationStatus { get; set; } = "NOT_STARTED";
    public string? LocationDetail { get; set; }
    public DateTime OccurredAt { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string? PermitId { get; set; }
    public string ReportedById { get; set; } = string.Empty;
    public string? RootCause { get; set; }
    public string Severity { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? WorkAreaId { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit? Permit { get; set; }
    public Site Site { get; set; } = null!;
    public User? ClosedBy { get; set; }
    public User? InvestigationLead { get; set; }
    public User ReportedBy { get; set; } = null!;
    public WorkArea? WorkArea { get; set; }
}
