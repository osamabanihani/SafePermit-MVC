namespace SafePermit.Data.Entities;

/// <summary>Named permissions that roles can be granted.</summary>
public class Permission
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string Description { get; set; } = string.Empty;
    public string Key { get; set; } = string.Empty;
}
