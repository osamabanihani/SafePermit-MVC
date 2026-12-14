namespace SafePermit.Data.Entities;

/// <summary>The allowed moves from one permit status to the next.</summary>
public class PermitStatusTransition
{
    public string FromStatus { get; set; } = string.Empty;
    public string ToStatus { get; set; } = string.Empty;
}
