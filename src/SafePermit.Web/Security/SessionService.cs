using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.Migrations;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Security;

public enum SessionCheck { Valid, Ended, Unavailable }

/// <summary>
/// Server-side sessions (M1 session management), switched by <c>Auth:Sessions:Enabled</c> (off unless configured).
///
/// While off, every method does exactly what the code did before: the cookie alone is the session, and the <c>sessions</c> table is never read.
/// While on, a full sign-in (password, plus the second factor when one is owed) stores a row and puts a random token in the cookie ticket; only its
/// SHA-256 hash is stored. Every authenticated request must then present a token whose row belongs to the same user, is not revoked, has not
/// reached its absolute end (12 hours, or 14 days with RememberMe; never extended) and has not been idle for <see cref="IdleTimeout"/>.
///
/// Idle: only user activity counts (<see cref="CountsAsActivity"/>): a page navigation, a state-changing request, or the page's explicit activity
/// signal (<c>POST /api/auth/session/activity</c>, sent after a real pointer, key or touch input). Reading data with GET does not count, so a poller
/// that forgets <see cref="BackgroundHeader"/> still cannot keep a session from going idle. The header is only a hint that removes activity, never one
/// that adds it. Activity is stored in server UTC time at most once per <see cref="ActivityGranularity"/>: the stored time is never later than the real
/// last activity, so batching can only end a session up to that much earlier, never later.
///
/// With the switch on and the schema missing (<see cref="SessionSchema"/>), sign-in and every authenticated request fail closed with
/// <c>503 SESSIONS_UNAVAILABLE</c>; sessions are never tracked partially.
/// </summary>
public sealed class SessionService(IConfiguration configuration, SafePermitDbContext db, SignInManager<User> signIn, AccessContext access, TimeProvider clock, SessionSchema schema)
{
    /// <summary>The ticket claim holding the session token (never the hash, never logged).</summary>
    public const string TokenClaim = "sp:session";
    /// <summary>Sent by background pollers. While sessions are on, such a request never renews the cookie and never counts as activity.</summary>
    public const string BackgroundHeader = "X-SafePermit-Background";
    /// <summary>Set on the request when the schema is missing, so the 401 becomes a 503 with a clear code.</summary>
    public const string UnavailableItem = "sp:sessions-unavailable";
    public static readonly TimeSpan OrdinaryLifetime = TimeSpan.FromHours(12), RememberedLifetime = TimeSpan.FromDays(14);
    public static readonly TimeSpan ActivityGranularity = TimeSpan.FromMinutes(1);
    /// <summary>Accounts holding any of these roles never get a remembered session, whatever the client asks for.</summary>
    public static readonly IReadOnlySet<string> NoRememberRoles = new HashSet<string> { RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner };

    public static bool IsEnabled(IConfiguration configuration) => configuration.GetValue("Auth:Sessions:Enabled", false);
    public bool Enabled => IsEnabled(configuration);
    /// <summary>The approved idle limit: 30 minutes for every account. Configurable for tests only; values below one minute are not accepted.</summary>
    public TimeSpan IdleTimeout => TimeSpan.FromMinutes(Math.Max(1, configuration.GetValue("Auth:Sessions:IdleMinutes", 30)));

    public static bool IsBackground(HttpRequest request) => request.Headers[BackgroundHeader] == "1";

    /// <summary>
    /// Whether this request is user activity. A page navigation (the browser's own <c>Sec-Fetch-Mode: navigate</c> to a document) and a state-changing
    /// request carrying the antiforgery header count; any other GET/HEAD/OPTIONS does not, nor does anything marked as background.
    /// </summary>
    public static bool CountsAsActivity(HttpRequest request)
    {
        if (IsBackground(request)) return false;
        if (HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method))
            return request.Headers["Sec-Fetch-Mode"] == "navigate" && request.Headers["Sec-Fetch-Dest"] == "document";
        // A state-changing request of this application's pages: they always send the antiforgery header, which another site cannot add.
        return request.Headers.ContainsKey("X-CSRF-TOKEN");
    }

    public async Task<bool> AvailableAsync(CancellationToken cancel) => !Enabled || (await schema.ReadAsync(db, cancel)).Available;

    /// <summary>Issues the session cookie after full authentication. The only place a session is created.</summary>
    public async Task SignInAsync(User user, bool rememberRequested, CancellationToken cancel)
    {
        if (!Enabled)
        {
            await signIn.SignInAsync(user, Controllers.AuthController.SessionProperties(rememberRequested));
            return;
        }
        if (!(await schema.ReadAsync(db, cancel)).Available) throw new SessionsUnavailableException();
        var remember = rememberRequested && !(await access.GrantsAsync(user.Id, cancel)).Any(g => NoRememberRoles.Contains(g.RoleKey));
        var now = clock.GetUtcNow();
        var expires = now + (remember ? RememberedLifetime : OrdinaryLifetime);
        var token = WebEncoders.Base64UrlEncode(RandomNumberGenerator.GetBytes(32));
        // Written with its own statement so no other pending change of the request is saved with it. Signing in is the first activity.
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_activity_at) VALUES ({Guid.NewGuid().ToString()}, {user.Id}, {Hash(token)}, {now.UtcDateTime}, {expires.UtcDateTime}, {now.UtcDateTime})",
            cancel);
        var properties = new AuthenticationProperties { IsPersistent = remember, ExpiresUtc = remember ? expires : null };
        await signIn.SignInWithClaimsAsync(user, properties, [new Claim(TokenClaim, token)]);
    }

    /// <summary>Re-issues the cookie of the current session (after the account's own stamp changed), keeping its token and persistence.</summary>
    public async Task RefreshAsync(User user)
    {
        if (!Enabled)
        {
            await signIn.RefreshSignInAsync(user);
            return;
        }
        var auth = await signIn.Context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var principal = auth.Principal;
        if (principal is null || principal.FindFirstValue(signIn.Options.ClaimsIdentity.UserIdClaimType) != user.Id) return;
        var claims = new List<Claim>();
        if (principal.FindFirst(TokenClaim) is { } token) claims.Add(new Claim(TokenClaim, token.Value));
        if (principal.FindFirst("amr") is { } amr) claims.Add(new Claim("amr", amr.Value));
        await signIn.SignInWithClaimsAsync(user, auth.Properties, claims);
    }

    private sealed record Row(string Id, DateTime CreatedAt, DateTime ExpiresAt, DateTime? RevokedAt, DateTime? LastActivityAt);

    private async Task<Row?> FindAsync(ClaimsPrincipal principal, CancellationToken cancel)
    {
        var token = principal.FindFirstValue(TokenClaim);
        var userId = principal.FindFirstValue(signIn.Options.ClaimsIdentity.UserIdClaimType);
        if (string.IsNullOrEmpty(token) || string.IsNullOrEmpty(userId)) return null;
        var hash = Hash(token);
        return await db.Sessions.AsNoTracking().Where(s => s.TokenHash == hash && s.UserId == userId)
            .Select(s => new Row(s.Id, s.CreatedAt, s.ExpiresAt, s.RevokedAt, s.LastActivityAt)).SingleOrDefaultAsync(cancel);
    }

    private DateTime LastActivity(Row row) => row.LastActivityAt ?? row.CreatedAt;

    /// <summary>
    /// The per-request check, run after the security-stamp check. Ends a revoked, expired, idle or unknown session; records activity when the request is
    /// activity. Answers <see cref="SessionCheck.Unavailable"/> when the schema is missing.
    /// </summary>
    public async Task<SessionCheck> ValidateAsync(ClaimsPrincipal principal, HttpRequest request, CancellationToken cancel)
    {
        if (!(await schema.ReadAsync(db, cancel)).Available) return SessionCheck.Unavailable;
        var row = await FindAsync(principal, cancel);
        var now = clock.GetUtcNow().UtcDateTime;
        if (row is null || row.RevokedAt is not null || now >= row.ExpiresAt) return SessionCheck.Ended;
        var last = LastActivity(row);
        if (now - last >= IdleTimeout) return SessionCheck.Ended;
        if (CountsAsActivity(request) && now - last >= ActivityGranularity)
            // Only ever forward, and only for a row that is still open: a concurrent logout or a later activity is never overwritten.
            await db.Sessions.Where(s => s.Id == row.Id && s.RevokedAt == null && (s.LastActivityAt == null || s.LastActivityAt < now))
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.LastActivityAt, now), cancel);
        return SessionCheck.Valid;
    }

    /// <summary>When the current session ends if nothing else happens: idle end and absolute end, both from the server's own records.</summary>
    public async Task<(DateTime IdleEndsAt, DateTime EndsAt)?> TimesAsync(ClaimsPrincipal principal, CancellationToken cancel)
    {
        var row = await FindAsync(principal, cancel);
        if (row is null) return null;
        var idle = LastActivity(row) + IdleTimeout;
        return (idle < row.ExpiresAt ? idle : row.ExpiresAt, row.ExpiresAt);
    }

    /// <summary>Revokes the session the request presents, if any. Other sessions of the account are not touched.</summary>
    public async Task RevokeCurrentAsync(CancellationToken cancel)
    {
        if (!Enabled) return;
        var auth = await signIn.Context.AuthenticateAsync(IdentityConstants.ApplicationScheme);
        var token = auth.Principal?.FindFirstValue(TokenClaim);
        if (string.IsNullOrEmpty(token)) return;
        var hash = Hash(token);
        var now = clock.GetUtcNow().UtcDateTime;
        await db.Sessions.Where(s => s.TokenHash == hash && s.RevokedAt == null).ExecuteUpdateAsync(s => s.SetProperty(x => x.RevokedAt, now), cancel);
    }

    public static string Hash(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
}

public sealed class SessionsUnavailableException() : InvalidOperationException("Server-side sessions are switched on, but their database schema is missing.");

/// <summary>
/// Whether the database has what server-side sessions need: the <c>last_activity_at</c> column and its migration in the history. Read with a short cache
/// (<c>Auth:Sessions:SchemaRecheckSeconds</c>, default 60) so that applying the migration later takes effect without a restart. Never migrates anything.
/// </summary>
public sealed class SessionSchema(IConfiguration configuration, TimeProvider clock, ILogger<SessionSchema> logger)
{
    public sealed record State(bool Available, string[] Missing);
    /// <summary>One immutable snapshot, published with a single reference write: concurrent requests never see a half-written state.</summary>
    private sealed record Cached(State State, DateTimeOffset At);
    private Cached? last;

    public async Task<State> ReadAsync(SafePermitDbContext db, CancellationToken cancel)
    {
        var recheck = TimeSpan.FromSeconds(Math.Max(0, configuration.GetValue("Auth:Sessions:SchemaRecheckSeconds", 60)));
        var now = clock.GetUtcNow();
        var cached = Volatile.Read(ref last);
        if (cached is not null && now >= cached.At && now - cached.At < recheck) return cached.State;
        var missing = new List<string>();
        if (await db.Database.SqlQueryRaw<int>("SELECT CASE WHEN COL_LENGTH('dbo.sessions','last_activity_at') IS NULL THEN 0 ELSE 1 END AS [Value]").SingleAsync(cancel) == 0)
            missing.Add("COLUMN:dbo.sessions.last_activity_at");
        if (await db.Database.SqlQueryRaw<int>("SELECT COUNT(*) AS [Value] FROM dbo.__EFMigrationsHistory WHERE MigrationId = {0}", AddSessionLastActivity.Id).SingleAsync(cancel) == 0)
            missing.Add("MIGRATION:" + AddSessionLastActivity.Id);
        var state = new State(missing.Count == 0, [.. missing]);
        if (!state.Available && (cached is null || cached.State.Available))
            logger.LogError("Auth:Sessions:Enabled is on, but the session schema is missing ({Missing}). Sign-in and signed-in requests answer 503 SESSIONS_UNAVAILABLE until migration {Migration} is applied.",
                string.Join(", ", missing), AddSessionLastActivity.Id);
        Volatile.Write(ref last, new Cached(state, now));
        return state;
    }
}
