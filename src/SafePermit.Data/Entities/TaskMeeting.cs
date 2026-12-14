namespace SafePermit.Data.Entities;

/// <summary>A Zoom meeting a supervisor created for one task (for example a toolbox talk). Only the join link is kept; the host start link and Zoom credentials are never stored. One meeting per task.</summary>
public class TaskMeeting
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string TaskId { get; set; } = string.Empty;
    public string Provider { get; set; } = "ZOOM";
    public string ProviderMeetingId { get; set; } = string.Empty;
    public string Topic { get; set; } = string.Empty;
    public DateTime StartsAt { get; set; }
    public int DurationMinutes { get; set; }
    public string JoinUrl { get; set; } = string.Empty;
    public string CreatedById { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public WorkTask Task { get; set; } = null!;
    public User CreatedBy { get; set; } = null!;
}
