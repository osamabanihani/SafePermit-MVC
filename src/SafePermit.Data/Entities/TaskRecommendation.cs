namespace SafePermit.Data.Entities;

/// <summary>Append-only history of the Safety Officer's answer on a task's planned hazards (recommend or return, with a reason when returned).</summary>
public class TaskRecommendation
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string TaskId { get; set; } = string.Empty;
    public string Decision { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public string DecidedById { get; set; } = string.Empty;
    public bool HazardsChanged { get; set; } = false;
    public string HazardsSnapshot { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public WorkTask Task { get; set; } = null!;
    public User DecidedBy { get; set; } = null!;
}
