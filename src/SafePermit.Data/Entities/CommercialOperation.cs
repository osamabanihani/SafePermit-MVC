namespace SafePermit.Data.Entities;

/// <summary>Idempotency keys for owner commands: the same key with the same payload returns the first result, a different payload is a conflict.</summary>
public class CommercialOperation
{
    public string Id { get; set; } = string.Empty;
    public string Kind { get; set; } = string.Empty;
    public string PayloadHash { get; set; } = string.Empty;
    public string Result { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
