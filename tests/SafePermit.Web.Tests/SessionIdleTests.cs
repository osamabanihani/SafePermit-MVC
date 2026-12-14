using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Migrations;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Cli;
using SafePermit.Web.Security;

namespace SafePermit.Web.Tests;

/// <summary>
/// Idle timeout of server-side sessions (switch on; 30 minutes for every account, the approved value). The clock is frozen for boundary tests, so
/// "before", "at" and "after" are exact to the millisecond the database stores.
/// </summary>
[Collection("disposable-database")]
public sealed class SessionIdleTests(SessionsOnFixture app) : IClassFixture<SessionsOnFixture>
{
    private static readonly TimeSpan Ms = TimeSpan.FromMilliseconds(1), Second = TimeSpan.FromSeconds(1), Minute = TimeSpan.FromMinutes(1), Idle = TimeSpan.FromMinutes(30);
    private static readonly Dictionary<string, string> Background = new() { [SessionService.BackgroundHeader] = "1" };
    private static readonly Dictionary<string, string> Navigation = new() { ["Sec-Fetch-Mode"] = "navigate", ["Sec-Fetch-Dest"] = "document" };
    private static string Email(string tag) => $"idle-{tag}-{Guid.NewGuid():N}@example.test";

    private CookieJar NewJar() => new(app.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false }));
    private CookieJar Copy(CookieJar from) { var to = NewJar(); to.Restore(from.Snapshot()); return to; }

    /// <summary>Freezes the clock at a whole millisecond, the precision of datetime2(3).</summary>
    private DateTimeOffset Freeze()
    {
        var now = DateTimeOffset.UtcNow;
        var t0 = new DateTimeOffset(now.Ticks - now.Ticks % TimeSpan.TicksPerMillisecond, TimeSpan.Zero);
        app.Clock.At = t0;
        return t0;
    }

    private async Task<(CookieJar Jar, string UserId)> SignInAsync(string tag, bool rememberMe = false, string role = RoleKeys.Worker)
    {
        var user = await app.CreateUserAsync(Email(tag), role);
        var jar = NewJar();
        using var login = await jar.SendAsync(HttpMethod.Post, "/api/auth/login", new { email = user.Email, password = AppFixture.StrongPassword, rememberMe });
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        return (jar, user.Id);
    }

    private static async Task<HttpStatusCode> MeAsync(CookieJar jar, Dictionary<string, string>? headers = null)
    {
        using var r = await jar.SendAsync(HttpMethod.Get, "/api/auth/me", headers: headers);
        return r.StatusCode;
    }

    private async Task<HttpStatusCode> MeAtAsync(DateTimeOffset at, CookieJar jar, Dictionary<string, string>? headers = null) { app.Clock.At = at; return await MeAsync(jar, headers); }

    private async Task<HttpResponseMessage> ActivityAtAsync(DateTimeOffset at, CookieJar jar, Dictionary<string, string>? headers = null, bool csrf = true)
    {
        app.Clock.At = at;
        return await jar.SendAsync(HttpMethod.Post, "/api/auth/session/activity", headers: headers, csrf: csrf);
    }

    private async Task<DateTime?> LastActivityAsync(string userId) => Assert.Single(await SessionRows.ForAsync(app, userId)).LastActivityAt;

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_session_ends_exactly_30_minutes_after_the_last_activity_ordinary_or_remembered(bool rememberMe)
    {
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("edge", rememberMe);
            Assert.Equal(t0.UtcDateTime, await LastActivityAsync(userId));                     // signing in is the first activity, in server time
            var at = Copy(jar); var after = Copy(jar);
            Assert.Equal(HttpStatusCode.OK, await MeAtAsync(t0 + Idle - Ms, jar));              // immediately before
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Idle, at));          // at
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Idle + Ms, after));  // after
            using (var revive = await ActivityAtAsync(t0 + Idle + Second, Copy(after))) Assert.Equal(HttpStatusCode.Unauthorized, revive.StatusCode);   // nothing revives an idle session
            Assert.Equal(t0.UtcDateTime, await LastActivityAsync(userId));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task Real_activity_moves_the_idle_end_and_the_server_reports_it()
    {
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("move");
            using (var r = await ActivityAtAsync(t0 + 29 * Minute, jar))
            {
                Assert.Equal(HttpStatusCode.OK, r.StatusCode);
                var body = await r.Content.ReadFromJsonAsync<JsonElement>();
                Assert.Equal((t0 + 59 * Minute).UtcDateTime, body.GetProperty("idleEndsAt").GetDateTime().ToUniversalTime());
                Assert.Equal((t0 + TimeSpan.FromHours(12)).UtcDateTime, body.GetProperty("endsAt").GetDateTime().ToUniversalTime());
                Assert.Equal(30, body.GetProperty("idleMinutes").GetInt32());
            }
            Assert.Equal((t0 + 29 * Minute).UtcDateTime, await LastActivityAsync(userId));
            Assert.Equal(HttpStatusCode.OK, await MeAtAsync(t0 + 59 * Minute - Ms, Copy(jar)));
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + 59 * Minute, Copy(jar)));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task Reading_data_or_the_session_times_is_not_activity()
    {
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("read");
            Assert.Equal(HttpStatusCode.OK, await MeAtAsync(t0 + 10 * Minute, jar));          // a GET without the background header (as an old cached script sends)
            app.Clock.At = t0 + 20 * Minute;
            using (var times = await jar.SendAsync(HttpMethod.Get, "/api/auth/session"))
            {
                Assert.Equal(HttpStatusCode.OK, times.StatusCode);
                Assert.Equal((t0 + Idle).UtcDateTime, (await times.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("idleEndsAt").GetDateTime().ToUniversalTime());
            }
            using (var page = await jar.SendAsync(HttpMethod.Get, "/worker/dashboard/")) { }      // a page fetched by script, not a navigation
            Assert.Equal(t0.UtcDateTime, await LastActivityAsync(userId));
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Idle, jar));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task A_page_navigation_and_a_state_changing_request_with_the_antiforgery_header_are_activity()
    {
        var t0 = Freeze();
        try
        {
            var (nav, navUser) = await SignInAsync("nav");
            app.Clock.At = t0 + 10 * Minute;
            using (var page = await nav.SendAsync(HttpMethod.Get, "/worker/dashboard/", headers: Navigation)) Assert.NotEqual(HttpStatusCode.Unauthorized, page.StatusCode);
            Assert.Equal((t0 + 10 * Minute).UtcDateTime, await LastActivityAsync(navUser));

            app.Clock.At = t0;
            var (change, changeUser) = await SignInAsync("change");
            app.Clock.At = t0 + 10 * Minute;
            using (var r = await change.SendAsync(HttpMethod.Post, "/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Changed-Pass-2026x" }))
                Assert.Equal(HttpStatusCode.NoContent, r.StatusCode);
            Assert.Equal((t0 + 10 * Minute).UtcDateTime, await LastActivityAsync(changeUser));

            // Without the antiforgery header the request is refused and is not activity; marked as background it is not activity either.
            app.Clock.At = t0;
            var (bare, bareUser) = await SignInAsync("bare");
            using (var r = await ActivityAtAsync(t0 + 10 * Minute, bare, csrf: false)) Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            using (var r = await ActivityAtAsync(t0 + 11 * Minute, bare, headers: Background)) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.Equal(t0.UtcDateTime, await LastActivityAsync(bareUser));
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Idle, bare));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task The_antiforgery_header_is_a_marker_not_a_proof_so_a_refused_request_still_counts_for_a_session_the_caller_already_holds()
    {
        // Measured, not endorsed: the idle check runs while the cookie is validated, before antiforgery validation, so a POST with ANY X-CSRF-TOKEN value
        // is activity even though the endpoint then answers 400. This cannot extend a session for anyone but the holder of its cookie, and no cross-origin
        // header is allowed (the application configures no CORS), so another site cannot send it. A script of the page itself could, but it could equally
        // call the real activity endpoint with a valid token: the activity signal is a client claim and the server cannot prove a human made it.
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("bogus");
            using (var r = await ActivityAtAsync(t0 + 10 * Minute, jar, headers: new Dictionary<string, string> { ["X-CSRF-TOKEN"] = "not-a-token" }, csrf: false))
                Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal((t0 + 10 * Minute).UtcDateTime, await LastActivityAsync(userId));
            // Without a session cookie nothing is recorded or refused differently: a visitor is simply unauthorised.
            var visitor = NewJar();
            using var anonymous = await visitor.SendAsync(HttpMethod.Post, "/api/auth/session/activity", headers: new Dictionary<string, string> { ["X-CSRF-TOKEN"] = "not-a-token" }, csrf: false);
            Assert.Equal(HttpStatusCode.Unauthorized, anonymous.StatusCode);
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task Activity_is_stored_at_most_once_a_minute_and_batching_never_lengthens_the_timeout()
    {
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("batch");
            using (var r = await ActivityAtAsync(t0 + 59 * Second, jar)) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.Equal(t0.UtcDateTime, await LastActivityAsync(userId));                        // within the minute: not stored
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Idle, Copy(jar)));     // so it ends at most a minute early, never later
            using (var r = await ActivityAtAsync(t0 + Minute, jar)) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.Equal((t0 + Minute).UtcDateTime, await LastActivityAsync(userId));             // a minute later: stored
            Assert.Equal(HttpStatusCode.OK, await MeAtAsync(t0 + Minute + Idle - Ms, Copy(jar)));
            Assert.Equal(HttpStatusCode.Unauthorized, await MeAtAsync(t0 + Minute + Idle, Copy(jar)));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task Repeated_polling_with_or_without_the_background_header_never_keeps_a_session_from_going_idle()
    {
        var t0 = Freeze();
        try
        {
            var (marked, _) = await SignInAsync("poll-marked");
            var (unmarked, _) = await SignInAsync("poll-old-client");                             // an old cached script that does not send the header
            var simops = "/api/safety/simops/notices?history=true";
            DateTimeOffset? markedEnd = null, unmarkedEnd = null;
            for (var t = t0 + 30 * Second; t <= t0 + TimeSpan.FromHours(2); t += 30 * Second)
            {
                app.Clock.At = t;
                if (markedEnd is null) { using var r = await marked.SendAsync(HttpMethod.Get, simops, headers: Background); if (r.StatusCode == HttpStatusCode.Unauthorized) markedEnd = t; }
                if (unmarkedEnd is null) { using var r = await unmarked.SendAsync(HttpMethod.Get, simops); if (r.StatusCode == HttpStatusCode.Unauthorized) unmarkedEnd = t; }
                if (markedEnd is not null && unmarkedEnd is not null) break;
            }
            Assert.Equal(t0 + Idle, markedEnd);
            Assert.Equal(t0 + Idle, unmarkedEnd);
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task Concurrent_activity_is_stored_once_forward_only_and_never_reopens_a_logged_out_session()
    {
        var t0 = Freeze();
        try
        {
            var (jar, userId) = await SignInAsync("concurrent");
            app.Clock.At = t0 + 5 * Minute;
            var copies = Enumerable.Range(0, 10).Select(_ => Copy(jar)).ToList();
            foreach (var r in await Task.WhenAll(copies.Select(c => c.SendAsync(HttpMethod.Post, "/api/auth/session/activity"))))
                using (r) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            Assert.Equal((t0 + 5 * Minute).UtcDateTime, await LastActivityAsync(userId));
            // An older request finishing late cannot move the time back.
            using (var late = await ActivityAtAsync(t0 + 4 * Minute + 30 * Second, Copy(jar))) Assert.Equal(HttpStatusCode.OK, late.StatusCode);
            Assert.Equal((t0 + 5 * Minute).UtcDateTime, await LastActivityAsync(userId));
            // Activity sent at the same moment as logout: afterwards the session is revoked and every copy refused.
            app.Clock.At = t0 + 10 * Minute;
            var more = Enumerable.Range(0, 8).Select(_ => Copy(jar)).ToList();
            var activity = more.Select(c => c.SendAsync(HttpMethod.Post, "/api/auth/session/activity")).ToList();
            var logout = jar.SendAsync(HttpMethod.Post, "/api/auth/logout");
            foreach (var r in await Task.WhenAll(activity)) r.Dispose();
            using (var done = await logout) Assert.Equal(HttpStatusCode.NoContent, done.StatusCode);
            Assert.NotNull(Assert.Single(await SessionRows.ForAsync(app, userId)).RevokedAt);
            foreach (var c in more) Assert.Equal(HttpStatusCode.Unauthorized, await MeAsync(c));
        }
        finally { app.Clock.At = null; }
    }

    [Fact]
    public async Task The_session_endpoints_need_a_signed_in_session_and_the_antiforgery_token()
    {
        app.Clock.At = null; app.Clock.Offset = TimeSpan.Zero;
        var visitor = NewJar();
        using (var r = await visitor.SendAsync(HttpMethod.Get, "/api/auth/session")) Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        using (var r = await visitor.SendAsync(HttpMethod.Post, "/api/auth/session/activity")) Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.PlatformOwner })
        {
            var (jar, _) = await SignInAsync("ep", role: role);                                   // every signed-in account has its own session; no role is refused
            using (var r = await jar.SendAsync(HttpMethod.Get, "/api/auth/session")) Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            using (var r = await jar.SendAsync(HttpMethod.Post, "/api/auth/session/activity", csrf: false)) Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        }
    }
}

/// <summary>A disposable host whose schema the test changes, with the switch as given and no caching of the schema probe.</summary>
public sealed class SessionSchemaFixture(bool sessionsOn) : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Sessions:Enabled", sessionsOn ? "true" : "false");
        builder.UseSetting("Auth:Sessions:SchemaRecheckSeconds", "0");
    }
}

/// <summary>The previous schema (no <c>last_activity_at</c>), with the switch off and on, and the migration itself, each on its own disposable database.</summary>
[Collection("disposable-database")]
public sealed class SessionSchemaTests
{
    private const string Previous = "20261204162114_AddIsolationPlanRetentionGuard";

    private static async Task<bool> ColumnAsync(SafePermitDbContext db) =>
        await db.Database.SqlQueryRaw<int>("SELECT CASE WHEN COL_LENGTH('dbo.sessions','last_activity_at') IS NULL THEN 0 ELSE 1 END AS [Value]").SingleAsync() == 1;

    private static async Task<string> DeploymentCheckAsync(AppFixture fresh)
    {
        var output = new StringWriter();
        await DeploymentChecks.RunAsync(fresh.Services, fresh.Services.GetRequiredService<IConfiguration>(), "Development", ["--verify-deployment"], output);
        return output.ToString();
    }

    [Fact]
    public async Task Switch_off_on_the_previous_schema_keeps_todays_behaviour()
    {
        await using var fresh = new SessionSchemaFixture(sessionsOn: false); await fresh.InitializeAsync();
        try
        {
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.GetService<IMigrator>().MigrateAsync(Previous);                                // the schema of the existing installation (disposable database)
            Assert.False(await ColumnAsync(db));
            var user = await fresh.CreateUserAsync("old-off@sessions.test", RoleKeys.Worker);
            var client = fresh.NewClient();
            var login = await client.LoginAsync(user.Email!, rememberMe: true);
            Assert.Equal(HttpStatusCode.OK, login.StatusCode);
            Assert.Contains(login.Headers.GetValues("Set-Cookie"), c => c.StartsWith("safepermit.auth=") && c.Contains("expires=", StringComparison.OrdinalIgnoreCase));
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/auth/session")).StatusCode);   // the session endpoints do not exist while off
            Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/auth/logout")).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
            Assert.Equal(0, await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM dbo.sessions").SingleAsync());   // the sessions table is never touched
            var check = await DeploymentCheckAsync(fresh);
            Assert.Contains("[PASS] All required migrations are applied.", check);
            Assert.Contains("[WARN] Migration " + AddSessionLastActivity.Id + " is not applied.", check);
            Assert.DoesNotContain("migration(s) not applied", check);
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }

    [Fact]
    public async Task Switch_on_without_the_schema_fails_closed_and_recovers_once_the_migration_is_applied()
    {
        await using var fresh = new SessionSchemaFixture(sessionsOn: true); await fresh.InitializeAsync();
        try
        {
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            var user = await fresh.CreateUserAsync("old-on@sessions.test", RoleKeys.Worker);
            var signedIn = fresh.NewClient();
            Assert.Equal(HttpStatusCode.OK, (await signedIn.LoginAsync(user.Email!)).StatusCode);   // signed in while the schema was there
            await migrator.MigrateAsync(Previous);                                                  // now it is gone (disposable database)

            var me = await signedIn.GetAsync("/api/auth/me");
            Assert.Equal(HttpStatusCode.ServiceUnavailable, me.StatusCode);
            Assert.Equal("SESSIONS_UNAVAILABLE", await me.ErrorCodeAsync());
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await signedIn.GetAsync("/api/permits")).StatusCode);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await signedIn.GetAsync("/api/auth/workspace/worker")).StatusCode);
            // Measured for the review: a page navigation is guarded by the workspace page guard, which only knows "not signed in", so a browser is
            // sent to the sign-in page (never into the workspace: fail closed) without being told that sessions are unavailable. The sign-in API then answers
            // 503 SESSIONS_UNAVAILABLE, which the sign-in page shows as its generic error. The API result is clear; the browser wording is a known gap.
            var page = await signedIn.GetAsync("/worker/dashboard/");
            Assert.Equal(HttpStatusCode.Redirect, page.StatusCode);
            Assert.StartsWith("/auth/login/", page.Headers.Location!.OriginalString);
            var fresher = fresh.NewClient();
            var login = await fresher.LoginAsync(user.Email!);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, login.StatusCode);
            Assert.Equal("SESSIONS_UNAVAILABLE", await login.ErrorCodeAsync());
            Assert.Equal(HttpStatusCode.ServiceUnavailable, (await fresher.LoginAsync(user.Email!, password: "Wrong-Pass-0000")).StatusCode);
            Assert.Equal(0, await db.Users.AsNoTracking().Where(u => u.Id == user.Id).Select(u => u.AccessFailedCount).SingleAsync());   // refused before the password check
            Assert.Contains("[FAIL] 1 migration(s) not applied: " + AddSessionLastActivity.Id, await DeploymentCheckAsync(fresh));

            await migrator.MigrateAsync();                                                          // the operator applies it (disposable database)
            Assert.Equal(HttpStatusCode.OK, (await signedIn.GetAsync("/api/auth/me")).StatusCode); // the kept cookie is checked normally again
            Assert.Equal(HttpStatusCode.OK, (await fresh.NewClient().LoginAsync(user.Email!)).StatusCode);
            Assert.Contains("[PASS] All migrations are applied.", await DeploymentCheckAsync(fresh));
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }

    [Fact]
    public async Task The_migration_only_adds_a_nullable_column_and_its_rollback_keeps_every_row()
    {
        await using var fresh = new SessionSchemaFixture(sessionsOn: false); await fresh.InitializeAsync();
        try
        {
            using var scope = fresh.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var migrator = db.GetService<IMigrator>();
            var up = migrator.GenerateScript(Previous, AddSessionLastActivity.Id);
            Assert.Contains("ALTER TABLE [sessions] ADD [last_activity_at] datetime2(3) NULL;", up);
            foreach (var word in new[] { "DROP", "DELETE", "UPDATE ", "ALTER COLUMN", "CREATE TRIGGER" }) Assert.DoesNotContain(word, up);
            Assert.True(await ColumnAsync(db));

            var user = await fresh.CreateUserAsync("migration@sessions.test", RoleKeys.Worker);
            const string Id = "00000000-0000-0000-0000-00000000abcd";
            await db.Database.ExecuteSqlInterpolatedAsync($"INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_activity_at) VALUES ({Id}, {user.Id}, {new string('a', 64)}, {DateTime.UtcNow}, {DateTime.UtcNow.AddHours(12)}, {DateTime.UtcNow})");
            await migrator.MigrateAsync(Previous);                                                  // rollback on this disposable database
            Assert.False(await ColumnAsync(db));
            Assert.Equal(1, await db.Database.SqlQueryRaw<int>($"SELECT COUNT(*) AS [Value] FROM dbo.sessions WHERE id = '{Id}' AND token_hash = '{new string('a', 64)}'").SingleAsync());
            await migrator.MigrateAsync();
            Assert.True(await ColumnAsync(db));
            Assert.Equal(1, await db.Database.SqlQueryRaw<int>($"SELECT COUNT(*) AS [Value] FROM dbo.sessions WHERE id = '{Id}' AND last_activity_at IS NULL").SingleAsync());   // existing rows get NULL (created_at counts)
        }
        finally { await ((IAsyncLifetime)fresh).DisposeAsync(); }
    }
}
