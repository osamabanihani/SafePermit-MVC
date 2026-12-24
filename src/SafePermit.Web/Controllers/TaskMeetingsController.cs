using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record MeetingResult(string MeetingId, string JoinUrl);

/// <summary>Creates and removes video meetings. Credentials stay in server configuration; the host start link is never kept.</summary>
public interface IMeetingGateway
{
    bool Configured { get; }
    Task<MeetingResult> CreateAsync(string topic, DateTime startsAtUtc, int durationMinutes, CancellationToken cancel);
    Task DeleteAsync(string meetingId, CancellationToken cancel);
}

/// <summary>
/// Zoom with a Server-to-Server OAuth app: Zoom:AccountId, Zoom:ClientId and Zoom:ClientSecret (server configuration or user-secrets only).
/// The access token lives only in memory (cached per credential set until shortly before it expires, refreshed once if Zoom answers 401) and is never logged or returned.
/// Zoom's response bodies are never copied into errors. The join link must be https on a Zoom host (Zoom:AllowedJoinHosts, default zoom.us, zoomgov.com and their subdomains);
/// the host start link Zoom also returns is discarded and never stored or sent to a page.
/// </summary>
public sealed class ZoomGateway(HttpClient http, IConfiguration configuration) : IMeetingGateway
{
    private static readonly SemaphoreSlim Gate = new(1, 1);
    private static readonly Dictionary<string, (string Token, DateTime Until)> Tokens = [];

    public bool Configured => !string.IsNullOrEmpty(configuration["Zoom:AccountId"]) && !string.IsNullOrEmpty(configuration["Zoom:ClientId"]) && !string.IsNullOrEmpty(configuration["Zoom:ClientSecret"]);
    private string Api => (configuration["Zoom:ApiBase"] ?? "https://api.zoom.us/v2").TrimEnd('/');
    private string OAuth => (configuration["Zoom:OAuthBase"] ?? "https://zoom.us").TrimEnd('/');
    private string CacheKey => configuration["Zoom:AccountId"] + "|" + configuration["Zoom:ClientId"] + "|" + OAuth;

    private bool AllowedJoinHost(Uri uri)
    {
        var allowed = (configuration["Zoom:AllowedJoinHosts"] ?? "zoom.us,zoomgov.com").Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        return allowed.Any(h => uri.Host.Equals(h, StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("." + h, StringComparison.OrdinalIgnoreCase));
    }

    private async Task<string> TokenAsync(bool forceRefresh, CancellationToken cancel)
    {
        await Gate.WaitAsync(cancel);
        try
        {
            if (!forceRefresh && Tokens.TryGetValue(CacheKey, out var cached) && cached.Until > DateTime.UtcNow.AddMinutes(1)) return cached.Token;
            using var request = new HttpRequestMessage(HttpMethod.Post, $"{OAuth}/oauth/token?grant_type=account_credentials&account_id={Uri.EscapeDataString(configuration["Zoom:AccountId"]!)}");
            request.Headers.Authorization = new AuthenticationHeaderValue("Basic", Convert.ToBase64String(Encoding.UTF8.GetBytes(configuration["Zoom:ClientId"] + ":" + configuration["Zoom:ClientSecret"])));
            using var response = await Send(request, cancel);
            if (!response.IsSuccessStatusCode) throw new MeetingProviderException();
            try
            {
                using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancel));
                var token = json.RootElement.GetProperty("access_token").GetString();
                if (string.IsNullOrEmpty(token)) throw new MeetingProviderException();
                Tokens[CacheKey] = (token, DateTime.UtcNow.AddSeconds(json.RootElement.TryGetProperty("expires_in", out var s) && s.TryGetInt32(out var n) ? n : 3000));
                return token;
            }
            catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException) { throw new MeetingProviderException(); }
        }
        finally { Gate.Release(); }
    }

    private async Task<HttpResponseMessage> Send(HttpRequestMessage request, CancellationToken cancel)
    {
        try { return await http.SendAsync(request, cancel); }
        catch (TaskCanceledException) when (!cancel.IsCancellationRequested) { throw new MeetingProviderException(timeout: true); }
        catch (HttpRequestException) { throw new MeetingProviderException(); }
    }

    /// <summary>One call with the cached token; a 401 means the token was revoked or expired early, so it is refreshed once and the call repeated.</summary>
    private async Task<HttpResponseMessage> CallAsync(Func<HttpRequestMessage> build, CancellationToken cancel)
    {
        for (var attempt = 0; ; attempt++)
        {
            using var request = build();
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenAsync(forceRefresh: attempt > 0, cancel));
            var response = await Send(request, cancel);
            if (response.StatusCode != System.Net.HttpStatusCode.Unauthorized || attempt > 0) return response;
            response.Dispose();
        }
    }

    public async Task<MeetingResult> CreateAsync(string topic, DateTime startsAtUtc, int durationMinutes, CancellationToken cancel)
    {
        var payload = JsonSerializer.Serialize(new
        {
            topic, type = 2, start_time = startsAtUtc.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"), duration = durationMinutes, timezone = "UTC",
            settings = new { join_before_host = false, waiting_room = true, host_video = true, participant_video = false },
        });
        using var response = await CallAsync(() => new HttpRequestMessage(HttpMethod.Post, $"{Api}/users/{Uri.EscapeDataString(configuration["Zoom:UserId"] ?? "me")}/meetings") { Content = new StringContent(payload, Encoding.UTF8, "application/json") }, cancel);
        if (!response.IsSuccessStatusCode) throw new MeetingProviderException();
        try
        {
            using var json = JsonDocument.Parse(await response.Content.ReadAsStringAsync(cancel));
            var id = json.RootElement.GetProperty("id").GetRawText().Trim('"');
            var url = json.RootElement.GetProperty("join_url").GetString(); // start_url is deliberately never read
            if (string.IsNullOrEmpty(url) || id.Length is 0 or > 40 || !id.All(char.IsDigit) || url.Length > 500 || !Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme != Uri.UriSchemeHttps || !AllowedJoinHost(uri)) throw new MeetingProviderException();
            return new MeetingResult(id, url);
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException) { throw new MeetingProviderException(); }
    }

    public async Task DeleteAsync(string meetingId, CancellationToken cancel)
    {
        using var response = await CallAsync(() => new HttpRequestMessage(HttpMethod.Delete, $"{Api}/meetings/{Uri.EscapeDataString(meetingId)}"), cancel);
        if (!response.IsSuccessStatusCode && (int)response.StatusCode != 404) throw new MeetingProviderException();
    }
}

public sealed class MeetingProviderException(bool timeout = false) : Exception { public bool Timeout { get; } = timeout; }
public sealed record MeetingRequest(string? Topic, DateTime StartAt, int DurationMinutes);

/// <summary>One meeting per released task, created by the supervisor who owns the task; the supervisor and the workers named on the task see the join link.</summary>
[ApiController]
[Route("api/tasks/{taskId}/meeting")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.AnyRole)]
public sealed class TaskMeetingsController(SafePermitDbContext db, IMeetingGateway gateway, AuditWriter audit) : ControllerBase
{
    private string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;
    private static object View(TaskMeeting m) => new { topic = m.Topic, startAt = DateTime.SpecifyKind(m.StartsAt, DateTimeKind.Utc), durationMinutes = m.DurationMinutes, joinUrl = m.JoinUrl };

    private async Task<WorkTask?> VisibleTaskAsync(string taskId, CancellationToken cancel)
    {
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == taskId, cancel);
        if (task is null) return null;
        if (task.SupervisorId == UserId) return task;
        return task.Stage == "RELEASED" && await db.TaskWorkers.AnyAsync(w => w.TaskId == taskId && w.WorkerId == UserId, cancel) ? task : null;
    }

    /// <summary>The meetings of every task the caller may see, by the same rule as a single one. A task without a meeting is simply absent, so a list page asks once.</summary>
    [HttpGet("~/api/tasks/meetings")]
    public async Task<IActionResult> List(CancellationToken cancel)
    {
        var rows = await db.TaskMeetings.AsNoTracking().Where(m => db.Tasks.Any(t => t.Id == m.TaskId
            && (t.SupervisorId == UserId || (t.Stage == "RELEASED" && db.TaskWorkers.Any(w => w.TaskId == t.Id && w.WorkerId == UserId))))).ToListAsync(cancel);
        return Ok(rows.Select(m => new { taskId = m.TaskId, topic = m.Topic, startAt = DateTime.SpecifyKind(m.StartsAt, DateTimeKind.Utc), durationMinutes = m.DurationMinutes, joinUrl = m.JoinUrl }));
    }

    [HttpGet]
    public async Task<IActionResult> Get(string taskId, CancellationToken cancel)
    {
        if (await VisibleTaskAsync(taskId, cancel) is null) return NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task."));
        var meeting = await db.TaskMeetings.AsNoTracking().SingleOrDefaultAsync(m => m.TaskId == taskId, cancel);
        return meeting is null ? NotFound(new ErrorResponse("MEETING_NOT_FOUND", "This task has no meeting.")) : Ok(View(meeting));
    }

    [HttpPost]
    public async Task<IActionResult> Create(string taskId, [FromBody] MeetingRequest request, CancellationToken cancel)
    {
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == taskId, cancel);
        if (task is null || task.SupervisorId != UserId) return NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task of yours."));
        if (task.Stage != "RELEASED") return Conflict(new ErrorResponse("TASK_NOT_RELEASED", "A meeting can be created once the task is released."));
        if (!gateway.Configured) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("MEETINGS_NOT_CONFIGURED", "Video meetings are not configured."));
        var start = request.StartAt.Kind == DateTimeKind.Unspecified ? DateTime.SpecifyKind(request.StartAt, DateTimeKind.Utc) : request.StartAt.ToUniversalTime();
        var topic = string.IsNullOrWhiteSpace(request.Topic) ? task.Title : request.Topic.Trim();
        if (topic.Length > 200 || request.DurationMinutes is < 15 or > 240 || start < DateTime.UtcNow.AddMinutes(-5) || start > task.PlannedEndAt)
            return BadRequest(new ErrorResponse("INVALID_MEETING", "Choose a start time between now and the end of the task, a duration of 15 to 240 minutes, and a topic of up to 200 characters."));
        if (await db.TaskMeetings.AnyAsync(m => m.TaskId == taskId, cancel)) return Conflict(new ErrorResponse("MEETING_EXISTS", "This task already has a meeting."));
        MeetingResult created;
        try { created = await gateway.CreateAsync(topic, start, request.DurationMinutes, cancel); }
        catch (MeetingProviderException e) { return e.Timeout ? StatusCode(StatusCodes.Status504GatewayTimeout, new ErrorResponse("MEETING_PROVIDER_TIMEOUT", "The meeting service took too long. Nothing was saved. Try again later.")) : StatusCode(StatusCodes.Status502BadGateway, new ErrorResponse("MEETING_PROVIDER_ERROR", "The meeting could not be created. Nothing was saved. Try again later.")); }
        var meeting = new TaskMeeting { TaskId = taskId, ProviderMeetingId = created.MeetingId, Topic = topic, StartsAt = start, DurationMinutes = request.DurationMinutes, JoinUrl = created.JoinUrl, CreatedById = UserId };
        db.TaskMeetings.Add(meeting);
        audit.Add("TASK_MEETING_CREATED", UserId, "task", taskId);
        try { await db.SaveChangesAsync(cancel); }
        catch (DbUpdateException)
        {
            // Two creations raced: the unique index kept one row. Remove the extra meeting at the provider.
            try { await gateway.DeleteAsync(created.MeetingId, cancel); } catch (MeetingProviderException) { /* best effort */ }
            return Conflict(new ErrorResponse("MEETING_EXISTS", "This task already has a meeting."));
        }
        return Created($"/api/tasks/{taskId}/meeting", View(meeting));
    }

    [HttpDelete]
    public async Task<IActionResult> Delete(string taskId, CancellationToken cancel)
    {
        var task = await db.Tasks.AsNoTracking().SingleOrDefaultAsync(t => t.Id == taskId, cancel);
        if (task is null || task.SupervisorId != UserId) return NotFound(new ErrorResponse("TASK_NOT_FOUND", "No such task of yours."));
        var meeting = await db.TaskMeetings.SingleOrDefaultAsync(m => m.TaskId == taskId, cancel);
        if (meeting is null) return NotFound(new ErrorResponse("MEETING_NOT_FOUND", "This task has no meeting."));
        try { await gateway.DeleteAsync(meeting.ProviderMeetingId, cancel); }
        catch (MeetingProviderException e) { return e.Timeout ? StatusCode(StatusCodes.Status504GatewayTimeout, new ErrorResponse("MEETING_PROVIDER_TIMEOUT", "The meeting service took too long. Try again later.")) : StatusCode(StatusCodes.Status502BadGateway, new ErrorResponse("MEETING_PROVIDER_ERROR", "The meeting could not be cancelled. Try again later.")); }
        db.TaskMeetings.Remove(meeting);
        audit.Add("TASK_MEETING_REMOVED", UserId, "task", taskId);
        await db.SaveChangesAsync(cancel);
        return NoContent();
    }
}
