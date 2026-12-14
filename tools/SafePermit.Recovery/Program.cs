using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.Data.SqlClient;

namespace SafePermit.Recovery;

public static class Program
{
    private const string Help = """
        SafePermit.Recovery — explicit local Windows / SQL Server 2022+ operator tool.
        No application configuration, SQL password, implicit database, migration or delete command.
        Help performs no connection. See docs/deployment/BACKUP-RESTORE.md before using.

        capture-manifest --config <settings.json> --out <new signed manifest.json>
        plan-backup      --config <settings.json> --manifest <signed manifest.json> --out <new plan.json>
        backup           --config <settings.json> --plan <signed plan.json> --approve <exact file SHA256>
        plan-restore     --config <settings.json> --receipt <signed backup receipt.json> --out <new plan.json>
        restore          --config <settings.json> --plan <signed plan.json> --approve <exact file SHA256>
        verify           --config <settings.json> --receipt <signed restore receipt.json> --out <new verification.json>
        cleanup-plan     --config <settings.json> --receipt <signed restore receipt.json> --out <new cleanup request.json>

        The operator must inject SAFEPERMIT_RECOVERY_KEY as a secret-store base64 32-byte key.
        No backup or restore is authorized merely by creating a plan. Review it and obtain approval first.
        cleanup-plan creates an authenticated review request ONLY; this tool has no deletion capability.
        """;
    public static async Task<int> Main(string[] args)
    {
        if (args.Length == 0 || args is ["--help"] or ["help"]) { Console.WriteLine(Help); return 0; }
        byte[]? key = null;
        try
        {
            var supported = new Dictionary<string, string[]>
            {
                ["capture-manifest"] = ["config", "out"], ["plan-backup"] = ["config", "manifest", "out"],
                ["backup"] = ["config", "plan", "approve"], ["plan-restore"] = ["config", "receipt", "out"],
                ["restore"] = ["config", "plan", "approve"], ["verify"] = ["config", "receipt", "out"],
                ["cleanup-plan"] = ["config", "receipt", "out"]
            };
            Guard.Require(supported.ContainsKey(args[0]) && args.Length % 2 == 1, "INVALID_ARGUMENTS");
            var options = new Dictionary<string, string>();
            for (var i = 1; i < args.Length; i += 2)
                Guard.Require(args[i].StartsWith("--") && supported[args[0]].Contains(args[i][2..]) && options.TryAdd(args[i][2..], args[i + 1]), "INVALID_OR_DUPLICATE_ARGUMENT");
            Guard.Require(supported[args[0]].All(options.ContainsKey), "EXPLICIT_ARGUMENTS_REQUIRED");
            if (!OperatingSystem.IsWindows()) throw new Refusal("LOCAL_WINDOWS_ONLY");
            var settings = JsonSerializer.Deserialize<Settings>(File.ReadAllBytes(options["config"]), Documents.Json) ?? throw new Refusal("SETTINGS_REQUIRED");
            settings.Validate(); var files = new LocalFiles(); files.Validate(settings);
            key = Convert.FromBase64String(Environment.GetEnvironmentVariable("SAFEPERMIT_RECOVERY_KEY") ?? "");
            Guard.Require(key.Length == 32, "SECRET_STORE_KEY_REQUIRED"); var docs = new Documents(key);
            T Read<T>(string name, string kind)
            {
                Guard.Require(LocalFiles.Within(options[name], settings.EvidenceDirectory), "DOCUMENT_OUTSIDE_EVIDENCE_ROOT");
                using var locked = files.ReadLock(options[name]);
                var bytes = File.ReadAllBytes(options[name]);
                return docs.Read<T>(kind, bytes);
            }
            var manifest = args[0] == "plan-backup" ? Read<Manifest>("manifest", "manifest") : null;
            Plan? plan = null;
            if (args[0] is "backup" or "restore")
            {
                Guard.Require(LocalFiles.Within(options["plan"], settings.EvidenceDirectory), "DOCUMENT_OUTSIDE_EVIDENCE_ROOT");
                using var locked = files.ReadLock(options["plan"]);
                plan = docs.ApprovedPlan(File.ReadAllBytes(options["plan"]), options["approve"]);
            }
            var backup = args[0] == "plan-restore" ? Read<BackupReceipt>("receipt", "backup") : null;
            var restored = args[0] is "verify" or "cleanup-plan" ? Read<RestoreReceipt>("receipt", "restore") : null;
            if (options.TryGetValue("out", out var output))
            {
                Guard.Require(LocalFiles.Within(output, settings.EvidenceDirectory), "DOCUMENT_OUTSIDE_EVIDENCE_ROOT"); files.NewPath(output);
            }
            await using var database = new SqlDatabase(settings);
            var engine = new Engine(settings, database, files, docs);
            switch (args[0])
            {
                case "capture-manifest": engine.Write(output!, "manifest", await engine.Capture()); break;
                case "plan-backup": engine.Write(output!, "plan", await engine.PlanBackup(manifest!)); break;
                case "plan-restore": engine.Write(output!, "plan", await engine.PlanRestore(backup!)); break;
                case "backup": await engine.Backup(plan!); Console.WriteLine("BACKUP_RECORDED; actual restore verification still required."); break;
                case "restore": await engine.Restore(plan!); Console.WriteLine("REHEARSAL_RETAINED; separate verify command required. Never start the application on this database."); break;
                case "verify": engine.Write(output!, "verification", await engine.Verify(restored!)); break;
                case "cleanup-plan":
                    await engine.Verify(restored!);
                    engine.Write(output!, "cleanup-request", new { restored!.RunId, restored.Server, restored.Target, restored.Restored.DatabaseGuid,
                        ReceiptHash = files.Hash(options["receipt"]), DeletionAuthorized = false, Note = "Separate DBA change approval required. No deletion command exists in this tool." });
                    break;
            }
            if (output != null) Console.WriteLine("DOCUMENT_RECORDED SHA256=" + files.Hash(output));
            return 0;
        }
        catch (Refusal refusal) { Console.Error.WriteLine("REFUSED " + refusal.Code + "; nothing was certified. Retain any intent/partial artifacts; do not retry blindly."); return 2; }
        catch (SqlException error) { Console.Error.WriteLine("REFUSED SQL_OPERATION_FAILED number=" + error.Number + "; no automatic retry or cleanup. Raw SQL diagnostics are deliberately withheld."); return 3; }
        catch (Exception) { Console.Error.WriteLine("REFUSED INPUT_IO_OR_PERMISSION_FAILURE; no automatic retry or cleanup. No sensitive diagnostic was logged."); return 4; }
        finally { if (key != null) CryptographicOperations.ZeroMemory(key); }
    }
}
