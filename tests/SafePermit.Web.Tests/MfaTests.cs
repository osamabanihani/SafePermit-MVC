using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using System.Collections.Concurrent;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security.Mfa;

namespace SafePermit.Web.Tests;

/// <summary>RFC 6238 appendix B vectors (SHA-1, 8 digits) and the 6-digit truncation the authenticator apps show.</summary>
public sealed class TotpTests
{
    private static readonly byte[] Rfc = Encoding.ASCII.GetBytes("12345678901234567890");

    [Theory]
    [InlineData(59L, "94287082")]
    [InlineData(1111111109L, "07081804")]
    [InlineData(1111111111L, "14050471")]
    [InlineData(1234567890L, "89005924")]
    [InlineData(2000000000L, "69279037")]
    [InlineData(20000000000L, "65353130")]
    public void Matches_the_rfc_6238_vectors(long unixSeconds, string expected)
    {
        var step = Totp.StepAt(DateTimeOffset.FromUnixTimeSeconds(unixSeconds));
        Assert.Equal(expected, Totp.Code(Rfc, step, 8));
        Assert.Equal(expected[2..], Totp.Code(Rfc, step));
    }

    [Fact]
    public void Accepts_only_the_adjacent_steps_and_well_formed_codes()
    {
        var now = DateTimeOffset.FromUnixTimeSeconds(1111111109);
        var step = Totp.StepAt(now);
        Assert.Equal(step, Totp.Match(Rfc, "081 804", now));
        Assert.Equal(step - 1, Totp.Match(Rfc, Totp.Code(Rfc, step - 1), now));
        Assert.Equal(step + 1, Totp.Match(Rfc, Totp.Code(Rfc, step + 1), now));
        Assert.Null(Totp.Match(Rfc, Totp.Code(Rfc, step + 2), now));
        Assert.Null(Totp.Match(Rfc, Totp.Code(Rfc, step - 2), now));
        foreach (var bad in new[] { null, "", "12345", "1234567", "12a456", "١٢٣٤٥٦" }) Assert.Null(Totp.Match(Rfc, bad, now));
    }

    [Fact]
    public void Base32_round_trips_without_padding()
    {
        var bytes = Enumerable.Range(0, 20).Select(i => (byte)(i * 13)).ToArray();
        var text = Base32.Encode(bytes);
        Assert.DoesNotContain('=', text);
        Assert.Equal(bytes, Base32.Decode(text.ToLowerInvariant()));
        Assert.Throws<FormatException>(() => Base32.Decode("ABC1"));
    }
}

/// <summary>The default installation: the switch is off, so sign-in and every existing flow are unchanged and the MFA endpoints do not exist.</summary>
[Collection("app")]
public sealed class MfaSwitchedOffTests(AppFixture app)
{
    [Fact]
    public async Task With_the_switch_off_an_admin_signs_in_directly_and_the_mfa_endpoints_answer_404()
    {
        var admin = await app.CreateUserAsync($"mfa-off-{Guid.NewGuid():N}@example.test", RoleKeys.Admin);
        using var client = app.NewClient();
        var login = await client.LoginAsync(admin.Email!);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.Contains(login.Headers.GetValues("Set-Cookie"), c => c.StartsWith("safepermit.auth="));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/auth/mfa")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = "123456" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/auth/mfa/setup/start")).StatusCode);
    }
}

/// <summary>Its own throwaway database with <c>Auth:Mfa:Enabled=true</c>; everything else as the shared fixture.</summary>
public sealed class MfaFixture : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Mfa:Enabled", "true");
        builder.UseSetting("Auth:MfaRateLimitPerMinute", "100000"); // measured by MfaRateLimitTests with its own host
        builder.ConfigureTestServices(services => services.ConfigureDbContext<SafePermitDbContext>(o => o.AddInterceptors(new AuditFailureInjector())));
    }
}

/// <summary>
/// Fails a save that would write the named audit action for the named account, the way a lost connection or a full log would, so a test can
/// prove that the security change and its audit record are kept or lost together. Only accounts a test arms are affected.
/// </summary>
public sealed class AuditFailureInjector : SaveChangesInterceptor
{
    public static readonly ConcurrentDictionary<string, string> Armed = new(); // userId -> audit action

    private static void Check(DbContext? context)
    {
        if (context is null) return;
        foreach (var row in context.ChangeTracker.Entries<AuditLog>().Where(e => e.State == EntityState.Added).Select(e => e.Entity))
            if (row.ActorUserId is { } id && Armed.TryGetValue(id, out var action) && action == row.Action)
                throw new DbUpdateException("Injected audit write failure for " + action);
    }

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Check(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Check(eventData.Context);
        return ValueTask.FromResult(result);
    }
}

/// <summary>The per-address limiter on the second-factor steps, with a limit low enough to reach.</summary>
public sealed class MfaRateLimitFixture : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Mfa:Enabled", "true");
        builder.UseSetting("Auth:MfaRateLimitPerMinute", "3");
    }
}

[Collection("disposable-database")]
public sealed class MfaRateLimitTests(MfaRateLimitFixture app) : IClassFixture<MfaRateLimitFixture>
{
    [Fact]
    public async Task The_second_factor_steps_are_limited_per_address_and_the_password_step_is_not_counted_with_them()
    {
        using var client = app.NewClient();
        // A fixed one-minute window: 7 requests cross at most one window edge, so at most 6 can pass and at least one must be refused.
        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 7; i++) statuses.Add((await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = "123456" })).StatusCode);
        Assert.Contains(HttpStatusCode.TooManyRequests, statuses);
        Assert.True(statuses.Count(s => s != HttpStatusCode.TooManyRequests) <= 6, string.Join(",", statuses.Select(s => (int)s)));
        Assert.All(statuses, s => Assert.True(s is HttpStatusCode.TooManyRequests or HttpStatusCode.Unauthorized, ((int)s).ToString()));
        // The setup steps share the same limit, and the password step has its own.
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = "123456" })).StatusCode);
        var worker = await app.CreateUserAsync($"mfa-limit-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(worker.Email!)).StatusCode);
    }

    [Fact]
    public async Task The_signed_in_factor_changes_share_the_same_limit()
    {
        var worker = await app.CreateUserAsync($"mfa-limit-in-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        using var client = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(worker.Email!)).StatusCode);
        // Not enrolled: the action answers 409 without reading the password, so only the limiter can refuse.
        var statuses = new List<HttpStatusCode>();
        for (var i = 0; i < 7; i++) statuses.Add((await client.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = "x" })).StatusCode);
        Assert.Contains(HttpStatusCode.TooManyRequests, statuses);
        Assert.True(statuses.Count(s => s != HttpStatusCode.TooManyRequests) <= 6, string.Join(",", statuses.Select(s => (int)s)));
        Assert.All(statuses, s => Assert.True(s is HttpStatusCode.TooManyRequests or HttpStatusCode.Conflict, ((int)s).ToString()));
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = "x" })).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await client.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = "123456" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/mfa")).StatusCode); // reading the state is not limited
    }
}

[Collection("disposable-database")]
public sealed class MfaTests(MfaFixture app) : IClassFixture<MfaFixture>
{
    private static readonly string[] ProtectedRoutes = ["/api/auth/me", "/api/auth/mfa", "/api/permits", "/api/admin/users", "/api/billing", "/api/owner/commercial-snapshot", "/api/auth/workspace/admin"];

    private static string Email(string tag) => $"mfa-{tag}-{Guid.NewGuid():N}@example.test";

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    private static IEnumerable<string> Cookies(HttpResponseMessage response) =>
        response.Headers.TryGetValues("Set-Cookie", out var values) ? values : [];

    private static bool Sets(HttpResponseMessage response, string name) =>
        Cookies(response).Any(c => c.StartsWith(name + "=") && !c.Contains("expires=Thu, 01 Jan 1970", StringComparison.OrdinalIgnoreCase));

    private static async Task<string> PasswordStepAsync(HttpClient client, string email, bool rememberMe = false)
    {
        var login = await client.LoginAsync(email, rememberMe: rememberMe);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.True(Sets(login, "safepermit.mfa"));
        Assert.False(Sets(login, "safepermit.auth"));
        Assert.False(Sets(login, "safepermit_identity"));
        Assert.Equal("no-store", login.Headers.CacheControl?.ToString());
        return (await JsonAsync(login)).GetProperty("mfa").GetString()!;
    }

    private sealed record Enrolled(byte[] Key, long Step, string[] RecoveryCodes, string AuthCookie);

    /// <summary>Signs a required account in for the first time, enrolling the authenticator on the way. Leaves the client fully signed in.</summary>
    private static async Task<Enrolled> EnrolAtSignInAsync(HttpClient client, string email, bool rememberMe = false)
    {
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, email, rememberMe));
        var start = await client.PostJsonAsync("/api/auth/mfa/setup/start");
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        Assert.Equal("no-store", start.Headers.CacheControl?.ToString());
        var enrollment = await JsonAsync(start);
        var key = Base32.Decode(enrollment.GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        Assert.Equal(20, key.Length);
        var uri = enrollment.GetProperty("authenticatorUri").GetString()!;
        Assert.StartsWith("otpauth://totp/SafePermit%3A", uri); // "issuer:account", colon URL-encoded as the key URI format allows
        Assert.Contains("issuer=SafePermit", uri);
        Assert.Contains("secret=" + Base32.Encode(key), uri);
        var qr = enrollment.GetProperty("qrSvg").GetString()!;
        Assert.StartsWith("<svg", qr.TrimStart());
        Assert.DoesNotContain("<script", qr, StringComparison.OrdinalIgnoreCase);
        var step = Totp.StepAt(DateTimeOffset.UtcNow);
        var confirm = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(key, step) });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
        Assert.True(Sets(confirm, "safepermit.auth"));
        var codes = (await JsonAsync(confirm)).GetProperty("recoveryCodes").EnumerateArray().Select(c => c.GetString()!).ToArray();
        var auth = Cookies(confirm).First(c => c.StartsWith("safepermit.auth=")).Split(';')[0]["safepermit.auth=".Length..];
        return new Enrolled(key, step, codes, auth);
    }

    private async Task<string> CountAuditAsync(string userId, string action)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        return (await db.AuditLogs.CountAsync(a => a.ActorUserId == userId && a.Action == action)).ToString();
    }

    [Fact]
    public async Task A_correct_password_alone_gives_a_required_account_no_session_and_no_api_access()
    {
        foreach (var role in new[] { RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner })
        {
            var user = await app.CreateUserAsync(Email("partial"), role);
            using var client = app.NewClient();
            Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, user.Email!));
            foreach (var route in ProtectedRoutes)
            {
                var response = await client.GetAsync(route);
                Assert.True(response.StatusCode == HttpStatusCode.Unauthorized, $"{role} {route} answered {(int)response.StatusCode}");
            }
            // The partial cookie is accepted only by the enrolment step that matches it, and grants nothing unsafe either.
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = "000000" })).StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Other-Pass-9876" })).StatusCode);
            using var scope = app.Services.CreateScope();
            var stored = await scope.ServiceProvider.GetRequiredService<UserManager<User>>().FindByIdAsync(user.Id);
            Assert.Null(stored!.LastLoginAt); // not a sign-in yet
        }
    }

    [Fact]
    public async Task A_visitor_and_a_worker_cannot_use_the_mfa_steps_and_a_worker_without_the_factor_signs_in_as_before()
    {
        using var visitor = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync("/api/auth/mfa/challenge", new { code = "123456" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync("/api/auth/mfa/setup/start")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = "123456" })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync("/api/auth/mfa")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = "x" })).StatusCode);

        var worker = await app.CreateUserAsync(Email("worker"), RoleKeys.Worker);
        using var client = app.NewClient();
        var login = await client.LoginAsync(worker.Email!);
        Assert.Equal(HttpStatusCode.OK, login.StatusCode);
        Assert.True(Sets(login, "safepermit.auth"));
        Assert.False(Sets(login, "safepermit.mfa"));
        // A worker has no partial sign-in, so the sign-in steps refuse it even while it holds a full session.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/setup/start")).StatusCode);
        var status = await JsonAsync(await client.GetAsync("/api/auth/mfa"));
        Assert.False(status.GetProperty("enrolled").GetBoolean());
        Assert.False(status.GetProperty("required").GetBoolean());
    }

    [Fact]
    public async Task Enrolment_needs_a_code_from_the_new_secret_and_issues_ten_single_display_recovery_codes()
    {
        var admin = await app.CreateUserAsync(Email("enrol"), RoleKeys.Admin);
        using var client = app.NewClient();
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        var key = Base32.Decode((await JsonAsync(await client.PostJsonAsync("/api/auth/mfa/setup/start"))).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var otherKey = new byte[20];
        var wrong = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(otherKey, Totp.StepAt(DateTimeOffset.UtcNow)) });
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);
        Assert.Equal("MFA_CODE_INVALID", await wrong.ErrorCodeAsync());
        Assert.False(Sets(wrong, "safepermit.auth"));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);

        var step = Totp.StepAt(DateTimeOffset.UtcNow);
        var confirm = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(key, step) });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
        Assert.Equal("no-store", confirm.Headers.CacheControl?.ToString());
        Assert.False(Sets(confirm, "safepermit.mfa"));
        var body = await JsonAsync(confirm);
        var codes = body.GetProperty("recoveryCodes").EnumerateArray().Select(c => c.GetString()!).ToArray();
        Assert.Equal(10, codes.Length);
        Assert.Equal(10, codes.Distinct().Count());
        Assert.All(codes, c => Assert.Matches("^[a-z2-9]{4}(-[a-z2-9]{4}){3}$", c)); // 16 symbols of 32: 80 bits
        Assert.Equal(admin.Id, body.GetProperty("me").GetProperty("id").GetString());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/workspace/admin")).StatusCode);

        var status = await JsonAsync(await client.GetAsync("/api/auth/mfa"));
        Assert.True(status.GetProperty("enrolled").GetBoolean());
        Assert.Equal(10, status.GetProperty("recoveryCodesLeft").GetInt32());
        Assert.Equal("1", await CountAuditAsync(admin.Id, "MFA_ENROLLED"));

        // Stored secrets are protected and recovery codes are stored only as hashes.
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var rows = await db.AspNetUserTokens.AsNoTracking().Where(t => t.UserId == admin.Id).ToListAsync();
        var plainKey = Base32.Encode(key);
        Assert.DoesNotContain(rows, r => (r.Value ?? "").Contains(plainKey, StringComparison.OrdinalIgnoreCase) || codes.Any(c => (r.Name + r.Value).Contains(c.Replace("-", ""))));
        Assert.DoesNotContain(rows, r => r.Name == "PendingKey");

        // The enrolment code cannot be used again to sign in.
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        var reuse = await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(key, step) });
        Assert.Equal(HttpStatusCode.Unauthorized, reuse.StatusCode);
        Assert.Equal("MFA_CODE_INVALID", await reuse.ErrorCodeAsync());
    }

    [Fact]
    public async Task A_code_signs_in_once_and_a_replay_of_the_same_code_is_refused()
    {
        var admin = await app.CreateUserAsync(Email("replay"), RoleKeys.SystemAdmin);
        using var first = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(first, admin.Email!);
        await first.PostJsonAsync("/api/auth/logout");

        var next = Totp.Code(enrolled.Key, enrolled.Step + 1);
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(first, admin.Email!));
        var ok = await first.PostJsonAsync("/api/auth/mfa/challenge", new { code = next });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.True(Sets(ok, "safepermit.auth"));
        Assert.False(Sets(ok, "safepermit.mfa"));
        Assert.Equal(admin.Id, (await JsonAsync(ok)).GetProperty("id").GetString());
        Assert.Equal(HttpStatusCode.OK, (await first.GetAsync("/api/auth/me")).StatusCode);

        // An observer who captured the code and the password tries it from another browser within the same 30 seconds.
        using var attacker = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(attacker, admin.Email!));
        var replay = await attacker.PostJsonAsync("/api/auth/mfa/challenge", new { code = next });
        Assert.Equal(HttpStatusCode.Unauthorized, replay.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await attacker.GetAsync("/api/auth/me")).StatusCode);
        // The partial cookie is not consumed by a wrong code, but it alone never reaches the API.
        Assert.Equal(HttpStatusCode.Unauthorized, (await attacker.GetAsync("/api/permits")).StatusCode);
    }

    [Fact]
    public async Task One_authenticator_code_sent_from_several_browsers_at_once_signs_in_exactly_one()
    {
        var admin = await app.CreateUserAsync(Email("parallel-code"), RoleKeys.Admin);
        using var setup = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(setup, admin.Email!);
        await setup.PostJsonAsync("/api/auth/logout");
        var clients = Enumerable.Range(0, 4).Select(_ => app.NewClient()).ToList();
        try
        {
            foreach (var c in clients) Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(c, admin.Email!));
            var code = Totp.Code(enrolled.Key, enrolled.Step + 1);
            var results = await Task.WhenAll(clients.Select(c => c.PostJsonAsync("/api/auth/mfa/challenge", new { code })));
            var seen = string.Join(", ", results.Select(r => (int)r.StatusCode));
            Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.OK) == 1, "statuses: " + seen);
            Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.Unauthorized) == 3, "statuses: " + seen);
            var signedIn = 0;
            foreach (var c in clients) if ((await c.GetAsync("/api/auth/me")).StatusCode == HttpStatusCode.OK) signedIn++;
            Assert.Equal(1, signedIn);
        }
        finally { foreach (var c in clients) c.Dispose(); }
    }

    [Fact]
    public async Task Wrong_codes_count_towards_the_account_lockout()
    {
        var admin = await app.CreateUserAsync(Email("lockout"), RoleKeys.Admin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        var wrong = Totp.Code(enrolled.Key, enrolled.Step + 1) == "000000" ? "111111" : "000000";
        for (var i = 1; i <= 4; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = wrong })).StatusCode);
        var locked = await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = wrong });
        Assert.Equal((HttpStatusCode)423, locked.StatusCode);
        Assert.Equal("ACCOUNT_LOCKED", await locked.ErrorCodeAsync());
        // Locked: the right code no longer helps, and the password step refuses too.
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(enrolled.Key, enrolled.Step + 1) })).StatusCode);
        using var again = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await again.LoginAsync(admin.Email!)).StatusCode);
        Assert.Equal("5", await CountAuditAsync(admin.Id, "MFA_CHALLENGE_FAILED"));
    }

    [Fact]
    public async Task Wrong_codes_sent_in_parallel_are_all_counted_and_lock_the_account()
    {
        var admin = await app.CreateUserAsync(Email("parallel-lockout"), RoleKeys.Admin);
        using var setup = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(setup, admin.Email!);
        await setup.PostJsonAsync("/api/auth/logout");
        var clients = Enumerable.Range(0, 5).Select(_ => app.NewClient()).ToList();
        try
        {
            foreach (var c in clients) Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(c, admin.Email!));
            var wrong = Totp.Code(enrolled.Key, enrolled.Step + 1) == "000000" ? "111111" : "000000";
            await Task.WhenAll(clients.Select(c => c.PostJsonAsync("/api/auth/mfa/challenge", new { code = wrong })));
            using var scope = app.Services.CreateScope();
            var stored = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Users.AsNoTracking().SingleAsync(u => u.Id == admin.Id);
            Assert.True(stored.LockoutEnd > DateTimeOffset.UtcNow, $"not locked; failed count {stored.AccessFailedCount}");
            Assert.Equal("5", await CountAuditAsync(admin.Id, "MFA_CHALLENGE_FAILED"));
        }
        finally { foreach (var c in clients) c.Dispose(); }
    }

    [Fact]
    public async Task A_recovery_code_works_once_even_when_two_browsers_send_it_at_the_same_time()
    {
        var owner = await app.CreateUserAsync(Email("recovery"), RoleKeys.PlatformOwner);
        using var setup = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(setup, owner.Email!);
        await setup.PostJsonAsync("/api/auth/logout");

        using var a = app.NewClient();
        using var b = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(a, owner.Email!));
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(b, owner.Email!));
        var code = enrolled.RecoveryCodes[3].ToUpperInvariant(); // case and the hyphen do not matter
        var results = await Task.WhenAll(
            a.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = code }),
            b.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = code }));
        var seen = string.Join(", ", results.Select(r => (int)r.StatusCode));
        Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.OK) == 1, "statuses: " + seen);
        Assert.True(results.Count(r => r.StatusCode == HttpStatusCode.Unauthorized) == 1, "statuses: " + seen);

        using var c = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(c, owner.Email!));
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = code })).StatusCode);
        var other = await c.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[0] });
        Assert.Equal(HttpStatusCode.OK, other.StatusCode);
        Assert.Equal(8, (await JsonAsync(await c.GetAsync("/api/auth/mfa"))).GetProperty("recoveryCodesLeft").GetInt32());
        Assert.Equal("2", await CountAuditAsync(owner.Id, "MFA_RECOVERY_CODE_USED"));
    }

    [Fact]
    public async Task Remember_me_and_the_first_login_password_change_survive_the_second_factor()
    {
        var admin = await app.CreateUserAsync(Email("remember"), RoleKeys.Admin, mustChangePassword: true);
        using var client = app.NewClient();
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, admin.Email!, rememberMe: true));
        var start = await JsonAsync(await client.PostJsonAsync("/api/auth/mfa/setup/start"));
        var key = Base32.Decode(start.GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var confirm = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(key, Totp.StepAt(DateTimeOffset.UtcNow)) });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
        var session = Cookies(confirm).Single(c => c.StartsWith("safepermit.auth="));
        Assert.Contains("expires=", session, StringComparison.OrdinalIgnoreCase); // persistent, as asked at the password step
        Assert.True((await JsonAsync(confirm)).GetProperty("me").GetProperty("mustChangePassword").GetBoolean());
        var workspace = await client.GetAsync("/api/auth/workspace/admin");
        Assert.Equal(HttpStatusCode.Forbidden, workspace.StatusCode);
        Assert.Equal("PASSWORD_CHANGE_REQUIRED", await workspace.ErrorCodeAsync());

        var plain = await app.CreateUserAsync(Email("session-cookie"), RoleKeys.Admin);
        using var other = app.NewClient();
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(other, plain.Email!));
        var otherKey = Base32.Decode((await JsonAsync(await other.PostJsonAsync("/api/auth/mfa/setup/start"))).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var plainConfirm = await other.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(otherKey, Totp.StepAt(DateTimeOffset.UtcNow)) });
        Assert.DoesNotContain("expires=", Cookies(plainConfirm).Single(c => c.StartsWith("safepermit.auth=")), StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task A_password_reset_or_disabled_account_ends_the_partial_sign_in_and_a_reset_does_not_remove_the_factor()
    {
        var admin = await app.CreateUserAsync(Email("reset"), RoleKeys.Admin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));

        // A password reset elsewhere (same path as the recovery link: new hash and stamp) between the two steps.
        const string newPassword = "Reset-Pass-5678";
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var user = (await users.FindByIdAsync(admin.Id))!;
            Assert.True((await users.ResetPasswordAsync(user, await users.GeneratePasswordResetTokenAsync(user), newPassword)).Succeeded);
        }
        var stale = await client.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.Unauthorized, stale.StatusCode);
        Assert.Equal("MFA_SIGN_IN_EXPIRED", await stale.ErrorCodeAsync());

        // The new password still leads to the second factor, not to a session.
        using var fresh = app.NewClient();
        var login = await fresh.LoginAsync(admin.Email!, newPassword);
        Assert.Equal("CODE_REQUIRED", (await JsonAsync(login)).GetProperty("mfa").GetString());
        Assert.False(Sets(login, "safepermit.auth"));

        // Disabling the account ends a waiting partial sign-in too.
        await app.SetStatusAsync(admin.Id, "SUSPENDED");
        var disabled = await fresh.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.Unauthorized, disabled.StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await fresh.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task Replacing_the_factor_needs_the_password_and_current_code_and_ends_other_sessions()
    {
        var admin = await app.CreateUserAsync(Email("replace"), RoleKeys.Admin);
        using var laptop = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(laptop, admin.Email!);
        using var phone = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(phone, admin.Email!));
        Assert.Equal(HttpStatusCode.OK, (await phone.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[0] })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await phone.GetAsync("/api/auth/me")).StatusCode);

        // A session alone is not enough: wrong password, then right password without the current code.
        var noPassword = await laptop.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = "Wrong-Pass-0000", code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.BadRequest, noPassword.StatusCode);
        Assert.Equal("CURRENT_PASSWORD_INCORRECT", await noPassword.ErrorCodeAsync());
        var noCode = await laptop.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword });
        Assert.Equal(HttpStatusCode.Unauthorized, noCode.StatusCode);
        Assert.Equal("MFA_CODE_INVALID", await noCode.ErrorCodeAsync());

        var start = await laptop.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var newKey = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        Assert.NotEqual(enrolled.Key, newKey);
        // Until confirmed, the old factor stays in force.
        var status = await JsonAsync(await laptop.GetAsync("/api/auth/mfa"));
        Assert.True(status.GetProperty("enrolled").GetBoolean());
        var confirm = await laptop.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = Totp.Code(newKey, Totp.StepAt(DateTimeOffset.UtcNow)) });
        Assert.Equal(HttpStatusCode.OK, confirm.StatusCode);
        var newCodes = (await JsonAsync(confirm)).GetProperty("recoveryCodes").EnumerateArray().Select(c => c.GetString()!).ToArray();
        Assert.Equal(10, newCodes.Length);
        Assert.Empty(newCodes.Intersect(enrolled.RecoveryCodes));
        Assert.Equal("1", await CountAuditAsync(admin.Id, "MFA_FACTOR_REPLACED"));

        Assert.Equal(HttpStatusCode.OK, (await laptop.GetAsync("/api/auth/me")).StatusCode); // this session was re-issued
        Assert.Equal(HttpStatusCode.Unauthorized, (await phone.GetAsync("/api/auth/me")).StatusCode); // the other one ended
        // A copy of this session's cookie from before the replacement is refused (measured for the session design, step 1).
        using var replay = app.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = false });
        var stale = new HttpRequestMessage(HttpMethod.Get, "/api/auth/me");
        stale.Headers.Add("Cookie", "safepermit.auth=" + enrolled.AuthCookie);
        Assert.Equal(HttpStatusCode.Unauthorized, (await replay.SendAsync(stale)).StatusCode);

        // Old recovery codes are gone with the old factor.
        using var later = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(later, admin.Email!));
        Assert.Equal(HttpStatusCode.Unauthorized, (await later.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[5] })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await later.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = newCodes[5] })).StatusCode);
    }

    [Fact]
    public async Task New_recovery_codes_need_reauthentication_and_replace_all_old_ones()
    {
        var admin = await app.CreateUserAsync(Email("regen"), RoleKeys.SystemAdmin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = "Wrong-Pass-0000", code = Totp.Code(enrolled.Key, enrolled.Step + 1) })).StatusCode);
        var regen = await client.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.OK, regen.StatusCode);
        Assert.Equal("no-store", regen.Headers.CacheControl?.ToString());
        var codes = (await JsonAsync(regen)).GetProperty("recoveryCodes").EnumerateArray().Select(c => c.GetString()!).ToArray();
        Assert.Equal(10, codes.Length);
        Assert.Empty(codes.Intersect(enrolled.RecoveryCodes));
        Assert.Equal("1", await CountAuditAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED"));

        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[1] })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = codes[1] })).StatusCode);
    }

    private async Task<(string Stamp, bool TwoFactor, string? Key, string[] RecoveryRows, string? Pending, int Audits)> SnapshotAsync(string userId, string action)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(u => u.Id == userId);
        var tokens = await db.AspNetUserTokens.AsNoTracking().Where(t => t.UserId == userId && t.LoginProvider == MfaService.Provider).ToListAsync();
        return (user.SecurityStamp!, user.TwoFactorEnabled, tokens.SingleOrDefault(t => t.Name == "Key")?.Value,
            tokens.Where(t => t.Name.StartsWith("RC:")).Select(t => t.Name).Order().ToArray(), tokens.SingleOrDefault(t => t.Name == "PendingKey")?.Value,
            await db.AuditLogs.CountAsync(a => a.ActorUserId == userId && a.Action == action));
    }

    [Fact]
    public async Task If_the_enrolment_audit_cannot_be_written_the_enrolment_is_not_kept_and_can_be_repeated()
    {
        var admin = await app.CreateUserAsync(Email("audit-enrol"), RoleKeys.Admin);
        using var client = app.NewClient();
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        var key = Base32.Decode((await JsonAsync(await client.PostJsonAsync("/api/auth/mfa/setup/start"))).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var before = await SnapshotAsync(admin.Id, "MFA_ENROLLED");
        var code = Totp.Code(key, Totp.StepAt(DateTimeOffset.UtcNow));
        AuditFailureInjector.Armed[admin.Id] = "MFA_ENROLLED";
        try
        {
            var failed = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code });
            Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            Assert.Equal("MFA_CHANGE_UNCONFIRMED", await failed.ErrorCodeAsync());
            Assert.False(Sets(failed, "safepermit.auth"));
            var body = await failed.Content.ReadAsStringAsync();
            Assert.DoesNotContain(code, body);
            Assert.DoesNotContain("Injected", body);
        }
        finally { AuditFailureInjector.Armed.TryRemove(admin.Id, out _); }
        var after = await SnapshotAsync(admin.Id, "MFA_ENROLLED");
        Assert.Equal(before.Stamp, after.Stamp);
        Assert.False(after.TwoFactor);
        Assert.Null(after.Key);
        Assert.Empty(after.RecoveryRows);
        Assert.Equal(before.Pending, after.Pending); // the claim was rolled back too
        Assert.Equal(0, after.Audits);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
        // Nothing was kept, so the same partial sign-in and even the same code complete it now.
        var retry = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code });
        Assert.Equal(HttpStatusCode.OK, retry.StatusCode);
        Assert.Equal(1, (await SnapshotAsync(admin.Id, "MFA_ENROLLED")).Audits);
    }

    [Fact]
    public async Task If_the_replacement_audit_cannot_be_written_the_old_factor_codes_and_session_stay()
    {
        var admin = await app.CreateUserAsync(Email("audit-replace"), RoleKeys.Admin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        var start = await client.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        var newKey = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var before = await SnapshotAsync(admin.Id, "MFA_FACTOR_REPLACED");
        AuditFailureInjector.Armed[admin.Id] = "MFA_FACTOR_REPLACED";
        try
        {
            var failed = await client.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = Totp.Code(newKey, Totp.StepAt(DateTimeOffset.UtcNow)) });
            Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            Assert.Equal("MFA_CHANGE_UNCONFIRMED", await failed.ErrorCodeAsync());
        }
        finally { AuditFailureInjector.Armed.TryRemove(admin.Id, out _); }
        var after = await SnapshotAsync(admin.Id, "MFA_FACTOR_REPLACED");
        Assert.Equal(before.Stamp, after.Stamp);
        Assert.Equal(before.Key, after.Key);
        Assert.Equal(before.RecoveryRows, after.RecoveryRows);
        Assert.Equal(0, after.Audits);
        // The signal the UI uses instead of repeating the change: an unsaved change leaves the session working.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);
        using var other = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(other, admin.Email!));
        Assert.Equal(HttpStatusCode.OK, (await other.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[2] })).StatusCode);
    }

    [Fact]
    public async Task If_the_regeneration_audit_cannot_be_written_the_old_recovery_codes_stay_valid()
    {
        var admin = await app.CreateUserAsync(Email("audit-regen"), RoleKeys.SystemAdmin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        var before = await SnapshotAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED");
        AuditFailureInjector.Armed[admin.Id] = "MFA_RECOVERY_CODES_REPLACED";
        try
        {
            var failed = await client.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
            Assert.Equal(HttpStatusCode.InternalServerError, failed.StatusCode);
            Assert.Equal("MFA_CHANGE_UNCONFIRMED", await failed.ErrorCodeAsync());
            Assert.DoesNotContain("recoveryCodes", await failed.Content.ReadAsStringAsync());
        }
        finally { AuditFailureInjector.Armed.TryRemove(admin.Id, out _); }
        var after = await SnapshotAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED");
        Assert.Equal(before.RecoveryRows, after.RecoveryRows);
        Assert.Equal(0, after.Audits);
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[7] })).StatusCode);
    }

    [Fact]
    public async Task Two_setup_starts_at_once_both_answer_and_only_the_secret_that_was_kept_can_be_confirmed()
    {
        var admin = await app.CreateUserAsync(Email("double-start"), RoleKeys.Admin);
        using var client = app.NewClient();
        Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        var starts = await Task.WhenAll(client.PostJsonAsync("/api/auth/mfa/setup/start"), client.PostJsonAsync("/api/auth/mfa/setup/start"));
        Assert.All(starts, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var keys = new List<byte[]>();
        foreach (var r in starts) keys.Add(Base32.Decode((await JsonAsync(r)).GetProperty("sharedKey").GetString()!.Replace(" ", "")));
        Assert.NotEqual(keys[0], keys[1]);
        var step = Totp.StepAt(DateTimeOffset.UtcNow);
        var first = await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(keys[0], step) });
        var outcomes = new List<HttpStatusCode> { first.StatusCode };
        if (first.StatusCode != HttpStatusCode.OK)
            outcomes.Add((await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(keys[1], step) })).StatusCode);
        Assert.Equal(1, outcomes.Count(s => s == HttpStatusCode.OK));
        Assert.Equal(1, (await SnapshotAsync(admin.Id, "MFA_ENROLLED")).Audits);
    }

    [Fact]
    public async Task A_confirmation_racing_a_new_start_installs_only_the_secret_it_validated()
    {
        for (var round = 0; round < 6; round++)
        {
            var admin = await app.CreateUserAsync(Email($"race-{round}"), RoleKeys.Admin);
            using var client = app.NewClient();
            Assert.Equal("SETUP_REQUIRED", await PasswordStepAsync(client, admin.Email!));
            var keyA = Base32.Decode((await JsonAsync(await client.PostJsonAsync("/api/auth/mfa/setup/start"))).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
            var step = Totp.StepAt(DateTimeOffset.UtcNow);
            var confirmTask = client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(keyA, step) });
            var startTask = client.PostJsonAsync("/api/auth/mfa/setup/start");
            await Task.WhenAll(confirmTask, startTask);
            var confirm = confirmTask.Result;
            using var check = app.NewClient();
            if (confirm.StatusCode == HttpStatusCode.OK)
            {
                // Enrolled with A: the next code from A signs in.
                await client.PostJsonAsync("/api/auth/logout");
                Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(check, admin.Email!));
                Assert.Equal(HttpStatusCode.OK, (await check.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(keyA, step + 1) })).StatusCode);
            }
            else
            {
                // Not enrolled, and nothing of A was installed: only the newer secret can be confirmed.
                Assert.Equal(HttpStatusCode.Unauthorized, confirm.StatusCode);
                var snapshot = await SnapshotAsync(admin.Id, "MFA_ENROLLED");
                Assert.Null(snapshot.Key);
                Assert.Equal(0, snapshot.Audits);
                Assert.Equal(HttpStatusCode.OK, startTask.Result.StatusCode);
                var keyB = Base32.Decode((await JsonAsync(startTask.Result)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
                Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(keyB, Totp.StepAt(DateTimeOffset.UtcNow)) })).StatusCode);
            }
        }
    }

    [Fact]
    public async Task The_second_factor_grants_no_role()
    {
        var admin = await app.CreateUserAsync(Email("norole"), RoleKeys.Admin);
        using var client = app.NewClient();
        await EnrolAtSignInAsync(client, admin.Email!);
        foreach (var workspace in new[] { "platform-owner", "worker", "supervisor", "safety" })
            Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync($"/api/auth/workspace/{workspace}")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/owner/commercial-snapshot")).StatusCode);
    }

    private static async Task<JsonElement> StatusAsync(HttpClient client)
    {
        var response = await client.GetAsync("/api/auth/mfa");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("no-store", response.Headers.CacheControl?.ToString());
        return await JsonAsync(response);
    }

    private static string Fingerprint((string Stamp, bool TwoFactor, string? Key, string[] RecoveryRows, string? Pending, int Audits) s) =>
        $"{s.Stamp}|{s.TwoFactor}|{s.Key}|{string.Join(',', s.RecoveryRows)}|{s.Pending}|{s.Audits}";

    private static string? At(JsonElement status, string name) =>
        status.GetProperty(name).ValueKind == JsonValueKind.Null ? null : status.GetProperty(name).GetString();

    [Fact]
    public async Task The_status_tells_when_the_factor_and_the_codes_were_set_and_never_returns_a_secret()
    {
        var admin = await app.CreateUserAsync(Email("status"), RoleKeys.Admin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        var first = await StatusAsync(client);
        Assert.Equal(new[] { "enrolled", "factorSetAt", "recoveryCodesLeft", "recoveryCodesSetAt", "required" }, first.EnumerateObject().Select(p => p.Name).Order().ToArray());
        Assert.True(first.GetProperty("enrolled").GetBoolean());
        Assert.True(first.GetProperty("required").GetBoolean());
        Assert.Equal(10, first.GetProperty("recoveryCodesLeft").GetInt32());
        Assert.NotNull(At(first, "factorSetAt"));
        Assert.NotNull(At(first, "recoveryCodesSetAt"));

        // Using a recovery code lowers the count but is not a change of the set.
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(client, admin.Email!));
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolled.RecoveryCodes[0] })).StatusCode);
        var used = await StatusAsync(client);
        Assert.Equal(9, used.GetProperty("recoveryCodesLeft").GetInt32());
        Assert.Equal(At(first, "recoveryCodesSetAt"), At(used, "recoveryCodesSetAt"));

        // A started, unconfirmed replacement changes nothing; a confirmed one changes both markers.
        var start = await client.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) });
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var newKey = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var pending = await StatusAsync(client);
        Assert.Equal(At(used, "factorSetAt"), At(pending, "factorSetAt"));
        Assert.Equal(At(used, "recoveryCodesSetAt"), At(pending, "recoveryCodesSetAt"));
        var newStep = Totp.StepAt(DateTimeOffset.UtcNow);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = Totp.Code(newKey, newStep) })).StatusCode);
        var replaced = await StatusAsync(client);
        Assert.NotEqual(At(used, "factorSetAt"), At(replaced, "factorSetAt"));
        Assert.NotEqual(At(used, "recoveryCodesSetAt"), At(replaced, "recoveryCodesSetAt"));

        // New recovery codes change only the code marker.
        var regen = await client.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(newKey, newStep + 1) });
        Assert.Equal(HttpStatusCode.OK, regen.StatusCode);
        var afterCodes = await StatusAsync(client);
        Assert.Equal(10, afterCodes.GetProperty("recoveryCodesLeft").GetInt32());
        Assert.Equal(At(replaced, "factorSetAt"), At(afterCodes, "factorSetAt"));
        Assert.NotEqual(At(replaced, "recoveryCodesSetAt"), At(afterCodes, "recoveryCodesSetAt"));
        var raw = await (await client.GetAsync("/api/auth/mfa")).Content.ReadAsStringAsync();
        Assert.DoesNotContain(Base32.Encode(newKey), raw);
        Assert.DoesNotContain("RC:", raw);
    }

    [Fact]
    public async Task A_signed_in_factor_change_reaches_only_the_signed_in_account_whatever_the_request_names()
    {
        var a = await app.CreateUserAsync(Email("cross-a"), RoleKeys.Admin);
        var b = await app.CreateUserAsync(Email("cross-b"), RoleKeys.Admin);
        using var clientA = app.NewClient();
        using var clientB = app.NewClient();
        var enrolledA = await EnrolAtSignInAsync(clientA, a.Email!);
        var enrolledB = await EnrolAtSignInAsync(clientB, b.Email!);
        var beforeB = await StatusAsync(clientB);
        var snapshotB = await SnapshotAsync(b.Id, "MFA_RECOVERY_CODES_REPLACED");

        // Extra fields naming the other account are not part of the contract and change nothing.
        var start = await clientA.PostJsonAsync("/api/auth/mfa/authenticator/start", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolledA.Key, enrolledA.Step + 1), userId = b.Id });
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        var newKey = Base32.Decode((await JsonAsync(start)).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var newStep = Totp.StepAt(DateTimeOffset.UtcNow);
        Assert.Equal(HttpStatusCode.OK, (await clientA.PostJsonAsync("/api/auth/mfa/authenticator/confirm", new { code = Totp.Code(newKey, newStep), userId = b.Id })).StatusCode);
        var regen = await clientA.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(newKey, newStep + 1), userId = b.Id, email = b.Email });
        Assert.Equal(HttpStatusCode.OK, regen.StatusCode);
        // B's own codes cannot be used to reauthenticate A.
        Assert.Equal(HttpStatusCode.Unauthorized, (await clientA.PostJsonAsync("/api/auth/mfa/recovery-codes", new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolledB.Key, enrolledB.Step + 3) })).StatusCode);

        Assert.Equal(Fingerprint(snapshotB), Fingerprint(await SnapshotAsync(b.Id, "MFA_RECOVERY_CODES_REPLACED")));
        Assert.Equal(beforeB.ToString(), (await StatusAsync(clientB)).ToString()); // B's session and state are untouched
        using var laterB = app.NewClient();
        Assert.Equal("CODE_REQUIRED", await PasswordStepAsync(laterB, b.Email!));
        Assert.Equal(HttpStatusCode.OK, (await laterB.PostJsonAsync("/api/auth/mfa/challenge", new { recoveryCode = enrolledB.RecoveryCodes[2] })).StatusCode);
    }

    [Fact]
    public async Task Signed_in_factor_changes_need_a_session_and_the_antiforgery_token()
    {
        var admin = await app.CreateUserAsync(Email("csrf"), RoleKeys.Admin);
        using var client = app.NewClient();
        var enrolled = await EnrolAtSignInAsync(client, admin.Email!);
        var before = await SnapshotAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED");
        var body = new { currentPassword = AppFixture.StrongPassword, code = Totp.Code(enrolled.Key, enrolled.Step + 1) };
        foreach (var path in new[] { "/api/auth/mfa/recovery-codes", "/api/auth/mfa/authenticator/start", "/api/auth/mfa/authenticator/confirm" })
        {
            var noToken = await client.PostAsJsonAsync(path, body); // session cookie, no X-CSRF-TOKEN header
            Assert.Equal(HttpStatusCode.BadRequest, noToken.StatusCode);
        }
        Assert.Equal(Fingerprint(before), Fingerprint(await SnapshotAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED")));

        using var visitor = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync("/api/auth/mfa")).StatusCode);
        foreach (var path in new[] { "/api/auth/mfa/recovery-codes", "/api/auth/mfa/authenticator/start", "/api/auth/mfa/authenticator/confirm" })
            Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync(path, body)).StatusCode);
        // A session that has ended (signed out) is refused the same way.
        await client.PostJsonAsync("/api/auth/logout");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/mfa/recovery-codes", body)).StatusCode);
        Assert.Equal(Fingerprint(before), Fingerprint(await SnapshotAsync(admin.Id, "MFA_RECOVERY_CODES_REPLACED")));
    }
}
