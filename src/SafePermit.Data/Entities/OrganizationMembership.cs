namespace SafePermit.Data.Entities;

/// <summary>A user belonging to the company, with employee number and optional contractor.</summary>
public class OrganizationMembership
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? ContractorId { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? EmployeeNumber { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string Status { get; set; } = "ACTIVE";
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    public string UserId { get; set; } = string.Empty;
    public Contractor? Contractor { get; set; }
    public Organization Organization { get; set; } = null!;
    public User User { get; set; } = null!;
}
