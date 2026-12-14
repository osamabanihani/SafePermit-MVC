namespace SafePermit.Data.Entities;

/// <summary>The worker's final work report on an Active or Expired permit, one row per revision, with the supervisor's acknowledgment or return.</summary>
public class PermitCompletionReport
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public int Revision { get; set; } = 1;
    public string Status { get; set; } = "SUBMITTED";
    public string WorkCompleted { get; set; } = string.Empty;
    public string? UnplannedHazardDescription { get; set; }
    public string IncidentLevel { get; set; } = "NONE";
    public string? IncidentId { get; set; }
    public bool SiteLeftSafe { get; set; }
    public string? Notes { get; set; }
    public string SubmittedById { get; set; } = string.Empty;
    public DateTime SubmittedAt { get; set; } = DateTime.UtcNow;
    public string? ReviewedById { get; set; }
    public string? ReviewDecision { get; set; }
    public string? ReviewComment { get; set; }
    public DateTime? ReviewedAt { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public Incident? Incident { get; set; }
    public User SubmittedBy { get; set; } = null!;
    public User? ReviewedBy { get; set; }
}
