using System.Text;
using SafePermit.Recovery;

namespace SafePermit.Recovery.Tests;

public class BoundaryTests
{
    [Fact]
    public void Both_legacy_SQL_entry_points_are_unconditional_refusal_only()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root != null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        Assert.NotNull(root);
        foreach (var file in new[] { "backup.sql", "restore-verify.sql" })
        {
            var code = string.Join("\n", File.ReadAllLines(Path.Combine(root!.FullName, "deploy", "sql", file))
                .Where(line => !line.TrimStart().StartsWith("--"))).Trim();
            Assert.Matches(@"^THROW 51000, '[^']+', 1;$", code);
        }
    }
    [Fact]
    public async Task Exact_file_approval_is_required_in_addition_to_a_valid_document_signature()
    {
        var f = new Fixture(); var plan = await f.Engine.PlanBackup(f.Db.Manifest); var bytes = f.Docs.Seal("plan", plan);
        var readsBeforeApproval = f.Db.IdentityCalls;
        Assert.Equal(plan.RunId, f.Docs.ApprovedPlan(bytes, Documents.FileHash(bytes)).RunId);
        Assert.Throws<Refusal>(() => f.Docs.ApprovedPlan(bytes, ""));
        Assert.Throws<Refusal>(() => f.Docs.ApprovedPlan(bytes, new string('0', 64)));
        Assert.Throws<Refusal>(() => f.Docs.ApprovedPlan([.. bytes, 32], Documents.FileHash(bytes)));
        Assert.Equal(readsBeforeApproval, f.Db.IdentityCalls);
    }
    [Fact]
    public async Task Independent_plans_use_unique_artifacts_targets_and_all_file_paths()
    {
        var f = new Fixture(); var a = await f.Engine.PlanBackup(f.Db.Manifest); var b = await f.Engine.PlanBackup(f.Db.Manifest);
        Assert.NotEqual(a.Artifact, b.Artifact); Assert.NotEqual(a.RunId, b.RunId);
        var (_, backup) = await f.Backup(); var x = await f.Engine.PlanRestore(backup); var y = await f.Engine.PlanRestore(backup);
        Assert.NotEqual(x.Target, y.Target); Assert.Empty(x.Moves.Select(m => m.Path).Intersect(y.Moves.Select(m => m.Path)));
    }
    [Fact]
    public void Signed_documents_round_trip_and_reject_tamper_wrong_key_kind_and_invalid_format()
    {
        var f = new Fixture(); var bytes = f.Docs.Seal("manifest", f.Db.Manifest);
        Assert.Equal(f.Db.Manifest.SchemaHash, f.Docs.Read<Manifest>("manifest", bytes).SchemaHash);
        var tampered = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(bytes).Replace("permits", "usersxx"));
        Assert.Throws<Refusal>(() => f.Docs.Read<Manifest>("manifest", tampered));
        Assert.Throws<Refusal>(() => new Documents(new byte[32]).Read<Manifest>("manifest", bytes));
        Assert.Throws<Refusal>(() => f.Docs.Read<Manifest>("plan", bytes));
        Assert.NotEqual(Documents.FileHash(bytes), Documents.FileHash(tampered));
    }
    [Theory]
    [InlineData("")][InlineData("master")][InlineData("MSDB")][InlineData("tempdb")][InlineData("model")][InlineData("name];--")][InlineData("a;b")]
    public void Source_has_no_default_and_rejects_system_or_ambiguous_identifiers(string name) => Assert.Throws<Refusal>(() => Guard.Source(name));
    [Theory]
    [InlineData(@"\\remote\share\x")][InlineData(@"C:\x\..\y")][InlineData(@"C:\x\file:stream")][InlineData(@"C:\x\bad.")][InlineData(@"C:\x\bad ")][InlineData(@"C:\x\*")][InlineData("relative")][InlineData("C:/x")][InlineData(@"C:\x\NUL.json")][InlineData(@"C:\x\COM1")][InlineData(@"C:\x\LPT¹.txt")]
    public void Paths_refuse_remote_traversal_streams_wildcards_and_normalization_ambiguity(string path) => Assert.Throws<Refusal>(() => LocalFiles.Canonical(path));
    [Fact]
    public void Path_roots_cannot_match_a_sibling_with_the_same_prefix()
    {
        Assert.True(LocalFiles.Within(@"C:\Approved\file.bak", @"C:\Approved"));
        Assert.False(LocalFiles.Within(@"C:\ApprovedElsewhere\file.bak", @"C:\Approved"));
        Assert.False(LocalFiles.Within(@"C:\Approved", @"C:\Approved"));
        Assert.Equal("[x]]y]", Guard.Identifier("x]y"));
    }
    [Fact]
    public void SQL_commands_bind_values_escape_MOVE_literals_and_have_no_destructive_options_or_implicit_targets()
    {
        var artifact = @"C:\Backup\O'Brien.bak"; var logical = "name' ]; SELECT 'not executable";
        var backup = RecoverySql.Backup("Synthetic_Source", artifact, "unique-media");
        Assert.DoesNotContain(artifact, backup.Text); Assert.Contains("COPY_ONLY", backup.Text); Assert.Contains("NOINIT,NOSKIP,NOFORMAT", backup.Text);
        var restore = RecoverySql.Restore("SafePermit_Rehearsal_" + new string('a', 32), artifact, [new(1, logical, "D", @"C:\Data\x.mdf"), new(2, "log", "L", @"C:\Log\x.ldf")]);
        Assert.DoesNotContain(logical, restore.Text); Assert.Equal(logical, restore.Parameters["@logical0"]);
        Assert.Contains("QUOTENAME(@target)", restore.Text); Assert.Contains("REPLACE(@logical0", restore.Text);
        Assert.Contains("DB_ID(@target) IS NOT NULL THROW", restore.Text);
        var read = RecoverySql.TableRead("dbo", "rows]", ["id", "hidden-start", "value]"]);
        Assert.Equal("SELECT [id],[hidden-start],[value]]] FROM [dbo].[rows]]];", read.Text);
        Assert.Throws<Refusal>(() => RecoverySql.TableRead("dbo", "rows", []));
        foreach (var query in new[] { backup.Text, restore.Text })
        {
            Assert.DoesNotContain("DROP DATABASE", query, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotContain("SINGLE_USER", query, StringComparison.OrdinalIgnoreCase);
            Assert.DoesNotMatch(@"(?i)\bWITH\s+REPLACE\b|(?<!NO)\bFORMAT\b|(?<!NO)\bINIT\b", query);
            Assert.DoesNotContain("SafePermit_Dev", query);
        }
    }
    [Fact]
    public async Task CLI_help_invalid_arguments_and_cleanup_execution_cannot_open_a_database()
    {
        Assert.Equal(0, await Program.Main(["--help"]));
        Assert.Equal(2, await Program.Main(["backup"]));
        Assert.Equal(2, await Program.Main(["cleanup", "--config", "never-read.json"]));
        Assert.Equal(2, await Program.Main(["backup", "--config", "x", "--config", "y", "--plan", "z", "--approve", "x"]));
    }
    [Fact]
    public async Task No_cleanup_method_or_implicit_retry_exists_and_backup_failure_retains_intent()
    {
        Assert.DoesNotContain(typeof(Engine).GetMethods(), m => m.Name.Contains("Delete") || m.Name.Contains("Cleanup"));
        var f = new Fixture(); var plan = await f.Engine.PlanBackup(f.Db.Manifest); f.Db.FailBackup = true;
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Backup(plan));
        await Assert.ThrowsAsync<Refusal>(() => f.Engine.Backup(plan)); Assert.Equal(1, f.Db.BackupCalls);
        Assert.True(f.Files.Entries.ContainsKey(Path.Combine(f.Settings.EvidenceDirectory, "intent-" + plan.RunId + ".json")));
    }
}
