namespace SafePermit.Data.Entities;

/// <summary>Email waiting to be sent, being retried, sent or given up on. A row is created together with the event that caused it (idempotency key), a background job delivers it with retries, and the message text is erased as soon as it is sent or abandoned so that links and tokens do not stay at rest.</summary>
public class EmailOutbox
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Kind { get; set; } = string.Empty;
    public string DedupeKey { get; set; } = string.Empty;
    public string ToAddress { get; set; } = string.Empty;
    public string Subject { get; set; } = string.Empty;
    public string? BodyText { get; set; }
    public string Status { get; set; } = "PENDING";
    public int Attempts { get; set; } = 0;
    public DateTime NextAttemptAt { get; set; }
    public string? LastError { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? SentAt { get; set; }
}
