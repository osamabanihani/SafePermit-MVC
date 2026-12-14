namespace SafePermit.Data.Entities;

/// <summary>A supervisor task: scope, place, schedule and its safety stage. Each named worker later prepares a separate permit. Browser key safePermitWorkAssignments:v1.</summary>
public class WorkTask
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string OrganizationId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string PermitTypeId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string WorkAreaId { get; set; } = string.Empty;
    public DateTime PlannedStartAt { get; set; }
    public DateTime PlannedEndAt { get; set; }
    public string SupervisorId { get; set; } = string.Empty;
    public string Stage { get; set; } = "AWAITING_SAFETY";
    public DateTime? ReleasedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public PermitType PermitType { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public WorkArea WorkArea { get; set; } = null!;
    public User Supervisor { get; set; } = null!;
}
