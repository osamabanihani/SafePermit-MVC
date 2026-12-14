using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

/// <summary>
/// The signed-in account's own current session (<see cref="SessionService"/>). Both endpoints answer 404 while <c>Auth:Sessions:Enabled</c> is off.
/// They act only on the session the request presents: there is no session id in the request, so no other session or account can be named.
/// </summary>
[ApiController]
[Route("api/auth/session")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.SignedIn)]
public sealed class SessionController(SessionService sessions, TimeProvider clock) : ControllerBase
{
    /// <summary>
    /// When this session ends if the user does nothing more, from the server's records. A GET is not activity, so reading this (for the expiry warning)
    /// never extends the session.
    /// </summary>
    [HttpGet("")]
    public async Task<IActionResult> Times(CancellationToken cancel) => await AnswerAsync(cancel);

    /// <summary>
    /// The page's activity signal, sent after a real pointer, key or touch input. Being a state-changing request it counts as activity in the
    /// per-request check (at most once a minute is stored); the answer says the resulting end times.
    /// </summary>
    [HttpPost("activity")]
    public async Task<IActionResult> Activity(CancellationToken cancel) => await AnswerAsync(cancel);

    private async Task<IActionResult> AnswerAsync(CancellationToken cancel)
    {
        if (!sessions.Enabled) return NotFound();
        var times = await sessions.TimesAsync(User, cancel);
        if (times is null) return Unauthorized();
        Response.Headers.CacheControl = "no-store";
        return Ok(new
        {
            serverNow = clock.GetUtcNow().UtcDateTime,
            idleEndsAt = DateTime.SpecifyKind(times.Value.IdleEndsAt, DateTimeKind.Utc),
            endsAt = DateTime.SpecifyKind(times.Value.EndsAt, DateTimeKind.Utc),
            idleMinutes = (int)sessions.IdleTimeout.TotalMinutes,
        });
    }
}
