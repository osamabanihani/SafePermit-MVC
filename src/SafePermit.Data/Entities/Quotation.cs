namespace SafePermit.Data.Entities;

/// <summary>A price offer. Money is stored in integer minor units with an ISO currency. Pilot terms, if any, are written in the scope text.</summary>
public class Quotation
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string CustomerId { get; set; } = string.Empty;
    public string Status { get; set; } = "DRAFT";
    public long TotalMinor { get; set; }
    public string Currency { get; set; } = string.Empty;
    public int Sites { get; set; }
    public int Users { get; set; }
    public DateOnly ValidUntil { get; set; }
    public string Scope { get; set; } = string.Empty;
    public string? Evidence { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? UpdatedAt { get; set; }
    public CommercialCustomer Customer { get; set; } = null!;
}
