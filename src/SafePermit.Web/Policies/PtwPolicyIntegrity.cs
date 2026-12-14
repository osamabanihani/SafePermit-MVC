using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using SafePermit.Data.Entities;
namespace SafePermit.Web.PolicyRecords;

// Trust is deployment configuration, never supplied by an approval request or read from policy JSON.
public sealed class PolicyReviewerTrust
{
    public string UserId { get; set; } = "";
    public string OrganizationId { get; set; } = "";
    public string KeyId { get; set; } = "";
    public string PublicKey { get; set; } = "";
    public bool CompanyWide { get; set; }
    public string[] SiteIds { get; set; } = [];
    public string[] Kinds { get; set; } = [];
    public string[] Actions { get; set; } = [];
    public DateTimeOffset ValidFrom { get; set; }
    public DateTimeOffset ValidUntil { get; set; }
    public string AuthorizationReference { get; set; } = "";
    public string CompetenceReference { get; set; } = "";
    public string EvidenceSha256 { get; set; } = "";
}
public static class PtwPolicyIntegrity
{
    public const string Algorithm = "ECDSA-P256-SHA256-P1363";
    public static string Hash(string value) => Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(value)));
    // Sorted object keys, preserved array order and number lexemes. This is explicitly NOT RFC8785.
    public static string Canonical(string json)
    {
        if (json.Length > 65536) throw new ArgumentException("Policy JSON exceeds 64 KiB of text.");
        using var doc = JsonDocument.Parse(json, new JsonDocumentOptions { MaxDepth = 32 });
        if (doc.RootElement.ValueKind != JsonValueKind.Object) throw new ArgumentException("Policy content must be a JSON object.");
        using var stream = new MemoryStream(); using (var writer = new Utf8JsonWriter(stream)) Write(writer, doc.RootElement);
        return Encoding.UTF8.GetString(stream.ToArray());
    }
    private static void Write(Utf8JsonWriter w, JsonElement n)
    {
        if (n.ValueKind == JsonValueKind.Object) { w.WriteStartObject(); var props = n.EnumerateObject().ToList(); if (props.Select(p => p.Name).Distinct(StringComparer.Ordinal).Count() != props.Count) throw new ArgumentException("Duplicate policy keys are not allowed."); foreach (var p in props.OrderBy(p => p.Name, StringComparer.Ordinal)) { w.WritePropertyName(p.Name); Write(w, p.Value); } w.WriteEndObject(); }
        else if (n.ValueKind == JsonValueKind.Array) { w.WriteStartArray(); foreach (var a in n.EnumerateArray()) Write(w, a); w.WriteEndArray(); }
        else n.WriteTo(w);
    }
    public static string? Key(string encoded)
    {
        try { using var e = ECDsa.Create(); e.ImportSubjectPublicKeyInfo(Convert.FromBase64String(encoded), out var read); if (read != Convert.FromBase64String(encoded).Length || e.KeySize != 256 || e.ExportParameters(false).Curve.Oid.Value != "1.2.840.10045.3.1.7") return null; return Convert.ToBase64String(e.ExportSubjectPublicKeyInfo()); } catch (Exception e) when (e is CryptographicException or FormatException or ArgumentException) { return null; }
    }
    public static bool Verify(string payload, string signature, string publicKey)
    {
        try { using var e = ECDsa.Create(); e.ImportSubjectPublicKeyInfo(Convert.FromBase64String(publicKey), out _); return e.VerifyData(Encoding.UTF8.GetBytes(payload), Convert.FromBase64String(signature), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation); } catch (Exception e) when (e is CryptographicException or FormatException or ArgumentException) { return false; }
    }
    public static string Payload(PtwPolicyDocument d, PtwPolicyVersion v, PtwPolicyAttestation a) => JsonSerializer.Serialize(new
    {
        purpose = "SafePermit.PTW.PolicyAttestation.v1.NON_OPERATIONAL",
        organizationId = d.OrganizationId,
        siteId = d.SiteId,
        documentId = d.Id,
        kind = d.Kind,
        code = d.Code,
        versionId = v.Id,
        versionNumber = v.Number,
        title = v.Title,
        contentHash = v.ContentHash,
        supersedes = v.SupersedesVersionId,
        action = a.Action,
        expectedRevision = a.ExpectedRevision,
        actorUserId = a.ActorUserId,
        keyId = a.KeyId,
        signedAt = a.SignedAt.ToUniversalTime().ToString("O"),
        reason = a.Reason,
        authorizationReference = a.AuthorizationReference,
        competenceReference = a.CompetenceReference,
        evidenceSha256 = a.EvidenceSha256,
        trustValidUntil = a.TrustValidUntil.ToUniversalTime().ToString("O")
    });
    public static bool ContentValid(PtwPolicyVersion v) { try { return Canonical(v.ContentJson) == v.ContentJson && Hash(v.ContentJson) == v.ContentHash; } catch (Exception e) when (e is JsonException or ArgumentException) { return false; } }
    public static bool RecordValid(PtwPolicyDocument d, PtwPolicyVersion v, IReadOnlyList<PtwPolicyAttestation> records)
    {
        if (!ContentValid(v)) return false;
        foreach (var a in records) if (a.VersionId != v.Id || Key(a.PublicKey) != a.PublicKey || !Verify(Payload(d, v, a), a.Signature, a.PublicKey)) return false;
        var review = records.SingleOrDefault(a => a.Action == "REVIEW"); var approval = records.SingleOrDefault(a => a.Action == "APPROVE");
        if (review != null && review.ActorUserId == v.CreatedById) return false;
        if (approval != null && (review == null || approval.ActorUserId == v.CreatedById || approval.ActorUserId == review.ActorUserId || approval.PublicKey == review.PublicKey || approval.ExpectedRevision != review.ExpectedRevision + 1)) return false;
        if (records.Any(a => a.SignedAt >= a.TrustValidUntil || a.ExpectedRevision < 2)) return false;
        if (approval != null && review != null && approval.SignedAt < review.SignedAt) return false;
        return v.Status switch { "DRAFT" or "IN_REVIEW" => records.Count == 0, "REVIEWED" => review != null && approval == null && records.Count == 1, "APPROVED" or "SUPERSEDED" => approval != null && records.Count == 2, "REVOKED" => approval != null && records.Count == 3 && records.Any(a => a.Action == "REVOKE"), _ => false };
    }
}
