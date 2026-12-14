namespace SafePermit.Data.Entities;

/// <summary>Planned hazards and controls recorded when a task is created. Scores are derived by the backend (likelihood x severity), never taken from the browser.</summary>
public class TaskHazard
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string TaskId { get; set; } = string.Empty;
    public int Position { get; set; }
    public string HazardDescription { get; set; } = string.Empty;
    public string ControlMeasures { get; set; } = string.Empty;
    public int Likelihood { get; set; }
    public int Severity { get; set; }
    public int ResidualLikelihood { get; set; }
    public int ResidualSeverity { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public WorkTask Task { get; set; } = null!;
}
