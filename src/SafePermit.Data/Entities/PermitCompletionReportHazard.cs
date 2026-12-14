namespace SafePermit.Data.Entities;

/// <summary>For each planned hazard of the permit: whether its controls worked, with a comment when they did not fully work.</summary>
public class PermitCompletionReportHazard
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string ReportId { get; set; } = string.Empty;
    public string? RiskAssessmentId { get; set; }
    public string HazardDescription { get; set; } = string.Empty;
    public string ControlsWorked { get; set; } = string.Empty;
    public string? Comment { get; set; }
    public PermitCompletionReport Report { get; set; } = null!;
    public RiskAssessment? RiskAssessment { get; set; }
}
