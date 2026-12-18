using System.ComponentModel.DataAnnotations;
using System.Diagnostics;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Options;
using SafePermit.Data;
using SafePermit.Web.Ai;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

public sealed record AssistantTurn([Required, StringLength(10)] string Role, [Required, StringLength(2000)] string Content);

public sealed record AssistantChatRequest(
    [Required, StringLength(500, MinimumLength = 1)] string Question,
    [Required, RegularExpression("^(ar|en)$")] string Language,
    [StringLength(200)] string? Page,
    [MaxLength(6)] IReadOnlyList<AssistantTurn>? History);

public sealed record AssistantStatusView(bool Enabled, IReadOnlyList<string> Suggestions);

/// <summary>
/// The usage assistant. It reads and explains; it has no way to change anything. The account's roles are read from the database, never taken
/// from the request, and neither question nor answer text is logged or audited.
/// </summary>
[ApiController]
[Route("api/assistant")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.Assistant)]
public sealed class AssistantController(IOptions<AssistantOptions> options, AssistantService assistant, AssistantGuide guide, AssistantRateLimiter limiter,
    AccessContext access, AuditWriter audit, SafePermitDbContext db, AssistantRecords records) : ControllerBase
{
    private string UserId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    private async Task<IReadOnlySet<string>> RolesAsync(CancellationToken cancel) =>
        (await access.GrantsAsync(UserId, cancel)).Select(g => g.RoleKey).ToHashSet();

    [HttpGet("status")]
    public async Task<IActionResult> Status([FromQuery] string? language, CancellationToken cancel) =>
        Ok(options.Value.Enabled
            ? new AssistantStatusView(true, guide.Suggestions(await RolesAsync(cancel), language == "ar" ? "ar" : "en"))
            : new AssistantStatusView(false, []));

    [HttpPost("chat")]
    public async Task<IActionResult> Chat([FromBody] AssistantChatRequest request, CancellationToken cancel)
    {
        if (!options.Value.Enabled) return StatusCode(503, new ErrorResponse("ASSISTANT_DISABLED", "The assistant is not enabled on this installation."));
        if (!limiter.TryAcquire(UserId, options.Value.RequestsPerMinute)) return StatusCode(429, new ErrorResponse("ASSISTANT_RATE_LIMITED", "Too many questions. Wait a minute and try again."));

        var started = Stopwatch.GetTimestamp();
        var question = new AssistantQuestion(request.Question, request.Language, request.Page,
            [.. (request.History ?? []).Select(t => new ChatMessage(t.Role, t.Content))]);
        var found = await records.ForAsync(UserId, request.Question, request.Language, cancel);
        var answer = await assistant.AskAsync(question, await RolesAsync(cancel), found, cancel);

        audit.Add("ASSISTANT_ASKED", UserId, "assistant", "none",
            JsonSerializer.Serialize(new { answer.Kind, options.Value.Model, Records = answer.Records.Count, Ms = (int)Stopwatch.GetElapsedTime(started).TotalMilliseconds }));
        await db.SaveChangesAsync(cancel);
        return Ok(answer);
    }
}

/// <summary>Its own counter, so assistant questions never use up the safety AI's limit.</summary>
public sealed class AssistantRateLimiter
{
    private readonly AiRateLimiter _inner = new();
    public bool TryAcquire(string userId, int perMinute) => _inner.TryAcquire(userId, perMinute);
}

public static class AssistantServiceExtensions
{
    public static IServiceCollection AddAssistant(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        services.Configure<AssistantOptions>(configuration.GetSection("Assistant"));
        // No redirects and no proxy: the request stays on this machine.
        services.AddHttpClient<OllamaClient>(c => c.Timeout = Timeout.InfiniteTimeSpan)
            .ConfigurePrimaryHttpMessageHandler(() => new SocketsHttpHandler { AllowAutoRedirect = false, UseProxy = false });
        services.AddSingleton(_ => new AssistantGuide(Path.Combine(environment.ContentRootPath, "content", "assistant-guide.json")));
        services.AddSingleton<AssistantRateLimiter>();
        services.AddScoped<AssistantService>();
        services.AddScoped<AssistantRecords>();
        return services;
    }
}
