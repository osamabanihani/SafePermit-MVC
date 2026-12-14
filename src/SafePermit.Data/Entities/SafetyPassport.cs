namespace SafePermit.Data.Entities;

/// <summary>Training and competency records (safety passports) for people at a site.</summary>
public class SafetyPassport
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? EmployeeIdentifier { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "PENDING";
    public string SubjectUserId { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public string TrainingEvidence { get; set; } = string.Empty;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public DateOnly ValidUntil { get; set; }
    public DateTime? VerifiedAt { get; set; }
    public string? VerifiedById { get; set; }
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User SubjectUser { get; set; } = null!;
    public User? VerifiedBy { get; set; }
}
