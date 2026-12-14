namespace SafePermit.Data.Entities;

/// <summary>Uploaded files (stored by key, hashed) attached to permits, incidents, evidence and more.</summary>
public class Attachment
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string? ActionVerificationId { get; set; }
    public string? ChecklistResponseId { get; set; }
    public string? ContractorId { get; set; }
    public string? CorrectiveActionId { get; set; }
    public DateTime? DeletedAt { get; set; }
    public string DocumentType { get; set; } = string.Empty;
    public long FileSizeBytes { get; set; }
    public string? IncidentId { get; set; }
    public string? InspectionId { get; set; }
    public string? IsolationId { get; set; }
    public string MimeType { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string OriginalFilename { get; set; } = string.Empty;
    public string? PermitId { get; set; }
    public string? ResumeRequestId { get; set; }
    public string? RiskAssessmentId { get; set; }
    public string? SafetyGateId { get; set; }
    public string? SafetyPassportId { get; set; }
    public string Sha256 { get; set; } = string.Empty;
    public string? StopWorkCaseId { get; set; }
    public string StorageKey { get; set; } = string.Empty;
    public string UploadState { get; set; } = "AVAILABLE";
    public DateTime UploadedAt { get; set; } = DateTime.UtcNow;
    public string UploadedById { get; set; } = string.Empty;
    public string? UserId { get; set; }
    public Contractor? Contractor { get; set; }
    public CorrectiveActionVerification? ActionVerification { get; set; }
    public CorrectiveAction? CorrectiveAction { get; set; }
    public Incident? Incident { get; set; }
    public Inspection? Inspection { get; set; }
    public Organization Organization { get; set; } = null!;
    public PermitChecklistResponse? ChecklistResponse { get; set; }
    public PermitIsolation? Isolation { get; set; }
    public PermitResumeRequest? ResumeRequest { get; set; }
    public PermitSafetyGate? SafetyGate { get; set; }
    public Permit? Permit { get; set; }
    public RiskAssessment? RiskAssessment { get; set; }
    public SafetyPassport? SafetyPassport { get; set; }
    public StopWorkCase? StopWorkCase { get; set; }
    public User UploadedBy { get; set; } = null!;
    public User? User { get; set; }
}
