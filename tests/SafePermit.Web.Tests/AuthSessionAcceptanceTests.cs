using System.Net;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class AuthSessionAcceptanceTests(AppFixture app)
{
    [Fact]
    public async Task A_correctly_signed_but_expired_session_is_refused_without_renewing_it()
    {
        var user = await app.CreateUserAsync($"expired-session-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        using var signedIn = app.NewClient();
        var login = await signedIn.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var cookie = login.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith("safepermit.auth="));
        var encoded = cookie.Split(';')[0]["safepermit.auth=".Length..];
        var options = app.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(IdentityConstants.ApplicationScheme);
        var ticket = options.TicketDataFormat.Unprotect(encoded);
        Assert.NotNull(ticket);
        // Use the harness's genuine ticket protector; no application clock, key or configuration changes.
        ticket.Properties.IssuedUtc = DateTimeOffset.UtcNow.AddHours(-9);
        ticket.Properties.ExpiresUtc = DateTimeOffset.UtcNow.AddMinutes(-1);
        var expired = options.TicketDataFormat.Protect(ticket);
        using var client = app.NewClient();
        client.DefaultRequestHeaders.Add("Cookie", "safepermit.auth=" + expired);
        foreach (var route in new[] { "/api/auth/me", "/api/auth/workspace/worker", "/api/permits" })
        {
            var response = await client.GetAsync(route);
            Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
            Assert.Null(response.Headers.Location);
            Assert.False(response.Headers.TryGetValues("Set-Cookie", out var cookies) && cookies.Any(value => value.StartsWith("safepermit.auth=") && !value.Contains("expires=Thu, 01 Jan 1970")));
        }
        Assert.Equal(HttpStatusCode.OK, (await signedIn.GetAsync("/api/auth/me")).StatusCode);
    }

    private static bool ReissuesSession(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var cookies) && cookies.Any(value => value.StartsWith("safepermit.auth=") && !value.Contains("expires=Thu, 01 Jan 1970"));

    [Fact]
    public async Task An_ordinary_request_does_not_re_issue_the_session_cookie_so_a_slow_response_cannot_undo_a_sign_out()
    {
        var user = await app.CreateUserAsync($"no-reissue-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        using var client = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(user.Email!)).StatusCode);
        foreach (var route in new[] { "/api/auth/me", "/api/permits", "/api/auth/me" })
        {
            var response = await client.GetAsync(route);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            // A response that was still in flight when the user signed out would carry this cookie after the logout response and bring the session back.
            Assert.False(ReissuesSession(response), route + " must not set a new session cookie");
        }
    }

    [Fact]
    public async Task A_session_past_half_its_lifetime_is_still_renewed_once()
    {
        var user = await app.CreateUserAsync($"sliding-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        using var signedIn = app.NewClient();
        var login = await signedIn.LoginAsync(user.Email!);
        var cookie = login.Headers.GetValues("Set-Cookie").Single(value => value.StartsWith("safepermit.auth="));
        var options = app.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(IdentityConstants.ApplicationScheme);
        var ticket = options.TicketDataFormat.Unprotect(cookie.Split(';')[0]["safepermit.auth=".Length..]);
        Assert.NotNull(ticket);
        ticket.Properties.IssuedUtc = DateTimeOffset.UtcNow.AddHours(-5);
        ticket.Properties.ExpiresUtc = DateTimeOffset.UtcNow.AddHours(3);
        using var client = app.NewClient();
        client.DefaultRequestHeaders.Add("Cookie", "safepermit.auth=" + options.TicketDataFormat.Protect(ticket));
        var response = await client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True(ReissuesSession(response), "sliding expiration must still extend an active session after half of its lifetime");
    }
}
