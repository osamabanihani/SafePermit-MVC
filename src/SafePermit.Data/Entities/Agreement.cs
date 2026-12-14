namespace SafePermit.Data.Entities;

/// <summary>The agreement made from an accepted quotation. Its start and end dates define the term (the annual offering). One agreement per quotation.</summary>
public class Agreement
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string CustomerId { get; set; } = string.Empty;
    public string QuotationId { get; set; } = string.Empty;
    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public string Status { get; set; } = "PENDING_PAYMENT";
    public string? SetupEvidence { get; set; }
    public DateTime? SetupRecordedAt { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public CommercialCustomer Customer { get; set; } = null!;
    public Quotation Quotation { get; set; } = null!;
}
