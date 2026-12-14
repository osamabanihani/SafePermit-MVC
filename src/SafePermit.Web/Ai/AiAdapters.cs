using System.Net;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;

namespace SafePermit.Web.Ai;

/// <summary>
/// Shared plumbing of the hosted-provider adapters: fixed vendor host (no configurable URL, so no request can be redirected elsewhere), per-attempt cancellation, bounded
/// retries with back-off for transient failures only, a response size cap, and vendor-neutral error mapping. Nothing here logs, returns or stores the API key, the prompt
/// or the model's text; failures carry the HTTP status, the vendor's short error type and its request id only. An adapter returns raw text: validation is not its job and
/// nothing it returns has any effect until <see cref="AiOutputValidator"/> has accepted it. Request and response forms follow the vendors' documentation as read on
/// 2026-11-07 (docs/ai/PROVIDER-CONTRACTS.md); they have never been exercised live.
/// </summary>
public abstract partial class HttpAiProvider : IAiProvider
{
    protected const int MaxBodyBytes = 256 * 1024;
    protected static readonly JsonSerializerOptions Compact = new() { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private readonly HttpClient _http;
    private readonly Func<TimeSpan, CancellationToken, Task> _delay;
    private readonly Random _random;
    protected AiOptions Options { get; }
    protected ProviderCredentials Settings { get; }

    protected HttpAiProvider(HttpClient http, AiOptions options, ProviderCredentials settings, string evidenceLevel = "LIVE", Func<TimeSpan, CancellationToken, Task>? delay = null, Random? random = null)
    {
        _http = http; Options = options; Settings = settings; EvidenceLevel = evidenceLevel;
        _delay = delay ?? ((span, token) => Task.Delay(span, token));
        _random = random ?? Random.Shared;
    }

    public abstract string Name { get; }
    public string EvidenceLevel { get; }
    public virtual bool IsOperational => !string.IsNullOrWhiteSpace(Settings.ApiKey) && !string.IsNullOrWhiteSpace(Settings.Model);

    protected abstract HttpRequestMessage BuildRequest(AiProviderRequest request);
    protected abstract Answer Parse(JsonElement root);
    /// <summary>The vendor's short error identifier (type, code or status) from an error body, or null.</summary>
    protected abstract string? ErrorType(JsonElement root);
    /// <summary>How an error status is treated. The default follows the shared rules; a vendor overrides it where its documentation separates retryable rate limits from exhausted quotas.</summary>
    protected virtual (AiFailureKind Kind, bool Retryable) Classify(HttpStatusCode status, JsonElement error) => (int)status switch
    {
        401 or 403 => (AiFailureKind.Authentication, false),
        402 => (AiFailureKind.QuotaExceeded, false),
        400 or 404 or 405 or 409 or 413 or 416 or 422 => (AiFailureKind.BadRequest, false),
        429 => (AiFailureKind.RateLimited, true),
        408 => (AiFailureKind.Timeout, true),
        500 or 502 or 503 or 504 or 529 => (AiFailureKind.Transport, true),
        _ => (AiFailureKind.Refused, false),
    };
    protected sealed record Answer(string RawJson, int? InputTokens, int? OutputTokens, string? Model);

    [GeneratedRegex("^[A-Za-z0-9_.-]{1,80}$")] private static partial Regex SafeToken();

    public async Task<AiProviderResponse> CompleteAsync(AiProviderRequest request, CancellationToken cancel)
    {
        if (!IsOperational) throw new AiProviderException(AiFailureKind.Disabled, $"{Name} is not configured.");
        var attempts = Math.Clamp(Options.MaxRetries, 0, 5) + 1;
        for (var attempt = 1; ; attempt++)
        {
            TimeSpan wait;
            try
            {
                using var message = BuildRequest(request);
                using var response = await _http.SendAsync(message, HttpCompletionOption.ResponseHeadersRead, cancel);
                var (body, tooLarge) = await ReadBodyAsync(response, cancel);
                if (tooLarge) throw new AiProviderException(AiFailureKind.InvalidResponse, $"{Name} answered with an oversized body.");
                var root = TryParse(body, out var doc) ? doc!.RootElement : default;
                try
                {
                    if (response.IsSuccessStatusCode)
                    {
                        if (doc is null) throw new AiProviderException(AiFailureKind.InvalidResponse, $"{Name} answered with a body that is not JSON.");
                        var answer = Parse(root);
                        return new AiProviderResponse(Name, answer.Model ?? Settings.Model!, answer.RawJson, answer.InputTokens, answer.OutputTokens);
                    }
                    var (kind, retryable) = Classify(response.StatusCode, root);
                    var type = doc is not null && root.ValueKind == JsonValueKind.Object ? ErrorType(root) : null;
                    var failure = new AiProviderException(kind, $"{Name} answered HTTP {(int)response.StatusCode}" + (type is not null && SafeToken().IsMatch(type) ? $" ({type})" : "") + RequestId(response));
                    if (!retryable || attempt >= attempts) throw failure;
                    wait = RetryDelay(response.Headers.RetryAfter, attempt);
                }
                finally { doc?.Dispose(); }
            }
            catch (HttpRequestException)
            {
                if (attempt >= attempts) throw new AiProviderException(AiFailureKind.Transport, $"{Name} could not be reached.");
                wait = RetryDelay(null, attempt);
            }
            catch (OperationCanceledException) when (!cancel.IsCancellationRequested)
            {
                if (attempt >= attempts) throw new AiProviderException(AiFailureKind.Timeout, $"{Name} did not answer in time.");
                wait = RetryDelay(null, attempt);
            }
            await _delay(wait, cancel);
        }
    }

    /// <summary>The vendor's request id (useful when asking the vendor about a failure; not a secret), only if it is a plain token.</summary>
    private static string RequestId(HttpResponseMessage response)
    {
        foreach (var name in new[] { "x-request-id", "request-id" })
            if (response.Headers.TryGetValues(name, out var values) && values.FirstOrDefault() is { } id && SafeToken().IsMatch(id)) return $" [request {id}]";
        return "";
    }

    private TimeSpan RetryDelay(RetryConditionHeaderValue? retryAfter, int attempt)
    {
        var cap = TimeSpan.FromMilliseconds(Math.Clamp(Options.MaxRetryDelayMs, 0, 60_000));
        TimeSpan? asked = retryAfter?.Delta ?? (retryAfter?.Date is { } at ? at - DateTimeOffset.UtcNow : null);
        if (asked is { } a && a > TimeSpan.Zero) return a < cap ? a : cap;
        var baseMs = Math.Clamp(Options.RetryBaseDelayMs, 0, 10_000);
        var ms = Math.Min(cap.TotalMilliseconds, baseMs * Math.Pow(2, attempt - 1)) + _random.Next(0, Math.Max(1, baseMs / 2));
        return TimeSpan.FromMilliseconds(Math.Min(ms, cap.TotalMilliseconds));
    }

    private static async Task<(string Body, bool TooLarge)> ReadBodyAsync(HttpResponseMessage response, CancellationToken cancel)
    {
        await using var stream = await response.Content.ReadAsStreamAsync(cancel);
        using var buffer = new MemoryStream();
        var chunk = new byte[16 * 1024]; int read;
        while ((read = await stream.ReadAsync(chunk, cancel)) > 0)
        {
            buffer.Write(chunk, 0, read);
            if (buffer.Length > MaxBodyBytes) return ("", true);
        }
        return (Encoding.UTF8.GetString(buffer.ToArray()), false);
    }

    private static bool TryParse(string body, out JsonDocument? doc)
    {
        try { doc = JsonDocument.Parse(body, new JsonDocumentOptions { MaxDepth = 32 }); return true; }
        catch (JsonException) { doc = null; return false; }
    }

    /// <summary>The one message every adapter sends as the user turn: the language, the approved library excerpt and, under "untrustedInput", the user's text as data.</summary>
    protected static string UserMessage(AiProviderRequest r) => new JsonObject
    {
        ["language"] = r.Language,
        ["library"] = JsonNode.Parse(r.LibraryJson),
        ["untrustedInput"] = JsonNode.Parse(r.UntrustedInputJson),
    }.ToJsonString(Compact);

    protected static int? Int(JsonElement parent, string name) => parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out var v) ? v : null;
    protected static string? Text(JsonElement parent, string name) => parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;
    protected static JsonElement Prop(JsonElement parent, string name) => parent.ValueKind == JsonValueKind.Object && parent.TryGetProperty(name, out var p) ? p : default;
    protected static int? Sum(params int?[] parts) => parts.All(p => p is null) ? null : parts.Sum(p => p ?? 0);
    protected AiProviderException Invalid(string what) => new(AiFailureKind.InvalidResponse, $"{Name} answered with an unexpected shape ({what}).");
    protected AiProviderException Blocked(string what) => new(AiFailureKind.ContentBlocked, $"{Name} {what}.");
    protected HttpRequestMessage Post(string url, object body, params (string Name, string Value)[] headers)
    {
        var message = new HttpRequestMessage(HttpMethod.Post, url) { Content = new StringContent(JsonSerializer.Serialize(body, Compact), Encoding.UTF8, "application/json") };
        foreach (var (n, v) in headers) message.Headers.TryAddWithoutValidation(n, v);
        return message;
    }
}

/// <summary>
/// OpenAI. Default: the Responses API (the one the vendor's structured-output guide uses): POST /v1/responses with <c>text.format</c> json_schema strict, <c>max_output_tokens</c>, <c>store:false</c>.
/// <c>Ai:OpenAI:Api = chat</c> switches to Chat Completions (<c>response_format</c>, <c>max_completion_tokens</c>); that form could not be confirmed against the current reference page.
/// </summary>
public sealed class OpenAiProvider(HttpClient http, AiOptions options, string evidenceLevel = "LIVE", Func<TimeSpan, CancellationToken, Task>? delay = null, Random? random = null)
    : HttpAiProvider(http, options, options.OpenAI, evidenceLevel, delay, random)
{
    public const string ResponsesEndpoint = "https://api.openai.com/v1/responses";
    public const string Endpoint = "https://api.openai.com/v1/chat/completions";
    private const string SchemaName = "safepermit_hazard_suggestions";
    private static readonly HashSet<string> ExhaustedQuota = new(StringComparer.OrdinalIgnoreCase)
    {
        "credit_balance_exhausted", "organization_spend_limit_exceeded", "project_spend_limit_exceeded", "organization_usage_limit_exceeded", "insufficient_quota",
    };
    public override string Name => "openai";
    private bool Chat => string.Equals(Settings.Api, "chat", StringComparison.OrdinalIgnoreCase);

    protected override HttpRequestMessage BuildRequest(AiProviderRequest r)
    {
        var auth = ("Authorization", "Bearer " + Settings.ApiKey);
        if (Chat) return Post(Endpoint, new JsonObject
        {
            ["model"] = Settings.Model,
            ["max_completion_tokens"] = Options.MaxOutputTokens,
            ["store"] = false,
            ["messages"] = new JsonArray(new JsonObject { ["role"] = "system", ["content"] = r.SystemPrompt }, new JsonObject { ["role"] = "user", ["content"] = UserMessage(r) }),
            ["response_format"] = new JsonObject { ["type"] = "json_schema", ["json_schema"] = new JsonObject { ["name"] = SchemaName, ["strict"] = true, ["schema"] = AiSchema.For(AiSchemaDialect.Standard) } },
        }, auth);
        return Post(ResponsesEndpoint, new JsonObject
        {
            ["model"] = Settings.Model,
            ["instructions"] = r.SystemPrompt,
            ["input"] = new JsonArray(new JsonObject { ["role"] = "user", ["content"] = UserMessage(r) }),
            ["max_output_tokens"] = Options.MaxOutputTokens,
            ["store"] = false,
            ["text"] = new JsonObject { ["format"] = new JsonObject { ["type"] = "json_schema", ["name"] = SchemaName, ["strict"] = true, ["schema"] = AiSchema.For(AiSchemaDialect.Standard) } },
        }, auth);
    }

    protected override Answer Parse(JsonElement root) => Chat ? ParseChat(root) : ParseResponses(root);

    private Answer ParseResponses(JsonElement root)
    {
        switch (Text(root, "status"))
        {
            case null or "completed": break;
            case "incomplete":
                throw Text(Prop(root, "incomplete_details"), "reason") == "content_filter" ? Blocked("filtered the answer") : Invalid("answer cut off");
            default: throw Invalid("response not completed");
        }
        var output = Prop(root, "output");
        if (output.ValueKind != JsonValueKind.Array) throw Invalid("no output");
        var text = new StringBuilder();
        foreach (var item in output.EnumerateArray())
        {
            if (Text(item, "type") != "message") continue;
            var parts = Prop(item, "content");
            if (parts.ValueKind != JsonValueKind.Array) continue;
            foreach (var part in parts.EnumerateArray())
                switch (Text(part, "type"))
                {
                    case "refusal": throw Blocked("refused to answer");
                    case "output_text" when Text(part, "text") is { } t: text.Append(t); break;
                }
        }
        if (text.Length == 0) throw Invalid("no output text");
        var usage = Prop(root, "usage");
        return new Answer(text.ToString(), Int(usage, "input_tokens"), Int(usage, "output_tokens"), Text(root, "model"));
    }

    private Answer ParseChat(JsonElement root)
    {
        var choices = Prop(root, "choices");
        if (choices.ValueKind != JsonValueKind.Array || choices.GetArrayLength() == 0) throw Invalid("no choices");
        var choice = choices[0];
        var message = Prop(choice, "message");
        if (!string.IsNullOrWhiteSpace(Text(message, "refusal"))) throw Blocked("refused to answer");
        switch (Text(choice, "finish_reason"))
        {
            case "content_filter": throw Blocked("filtered the answer");
            case "length": throw Invalid("answer cut off");
        }
        var content = Text(message, "content");
        if (string.IsNullOrWhiteSpace(content)) throw Invalid("no content");
        var usage = Prop(root, "usage");
        return new Answer(content, Int(usage, "prompt_tokens"), Int(usage, "completion_tokens"), Text(root, "model"));
    }

    protected override (AiFailureKind Kind, bool Retryable) Classify(HttpStatusCode status, JsonElement error)
    {
        // 429 covers both a retryable rate limit and an exhausted balance or spend limit; the latter never recovers by waiting.
        if ((int)status == 429 && (ExhaustedQuota.Contains(Text(Prop(error, "error"), "code") ?? "") || ExhaustedQuota.Contains(Text(Prop(error, "error"), "type") ?? ""))) return (AiFailureKind.QuotaExceeded, false);
        return base.Classify(status, error);
    }

    protected override string? ErrorType(JsonElement root) => Text(Prop(root, "error"), "code") ?? Text(Prop(root, "error"), "type");
}

/// <summary>
/// Anthropic Messages API. Default structured output is <c>output_config.format</c> (json_schema), which the vendor's documentation recommends and which needs no beta header; the JSON arrives as
/// the text of a content block. <c>Ai:Anthropic:StructuredMode = tool</c> uses one strict tool instead. Headers: <c>x-api-key</c> and <c>anthropic-version</c> (configurable). No sampling parameters are sent
/// (they are rejected from version 2026-10-21 on).
/// </summary>
public sealed class AnthropicProvider(HttpClient http, AiOptions options, string evidenceLevel = "LIVE", Func<TimeSpan, CancellationToken, Task>? delay = null, Random? random = null)
    : HttpAiProvider(http, options, options.Anthropic, evidenceLevel, delay, random)
{
    public const string Endpoint = "https://api.anthropic.com/v1/messages";
    public const string ToolName = "submit_hazard_suggestions";
    public const string DefaultVersion = "2026-10-21";
    public override string Name => "anthropic";
    private bool ToolMode => string.Equals(Settings.StructuredMode, "tool", StringComparison.OrdinalIgnoreCase);

    protected override HttpRequestMessage BuildRequest(AiProviderRequest r)
    {
        var body = new JsonObject
        {
            ["model"] = Settings.Model,
            ["max_tokens"] = Options.MaxOutputTokens,
            ["system"] = r.SystemPrompt,
            ["messages"] = new JsonArray(new JsonObject { ["role"] = "user", ["content"] = UserMessage(r) }),
        };
        if (ToolMode)
        {
            var tool = new JsonObject { ["name"] = ToolName, ["description"] = "Submit the proposed hazards and controls for human review. This does not approve or change anything.", ["input_schema"] = AiSchema.For(AiSchemaDialect.AnyOfNullable) };
            if (Settings.StrictTool != false) tool["strict"] = true;
            body["tools"] = new JsonArray(tool);
            // Forced tool choice is rejected by newer models (Opus 5.5, Sonnet 5.5, Fable 5.1, Mythos 5.1), so auto is the default.
            body["tool_choice"] = string.Equals(Settings.ToolChoice, "tool", StringComparison.OrdinalIgnoreCase) ? new JsonObject { ["type"] = "tool", ["name"] = ToolName } : new JsonObject { ["type"] = "auto" };
        }
        else body["output_config"] = new JsonObject { ["format"] = new JsonObject { ["type"] = "json_schema", ["schema"] = AiSchema.For(AiSchemaDialect.AnyOfNullable) } };
        return Post(Endpoint, body, ("x-api-key", Settings.ApiKey!), ("anthropic-version", string.IsNullOrWhiteSpace(Settings.ApiVersion) ? DefaultVersion : Settings.ApiVersion!));
    }

    protected override Answer Parse(JsonElement root)
    {
        switch (Text(root, "stop_reason"))
        {
            case "refusal": throw Blocked("refused to answer");
            case "max_tokens" or "model_context_window_exceeded": throw Invalid("answer cut off");
        }
        var blocks = Prop(root, "content");
        if (blocks.ValueKind != JsonValueKind.Array) throw Invalid("no content");
        string? raw = null; var text = new StringBuilder();
        foreach (var block in blocks.EnumerateArray())
        {
            var type = Text(block, "type");
            if (type == "tool_use" && Text(block, "name") == ToolName && Prop(block, "input") is { ValueKind: JsonValueKind.Object } input) raw = input.GetRawText();
            else if (type == "text" && Text(block, "text") is { } t) text.Append(t);
        }
        raw ??= text.Length > 0 ? text.ToString() : null; // the structured-output JSON is a text block; either way it is validated like everything else
        if (raw is null) throw Invalid("no result");
        var usage = Prop(root, "usage");
        // Total input = input + cache writes + cache reads (documented); thinking tokens are part of output_tokens.
        return new Answer(raw, Sum(Int(usage, "input_tokens"), Int(usage, "cache_creation_input_tokens"), Int(usage, "cache_read_input_tokens")), Int(usage, "output_tokens"), Text(root, "model"));
    }

    protected override (AiFailureKind Kind, bool Retryable) Classify(HttpStatusCode status, JsonElement error)
    {
        // A spend cap answers 429 without Retry-After and keeps failing until access resumes.
        if ((int)status == 429 && Text(Prop(Prop(error, "error"), "details"), "error_code") == "enforced_spend_limit_reached") return (AiFailureKind.QuotaExceeded, false);
        return base.Classify(status, error);
    }

    protected override string? ErrorType(JsonElement root) => Text(Prop(root, "error"), "type");
}

/// <summary>
/// Google Gemini generateContent (v1beta) with <c>generationConfig.responseMimeType</c> JSON and a response schema (<c>responseJsonSchema</c> by default, or the legacy <c>responseSchema</c>). The key
/// goes in <c>x-goog-api-key</c>. Thinking tokens are billed as output, so they are added to the output count; a small <c>Ai:MaxOutputTokens</c> can be consumed by thinking and end as MAX_TOKENS.
/// </summary>
public sealed partial class GeminiProvider(HttpClient http, AiOptions options, string evidenceLevel = "LIVE", Func<TimeSpan, CancellationToken, Task>? delay = null, Random? random = null)
    : HttpAiProvider(http, options, options.Gemini, evidenceLevel, delay, random)
{
    public const string Host = "https://generativelanguage.googleapis.com/v1beta/models/";
    public override string Name => "gemini";
    [GeneratedRegex("^[A-Za-z0-9._-]{1,80}$")] private static partial Regex ModelName();
    public override bool IsOperational => base.IsOperational && ModelName().IsMatch(Settings.Model!); // the model name is part of the URL path, so it must be a plain token

    protected override HttpRequestMessage BuildRequest(AiProviderRequest r)
    {
        var legacy = string.Equals(Settings.SchemaField, "responseSchema", StringComparison.OrdinalIgnoreCase);
        return Post(Host + Settings.Model + ":generateContent", new JsonObject
        {
            ["systemInstruction"] = new JsonObject { ["parts"] = new JsonArray(new JsonObject { ["text"] = r.SystemPrompt }) },
            ["contents"] = new JsonArray(new JsonObject { ["role"] = "user", ["parts"] = new JsonArray(new JsonObject { ["text"] = UserMessage(r) }) }),
            ["generationConfig"] = new JsonObject
            {
                ["responseMimeType"] = "application/json",
                [legacy ? "responseSchema" : "responseJsonSchema"] = AiSchema.For(legacy ? AiSchemaDialect.GeminiOpenApi : AiSchemaDialect.Standard),
                ["maxOutputTokens"] = Options.MaxOutputTokens,
            },
        }, ("x-goog-api-key", Settings.ApiKey!));
    }

    protected override Answer Parse(JsonElement root)
    {
        if (!string.IsNullOrEmpty(Text(Prop(root, "promptFeedback"), "blockReason"))) throw Blocked("blocked the request");
        var candidates = Prop(root, "candidates");
        if (candidates.ValueKind != JsonValueKind.Array || candidates.GetArrayLength() == 0) throw Invalid("no candidates");
        var candidate = candidates[0];
        switch (Text(candidate, "finishReason"))
        {
            case null or "STOP" or "FINISH_REASON_UNSPECIFIED": break;
            case "SAFETY" or "RECITATION" or "BLOCKLIST" or "PROHIBITED_CONTENT" or "SPII" or "LANGUAGE": throw Blocked("blocked the answer");
            case "MAX_TOKENS": throw Invalid("answer cut off");
            default: throw Invalid("answer did not finish normally");
        }
        var parts = Prop(Prop(candidate, "content"), "parts");
        if (parts.ValueKind != JsonValueKind.Array) throw Invalid("no parts");
        var text = new StringBuilder();
        foreach (var part in parts.EnumerateArray()) if (Text(part, "text") is { } t) text.Append(t);
        if (text.Length == 0) throw Invalid("no text");
        var usage = Prop(root, "usageMetadata");
        return new Answer(text.ToString(), Sum(Int(usage, "promptTokenCount"), Int(usage, "toolUsePromptTokenCount")), Sum(Int(usage, "candidatesTokenCount"), Int(usage, "thoughtsTokenCount")), Text(root, "modelVersion"));
    }

    protected override (AiFailureKind Kind, bool Retryable) Classify(HttpStatusCode status, JsonElement error)
    {
        // A daily quota does not recover by waiting; a per-minute rate limit does.
        if ((int)status == 429 && Text(Prop(error, "error"), "code") == "quota_exceeded") return (AiFailureKind.QuotaExceeded, false);
        return base.Classify(status, error);
    }

    protected override string? ErrorType(JsonElement root) => Text(Prop(root, "error"), "code") ?? Text(Prop(root, "error"), "status");
}

/// <summary>Daily request and cost ceilings for the whole installation (in memory, UTC day). Cost is an estimate from the operator's own prices and the token counts the provider reports.</summary>
public sealed class AiUsageMeter(IOptions<AiOptions>? options = null, TimeProvider? clock = null)
{
    private readonly object _gate = new();
    private readonly TimeProvider _clock = clock ?? TimeProvider.System;
    private DateOnly _day;
    private int _requests;
    private decimal _cost;
    private AiOptions Options => options?.Value ?? new AiOptions();

    private void Roll() { var today = DateOnly.FromDateTime(_clock.GetUtcNow().UtcDateTime); if (today != _day) { _day = today; _requests = 0; _cost = 0; } }

    /// <summary>Counts a request against today's ceilings; false means today's allowance is used up.</summary>
    public bool TryReserve()
    {
        lock (_gate)
        {
            Roll();
            if (Options.MaxRequestsPerDay > 0 && _requests >= Options.MaxRequestsPerDay) return false;
            if (Options.DailyBudgetUsd > 0 && _cost >= Options.DailyBudgetUsd) return false;
            _requests++;
            return true;
        }
    }

    /// <summary>Adds the estimated cost of one answer and returns it (null when the provider reported no tokens or no price is configured).</summary>
    public decimal? Record(string provider, int? inputTokens, int? outputTokens)
    {
        var price = provider switch { "openai" => Options.OpenAI, "anthropic" => Options.Anthropic, "gemini" => Options.Gemini, _ => null };
        if (price?.InputPerMillion is not { } pin || price.OutputPerMillion is not { } pout || inputTokens is null || outputTokens is null) return null;
        var cost = (inputTokens.Value * pin + outputTokens.Value * pout) / 1_000_000m;
        lock (_gate) { Roll(); _cost += cost; }
        return cost;
    }

    public (int Requests, decimal CostUsd) Today() { lock (_gate) { Roll(); return (_requests, _cost); } }
}
