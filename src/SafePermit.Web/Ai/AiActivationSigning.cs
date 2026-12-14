using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace SafePermit.Web.Ai;

/// <summary>One approver's signature over the decision record. `value` is base64 of an ECDSA P-256 / SHA-256 signature in IEEE P1363 form.</summary>
public sealed class ActivationSignature
{
    public string? Name { get; set; }
    public string? Algorithm { get; set; }
    public string? Value { get; set; }
}

/// <summary>
/// Authenticates the decision record. A record is only as trustworthy as the people who can edit its files, so names and hashes inside it prove nothing by themselves: anyone who can write the
/// content folder could change the evidence, recompute the hashes and type two names. Instead the record must carry ECDSA signatures from at least two approvers whose PUBLIC keys are configured
/// in the deployment (`Ai:ActivationApprovers`, set in the environment or secret store, outside the editable content). The signed payload is the whole record (decision, provider, model, prompt hash,
/// approver names, date, scope and the hashes of every evidence file), so changing anything after signing invalidates it. Private keys stay with the approvers and are never in the repository.
/// What this does not do: prove the signers are competent, or protect against someone who can change the server's own configuration or code (the trust root).
/// </summary>
public static class AiActivationSignatures
{
    public const string Algorithm = "ECDSA-P256-SHA256";

    private static readonly JsonSerializerOptions Compact = new(JsonSerializerDefaults.Web) { WriteIndented = false, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private static readonly JsonSerializerOptions Strict = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = JsonUnmappedMemberHandling.Disallow };
    private static readonly JsonSerializerOptions Pretty = new(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>The exact bytes that are signed: the record without its signatures, serialised compactly in a fixed property order.</summary>
    public static byte[] Payload(ActivationRecord record) => Encoding.UTF8.GetBytes(JsonSerializer.Serialize(new Signed
    {
        SchemaVersion = record.SchemaVersion, RecordId = record.RecordId, Decision = record.Decision, Provider = record.Provider, Model = record.Model, PromptSha256 = record.PromptSha256,
        ApprovedBy = [.. record.ApprovedBy], ApprovedAt = record.ApprovedAt, Scope = record.Scope, Evidence = record.Evidence,
    }, Compact));

    private sealed class Signed
    {
        public int SchemaVersion { get; set; }
        public string? RecordId { get; set; }
        public string? Decision { get; set; }
        public string? Provider { get; set; }
        public string? Model { get; set; }
        public string? PromptSha256 { get; set; }
        public List<string> ApprovedBy { get; set; } = [];
        public DateTime? ApprovedAt { get; set; }
        public string? Scope { get; set; }
        public ActivationEvidence Evidence { get; set; } = new();
    }

    private static string Key(string name) => name.Trim().ToLowerInvariant();

    private static bool TryImport(string? base64, out ECDsa? key)
    {
        key = null;
        try
        {
            var ecdsa = ECDsa.Create();
            ecdsa.ImportSubjectPublicKeyInfo(Convert.FromBase64String(base64 ?? ""), out _);
            if (ecdsa.KeySize != 256) { ecdsa.Dispose(); return false; }
            key = ecdsa; return true;
        }
        catch (Exception ex) when (ex is CryptographicException or FormatException or ArgumentException) { return false; }
    }

    /// <summary>Adds problems for every way the signatures fail to authenticate the record. At least two different trusted approvers must have signed, and the names the record lists must be exactly those signers.</summary>
    public static void Verify(ActivationRecord record, AiOptions options, List<string> problems)
    {
        var trusted = new Dictionary<string, (string Name, string PublicKey)>();
        foreach (var approver in options.ActivationApprovers)
            if (!string.IsNullOrWhiteSpace(approver.Name) && TryImport(approver.PublicKey, out var probe)) { probe!.Dispose(); trusted[Key(approver.Name)] = (approver.Name.Trim(), approver.PublicKey!); }
        if (trusted.Count == 0) { problems.Add("ACTIVATION_TRUST_NOT_CONFIGURED: no approver public keys are configured (Ai:ActivationApprovers), so no record can be authenticated."); return; }
        if (trusted.Values.Select(t => t.PublicKey).Distinct().Count() != trusted.Count) { problems.Add("ACTIVATION_TRUST_INVALID: two approvers share one key."); return; }
        if (record.Signatures.Count == 0) { problems.Add("ACTIVATION_SIGNATURE_MISSING: the record carries no signatures."); return; }

        var payload = Payload(record);
        var signers = new HashSet<string>();
        foreach (var signature in record.Signatures)
        {
            if (string.IsNullOrWhiteSpace(signature.Name) || !trusted.TryGetValue(Key(signature.Name), out var approver)) { problems.Add("ACTIVATION_SIGNER_UNTRUSTED: a signature is from someone who is not a configured approver."); continue; }
            if (signature.Algorithm != Algorithm) { problems.Add("ACTIVATION_SIGNATURE_INVALID: unsupported signature algorithm."); continue; }
            var valid = false;
            if (TryImport(approver.PublicKey, out var key))
                using (key)
                    try { valid = key!.VerifyData(payload, Convert.FromBase64String(signature.Value ?? ""), HashAlgorithmName.SHA256); } catch (Exception ex) when (ex is FormatException or CryptographicException) { valid = false; }
            if (!valid) { problems.Add("ACTIVATION_SIGNATURE_INVALID: a signature does not match the record (it was changed after signing, or signed with another key)."); continue; }
            signers.Add(Key(signature.Name));
        }
        if (signers.Count < 2) problems.Add("ACTIVATION_SIGNERS: at least two different configured approvers must have signed the record.");
        var listed = record.ApprovedBy.Where(n => !string.IsNullOrWhiteSpace(n)).Select(Key).ToHashSet();
        if (signers.Count >= 2 && !listed.SetEquals(signers)) problems.Add("ACTIVATION_SIGNERS: the approvers named in the record are not exactly the people who signed it.");
    }

    // ---------------------------------------------------------------- commands for the approvers (run on their own machines)
    public static bool IsKeygen(string[] args) => args.Contains("--ai-activation-keygen");
    public static bool IsSign(string[] args) => args.Contains("--ai-activation-sign");

    private static string? Arg(string[] args, string name) { var i = Array.IndexOf(args, name); return i >= 0 && i + 1 < args.Length ? args[i + 1] : null; }

    /// <summary>`--ai-activation-keygen --name LABEL --out-dir DIR`: makes a key pair for one approver. The private key file is created once, never overwritten; the public key is printed for the deployment configuration.</summary>
    public static async Task<int> KeygenAsync(string[] args, TextWriter output)
    {
        var name = Arg(args, "--name"); var dir = Arg(args, "--out-dir");
        if (string.IsNullOrWhiteSpace(name) || string.IsNullOrWhiteSpace(dir) || name.Any(ch => !(char.IsLetterOrDigit(ch) || ch is '-' or '_' or '.'))) { await output.WriteLineAsync("Usage: --ai-activation-keygen --name <label: letters, digits, - _ .> --out-dir <folder outside the repository>"); return 2; }
        var repoGuess = Path.GetFullPath(dir);
        if (Directory.Exists(Path.Combine(repoGuess, ".git"))) { await output.WriteLineAsync("Refusing to write a private key into a git repository. Choose a private folder."); return 2; }
        Directory.CreateDirectory(dir);
        var path = Path.Combine(dir, name + ".private.pem");
        if (File.Exists(path)) { await output.WriteLineAsync("A key file with that name already exists; nothing was overwritten."); return 2; }
        using var key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        await using (var stream = new FileStream(path, FileMode.CreateNew, FileAccess.Write)) await stream.WriteAsync(Encoding.ASCII.GetBytes(key.ExportPkcs8PrivateKeyPem() + "\n"));
        await output.WriteLineAsync($"Private key written to {path}. Keep it secret and never commit or send it; whoever holds it can sign as {name}.");
        await output.WriteLineAsync("Public key (put it in the deployment configuration, not in the content folder):");
        await output.WriteLineAsync($"  Ai__ActivationApprovers__N__Name = {name}");
        await output.WriteLineAsync($"  Ai__ActivationApprovers__N__PublicKey = {Convert.ToBase64String(key.ExportSubjectPublicKeyInfo())}");
        return 0;
    }

    /// <summary>`--ai-activation-sign RECORD --name NAME --key PRIVATE.pem --confirm RECORD_ID`: signs the record as NAME. The record must already list NAME in approvedBy; the id must be typed so that signing is deliberate.</summary>
    public static async Task<int> SignAsync(string[] args, TextWriter output)
    {
        var i = Array.IndexOf(args, "--ai-activation-sign");
        var recordPath = i + 1 < args.Length && !args[i + 1].StartsWith("--") ? args[i + 1] : null;
        var name = Arg(args, "--name"); var keyPath = Arg(args, "--key"); var confirm = Arg(args, "--confirm");
        if (recordPath is null || string.IsNullOrWhiteSpace(name) || keyPath is null) { await output.WriteLineAsync("Usage: --ai-activation-sign <record.json> --name <your name as listed in approvedBy> --key <your private.pem> --confirm <the record id>"); return 2; }
        if (!File.Exists(recordPath) || !File.Exists(keyPath)) { await output.WriteLineAsync("The record or the key file was not found. Nothing was signed."); return 2; }
        ActivationRecord? record;
        try { record = JsonSerializer.Deserialize<ActivationRecord>(await File.ReadAllTextAsync(recordPath), Strict); }
        catch (JsonException) { await output.WriteLineAsync("The record is not valid. Nothing was signed."); return 2; }
        if (record is null || record.Decision != "APPROVED_FOR_USE" || string.IsNullOrWhiteSpace(record.RecordId)) { await output.WriteLineAsync("Only a record whose decision is APPROVED_FOR_USE and that has an id can be signed. Nothing was signed."); return 2; }
        if (!record.ApprovedBy.Any(n => Key(n) == Key(name))) { await output.WriteLineAsync("The record does not list you in approvedBy; add your name first (that changes the record, so everyone signs after the names are final). Nothing was signed."); return 2; }
        await output.WriteLineAsync($"You are about to sign: record {record.RecordId}: provider {record.Provider}, model {record.Model}, prompt {record.PromptSha256}, approvers {string.Join(", ", record.ApprovedBy)}.");
        await output.WriteLineAsync($"Evidence hashes: library {record.Evidence.Library?.Sha256}, gates {record.Evidence.Gates?.Sha256}, hold-out {record.Evidence.HoldoutDataset?.Sha256}, benchmark {record.Evidence.BenchmarkReport?.Sha256}.");
        if (!string.Equals(confirm, record.RecordId, StringComparison.Ordinal)) { await output.WriteLineAsync("Signing needs --confirm with the exact record id, to show you chose to. Nothing was signed."); return 2; }
        using var key = ECDsa.Create();
        try { key.ImportFromPem(await File.ReadAllTextAsync(keyPath)); } catch (Exception ex) when (ex is CryptographicException or ArgumentException) { await output.WriteLineAsync("The key file is not a private key. Nothing was signed."); return 2; }
        if (key.KeySize != 256) { await output.WriteLineAsync("The key is not an ECDSA P-256 key. Nothing was signed."); return 2; }
        var signature = key.SignData(Payload(record), HashAlgorithmName.SHA256);
        record.Signatures.RemoveAll(s => s.Name is not null && Key(s.Name) == Key(name));
        record.Signatures.Add(new ActivationSignature { Name = name.Trim(), Algorithm = Algorithm, Value = Convert.ToBase64String(signature) });
        await File.WriteAllTextAsync(recordPath, JsonSerializer.Serialize(record, Pretty) + "\n", new UTF8Encoding(false));
        await output.WriteLineAsync($"Signed as {name.Trim()}. The record now has {record.Signatures.Count} signature(s); the policy needs two different configured approvers.");
        return 0;
    }
}
