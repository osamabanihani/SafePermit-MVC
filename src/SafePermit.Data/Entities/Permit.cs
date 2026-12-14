namespace SafePermit.Data.Entities;

/// <summary>The work permit itself: scope, schedule, people, status and closure.</summary>
public class Permit
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? ActualEndAt { get; set; }
    public DateTime? ActualStartAt { get; set; }
    public DateTime? ApprovedAt { get; set; }
    public string? CancellationReason { get; set; }
    public string? ChecklistTemplateId { get; set; }
    public DateTime? ClosedAt { get; set; }
    public string? ClosedById { get; set; }
    public string? ClosureNotes { get; set; }
    public string? ContractorId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Description { get; set; } = string.Empty;
    public string? EmergencyInstructions { get; set; }
    public bool IsEmergency { get; set; } = false;
    public string? IsolationRequirements { get; set; }
    public DateTime? IssuedAt { get; set; }
    public string? IssuedById { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string PermitNumber { get; set; } = string.Empty;
    public string PermitTypeId { get; set; } = string.Empty;
    public DateTime PlannedEndAt { get; set; }
    public DateTime PlannedStartAt { get; set; }
    public int PlannedWorkerCount { get; set; }
    public string Priority { get; set; } = "NORMAL";
    public string RequestedById { get; set; } = string.Empty;
    public string RequiredPpe { get; set; } = string.Empty;
    public bool? RequiresCompetencyCheck { get; set; }
    public bool? RequiresGasTest { get; set; }
    public bool? RequiresIsolation { get; set; }
    public int ReviewCycle { get; set; } = 0;
    public int RevisionNumber { get; set; } = 0;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "DRAFT";
    public DateTime? SubmittedAt { get; set; }
    public string? SupervisorId { get; set; }
    public string? Timezone { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? ToolsAndEquipment { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public string WorkAreaId { get; set; } = string.Empty;
    public string? WorkConditions { get; set; }
    public string? TaskId { get; set; }
    public bool ClosedWithoutReport { get; set; } = false;
    public DateTime? ExpiredAt { get; set; }
    public ChecklistTemplate? ChecklistTemplate { get; set; }
    public Contractor? Contractor { get; set; }
    public Organization Organization { get; set; } = null!;
    public PermitType PermitType { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User? ClosedBy { get; set; }
    public User? IssuedBy { get; set; }
    public User RequestedBy { get; set; } = null!;
    public User? Supervisor { get; set; }
    public WorkArea WorkArea { get; set; } = null!;
    public WorkTask? Task { get; set; }
}
