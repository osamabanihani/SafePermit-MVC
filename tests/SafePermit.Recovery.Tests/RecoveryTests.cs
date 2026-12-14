using SafePermit.Recovery;

namespace SafePermit.Recovery.Tests;

public class RecoveryTests
{
    [Fact]
    public async Task Complete_synthetic_backup_restore_and_separate_verification_retains_every_resource()
    {
        var f = new Fixture(); var (plan, backup) = await f.RestorePlan();
        Assert.Equal(4, plan.Moves.Length); Assert.Equal(4, plan.Moves.Select(m => m.Path).Distinct().Count());
        Assert.All(plan.Moves, m => Assert.StartsWith(plan.Target, Path.GetFileName(m.Path)));
        Assert.Equal(0, f.Db.RestoreCalls); Assert.Equal(0, f.Db.CheckCalls);
        var receipt = await f.Engine.Restore(plan);
        Assert.Equal(0, f.Db.CheckCalls); Assert.True(f.Db.Databases.ContainsKey(plan.Target));
        var result = await f.Engine.Verify(receipt);
        Assert.Equal(1, f.Db.BackupCalls); Assert.Equal(1, f.Db.RestoreCalls); Assert.Equal(1, f.Db.CheckCalls);
        Assert.Equal(backup.Manifest.SchemaHash, result.SchemaHash); Assert.Equal(3, result.Rows);
        Assert.True(f.Files.Entries.ContainsKey(backup.Artifact)); Assert.True(f.Db.Databases.ContainsKey(receipt.Target));
    }

    [Theory]
    [InlineData("server")][InlineData("machine")][InlineData("version")][InlineData("readonly")][InlineData("offline")][InlineData("encrypted")][InlineData("identity")][InlineData("permission")][InlineData("schema")][InlineData("rows")][InlineData("key")][InlineData("sql-permission")][InlineData("sql-lock")][InlineData("missing")]
    public async Task Invalid_source_instance_visibility_or_manifest_refuses_before_backup(string failure)
    {
        var f = new Fixture(); var expected = f.Db.Manifest;
        switch (failure)
        {
            case "server": f.Db.Server = f.Db.Server with { Name = "OTHER" }; break;
            case "machine": f.Db.Server = f.Db.Server with { Machine = "REMOTE" }; break;
            case "version": f.Db.Server = f.Db.Server with { MajorVersion = 15 }; break;
            case "readonly": f.Db.Source = f.Db.Source with { ReadOnly = false }; break;
            case "offline": f.Db.Source = f.Db.Source with { State = "OFFLINE" }; break;
            case "encrypted": f.Db.Source = f.Db.Source with { Encrypted = true }; break;
            case "identity": f.Db.Source = f.Db.Source with { DatabaseGuid = Guid.Empty }; break;
            case "permission": f.Files.DenyPermission = true; break;
            case "schema": expected = expected with { SchemaHash = Guard.Hash("different") }; break;
            case "rows": expected = expected with { Tables = [expected.Tables[0], expected.Tables[1] with { Rows = 99 }] }; break;
            case "key": expected = expected with { KeyId = "not-this-key" }; break;
            case "sql-permission": f.Db.DenyMetadata = true; break;
            case "sql-lock": f.Db.DenySqlLock = true; break;
            case "missing": f.Db.MissingSource = true; break;
        }
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.PlanBackup(expected));
        Assert.Equal(0, f.Db.BackupCalls); Assert.Empty(f.Files.Entries); Assert.Empty(f.Db.Databases);
    }
    [Theory]
    [InlineData("expired")][InlineData("operation")][InlineData("settings")][InlineData("source")][InlineData("artifact")][InlineData("collision")][InlineData("changed-source")]
    public async Task Unapproved_or_stale_backup_input_never_reaches_the_backup_command(string failure)
    {
        var f = new Fixture(); var plan = await f.Engine.PlanBackup(f.Db.Manifest);
        switch (failure)
        {
            case "expired": plan = plan with { ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-1) }; break;
            case "operation": plan = plan with { Operation = "restore" }; break;
            case "settings": plan = plan with { SettingsHash = "wrong" }; break;
            case "source": plan = plan with { Source = plan.Source with { Name = "Other" } }; break;
            case "artifact": plan = plan with { Artifact = @"C:\Unapproved\x.bak" }; break;
            case "collision": f.Files.Create(plan.Artifact, [9, 8, 7]); break;
            case "changed-source": f.Db.Source = f.Db.Source with { DatabaseGuid = Guid.NewGuid() }; break;
        }
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Backup(plan)); Assert.Equal(0, f.Db.BackupCalls);
        if (failure == "collision") Assert.Equal(new byte[] { 9, 8, 7 }, f.Files.Entries[plan.Artifact]);
    }
    [Theory]
    [InlineData("database")][InlineData("physical-file")][InlineData("catalog-file")][InlineData("move")][InlineData("duplicate")][InlineData("wrong-target")][InlineData("receipt")][InlineData("checksum")][InlineData("artifact-hash")][InlineData("permission")]
    public async Task Restore_refuses_collisions_tampering_and_permissions_without_changing_existing_resources(string failure)
    {
        var f = new Fixture(); var (plan, _) = await f.RestorePlan();
        switch (failure)
        {
            case "database": f.Db.Databases.Add(plan.Target, f.Db.Source with { Name = plan.Target }); break;
            case "physical-file": f.Files.Create(plan.Moves[0].Path, [9, 8, 7]); break;
            case "catalog-file": f.Db.UsedFiles = [plan.Moves[0].Path]; break;
            case "move": plan = plan with { Moves = [plan.Moves[0] with { Path = @"C:\Unapproved\data.mdf" }, .. plan.Moves.Skip(1)] }; break;
            case "duplicate": plan = plan with { Moves = [plan.Moves[0], plan.Moves[0], .. plan.Moves.Skip(2)] }; break;
            case "wrong-target": plan = plan with { Target = "SafePermit_Dev" }; break;
            case "receipt": plan = plan with { Backup = plan.Backup! with { Server = "OTHER" } }; break;
            case "checksum": f.Db.FailChecksum = true; break;
            case "artifact-hash": f.Files.Entries[plan.Artifact] = [99]; break;
            case "permission": f.Files.DenyPermission = true; break;
        }
        var dbBefore = f.Db.Databases.ToArray(); var filesBefore = f.Files.Entries.ToDictionary(k => k.Key, v => v.Value.ToArray());
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan)); Assert.Equal(0, f.Db.RestoreCalls);
        Assert.Equal(dbBefore, f.Db.Databases.ToArray());
        foreach (var (path, bytes) in filesBefore) Assert.Equal(bytes, f.Files.Entries[path]);
    }
    [Theory]
    [InlineData("database")][InlineData("binding")][InlineData("family")][InlineData("set")][InlineData("type")][InlineData("position")][InlineData("checksums")][InlineData("damaged")][InlineData("copy")][InlineData("encryption")][InlineData("name")][InlineData("filetype")][InlineData("missingfile")][InlineData("readonly")][InlineData("server")][InlineData("created")]
    public async Task Incorrect_backup_identity_or_files_fail_closed_before_restore(string failure)
    {
        var f = new Fixture(); var (_, backup) = await f.Backup(); var h = f.Db.Inspection.Header;
        h = failure switch
        {
            "database" => h with { Database = "Other" }, "binding" => h with { BindingId = Guid.NewGuid() },
            "family" => h with { FamilyGuid = Guid.NewGuid() }, "set" => h with { SetId = Guid.NewGuid() },
            "type" => h with { Type = 5 }, "position" => h with { Position = 2 }, "checksums" => h with { Checksums = false },
            "damaged" => h with { Damaged = true }, "copy" => h with { CopyOnly = false }, "encryption" => h with { Encrypted = true },
            "name" => h with { Name = "Other" }, "readonly" => h with { ReadOnly = false },
            "server" => h with { Server = "Other" }, "created" => h with { DatabaseCreatedAt = h.DatabaseCreatedAt.AddDays(1) }, _ => h
        };
        f.Db.Inspection = f.Db.Inspection with { Header = h };
        if (failure is "filetype" or "missingfile") f.Db.Inspection = f.Db.Inspection with { Files = [f.Db.Inspection.Files[0] with { Type = failure == "filetype" ? "S" : "D", Present = failure != "missingfile" }, .. f.Db.Inspection.Files.Skip(1)] };
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.PlanRestore(backup)); Assert.Equal(0, f.Db.RestoreCalls); Assert.Empty(f.Db.Databases);
    }
    [Fact]
    public async Task Collision_appearing_between_preflight_and_execution_is_refused()
    {
        var f = new Fixture(); var (plan, _) = await f.RestorePlan(); var checks = 0;
        f.Files.OnNewPath = path => { if (path == plan.Moves[0].Path && ++checks == 2) f.Files.Entries.TryAdd(path, [42]); };
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan)); Assert.Equal(0, f.Db.RestoreCalls);
        Assert.Equal(new byte[] { 42 }, f.Files.Entries[plan.Moves[0].Path]);
    }
    [Fact]
    public async Task Two_concurrent_attempts_only_one_can_back_up_and_the_other_cannot_modify_its_resources()
    {
        var f = new Fixture(); var plan = await f.Engine.PlanBackup(f.Db.Manifest);
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var resume = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        f.Db.BeforeBackup = async () => { f.Files.Create(plan.Artifact, [1, 2, 3]); entered.SetResult(); await resume.Task; };
        var first = f.Engine.Backup(plan); await entered.Task;
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Backup(plan)); resume.SetResult(); await first;
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Backup(plan));
        Assert.Equal(1, f.Db.BackupCalls); Assert.Equal(new byte[] { 1, 2, 3 }, f.Files.Entries[plan.Artifact]);
    }
    [Fact]
    public async Task Restore_replay_and_existing_output_are_refused_and_target_is_retained()
    {
        var f = new Fixture(); var (plan, _) = await f.RestorePlan(); var restored = await f.Engine.Restore(plan);
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan)); Assert.Equal(1, f.Db.RestoreCalls);
        Assert.Equal(restored.Restored, f.Db.Databases[plan.Target]);
        var path = Path.Combine(f.Settings.EvidenceDirectory, "already.json"); f.Files.Create(path, [1]);
        Assert.Throws<Refusal>(() => f.Engine.Write(path, "verification", new { Value = "never replaces" }));
        Assert.Equal(new byte[] { 1 }, f.Files.Entries[path]);
    }
    [Fact]
    public async Task Concurrent_restore_attempt_cannot_touch_the_winners_target()
    {
        var f = new Fixture(); var (plan, _) = await f.RestorePlan();
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var resume = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        f.Db.BeforeRestore = async () => { entered.SetResult(); await resume.Task; };
        var first = f.Engine.Restore(plan); await entered.Task;
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan)); resume.SetResult(); var receipt = await first;
        Assert.Equal(1, f.Db.RestoreCalls); Assert.Equal(receipt.Restored, f.Db.Databases[plan.Target]);
    }
    [Theory]
    [InlineData("restore")][InlineData("checkdb")][InlineData("manifest")][InlineData("identity")][InlineData("origin")]
    public async Task Failed_or_ambiguous_operation_never_deletes_or_certifies_the_rehearsal(string failure)
    {
        var f = new Fixture(); var (plan, _) = await f.RestorePlan();
        if (failure == "restore")
        {
            f.Db.FailRestore = true; await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan));
            Assert.True(f.Files.Entries.ContainsKey(Path.Combine(f.Settings.EvidenceDirectory, "intent-" + plan.RunId + ".json")));
            await Assert.ThrowsAsync<Refusal>(() => f.Engine.Restore(plan)); Assert.Equal(1, f.Db.RestoreCalls); return;
        }
        var restored = await f.Engine.Restore(plan);
        if (failure == "checkdb") f.Db.FailCheckDb = true;
        if (failure == "manifest") f.Db.Manifest = f.Db.Manifest with { SchemaHash = "drift" };
        if (failure == "identity") f.Db.Databases[plan.Target] = restored.Restored with { DatabaseGuid = Guid.NewGuid() };
        if (failure == "origin") f.Db.WrongOrigin = true;
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Verify(restored)); Assert.True(f.Db.Databases.ContainsKey(plan.Target));
        Assert.True(f.Files.Entries.ContainsKey(plan.Artifact));
    }
}
