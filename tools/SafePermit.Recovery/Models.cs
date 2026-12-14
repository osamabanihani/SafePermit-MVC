using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace SafePermit.Recovery;

public sealed class Refusal(string code) : Exception(code) { public string Code => Message; }
public static partial class Guard
{
    public static void Require(bool condition, string code) { if (!condition) throw new Refusal(code); }
    [GeneratedRegex(@"^[A-Za-z][A-Za-z0-9_]{0,99}$")] private static partial Regex NamePattern();
    [GeneratedRegex(@"^SafePermit_Rehearsal_[a-f0-9]{32}$")] private static partial Regex TargetPattern();
    public static void Source(string name) => Require(!string.IsNullOrWhiteSpace(name) && NamePattern().IsMatch(name)
        && !new[] { "master", "model", "msdb", "tempdb" }.Contains(name, StringComparer.OrdinalIgnoreCase), "SOURCE_REQUIRED_OR_UNSUPPORTED");
    public static void Target(string name, string source) => Require(TargetPattern().IsMatch(name) && !name.Equals(source, StringComparison.OrdinalIgnoreCase), "INVALID_TARGET");
    public static string Identifier(string value) { Require(value.Length is > 0 and <= 128 && !value.Any(char.IsControl), "INVALID_IDENTIFIER"); return "[" + value.Replace("]", "]]") + "]"; }
    public static string Hash(ReadOnlySpan<byte> bytes) => Convert.ToHexString(SHA256.HashData(bytes));
    public static string Hash(string text) => Hash(Encoding.UTF8.GetBytes(text));
}

public sealed record Settings(string Server, string ExpectedServer, string SourceDatabase, string BackupDirectory,
    string DataDirectory, string LogDirectory, string EvidenceDirectory, string[] AllowedWriterSids,
    int MaxRowsPerTable = 1_000_000, int CommandTimeoutSeconds = 1800)
{
    public void Validate()
    {
        Guard.Require(!string.IsNullOrWhiteSpace(Server) && !string.IsNullOrWhiteSpace(ExpectedServer)
            && Server.Length <= 180 && ExpectedServer.Length <= 180
            && !Server.Any(c => char.IsControl(c) || c is ';' or '='), "EXPLICIT_SERVER_REQUIRED");
        Guard.Source(SourceDatabase);
        Guard.Require(AllowedWriterSids is { Length: > 0 } && AllowedWriterSids.All(s => Regex.IsMatch(s, @"^S-1-\d+(-\d+)+$"))
            && !AllowedWriterSids.Intersect(new[] { "S-1-1-0", "S-1-5-11", "S-1-5-32-545", "S-1-5-32-546" }).Any(), "TRUSTED_WRITER_SIDS_REQUIRED");
        Guard.Require(MaxRowsPerTable is > 0 and <= 10_000_000 && CommandTimeoutSeconds is >= 30 and <= 86400, "INVALID_LIMITS");
        foreach (var root in new[] { BackupDirectory, DataDirectory, LogDirectory, EvidenceDirectory }) LocalFiles.Canonical(root);
    }
    [JsonIgnore] public string Fingerprint => Guard.Hash(JsonSerializer.Serialize(this, Documents.Json));
}
public sealed record ServerIdentity(string Name, string Machine, int MajorVersion);
public sealed record DatabaseIdentity(string Name, Guid DatabaseGuid, Guid FamilyGuid, DateTime CreatedAt, bool ReadOnly, string State, bool Encrypted);
public sealed record TableDigest(string Schema, string Name, long Rows, string Hmac);
public sealed record Manifest(int Format, string SchemaHash, TableDigest[] Tables, string[] Migrations, string KeyId);
public sealed record Header(string Database, Guid BindingId, Guid FamilyGuid, Guid SetId, int Position, int Type,
    bool Checksums, bool Damaged, bool CopyOnly, bool Encrypted, bool ReadOnly, string Server, DateTime DatabaseCreatedAt, string Name);
public sealed record LogicalFile(long Id, string Name, string Type, bool Present);
public sealed record Inspection(Header Header, LogicalFile[] Files);
public sealed record Move(long Id, string LogicalName, string Type, string Path);
public sealed record BackupReceipt(string RunId, string Server, DatabaseIdentity Source, string Artifact, string ArtifactHash, Inspection Backup, Manifest Manifest);
public sealed record Plan(int Format, string Operation, string RunId, string SettingsHash, string Server, DatabaseIdentity Source,
    Manifest Manifest, string Artifact, string Target, Move[] Moves, BackupReceipt? Backup, DateTimeOffset ExpiresAt);
public sealed record RestoreReceipt(string RunId, string Server, string Target, DatabaseIdentity Restored, BackupReceipt Backup, Move[] Moves);
public sealed record Verification(string RunId, string Target, string SchemaHash, int Tables, long Rows, DateTimeOffset CheckedAt);

/// <summary>HMAC seals bind plans/receipts/manifests to an operator-held key, never to application secrets.</summary>
public sealed class Documents(byte[] key)
{
    public static readonly JsonSerializerOptions Json = new() { PropertyNameCaseInsensitive = false, UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    public string KeyId => Guard.Hash(key)[..16];
    public byte[] Key => key;
    private sealed record Envelope(int Format, string Kind, JsonElement Data, string Mac);
    private string Mac(string kind, JsonElement data) => Convert.ToHexString(HMACSHA256.HashData(key,
        Encoding.UTF8.GetBytes("SafePermitRecovery/v1\n" + kind + "\n" + JsonSerializer.Serialize(data, Json))));
    public byte[] Seal<T>(string kind, T value)
    {
        var data = JsonSerializer.SerializeToElement(value, Json);
        return JsonSerializer.SerializeToUtf8Bytes(new Envelope(1, kind, data, Mac(kind, data)), new JsonSerializerOptions(Json) { WriteIndented = true });
    }
    public T Read<T>(string kind, byte[] bytes)
    {
        Guard.Require(bytes.Length is > 0 and < 16_000_000, "DOCUMENT_SIZE");
        var envelope = JsonSerializer.Deserialize<Envelope>(bytes, Json) ?? throw new Refusal("INVALID_DOCUMENT");
        Guard.Require(envelope.Format == 1 && envelope.Kind == kind && envelope.Mac.Length == 64, "INVALID_DOCUMENT");
        Guard.Require(CryptographicOperations.FixedTimeEquals(Convert.FromHexString(envelope.Mac), Convert.FromHexString(Mac(kind, envelope.Data))), "DOCUMENT_AUTHENTICATION_FAILED");
        return envelope.Data.Deserialize<T>(Json) ?? throw new Refusal("INVALID_DOCUMENT");
    }
    public Plan ApprovedPlan(byte[] bytes, string approval)
    {
        Guard.Require(approval.Equals(FileHash(bytes), StringComparison.OrdinalIgnoreCase), "EXACT_PLAN_APPROVAL_REQUIRED");
        return Read<Plan>("plan", bytes);
    }
    public static string FileHash(byte[] bytes) => Guard.Hash(bytes);
}

public interface IFiles
{
    void Validate(Settings settings);
    void NewPath(string path);
    IDisposable Lease(Settings settings);
    IDisposable ReadLock(string path);
    string Hash(string path);
    void Create(string path, byte[] contents);
}
public interface IDatabase : IAsyncDisposable
{
    Task<ServerIdentity> Identity();
    Task Lock();
    Task<DatabaseIdentity?> Database(string name);
    Task<Manifest> Capture(string name, Documents documents, int maxRows);
    Task<string[]> PhysicalFiles();
    Task<Inspection> Inspect(string artifact);
    Task CheckArtifact(string artifact);
    Task Backup(string source, string artifact, string setName);
    Task Restore(string target, string artifact, Move[] moves);
    Task CheckDatabase(string target);
    Task<bool> HasRestoreOrigin(string target, Guid setId);
}
