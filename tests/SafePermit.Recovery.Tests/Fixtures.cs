using System.Collections.Concurrent;
using SafePermit.Recovery;

namespace SafePermit.Recovery.Tests;

// No SqlConnection, database fixture, application host, migration, backup or restore is used by these tests.
public sealed class MemoryFiles : IFiles
{
    public readonly ConcurrentDictionary<string, byte[]> Entries = new(StringComparer.OrdinalIgnoreCase);
    public bool DenyPermission, RefuseLease;
    private int locked;
    public Action<string>? OnNewPath;
    public void Validate(Settings settings) { if (DenyPermission) throw new Refusal("TEST_PERMISSION_DENIED"); }
    public void NewPath(string path) { OnNewPath?.Invoke(path); Guard.Require(!Entries.ContainsKey(path), "EXISTING_PATH_REFUSED"); }
    public IDisposable Lease(Settings settings)
    {
        Guard.Require(!RefuseLease && Interlocked.CompareExchange(ref locked, 1, 0) == 0, "OPERATION_ALREADY_RUNNING");
        return new Release(() => Interlocked.Exchange(ref locked, 0));
    }
    public IDisposable ReadLock(string path) { Guard.Require(Entries.ContainsKey(path), "ARTIFACT_MISSING"); return new Release(() => { }); }
    public string Hash(string path) => Guard.Hash(Entries[path]);
    public void Create(string path, byte[] contents) => Guard.Require(Entries.TryAdd(path, contents), "EXISTING_PATH_REFUSED");
    private sealed class Release(Action action) : IDisposable { public void Dispose() => action(); }
}
public sealed class FakeDatabase : IDatabase
{
    public readonly Dictionary<string, DatabaseIdentity> Databases = [];
    public ServerIdentity Server = new("FIXTURE\\SQL", Environment.MachineName, 16);
    public DatabaseIdentity Source = new("Synthetic_Source", Guid.NewGuid(), Guid.NewGuid(), new DateTime(2026, 1, 1), true, "ONLINE", false);
    public Manifest Manifest;
    public Inspection Inspection;
    public string[] UsedFiles = [];
    public int BackupCalls, RestoreCalls, CheckCalls, IdentityCalls;
    public bool FailChecksum, FailCheckDb, WrongOrigin, FailRestore, FailBackup, DenyMetadata, DenySqlLock, MissingSource;
    public Func<Task>? BeforeBackup, BeforeRestore;
    public FakeDatabase(Documents docs)
    {
        Manifest = new(1, Guard.Hash("schema"), [new("dbo", "__EFMigrationsHistory", 1, Guard.Hash("migration")), new("dbo", "permits", 2, Guard.Hash("rows"))], ["20260101_Synthetic"], docs.KeyId);
        Inspection = new(new(Source.Name, Source.DatabaseGuid, Source.FamilyGuid, Guid.NewGuid(), 1, 1, true, false, true, false, true, Server.Name, Source.CreatedAt, ""),
            [new(1, "data", "D", true), new(2, "log", "L", true), new(3, "second data ' ]", "D", true), new(4, "second log", "L", true)]);
    }
    public Task<ServerIdentity> Identity() { IdentityCalls++; return Task.FromResult(Server); }
    public Task Lock() { Guard.Require(!DenySqlLock, "SQL_LOCK_REFUSED"); return Task.CompletedTask; }
    public Task<DatabaseIdentity?> Database(string name) { Guard.Require(!DenyMetadata, "SQL_METADATA_PERMISSION_REQUIRED"); return Task.FromResult(name == Source.Name ? MissingSource ? null : Source : Databases.GetValueOrDefault(name)); }
    public Task<Manifest> Capture(string name, Documents documents, int maxRows) => Task.FromResult(Manifest);
    public Task<string[]> PhysicalFiles() => Task.FromResult(UsedFiles);
    public Task<Inspection> Inspect(string artifact) => Task.FromResult(Inspection);
    public Task CheckArtifact(string artifact) { Guard.Require(!FailChecksum, "TEST_CHECKSUM_FAILED"); return Task.CompletedTask; }
    public async Task Backup(string source, string artifact, string setName)
    {
        BackupCalls++; if (BeforeBackup != null) await BeforeBackup();
        Guard.Require(!FailBackup, "TEST_BACKUP_FAILED");
        Inspection = Inspection with { Header = Inspection.Header with { Name = setName } };
    }
    public async Task Restore(string target, string artifact, Move[] moves)
    {
        RestoreCalls++; if (BeforeRestore != null) await BeforeRestore(); Guard.Require(!FailRestore, "TEST_RESTORE_FAILED");
        Guard.Require(!Databases.ContainsKey(target), "EXISTING_DATABASE_REFUSED");
        Databases.Add(target, Source with { Name = target, DatabaseGuid = Guid.NewGuid() });
    }
    public Task CheckDatabase(string target) { CheckCalls++; Guard.Require(!FailCheckDb, "TEST_CHECKDB_FAILED"); return Task.CompletedTask; }
    public Task<bool> HasRestoreOrigin(string target, Guid setId) => Task.FromResult(!WrongOrigin);
    public ValueTask DisposeAsync() => ValueTask.CompletedTask;
}
public sealed class Fixture
{
    public readonly Documents Docs = new(Enumerable.Range(1, 32).Select(i => (byte)i).ToArray()); // synthetic fixture key only
    public readonly Settings Settings = new("fixture", "FIXTURE\\SQL", "Synthetic_Source", @"C:\Fixture\Backup", @"C:\Fixture\Data", @"C:\Fixture\Log", @"C:\Fixture\Evidence", ["S-1-5-18"]);
    public readonly MemoryFiles Files = new();
    public readonly FakeDatabase Db;
    public Engine Engine => new(Settings, Db, Files, Docs);
    public Fixture() { Db = new(Docs); }
    public async Task<(Plan Plan, BackupReceipt Receipt)> Backup()
    {
        var plan = await Engine.PlanBackup(Db.Manifest);
        Db.BeforeBackup = () => { Files.Create(plan.Artifact, [1, 2, 3]); return Task.CompletedTask; };
        return (plan, await Engine.Backup(plan));
    }
    public async Task<(Plan Plan, BackupReceipt Receipt)> RestorePlan()
    {
        var (_, backup) = await Backup(); return (await Engine.PlanRestore(backup), backup);
    }
}
