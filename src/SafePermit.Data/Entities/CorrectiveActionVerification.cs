namespace SafePermit.Data.Entities;

/// <summary>The HSE verification decisions for a corrective action, per cycle.</summary>
public class CorrectiveActionVerification
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string CorrectiveActionId { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime DecidedAt { get; set; } = DateTime.UtcNow;
    public string Decision { get; set; } = string.Empty;
    public string Evidence { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public int ReviewedActionVersion { get; set; }
    public string ReviewerId { get; set; } = string.Empty;
    public int VerificationCycle { get; set; }
    public CorrectiveAction CorrectiveAction { get; set; } = null!;
    public Organization Organization { get; set; } = null!;
    public User Reviewer { get; set; } = null!;
}
