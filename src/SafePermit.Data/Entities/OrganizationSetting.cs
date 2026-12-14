namespace SafePermit.Data.Entities;

/// <summary>Company Admin settings the prototype saves in the browser: default and maximum task length, which Admin notifications appear, expiry alert lead time and support contact.</summary>
public class OrganizationSetting
{
    public string OrganizationId { get; set; } = string.Empty;
    public int DefaultTaskHours { get; set; } = 8;
    public int MaximumTaskHours { get; set; } = 24;
    public string? AdminNotificationOptions { get; set; }
    public int? ExpiryAlertLeadMinutes { get; set; }
    public string? SupportContact { get; set; }
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public int Version { get; set; } = 1;
    public Organization Organization { get; set; } = null!;
}
