using System.Diagnostics;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// The offline AI commands must start in Development even when no database is configured (they never touch it), while a normal start keeps validating the whole service container.
/// These tests start the real application as a child process; none sends a request to a provider and none connects to a database.
/// </summary>
public sealed class AiCommandStartupTests
{
    private static async Task<(int Code, string Output)> Run(string environment, string? connectionString, params string[] args)
    {
        var dll = typeof(Program).Assembly.Location;
        var info = new ProcessStartInfo("dotnet") { RedirectStandardOutput = true, RedirectStandardError = true, UseShellExecute = false, WorkingDirectory = Path.GetDirectoryName(dll)! };
        info.ArgumentList.Add(dll); foreach (var a in args) info.ArgumentList.Add(a);
        info.Environment["ASPNETCORE_ENVIRONMENT"] = environment;
        info.Environment["DOTNET_ENVIRONMENT"] = environment;
        // A whitespace connection string is "not configured" to the application, and also overrides any developer secret on this machine. No database is ever contacted.
        info.Environment["ConnectionStrings__SafePermit"] = connectionString ?? " ";
        foreach (var vendor in new[] { "OpenAI", "Anthropic", "Gemini" }) { info.Environment[$"Ai__{vendor}__ApiKey"] = ""; info.Environment[$"Ai__{vendor}__Model"] = ""; }
        info.Environment["Ai__Enabled"] = "false"; info.Environment["Ai__Provider"] = "disabled";
        using var process = Process.Start(info)!;
        var stdout = process.StandardOutput.ReadToEndAsync(); var stderr = process.StandardError.ReadToEndAsync();
        using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(90));
        try { await process.WaitForExitAsync(cts.Token); }
        catch (OperationCanceledException) { process.Kill(true); throw new Xunit.Sdk.XunitException("The command did not finish in 90 seconds."); }
        return (process.ExitCode, await stdout + await stderr);
    }

    [Fact]
    public async Task The_smoke_command_starts_in_development_without_a_database_and_refuses_without_live()
    {
        var run = await Run("Development", null, "--ai-smoke", "--provider", "gemini");
        Assert.Equal(3, run.Code);                                    // refused before any request, not a crash
        Assert.Contains("Add --live", run.Output);
        Assert.DoesNotContain("Unable to resolve service", run.Output); Assert.DoesNotContain("Unhandled exception", run.Output);
    }

    [Fact]
    public async Task The_smoke_command_with_live_but_no_key_stops_before_any_request()
    {
        var run = await Run("Development", null, "--ai-smoke", "--provider", "gemini", "--live");
        Assert.Equal(3, run.Code);
        Assert.Contains("not configured", run.Output); Assert.Contains("Nothing was sent", run.Output);
        Assert.DoesNotContain("Unable to resolve service", run.Output);
    }

    [Fact]
    public async Task The_other_offline_ai_commands_also_start_without_a_database()
    {
        var plan = await Run("Development", null, "--ai-benchmark-plan", "validate", RepoFile("docs/ai/benchmark/benchmark-plan.template.json"));
        Assert.Equal(2, plan.Code); Assert.Contains("a real benchmark may not run", plan.Output);        // the template is incomplete by design: the exit code is the command's, not a crash
        var dataset = await Run("Development", null, "--eval-dataset", "validate", RepoFile("docs/ai/evaluation/scenarios.illustrative.json"));
        Assert.Equal(0, dataset.Code);
        var library = await Run("Development", null, "--hazard-library", "validate", RepoFile("docs/ai/review-package/candidate-content/hazard-library.candidate.json"));
        Assert.Equal(0, library.Code);
        var hash = await Run("Development", null, "--ai-prompt-hash");
        Assert.DoesNotContain("Unable to resolve service", hash.Output);
        var benchmark = await Run("Development", null, "--ai-benchmark", RepoFile("docs/ai/evaluation/scenarios.illustrative.json"));
        Assert.DoesNotContain("Unable to resolve service", benchmark.Output); Assert.DoesNotContain("Unhandled exception", benchmark.Output);
    }

    [Fact]
    public async Task The_activation_check_runs_without_a_database_and_refuses_when_evidence_is_missing()
    {
        var run = await Run("Development", null, "--ai-activation-check");
        Assert.Equal(2, run.Code);                                    // the default provider is "disabled", so no operational provider: refused, not a crash
        Assert.Contains("ACTIVATION: NO_OPERATIONAL_PROVIDER", run.Output); Assert.Contains("refused until they are resolved", run.Output);
        Assert.DoesNotContain("Unable to resolve service", run.Output);
        Assert.True(OfflineAiCommands.IsAny(["--ai-activation-check"]));
    }

    [Fact]
    public async Task A_normal_start_still_validates_the_whole_service_container()
    {
        // No offline AI switch: with no database configured the container is still checked (and rejected) in Development, exactly as before this fix.
        var run = await Run("Development", null, "--check-config");
        Assert.NotEqual(0, run.Code);
        Assert.Contains("Unable to resolve service for type 'SafePermit.Data.SafePermitDbContext'", run.Output);
    }

    [Fact]
    public async Task A_plain_development_start_without_a_connection_string_explains_what_to_do_instead_of_crashing()
    {
        var run = await Run("Development", null);                      // no command-line switch: what Visual Studio and `dotnet run` do
        Assert.Equal(1, run.Code);
        Assert.Contains("SafePermit cannot start", run.Output); Assert.Contains("dotnet user-secrets set", run.Output); Assert.Contains("ConnectionStrings:SafePermit", run.Output); Assert.Contains("Nothing was started", run.Output);
        Assert.DoesNotContain("Unable to resolve service", run.Output); Assert.DoesNotContain("Unhandled exception", run.Output);
        Assert.DoesNotContain("Password", run.Output);                 // the example uses Windows authentication; no secret is ever printed
    }

    [Fact]
    public void Only_the_offline_ai_switches_skip_container_validation()
    {
        foreach (var switchName in new[] { "--ai-smoke", "--ai-benchmark", "--ai-benchmark-plan", "--eval-dataset", "--hazard-library", "--ai-prompt-hash" }) Assert.True(OfflineAiCommands.IsAny([switchName]), switchName);
        foreach (var other in new[] { "--check-config", "--create-platform-owner", "--migrate", "--urls" }) Assert.False(OfflineAiCommands.IsAny([other]), other);
        Assert.False(OfflineAiCommands.IsAny([]));
    }
}
