namespace SafePermit.Data.Entities;

/// <summary>The running counter and prefix used to number permits.</summary>
public class PermitNumberSequence
{
    public string OrganizationId { get; set; } = string.Empty;
    public int NextValue { get; set; } = 1201;
    public string Prefix { get; set; } = "PTW";
    public Organization Organization { get; set; } = null!;
}
