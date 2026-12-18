using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Options;

namespace SafePermit.Web.Assistant;

public sealed record ChatMessage(string Role, string Content);

/// <summary>One non-streaming call to the local Ollama. Every failure becomes <c>null</c>: the page then says the assistant is unavailable.</summary>
public sealed class OllamaClient(HttpClient http, IOptions<AssistantOptions> options, ILogger<OllamaClient> log)
{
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
                keep_alive = "10m",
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
