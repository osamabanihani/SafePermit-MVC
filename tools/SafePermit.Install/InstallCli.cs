namespace SafePermit.Install;

public static class InstallCli
{
    private const string Usage = """
SafePermit structured isolation plan installation (slice S, document 77). Windows authentication; SQL Server tools (sqlcmd) required.
  plan                                                                     what the commands do; connects to nothing
  artifact      --repository <checkout> --app <app folder> --out <new folder>        script, hashes and commit from a clean build; connects to nothing
  inspect       --server <s> --database <d>                                          read only: identity, history, preflight
  apply         --server <s> --database <d> --approval <file> --artifact <folder> --app <folder> --evidence <new folder> --confirm <d>
  verify        --server <s> --database <d> --app <folder> --app-environment <name>   read only, installer identity
  verify-runtime --server <s> --database <d> --receipt <file> --app <folder> --app-environment <name> [--r8 require-no-ddl|record-only] [--service-report <file>]
                connection from SAFEPERMIT_RUNTIME_CONNECTION; five separate blocks (document 78). --r8 is the DBA's open decision and has no default: without it the result is RUNTIME_POLICY_PENDING.
                --service-report is the output of the application's --report-runtime-identity run by the service (operator-supplied evidence); without it the result is RUNTIME_CONFIG_NOT_ATTESTED.
  snapshot      --server <s> --database <d> --out <new file>                         read only: row hashes
  soft-rollback-check --server <s> --database <d> --snapshot <file> --app <folder> --app-environment <name>
  Add --trust-server-certificate where the server's certificate is not trusted (a decision of the operator).
There is no rollback, force, repair, clean-up or activation command. Exit codes: 0 done and verified, 1 failed, 2 refused (nothing executed), 3 incomplete (required evidence missing or unverifiable; verify-runtime only), 4 policy decision pending (verify-runtime only).
""";

    public static async Task<int> Main(string[] args) => await RunAsync(args, Console.Out, Console.Error);

    public static async Task<int> RunAsync(string[] args, TextWriter output, TextWriter error)
    {
        try
        {
            var command = args.Length == 0 ? "plan" : args[0];
            var options = new Dictionary<string, string>(StringComparer.Ordinal); var trust = false;
            for (var i = 1; i < args.Length; i++)
            {
                if (args[i] == "--trust-server-certificate") { trust = true; continue; }
                if (!args[i].StartsWith("--", StringComparison.Ordinal) || i + 1 >= args.Length || !options.TryAdd(args[i][2..], args[++i])) throw new RefusedException("USAGE", "Unreadable arguments. Run \"plan\".");
            }
            string Need(string name) => options.TryGetValue(name, out var value) ? value : throw new RefusedException("USAGE", $"--{name} is required.");
            void Only(params string[] names) { if (options.Keys.Except(names).FirstOrDefault() is { } extra) throw new RefusedException("USAGE", $"--{extra} is not an option of {command}."); }
            Target Where() => Target.Create(options.GetValueOrDefault("server"), options.GetValueOrDefault("database"), trust);

            switch (command)
            {
                case "plan": case "help":
                    output.WriteLine(Usage); return 0;
                case "artifact":
                {
                    Only("repository", "app", "out");
                    var manifest = Artifact.Create(Path.GetFullPath(Need("app")), Path.GetFullPath(Need("out")), Artifact.Revision(Path.GetFullPath(Need("repository"))));
                    output.WriteLine(Json.Write(manifest)); return 0;
                }
                case "inspect":
                {
                    Only("server", "database");
                    var facts = await TargetReader.ReadAsync(Where()); var state = Preflight.Assess(facts);
                    output.WriteLine(Json.Write(new { facts, start = state.Kind.ToString(), pending = state.Pending, problems = state.Problems.Select(p => $"{p.Code}: {p.Message}") }));
                    return state.Ok ? 0 : 1;
                }
                case "apply":
                {
                    Only("server", "database", "approval", "artifact", "app", "evidence", "confirm");
                    var receipt = await Installer.ApplyAsync(Where(), Path.GetFullPath(Need("approval")), Path.GetFullPath(Need("artifact")), Path.GetFullPath(Need("app")), Path.GetFullPath(Need("evidence")), Need("confirm"));
                    output.WriteLine(Json.Write(receipt)); return receipt.Status == Installer.Failed ? 1 : 0;
                }
                case "verify":
                {
                    Only("server", "database", "app", "app-environment");
                    var (ok, problems, facts) = await Installer.VerifyAsync(Where(), Path.GetFullPath(Need("app")), Need("app-environment"));
                    output.WriteLine(Json.Write(new { status = ok ? Installer.Verified : Installer.Failed, identity = facts.Login, problems })); return ok ? 0 : 1;
                }
                case "verify-runtime":
                {
                    Only("server", "database", "receipt", "app", "app-environment", "r8", "service-report");
                    var target = Where(); var receiptPath = Path.GetFullPath(Need("receipt")); var receipt = Json.Read<Receipt>(receiptPath, "RECEIPT");
                    if (!receipt.Database.Equals(target.Database, StringComparison.OrdinalIgnoreCase) || !receipt.Server.Equals(target.Server, StringComparison.OrdinalIgnoreCase)) throw new RefusedException("RECEIPT", "The receipt is of another database.");
                    var policy = RuntimeVerification.ReadPolicy(options.GetValueOrDefault("r8"));
                    var service = options.TryGetValue("service-report", out var reportPath) ? RuntimeVerification.ReadServiceReport(Path.GetFullPath(reportPath)) : null;
                    var connection = Environment.GetEnvironmentVariable("SAFEPERMIT_RUNTIME_CONNECTION") ?? throw new RefusedException("RUNTIME_CONNECTION", "Set SAFEPERMIT_RUNTIME_CONNECTION to the connection the service will use.");
                    var result = await Installer.VerifyRuntimeAsync(target, connection, RuntimeVerification.ClaimOf(receipt, receiptPath), policy, service, Path.GetFullPath(Need("app")), Need("app-environment"));
                    output.WriteLine(Json.Write(result));
                    return result.Category switch { RuntimeVerification.CompleteCategory => 0, RuntimeVerification.Incomplete => 3, RuntimeVerification.PolicyPendingCategory => 4, _ => 1 };
                }
                case "snapshot":
                {
                    Only("server", "database", "out");
                    Json.WriteNew(Path.GetFullPath(Need("out")), await Installer.SnapshotAsync(Where())); output.WriteLine("Snapshot written."); return 0;
                }
                case "soft-rollback-check":
                {
                    Only("server", "database", "snapshot", "app", "app-environment");
                    var before = Json.Read<Installer.Snapshot>(Path.GetFullPath(Need("snapshot")), "SNAPSHOT");
                    var (ok, problems, others) = await Installer.SoftRollbackCheckAsync(Where(), before, Path.GetFullPath(Need("app")), Need("app-environment"));
                    output.WriteLine(Json.Write(new { status = ok ? Installer.Verified : Installer.Failed, problems, otherTablesChanged = others })); return ok ? 0 : 1;
                }
                default:
                    throw new RefusedException("USAGE", $"Unknown command \"{command}\". Run \"plan\".");
            }
        }
        catch (RefusedException refused) { error.WriteLine($"Refused ({refused.Code}): {refused.Message}"); return 2; }
        catch (Exception failure) { error.WriteLine("Failed: " + failure.Message); return 1; }
    }
}
