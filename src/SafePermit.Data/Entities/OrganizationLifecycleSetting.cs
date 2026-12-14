namespace SafePermit.Data.Entities;

/// <summary>Inert S5 company configuration. No operational code selects a lifecycle from this row.</summary>
public class OrganizationLifecycleSetting
{
    public const string Legacy = "LEGACY";
    public string OrganizationId { get; set; } = "";
    public string LifecycleModel { get; private set; } = Legacy;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
