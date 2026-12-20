using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace SafePermit.Web.Assistant;

public sealed record ChatMessage(string Role, string Content);

/// <summary>Calls to the local Ollama. Every failure becomes <c>null</c>: the page then says the assistant is unavailable, or the guide is searched by keywords.</summary>
public sealed class OllamaClient(HttpClient http, IOptions<AssistantOptions> options, ILogger<OllamaClient> log)
{
    /// <summary>Loads the model ahead of the first question (a request without a prompt does only that). Never throws.</summary>
    public async Task WarmAsync()
    {
        var settings = options.Value;
        if (!AssistantOptions.IsLocal(settings.OllamaUrl)) return;
        using var limit = new CancellationTokenSource(TimeSpan.FromSeconds(Math.Clamp(settings.TimeoutSeconds, 1, 600)));
        try
        {
            using var response = await http.PostAsJsonAsync(new Uri(new Uri(settings.OllamaUrl), "/api/generate"),
                // The same context size as a question: with another one Ollama loads the model again.
                new { model = settings.Model, keep_alive = settings.KeepAlive, options = new { num_ctx = settings.ContextTokens } }, limit.Token);
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or InvalidOperationException)
        {
            log.LogDebug("The local assistant model could not be loaded ahead of time ({Kind}).", e.GetType().Name);
        }
    }

    public async Task<float[][]?> EmbedAsync(IReadOnlyList<string> texts, CancellationToken cancel)
    {
        var settings = options.Value;
        if (settings.EmbeddingModel.Length == 0 || !AssistantOptions.IsLocal(settings.OllamaUrl)) return null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(20));
        try
        {
            using var response = await http.PostAsJsonAsync(new Uri(new Uri(settings.OllamaUrl), "/api/embed"),
                new { model = settings.EmbeddingModel, input = texts, keep_alive = settings.KeepAlive }, limit.Token);
            if (!response.IsSuccessStatusCode) return null;
            using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(limit.Token), cancellationToken: limit.Token);
            if (!body.RootElement.TryGetProperty("embeddings", out var rows) || rows.ValueKind != JsonValueKind.Array) return null;
            var vectors = rows.EnumerateArray().Select(r => r.EnumerateArray().Select(v => v.GetSingle()).ToArray()).ToArray();
            return vectors.Length == texts.Count ? vectors : null;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException or FormatException)
        {
            if (cancel.IsCancellationRequested) throw;
            log.LogDebug("Guide search by meaning is not available ({Kind}); keywords are used.", e.GetType().Name);
            return null;
        }
    }

    public async Task<string?> ChatAsync(IReadOnlyList<ChatMessage> messages, CancellationToken cancel)
    {
        var settings = options.Value;
        if (!AssistantOptions.IsLocal(settings.OllamaUrl)) return null;
        using var limit = CancellationTokenSource.CreateLinkedTokenSource(cancel);
        limit.CancelAfter(TimeSpan.FromSeconds(Math.Clamp(settings.TimeoutSeconds, 1, 600)));
        try
        {
            using var response = await http.PostAsJsonAsync(new Uri(new Uri(settings.OllamaUrl), "/api/chat"), new
            {
                model = settings.Model,
                messages = messages.Select(m => new { role = m.Role, content = m.Content }),
                stream = false,
                keep_alive = settings.KeepAlive,
                options = new { temperature = 0.2, num_ctx = settings.ContextTokens, num_predict = 500 },
            }, limit.Token);
            if (!response.IsSuccessStatusCode)
            {
                log.LogWarning("The local assistant model answered {Status}. Check that Ollama runs and that the model is installed.", (int)response.StatusCode);
                return null;
            }
            using var body = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(limit.Token), cancellationToken: limit.Token);
            return body.RootElement.TryGetProperty("message", out var message) && message.TryGetProperty("content", out var content) ? content.GetString() : null;
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException or InvalidOperationException)
        {
            if (cancel.IsCancellationRequested) throw;
            log.LogWarning("The local assistant model could not be reached ({Kind}).", e.GetType().Name);
            return null;
        }
    }
}
