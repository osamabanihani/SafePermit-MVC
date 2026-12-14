using System.Security.Cryptography;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafePermit.Install;

/// <summary>
/// One block of the runtime verification (document 78, section 2). <c>Provenance</c> says who produced the evidence; it is never folded into another block.
/// </summary>
public sealed record RuntimeBlock(string Id, string Name, string State, string Provenance, string[] Notes);

/// <summary>
/// The result of verify-runtime. <c>Category</c> is the worst of the blocks: FAILED (a check ran and the answer was no), INCOMPLETE (required evidence is missing or could not be verified),
/// POLICY_PENDING (every check that can run passed but a decision that is not the tool's to make has not been supplied), COMPLETE. Only COMPLETE is success.
/// </summary>
public sealed record RuntimeReport(string Status, string Category, string[] AlsoOpen, string Login, RuntimeBlock[] Blocks, string[] Limits, string? Policy, string ReceiptSha256, string? ServiceReportSha256, string DeploymentCheck);

/// <summary>What the receipt claims about the installer. The receipt is an unauthenticated file: this is a claim, not an observation.</summary>
public sealed record ReceiptClaim(string? Login, string? Sid, string Sha256);

/// <summary>What the operator supplied from the service itself (the output of the application's --report-runtime-identity, run by the service account). The tool records its hash and compares it; it cannot verify who produced it.</summary>
public sealed record ServiceEvidence(string Sha256, string? Database, string? OriginalSid, string? OriginalLogin);

public static class RuntimeVerification
{
    // Overall statuses. RUNTIME_VERIFIED and NOT_A_SEPARATE_IDENTITY of the first version no longer exist: they could be read as more than was checked.
    public const string Complete = "RUNTIME_CHECKS_COMPLETE", NotObserved = "RUNTIME_NOT_OBSERVED", NotSeparate = "RUNTIME_IDENTITY_NOT_SEPARATE", IdentityNotEstablished = "RUNTIME_IDENTITY_NOT_ESTABLISHED",
        GuardFailed = "RUNTIME_GUARD_FAILED", GuardNotVerified = "RUNTIME_GUARD_NOT_VERIFIED", PrivilegeIncomplete = "RUNTIME_PRIVILEGE_INCOMPLETE", PolicyPending = "RUNTIME_POLICY_PENDING",
        PrivilegeNotAccepted = "RUNTIME_PRIVILEGE_NOT_ACCEPTED", ConfigMismatch = "RUNTIME_CONFIG_MISMATCH", ConfigNotAttested = "RUNTIME_CONFIG_NOT_ATTESTED";
    public const string Failed = "FAILED", Incomplete = "INCOMPLETE", PolicyPendingCategory = "POLICY_PENDING", CompleteCategory = "COMPLETE";

    /// <summary>The R-8 policy input. There is no default: the DBA's decision is open (document 60), these are the only two values the tool understands.</summary>
    public const string RequireNoDdl = "require-no-ddl", RecordOnly = "record-only";

    public static readonly string[] Limits =
    [
        "Observed on one connection opened by this tool from the supplied connection string. It does not show which account, service or process uses that string.",
        "Rights through IMPERSONATE, server roles other than sysadmin, and rights on individual plan tables were not assessed.",
        "The deployed service configuration (its Windows account, its switches, its environment) is not observed by this tool; block E is only what the operator supplied.",
    ];

    public static string? ReadPolicy(string? value) => value switch
    {
        null => null,
        RequireNoDdl or RecordOnly => value,
        _ => throw new RefusedException("USAGE", $"--r8 accepts \"{RequireNoDdl}\" or \"{RecordOnly}\". There is no default.")
    };

    public static ReceiptClaim ClaimOf(Receipt receipt, string path) => new(receipt.InstallerLogin, receipt.InstallerSid, Sha256(File.ReadAllBytes(path)));

    /// <summary>Reads the operator's service report: the RUNTIME-IDENTITY line the application prints, or the JSON alone. Anything else is refused before any connection is opened.</summary>
    public static ServiceEvidence ReadServiceReport(string path)
    {
        if (!File.Exists(path)) throw new RefusedException("SERVICE_REPORT", "The service report file does not exist.");
        var bytes = File.ReadAllBytes(path); var text = System.Text.Encoding.UTF8.GetString(bytes);
        var line = text.Split('\n').Select(l => l.TrimEnd('\r')).FirstOrDefault(l => l.StartsWith("RUNTIME-IDENTITY ", StringComparison.Ordinal));
        var json = line is null ? text : line["RUNTIME-IDENTITY ".Length..];
        try
        {
            using var document = JsonDocument.Parse(json);
            string? Get(string name) => document.RootElement.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
            return new ServiceEvidence(Sha256(bytes), Get("database"), Get("originalSid"), Get("originalLogin"));
        }
        catch (JsonException) { throw new RefusedException("SERVICE_REPORT", "The service report is not the output of --report-runtime-identity."); }
    }

    public static string Sha256(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes));

    /// <summary>The application's check, read as three answers, never as two. Output that cannot be recognised is UNVERIFIABLE, not PASS and not a failure of the guard.</summary>
    public static string JudgeDeployment(string output)
    {
        var lines = output.Split('\n').Select(l => l.TrimEnd('\r')).ToArray();
        if ((lines.Contains(Installer.MigrationsLine) || lines.Contains(Installer.RequiredMigrationsLine)) && lines.Contains(Installer.GuardLine)) return "PASS";
        if (lines.Any(l => l.StartsWith("[FAIL] The database cannot be reached", StringComparison.Ordinal) || Regex.IsMatch(l, @"^\[FAIL\] \d+ migration\(s\) not applied"))) return "FAIL";
        var guard = lines.Where(l => l.Contains("retention guard:", StringComparison.Ordinal)).SelectMany(l => Regex.Matches(l, @"GUARD:[A-Z_]+").Select(m => m.Value)).Distinct().ToArray();
        if (guard.Any(g => g != "GUARD:UNVERIFIABLE")) return "FAIL";
        return "UNVERIFIABLE";
    }

    /// <summary>
    /// Pure: no connection, no process. Every block is judged from what it was given, and the overall result is the worst block, never the first or the most convenient.
    /// <paramref name="runtime"/> null means no connection could be observed. <paramref name="installerNow"/> is what this tool itself is on the target.
    /// </summary>
    public static RuntimeReport Classify(ObservedIdentity? runtime, ObservedIdentity? installerNow, ReceiptClaim claim, string deployment, string? policy, ServiceEvidence? service, string targetDatabase, string deploymentOutput = "")
    {
        var blocks = new List<RuntimeBlock>(); var open = new List<(string Category, string Status)>();
        void Add(string category, string status) => open.Add((category, status));

        // A. observed connection identity
        var observed = runtime is not null;
        blocks.Add(new("A", "Connection identity observed", observed ? "OBSERVED" : "NOT_OBSERVED", "observed by this tool on the connection it opened",
            observed ? [$"login {runtime!.Login}", runtime.Impersonated ? $"impersonated context; the authenticated login is {runtime.OriginalLogin}" : "not an impersonated context", $"database user {runtime.DatabaseUser}"] : ["the connection could not be opened or read"]));
        if (!observed) Add(Failed, NotObserved);

        // B. comparison with the installer identity
        var (state, notes) = observed ? CompareIdentity(runtime!, installerNow, claim) : ("INDETERMINATE", new[] { "no connection was observed" });
        blocks.Add(new("B", "Comparison with the installer identity", state, "SIDs observed by this tool; the receipt is an unauthenticated claim (hash recorded)", [.. notes]));
        if (state == "SAME") Add(Failed, NotSeparate); else if (state == "INDETERMINATE") Add(Incomplete, IdentityNotEstablished);

        // C. schema and guard under that connection
        blocks.Add(new("C", "Schema and guard", observed ? deployment : "UNVERIFIABLE", "the application's own deployment check run by this tool under the connection",
            deployment == "PASS" ? ["all migrations applied and the guard present and verified"] : deployment == "FAIL" ? ["the check reported a missing, disabled, altered or sealed guard, or migrations not applied"] : ["the check could not see enough to say; this is not the same as the guard being missing"]));
        if (observed && deployment == "FAIL") Add(Failed, GuardFailed); else if (!observed || deployment != "PASS") Add(Incomplete, GuardNotVerified);

        // D. runtime privilege assessment, against a policy that is an input and never a default
        var rights = runtime is null ? [] : new[] { runtime.CreateTable, runtime.AlterSchema, runtime.DdlTrigger, runtime.Control, runtime.DbOwner, runtime.DdlAdmin, runtime.Sysadmin };
        var privilege = runtime is null || rights.Any(r => r is null) ? "INCOMPLETE" : rights.Any(r => r == true) ? "DDL_CAPABLE" : "NO_DDL_OBSERVED";
        blocks.Add(new("D", "Runtime privilege assessment", privilege, "rights read by this tool on that connection",
            runtime is null ? ["not observed"] : [$"create table {Show(runtime.CreateTable)}, alter dbo {Show(runtime.AlterSchema)}, database DDL triggers {Show(runtime.DdlTrigger)}, control {Show(runtime.Control)}, db_owner {Show(runtime.DbOwner)}, db_ddladmin {Show(runtime.DdlAdmin)}, sysadmin {Show(runtime.Sysadmin)}"]));
        if (privilege == "INCOMPLETE") Add(Incomplete, PrivilegeIncomplete);
        if (policy is null) Add(PolicyPendingCategory, PolicyPending);
        else if (privilege == "DDL_CAPABLE" && policy == RequireNoDdl) Add(Failed, PrivilegeNotAccepted);
        blocks.Add(new("R-8", "Policy on service DDL rights", policy ?? "NOT_SUPPLIED", "an input of the operator, decided by the DBA; open in document 60, no default",
            [policy is null ? "no policy was supplied: the privilege result cannot be accepted or rejected" : policy == RecordOnly ? "rights are recorded and not judged; this is not approval of any right" : "any observed DDL right fails the check"]));

        // E. the deployed service
        var config = service is null ? "NOT_PROVIDED"
            : observed && runtime!.OriginalSid is { } sid && service.OriginalSid is { } reported && sid.Equals(reported, StringComparison.OrdinalIgnoreCase) && string.Equals(service.Database, targetDatabase, StringComparison.OrdinalIgnoreCase) ? "ATTESTED_MATCH" : "MISMATCH";
        blocks.Add(new("E", "Deployed service configuration", config, "OPERATOR-SUPPLIED evidence (hash recorded); not independently verified",
            config == "NOT_PROVIDED" ? ["no service report was supplied"] : config == "ATTESTED_MATCH" ? ["the report names the same login SID and database; whoever produced the report is not verified"] : ["the report does not name the same login SID and database as block A"]));
        if (config == "MISMATCH") Add(Failed, ConfigMismatch); else if (config == "NOT_PROVIDED") Add(Incomplete, ConfigNotAttested);

        var rank = new[] { Failed, Incomplete, PolicyPendingCategory };
        var category = open.Count == 0 ? CompleteCategory : rank.First(c => open.Any(o => o.Category == c));
        var status = open.Count == 0 ? Complete : open.First(o => o.Category == category).Status;
        var also = open.Select(o => o.Status).Where(s => s != status).Distinct().ToArray();
        return new RuntimeReport(status, category, also, runtime?.OriginalLogin ?? "unknown", [.. blocks], Limits, policy, claim.Sha256, service?.Sha256,
            string.Join("\n", deploymentOutput.Split('\n').Select(l => l.TrimEnd('\r')).Where(l => l.StartsWith('[') || l.StartsWith("RESULT"))));
    }

    private static string Show(bool? value) => value is null ? "unknown" : value.Value ? "yes" : "no";

    /// <summary>SEPARATE only when the runtime login's SID differs from this tool's own SID and from the SID the receipt claims, and the receipt's login name differs. A different name string alone is never enough.</summary>
    private static (string State, string[] Notes) CompareIdentity(ObservedIdentity runtime, ObservedIdentity? installerNow, ReceiptClaim claim)
    {
        if (runtime.Impersonated) return ("INDETERMINATE", ["the connection is an impersonated context (EXECUTE AS); it does not show a separately authenticated identity"]);
        if (runtime.OriginalSid is null) return ("INDETERMINATE", ["the SID of the runtime login could not be read"]);
        if (installerNow?.OriginalSid is { } mine && mine.Equals(runtime.OriginalSid, StringComparison.OrdinalIgnoreCase)) return ("SAME", ["the runtime login has the same SID as the identity running this tool"]);
        if (claim.Sid is { } claimed && claimed.Equals(runtime.OriginalSid, StringComparison.OrdinalIgnoreCase)) return ("SAME", ["the runtime login has the SID the receipt records for the installer"]);
        if (claim.Login is { } name && (name.Equals(runtime.OriginalLogin, StringComparison.OrdinalIgnoreCase) || name.Equals(runtime.Login, StringComparison.OrdinalIgnoreCase))) return ("SAME", ["the runtime login has the name the receipt records for the installer"]);
        if (installerNow?.OriginalSid is null) return ("INDETERMINATE", ["the identity running this tool could not be read, so there is nothing to compare the runtime SID with"]);
        if (claim.Sid is null) return ("INDETERMINATE", ["the receipt records only a login name for the installer; a different name string alone does not show a separate identity"]);
        return ("SEPARATE", ["the runtime SID differs from this tool's SID and from the installer SID in the receipt; the receipt itself is an unauthenticated claim"]);
    }
}
