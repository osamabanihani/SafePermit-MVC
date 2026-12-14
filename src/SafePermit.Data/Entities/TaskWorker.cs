namespace SafePermit.Data.Entities;

/// <summary>The named workers of a task (1 to 50, counted by the backend). One row per worker; each worker prepares a separate permit.</summary>
public class TaskWorker
{
    public string TaskId { get; set; } = string.Empty;
    public string WorkerId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public WorkTask Task { get; set; } = null!;
    public User Worker { get; set; } = null!;
}
