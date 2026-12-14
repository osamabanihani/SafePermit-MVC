namespace SafePermit.Data.Entities;

/// <summary>Every signed event received from the payment provider, keyed by the provider's event id so a redelivered event is never applied twice. Only verified events are stored.</summary>
public class PaymentWebhookEvent
{
    public string Id { get; set; } = string.Empty;
    public string Provider { get; set; } = "STRIPE";
    public string EventType { get; set; } = string.Empty;
    public string Outcome { get; set; } = string.Empty;
    public string? Detail { get; set; }
    public DateTime ReceivedAt { get; set; } = DateTime.UtcNow;
}
