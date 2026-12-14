namespace SafePermit.Data.Entities;

/// <summary>Actions that must be done after an incident or inspection finding.</summary>
public class CorrectiveAction
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? CompletedAt { get; set; }
    public string? CompletedById { get; set; }
    public string? CompletionNotes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Description { get; set; } = string.Empty;
    public DateOnly DueDate { get; set; }
    public DateTime? DueReminderSentAt { get; set; }
    public string? IncidentId { get; set; }
    public string? InspectionFindingId { get; set; }
    public bool Mandatory { get; set; } = true;
    public string OrganizationId { get; set; } = string.Empty;
    public string ResponsiblePersonId { get; set; } = string.Empty;
    public string Severity { get; set; } = string.Empty;
    public string? SiteId { get; set; }
    public string? SourceType { get; set; }
    public string? StandardReference { get; set; }
    public string Status { get; set; } = "OPEN";
    public string? Title { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int VerificationCycle { get; set; } = 1;
    public int Version { get; set; } = 1;
    public Incident? Incident { get; set; }
    public InspectionFinding? InspectionFinding { get; set; }
    public Organization Organization { get; set; } = null!;
    public Site? Site { get; set; }
    public User? CompletedBy { get; set; }
    public User ResponsiblePerson { get; set; } = null!;
}
