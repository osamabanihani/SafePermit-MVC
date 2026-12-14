namespace SafePermit.Data.Entities;

/// <summary>One verification token per address (old and new) for an email change.</summary>
public class EmailChangeVerification
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string AddressRole { get; set; } = string.Empty;
    public DateTime? ConsumedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
    public string RequestId { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public EmailChangeRequest Request { get; set; } = null!;
}
