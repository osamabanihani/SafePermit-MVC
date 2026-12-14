using SafePermit.Install;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// Pure classification of the runtime verification (document 78, section 2). No connection and no second login: every combination of observations is supplied, because a separately
/// authenticated identity is not available and is not created. These tests show how the tool judges evidence; they are not evidence about any real service.
/// </summary>
public sealed class RuntimeVerificationTests
{
    private const string Db = "SafePermit_Test_x";
    private static ObservedIdentity Who(string name, string? sid, bool impersonated = false, bool? ddl = false) =>
        new(impersonated ? "S-1-sidlike" : name, name, sid, "dbuser", impersonated, ddl, ddl, ddl, ddl, ddl, ddl, ddl);
    private static readonly ObservedIdentity Installer = Who("DOMAIN\\installer", "0xA1");
    private static readonly ObservedIdentity Service = Who("DOMAIN\\service", "0xB2");
    private static readonly ReceiptClaim Claim = new("DOMAIN\\installer", "0xA1", "hash");
    private static readonly ServiceEvidence Report = new("reporthash", Db, "0xB2", "DOMAIN\\service");

    private static RuntimeReport Run(ObservedIdentity? runtime = null, string deployment = "PASS", string? policy = RuntimeVerification.RequireNoDdl, ServiceEvidence? service = null, ReceiptClaim? claim = null, ObservedIdentity? mine = null)
        => RuntimeVerification.Classify(runtime ?? Service, mine ?? Installer, claim ?? Claim, deployment, policy, service ?? Report, Db);

    private static string State(RuntimeReport report, string id) => report.Blocks.Single(b => b.Id == id).State;

    [Fact]
    public void Success_needs_every_block_and_says_what_it_is_not()
    {
        var report = Run();
        Assert.Equal(RuntimeVerification.Complete, report.Status); Assert.Equal(RuntimeVerification.CompleteCategory, report.Category); Assert.Empty(report.AlsoOpen);
        Assert.Equal(["A", "B", "C", "D", "R-8", "E"], report.Blocks.Select(b => b.Id));
        Assert.Equal(["OBSERVED", "SEPARATE", "PASS", "NO_DDL_OBSERVED", RuntimeVerification.RequireNoDdl, "ATTESTED_MATCH"], report.Blocks.Select(b => b.State));
        Assert.Contains("OPERATOR-SUPPLIED", report.Blocks.Single(b => b.Id == "E").Provenance);   // never described as independent verification
        Assert.Contains(report.Limits, l => l.Contains("does not show which account"));
        Assert.DoesNotContain("RUNTIME_VERIFIED", report.Status);
    }

    [Fact]
    public void A_different_installer_name_alone_never_establishes_a_separate_identity()
    {
        // The receipt names someone else, but the identity running the tool has the very SID that the runtime connection has.
        var sameSid = Run(runtime: Installer, claim: new("someone-else", "0xC3", "h"));
        Assert.Equal("SAME", State(sameSid, "B")); Assert.Equal(RuntimeVerification.NotSeparate, sameSid.Status); Assert.Equal(RuntimeVerification.Failed, sameSid.Category);
        // A receipt that records only a name (no SID), with a runtime login that differs from this tool's: still not established.
        var nameOnly = Run(claim: new("DOMAIN\\installer", null, "h"));
        Assert.Equal("INDETERMINATE", State(nameOnly, "B")); Assert.Equal(RuntimeVerification.IdentityNotEstablished, nameOnly.Status); Assert.Equal(RuntimeVerification.Incomplete, nameOnly.Category);
        // The receipt's name is the runtime login's name: the same account, whatever any SID says.
        Assert.Equal("SAME", State(Run(claim: new("domain\\service", "0xA1", "h")), "B"));
        // The receipt's SID is the runtime SID.
        Assert.Equal("SAME", State(Run(claim: new("DOMAIN\\installer", "0xB2", "h")), "B"));
        // The tool's own identity unknown: nothing to compare with.
        Assert.Equal("INDETERMINATE", State(RuntimeVerification.Classify(Service, null, Claim, "PASS", RuntimeVerification.RecordOnly, Report, Db), "B"));
    }

    [Fact]
    public void An_impersonated_context_is_never_a_separate_identity()
    {
        var report = Run(runtime: Who("DOMAIN\\installer", "0xA1", impersonated: true), service: Report with { OriginalSid = "0xA1" });
        Assert.Equal("INDETERMINATE", State(report, "B")); Assert.NotEqual(RuntimeVerification.Complete, report.Status);
        Assert.Equal(RuntimeVerification.Incomplete, report.Category);
        Assert.Contains("impersonated", string.Join(" ", report.Blocks.Single(b => b.Id == "B").Notes));
    }

    [Fact]
    public void A_missing_policy_leaves_the_result_pending_and_never_successful()
    {
        var report = Run(policy: null);
        Assert.Equal(RuntimeVerification.PolicyPending, report.Status); Assert.Equal(RuntimeVerification.PolicyPendingCategory, report.Category);
        Assert.Equal("NOT_SUPPLIED", State(report, "R-8"));
        // The same observations with DDL rights and no policy are pending as well: nothing decides for the DBA.
        Assert.Equal(RuntimeVerification.PolicyPending, Run(runtime: Who("DOMAIN\\service", "0xB2", ddl: true), policy: null).Status);
        // A failed check outranks a pending decision.
        Assert.Equal(RuntimeVerification.GuardFailed, Run(policy: null, deployment: "FAIL").Status);
    }

    [Fact]
    public void Unverifiable_failed_and_passing_guards_stay_distinct()
    {
        var pass = Run(); var unknown = Run(deployment: "UNVERIFIABLE"); var failed = Run(deployment: "FAIL");
        Assert.Equal(RuntimeVerification.Complete, pass.Status);
        Assert.Equal((RuntimeVerification.GuardNotVerified, RuntimeVerification.Incomplete, "UNVERIFIABLE"), (unknown.Status, unknown.Category, State(unknown, "C")));
        Assert.Equal((RuntimeVerification.GuardFailed, RuntimeVerification.Failed, "FAIL"), (failed.Status, failed.Category, State(failed, "C")));
    }

    [Fact]
    public void The_privilege_assessment_is_judged_only_against_a_stated_policy_and_unknown_rights_are_incomplete()
    {
        var ddl = Who("DOMAIN\\service", "0xB2", ddl: true);
        var rejected = Run(runtime: ddl, policy: RuntimeVerification.RequireNoDdl);
        Assert.Equal((RuntimeVerification.PrivilegeNotAccepted, RuntimeVerification.Failed, "DDL_CAPABLE"), (rejected.Status, rejected.Category, State(rejected, "D")));
        var recorded = Run(runtime: ddl, policy: RuntimeVerification.RecordOnly);
        Assert.Equal(RuntimeVerification.Complete, recorded.Status); Assert.Equal("DDL_CAPABLE", State(recorded, "D"));   // recorded, not judged and not approved
        Assert.Contains("not approval", recorded.Blocks.Single(b => b.Id == "R-8").Notes[0]);
        var unknown = Run(runtime: Who("DOMAIN\\service", "0xB2", ddl: null));
        Assert.Equal((RuntimeVerification.PrivilegeIncomplete, RuntimeVerification.Incomplete, "INCOMPLETE"), (unknown.Status, unknown.Category, State(unknown, "D")));
    }

    [Fact]
    public void The_service_report_is_operator_evidence_and_must_match_the_observed_identity()
    {
        var none = RuntimeVerification.Classify(Service, Installer, Claim, "PASS", RuntimeVerification.RequireNoDdl, null, Db);
        Assert.Equal((RuntimeVerification.ConfigNotAttested, RuntimeVerification.Incomplete, "NOT_PROVIDED"), (none.Status, none.Category, State(none, "E")));
        Assert.Null(none.ServiceReportSha256);
        var otherSid = Run(service: Report with { OriginalSid = "0xFF" });
        Assert.Equal((RuntimeVerification.ConfigMismatch, RuntimeVerification.Failed, "MISMATCH"), (otherSid.Status, otherSid.Category, State(otherSid, "E")));
        Assert.Equal("MISMATCH", State(Run(service: Report with { Database = "SafePermit_Test_other" }), "E"));
        Assert.Equal("MISMATCH", State(Run(service: Report with { OriginalSid = null }), "E"));
        Assert.Equal("reporthash", Run().ServiceReportSha256);
    }

    [Fact]
    public void No_observed_connection_is_a_failed_check_and_the_worst_block_decides_the_category()
    {
        var none = RuntimeVerification.Classify(null, Installer, Claim, "UNVERIFIABLE", RuntimeVerification.RequireNoDdl, Report, Db);
        Assert.Equal((RuntimeVerification.NotObserved, RuntimeVerification.Failed, "NOT_OBSERVED"), (none.Status, none.Category, State(none, "A")));
        Assert.Equal("unknown", none.Login);
        // An incomplete identity does not hide a failed guard.
        var mixed = Run(claim: new("DOMAIN\\installer", null, "h"), deployment: "FAIL");
        Assert.Equal((RuntimeVerification.GuardFailed, RuntimeVerification.Failed), (mixed.Status, mixed.Category));
        Assert.Contains(RuntimeVerification.IdentityNotEstablished, mixed.AlsoOpen);
    }

    [Fact]
    public void Every_combination_succeeds_only_when_every_required_block_holds()
    {
        ObservedIdentity?[] runtimes = [null, Service, Installer, Who("DOMAIN\\installer", "0xA1", impersonated: true)];
        string[] deployments = ["PASS", "FAIL", "UNVERIFIABLE"];
        string?[] policies = [null, RuntimeVerification.RequireNoDdl, RuntimeVerification.RecordOnly];
        bool?[] ddls = [false, true, null];
        ServiceEvidence?[] services = [null, Report, Report with { OriginalSid = "0x00" }];
        var checkedCount = 0;
        foreach (var runtime in runtimes) foreach (var deployment in deployments) foreach (var policy in policies) foreach (var ddl in ddls) foreach (var service in services)
        {
            var observed = runtime is null ? null : runtime with { CreateTable = ddl, AlterSchema = ddl, DdlTrigger = ddl, Control = ddl, DbOwner = ddl, DdlAdmin = ddl, Sysadmin = ddl };
            var report = RuntimeVerification.Classify(observed, Installer, Claim, deployment, policy, service, Db);
            var expected = observed is { Impersonated: false } && observed.OriginalSid == "0xB2" && deployment == "PASS" && policy is not null && ddl is not null && (ddl == false || policy == RuntimeVerification.RecordOnly) && service == Report;
            Assert.True((report.Status == RuntimeVerification.Complete) == expected, $"{runtime?.OriginalLogin} {deployment} {policy} {ddl} {service?.OriginalSid}: {report.Status}");
            Assert.True((report.Category == RuntimeVerification.CompleteCategory) == expected);
            checkedCount++;
        }
        Assert.Equal(4 * 3 * 3 * 3 * 3, checkedCount);
    }

    [Fact]
    public void The_applications_check_is_read_as_pass_unverifiable_or_fail_and_unrecognised_output_is_never_a_pass()
    {
        string Output(params string[] lines) => string.Join("\r\n", lines);
        Assert.Equal("PASS", RuntimeVerification.JudgeDeployment(Output("[PASS] Database is reachable.", SafePermit.Install.Installer.MigrationsLine, SafePermit.Install.Installer.GuardLine, "RESULT: no failures.")));
        Assert.Equal("UNVERIFIABLE", RuntimeVerification.JudgeDeployment(Output(SafePermit.Install.Installer.MigrationsLine, $"[WARN] Structured isolation plan retention guard: {StructuredIsolationInfrastructure.GuardUnverifiable}. Structured plans stay unavailable while this lasts (document 74).")));
        foreach (var code in new[] { StructuredIsolationInfrastructure.GuardMissing, StructuredIsolationInfrastructure.GuardDisabled, StructuredIsolationInfrastructure.GuardAltered, StructuredIsolationInfrastructure.GuardSealed })
            Assert.Equal("FAIL", RuntimeVerification.JudgeDeployment(Output(SafePermit.Install.Installer.MigrationsLine, $"[FAIL] Structured isolation plan retention guard: {code}. Structured plans stay unavailable while this lasts (document 74).")));
        Assert.Equal("FAIL", RuntimeVerification.JudgeDeployment(Output("[FAIL] 2 migration(s) not applied: a, b. Apply them before starting the new version.")));
        Assert.Equal("FAIL", RuntimeVerification.JudgeDeployment(Output("[FAIL] The database cannot be reached with the configured connection.")));
        Assert.Equal("UNVERIFIABLE", RuntimeVerification.JudgeDeployment(Output("[FAIL] The database check failed (connection or permission problem). The error is in the application log.")));
        Assert.Equal("UNVERIFIABLE", RuntimeVerification.JudgeDeployment(""));
        Assert.Equal("UNVERIFIABLE", RuntimeVerification.JudgeDeployment("timed out and was stopped"));
        Assert.Equal("UNVERIFIABLE", RuntimeVerification.JudgeDeployment(Output(SafePermit.Install.Installer.GuardLine)));   // one of the two lines is not enough
    }

    [Fact]
    public void The_policy_and_the_service_report_are_explicit_inputs_with_no_default()
    {
        Assert.Null(RuntimeVerification.ReadPolicy(null));
        Assert.Equal(RuntimeVerification.RecordOnly, RuntimeVerification.ReadPolicy("record-only"));
        Assert.Equal("USAGE", Assert.Throws<RefusedException>(() => RuntimeVerification.ReadPolicy("allow")).Code);
        Assert.Equal("USAGE", Assert.Throws<RefusedException>(() => RuntimeVerification.ReadPolicy("")).Code);

        var folder = Path.Combine(Path.GetTempPath(), "sp-report-" + Guid.NewGuid().ToString("N")); Directory.CreateDirectory(folder);
        try
        {
            var line = Path.Combine(folder, "line.txt"); File.WriteAllText(line, "SafePermit deployment check\r\n[PASS] Configuration has no errors.\r\nRUNTIME-IDENTITY {\"database\":\"d\",\"login\":\"l\",\"originalLogin\":\"o\",\"originalSid\":\"0x01\",\"databaseUser\":\"u\"}\r\nRESULT: no failures.\r\n");
            var parsed = RuntimeVerification.ReadServiceReport(line);
            Assert.Equal(("d", "0x01", "o"), (parsed.Database, parsed.OriginalSid, parsed.OriginalLogin)); Assert.Equal(RuntimeVerification.Sha256(File.ReadAllBytes(line)), parsed.Sha256);
            var json = Path.Combine(folder, "report.json"); File.WriteAllText(json, "{\"database\":\"d\",\"originalSid\":\"0x02\"}");
            Assert.Equal("0x02", RuntimeVerification.ReadServiceReport(json).OriginalSid);
            var junk = Path.Combine(folder, "junk.txt"); File.WriteAllText(junk, "not a report");
            Assert.Equal("SERVICE_REPORT", Assert.Throws<RefusedException>(() => RuntimeVerification.ReadServiceReport(junk)).Code);
            Assert.Equal("SERVICE_REPORT", Assert.Throws<RefusedException>(() => RuntimeVerification.ReadServiceReport(Path.Combine(folder, "missing.txt"))).Code);
        }
        finally { Directory.Delete(folder, true); }
    }
}
