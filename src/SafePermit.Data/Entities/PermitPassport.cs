namespace SafePermit.Data.Entities;

/// <summary>Links between a permit and the safety passports of the people on it.</summary>
public class PermitPassport
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string LinkedById { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string PassportId { get; set; } = string.Empty;
    public string PermitId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public Organization Organization { get; set; } = null!;
    public Permit Permit { get; set; } = null!;
    public SafetyPassport Passport { get; set; } = null!;
    public Site Site { get; set; } = null!;
    public User LinkedBy { get; set; } = null!;
}
