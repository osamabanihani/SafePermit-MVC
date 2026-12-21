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
    [MaxLength(6)] IReadOnlyList<AssistantTurn>? History,
    [StringLength(64)] string? PermitId = null);

public sealed record AssistantStatusView(bool Enabled, IReadOnlyList<string> Suggestions, bool VoiceInput = false);

/// <summary>
/// The usage assistant. It reads and explains; it has no way to change anything. The account's roles are read from the database, never taken
/// from the request, and neither question nor answer text is logged or audited.
/// </summary>
[ApiController]
[Route("api/assistant")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.Assistant)]
public sealed class AssistantController(IOptions<AssistantOptions> options, AssistantService assistant, AssistantGuide guide, AssistantRateLimiter limiter,
    AccessContext access, AuditWriter audit, SafePermitDbContext db, AssistantRecords records, OllamaClient model,
    IAuthorizationService authorization, AssistantActions actions, AssistantMonitor monitor, AssistantCheck check,
    AssistantSummary summary, AssistantWarnings warnings) : ControllerBase
{
    private string UserId => User.FindFirstValue(ClaimTypes.NameIdentifier)!;

    private async Task<IReadOnlySet<string>> RolesAsync(CancellationToken cancel) =>
        (await access.GrantsAsync(UserId, cancel)).Select(g => g.RoleKey).ToHashSet();

    // The same policies as the export endpoints, so no button is offered that would be refused.
    private async Task<ReportAccess> ReportsAsync()
    {
        if ((await authorization.AuthorizeAsync(User, null, Policies.Admin)).Succeeded) return ReportAccess.Company;
        if ((await authorization.AuthorizeAsync(User, null, Policies.PlatformOwner)).Succeeded) return ReportAccess.Owner;
        return ReportAccess.None;
    }

    private async Task<ActionAccess> ActionsAsync() => new(
        (await authorization.AuthorizeAsync(User, null, Policies.SiteAdmin)).Succeeded,
        (await authorization.AuthorizeAsync(User, null, Policies.SettingsAdmin)).Succeeded,
        (await authorization.AuthorizeAsync(User, null, Policies.UserAdmin)).Succeeded);

    [HttpGet("status")]
    public async Task<IActionResult> Status([FromQuery] string? language, CancellationToken cancel)
    {
        if (!options.Value.Enabled) return Ok(new AssistantStatusView(false, []));
        var spoken = language == "ar" ? "ar" : "en";
        // The panel has just opened: have the model in memory, and the guide embedded, before the question is typed.
        _ = model.WarmAsync();
        _ = guide.WarmAsync(spoken, model, options.Value.EmbeddingModel);
        return Ok(new AssistantStatusView(true, guide.Suggestions(await RolesAsync(cancel), spoken), options.Value.VoiceInput));
    }

    /// <summary>The number shown on the assistant's button. Only the number: the warnings themselves are asked for in the chat.</summary>
    [HttpGet("warnings")]
    public async Task<IActionResult> Warnings(CancellationToken cancel)
    {
        if (!options.Value.Enabled) return StatusCode(503, new ErrorResponse("ASSISTANT_DISABLED", "The assistant is not enabled on this installation."));
        return await warnings.CountAsync(UserId, cancel) is { } count ? Ok(new { count })
            : StatusCode(403, new ErrorResponse("FORBIDDEN", "Early warnings are for those who oversee the work."));
    }

    [HttpPost("chat")]
    public async Task<IActionResult> Chat([FromBody] AssistantChatRequest request, CancellationToken cancel)
    {
        if (!options.Value.Enabled) return StatusCode(503, new ErrorResponse("ASSISTANT_DISABLED", "The assistant is not enabled on this installation."));
        if (!limiter.TryAcquire(UserId, options.Value.RequestsPerMinute)) return StatusCode(429, new ErrorResponse("ASSISTANT_RATE_LIMITED", "Too many questions. Wait a minute and try again."));

        var started = Stopwatch.GetTimestamp();
        var question = new AssistantQuestion(request.Question, request.Language, request.Page,
            [.. (request.History ?? []).Select(t => new ChatMessage(t.Role, t.Content))]);
        var found = await records.ForAsync(UserId, request.Question, request.Language, cancel);
        var reports = AssistantReports.Asks(request.Question) ? await ReportsAsync() : ReportAccess.None;
        var roles = await RolesAsync(cancel);
        var command = new AssistantCommand(request.Question);
        // "Check the permit" is answered from the records, before anything that would read the words as an operation.
        var prepared = AssistantWarnings.Asks(request.Question) ? await warnings.AnswerAsync(request.Language, UserId, cancel)
            : AssistantSummary.Asks(request.Question) ? await summary.AnswerAsync(request.Language, UserId, cancel)
            : AssistantCheck.Asks(request.Question) ? await check.AnswerAsync(request.Question, request.PermitId, request.Language, UserId, cancel)
            : command.Op == AssistantOp.None ? null
            : await actions.PrepareAsync(command, request.Question, request.Language, UserId, roles, await ActionsAsync(), found, cancel);
        // What is stopped, what ends soon, who decided: the records answer these.
        if (prepared is null && AssistantMonitor.Read(request.Question) is { Intent: not MonitorIntent.None } watch)
            prepared = await monitor.AnswerAsync(watch, request.Question, request.Language, UserId, cancel);
        var answer = await assistant.AskAsync(question, roles, found, reports, prepared, cancel);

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
        services.AddScoped<AssistantActions>();
        services.AddScoped<AssistantMonitor>();
        services.AddScoped<AssistantCheck>().AddScoped<AssistantSummary>().AddScoped<AssistantWarnings>();
        return services;
    }
}
