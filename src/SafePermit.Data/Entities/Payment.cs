namespace SafePermit.Data.Entities;

/// <summary>The full payment of one invoice: a manually recorded bank transfer (not a verified bank receipt), or an online card payment confirmed by the payment provider's signed webhook (provider_ref holds the provider's payment id).</summary>
public class Payment
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string InvoiceId { get; set; } = string.Empty;
    public long TotalMinor { get; set; }
    public string Currency { get; set; } = string.Empty;
    public string Method { get; set; } = "BANK_TRANSFER";
    public string? ProviderRef { get; set; }
    public string Reference { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateOnly PaidDate { get; set; }
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
    public Invoix Invoice { get; set; } = null!;
}
