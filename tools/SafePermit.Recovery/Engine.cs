namespace SafePermit.Recovery;

/// <summary>Testable orchestration. No application host, provider, migration or cleanup dependency.</summary>
public sealed class Engine(Settings settings, IDatabase sql, IFiles files, Documents docs)
{
    private async Task Begin()
    {
        settings.Validate(); files.Validate(settings);
        var identity = await sql.Identity();
        Guard.Require(identity.Name.Equals(settings.ExpectedServer, StringComparison.OrdinalIgnoreCase)
            && identity.Machine.Equals(Environment.MachineName, StringComparison.OrdinalIgnoreCase) && identity.MajorVersion >= 16, "INSTANCE_IDENTITY_MISMATCH_OR_UNSUPPORTED");
    }
    private async Task<DatabaseIdentity> Source()
    {
        var source = await sql.Database(settings.SourceDatabase);
        Guard.Require(source != null && source.Name == settings.SourceDatabase && source.State == "ONLINE" && source.ReadOnly && !source.Encrypted
            && source.DatabaseGuid != Guid.Empty && source.FamilyGuid != Guid.Empty, "SOURCE_NOT_READ_ONLY_ONLINE_OR_UNSUPPORTED");
        return source!;
    }
    private void ManifestValid(Manifest manifest)
    {
        Guard.Require(manifest.Format == 1 && manifest.KeyId == docs.KeyId && manifest.Tables.Length > 0
            && manifest.Migrations.Length > 0 && manifest.Tables.All(t => t.Rows >= 0 && t.Hmac.Length == 64)
            && manifest.Tables.Any(t => t.Name == "__EFMigrationsHistory"), "EXPECTED_MANIFEST_REQUIRED");
    }
    private static bool Same<T>(T a, T b) => System.Text.Json.JsonSerializer.Serialize(a, Documents.Json) == System.Text.Json.JsonSerializer.Serialize(b, Documents.Json);
    private async Task Match(string name, Manifest expected)
    {
        ManifestValid(expected);
        Guard.Require(Same(await sql.Capture(name, docs, settings.MaxRowsPerTable), expected), "SCHEMA_OR_DATA_MANIFEST_MISMATCH");
    }
    private void DocumentPath(string path) => Guard.Require(LocalFiles.Within(path, settings.EvidenceDirectory), "DOCUMENT_OUTSIDE_EVIDENCE_ROOT");
    public async Task<Manifest> Capture()
    {
        await Begin(); using var lease = files.Lease(settings); await sql.Lock();
        var before = await Source(); var manifest = await sql.Capture(settings.SourceDatabase, docs, settings.MaxRowsPerTable);
        Guard.Require(Same(before, await Source()), "SOURCE_IDENTITY_CHANGED"); ManifestValid(manifest); return manifest;
    }
    public async Task<Plan> PlanBackup(Manifest expected)
    {
        await Begin(); using var lease = files.Lease(settings); await sql.Lock();
        var source = await Source(); await Match(source.Name, expected);
        var run = Guid.NewGuid().ToString("N");
        var artifact = Path.Combine(settings.BackupDirectory, $"{source.Name}_{DateTime.UtcNow:yyyyMMddTHHmmssZ}_{run}.bak");
        files.NewPath(artifact);
        return new(1, "backup", run, settings.Fingerprint, settings.ExpectedServer, source, expected, artifact, "", [], null, DateTimeOffset.UtcNow.AddHours(1));
    }
    private void PlanValid(Plan plan, string operation)
    {
        Guard.Require(plan.Format == 1 && plan.Operation == operation && plan.SettingsHash == settings.Fingerprint && plan.Server == settings.ExpectedServer
            && plan.Source.Name == settings.SourceDatabase && plan.ExpiresAt > DateTimeOffset.UtcNow && plan.ExpiresAt <= DateTimeOffset.UtcNow.AddHours(2)
            && System.Text.RegularExpressions.Regex.IsMatch(plan.RunId, "^[a-f0-9]{32}$"), "STALE_OR_WRONG_PLAN");
        Guard.Require(LocalFiles.Within(plan.Artifact, settings.BackupDirectory) && Path.GetFileName(plan.Artifact).EndsWith(".bak", StringComparison.OrdinalIgnoreCase), "ARTIFACT_PATH_MISMATCH");
        if (operation == "backup") Guard.Require(Path.GetFileName(plan.Artifact).StartsWith(settings.SourceDatabase + "_", StringComparison.Ordinal)
            && Path.GetFileName(plan.Artifact).EndsWith("_" + plan.RunId + ".bak", StringComparison.Ordinal), "ARTIFACT_PATH_MISMATCH");
        ManifestValid(plan.Manifest);
    }
    private void Intent(Plan plan)
    {
        // Burn this attempt before SQL. Partial/ambiguous failures never silently retry an operation.
        files.Create(Path.Combine(settings.EvidenceDirectory, "intent-" + plan.RunId + ".json"), docs.Seal("intent", plan));
    }
    private static string SetName(string run) => "SafePermitRecovery_" + run;
    private void HeaderValid(Inspection inspection, DatabaseIdentity source, string setName)
    {
        var h = inspection.Header;
        Guard.Require(h.Database == source.Name && h.FamilyGuid == source.FamilyGuid && h.BindingId == source.DatabaseGuid
            && h.SetId != Guid.Empty && h.Position == 1 && h.Type == 1 && h.Checksums && !h.Damaged && h.CopyOnly && !h.Encrypted && h.ReadOnly
            && h.Server.Equals(settings.ExpectedServer, StringComparison.OrdinalIgnoreCase) && h.DatabaseCreatedAt == source.CreatedAt && h.Name == setName,
            "BACKUP_IDENTITY_OR_CHECKSUM_MISMATCH");
        Guard.Require(inspection.Files.Length >= 2 && inspection.Files.Any(f => f.Type == "L") && inspection.Files.Any(f => f.Type == "D")
            && inspection.Files.All(f => f.Id > 0 && f.Present && (f.Type == "D" || f.Type == "L"))
            && inspection.Files.Select(f => f.Id).Distinct().Count() == inspection.Files.Length
            && inspection.Files.Select(f => f.Name).Distinct(StringComparer.OrdinalIgnoreCase).Count() == inspection.Files.Length, "UNSUPPORTED_OR_AMBIGUOUS_LOGICAL_FILES");
    }
    public async Task<BackupReceipt> Backup(Plan plan)
    {
        PlanValid(plan, "backup"); await Begin(); using var lease = files.Lease(settings); await sql.Lock();
        Guard.Require(Same(await Source(), plan.Source), "SOURCE_IDENTITY_CHANGED"); await Match(settings.SourceDatabase, plan.Manifest);
        var receipt = Path.Combine(settings.EvidenceDirectory, "backup-" + plan.RunId + ".json"); files.NewPath(receipt); files.NewPath(plan.Artifact);
        Intent(plan); files.NewPath(plan.Artifact); // last collision check under both locks
        await sql.Backup(settings.SourceDatabase, plan.Artifact, SetName(plan.RunId));
        using var artifact = files.ReadLock(plan.Artifact);
        var inspection = await sql.Inspect(plan.Artifact); HeaderValid(inspection, plan.Source, SetName(plan.RunId)); await sql.CheckArtifact(plan.Artifact);
        Guard.Require(Same(await Source(), plan.Source), "SOURCE_IDENTITY_CHANGED"); await Match(settings.SourceDatabase, plan.Manifest);
        var result = new BackupReceipt(plan.RunId, plan.Server, plan.Source, plan.Artifact, files.Hash(plan.Artifact), inspection, plan.Manifest);
        files.Create(receipt, docs.Seal("backup", result)); return result;
    }
    private async Task Artifact(BackupReceipt backup)
    {
        Guard.Require(backup.Server == settings.ExpectedServer && backup.Source.Name == settings.SourceDatabase
            && LocalFiles.Within(backup.Artifact, settings.BackupDirectory), "WRONG_BACKUP_RECEIPT");
        ManifestValid(backup.Manifest);
        Guard.Require(files.Hash(backup.Artifact) == backup.ArtifactHash, "ARTIFACT_HASH_MISMATCH");
        var actual = await sql.Inspect(backup.Artifact); HeaderValid(actual, backup.Source, SetName(backup.RunId));
        Guard.Require(Same(actual, backup.Backup), "BACKUP_HEADER_OR_FILELIST_CHANGED"); await sql.CheckArtifact(backup.Artifact);
    }
    public async Task<Plan> PlanRestore(BackupReceipt backup)
    {
        await Begin(); using var lease = files.Lease(settings); await sql.Lock(); using var artifact = files.ReadLock(backup.Artifact);
        await Artifact(backup); var run = Guid.NewGuid().ToString("N"); var target = "SafePermit_Rehearsal_" + run;
        var moves = backup.Backup.Files.Select(f => new Move(f.Id, f.Name, f.Type, Path.Combine(f.Type == "L" ? settings.LogDirectory : settings.DataDirectory,
            target + "_" + f.Id + (f.Type == "L" ? ".ldf" : ".mdf")))).ToArray();
        await NewTarget(target, moves);
        return new(1, "restore", run, settings.Fingerprint, settings.ExpectedServer, backup.Source, backup.Manifest, backup.Artifact, target, moves, backup, DateTimeOffset.UtcNow.AddHours(1));
    }
    private async Task NewTarget(string target, Move[] moves)
    {
        Guard.Target(target, settings.SourceDatabase); Guard.Require(await sql.Database(target) == null, "EXISTING_DATABASE_REFUSED");
        var used = await sql.PhysicalFiles();
        foreach (var move in moves)
        {
            Guard.Require(LocalFiles.Within(move.Path, move.Type == "L" ? settings.LogDirectory : settings.DataDirectory)
                && !used.Contains(move.Path, StringComparer.OrdinalIgnoreCase), "EXISTING_OR_WRONG_PHYSICAL_FILE"); files.NewPath(move.Path);
        }
        Guard.Require(moves.Length >= 2 && moves.Select(m => m.Path).Distinct(StringComparer.OrdinalIgnoreCase).Count() == moves.Length, "DUPLICATE_PHYSICAL_FILES");
    }
    public async Task<RestoreReceipt> Restore(Plan plan)
    {
        PlanValid(plan, "restore"); Guard.Require(plan.Backup != null && Same(plan.Manifest, plan.Backup.Manifest) && plan.Artifact == plan.Backup.Artifact, "BACKUP_PLAN_MISMATCH");
        Guard.Require(plan.Moves.Length == plan.Backup!.Backup.Files.Length && plan.Moves.Select(m => m.Id).Distinct().Count() == plan.Moves.Length
            && plan.Moves.All(m => plan.Backup.Backup.Files.Any(f => f.Id == m.Id && f.Name == m.LogicalName && f.Type == m.Type)
                && m.Path == Path.Combine(m.Type == "L" ? settings.LogDirectory : settings.DataDirectory, plan.Target + "_" + m.Id + (m.Type == "L" ? ".ldf" : ".mdf"))), "MOVE_MAP_MISMATCH");
        await Begin(); using var lease = files.Lease(settings); await sql.Lock(); using var artifact = files.ReadLock(plan.Artifact); await Artifact(plan.Backup);
        var path = Path.Combine(settings.EvidenceDirectory, "restore-" + plan.RunId + ".json"); files.NewPath(path); await NewTarget(plan.Target, plan.Moves);
        Intent(plan); await NewTarget(plan.Target, plan.Moves);
        await sql.Restore(plan.Target, plan.Artifact, plan.Moves);
        var restored = await sql.Database(plan.Target);
        Guard.Require(restored != null && restored.State == "ONLINE" && restored.ReadOnly && restored.FamilyGuid == plan.Source.FamilyGuid
            && await sql.HasRestoreOrigin(plan.Target, plan.Backup.Backup.Header.SetId), "RESTORED_IDENTITY_MISMATCH");
        var result = new RestoreReceipt(plan.RunId, plan.Server, plan.Target, restored!, plan.Backup, plan.Moves);
        files.Create(path, docs.Seal("restore", result)); return result; // Verification is a separate explicit command.
    }
    public async Task<Verification> Verify(RestoreReceipt receipt)
    {
        await Begin(); using var lease = files.Lease(settings); await sql.Lock(); Guard.Target(receipt.Target, settings.SourceDatabase);
        Guard.Require(receipt.Server == settings.ExpectedServer && receipt.Backup.Source.Name == settings.SourceDatabase
            && Same(await sql.Database(receipt.Target), receipt.Restored) && receipt.Restored.ReadOnly
            && await sql.HasRestoreOrigin(receipt.Target, receipt.Backup.Backup.Header.SetId), "REHEARSAL_IDENTITY_CHANGED");
        // Never attach/run the application against restored personal data; inspect only the retained rehearsal.
        await sql.CheckDatabase(receipt.Target); await Match(receipt.Target, receipt.Backup.Manifest);
        return new(receipt.RunId, receipt.Target, receipt.Backup.Manifest.SchemaHash, receipt.Backup.Manifest.Tables.Length,
            receipt.Backup.Manifest.Tables.Sum(t => t.Rows), DateTimeOffset.UtcNow);
    }
    public void Write<T>(string path, string kind, T value) { DocumentPath(path); files.Create(path, docs.Seal(kind, value)); }
}
