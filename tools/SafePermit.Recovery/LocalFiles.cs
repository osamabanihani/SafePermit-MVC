using System.Security.AccessControl;
using System.Security.Principal;
using System.Text.RegularExpressions;

namespace SafePermit.Recovery;

/// <summary>Local Windows paths only. Approved directories must be pre-provisioned with restricted ACLs.</summary>
public sealed class LocalFiles : IFiles
{
    private readonly Action<FileSystemInfo, bool>? fixtureAcl;
    public LocalFiles() { }
    // Internal test seam, not a CLI option/configuration: real filesystem locks can be tested without changing host ACLs.
    internal LocalFiles(Action<FileSystemInfo, bool> fixtureAcl) { this.fixtureAcl = fixtureAcl; }
    private Settings? settings;
    public static string Canonical(string path)
    {
        Guard.Require(!string.IsNullOrWhiteSpace(path) && Regex.IsMatch(path, @"^[A-Za-z]:\\")
            && !path[2..].Any(c => char.IsControl(c) || ":*?\"<>|".Contains(c)), "LOCAL_ABSOLUTE_PATH_REQUIRED");
        var parts = path[3..].Split('\\', StringSplitOptions.RemoveEmptyEntries);
        Guard.Require(parts.Length > 0 && parts.All(p => p != "." && p != ".." && !p.EndsWith(' ') && !p.EndsWith('.'))
            && !path.Contains('/'), "AMBIGUOUS_PATH");
        Guard.Require(parts.All(p => !Regex.IsMatch(p, @"^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)", RegexOptions.IgnoreCase)), "DEVICE_PATH_REFUSED");
        var full = Path.GetFullPath(path).TrimEnd('\\');
        Guard.Require(full.Equals(path.TrimEnd('\\'), StringComparison.OrdinalIgnoreCase), "NON_CANONICAL_PATH");
        return full;
    }
    public static bool Within(string path, string root) => Canonical(path).StartsWith(Canonical(root) + "\\", StringComparison.OrdinalIgnoreCase);
    public void Validate(Settings value)
    {
        if (!OperatingSystem.IsWindows()) throw new Refusal("LOCAL_WINDOWS_ONLY");
        settings = value;
        foreach (var root in Roots())
        {
            Guard.Require(Directory.Exists(root), "APPROVED_DIRECTORY_MISSING");
            NoReparse(root); CheckAcl(new DirectoryInfo(root), false);
            for (var parent = Directory.GetParent(root); parent != null; parent = parent.Parent) CheckAcl(parent, true);
        }
        Guard.Require(Roots().Distinct(StringComparer.OrdinalIgnoreCase).Count() >= 2
            && !Canonical(value.EvidenceDirectory).Equals(Canonical(value.BackupDirectory), StringComparison.OrdinalIgnoreCase)
            && !Within(value.EvidenceDirectory, value.BackupDirectory) && !Within(value.BackupDirectory, value.EvidenceDirectory), "SEPARATE_EVIDENCE_DIRECTORY_REQUIRED");
    }
    private string[] Roots() => new[] { settings!.BackupDirectory, settings.DataDirectory, settings.LogDirectory, settings.EvidenceDirectory }.Select(Canonical).ToArray();
    private static void NoReparse(string path)
    {
        FileSystemInfo? entry = Directory.Exists(path) ? new DirectoryInfo(path) : new FileInfo(path);
        while (entry != null)
        {
            if (entry.Exists) Guard.Require((entry.Attributes & FileAttributes.ReparsePoint) == 0, "REPARSE_PATH_REFUSED");
            entry = entry is DirectoryInfo directory ? directory.Parent : ((FileInfo)entry).Directory;
        }
    }
    private void CheckAcl(FileSystemInfo item, bool ancestor)
    {
        if (fixtureAcl != null) { fixtureAcl(item, ancestor); return; }
        if (!OperatingSystem.IsWindows()) throw new Refusal("LOCAL_WINDOWS_ONLY");
        FileSystemSecurity acl = item is DirectoryInfo directory ? directory.GetAccessControl() : ((FileInfo)item).GetAccessControl();
        var owner = acl.GetOwner(typeof(SecurityIdentifier))?.Value;
        ValidateAcl(owner, acl.GetAccessRules(true, true, typeof(SecurityIdentifier)).Cast<FileSystemAccessRule>()
            .Select(rule => (rule.IdentityReference.Value, rule.FileSystemRights, rule.AccessControlType, rule.PropagationFlags)), settings!.AllowedWriterSids, ancestor);
    }
    internal static void ValidateAcl(string? owner, IEnumerable<(string Sid, FileSystemRights Rights, AccessControlType Access, PropagationFlags Propagation)> rules, string[] trusted, bool ancestor)
    {
        Guard.Require(owner != null && trusted.Contains(owner), "UNTRUSTED_PATH_OWNER");
        var rights = FileSystemRights.Delete | FileSystemRights.DeleteSubdirectoriesAndFiles | FileSystemRights.ChangePermissions | FileSystemRights.TakeOwnership;
        if (!ancestor) rights |= FileSystemRights.Write | FileSystemRights.Modify;
        foreach (var rule in rules)
            if (rule.Access == AccessControlType.Allow && (rule.Propagation & PropagationFlags.InheritOnly) == 0 && (rule.Rights & rights) != 0)
                Guard.Require(trusted.Contains(rule.Sid), "UNTRUSTED_PATH_WRITER");
    }
    private void Approved(string path)
    {
        Guard.Require(settings != null && Roots().Any(root => Within(path, root)), "PATH_OUTSIDE_APPROVED_ROOTS");
        NoReparse(path); CheckAcl(new DirectoryInfo(Path.GetDirectoryName(path)!), false);
        if (File.Exists(path)) CheckAcl(new FileInfo(path), false);
    }
    public void NewPath(string path)
    {
        Approved(path);
        Guard.Require(!File.Exists(path) && !Directory.Exists(path), "EXISTING_PATH_REFUSED");
        Guard.Require(Directory.Exists(Path.GetDirectoryName(path)), "PARENT_MISSING");
    }
    public IDisposable Lease(Settings value)
    {
        var path = Path.Combine(value.EvidenceDirectory, ".recovery-" + Guard.Hash(value.ExpectedServer.ToUpperInvariant()) + ".lock");
        Approved(path);
        // The persistent lock file is not a backup artifact. OpenOrCreate never truncates it; no deletion on release.
        try
        {
            var stream = new FileStream(path, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None);
            if (stream.Length != 0) { stream.Dispose(); throw new Refusal("UNEXPECTED_LOCK_FILE"); }
            return stream;
        }
        catch (IOException) { throw new Refusal("OPERATION_ALREADY_RUNNING_OR_LOCK_UNAVAILABLE"); }
    }
    public IDisposable ReadLock(string path)
    {
        Approved(path); Guard.Require(File.Exists(path), "ARTIFACT_MISSING");
        return new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
    }
    public string Hash(string path)
    {
        Approved(path);
        using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read);
        return Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(stream));
    }
    public void Create(string path, byte[] contents)
    {
        NewPath(path);
        using var file = new FileStream(path, FileMode.CreateNew, FileAccess.Write, FileShare.None);
        file.Write(contents); file.Flush(true);
    }
}
