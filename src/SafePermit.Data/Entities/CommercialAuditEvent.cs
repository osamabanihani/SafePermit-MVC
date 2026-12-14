namespace SafePermit.Data.Entities;

/// <summary>Append-only history of commercial actions. The entity reference points at any commercial record, so it has no foreign key.</summary>
public class CommercialAuditEvent
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string EventType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string? Note { get; set; }
    public string Actor { get; set; } = string.Empty;
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;
}
