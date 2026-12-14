using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Mfa;

namespace SafePermit.Web.Controllers;

public sealed record MfaChallengeRequest([MaxLength(32)] string? Code, [MaxLength(32)] string? RecoveryCode);
public sealed record MfaCodeRequest([Required, MaxLength(32)] string Code);
public sealed record MfaReauthRequest([Required, MaxLength(256)] string CurrentPassword, [MaxLength(32)] string? Code);

/// <summary>
/// Second-factor endpoints (see <see cref="MfaService"/>). All answer 404 while <c>Auth:Mfa:Enabled</c> is off.
///
/// Partial sign-in: after a correct password, an account that needs the factor receives only the short-lived <c>safepermit.mfa</c> cookie
/// (<see cref="IdentityConstants.TwoFactorUserIdScheme"/>, 5 minutes, HttpOnly). It is not the application cookie, so every policy-protected
/// API still answers 401. It is accepted only by <c>challenge</c>, <c>setup/start</c> and <c>setup/confirm</c>, and only while the account
/// is active, not locked out and its security stamp is unchanged.
///
/// Signed-in endpoints (status, replacing the factor, new recovery codes) ask for the current password, and the current code when a
/// factor exists, so a stolen session alone cannot change the factor. A second factor grants no role and no permission.
/// </summary>
[ApiController]
[Route("api/auth/mfa")]
[AutoValidateAntiforgeryToken]
public sealed class MfaController(
    UserManager<User> users,
    SignInManager<User> signIn,
    MfaService mfa,
    AccessContext access,
    SafePermitDbContext db,
    AuditWriter audit,
    ILogger<MfaController> logger,
    SessionService sessions) : ControllerBase
{
    internal const string UserIdClaim = "sp:mfa:uid", StampClaim = "sp:mfa:stamp", RememberClaim = "sp:mfa:remember", SetupClaim = "sp:mfa:setup";
    private static readonly ErrorResponse NotPending = new("MFA_SIGN_IN_EXPIRED", "Sign in again to continue.");
    private static readonly ErrorResponse BadCode = new("MFA_CODE_INVALID", "The code is not correct or was already used.");
    /// <summary>
    /// The change may or may not have been stored (for example the database answered after the commit was sent). Clients must not repeat it
    /// blindly: a saved factor change ends this sign-in or session (the security stamp changed), an unsaved one leaves it working.
    /// </summary>
    internal static readonly ErrorResponse Unconfirmed = new("MFA_CHANGE_UNCONFIRMED", "The change could not be confirmed. Check your sign-in before trying again.");

    /// <summary>Starts the partial sign-in. Called by AuthController.Login after the password was accepted.</summary>
    internal static async Task BeginAsync(HttpContext http, SignInManager<User> signIn, UserManager<User> users, User user, bool rememberMe, bool setup)
    {
        await http.SignOutAsync(IdentityConstants.ApplicationScheme); // no earlier full session survives a new sign-in attempt
        IdentityCookie.Clear(http.Response);
        var identity = new ClaimsIdentity(IdentityConstants.TwoFactorUserIdScheme);
        identity.AddClaim(new Claim(UserIdClaim, user.Id));
        identity.AddClaim(new Claim(StampClaim, await users.GetSecurityStampAsync(user)));
        identity.AddClaim(new Claim(RememberClaim, rememberMe ? "1" : "0"));
        identity.AddClaim(new Claim(SetupClaim, setup ? "1" : "0"));
        await http.SignInAsync(IdentityConstants.TwoFactorUserIdScheme, new ClaimsPrincipal(identity));
    }

    [HttpPost("challenge")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> Challenge([FromBody] MfaChallengeRequest request, CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var pending = await PendingAsync();
        if (pending is null || pending.Value.Setup) return Unauthorized(NotPending);
        var user = pending.Value.User;
        if (await LockedNowAsync(user.Id, cancel)) return await LockedAsync(user);
        var byRecovery = !string.IsNullOrWhiteSpace(request.RecoveryCode);
        var ok = byRecovery ? await mfa.RedeemRecoveryCodeAsync(user, request.RecoveryCode, cancel) : await mfa.VerifyCodeAsync(user, request.Code, cancel);
        if (!ok) return await FailedAsync(user, cancel);
        if (byRecovery) audit.Add("MFA_RECOVERY_CODE_USED", user.Id, "user", user.Id);
        return Ok(await CompleteAsync(user, pending.Value.Remember, byRecovery ? "recovery-code" : "authenticator", cancel));
    }

    /// <summary>First enrolment during sign-in, for an account that must have the factor but has none yet.</summary>
    [HttpPost("setup/start")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> SetupStart(CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var pending = await PendingAsync();
        if (pending is null || !pending.Value.Setup) return Unauthorized(NotPending);
        if (await LockedNowAsync(pending.Value.User.Id, cancel)) return await LockedAsync(pending.Value.User);
        NoStore();
        return Ok(await mfa.StartEnrollmentAsync(pending.Value.User, cancel));
    }

    [HttpPost("setup/confirm")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> SetupConfirm([FromBody] MfaCodeRequest request, CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var pending = await PendingAsync();
        if (pending is null || !pending.Value.Setup) return Unauthorized(NotPending);
        var user = pending.Value.User;
        if (await LockedNowAsync(user.Id, cancel)) return await LockedAsync(user);
        IReadOnlyList<string>? codes;
        try { codes = await mfa.ConfirmEnrollmentAsync(user, request.Code, () => audit.Add("MFA_ENROLLED", user.Id, "user", user.Id), cancel); }
        catch (Exception error) when (error is not OperationCanceledException) { return ChangeUnconfirmed(error, "MFA_ENROLLED"); }
        if (codes is null) return await FailedAsync(user, cancel);
        var me = await CompleteAsync(user, pending.Value.Remember, "enrolment", cancel);
        NoStore();
        return Ok(new { me, recoveryCodes = codes });
    }

    /// <summary>The signed-in account's factor state. No secret, code or hash is returned.</summary>
    [HttpGet("")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> Status(CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        var state = await mfa.StateAsync(user.Id, cancel);
        NoStore();
        // factorSetAt / recoveryCodesSetAt change only when a factor or recovery-code change is saved: a client that lost the answer to such
        // a change compares them with the values it read before, instead of repeating the change.
        return Ok(new
        {
            enrolled = state.Enrolled,
            required = await mfa.RequiredForAsync(user, access, cancel),
            recoveryCodesLeft = state.RecoveryCodesLeft,
            factorSetAt = state.FactorSetAt,
            recoveryCodesSetAt = state.RecoveryCodesSetAt,
        });
    }

    /// <summary>Starts adding or replacing the factor from a signed-in session: current password, and the current code if a factor exists.</summary>
    [HttpPost("authenticator/start")]
    [Authorize(Policy = Policies.SignedIn)]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> AuthenticatorStart([FromBody] MfaReauthRequest request, CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        if (await ReauthenticateAsync(user, request, cancel) is { } refused) return refused;
        NoStore();
        return Ok(await mfa.StartEnrollmentAsync(user, cancel));
    }

    [HttpPost("authenticator/confirm")]
    [Authorize(Policy = Policies.SignedIn)]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> AuthenticatorConfirm([FromBody] MfaCodeRequest request, CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        var replacing = await mfa.EnrolledAsync(user.Id, cancel);
        var action = replacing ? "MFA_FACTOR_REPLACED" : "MFA_ENROLLED";
        IReadOnlyList<string>? codes;
        try { codes = await mfa.ConfirmEnrollmentAsync(user, request.Code, () => audit.Add(action, user.Id, "user", user.Id), cancel); }
        catch (Exception error) when (error is not OperationCanceledException) { return ChangeUnconfirmed(error, action); }
        if (codes is null) return await FailedAsync(user, cancel, endPartial: false);
        // The stamp changed, so every other session of the account has ended; this one is re-issued.
        await sessions.RefreshAsync(user);
        NoStore();
        return Ok(new { recoveryCodes = codes });
    }

    [HttpPost("recovery-codes")]
    [Authorize(Policy = Policies.SignedIn)]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> RegenerateRecoveryCodes([FromBody] MfaReauthRequest request, CancellationToken cancel)
    {
        if (!mfa.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        if (!await mfa.EnrolledAsync(user.Id, cancel)) return Conflict(new ErrorResponse("MFA_NOT_ENROLLED", "Add an authenticator app first."));
        if (await ReauthenticateAsync(user, request, cancel) is { } refused) return refused;
        IReadOnlyList<string> codes;
        try { codes = await mfa.RegenerateRecoveryCodesAsync(user, () => audit.Add("MFA_RECOVERY_CODES_REPLACED", user.Id, "user", user.Id), cancel); }
        catch (Exception error) when (error is not OperationCanceledException) { return ChangeUnconfirmed(error, "MFA_RECOVERY_CODES_REPLACED"); }
        NoStore();
        return Ok(new { recoveryCodes = codes });
    }

    private async Task<IActionResult?> ReauthenticateAsync(User user, MfaReauthRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Enter your current password."));
        if (await LockedNowAsync(user.Id, cancel)) return await LockedAsync(user, endPartial: false);
        var password = await signIn.CheckPasswordSignInAsync(user, request.CurrentPassword, lockoutOnFailure: true);
        if (!password.Succeeded)
        {
            audit.Add("MFA_REAUTH_FAILED", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            return BadRequest(new ErrorResponse("CURRENT_PASSWORD_INCORRECT", "The current password is not correct."));
        }
        if (await mfa.EnrolledAsync(user.Id, cancel) && !await mfa.VerifyCodeAsync(user, request.Code, cancel))
            return await FailedAsync(user, cancel, endPartial: false);
        return null;
    }

    private async Task<(User User, bool Remember, bool Setup)?> PendingAsync()
    {
        var result = await HttpContext.AuthenticateAsync(IdentityConstants.TwoFactorUserIdScheme);
        if (!result.Succeeded || result.Principal is null) return null;
        var userId = result.Principal.FindFirstValue(UserIdClaim);
        if (string.IsNullOrEmpty(userId)) return null;
        var user = await users.FindByIdAsync(userId);
        // A password reset, disabled account or other stamp change since the password step ends the partial sign-in.
        if (user is null || user.Status != "ACTIVE" || user.DeletedAt is not null
            || result.Principal.FindFirstValue(StampClaim) != await users.GetSecurityStampAsync(user))
        {
            await HttpContext.SignOutAsync(IdentityConstants.TwoFactorUserIdScheme);
            return null;
        }
        return (user, result.Principal.FindFirstValue(RememberClaim) == "1", result.Principal.FindFirstValue(SetupClaim) == "1");
    }

    private async Task<MeResponse> CompleteAsync(User user, bool rememberMe, string method, CancellationToken cancel)
    {
        await HttpContext.SignOutAsync(IdentityConstants.TwoFactorUserIdScheme);
        // One statement, no concurrency stamp: a parallel request on the same account (for example a losing recovery-code attempt) cannot make the
        // winning sign-in fail after its code was already used up.
        var now = DateTime.UtcNow;
        await db.Users.Where(u => u.Id == user.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.AccessFailedCount, 0).SetProperty(u => u.LastLoginAt, now).SetProperty(u => u.UpdatedAt, now), cancel);
        audit.Add("LOGIN_SUCCEEDED", user.Id, "user", user.Id, $"{{\"secondFactor\":\"{method}\"}}");
        await db.SaveChangesAsync(cancel);
        await sessions.SignInAsync(user, rememberMe, cancel);
        var me = await AuthController.BuildMeAsync(access, user, cancel);
        IdentityCookie.Write(Response, me);
        return me;
    }

    private async Task<IActionResult> FailedAsync(User user, CancellationToken cancel, bool endPartial = true)
    {
        // Counted in SQL, not read-modify-write: parallel wrong codes each count, so lockout cannot be outrun by sending guesses at once.
        var lockout = users.Options.Lockout;
        var until = DateTimeOffset.UtcNow.Add(lockout.DefaultLockoutTimeSpan);
        await db.Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.AccessFailedCount, u => u.AccessFailedCount + 1), cancel);
        await db.Users.Where(u => u.Id == user.Id && u.LockoutEnabled && u.AccessFailedCount >= lockout.MaxFailedAccessAttempts)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.LockoutEnd, until).SetProperty(u => u.AccessFailedCount, 0), cancel);
        audit.Add("MFA_CHALLENGE_FAILED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        if (await LockedNowAsync(user.Id, cancel)) return await LockedAsync(user, endPartial);
        return Unauthorized(BadCode);
    }

    private async Task<bool> LockedNowAsync(string userId, CancellationToken cancel)
    {
        var end = await db.Users.AsNoTracking().Where(u => u.Id == userId).Select(u => u.LockoutEnd).SingleAsync(cancel);
        return end is { } e && e > DateTimeOffset.UtcNow;
    }

    private async Task<IActionResult> LockedAsync(User user, bool endPartial = true)
    {
        audit.Add("LOGIN_LOCKED_OUT", user.Id, "user", user.Id);
        await db.SaveChangesAsync();
        if (endPartial) await HttpContext.SignOutAsync(IdentityConstants.TwoFactorUserIdScheme);
        return StatusCode(StatusCodes.Status423Locked, new ErrorResponse("ACCOUNT_LOCKED", "Too many attempts. Try again later."));
    }

    private IActionResult ChangeUnconfirmed(Exception error, string action)
    {
        // The exception type and the action only: no code, secret or request body reaches the log.
        logger.LogError("Second-factor change {Action} could not be confirmed: {ErrorType}", action, error.GetType().Name);
        NoStore();
        return StatusCode(StatusCodes.Status500InternalServerError, Unconfirmed);
    }

    private void NoStore() => Response.Headers.CacheControl = "no-store";
}
