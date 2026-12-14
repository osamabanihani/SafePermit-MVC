using System.Net;
using System.Text;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>Slow answers, timeouts and cancellation of the provider call and of the smoke command. All HTTP is a local handler; nothing is sent to a vendor.</summary>
public sealed class AiTimeoutTests
{
    /// <summary>Accepts the request and never answers until it is cancelled (what a model that is still "thinking" looks like to a non-streaming client).</summary>
    private sealed class NeverAnswers : HttpMessageHandler
    {
        public int Requests; public bool SawCancellation;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref Requests);
            try { await Task.Delay(Timeout.Infinite, cancellationToken); }
            catch (OperationCanceledException) { SawCancellation = true; throw; }
            throw new InvalidOperationException("unreachable");
        }
    }

    /// <summary>Answers with the recorded-shape success body after a delay.</summary>
    private sealed class AnswersAfter(TimeSpan delay, string provider) : HttpMessageHandler
    {
        public int Requests;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            Interlocked.Increment(ref Requests);
            await Task.Delay(delay, cancellationToken);
            return Fixture(provider, "success")();
        }
    }

    private static async Task<(int Code, string Text, string Dir)> Smoke(HttpMessageHandler handler, AiOptions options, params string[] args)
    {
        var dir = Path.Combine(Path.GetTempPath(), "timeout-" + Guid.NewGuid().ToString("N"));
        var writer = new StringWriter();
        var code = await AiSmokeCommand.RunAsync([.. args, "--record-dir", dir], options, production: false, writer, () => handler);
        return (code, writer.ToString(), dir);
    }

    [Fact]
    public async Task A_smoke_request_that_never_answers_stops_at_the_limit_sends_once_and_records_nothing()
    {
        var handler = new NeverAnswers();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var run = await Smoke(handler, Options(retries: 5), "--ai-smoke", "--provider", "gemini", "--live", "--timeout-seconds", "5");
        clock.Stop();
        Assert.Equal(4, run.Code);
        Assert.Contains("time limit 5 s", run.Text); Assert.Contains("Requests made: 1", run.Text);
        Assert.Contains("Timeout: gemini did not answer in time", run.Text); Assert.Contains("No response, not even headers", run.Text);
        Assert.Equal(1, handler.Requests);                                   // retries are off even though the configuration allows five
        Assert.True(handler.SawCancellation);                                // the in-flight request was cancelled, not abandoned
        Assert.InRange(clock.Elapsed.TotalSeconds, 4.5, 12);
        Assert.False(Directory.Exists(run.Dir));                             // no response, so no fixture
        Assert.DoesNotContain(Options().Gemini.ApiKey!, run.Text);
    }

    [Fact]
    public async Task A_slow_answer_inside_the_limit_succeeds_where_the_old_twenty_second_default_would_not_apply_to_it()
    {
        var handler = new AnswersAfter(TimeSpan.FromSeconds(2), "gemini");
        var run = await Smoke(handler, Options(), "--ai-smoke", "--provider", "gemini", "--live");
        Assert.Equal(0, run.Code); Assert.Equal(1, handler.Requests);
        Assert.Contains("time limit 60 s", run.Text);
        Assert.True(File.Exists(Path.Combine(run.Dir, "gemini", "smoke-success.recorded.json")));
        Directory.Delete(run.Dir, true);
    }

    [Theory]
    [InlineData(new string[0], 20, "time limit 60 s")]                       // production default (20) is lifted to 60 for the smoke test
    [InlineData(new string[0], 90, "time limit 90 s")]                       // an operator-configured longer limit is respected
    [InlineData(new[] { "--timeout-seconds", "30" }, 20, "time limit 30 s")]
    [InlineData(new[] { "--timeout-seconds", "1" }, 20, "time limit 5 s")]   // floor
    [InlineData(new[] { "--timeout-seconds", "999" }, 20, "time limit 120 s")] // ceiling
    [InlineData(new[] { "--timeout-seconds", "abc" }, 20, "time limit 60 s")]  // unparsable: default
    public async Task The_smoke_time_limit_is_sixty_seconds_by_default_and_is_bounded(string[] extra, int configured, string expected)
    {
        var options = Options(); options.TimeoutSeconds = configured;
        var handler = new AnswersAfter(TimeSpan.Zero, "gemini");
        var run = await Smoke(handler, options, ["--ai-smoke", "--provider", "gemini", "--live", .. extra]);
        Assert.Equal(0, run.Code); Assert.Contains(expected, run.Text); Assert.Equal(1, handler.Requests);
        if (Directory.Exists(run.Dir)) Directory.Delete(run.Dir, true);
    }

    [Fact]
    public async Task The_production_default_limit_is_unchanged_and_the_smoke_default_does_not_leak_into_it()
    {
        Assert.Equal(20, new AiOptions().TimeoutSeconds);
        Assert.Equal(60, AiSmokeCommand.DefaultTimeoutSeconds);
        await Task.CompletedTask;
    }

    [Fact]
    public async Task Cancelling_the_overall_limit_cancels_the_call_and_is_never_retried_whatever_MaxRetries_says()
    {
        var handler = new NeverAnswers();
        var delays = new List<TimeSpan>();
        var provider = new GeminiProvider(new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan }, Options(retries: 5), "LIVE", (span, _) => { delays.Add(span); return Task.CompletedTask; }, new Random(1));
        using var cts = new CancellationTokenSource(TimeSpan.FromMilliseconds(300));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => provider.CompleteAsync(Request(), cts.Token));
        Assert.Equal(1, handler.Requests); Assert.Empty(delays); Assert.True(handler.SawCancellation);
    }

    [Fact]
    public async Task A_cancellation_that_is_not_the_callers_is_a_timeout_and_may_be_retried_within_bounds()
    {
        var delays = new List<TimeSpan>();
        var replay = new ReplayHandler().ThenThrow(new TaskCanceledException("per-attempt")).Then(Fixture("gemini", "success"));
        var provider = new GeminiProvider(new HttpClient(replay) { Timeout = Timeout.InfiniteTimeSpan }, Options(retries: 2), "LIVE", (span, _) => { delays.Add(span); return Task.CompletedTask; }, new Random(1));
        var response = await provider.CompleteAsync(Request(), default);
        Assert.NotNull(response.RawJson); Assert.Equal(2, replay.Requests.Count); Assert.Single(delays);
    }

    [Fact]
    public async Task The_smoke_command_keeps_retries_off_for_every_vendor_even_when_the_configuration_allows_them()
    {
        foreach (var (vendor, status) in new[] { ("openai", "error-503"), ("anthropic", "error-529"), ("gemini", "error-503") })
        {
            var replay = new ReplayHandler().Then(Fixture(vendor, status));
            var dir = Path.Combine(Path.GetTempPath(), "timeout-" + Guid.NewGuid().ToString("N"));
            var writer = new StringWriter();
            var code = await AiSmokeCommand.RunAsync(["--ai-smoke", "--provider", vendor, "--live"], Options(retries: 5), production: false, writer, () => replay);
            Assert.Equal(4, code);
            Assert.Single(replay.Requests);
        }
    }

    [Fact]
    public async Task The_real_recorded_gemini_503_is_a_transient_transport_failure_that_never_echoes_the_vendors_text()
    {
        // tests/.../gemini/smoke-error-503.recorded.json was recorded from a real request on 2026-11-07 ("model is currently experiencing high demand").
        var once = new ReplayHandler().Then(Fixture("gemini", "smoke-error-503", kind: "recorded"));
        var provider = new GeminiProvider(new HttpClient(once) { Timeout = Timeout.InfiniteTimeSpan }, Options(retries: 0), "RECORDED_FIXTURE", (_, _) => Task.CompletedTask, new Random(1));
        var failure = await Assert.ThrowsAsync<AiProviderException>(() => provider.CompleteAsync(Request(), default));
        Assert.Equal(AiFailureKind.Transport, failure.Kind);
        Assert.Contains("503", failure.Message); Assert.DoesNotContain("high demand", failure.Message);

        // With retries allowed (the normal service) the same 503 is retried within bounds and a later success is returned.
        var retried = new ReplayHandler().Then(Fixture("gemini", "smoke-error-503", kind: "recorded")).Then(Fixture("gemini", "success"));
        var delays = new List<TimeSpan>();
        var service = new GeminiProvider(new HttpClient(retried) { Timeout = Timeout.InfiniteTimeSpan }, Options(retries: 2), "RECORDED_FIXTURE", (span, _) => { delays.Add(span); return Task.CompletedTask; }, new Random(1));
        Assert.NotNull((await service.CompleteAsync(Request(), default)).RawJson);
        Assert.Equal(2, retried.Requests.Count); Assert.Single(delays);
    }

    private static AiProviderRequest Request() => AiRequestBuilder.Build(AiSmokeCommand.Scenario, new FileHazardLibrary((string?)null));
}
