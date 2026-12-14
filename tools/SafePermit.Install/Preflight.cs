using System.Text.RegularExpressions;

namespace SafePermit.Install;

/// <summary>
/// The operator's written approval of one installation. Every value is compared with what is observed; nothing here is inferred or defaulted.
/// <c>BackupReference</c>, <c>RestoreRehearsal</c> and <c>ApprovedBy</c> are recorded statements: the tool cannot verify them.
/// </summary>
public sealed record Approval(
    string Server, string Database, string ServerName, string MachineName, string ProductVersion, string Edition, string DatabaseCreated, string RecoveryModel,
    string[] StartingHistory, string[] MigrationsToApply, string Commit, string ScriptSha256, string WebAssemblySha256, string DataAssemblySha256,
    string AppEnvironment, string BackupReference, string RestoreRehearsal, string ApprovedBy, string? Recovery = null);

public enum StartKind { Unsupported, Empty, Upgrade, Installed, UnsealedTen, CorrectedSealTen }

public sealed record Assessment(StartKind Kind, string[] Pending, IReadOnlyList<(string Code, string Message)> Problems)
{
    public bool Ok => Problems.Count == 0;
}

/// <summary>Judges what was read. Pure: no connection, so that cases no disposable identity can produce (missing permissions, other versions) are testable.</summary>
public static class Preflight
{
    public const int TestedMajorVersion = 17, TestedCompatibilityLevel = 170;
    public const string RecoveryUnsealed = "UNSEALED_10", RecoveryCorrectedSeal = "CORRECTED_SEAL_10";
    private static readonly string[] PlanTables = ["isolation_plan_points", "isolation_plan_revisions"];

    /// <summary>Schema hash expected for each supported position in the chain, as created by this build's migrations on the tested platform.</summary>
    public static readonly IReadOnlyDictionary<int, string> SchemaPins = new Dictionary<int, string>
    {
        [6] = "9196697be12161aac234f7c26e18b33edb1959e7c0fdf7ee469df0ef7ac79555", [7] = "019ee61e15a6d65a8e774c580f151883c5b226824ddf946857bddae8db1841a5", [8] = "e9f3c1b9944c9409a8b3273b9bfc973b56ea70f4b578582af93712ed984fba65", [9] = "73912706fe4497f67c6f2bb971305917a23077bf6fefe949e8a233638d101c8f", [10] = "34488e940d9f5c973b0a588938ea46c2b4dbb1769f139bc9db75c952b7bafabe", [11] = "687469a41a2630fb0ed9b6c900d0096fba1a82eded483d3347603bc577c7ee24",
    };

    /// <summary>The corrected seal as SQL Server stores its expression, white space removed.</summary>
    private const string StoredSeal = "(CONVERT([int],'sealed_by_rollback:'+[id]))";

    public static bool IsCorrectedSeal(SealColumn seal) => seal.Type == "int" && !seal.Nullable && seal.Persisted && seal.Computed is { } text && Regex.Replace(text, @"\s", "") == StoredSeal;

    public static Assessment Assess(Facts f)
    {
        var problems = new List<(string, string)>();
        void Problem(string code, string message) => problems.Add((code, message));

        if (f.MajorVersion != TestedMajorVersion || f.CompatibilityLevel != TestedCompatibilityLevel)
            Problem("UNTESTED_PLATFORM", $"Tested only on SQL Server major version {TestedMajorVersion} with compatibility level {TestedCompatibilityLevel}; this is {f.MajorVersion} / {f.CompatibilityLevel}.");
        if (f.ReadOnly) Problem("DATABASE_READ_ONLY", "The database is read only.");
        if (!f.CanCreateTable || !f.CanAlterSchema) Problem("MISSING_PERMISSION_SCHEMA", "The installer identity cannot create and alter tables in dbo.");
        if (!f.CanManageDatabaseTriggers) Problem("MISSING_PERMISSION_DDL_TRIGGER", "The installer identity lacks ALTER ANY DATABASE DDL TRIGGER; migration #11 would fail and leave #10 unguarded.");
        if (!f.CanViewDefinition) Problem("MISSING_PERMISSION_VIEW_DEFINITION", "The installer identity cannot read definitions, so the schema and guard cannot be verified.");
        if (!f.CanSeeSessions) Problem("CANNOT_SEE_SESSIONS", "The installer identity cannot see other sessions, so it cannot be shown that the application is stopped.");
        else if (f.OtherSessions > 0) Problem("OTHER_SESSIONS", $"{f.OtherSessions} other session(s) are using the database. Stop the application and every other client.");

        var count = f.History.Length;
        StartKind kind;
        if (!f.HistoryTable && f.UserObjects == 0) kind = StartKind.Empty;
        else if (!f.HistoryTable) { kind = StartKind.Unsupported; Problem("OBJECTS_WITHOUT_HISTORY", "The database holds objects but no migration history."); }
        else if (count == 0 || count > Artifact.Chain.Length || !f.History.SequenceEqual(Artifact.Chain.Take(count)))
        { kind = StartKind.Unsupported; Problem("UNSUPPORTED_HISTORY", "The history is not the beginning of this build's chain: it has gaps, unknown identifiers or is empty."); }
        else if (count < 6) { kind = StartKind.Unsupported; Problem("UNSUPPORTED_HISTORY", $"A history of {count} migration(s) is not a supported starting point."); }
        else kind = count switch { 11 => StartKind.Installed, 10 => StartKind.UnsealedTen, _ => StartKind.Upgrade };

        if (count == 10 && kind == StartKind.UnsealedTen && f.Seals.Length > 0)
        {
            if (f.Seals.Select(s => s.Table).Order(StringComparer.Ordinal).SequenceEqual(PlanTables) && f.Seals.All(IsCorrectedSeal)) kind = StartKind.CorrectedSealTen;
            else
            {
                kind = StartKind.Unsupported;
                Problem("UNRECOGNIZED_SEAL", "The database stands at #10 with a rollback seal this tool does not recognise (for example the plain column of the uncorrected migration #11, which a writer can fill). Nothing is repaired automatically.");
            }
        }
        else if (count != 10 && f.Seals.Length > 0) Problem("UNEXPECTED_SEAL", "A rollback seal column exists although the history does not stand at #10.");

        if (f.DatabaseTriggers.Except(count == 11 ? [AddedGuard] : []).ToArray() is { Length: > 0 } others)
            Problem("UNEXPECTED_DATABASE_TRIGGER", "Database-level trigger(s) not expected at this position: " + string.Join(", ", others) + ".");
        if (kind != StartKind.Unsupported && kind != StartKind.Empty && (!SchemaPins.TryGetValue(count, out var pin) || f.SchemaSha256 != pin))
            Problem("SCHEMA_MISMATCH", $"The schema is not the one this build creates at #{count}.");

        var pending = kind == StartKind.Unsupported ? [] : Artifact.Chain.Skip(count).ToArray();
        return new Assessment(kind, pending, problems);
    }

    private const string AddedGuard = Data.Migrations.AddIsolationPlanRetentionGuard.GuardTrigger;

    /// <summary>The additional conditions for executing: the approval must describe exactly this database and exactly what would be applied.</summary>
    public static Assessment ForApply(Facts f, Approval a, Target target)
    {
        var state = Assess(f);
        var problems = state.Problems.ToList();
        void Same(string name, string approved, string observed, StringComparison how = StringComparison.Ordinal)
        {
            if (!string.Equals(approved, observed, how)) problems.Add(("APPROVAL_MISMATCH", $"{name}: approved \"{approved}\", observed \"{observed}\"."));
        }
        Same("server", a.Server, target.Server, StringComparison.OrdinalIgnoreCase);
        Same("database", a.Database, target.Database, StringComparison.OrdinalIgnoreCase);
        Same("database name on the server", a.Database, f.Database, StringComparison.OrdinalIgnoreCase);
        Same("serverName", a.ServerName, f.ServerName);
        Same("machineName", a.MachineName, f.MachineName);
        Same("productVersion", a.ProductVersion, f.ProductVersion);
        Same("edition", a.Edition, f.Edition);
        Same("databaseCreated", a.DatabaseCreated, f.DatabaseCreated);
        Same("recoveryModel", a.RecoveryModel, f.RecoveryModel);
        if (!a.StartingHistory.SequenceEqual(f.History)) problems.Add(("APPROVAL_MISMATCH", "startingHistory is not the observed history."));
        if (!a.MigrationsToApply.SequenceEqual(state.Pending)) problems.Add(("MIGRATIONS_NOT_NAMED", "migrationsToApply must name, in order, exactly the pending migrations: " + (state.Pending.Length == 0 ? "none" : string.Join(", ", state.Pending)) + ". S4, S5 and the durable advisory migration are never included silently."));
        foreach (var (name, value) in new[] { ("backupReference", a.BackupReference), ("restoreRehearsal", a.RestoreRehearsal), ("approvedBy", a.ApprovedBy), ("appEnvironment", a.AppEnvironment) })
            if (string.IsNullOrWhiteSpace(value)) problems.Add(("APPROVAL_INCOMPLETE", name + " is empty."));

        var needed = state.Kind switch { StartKind.UnsealedTen => RecoveryUnsealed, StartKind.CorrectedSealTen => RecoveryCorrectedSeal, _ => null };
        if (needed is null && a.Recovery is not null) problems.Add(("RECOVERY_NOT_APPLICABLE", "The approval asks for a recovery, but the database is not in a recoverable state."));
        if (needed is not null)
        {
            if (a.Recovery != needed) problems.Add(("RECOVERY_NOT_APPROVED", $"The database stands at #10 ({needed}), a failed or interrupted state. Resuming it needs an approval that says \"recovery\": \"{needed}\"."));
            if (f.PlanRows != 0) problems.Add(("PLAN_ROWS_AT_10", $"{f.PlanRows} plan row(s) exist without the guard. No policy for such rows has been decided; nothing is done."));
        }
        return state with { Problems = problems };
    }
}
