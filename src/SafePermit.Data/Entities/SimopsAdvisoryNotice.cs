namespace SafePermit.Data.Entities;

/// <summary>
/// One advisory SIMOPS notice for one Safety Officer about one pair of live permits in their scope (Plan 62, durable M2).
/// The pair is identified by <see cref="PairFingerprint"/>, which changes when either permit changes, so an unchanged pair is announced once per recipient (unique index) and a changed pair is announced again.
/// Advisory only: a notice is never a conflict record, an approval, a block or a statement that work is safe.
/// </summary>
public class SimopsAdvisoryNotice
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string OrganizationId { get; set; } = string.Empty;
    public string RecipientId { get; set; } = string.Empty;
    public string PairKey { get; set; } = string.Empty;
    public string PairFingerprint { get; set; } = string.Empty;
    public string RuleVersion { get; set; } = string.Empty;
    public string PermitAId { get; set; } = string.Empty;
    public string PermitBId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public DateTime OverlapStart { get; set; }
    public DateTime OverlapEnd { get; set; }
    /// <summary>NEW = found after the evaluator was activated; BASELINE = already existed when it was activated and is not announced.</summary>
    public string Origin { get; set; } = "NEW";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    /// <summary>When this recipient marked it read. Held per recipient on the server.</summary>
    public DateTime? ReadAt { get; set; }
    /// <summary>Set when the pair is no longer listed or one of its permits changed. Says nothing about safety.</summary>
    public DateTime? SupersededAt { get; set; }
    /// <summary>CHANGED = the same two permits are listed with new facts; ENDED = the pair is no longer listed.</summary>
    public string? SupersededReason { get; set; }
    public Organization Organization { get; set; } = null!;
    public User Recipient { get; set; } = null!;
}
