namespace SafePermit.Data.Entities;

/// <summary>The commercial customer record created from a contacted request, with billing details. It is not a company installation and grants no operational access.</summary>
public class CommercialCustomer
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string RequestId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? BillingKey { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public CommercialRequest Request { get; set; } = null!;
}
