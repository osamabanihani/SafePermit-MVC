using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace SafePermit.Web.Ai;

public sealed record RecordedResponse(int Status, Dictionary<string, string> Headers, string Body, string Host);

/// <summary>Passes requests through and remembers the last response (status, a whitelist of harmless headers, body) so the smoke command can store it as a fixture. Request headers (the credential) are never stored.</summary>
public sealed class RecordingHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
{
    private static readonly string[] Whitelist = ["content-type", "retry-after", "x-request-id", "request-id"];
    public int Requests { get; private set; }
    public RecordedResponse? Last { get; private set; }

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        Requests++;
        var response = await base.SendAsync(request, cancellationToken);
        var body = await response.Content.ReadAsStringAsync(cancellationToken);
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var name in Whitelist)
            if (response.Headers.TryGetValues(name, out var v) || response.Content.Headers.TryGetValues(name, out v)) headers[name] = string.Join(",", v!);
        Last = new RecordedResponse((int)response.StatusCode, headers, body, request.RequestUri?.Host ?? "");
        var mediaType = response.Content.Headers.ContentType?.MediaType ?? "application/json";
        response.Content = new StringContent(body, Encoding.UTF8, mediaType);
        return response;
    }
}

internal sealed class SingleClientFactory(HttpClient client) : IHttpClientFactory { public HttpClient CreateClient(string name) => client; }

/// <summary>
/// `--ai-smoke --provider openai|anthropic|gemini --live [--record-dir DIR]`: ONE real request per run, with a fixed, built-in, non-sensitive scenario (no free text can be passed), no retries, to confirm
/// that the vendor accepts the request form and to record a real response as a fixture. It sends nothing else, writes nothing without --record-dir, and never stores a credential or a request header.
/// Exit codes: 0 the request worked and the answer is valid, 2 bad arguments, 3 refused before any request (no --live, not configured), 4 the request failed, 5 the answer did not validate.
/// </summary>
public static class AiSmokeCommand
{
    public const string ScenarioId = "SMOKE-FIRE-EXTINGUISHER-LABEL";
    public const int DefaultTimeoutSeconds = 60;
    public static readonly AiAnalysisInput Scenario = new("Check the label on a fire extinguisher", "Read the service label on a wall-mounted fire extinguisher in an office corridor.", null, "en", []);
    public static bool IsRun(string[] args) => args.Contains("--ai-smoke");

    internal static AiOptions WithoutRetries(AiOptions o) => new()
    {
        Enabled = o.Enabled, Provider = o.Provider, EvaluationReference = o.EvaluationReference, LibraryPath = o.LibraryPath, TimeoutSeconds = o.TimeoutSeconds, MaxSuggestions = o.MaxSuggestions,
        RequestsPerMinute = o.RequestsPerMinute, MaxOutputTokens = o.MaxOutputTokens, MaxRetries = 0, RetryBaseDelayMs = o.RetryBaseDelayMs, MaxRetryDelayMs = o.MaxRetryDelayMs,
        MaxRequestsPerDay = o.MaxRequestsPerDay, DailyBudgetUsd = o.DailyBudgetUsd, OpenAI = o.OpenAI, Anthropic = o.Anthropic, Gemini = o.Gemini,
    };

    public static async Task<int> RunAsync(string[] args, AiOptions options, bool production, TextWriter output, Func<HttpMessageHandler>? innerHandler = null, TimeProvider? clock = null)
    {
        string? Arg(string name) { var k = Array.IndexOf(args, name); return k >= 0 && k + 1 < args.Length ? args[k + 1] : null; }
        var name = (Arg("--provider") ?? "").Trim().ToLowerInvariant();
        if (name is not ("openai" or "anthropic" or "gemini")) { await output.WriteLineAsync("Usage: --ai-smoke --provider openai|anthropic|gemini --live [--record-dir DIR] [--timeout-seconds N]. The request text is fixed and cannot be changed."); return 2; }
        if (!args.Contains("--live")) { await output.WriteLineAsync($"This sends ONE real request to {name} (fixed non-sensitive scenario, no retries) and costs a few tokens. Add --live to do it."); return 3; }

        var settings = name switch { "openai" => options.OpenAI, "anthropic" => options.Anthropic, _ => options.Gemini };
        var recording = new RecordingHandler(innerHandler?.Invoke() ?? new HttpClientHandler());
        var client = new HttpClient(recording) { Timeout = Timeout.InfiniteTimeSpan };
        var once = WithoutRetries(options);
        var provider = AiProviderFactory.CreateNamed(name, once, production, new SingleClientFactory(client));
        if (!provider.IsOperational) { await output.WriteLineAsync($"Provider '{name}' is not configured: set Ai:{name}:ApiKey (a server-side secret) and Ai:{name}:Model. Nothing was sent."); return 3; }

        var library = new FileHazardLibrary((string?)null);
        var request = AiRequestBuilder.Build(Scenario, library);
        // The smoke limit is deliberately longer than the 20 s production default: the request is not streamed, so a model that "thinks" before answering sends nothing until it has finished.
        // `--timeout-seconds N` (5 to 120) overrides it. Retries stay off whatever the limit.
        var timeoutSeconds = Math.Clamp(int.TryParse(Arg("--timeout-seconds"), out var asked) ? asked : Math.Max(options.TimeoutSeconds, DefaultTimeoutSeconds), 5, 120);
        await output.WriteLineAsync($"LIVE smoke: sending ONE request to {name}, model '{settings.Model}', fixed scenario {ScenarioId}, no retries, time limit {timeoutSeconds} s.");
        var started = System.Diagnostics.Stopwatch.StartNew();
        AiProviderResponse? response = null; AiProviderException? failure = null;
        using (var cts = new CancellationTokenSource(TimeSpan.FromSeconds(timeoutSeconds)))
        {
            try { response = await provider.CompleteAsync(request, cts.Token); }
            catch (AiProviderException ex) { failure = ex; }
            catch (OperationCanceledException) { failure = new AiProviderException(AiFailureKind.Timeout, $"{name} did not answer in time."); }
        }
        started.Stop();
        await output.WriteLineAsync($"Requests made: {recording.Requests}. Latency: {started.ElapsedMilliseconds} ms.");

        int code; string outcome;
        if (failure is not null)
        {
            await output.WriteLineAsync($"Request failed: {failure.Kind}: {failure.Message}");
            if (failure.Kind == AiFailureKind.Timeout && recording.Last is null) await output.WriteLineAsync($"No response, not even headers, arrived within {timeoutSeconds} s. The request was sent once and nothing was recorded. A slow model is one cause; raise --timeout-seconds (up to 120) only with the owner's approval of another request.");
            code = 4; outcome = recording.Last is { } l ? $"error-{l.Status}" : "error-none"; }
        else
        {
            var validation = new AiOutputValidator(library, options.MaxSuggestions).Validate(response!.RawJson, "en");
            await output.WriteLineAsync($"HTTP accepted. Model reported: {response.Model}. Tokens in/out: {response.InputTokens?.ToString() ?? "?"}/{response.OutputTokens?.ToString() ?? "?"}.");
            if (settings.InputPerMillion is { } pi && settings.OutputPerMillion is { } po && response.InputTokens is { } ti && response.OutputTokens is { } to)
                await output.WriteLineAsync($"Estimated cost: {((ti * pi + to * po) / 1_000_000m).ToString("0.000000", System.Globalization.CultureInfo.InvariantCulture)} USD.");
            if (validation.Ok) { await output.WriteLineAsync($"Answer is valid against the server's schema and safety checks ({validation.Output!.Outcome}, {validation.Output.Suggestions.Count} suggestion(s))."); code = 0; outcome = "success"; }
            else { await output.WriteLineAsync("Answer did NOT validate: " + string.Join(", ", validation.Errors.Take(8))); code = 5; outcome = "invalid-output"; }
        }

        if (Arg("--record-dir") is { } dir && recording.Last is { } last)
        {
            var file = Path.Combine(dir, name, $"smoke-{outcome}.recorded.json");
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(file)!);
                await File.WriteAllTextAsync(file, BuildRecording(name, settings, request, last, clock ?? TimeProvider.System), new UTF8Encoding(false));
                await output.WriteLineAsync("Recorded: " + file + " (review it before committing: it holds the vendor's answer to the fixed scenario and no credential).");
            }
            catch (InvalidOperationException ex) { await output.WriteLineAsync("Not recorded: " + ex.Message); return code == 0 ? 5 : code; }
        }
        else if (Arg("--record-dir") is null) await output.WriteLineAsync("Nothing was recorded (no --record-dir).");
        return code;
    }

    internal static string BuildRecording(string provider, ProviderCredentials settings, AiProviderRequest request, RecordedResponse last, TimeProvider clock)
    {
        var body = last.Body;
        if (!string.IsNullOrEmpty(settings.ApiKey)) body = body.Replace(settings.ApiKey, "[REDACTED]");
        JsonNode? parsed; try { parsed = JsonNode.Parse(body); } catch (JsonException) { parsed = JsonValue.Create(body); }
        var headers = new JsonObject(); foreach (var (k, v) in last.Headers) headers[k] = settings.ApiKey is { Length: > 0 } key ? v.Replace(key, "[REDACTED]") : v;
        var doc = new JsonObject
        {
            ["_fixture"] = "RECORDED from a real provider request. Contains no credential and no request headers; only the response. Review before committing.",
            ["_recording"] = new JsonObject
            {
                ["recordedAt"] = clock.GetUtcNow().ToString("yyyy-MM-dd"), ["provider"] = provider, ["configuredModel"] = settings.Model, ["host"] = last.Host, ["scenarioId"] = ScenarioId,
                ["promptVersion"] = request.PromptVersion, ["promptSha256"] = AiPrompt.Sha256, ["mode"] = provider switch { "openai" => settings.Api ?? "responses", "anthropic" => (settings.StructuredMode ?? "output_config") + " / anthropic-version " + (settings.ApiVersion ?? AnthropicProvider.DefaultVersion), _ => settings.SchemaField ?? "responseJsonSchema" },
            },
            ["status"] = last.Status, ["headers"] = headers, ["body"] = parsed,
        };
        var text = doc.ToJsonString(new JsonSerializerOptions { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        if (!string.IsNullOrEmpty(settings.ApiKey) && text.Contains(settings.ApiKey)) throw new InvalidOperationException("the recording would contain the API key; refusing to write it.");
        return text + "\n";
    }
}

/// <summary>`--ai-prompt-hash [--prompt-manifest file]`: prints the version and hash of the prompt and schema, and whether the manifest matches and is frozen.</summary>
public static class AiPromptHashCommand
{
    public static bool IsRun(string[] args) => args.Contains("--ai-prompt-hash");

    public static async Task<int> RunAsync(string[] args, TextWriter output)
    {
        await output.WriteLineAsync($"version {AiPrompt.Version}");
        await output.WriteLineAsync($"sha256  {AiPrompt.Sha256}");
        var k = Array.IndexOf(args, "--prompt-manifest");
        if (k < 0 || k + 1 >= args.Length) return 0;
        if (!File.Exists(args[k + 1])) { await output.WriteLineAsync("Manifest not found: " + Path.GetFullPath(args[k + 1])); return 2; }
        var problem = AiPromptManifest.CheckFrozen(await File.ReadAllTextAsync(args[k + 1]));
        await output.WriteLineAsync(problem is null ? "manifest: matches and is FROZEN" : "manifest: " + problem);
        return problem is null ? 0 : 2;
    }
}
