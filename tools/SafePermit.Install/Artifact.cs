using System.Diagnostics;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using SafePermit.Data;

namespace SafePermit.Install;

/// <summary>What an approval refers to: one commit, one build of the application, one forward script. Written by <c>artifact</c>, never edited by hand.</summary>
public sealed record Manifest(string Commit, string[] Migrations, string ScriptFile, string ScriptSha256, string ForwardContentSha256, string RollbackStepSha256,
    string WebAssemblySha256, string DataAssemblySha256, string EfVersion);

/// <summary>
/// Provenance. The forward script alone cannot tell the corrected migration #11 from the one of commit 3b5f3e0: only <c>Down</c> differs, and <c>Down</c> runs from whatever build is in use.
/// So the build is identified as well: both scripts it generates must equal the pinned content, and the application assemblies must be the ones the manifest names.
/// </summary>
public static class Artifact
{
    public const string RevisionsMigration = "20261202214849_AddIsolationPlanRevisions", Head = "20261204162114_AddIsolationPlanRetentionGuard";

    public static readonly string[] Chain =
    [
        "20261106094614_InitialCreate", "20261106105531_AddPermitTypeControlLevel", "20261106143134_AddCompletionReportNotes", "20261106165149_AddOnlinePayments",
        "20261106185442_AddTaskMeetings", "20261106203634_AddEmailOutbox", "20261108181636_AddInertPtwPolicies", "20261108192251_AddPtwReadinessFoundation",
        "20261201113604_AddSimopsAdvisoryNotices", RevisionsMigration, Head,
    ];

    /// <summary>
    /// Reviewed migrations of this build that come after the tool's target (<see cref="Head"/>): feature migrations (<see cref="Data.Migrations.FeatureMigrations"/>)
    /// that only a switched-off feature needs. The tool never applies them (its scripts stop at <see cref="Head"/>, so both pins are unchanged) and refuses a
    /// database that already has them (its history is then no beginning of <see cref="Chain"/>). Any other migration is still unknown.
    /// </summary>
    public static readonly string[] BeyondTarget = [.. Data.Migrations.FeatureMigrations.All.Select(m => m.Migration)];

    /// <summary>SHA-256 of the generated SQL with line endings normalised: the idempotent forward script 0 to #11, and the single rollback step #11 to #10 (which holds the seal).</summary>
    // EF 10.0.16 changes only ProductVersion values from the reviewed 10.0.14 script.
    // The compatibility regression pins that full byte-level relationship; rollback is unchanged.
    public const string ForwardPin = "bfa442dd6e7ae470dff283ea3b6f7cf3d52aeb430f60d4493776c180f3f21e4b", RollbackStepPin = "6f73b60e27e523aa5c5910b03a5db4360238923cebd35b5993dfaeb07f7a9669";

    private const string UncorrectedSeal = "sealed_by_rollback int NOT NULL", CorrectedSeal = "AS (CONVERT(int, ''sealed_by_rollback:'' + id)) PERSISTED NOT NULL";

    public static string Sha256(byte[] bytes) => Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant();
    public static string FileSha256(string file) => File.Exists(file) ? Sha256(File.ReadAllBytes(file)) : throw new RefusedException("FILE_MISSING", "Not found: " + file);
    public static string ContentSha256(string sql) => Sha256(Encoding.UTF8.GetBytes(sql.TrimStart('\uFEFF').Replace("\r\n", "\n").TrimEnd() + "\n"));

    private static SafePermitDbContext Context() => new(new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer("Server=(local);Database=SafePermit_Design_Only;Trusted_Connection=True").Options);

    /// <summary>Generated in memory by this build; nothing connects.</summary>
    public static (string Forward, string RollbackStep, string[] Migrations) Generate()
    {
        using var db = Context();
        var migrator = db.GetService<IMigrator>();
        return (migrator.GenerateScript(Migration.InitialDatabase, Head, MigrationsSqlGenerationOptions.Idempotent), migrator.GenerateScript(Head, RevisionsMigration), [.. db.Database.GetMigrations()]);
    }

    /// <summary>The verdict on a pair of generated scripts. Null means recognised.</summary>
    public static string? Problem(string forward, string rollbackStep, IReadOnlyList<string> migrations)
    {
        if (rollbackStep.Contains(UncorrectedSeal, StringComparison.OrdinalIgnoreCase)) return "UNCORRECTED_SEAL";
        if (!migrations.SequenceEqual([.. Chain, .. BeyondTarget])) return "UNKNOWN_MIGRATION_CHAIN";
        if (!rollbackStep.Contains(CorrectedSeal, StringComparison.Ordinal) || ContentSha256(rollbackStep) != RollbackStepPin) return "UNRECOGNIZED_ROLLBACK_STEP";
        return ContentSha256(forward) == ForwardPin ? null : "UNRECOGNIZED_FORWARD_SCRIPT";
    }

    /// <summary>The commit the .NET SDK embedded in an assembly at build time. It says nothing about uncommitted edits; <c>artifact</c> checks those separately.</summary>
    public static string EmbeddedCommit(Assembly assembly)
    {
        var version = assembly.GetCustomAttribute<AssemblyInformationalVersionAttribute>()?.InformationalVersion ?? "";
        var plus = version.IndexOf('+');
        return plus < 0 ? "" : version[(plus + 1)..];
    }

    /// <summary>Both application assemblies in the folder must carry the commit of this tool. This identifies the commit, not the bytes; <see cref="Verify"/> also compares hashes.</summary>
    public static void RequireSameCommit(string appDirectory)
    {
        var commit = BuildCommit();
        foreach (var name in new[] { "SafePermit.Web.dll", "SafePermit.Data.dll" })
        {
            var file = Path.Combine(appDirectory, name);
            var version = File.Exists(file) ? FileVersionInfo.GetVersionInfo(file).ProductVersion ?? "" : "";
            if (!version.EndsWith("+" + commit, StringComparison.Ordinal)) throw new RefusedException("APPLICATION_BUILD", name + " in the application folder is missing or is not built from commit " + commit + ". It was not started.");
        }
    }

    public static string BuildCommit()
    {
        var data = EmbeddedCommit(typeof(SafePermitDbContext).Assembly);
        if (data.Length != 40 || data != EmbeddedCommit(typeof(Artifact).Assembly)) throw new RefusedException("BUILD_COMMIT", "This build does not carry one commit for the tool and the data assembly. Rebuild from a clean checkout.");
        return data;
    }

    /// <summary>Git, read only: the current commit and whatever differs from it in the source and tool folders.</summary>
    public static (string Head, string[] Changes) Revision(string repository)
    {
        string Git(params string[] arguments)
        {
            var start = new ProcessStartInfo("git") { WorkingDirectory = repository, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
            foreach (var argument in arguments) start.ArgumentList.Add(argument);
            using var process = Process.Start(start)!;
            var error = process.StandardError.ReadToEndAsync(); var output = process.StandardOutput.ReadToEnd(); process.WaitForExit();
            return process.ExitCode == 0 ? output : throw new RefusedException("REVISION", "git " + arguments[0] + " failed: " + error.Result.Trim());
        }
        return (Git("rev-parse", "HEAD").Trim(), Git("status", "--porcelain", "--untracked-files=all", "--", "src", "tools", "dotnet-tools.json").Split('\n', StringSplitOptions.RemoveEmptyEntries));
    }

    public static Manifest Create(string appDirectory, string outDirectory, (string Head, string[] Changes) revision)
    {
        var commit = BuildCommit();
        if (revision.Changes.Length > 0) throw new RefusedException("SOURCE_NOT_CLEAN", "Uncommitted changes in src or tools: " + string.Join("; ", revision.Changes.Take(5)));
        if (revision.Head != commit) throw new RefusedException("BUILD_COMMIT", $"The build is of {commit}, the checkout is at {revision.Head}. Rebuild.");
        var (forward, rollbackStep, migrations) = Generate();
        if (Problem(forward, rollbackStep, migrations) is { } problem) throw new RefusedException(problem, "This build does not produce the recognised scripts.");
        var web = FileSha256(Path.Combine(appDirectory, "SafePermit.Web.dll"));
        var data = FileSha256(Path.Combine(appDirectory, "SafePermit.Data.dll"));
        if (data != FileSha256(typeof(SafePermitDbContext).Assembly.Location)) throw new RefusedException("APPLICATION_BUILD", "The application folder holds a different SafePermit.Data.dll from the one this tool was built with.");
        Directory.CreateDirectory(outDirectory);
        var script = Path.Combine(outDirectory, "install-0-to-11.sql");
        var bytes = new UTF8Encoding(true).GetPreamble().Concat(Encoding.UTF8.GetBytes(forward)).ToArray();
        using (var stream = new FileStream(script, FileMode.CreateNew)) stream.Write(bytes);
        var manifest = new Manifest(commit, migrations, Path.GetFileName(script), Sha256(bytes), ContentSha256(forward), ContentSha256(rollbackStep), web, data,
            typeof(DbContext).Assembly.GetName().Version!.ToString());
        Json.WriteNew(Path.Combine(outDirectory, "manifest.json"), manifest);
        return manifest;
    }

    /// <summary>Everything about the artifact that must hold before it is executed. Returns the approved script bytes, read once.</summary>
    public static byte[] Verify(string artifactDirectory, string appDirectory, Approval approval)
    {
        var manifest = Json.Read<Manifest>(Path.Combine(artifactDirectory, "manifest.json"), "MANIFEST");
        var commit = BuildCommit();
        if (manifest.Commit != commit || approval.Commit != commit) throw new RefusedException("COMMIT_MISMATCH", $"Approval ({approval.Commit}), manifest ({manifest.Commit}) and this build ({commit}) must name one commit.");
        var (forward, rollbackStep, migrations) = Generate();
        if (Problem(forward, rollbackStep, migrations) is { } problem) throw new RefusedException(problem, "This build does not produce the recognised scripts.");
        if (manifest.ScriptFile != Path.GetFileName(manifest.ScriptFile)) throw new RefusedException("MANIFEST", "The script must lie in the artifact folder.");
        var file = Path.Combine(artifactDirectory, manifest.ScriptFile);
        if (!File.Exists(file)) throw new RefusedException("FILE_MISSING", "Not found: " + file);
        var bytes = File.ReadAllBytes(file);
        var hash = Sha256(bytes);
        if (hash != manifest.ScriptSha256 || hash != approval.ScriptSha256) throw new RefusedException("SCRIPT_HASH", "The script file does not have the approved SHA-256.");
        if (ContentSha256(Encoding.UTF8.GetString(bytes)) != ForwardPin) throw new RefusedException("SCRIPT_CONTENT", "The script is not the forward script of this build, whatever hash was approved.");
        foreach (var (name, expected, approved) in new[] { ("SafePermit.Web.dll", manifest.WebAssemblySha256, approval.WebAssemblySha256), ("SafePermit.Data.dll", manifest.DataAssemblySha256, approval.DataAssemblySha256) })
        {
            var actual = FileSha256(Path.Combine(appDirectory, name));
            if (actual != expected || actual != approved) throw new RefusedException("APPLICATION_BUILD", name + " in the application folder is not the approved build.");
        }
        return bytes;
    }
}

public static class Json
{
    private static readonly JsonSerializerOptions Options = new() { PropertyNamingPolicy = JsonNamingPolicy.CamelCase, WriteIndented = true, UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    public static string Write<T>(T value) => JsonSerializer.Serialize(value, Options);
    public static void WriteNew<T>(string file, T value)
    {
        using var writer = new StreamWriter(new FileStream(file, FileMode.CreateNew), new UTF8Encoding(false));
        writer.Write(Write(value));
    }
    public static T Read<T>(string file, string code) where T : class
    {
        if (!File.Exists(file)) throw new RefusedException(code, "Not found: " + file);
        try { return JsonSerializer.Deserialize<T>(File.ReadAllText(file), Options) ?? throw new RefusedException(code, "Empty file: " + file); }
        catch (JsonException error) { throw new RefusedException(code, $"{file} is not valid: {error.Message}"); }
    }
}
