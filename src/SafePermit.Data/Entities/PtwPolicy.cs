namespace SafePermit.Data.Entities;

// S4 records are inert: no permit/activation code consumes them.
public class PtwPolicyDocument
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string OrganizationId { get; set; } = "";
    public string? SiteId { get; set; }
    public string Code { get; set; } = "";
    public string Kind { get; set; } = "";
    public string CreatedById { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public int Revision { get; set; } = 1;
    public int NextVersion { get; set; } = 2;
}
public class PtwPolicyVersion
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string DocumentId { get; set; } = "";
    public int Number { get; set; }
    public string Title { get; set; } = "";
    public string ContentJson { get; set; } = "{}";
    public string ContentHash { get; set; } = "";
    public string CreatedById { get; set; } = "";
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public string? SupersedesVersionId { get; set; }
    public string Status { get; set; } = "DRAFT";
    public int Revision { get; set; } = 1;
}
public class PtwPolicyAttestation
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string VersionId { get; set; } = "";
    public string Action { get; set; } = "";
    public int ExpectedRevision { get; set; }
    public string ActorUserId { get; set; } = "";
    public string KeyId { get; set; } = "";
    public string Signature { get; set; } = "";
    public string PublicKey { get; set; } = "";
    public string AuthorizationReference { get; set; } = "";
    public string CompetenceReference { get; set; } = "";
    public string EvidenceSha256 { get; set; } = "";
    public DateTimeOffset TrustValidUntil { get; set; }
    public DateTimeOffset SignedAt { get; set; }
    public DateTime RecordedAt { get; set; } = DateTime.UtcNow;
    public string Reason { get; set; } = "";
}
public class PtwPolicyEvent
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string VersionId { get; set; } = "";
    public int Sequence { get; set; }
    public string Action { get; set; } = "";
    public string ActorUserId { get; set; } = "";
    public DateTime At { get; set; } = DateTime.UtcNow;
    public string ContentHash { get; set; } = "";
}
