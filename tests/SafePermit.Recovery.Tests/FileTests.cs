using System.Security.AccessControl;
using System.Security.Principal;
using SafePermit.Recovery;

namespace SafePermit.Recovery.Tests;

public class FileTests
{
    [Fact]
    public async Task Actual_NTFS_create_new_read_lock_and_concurrent_lease_preserve_existing_synthetic_files()
    {
        if (!OperatingSystem.IsWindows()) return;
        using var scope = new FileScope(); var files = new LocalFiles((_, _) => { }); files.Validate(scope.Settings);
        var path = Path.Combine(scope.Settings.BackupDirectory, "synthetic.bak"); files.Create(path, [9, 8, 7]);
        Assert.Throws<Refusal>(() => files.NewPath(path)); Assert.Throws<Refusal>(() => files.Create(path, [1]));
        using (files.ReadLock(path))
        {
            Assert.Throws<IOException>(() => File.WriteAllBytes(path, [1]));
            Assert.Throws<IOException>(() => File.Delete(path));
            Assert.Equal(Guard.Hash(new byte[] { 9, 8, 7 }), files.Hash(path));
        }
        using (files.Lease(scope.Settings))
        {
            var second = new LocalFiles((_, _) => { }); second.Validate(scope.Settings);
            var error = await Task.Run(() => Record.Exception(() => second.Lease(scope.Settings)));
            Assert.IsType<Refusal>(error);
        }
        using (files.Lease(scope.Settings)) { } // closing a lease releases it without deleting its file
        var lockPath = Directory.GetFiles(scope.Settings.EvidenceDirectory, "*.lock").Single();
        File.WriteAllBytes(lockPath, [3, 2, 1]);
        Assert.Equal("UNEXPECTED_LOCK_FILE", Assert.Throws<Refusal>(() => files.Lease(scope.Settings)).Code);
        Assert.Equal(new byte[] { 3, 2, 1 }, File.ReadAllBytes(lockPath));
        Assert.Equal(new byte[] { 9, 8, 7 }, File.ReadAllBytes(path));
    }
    [Fact]
    public void Broad_write_permissions_and_missing_directories_fail_closed()
    {
        if (!OperatingSystem.IsWindows()) return;
        using var scope = new FileScope(); var files = new LocalFiles((_, _) => { }); files.Validate(scope.Settings);
        Assert.Equal("UNTRUSTED_PATH_WRITER", Assert.Throws<Refusal>(() => LocalFiles.ValidateAcl("S-1-5-18",
            [("S-1-1-0", FileSystemRights.Modify, AccessControlType.Allow, PropagationFlags.None)], ["S-1-5-18"], false)).Code);
        Assert.Equal("UNTRUSTED_PATH_OWNER", Assert.Throws<Refusal>(() => LocalFiles.ValidateAcl("S-1-1-0", [], ["S-1-5-18"], false)).Code);
        Assert.Throws<Refusal>(() => new LocalFiles((_, _) => { }).Validate(scope.Settings with { BackupDirectory = Path.Combine(scope.Root, "missing") }));
        Assert.Equal("SEPARATE_EVIDENCE_DIRECTORY_REQUIRED", Assert.Throws<Refusal>(() => new LocalFiles((_, _) => { })
            .Validate(scope.Settings with { EvidenceDirectory = scope.Settings.BackupDirectory })).Code);
        Assert.Throws<Refusal>(() => Validate(scope.Settings with { AllowedWriterSids = ["S-1-1-0"] }));
    }
    private static void Validate(Settings settings) => settings.Validate();

    private sealed class FileScope : IDisposable
    {
        private readonly string id = Guid.NewGuid().ToString("N");
        public string Root { get; }
        public Settings Settings { get; }
        public FileScope()
        {
            if (!OperatingSystem.IsWindows()) throw new PlatformNotSupportedException();
            Root = Path.Combine(Path.GetTempPath(), "SafePermit_Recovery_Test_" + id);
            Guard.Require(!Directory.Exists(Root) && !File.Exists(Root), "TEST_FIXTURE_COLLISION"); Directory.CreateDirectory(Root);
            foreach (var name in new[] { "Backup", "Data", "Log", "Evidence" }) Directory.CreateDirectory(Path.Combine(Root, name));
            Settings = new("fixture", "FIXTURE", "Synthetic_Source", Path.Combine(Root, "Backup"), Path.Combine(Root, "Data"), Path.Combine(Root, "Log"), Path.Combine(Root, "Evidence"), ["S-1-5-18"]);
        }
        public void Dispose()
        {
            var expected = Path.GetFullPath(Path.Combine(Path.GetTempPath(), "SafePermit_Recovery_Test_" + id));
            Guard.Require(Path.GetFullPath(Root) == expected && Path.GetFileName(Root) == "SafePermit_Recovery_Test_" + id, "TEST_CLEANUP_BOUNDARY");
            Directory.Delete(Root, recursive: true); // Own, just-created filesystem fixture only; never any database.
        }
    }
}
