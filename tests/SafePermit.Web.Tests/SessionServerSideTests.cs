using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Mfa;

namespace SafePermit.Web.Tests;

/// <summary>Its own throwaway database with <c>Auth:Sessions:Enabled=true</c> (second factor off), a movable clock and the test pause point.</summary>
public sealed class SessionsOnFixture : GatedClockFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Sessions:Enabled", "true");
    }
}

/// <summary>Its own throwaway database with server-side sessions and the second factor both on.</summary>
public sealed class SessionsOnMfaFixture : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Sessions:Enabled", "true");
        builder.UseSetting("Auth:Mfa:Enabled", "true");
        builder.UseSetting("Auth:MfaRateLimitPerMinute", "100000");
    }
}

internal static class SessionRows
{
    public static async Task<List<Session>> ForAsync(AppFixture app, string userId)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Sessions.AsNoTracking().Where(s => s.UserId == userId).ToListAsync();
    }
}

/// <summary>
/// Server-side sessions with the rollout switch on (M1 session management, slice 1). The same scenarios with the switch off are pinned as
/// measured behaviour in <see cref="SessionBehaviourTests"/>; the two together show what the switch changes.
/// </summary>
[Collection("disposable-database")]
public sealed class SessionServerSideTests(SessionsOnFixture app) : IClassFixture<SessionsOnFixture>
{
    private static readonly TimeSpan Minute = TimeSpan.FromMinutes(1), Hour = TimeSpan.FromHours(1), Day = TimeSpan.FromDays(1);
    private static readonly Dictionary<string, string> Background = new() { [SessionService.BackgroundHeader] = "1" };
    private static string Email(string tag) => $"srv-{tag}-{Guid.NewGuid():N}@example.test";

    private CookieJar NewJar() => new(app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false }));

    private async Task<CookieJar> SignInAsync(string email, bool rememberMe = false)
    {
        var jar = NewJar();
        using var login = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email, password = AppFixture.StrongPassword, rememberMe });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return jar;
    }

    private static async Task<HttpStatusCode> MeAsync(CookieJar jar, Dictionary<string, string>? headers = null)
    {
        using var r = await jar.SendAsync(HttpMethod.Get, "/api/auth/me", headers: headers);
        return r.StatusCode;
    }

    private async Task<HttpStatusCode> At(TimeSpan offset, CookieJar jar, Dictionary<string, string>? headers = null)
    {
        app.Clock.Offset = offset;
        return await MeAsync(jar, headers);
    }

    /// <summary>The page's activity signal every <paramref name="every"/> from <paramref name="from"/> to <paramref name="until"/> (user activity keeps the session out of idle).</summary>
    private async Task KeepActiveAsync(CookieJar jar, TimeSpan from, TimeSpan until, TimeSpan every)
    {
        for (var t = from; t <= until; t += every)
        {
            app.Clock.Offset = t;
            using var r = await jar.SendAsync(HttpMethod.Post, "/api/auth/session/activity");
            Assert.True(r.StatusCode == HttpStatusCode.OK, $"activity at +{t}: {(int)r.StatusCode}");
        }
    }

    private CookieAuthenticationOptions CookieOptions =>
        app.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(IdentityConstants.ApplicationScheme);

    private AuthenticationTicket Ticket(CookieJar jar) => CookieOptions.TicketDataFormat.Unprotect(jar.Cookies["safepermit.auth"])!;

    private static CookieJar Copy(CookieJar from, CookieJar to) { to.Restore(from.Snapshot()); return to; }

    [Fact]
    public async Task A_session_row_is_stored_at_sign_in_with_only_a_hash_of_the_token()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("row"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        var row = Assert.Single(await SessionRows.ForAsync(app, user.Id));
        var token = Ticket(jar).Principal.FindFirstValue(SessionService.TokenClaim);
        Assert.False(string.IsNullOrEmpty(token));
        Assert.Equal(SessionService.Hash(token!), row.TokenHash);
        Assert.NotEqual(token, row.TokenHash);
        Assert.Null(row.RevokedAt);
        Assert.Null(row.IpAddress); // no IP or user-agent collection in this slice
        Assert.Null(row.UserAgent);
        Assert.Equal(12 * Hour, row.ExpiresAt - row.CreatedAt);
        // A wrong password stores nothing.
        using (var wrong = await NewJar().SendAsync(HttpMethod.Post, "/api/auth/login", new { email = user.Email, password = "Wrong-Pass-0000", rememberMe = false }))
            Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Single(await SessionRows.ForAsync(app, user.Id));
    }

    [Fact]
    public async Task Logout_revokes_its_session_including_copies_and_leaves_other_sessions_working()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("logout"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        var other = await SignInAsync(user.Email!); // an independent session of the same account (another device)
        var copy = Copy(jar, NewJar());
        using (var logout = await jar.SendAsync(HttpMethod.Post, "/api/auth/logout")) Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(jar));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(copy)); // switch off: 200 (SessionBehaviourTests, KNOWN GAP)
        Assert.Equal(HttpStatusCode.OK, await MeAsync(other));
        var rows = await SessionRows.ForAsync(app, user.Id);
        Assert.Equal(2, rows.Count);
        Assert.Single(rows, r => r.RevokedAt is not null);
    }

    [Fact]
    public async Task Logout_racing_an_in_flight_renewal_also_ends_the_renewed_cookie()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("race"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        await KeepActiveAsync(jar, 20 * Minute, 3 * Hour + 40 * Minute, 20 * Minute); // active, so the session is not idle; no renewal before half-life
        var held = Copy(jar, NewJar());
        app.Clock.Offset = 4 * Hour + Minute; // past half of the 8-hour ticket: the next request renews
        var gate = app.Gate = new RequestGate();
        try
        {
            var inFlight = held.SendAsync(HttpMethod.Get, "/api/auth/me", headers: new Dictionary<string, string> { [RequestGate.Header] = "1" });
            await gate.Reached.Task.WaitAsync(TimeSpan.FromSeconds(30));
            using (var logout = await jar.SendAsync(HttpMethod.Post, "/api/auth/logout")) Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
            gate.Release.SetResult();
            using (var renewed = await inFlight) Assert.Equal(HttpStatusCode.OK, renewed.StatusCode); // it was authenticated before logout
            Assert.NotNull(held.AuthSetCookie); // and wrote a renewed cookie after logout had answered
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(held)); // switch off: 200 (SessionBehaviourTests, KNOWN GAP)
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(jar));
        }
        finally
        {
            gate.Release.TrySetResult();
            app.Gate = null;
            app.Clock.Offset = TimeSpan.Zero;
        }
    }

    [Fact]
    public async Task Renewals_sent_at_the_same_moment_as_logout_all_end_with_it()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("burst"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        await KeepActiveAsync(jar, 20 * Minute, 3 * Hour + 40 * Minute, 20 * Minute);
        var copies = Enumerable.Range(0, 8).Select(_ => Copy(jar, NewJar())).ToList();
        app.Clock.Offset = 4 * Hour + Minute;
        try
        {
            var renewals = copies.Select(c => c.SendAsync(HttpMethod.Get, "/api/auth/me")).ToList();
            var logout = jar.SendAsync(HttpMethod.Post, "/api/auth/logout");
            foreach (var r in await Task.WhenAll(renewals)) r.Dispose();
            using (var done = await logout) Assert.Equal(HttpStatusCode.NoContent, done.StatusCode);
            foreach (var c in copies) Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(c));
        }
        finally { app.Clock.Offset = TimeSpan.Zero; }
    }

    [Fact]
    public async Task An_ordinary_session_ends_after_12_hours_however_active()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("abs12"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        Assert.False(Ticket(jar).Properties.IsPersistent);
        try
        {
            await KeepActiveAsync(jar, 20 * Minute, 11 * Hour + 40 * Minute, 20 * Minute);  // the user works without a break
            Assert.Equal(HttpStatusCode.OK, await At(12 * Hour - Minute, jar));
            Assert.Equal(HttpStatusCode.Unauthorized, await At(12 * Hour + Minute, jar)); // switch off: still 200 at 12h (no absolute limit)
        }
        finally { app.Clock.Offset = TimeSpan.Zero; }
    }

    [Fact]
    public async Task A_remembered_session_ends_after_14_days_however_active()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("abs14"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!, rememberMe: true);
        Assert.True(Ticket(jar).Properties.IsPersistent);
        var row = Assert.Single(await SessionRows.ForAsync(app, user.Id));
        Assert.Equal(14 * Day, row.ExpiresAt - row.CreatedAt);
        try
        {
            await KeepActiveAsync(jar, 25 * Minute, 14 * Day - 10 * Minute, 25 * Minute);  // activity every 25 minutes for 14 days
            Assert.Equal(HttpStatusCode.OK, await At(14 * Day - Minute, jar));
            Assert.Equal(HttpStatusCode.Unauthorized, await At(14 * Day + Minute, jar)); // not idle (11 minutes): the absolute end; switch off: polling kept it alive for 60 days
        }
        finally { app.Clock.Offset = TimeSpan.Zero; }
    }

    [Fact]
    public async Task Privileged_accounts_never_get_a_remembered_session()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var accounts = new List<User>();
        foreach (var role in new[] { RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner })
            accounts.Add(await app.CreateUserAsync(Email("priv"), role));
        var viaMembership = await app.CreateUserAsync(Email("priv-member"));
        await app.GrantThroughMembershipAsync(viaMembership, RoleKeys.Admin);
        accounts.Add(viaMembership);
        foreach (var user in accounts)
        {
            var jar = await SignInAsync(user.Email!, rememberMe: true); // the client asks for RememberMe; the server ignores it
            Assert.False(Ticket(jar).Properties.IsPersistent, user.Email);
            Assert.DoesNotContain(jar.SetCookies, c => c.StartsWith("safepermit.auth=") && c.Contains("expires=", StringComparison.OrdinalIgnoreCase));
            var row = Assert.Single(await SessionRows.ForAsync(app, user.Id));
            Assert.Equal(12 * Hour, row.ExpiresAt - row.CreatedAt);
        }
        // Control: an ordinary account does get it.
        var worker = await app.CreateUserAsync(Email("priv-control"), RoleKeys.Worker);
        Assert.True(Ticket(await SignInAsync(worker.Email!, rememberMe: true)).Properties.IsPersistent);
    }

    [Fact]
    public async Task Background_requests_never_renew_the_session()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("bg"), RoleKeys.Worker);
        var polled = await SignInAsync(user.Email!);
        var used = await SignInAsync(user.Email!);
        try
        {
            // Both sessions are used (activity) until 3h40; renewal is due after 4h (half of the 8-hour ticket).
            await KeepActiveAsync(polled, 20 * Minute, 3 * Hour + 40 * Minute, 20 * Minute);
            await KeepActiveAsync(used, 20 * Minute, 3 * Hour + 40 * Minute, 20 * Minute);
            Assert.Equal(HttpStatusCode.OK, await At(4 * Hour + Minute, polled, Background));
            Assert.Null(polled.AuthSetCookie); // past half-life, but a background request: not renewed
            Assert.Equal(HttpStatusCode.OK, await At(4 * Hour + Minute, used));
            Assert.NotNull(used.AuthSetCookie); // the same request without the header renews (control)
            // Polling alone does not keep a session going: every 5 minutes, it ends 30 minutes after the last activity (3h40).
            var refusedAt = TimeSpan.Zero;
            for (var t = 4 * Hour + 5 * Minute; t <= 6 * Hour; t += 5 * Minute)
                if (await At(t, polled, Background) == HttpStatusCode.Unauthorized) { refusedAt = t; break; }
            Assert.Equal(4 * Hour + 10 * Minute, refusedAt); // switch off: 48 hours of polling were never refused
        }
        finally { app.Clock.Offset = TimeSpan.Zero; }
    }

    [Fact]
    public async Task A_cookie_without_a_valid_session_for_its_own_user_is_refused()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var a = await app.CreateUserAsync(Email("forge-a"), RoleKeys.Worker);
        var b = await app.CreateUserAsync(Email("forge-b"), RoleKeys.Worker);
        var jarA = await SignInAsync(a.Email!);
        var jarB = await SignInAsync(b.Email!);
        var ticketA = Ticket(jarA);
        var identityA = (ClaimsIdentity)ticketA.Principal.Identity!;
        CookieJar With(IEnumerable<Claim> claims)
        {
            var identity = new ClaimsIdentity(claims, identityA.AuthenticationType, identityA.NameClaimType, identityA.RoleClaimType);
            var jar = NewJar();
            jar.Restore(new Dictionary<string, string> { ["safepermit.auth"] = CookieOptions.TicketDataFormat.Protect(new AuthenticationTicket(new ClaimsPrincipal(identity), ticketA.Properties, ticketA.AuthenticationScheme)) });
            return jar;
        }
        // Control: the same ticket re-protected unchanged is accepted, so the refusals below come from the session check.
        Assert.Equal(HttpStatusCode.OK, await MeAsync(With(identityA.Claims)));
        // No session token, as in a cookie issued before the switch was turned on.
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(With(identityA.Claims.Where(c => c.Type != SessionService.TokenClaim))));
        // Another account's valid session token: a token is bound to its own user.
        var tokenB = Ticket(jarB).Principal.FindFirst(SessionService.TokenClaim)!;
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(With(identityA.Claims.Where(c => c.Type != SessionService.TokenClaim).Append(new Claim(SessionService.TokenClaim, tokenB.Value)))));
        Assert.Equal(HttpStatusCode.OK, await MeAsync(jarB));
    }

    [Fact]
    public async Task Security_stamp_changes_still_end_sessions_and_the_changing_session_keeps_its_row()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("stamp"), RoleKeys.Worker);
        var self = await SignInAsync(user.Email!, rememberMe: true);
        var other = await SignInAsync(user.Email!);
        var old = Copy(self, NewJar());
        using (var r = await self.SendAsync(HttpMethod.Post, "/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Changed-Pass-2026x" }))
            Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await MeAsync(self));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(other)); // the stamp check is unchanged
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(old));
        Assert.True(Ticket(self).Properties.IsPersistent); // the re-issued cookie keeps its session and persistence
        Assert.NotNull(Ticket(self).Principal.FindFirst(SessionService.TokenClaim));
        // The re-issued cookie still belongs to its row: logging out revokes it, and a copy of it stops working.
        var copy = Copy(self, NewJar());
        using (var logout = await self.SendAsync(HttpMethod.Post, "/api/auth/logout")) Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(copy));

        // An administrator disabling the account still ends its session.
        var admin = await app.CreateUserAsync(Email("stamp-admin"), RoleKeys.Admin);
        var adminJar = await SignInAsync(admin.Email!);
        var target = await app.CreateUserAsync(Email("stamp-target"), RoleKeys.Worker);
        var targetJar = await SignInAsync(target.Email!);
        using (var r = await adminJar.SendAsync(HttpMethod.Put, $"/api/admin/users/{target.Id}/status", new { status = "INACTIVE" })) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(targetJar));
    }

    [Fact]
    public async Task Platform_owner_sign_out_revokes_its_session()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var owner = await app.CreateUserAsync(Email("owner"), RoleKeys.PlatformOwner);
        var jar = await SignInAsync(owner.Email!);
        var copy = Copy(jar, NewJar());
        using (var session = await jar.SendAsync(HttpMethod.Get, "/api/owner/session")) Assert.Equal(HttpStatusCode.OK, session.StatusCode);
        using (var end = await jar.SendAsync(HttpMethod.Delete, "/api/owner/session")) Assert.Equal(HttpStatusCode.NoContent, end.StatusCode);
        using (var after = await copy.SendAsync(HttpMethod.Get, "/api/owner/session")) Assert.Equal(HttpStatusCode.Unauthorized, after.StatusCode);
    }

    [Fact]
    public async Task Signing_in_again_from_the_same_browser_revokes_the_session_it_replaces()
    {
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("again"), RoleKeys.Worker);
        var jar = await SignInAsync(user.Email!);
        var before = Copy(jar, NewJar());
        using (var again = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = user.Email, password = AppFixture.StrongPassword, rememberMe = false }))
            Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await MeAsync(jar));
        Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(before));
    }
}

/// <summary>Server-side sessions together with the second factor: a session exists only after the factor was proved.</summary>
[Collection("disposable-database")]
public sealed class SessionWithMfaTests(SessionsOnMfaFixture app) : IClassFixture<SessionsOnMfaFixture>
{
    private static string Email(string tag) => $"srvmfa-{tag}-{Guid.NewGuid():N}@example.test";
    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    [Fact]
    public async Task No_session_exists_until_the_second_factor_is_proved()
    {
        var user = await app.CreateUserAsync(Email("worker"), RoleKeys.Worker);
        var client = app.CreateClient();
        // Not required for a worker and not enrolled yet: the password alone signs in.
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(user.Email!)).StatusCode);
        Assert.Single(await SessionRows.ForAsync(app, user.Id));
        // Add the factor from the signed-in session. The session is re-issued and keeps working.
        var start = await client.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword });
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var key = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var step = Totp.StepAt(DateTimeOffset.UtcNow);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = Totp.Code(key, step) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/auth/logout")).StatusCode);

        // Password step: only the partial cookie; no session row and no access.
        var login = await client.LoginAsync(user.Email!);
        Assert.Equal("CODE_REQUIRED", (await JsonAsync(login)).GetProperty("mfa").GetString());
        var rows = await SessionRows.ForAsync(app, user.Id);
        Assert.Single(rows);
        Assert.All(rows, r => Assert.NotNull(r.RevokedAt));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        // The factor completes the sign-in: now, and only now, a session row is stored.
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(key, step + 1) })).StatusCode);
        rows = await SessionRows.ForAsync(app, user.Id);
        Assert.Equal(2, rows.Count);
        Assert.Single(rows, r => r.RevokedAt is null);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task A_required_administrator_gets_an_ordinary_session_only_after_enrolment_even_with_remember_me()
    {
        var admin = await app.CreateUserAsync(Email("admin"), RoleKeys.Admin);
        var client = app.CreateClient();
        var login = await client.LoginAsync(admin.Email!, rememberMe: true);
        Assert.Equal("SETUP_REQUIRED", (await JsonAsync(login)).GetProperty("mfa").GetString());
        Assert.Empty(await SessionRows.ForAsync(app, admin.Id));
        var start = await client.PostJsonAsync("/api/auth/mfa/setup/start");
        var key = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var confirm = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(key, Totp.StepAt(DateTimeOffset.UtcNow)) });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
        var auth = confirm.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("safepermit.auth="));
        Assert.DoesNotContain("expires=", auth, StringComparison.OrdinalIgnoreCase); // RememberMe was asked for, and refused for an administrator
        var row = Assert.Single(await SessionRows.ForAsync(app, admin.Id));
        Assert.Equal(TimeSpan.FromHours(12), row.ExpiresAt - row.CreatedAt);
    }
}
