namespace SafePermit.Data.Entities;

/// <summary>
/// What the durable SIMOPS advisory evaluator last reconciled for an organization, plus its lease and health.
/// <see cref="LastFingerprint"/> is the digest of the permit data actually evaluated and <see cref="RecipientsDigest"/> of the recipients it was reconciled for, so any later change differs and is processed (nothing is lost while a burst is coalesced).
/// <see cref="Version"/> is the optimistic-concurrency token: an evaluation that lost its lease cannot overwrite a newer one.
/// </summary>
public class SimopsAdvisoryScopeState
{
    public string OrganizationId { get; set; } = string.Empty;
    public string RuleVersion { get; set; } = string.Empty;
    public string? LastFingerprint { get; set; }
    public string? RecipientsDigest { get; set; }
    public DateTime? EvaluatedAt { get; set; }
    /// <summary>Liveness: the last time a worker looked at this organization.</summary>
    public DateTime? CheckedAt { get; set; }
    /// <summary>When the evaluator was first activated for the organization; pairs that already existed then are baseline and not announced.</summary>
    public DateTime ActivatedAt { get; set; } = DateTime.UtcNow;
    public string? LeaseOwner { get; set; }
    public DateTime? LeaseUntil { get; set; }
    public int Version { get; set; }
    public int ConsecutiveFailures { get; set; }
    public DateTime? LastFailureAt { get; set; }
    /// <summary>A short error category only; never exception text.</summary>
    public string? LastError { get; set; }
    public bool Limited { get; set; }
    public Organization Organization { get; set; } = null!;
}
