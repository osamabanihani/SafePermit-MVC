using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Cli;

/// <summary>
/// Console checks for a deployment, safe to run on a live system (read-only, no values printed):
///   dotnet SafePermit.Web.dll --check-config         configuration only, no database needed
///   dotnet SafePermit.Web.dll --verify-deployment    configuration, database reachability, pending migrations, roles, first admin, platform owner
///   dotnet SafePermit.Web.dll --check-installation-switches   both switches that must be off before structured plans are installed are explicitly false (document 77)
///   dotnet SafePermit.Web.dll --report-runtime-identity   prints the database identity this process connects as (one RUNTIME-IDENTITY line, no secrets; evidence for document 78, block E)
/// Exit code 0 when nothing failed (warnings do not fail), 1 otherwise.
/// </summary>
public static class DeploymentChecks
{
    public static bool IsCheckRun(string[] args) => args.Contains("--check-config") || args.Contains("--verify-deployment") || args.Contains(InstallationSwitches) || args.Contains(ReportRuntimeIdentity);

    public const string ReportRuntimeIdentity = "--report-runtime-identity", IdentityReportPrefix = "RUNTIME-IDENTITY ";

    public const string InstallationSwitches = "--check-installation-switches";
    private static readonly string[] MustBeDisabled = [StructuredIsolationOptions.SettingName, "SimopsAdvisory:Durable:Enabled"];

    public static async Task<int> RunAsync(IServiceProvider services, IConfiguration configuration, string environment, string[] args, TextWriter output)
    {
        var failed = 0;
        void Line(string tag, string text) { output.WriteLine($"[{tag}] {text}"); if (tag == "FAIL") failed++; }
        output.WriteLine($"SafePermit deployment check — environment: {environment}");
        var issues = ConfigurationCheck.Run(configuration, environment);
        foreach (var issue in issues) Line(issue.Level == CheckLevel.Error ? "FAIL" : "WARN", $"{issue.Key}: {issue.Message}");
        if (!issues.Any(i => i.Level == CheckLevel.Error)) Line("PASS", "Configuration has no errors.");

        if (args.Contains(InstallationSwitches))
            foreach (var key in MustBeDisabled)
            {
                // A missing value is not enough: the durable advisory pass is on by default.
                if (bool.TryParse(configuration[key], out var enabled) && !enabled) Line("PASS", $"Installation switch {key} is explicitly false.");
                else Line("FAIL", $"Installation switch {key} is not explicitly false.");
            }

        if (args.Contains(ReportRuntimeIdentity))
        {
            // What the database says about this process's connection. It does not say which account or service runs the process, and it is only as trustworthy as whoever ran it.
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetService<SafePermitDbContext>();
            if (db is null) Line("FAIL", "Database is not configured.");
            else
            {
                try
                {
                    var connection = db.Database.GetDbConnection();
                    if (connection.State != System.Data.ConnectionState.Open) await connection.OpenAsync();
                    await using var command = connection.CreateCommand();
                    command.CommandText = "SELECT DB_NAME(), SUSER_SNAME(), ORIGINAL_LOGIN(), CONVERT(varchar(200),SUSER_SID(ORIGINAL_LOGIN()),1), USER_NAME()";
                    await using var reader = await command.ExecuteReaderAsync();
                    await reader.ReadAsync();
                    string? Text(int i) => reader.IsDBNull(i) ? null : reader.GetString(i);
                    output.WriteLine(IdentityReportPrefix + System.Text.Json.JsonSerializer.Serialize(new { database = Text(0), login = Text(1), originalLogin = Text(2), originalSid = Text(3), databaseUser = Text(4) }));
                }
                catch (Exception) { Line("FAIL", "The identity could not be read with the configured connection."); }
            }
        }

        if (args.Contains("--verify-deployment"))
        {
            using var scope = services.CreateScope();
            var db = scope.ServiceProvider.GetService<SafePermitDbContext>();
            if (db is null) Line("FAIL", "Database is not configured.");
            else
            {
                try
                {
                    if (!await db.Database.CanConnectAsync()) Line("FAIL", "The database cannot be reached with the configured connection.");
                    else
                    {
                        Line("PASS", "Database is reachable.");
                        var all = (await db.Database.GetPendingMigrationsAsync()).ToList();
                        // A feature migration (FeatureMigrations) is required only while its switch is on; the feature refuses to work without it.
                        var optional = all.Where(m => SafePermit.Data.Migrations.FeatureMigrations.All.Any(f => f.Migration == m && !configuration.GetValue(f.Switch, false))).ToList();
                        var pending = all.Except(optional).ToList();
                        if (pending.Count > 0) Line("FAIL", $"{pending.Count} migration(s) not applied: {string.Join(", ", pending)}. Apply them before starting the new version.");
                        else if (optional.Count == 0) Line("PASS", "All migrations are applied.");
                        else Line("PASS", "All required migrations are applied.");
                        foreach (var m in optional)   // reported whether or not required migrations are also missing
                            Line("WARN", $"Migration {m} is not applied. Only {SafePermit.Data.Migrations.FeatureMigrations.All.First(f => f.Migration == m).Switch} needs it, and it is off; that feature refuses to start without it.");
                        var plans = scope.ServiceProvider.GetService<StructuredIsolationInfrastructure>();
                        if (plans is not null && (await db.Database.GetAppliedMigrationsAsync()).Any(m => m.EndsWith(StructuredIsolationInfrastructure.MigrationSuffix, StringComparison.Ordinal)))
                        {
                            var problems = (await plans.InspectAsync(CancellationToken.None)).Where(p => p.StartsWith("GUARD:", StringComparison.Ordinal)).ToList();
                            var fatal = StructuredIsolationOptions.From(configuration).Enabled || problems.Contains(StructuredIsolationInfrastructure.GuardSealed);
                            if (problems.Count == 0) Line("PASS", "The structured isolation plan retention guard is present and verified.");
                            else Line(fatal ? "FAIL" : "WARN", $"Structured isolation plan retention guard: {string.Join(", ", problems)}. Structured plans stay unavailable while this lasts (document 74).");
                        }
                        if (pending.Count == 0)
                        {
                            var roles = await db.Roles.Select(r => r.Key).ToListAsync();
                            var missing = new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner }.Except(roles).ToList();
                            if (missing.Count > 0) Line("FAIL", $"Reference data is incomplete (missing roles: {string.Join(", ", missing)}). Run --seed-reference-data.");
                            else Line("PASS", "Reference data (roles and permissions) is present.");
                            var hasAdmin = await db.UserRoles.AnyAsync(ur => db.Roles.Any(r => r.Id == ur.RoleId && (r.Key == RoleKeys.SystemAdmin || r.Key == RoleKeys.Admin)))
                                           || await db.MembershipRoles.AnyAsync(mr => db.Roles.Any(r => r.Id == mr.RoleId && r.Key == RoleKeys.Admin));
                            Line(hasAdmin ? "PASS" : "WARN", hasAdmin ? "A company Admin exists." : "No company Admin yet. Run --create-first-admin.");
                            var hasOwner = await db.UserRoles.AnyAsync(ur => db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner));
                            Line(hasOwner ? "PASS" : "WARN", hasOwner ? "A platform owner exists." : "No platform owner yet. Run --create-platform-owner if the commercial workspace is used.");
                            var demo = await db.Users.AnyAsync(u => u.Email!.EndsWith("@demo.com") || u.Email!.EndsWith("@example.test") || u.Email!.EndsWith("@t.test"));
                            Line(demo ? "FAIL" : "PASS", demo ? "Accounts with demo/test addresses exist; remove them before real use." : "No demo or test accounts.");
                        }
                    }
                }
                catch (Exception) { Line("FAIL", "The database check failed (connection or permission problem). The error is in the application log."); }
            }
        }
        output.WriteLine(failed == 0 ? "RESULT: no failures." : $"RESULT: {failed} failure(s).");
        return failed == 0 ? 0 : 1;
    }
}
