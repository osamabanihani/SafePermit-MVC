namespace SafePermit.Data.Entities;

/// <summary>A preview invoice for an agreement. The amount is a snapshot of the accepted quotation. Not a tax invoice and not an email delivery.</summary>
public class Invoix
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Number { get; set; } = string.Empty;
    public string AgreementId { get; set; } = string.Empty;
    public long TotalMinor { get; set; }
    public string Currency { get; set; } = string.Empty;
    public string Status { get; set; } = "ISSUED";
    public DateOnly DueDate { get; set; }
    public DateTime IssuedAt { get; set; } = DateTime.UtcNow;
    public Agreement Agreement { get; set; } = null!;
}
