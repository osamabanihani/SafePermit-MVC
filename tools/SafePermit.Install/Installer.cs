using System.Diagnostics;
using Microsoft.Data.SqlClient;

namespace SafePermit.Install;

public sealed record ProcessResult(int Exit, string Output);

/// <summary>What was found after an operation. <c>Status</c> is INSTALLED or VERIFIED only when every check passed, whatever any process exit code was.</summary>
public sealed record Receipt(
    string Status, string[] Problems, string Server, string Database, string Commit, string ScriptSha256, string InstallerLogin,
    string StartKind, string[] HistoryBefore, string[] HistoryAfter, int? SqlcmdExit, string SchemaSha256, string RuntimeVerification, string Activation, string At, string? InstallerSid = null);

public static class Installer
{
    public const string Installed = "INSTALLED", Verified = "VERIFIED", Failed = "FAILED";
    public const string StructuredSwitch = "Safety:StructuredIsolation:Enabled", DurableSwitch = "SimopsAdvisory:Durable:Enabled";
    private const string NotActivated = "Not activated. This tool never changes a switch; activation needs its own approval.";
    private const string RuntimeOpen = "NOT VERIFIED. Run verify-runtime with the connection of the service, a stated R-8 policy and the service's own identity report (document 78).";

    public static string SwitchLine(string key) => $"[PASS] Installation switch {key} is explicitly false.";
    /// <summary>
    /// The application reports either every migration applied, or (<see cref="RequiredMigrationsLine"/>) every migration applied except feature migrations
    /// beyond this tool's target whose feature is switched off. A switched-on feature without its migration is reported as a migration not applied.
    /// </summary>
    public const string RequiredMigrationsLine = "[PASS] All required migrations are applied.";
    public static bool HasMigrationsLine(string output) => HasLine(output, MigrationsLine) || HasLine(output, RequiredMigrationsLine);
    public const string MigrationsLine = "[PASS] All migrations are applied.", GuardLine = "[PASS] The structured isolation plan retention guard is present and verified.";

    public static async Task<ProcessResult> RunAsync(string file, IEnumerable<string> arguments, string directory, IReadOnlyDictionary<string, string>? environment = null)
    {
        var start = new ProcessStartInfo(file) { WorkingDirectory = directory, RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false };
        foreach (var argument in arguments) start.ArgumentList.Add(argument);
        foreach (var (key, value) in environment ?? new Dictionary<string, string>()) start.Environment[key] = value;
        using var process = Process.Start(start)!;
        var output = process.StandardOutput.ReadToEndAsync(); var error = process.StandardError.ReadToEndAsync();
        using var limit = new CancellationTokenSource(TimeSpan.FromMinutes(20));
        try { await process.WaitForExitAsync(limit.Token); }
        catch (OperationCanceledException) { process.Kill(true); return new ProcessResult(-1, "timed out and was stopped"); }
        return new ProcessResult(process.ExitCode, await output + await error);
    }

    /// <summary>Runs a read-only check mode of the application build, with the configuration that build sees in this process's environment.</summary>
    private static Task<ProcessResult> ApplicationAsync(string appDirectory, string appEnvironment, string connection, string mode)
    {
        // A build that does not know a check mode would start the web application and its background work instead. Only the build of this commit is ever started.
        Artifact.RequireSameCommit(appDirectory);
        return RunAsync("dotnet", [Path.Combine(appDirectory, "SafePermit.Web.dll"), mode], appDirectory, new Dictionary<string, string>
        {
            ["ASPNETCORE_ENVIRONMENT"] = appEnvironment, ["DOTNET_ENVIRONMENT"] = appEnvironment, ["ConnectionStrings__SafePermit"] = connection,
        });
    }

    private static bool HasLine(string output, string line) => output.Split('\n').Any(l => l.TrimEnd('\r') == line);

    private static async Task RequireSwitchesAsync(Target target, string appDirectory, string appEnvironment, params string[] keys)
    {
        var check = await ApplicationAsync(appDirectory, appEnvironment, target.ConnectionString, "--check-installation-switches");
        var open = keys.Where(key => !HasLine(check.Output, SwitchLine(key))).ToArray();
        if (open.Length > 0) throw new RefusedException("SWITCH_NOT_DISABLED", "The application configuration does not set these explicitly to false: " + string.Join(", ", open) + ".");
    }

    /// <summary>
    /// Executes the approved script once, after every check, and then judges the database itself. It never runs a rollback, never drops or repairs anything, and never retries.
    /// <paramref name="beforeExecute"/> exists so that tests can change the disposable database between the checks and the execution.
    /// </summary>
    public static async Task<Receipt> ApplyAsync(Target target, string approvalFile, string artifactDirectory, string appDirectory, string evidenceDirectory, string confirm, Func<Task>? beforeExecute = null)
    {
        if (confirm != target.Database) throw new RefusedException("NOT_CONFIRMED", "Repeat the exact database name with --confirm.");
        var approval = Json.Read<Approval>(approvalFile, "APPROVAL");
        var script = Artifact.Verify(artifactDirectory, appDirectory, approval);
        await RequireSwitchesAsync(target, appDirectory, approval.AppEnvironment, StructuredSwitch, DurableSwitch);
        var facts = await TargetReader.ReadAsync(target);
        var state = Preflight.ForApply(facts, approval, target);
        if (!state.Ok) throw new RefusedException(state.Problems[0].Code, string.Join(Environment.NewLine, state.Problems.Select(p => $"{p.Code}: {p.Message}")));
        if (Directory.Exists(evidenceDirectory) && Directory.EnumerateFileSystemEntries(evidenceDirectory).Any()) throw new RefusedException("EVIDENCE_NOT_EMPTY", "Use a new evidence folder; earlier evidence is never overwritten.");
        Directory.CreateDirectory(evidenceDirectory);

        if (state.Kind == StartKind.Installed)   // nothing to apply: verification only
        {
            var seen = await JudgeAsync(target, appDirectory, approval.AppEnvironment, null);
            return Record(evidenceDirectory, new Receipt(seen.Problems.Count == 0 ? Verified : Failed, [.. seen.Problems], target.Server, target.Database, approval.Commit, approval.ScriptSha256, facts.Login,
                state.Kind.ToString(), facts.History, seen.Facts.History, null, seen.Facts.SchemaSha256, RuntimeOpen, NotActivated, Now(), facts.LoginSid));
        }

        var baseline = await TargetReader.DataAsync(target);
        Json.WriteNew(Path.Combine(evidenceDirectory, "facts-before.json"), facts);
        Json.WriteNew(Path.Combine(evidenceDirectory, "data-before.json"), baseline);
        var copy = Path.Combine(evidenceDirectory, "executed.sql");
        using (var stream = new FileStream(copy, FileMode.CreateNew)) stream.Write(script);   // the bytes that were verified are the bytes that run
        if (beforeExecute is not null) await beforeExecute();

        // -b stops at the first error; -I sets QUOTED_IDENTIFIER (the filtered index and the guard need it); -X and -x switch off sqlcmd's own commands and variables.
        var run = await RunAsync("sqlcmd", ["-S", target.Server, "-d", target.Database, "-E", .. target.TrustServerCertificate ? ["-C"] : Array.Empty<string>(), "-b", "-I", "-X", "-x", "-i", copy], evidenceDirectory);
        File.WriteAllText(Path.Combine(evidenceDirectory, "sqlcmd.log"), run.Output);

        (Facts Facts, List<string> Problems) after;
        try { after = await JudgeAsync(target, appDirectory, approval.AppEnvironment, (baseline, state.Pending)); }
        catch (Exception failure) when (failure is SqlException or RefusedException or IOException)
        {
            return Record(evidenceDirectory, new Receipt(Failed, [$"sqlcmd ended with exit code {run.Exit}.", "The result could not be verified: " + failure.Message, "Nothing was rolled back or repaired. Keep both switches off and the application stopped, and inspect the database."],
                target.Server, target.Database, approval.Commit, approval.ScriptSha256, facts.Login, state.Kind.ToString(), facts.History, [], run.Exit, "", RuntimeOpen, NotActivated, Now(), facts.LoginSid));
        }
        var problems = after.Problems.ToList();
        if (run.Exit != 0) problems.Insert(0, $"sqlcmd ended with exit code {run.Exit}; see sqlcmd.log.");
        var next = problems.Count == 0 ? [] : new[] { $"History now holds {after.Facts.History.Length} migration(s). Nothing was rolled back or repaired. Keep both switches off and the application stopped, remove the cause, and approve again from the observed state." };
        return Record(evidenceDirectory, new Receipt(problems.Count == 0 ? Installed : Failed, [.. problems, .. next], target.Server, target.Database, approval.Commit, approval.ScriptSha256, facts.Login,
            state.Kind.ToString(), facts.History, after.Facts.History, run.Exit, after.Facts.SchemaSha256, RuntimeOpen, NotActivated, Now(), facts.LoginSid));
    }

    private static string Now() => DateTimeOffset.UtcNow.ToString("O");
    private static Receipt Record(string directory, Receipt receipt) { Json.WriteNew(Path.Combine(directory, "receipt.json"), receipt); return receipt; }

    /// <summary>The installed state, read from the database and confirmed by the application's own deployment check under the installer identity.</summary>
    private static async Task<(Facts Facts, List<string> Problems)> JudgeAsync(Target target, string appDirectory, string appEnvironment, (IReadOnlyDictionary<string, TableData> Data, string[] Applied)? baseline)
    {
        var facts = await TargetReader.ReadAsync(target);
        var state = Preflight.Assess(facts);
        var problems = state.Problems.Where(p => p.Code != "OTHER_SESSIONS").Select(p => $"{p.Code}: {p.Message}").ToList();
        if (state.Kind != StartKind.Installed) problems.Add($"NOT_INSTALLED: the history holds {facts.History.Length} migration(s), not the full chain.");
        if (!facts.DatabaseTriggers.SequenceEqual([Data.Migrations.AddIsolationPlanRetentionGuard.GuardTrigger])) problems.Add("GUARD: the retention guard is not the one database-level trigger.");
        if (baseline is { } before) problems.AddRange(await DataProblemsAsync(target, before.Data, before.Applied));
        if (state.Kind == StartKind.Installed)
        {
            var check = await ApplicationAsync(appDirectory, appEnvironment, target.ConnectionString, "--verify-deployment");
            if (!HasMigrationsLine(check.Output) || !HasLine(check.Output, GuardLine)) problems.Add("DEPLOYMENT_CHECK: the application's check did not report all migrations applied and the guard verified.");
        }
        return (facts, problems);
    }

    /// <summary>Every row that existed must be unchanged. The only additions are those the approved migrations make themselves.</summary>
    private static async Task<List<string>> DataProblemsAsync(Target target, IReadOnlyDictionary<string, TableData> before, string[] applied)
    {
        var problems = new List<string>();
        var s5 = applied.Contains("20261108192251_AddPtwReadinessFoundation");
        var after = await TargetReader.DataAsync(target, before);
        foreach (var (table, old) in before)
        {
            if (!after.TryGetValue(table, out var now)) { problems.Add($"DATA: {table} or one of its columns is gone."); continue; }
            var remaining = now.Rows.GroupBy(r => r).ToDictionary(g => g.Key, g => g.Count());
            var lost = 0;
            foreach (var row in old.Rows) if (remaining.TryGetValue(row, out var n) && n > 0) remaining[row] = n - 1; else lost++;
            var added = remaining.Values.Sum();
            if (lost > 0) problems.Add($"DATA: {lost} existing row(s) of {table} are missing or changed.");
            if (added > 0 && !(s5 && table == "dbo.permissions" && added <= 4)) problems.Add($"DATA: {added} unexpected row(s) were added to {table}.");
        }
        var all = await TargetReader.DataAsync(target);
        var s5Now = (await TargetReader.ReadAsync(target)).History.Contains("20261108192251_AddPtwReadinessFoundation");
        foreach (var (table, now) in all.Where(t => !before.ContainsKey(t.Key)))
        {
            // On an empty database every table is new; only S5's reference rows may be in them.
            var allowed = table == "dbo.permissions" && s5 ? 4
                : table == "dbo.organization_lifecycle_settings" && s5 && before.TryGetValue("dbo.organizations", out var organizations) ? organizations.Rows.Length : 0;
            if (now.Rows.Length > allowed) problems.Add($"DATA: the new table {table} holds {now.Rows.Length} row(s).");
        }
        if (s5 && s5Now && all.ContainsKey("dbo.organization_lifecycle_settings") && await TargetReader.CountAsync(target, "SELECT COUNT_BIG(*) FROM dbo.organization_lifecycle_settings WHERE lifecycle_model<>N'LEGACY'") != 0)
            problems.Add("DATA: an organisation was not left on the LEGACY lifecycle.");
        return problems;
    }

    /// <summary>Read-only verification of an installed database under the identity running the tool.</summary>
    public static async Task<(bool Ok, string[] Problems, Facts Facts)> VerifyAsync(Target target, string appDirectory, string appEnvironment)
    {
        var seen = await JudgeAsync(target, appDirectory, appEnvironment, null);
        return (seen.Problems.Count == 0, [.. seen.Problems], seen.Facts);
    }

    /// <summary>
    /// Separate blocks, each with its own provenance (document 78): the identity observed on the runtime connection, its comparison with the installer, the application's schema and guard check under it,
    /// the privilege assessment against the R-8 policy input, and the operator-supplied service report. The connection string comes from the caller's environment and is never printed or stored.
    /// Only RUNTIME_CHECKS_COMPLETE is success; it is neither an installation approval nor an independent verification of the service.
    /// </summary>
    public static async Task<RuntimeReport> VerifyRuntimeAsync(Target target, string runtimeConnection, ReceiptClaim claim, string? policy, ServiceEvidence? service, string appDirectory, string appEnvironment)
    {
        var builder = new SqlConnectionStringBuilder(runtimeConnection);
        if (!builder.DataSource.Equals(target.Server, StringComparison.OrdinalIgnoreCase) || !builder.InitialCatalog.Equals(target.Database, StringComparison.OrdinalIgnoreCase))
            throw new RefusedException("RUNTIME_TARGET", "The runtime connection names a different server or database from --server and --database.");
        builder.Pooling = false;
        ObservedIdentity? runtime = null;
        await using (var connection = new SqlConnection(builder.ConnectionString))
        {
            try { await connection.OpenAsync(); runtime = await TargetReader.ObserveAsync(connection); }
            catch (SqlException) { runtime = null; }
        }
        ObservedIdentity? installerNow;
        try { installerNow = await TargetReader.ObserveAsync(target); }
        catch (Exception failure) when (failure is SqlException or RefusedException) { installerNow = null; }
        var deployment = "UNVERIFIABLE"; var output = "";
        if (runtime is not null)
        {
            var check = await ApplicationAsync(appDirectory, appEnvironment, builder.ConnectionString, "--verify-deployment");
            output = check.Output; deployment = RuntimeVerification.JudgeDeployment(output);
        }
        return RuntimeVerification.Classify(runtime, installerNow, claim, deployment, policy, service, target.Database, output);
    }

    public sealed record Snapshot(string Server, string Database, string DatabaseCreated, string[] History, string SchemaSha256, SortedDictionary<string, TableData> Tables);

    public static async Task<Snapshot> SnapshotAsync(Target target)
    {
        var facts = await TargetReader.ReadAsync(target);
        return new Snapshot(target.Server, target.Database, facts.DatabaseCreated, facts.History, facts.SchemaSha256, await TargetReader.DataAsync(target));
    }

    /// <summary>
    /// Confirms a data-preserving soft rollback: the switch is explicitly off for this build, the schema and guard are untouched, and the plan and advisory tables hold what the earlier snapshot held.
    /// Read only. Other tables are listed when they differ, since the application may legitimately have been used.
    /// </summary>
    public static async Task<(bool Ok, string[] Problems, string[] OtherChanges)> SoftRollbackCheckAsync(Target target, Snapshot before, string appDirectory, string appEnvironment)
    {
        if (!before.Server.Equals(target.Server, StringComparison.OrdinalIgnoreCase) || !before.Database.Equals(target.Database, StringComparison.OrdinalIgnoreCase)) throw new RefusedException("SNAPSHOT_TARGET", "The snapshot is of another database.");
        await RequireSwitchesAsync(target, appDirectory, appEnvironment, StructuredSwitch);
        var now = await SnapshotAsync(target);
        var (ok, found, _) = await VerifyAsync(target, appDirectory, appEnvironment);
        var problems = ok ? [] : found.ToList();
        if (now.DatabaseCreated != before.DatabaseCreated) problems.Add("The database is not the one in the snapshot.");
        if (!now.History.SequenceEqual(before.History)) problems.Add("The migration history changed.");
        if (now.SchemaSha256 != before.SchemaSha256) problems.Add("The schema changed.");
        var changed = before.Tables.Keys.Union(now.Tables.Keys).Where(t => !before.Tables.TryGetValue(t, out var a) || !now.Tables.TryGetValue(t, out var b) || !a.Rows.SequenceEqual(b.Rows)).Order(StringComparer.Ordinal).ToList();
        foreach (var table in changed.Where(IsRetained)) problems.Add($"{table} differs from the snapshot.");
        return (problems.Count == 0, [.. problems], [.. changed.Where(t => !IsRetained(t))]);
        static bool IsRetained(string table) => table.StartsWith("dbo.isolation_plan_", StringComparison.Ordinal) || table.StartsWith("dbo.simops_advisory_", StringComparison.Ordinal);
    }
}
