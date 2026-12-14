namespace SafePermit.Data.Entities;

/// <summary>Queue of verification emails to send, with retry and lease state.</summary>
public class EmailChangeDelivery
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public int AttemptCount { get; set; } = 0;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public byte[] EncryptedPayload { get; set; } = [];
    public string EncryptionKeyId { get; set; } = string.Empty;
    public string? LastErrorCode { get; set; }
    public DateTime? LeaseUntil { get; set; }
    public DateTime NextAttemptAt { get; set; } = DateTime.UtcNow;
    public string? ProviderMessageId { get; set; }
    public string RecipientEmail { get; set; } = string.Empty;
    public DateTime? SentAt { get; set; }
    public string Status { get; set; } = "PENDING";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string VerificationId { get; set; } = string.Empty;
    public EmailChangeVerification Verification { get; set; } = null!;
}
