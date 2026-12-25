using Microsoft.AspNetCore.Authentication;
using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Antiforgery;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Mfa;
using SafePermit.Web.Security.Passkeys;

namespace SafePermit.Web.Controllers;

public sealed record LoginRequest([Required, MaxLength(254)] string Email, [Required, MaxLength(256)] string Password, bool RememberMe = false);
public sealed record ChangePasswordRequest([Required, MaxLength(256)] string CurrentPassword, [Required, MaxLength(256)] string NewPassword);
public sealed record SetInitialPasswordRequest([Required, MaxLength(256)] string NewPassword);
public sealed record RoleView(string Key, string Label);
public sealed record MeResponse(string Id, string FullName, string Email, bool MustChangePassword, IReadOnlyList<RoleView> Roles, IReadOnlyList<string> Workspaces);
public sealed record ErrorResponse(string Code, string Message);

/// <summary>
/// Server-side sign-in for the static frontend. Cookie session (HttpOnly), antiforgery header on every unsafe request, generic credential
/// errors, Identity lockout and a per-IP rate limit. Access is always decided from SQL (see AccessContext), never from client data.
/// </summary>
[ApiController]
[Route("api/auth")]
[AutoValidateAntiforgeryToken]
public sealed class AuthController(
    UserManager<User> users,
    SignInManager<User> signIn,
    IAntiforgery antiforgery,
    AccessContext access,
    SafePermitDbContext db,
    AuditWriter audit,
    MfaService mfa,
    SessionService sessions,
    PasskeyService passkeys) : ControllerBase
{
    private static readonly ErrorResponse BadCredentials = new("INVALID_CREDENTIALS", "The email or password is not correct.");

    /// <summary>Issues the antiforgery cookie and the token the client must send in the X-CSRF-TOKEN header.</summary>
    [HttpGet("csrf")]
    [AllowAnonymous]
    [IgnoreAntiforgeryToken]
    public IActionResult Csrf()
    {
        var tokens = antiforgery.GetAndStoreTokens(HttpContext);
        Response.Headers.CacheControl = "no-store";
        return Ok(new { token = tokens.RequestToken, header = "X-CSRF-TOKEN" });
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.LoginRateLimit)]
    public async Task<IActionResult> Login([FromBody] LoginRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Email and password are required."));
        // Fail closed before the password is checked (no lockout counting, no partial sign-in) while sessions cannot be tracked.
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null)
        {
            // Same work and same answer for an unknown address, so the response does not reveal which emails exist.
            users.PasswordHasher.HashPassword(new User(), request.Password);
            return Unauthorized(BadCredentials);
        }
        if (user.Status != "ACTIVE" || user.DeletedAt is not null)
        {
            users.PasswordHasher.HashPassword(user, request.Password);
            return Unauthorized(BadCredentials);
        }
        var result = await signIn.CheckPasswordSignInAsync(user, request.Password, lockoutOnFailure: true);
        if (!result.Succeeded)
        {
            if (result.IsLockedOut) audit.Add("LOGIN_LOCKED_OUT", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            return Unauthorized(BadCredentials);
        }
        // A new sign-in replaces any session this browser still presents (only while server-side sessions are on).
        await sessions.RevokeCurrentAsync(cancel);
        if (await mfa.RequiredForAsync(user, access, cancel))
        {
            // Password accepted, second factor still owed: only the short partial cookie is issued, never the session cookie.
            var setup = !await mfa.EnrolledAsync(user.Id, cancel);
            await MfaController.BeginAsync(HttpContext, signIn, users, user, request.RememberMe, setup);
            audit.Add("LOGIN_PASSWORD_ACCEPTED_MFA_PENDING", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            Response.Headers.CacheControl = "no-store";
            return Ok(new { mfa = setup ? "SETUP_REQUIRED" : "CODE_REQUIRED" });
        }
        user.LastLoginAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("LOGIN_SUCCEEDED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        await sessions.SignInAsync(user, request.RememberMe, cancel);
        var me = await MeAsync(user, cancel);
        IdentityCookie.Write(Response, me);
        return Ok(me);
    }

    [HttpPost("logout")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> Logout(CancellationToken cancel)
    {
        await sessions.RevokeCurrentAsync(cancel);
        await signIn.SignOutAsync();
        IdentityCookie.Clear(Response);
        return NoContent();
    }

    [HttpGet("me")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> Me(CancellationToken cancel)
    {
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        var me = await MeAsync(user, cancel);
        IdentityCookie.Write(Response, me);
        return Ok(me);
    }

    /// <summary>
    /// Completes the first-login password change. The caller just proved the temporary password to sign in, so only the new password is
    /// asked for. Allowed only while the account is flagged; the new password must differ from the temporary one.
    /// </summary>
    [HttpPost("set-initial-password")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> SetInitialPassword([FromBody] SetInitialPasswordRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "A new password is required."));
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        if (!user.MustChangePassword) return Conflict(new ErrorResponse("NOT_REQUIRED", "This account has no pending first-login password change."));
        if (user.PasswordHash is not null && users.PasswordHasher.VerifyHashedPassword(user, user.PasswordHash, request.NewPassword) != PasswordVerificationResult.Failed)
            return BadRequest(new ErrorResponse("PASSWORD_REUSED", "Choose a password different from the temporary one."));
        var token = await users.GeneratePasswordResetTokenAsync(user);
        var result = await passkeys.ResetPasswordAsync(user, token, request.NewPassword, user.Id, cancel);
        if (!result.Succeeded) return BadRequest(new ErrorResponse("PASSWORD_REJECTED", string.Join(" ", result.Errors.Select(e => e.Description))));
        user.MustChangePassword = false;
        user.PasswordChangedAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("PASSWORD_SET_FIRST_LOGIN", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        await sessions.RefreshAsync(user);
        var me = await MeAsync(user, cancel);
        IdentityCookie.Write(Response, me);
        return Ok(me);
    }

    [HttpPost("change-password")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Current and new password are required."));
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        if (request.CurrentPassword == request.NewPassword)
            return BadRequest(new ErrorResponse("PASSWORD_REUSED", "Choose a password different from the current one."));
        var result = await users.ChangePasswordAsync(user, request.CurrentPassword, request.NewPassword);
        if (!result.Succeeded)
        {
            var wrongCurrent = result.Errors.Any(e => e.Code == "PasswordMismatch");
            return wrongCurrent
                ? BadRequest(new ErrorResponse("CURRENT_PASSWORD_INCORRECT", "The current password is not correct."))
                : BadRequest(new ErrorResponse("PASSWORD_REJECTED", string.Join(" ", result.Errors.Select(e => e.Description))));
        }
        // The first-login flag is cleared only after the new password was stored.
        user.MustChangePassword = false;
        user.PasswordChangedAt = DateTime.UtcNow;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("PASSWORD_CHANGED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        await sessions.RefreshAsync(user);
        IdentityCookie.Write(Response, await MeAsync(user, cancel));
        return NoContent();
    }

    /// <summary>The server-side counterpart of the old browser workspace gate: may this account open this workspace?</summary>
    [HttpGet("workspace/{name}")]
    [AllowAnonymous]
    public async Task<IActionResult> Workspace(string name, CancellationToken cancel)
    {
        var policy = Policies.ForWorkspace(name);
        if (policy is null) return NotFound();
        if (HttpContext.Items.ContainsKey(SessionService.UnavailableItem)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var problem = await access.CheckAsync(User, PolicyRoles(policy), policy == Policies.Admin, allowPasswordChangePending: false, cancel: cancel);
        switch (problem)
        {
            case AccessProblem.None: return Ok(new { workspace = name });
            case AccessProblem.NotSignedIn: return Unauthorized(new ErrorResponse("SIGN_IN_REQUIRED", "Sign in to open this page."));
            case AccessProblem.AccountInactive:
                await sessions.RevokeCurrentAsync(cancel);
                await signIn.SignOutAsync();
                IdentityCookie.Clear(Response);
                return Unauthorized(new ErrorResponse("ACCOUNT_INACTIVE", "This account cannot sign in."));
            case AccessProblem.PasswordChangeRequired: return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("PASSWORD_CHANGE_REQUIRED", "Set a new password before continuing."));
            default: return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "This account does not have access to that workspace."));
        }
    }

    private static string[] PolicyRoles(string policy) => policy switch
    {
        Policies.Worker => [RoleKeys.Worker],
        Policies.Supervisor => [RoleKeys.Supervisor],
        Policies.SafetyOfficer => [RoleKeys.SafetyOfficer],
        Policies.PlatformOwner => [RoleKeys.PlatformOwner],
        _ => [RoleKeys.Admin, RoleKeys.SystemAdmin],
    };

    /// <summary>The session cookie's properties: browser-session cookie by default, 14 days when RememberMe was asked for.</summary>
    internal static AuthenticationProperties SessionProperties(bool rememberMe) =>
        new() { IsPersistent = rememberMe, ExpiresUtc = rememberMe ? DateTimeOffset.UtcNow.AddDays(14) : null };

    private Task<MeResponse> MeAsync(User user, CancellationToken cancel) => BuildMeAsync(access, user, cancel);

    internal static async Task<MeResponse> BuildMeAsync(AccessContext access, User user, CancellationToken cancel)
    {
        var grants = await access.GrantsAsync(user.Id, cancel);
        var roles = grants.Select(g => g.RoleKey).Distinct().Where(RoleKeys.Labels.ContainsKey)
            .Select(k => new RoleView(k, RoleKeys.Labels[k])).ToList();
        var workspaces = grants.Where(g => RoleKeys.Workspace(g.RoleKey) is not null && (g.RoleKey is not (RoleKeys.Admin or RoleKeys.SystemAdmin) || g.SiteId is null))
            .Select(g => RoleKeys.Workspace(g.RoleKey)!).Distinct().ToList();
        // Never returns the password hash, security stamp or any token.
        return new MeResponse(user.Id, user.FullName, user.Email ?? "", user.MustChangePassword, roles, workspaces);
    }
}
