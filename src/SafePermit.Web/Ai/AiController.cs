using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using SafePermit.Data;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Ai;

public sealed record AiSuggestionsRequest([Required, StringLength(120)] string WorkTitle, [StringLength(2000)] string? Description, [StringLength(40)] string? PermitType,
    [Required, StringLength(2)] string Language, [MaxLength(20)] IReadOnlyList<string>? ExistingHazards);

public sealed record AiStatusView(bool Enabled, string LibraryState, int ApprovedLibraryEntries, bool ActivationBlocked = false);
public sealed record AiSuggestionsView(string Status, string PromptVersion, string Disclaimer, string? AbstainReason, string? Explanation, IReadOnlyList<string> MissingInformation, IReadOnlyList<AiSuggestion> Suggestions);

/// <summary>
/// Proposals for a human to accept, edit or reject. The endpoint has no write path to permits: it never receives a permit id and the service behind it has no
/// database context. Each request is audited (metadata only, never the text) and rate limited. When AI is off it answers 503 and the manual workflow is unchanged.
/// </summary>
[ApiController]
[Route("api/ai")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class AiController(AiAnalysisService service, IOptions<AiOptions> options, AiRateLimiter limiter, AuditWriter audit, SafePermitDbContext db) : ControllerBase
{
    private string UserId => User.FindFirst(ClaimTypes.NameIdentifier)!.Value;

    [HttpGet("status")]
    public IActionResult Status() => Ok(new AiStatusView(service.IsEnabled, service.LibraryState.ToString().ToUpperInvariant(), service.ApprovedLibraryEntries, service.ActivationBlocked));

    [HttpPost("suggestions")]
    public async Task<IActionResult> Suggestions([FromBody] AiSuggestionsRequest request, CancellationToken cancel)
    {
        if (!service.IsEnabled) return StatusCode(503, new ErrorResponse("AI_DISABLED", "Automated suggestions are not enabled on this installation."));
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Check the work title, description and language."));
        if (!limiter.TryAcquire(UserId, options.Value.RequestsPerMinute)) return StatusCode(429, new ErrorResponse("AI_RATE_LIMITED", "Too many requests. Wait a minute and try again."));

        // The page may send the permit type's id or its code; the library is keyed by the lower-case code. An unknown value simply means "no type filter".
        string? permitKey = null;
        if (!string.IsNullOrWhiteSpace(request.PermitType))
        {
            var wanted = request.PermitType.Trim();
            permitKey = (await db.PermitTypes.AsNoTracking().Where(t => t.Id == wanted || t.Code == wanted.ToUpper()).Select(t => t.Code).FirstOrDefaultAsync(cancel))?.ToLowerInvariant();
        }
        var input = new AiAnalysisInput(request.WorkTitle, request.Description, permitKey, request.Language, request.ExistingHazards ?? []);
        var result = await service.AnalyseAsync(input, cancel);

        audit.Add("AI_SUGGESTIONS_REQUESTED", UserId, "ai", result.InputHash.Length > 0 ? result.InputHash : "none",
            JsonSerializer.Serialize(new { result.Status, result.Provider, result.Model, result.PromptVersion, result.LatencyMs, result.InputTokens, result.OutputTokens, result.EstimatedCostUsd, suggestions = result.Output?.Suggestions.Count ?? 0, errors = result.Errors.Take(5) }));
        await db.SaveChangesAsync(cancel);

        return result.Status switch
        {
            "BUDGET_EXCEEDED" => StatusCode(429, new ErrorResponse("AI_BUDGET_EXCEEDED", "The daily limit for automated suggestions has been reached. Continue manually.")),
            "INVALID_INPUT" => BadRequest(new ErrorResponse("INVALID_REQUEST", "Check the work title, description, permit type and language.")),
            "OUTPUT_REJECTED" => StatusCode(502, new ErrorResponse("AI_OUTPUT_REJECTED", "The automated answer did not pass the safety checks and was discarded. Continue manually.")),
            "OK" or "ABSTAINED" => Ok(new AiSuggestionsView(result.Status, result.PromptVersion, AiAnalysisResult.Disclaimer, result.Output!.AbstainReason, result.Output.Explanation, result.Output.MissingInformation, result.Output.Suggestions)),
            _ => StatusCode(503, new ErrorResponse("AI_UNAVAILABLE", "Automated suggestions are temporarily unavailable. Continue manually.")),
        };
    }
}

public static class AiServiceExtensions
{
    /// <summary>Registers the foundation. With the default configuration (nothing set) the disabled provider is used and no endpoint can reach any model.</summary>
    public static IServiceCollection AddAiFoundation(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        services.Configure<AiOptions>(configuration.GetSection("Ai"));
        foreach (var name in new[] { "openai", "anthropic", "gemini" }) services.AddHttpClient("ai-" + name, c => c.Timeout = Timeout.InfiniteTimeSpan); // per-attempt limits come from the cancellation token, not the client
        services.AddSingleton<IAiProvider>(sp => AiProviderFactory.Create(configuration.GetSection("Ai").Get<AiOptions>() ?? new AiOptions(), !environment.IsDevelopment(), sp.GetRequiredService<IHttpClientFactory>()));
        services.AddSingleton<AiUsageMeter>();
        services.AddSingleton<IHazardLibrary>(_ =>
        {
            var path = (configuration.GetSection("Ai").Get<AiOptions>() ?? new AiOptions()).LibraryPath;
            return new FileHazardLibrary(Path.IsPathRooted(path) ? path : Path.Combine(environment.ContentRootPath, path));
        });
        services.AddSingleton(sp => AiActivationGate.ForApplication(sp.GetRequiredService<Microsoft.Extensions.Options.IOptions<AiOptions>>(), sp.GetRequiredService<IHazardLibrary>(), environment.ContentRootPath, !environment.IsDevelopment()));
        services.AddSingleton<AiRateLimiter>();
        services.AddScoped<AiAnalysisService>();
        return services;
    }
}
