namespace SafePermit.Data.Entities;

/// <summary>Append-only follow-up on a request. A request with no event is New; the flow is contacted, then demonstration done, then closed.</summary>
public class CommercialLeadEvent
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string RequestId { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public DateTime OccurredAt { get; set; } = DateTime.UtcNow;
    public CommercialRequest Request { get; set; } = null!;
}
