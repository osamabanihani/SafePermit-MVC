namespace SafePermit.Data.Entities;

/// <summary>A hosted checkout page opened at the payment provider for one invoice. It holds no card data; the invoice is paid only when the provider's signed webhook is verified.</summary>
public class PaymentCheckoutSession
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string InvoiceId { get; set; } = string.Empty;
    public string Provider { get; set; } = "STRIPE";
    public string ProviderSessionId { get; set; } = string.Empty;
    public long AmountMinor { get; set; }
    public string Currency { get; set; } = string.Empty;
    public string Status { get; set; } = "OPEN";
    public string RequestedBy { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? CompletedAt { get; set; }
    public Invoix Invoice { get; set; } = null!;
}
