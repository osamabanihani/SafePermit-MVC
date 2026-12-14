namespace SafePermit.Data.Entities;

/// <summary>The answers a worker gave to the checklist items of a permit.</summary>
public class PermitChecklistResponse
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime? CompletedAt { get; set; }
    public string? CompletedById { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? Notes { get; set; }
    public decimal? NumericValue { get; set; }
    public string PermitId { get; set; } = string.Empty;
    public string TemplateItemId { get; set; } = string.Empty;
    public string? TextValue { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string? YesNoNa { get; set; }
    public ChecklistTemplateItem TemplateItem { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public User? CompletedBy { get; set; }
}
