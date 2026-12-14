namespace SafePermit.Data.Entities;

/// <summary>
/// One planned isolation point of a revision, in the recorder's own words. Every value is a statement by the person who typed it: nothing is checked against an equipment
/// or lock/tag inventory (none exists), and a point never says that anything was isolated, locked, verified or released.
/// </summary>
public class IsolationPlanPoint
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string RevisionId { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public int Sequence { get; set; }
    public string Label { get; set; } = string.Empty;
    public string? EquipmentReference { get; set; }
    public string? LocationText { get; set; }
    public string? EnergyType { get; set; }
    public string EnergyDescription { get; set; } = string.Empty;
    public string? IsolationMethod { get; set; }
    public string? RequiredState { get; set; }
    public string? LockTagReference { get; set; }
    public IsolationPlanRevision Revision { get; set; } = null!;
}
