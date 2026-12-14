namespace SafePermit.Data.Entities;

/// <summary>
/// One revision of the structured isolation plan (Plan 62 / M3-b1) for a legacy <see cref="PermitIsolation"/>. A DRAFT is editable by its Safety Officer; RECORDED means the
/// content is frozen and was recorded by someone, not that anyone approved it (there is deliberately no approved status). A later change is another revision.
/// </summary>
public class IsolationPlanRevision
{
    public const string Draft = "DRAFT", Recorded = "RECORDED", Discarded = "DISCARDED";

    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string OrganizationId { get; set; } = string.Empty;
    /// <summary>Copied from the permit by the server; never taken from a request.</summary>
    public string SiteId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string IsolationId { get; set; } = string.Empty;
    /// <summary>Null while a draft; assigned when recorded.</summary>
    public int? RevisionNumber { get; set; }
    public string Status { get; set; } = Draft;
    public int Version { get; set; } = 1;
    public string CreatedById { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? RecordedById { get; set; }
    public DateTime? RecordedAt { get; set; }
    public string? RecordNote { get; set; }
    public string? SupersedesRevisionId { get; set; }
    /// <summary>SHA-256 (hex) of the canonical points, set when recorded so that a changed row can be detected.</summary>
    public string? ContentHash { get; set; }
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public PermitIsolation Isolation { get; set; } = null!;
    public User CreatedBy { get; set; } = null!;
    public User? RecordedBy { get; set; }
    public ICollection<IsolationPlanPoint> Points { get; set; } = [];
}
