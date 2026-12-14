namespace SafePermit.Data.Entities;

/// <summary>Remembered request keys so a repeated request is answered once.</summary>
public class IdempotencyRequest
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string ActorUserId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? EmailChangeRequestId { get; set; }
    public DateTime ExpiresAt { get; set; }
    public string HmacKeyId { get; set; } = string.Empty;
    public string Operation { get; set; } = string.Empty;
    public string PayloadHmac { get; set; } = string.Empty;
    public string RequestKey { get; set; } = string.Empty;
    public string? ResponseBody { get; set; }
    public int? ResponseStatus { get; set; }
    public string State { get; set; } = "PENDING";
    public EmailChangeRequest? EmailChangeRequest { get; set; }
    public User ActorUser { get; set; } = null!;
}
