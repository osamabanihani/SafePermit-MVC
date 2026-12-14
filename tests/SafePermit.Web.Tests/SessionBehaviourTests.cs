using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SafePermit.Data.ReferenceData;
using Xunit.Abstractions;

namespace SafePermit.Web.Tests;

/// <summary>A clock the tests can move forward. Production uses TimeProvider.System; only the time source differs here.</summary>
public sealed class ShiftedClock : TimeProvider
{
    public TimeSpan Offset { get; set; }
    /// <summary>When set, the clock stands still at this instant (Offset is ignored): for exact boundary tests.</summary>
    public DateTimeOffset? At { get; set; }
    public override DateTimeOffset GetUtcNow() => At ?? System.GetUtcNow() + Offset;
}

/// <summary>
/// A test-only pause point, placed after the application's own session checks: a request carrying <see cref="Header"/> has been authenticated (and its
/// renewal decided) when it stops here, and finishes, writing any renewed cookie, only when the test releases it.
/// </summary>
public sealed class RequestGate
{
    public const string Header = "X-Test-Hold";
    public TaskCompletionSource Reached { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
    public TaskCompletionSource Release { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
}

/// <summary>A host with a movable clock for the cookie handler and a <see cref="RequestGate"/>. Only the time source and the test pause point differ.</summary>
public abstract class GatedClockFixture : AppFixture
{
    public ShiftedClock Clock { get; } = new();
    public RequestGate? Gate { get; set; }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<TimeProvider>(Clock);
            services.PostConfigureAll<CookieAuthenticationOptions>(o => o.TimeProvider = Clock);
            services.PostConfigure<SecurityStampValidatorOptions>(o => o.TimeProvider = Clock);
            services.PostConfigure<CookieAuthenticationOptions>(IdentityConstants.ApplicationScheme, o =>
            {
                var validate = o.Events.OnValidatePrincipal;
                o.Events.OnValidatePrincipal = async context =>
                {
                    await validate(context);
                    if (context.Request.Headers.ContainsKey(RequestGate.Header) && Gate is { } gate)
                    {
                        gate.Reached.TrySetResult();
                        await gate.Release.Task;
                    }
                };
            });
        });
    }
}

/// <summary>The normal host (second factor off and server-side sessions off, as on every existing installation).</summary>
public sealed class SessionClockFixture : GatedClockFixture;

/// <summary>
/// Observational measurements of today's session behaviour (M1 session-management step 1). Nothing here changes a lifetime or a policy:
/// each fact records what the unchanged code does, so later changes are made against measured behaviour. The session ticket is read with
/// the application's own ticket format, so issue and expiry times are measured, not inferred from cookie attributes.
/// </summary>
[Collection("disposable-database")]
public sealed class SessionBehaviourTests(SessionClockFixture app, ITestOutputHelper output) : IClassFixture<SessionClockFixture>
{
    private static readonly TimeSpan Minute = TimeSpan.FromMinutes(1), Hour = TimeSpan.FromHours(1), Day = TimeSpan.FromDays(1);
    private static string Email(string tag) => $"sess-{tag}-{Guid.NewGuid():N}@example.test";

    private CookieJar NewJar() => new(app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false }));

    private (DateTimeOffset? Issued, DateTimeOffset? Expires, bool Persistent) Ticket(CookieJar jar)
    {
        var options = app.Services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>().Get(IdentityConstants.ApplicationScheme);
        var value = jar.Cookies.GetValueOrDefault("safepermit.auth");
        if (value is null) return (null, null, false);
        if (value.StartsWith("chunks-")) value = string.Concat(Enumerable.Range(1, int.Parse(value[7..])).Select(i => jar.Cookies["safepermit.authC" + i]));
        var ticket = options.TicketDataFormat.Unprotect(value);
        return (ticket?.Properties.IssuedUtc, ticket?.Properties.ExpiresUtc, ticket?.Properties.IsPersistent ?? false);
    }

    private readonly List<string> rows = [];
    private DateTimeOffset start;

    private void Note(string scenario, string step, HttpStatusCode? status, CookieJar jar)
    {
        var t = Ticket(jar);
        var set = jar.AuthSetCookie;
        var cookieExpiry = set is null ? "—" : set.Split(';').Select(p => p.Trim()).FirstOrDefault(p => p.StartsWith("expires=", StringComparison.OrdinalIgnoreCase))?[8..] ?? "session cookie";
        string Rel(DateTimeOffset? at) => at is null ? "—" : $"+{(at.Value - start).TotalHours:0.##}h";
        var line = $"| {scenario} | {step} | +{app.Clock.Offset.TotalHours:0.##}h | {(status is null ? "—" : ((int)status).ToString())} | {(set is null ? "no" : "yes")} | {cookieExpiry} | {Rel(t.Issued)} | {Rel(t.Expires)} | {t.Persistent} |";
        rows.Add(line);
        output.WriteLine(line);
    }

    private static bool Renewed(CookieJar jar) => jar.AuthSetCookie is not null;
    private DateTimeOffset? Expires(CookieJar jar) => Ticket(jar).Expires;

    private async Task<HttpStatusCode> MeAsync(CookieJar jar) { using var r = await jar.SendAsync(HttpMethod.Get, "/api/auth/me"); return r.StatusCode; }

    private async Task<CookieJar> SignInAsync(string email, bool rememberMe, string scenario)
    {
        var jar = NewJar();
        using var login = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email, password = AppFixture.StrongPassword, rememberMe });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Note(scenario, "sign in", login.StatusCode, jar);
        return jar;
    }

    private void Header()
    {
        app.Clock.Offset = TimeSpan.Zero;
        start = app.Clock.GetUtcNow();
        rows.Add("| Scenario | Step | Clock | Status | Set-Cookie | Cookie expiry attribute | Ticket issued | Ticket expires | Persistent |");
        rows.Add("|---|---|---|---|---|---|---|---|---|");
    }

    private void Save(string name)
    {
        var dir = Environment.GetEnvironmentVariable("SP_MEASURE_DIR");
        if (!string.IsNullOrEmpty(dir)) { Directory.CreateDirectory(dir); File.WriteAllLines(Path.Combine(dir, name + ".md"), rows); }
        app.Clock.Offset = TimeSpan.Zero;
    }

    private async Task<HttpStatusCode> At(TimeSpan offset, CookieJar jar, string scenario, string step, string path = "/api/auth/me")
    {
        app.Clock.Offset = offset;
        using var r = await jar.SendAsync(HttpMethod.Get, path);
        Note(scenario, step, r.StatusCode, jar);
        return r.StatusCode;
    }

    [Fact]
    public async Task Measure_ordinary_sign_in_lifetime_and_sliding_renewal()
    {
        Header();
        var user = await app.CreateUserAsync(Email("plain"), RoleKeys.Worker);
        // Idle past the lifetime.
        var idle = await SignInAsync(user.Email!, false, "ordinary, idle");
        Assert.False(Ticket(idle).Persistent);
        Assert.Contains(idle.SetCookies, c => c.StartsWith("safepermit.auth=") && !c.Contains("expires=", StringComparison.OrdinalIgnoreCase)); // a browser-session cookie
        Assert.Equal(8 * Hour, Expires(idle) - Ticket(idle).Issued);
        Assert.Equal(HttpStatusCode.OK, await At(8 * Hour - Minute, idle, "ordinary, idle", "first request at 7h59"));
        Assert.True(Renewed(idle)); // one request just before the end restarts a full 8 hours
        app.Clock.Offset = TimeSpan.Zero;
        var idle2 = await SignInAsync(user.Email!, false, "ordinary, idle 2");
        Assert.Equal(HttpStatusCode.Unauthorized, await At(8 * Hour + Minute, idle2, "ordinary, idle 2", "first request at 8h01"));
        // When renewal happens.
        app.Clock.Offset = TimeSpan.Zero;
        var slide = await SignInAsync(user.Email!, false, "ordinary, sliding");
        await At(Hour, slide, "ordinary, sliding", "request at 1h");
        Assert.False(Renewed(slide));
        await At(4 * Hour - Minute, slide, "ordinary, sliding", "request at 3h59");
        Assert.False(Renewed(slide)); // renewal waits until more than half of the lifetime has passed
        await At(4 * Hour + Minute, slide, "ordinary, sliding", "request at 4h01");
        Assert.True(Renewed(slide));
        Assert.Equal(8 * Hour, Expires(slide) - Ticket(slide).Issued);
        Assert.Equal(HttpStatusCode.OK, await At(12 * Hour, slide, "ordinary, sliding", "next request at 12h00"));
        Assert.Equal(HttpStatusCode.Unauthorized, await At(20 * Hour + 30 * Minute, slide, "ordinary, sliding", "next request at 20h30 (8h30 idle)"));
        Save("ordinary");
    }

    [Fact]
    public async Task Measure_which_requests_renew_an_ordinary_session()
    {
        Header();
        var worker = await app.CreateUserAsync(Email("which"), RoleKeys.Worker);
        foreach (var (step, path, renews) in new[]
        {
            ("GET /api/auth/me (signed-in API)", "/api/auth/me", true),
            ("GET /api/auth/csrf (anonymous API)", "/api/auth/csrf", true),
            ("GET /index.html (public MVC view)", "/index.html", true),
            ("GET / (public MVC view)", "/", true),
            ("GET /shared/js/shared.js (static asset)", "/shared/js/shared.js", false),
            ("GET /api/admin/users (403 for a worker)", "/api/admin/users", true),
            ("GET /api/safety/simops/notices (SIMOPS poller)", "/api/safety/simops/notices?history=true", true),
            ("GET /worker/dashboard/ (private MVC view)", "/worker/dashboard/", true),
        })
        {
            app.Clock.Offset = TimeSpan.Zero;
            var jar = await SignInAsync(worker.Email!, false, "which request");
            await At(4 * Hour + Minute, jar, "which request", step, path);
            // MVC views pass authentication, including the public home alias. Static assets
            // are still served before authentication. Neither cookie lifetime is changed.
            Assert.Equal(renews, Renewed(jar));
        }
        Save("which-requests");
    }

    [Fact]
    public async Task Measure_background_polling_on_an_ordinary_session()
    {
        Header();
        var worker = await app.CreateUserAsync(Email("poll"), RoleKeys.Worker);
        var jar = await SignInAsync(worker.Email!, false, "ordinary, polled");
        var refused = 0; var renewed = 0;
        // A poller every 30 minutes for 48 hours, with no user action.
        for (var t = 30 * Minute; t <= 48 * Hour; t += 30 * Minute)
        {
            app.Clock.Offset = t;
            using var r = await jar.SendAsync(HttpMethod.Get, "/api/safety/simops/notices?history=true");
            if (r.StatusCode == HttpStatusCode.Unauthorized) refused++;
            if (jar.AuthSetCookie is not null) renewed++;
        }
        rows.Add($"| ordinary, polled | 96 polls every 30 min for 48 h | +48h | refused {refused} | renewals {renewed} | | | | |");
        Note("ordinary, polled", "after 48 h of polling", await MeAsync(jar), jar);
        Assert.Equal(0, refused); // background polling alone keeps an ordinary session alive indefinitely
        Assert.True(renewed >= 11, renewed.ToString());
        Save("ordinary-polled");
    }

    [Fact]
    public async Task Measure_remember_me_lifetime_renewal_and_polling()
    {
        Header();
        var user = await app.CreateUserAsync(Email("remember"), RoleKeys.Worker);
        var idleA = await SignInAsync(user.Email!, true, "remember, idle");
        Assert.True(Ticket(idleA).Persistent);
        Assert.Equal(14 * Day, Expires(idleA) - Ticket(idleA).Issued);
        Assert.Contains(idleA.SetCookies, c => c.StartsWith("safepermit.auth=") && c.Contains("expires=", StringComparison.OrdinalIgnoreCase)); // survives a browser restart
        Assert.Equal(HttpStatusCode.OK, await At(14 * Day - Hour, idleA, "remember, idle", "first request at 13d23h"));
        Assert.True(Renewed(idleA)); // a single visit before day 14 restarts a full 14 days
        app.Clock.Offset = TimeSpan.Zero;
        var idleB = await SignInAsync(user.Email!, true, "remember, idle 2");
        Assert.Equal(HttpStatusCode.Unauthorized, await At(14 * Day + Minute, idleB, "remember, idle 2", "first request at 14d+1m"));
        app.Clock.Offset = TimeSpan.Zero;
        var slide = await SignInAsync(user.Email!, true, "remember, sliding");
        await At(7 * Day - Hour, slide, "remember, sliding", "request at 6d23h");
        Assert.False(Renewed(slide));
        await At(7 * Day + Hour, slide, "remember, sliding", "request at 7d01h");
        Assert.True(Renewed(slide));
        Assert.Equal(14 * Day, Expires(slide) - Ticket(slide).Issued); // the 14-day span is kept on renewal, not reduced to 8 hours
        Assert.Equal(HttpStatusCode.OK, await At(20 * Day, slide, "remember, sliding", "next request at 20d"));
        Assert.Equal(HttpStatusCode.Unauthorized, await At(36 * Day, slide, "remember, sliding", "next request at 36d (16 days idle)"));
        app.Clock.Offset = TimeSpan.Zero;
        var polled = await SignInAsync(user.Email!, true, "remember, polled");
        var refused = 0; var renewed = 0;
        for (var t = 6 * Hour; t <= 60 * Day; t += 6 * Hour)
        {
            app.Clock.Offset = t;
            using var r = await polled.SendAsync(HttpMethod.Get, "/api/safety/simops/notices?history=true");
            if (r.StatusCode == HttpStatusCode.Unauthorized) refused++;
            if (polled.AuthSetCookie is not null) renewed++;
        }
        rows.Add($"| remember, polled | 240 polls every 6 h for 60 days | +1440h | refused {refused} | renewals {renewed} | | | | |");
        Note("remember, polled", "after 60 days of polling", await MeAsync(polled), polled);
        Assert.Equal(0, refused); // no absolute limit: a remembered session that is polled never ends
        Save("remember-me");
    }

    [Fact]
    public async Task Measure_what_ends_a_session_and_whether_an_old_cookie_still_works()
    {
        Header();
        var admin = await app.CreateUserAsync(Email("events-admin"), RoleKeys.Admin);
        var adminJar = await SignInAsync(admin.Email!, false, "events (admin)");

        // Logout: the cookie is cleared in the browser; is a copy taken before logout still accepted?
        var a = await app.CreateUserAsync(Email("logout"), RoleKeys.Worker);
        var jar = await SignInAsync(a.Email!, false, "logout");
        var copy = jar.Snapshot();
        using (var r = await jar.SendAsync(HttpMethod.Post, "/api/auth/logout")) Note("logout", "POST /api/auth/logout", r.StatusCode, jar);
        var afterLogout = await MeAsync(jar);
        Note("logout", "same browser after logout", afterLogout, jar);
        Assert.Equal(HttpStatusCode.Unauthorized, afterLogout);
        jar.Restore(copy);
        var replay = await MeAsync(jar);
        Note("logout", "copy of the pre-logout cookie replayed", replay, jar);
        // KNOWN GAP with Auth:Sessions:Enabled off (today's behaviour), measured: logout only deletes the browser's cookie. A copy taken before
        // logout stays valid until it expires (and can be renewed). With the switch on it is refused: see SessionServerSideTests.
        Assert.Equal(HttpStatusCode.OK, replay);

        // Own password change: this session, another session, and a copy of this session's old cookie.
        var b = await app.CreateUserAsync(Email("pwd"), RoleKeys.Worker);
        var self = await SignInAsync(b.Email!, false, "own password change");
        var other = await SignInAsync(b.Email!, false, "own password change (other device)");
        var old = self.Snapshot();
        using (var r = await self.SendAsync(HttpMethod.Post, "/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Changed-Pass-2026x" }))
            Note("own password change", "POST change-password", r.StatusCode, self);
        var selfAfter = await MeAsync(self); Note("own password change", "this session afterwards", selfAfter, self);
        var otherAfter = await MeAsync(other); Note("own password change", "other device afterwards", otherAfter, other);
        self.Restore(old);
        var oldAfter = await MeAsync(self); Note("own password change", "copy of this session's old cookie", oldAfter, self);
        Assert.Equal((HttpStatusCode.OK, HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized), (selfAfter, otherAfter, oldAfter));

        // Administrator actions on another account.
        foreach (var (scenario, act) in new (string, Func<string, Task<HttpStatusCode>>)[]
        {
            ("admin password reset", async id => { using var r = await adminJar.SendAsync(HttpMethod.Post, $"/api/admin/users/{id}/reset-password"); return r.StatusCode; }),
            ("admin role change", async id => { using var r = await adminJar.SendAsync(HttpMethod.Put, $"/api/admin/users/{id}/role", new { role = RoleKeys.Admin }); return r.StatusCode; }),
            ("admin status INACTIVE", async id => { using var r = await adminJar.SendAsync(HttpMethod.Put, $"/api/admin/users/{id}/status", new { status = "INACTIVE" }); return r.StatusCode; }),
        })
        {
            var target = await app.CreateUserAsync(Email("target"), RoleKeys.Worker);
            var targetJar = await SignInAsync(target.Email!, false, scenario);
            var done = await act(target.Id);
            rows.Add($"| {scenario} | admin request | | {(int)done} | | | | | |");
            Assert.Equal(HttpStatusCode.OK, done);
            var after = await MeAsync(targetJar);
            Note(scenario, "target session afterwards", after, targetJar);
            Assert.Equal(HttpStatusCode.Unauthorized, after);
        }
        Save("events");
    }

    [Fact]
    public async Task Measure_logout_racing_an_in_flight_renewal()
    {
        // A request authenticated before logout, past half-life, finishes after the logout response and writes a renewed cookie.
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("race"), RoleKeys.Worker);
        var jar = NewJar();
        using (var login = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = user.Email, password = AppFixture.StrongPassword, rememberMe = false }))
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        var held = NewJar();
        held.Restore(jar.Snapshot());
        app.Clock.Offset = 4 * Hour + Minute;
        var gate = app.Gate = new RequestGate();
        try
        {
            var inFlight = held.SendAsync(HttpMethod.Get, "/api/auth/me", headers: new Dictionary<string, string> { [RequestGate.Header] = "1" });
            await gate.Reached.Task.WaitAsync(TimeSpan.FromSeconds(30));
            using (var logout = await jar.SendAsync(HttpMethod.Post, "/api/auth/logout")) Assert.Equal(HttpStatusCode.NoContent, logout.StatusCode);
            gate.Release.SetResult();
            using (var renewed = await inFlight) Assert.Equal(HttpStatusCode.OK, renewed.StatusCode);
            Assert.NotNull(held.AuthSetCookie); // the in-flight request renewed the session after logout had answered
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(jar));
            // KNOWN GAP with Auth:Sessions:Enabled off (today's behaviour), measured: the renewed cookie keeps the session alive after logout.
            // SessionServerSideTests shows the same race with the switch on, where it is refused.
            Assert.Equal(HttpStatusCode.OK, await MeAsync(held));
        }
        finally
        {
            gate.Release.TrySetResult();
            app.Gate = null;
            app.Clock.Offset = TimeSpan.Zero;
        }
    }

    [Fact]
    public async Task The_clock_reaches_the_cookie_handler()
    {
        // Guard for the measurements above: if the handler ignored the test clock, a 15-day jump would not end an ordinary session.
        app.Clock.Offset = TimeSpan.Zero;
        var user = await app.CreateUserAsync(Email("clock"), RoleKeys.Worker);
        var jar = NewJar();
        using (var login = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = user.Email, password = AppFixture.StrongPassword, rememberMe = false }))
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Equal(HttpStatusCode.OK, await MeAsync(jar));
        app.Clock.Offset = 15 * Day;
        try { Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(jar)); }
        finally { app.Clock.Offset = TimeSpan.Zero; }
    }
}

/// <summary>A cookie jar under the test's control: every Set-Cookie is seen, and an old cookie can be replayed on purpose.</summary>
internal sealed class CookieJar(HttpClient http)
{
    public Dictionary<string, string> Cookies { get; private set; } = new();
    public List<string> SetCookies { get; private set; } = [];

    public async Task<HttpResponseMessage> SendAsync(HttpMethod method, string path, object? body = null, IDictionary<string, string>? headers = null, bool csrf = true)
    {
        string? token = null;
        if (method != HttpMethod.Get && csrf)
        {
            using var issued = await SendRawAsync(HttpMethod.Get, "/api/auth/csrf", null, null, null);
            token = (await issued.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("token").GetString();
        }
        return await SendRawAsync(method, path, body, token, headers);
    }

    private async Task<HttpResponseMessage> SendRawAsync(HttpMethod method, string path, object? body, string? token, IDictionary<string, string>? headers)
    {
        var request = new HttpRequestMessage(method, path);
        foreach (var (name, value) in headers ?? new Dictionary<string, string>()) request.Headers.Add(name, value);
        if (body is not null) request.Content = JsonContent.Create(body);
        if (token is not null) request.Headers.Add("X-CSRF-TOKEN", token);
        if (Cookies.Count > 0) request.Headers.Add("Cookie", string.Join("; ", Cookies.Select(c => c.Key + "=" + c.Value)));
        var response = await http.SendAsync(request);
        SetCookies = response.Headers.TryGetValues("Set-Cookie", out var values) ? values.ToList() : [];
        foreach (var header in SetCookies)
        {
            var pair = header.Split(';')[0];
            var at = pair.IndexOf('=');
            var name = pair[..at];
            var value = pair[(at + 1)..];
            if (value.Length == 0 || header.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase)) Cookies.Remove(name);
            else Cookies[name] = value;
        }
        return response;
    }

    public string? AuthSetCookie => SetCookies.FirstOrDefault(c => c.StartsWith("safepermit.auth=") && !c.StartsWith("safepermit.auth=;"));
    public Dictionary<string, string> Snapshot() => new(Cookies);
    public void Restore(Dictionary<string, string> cookies) => Cookies = new(cookies);
}
