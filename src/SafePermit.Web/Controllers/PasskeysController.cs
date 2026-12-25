using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Mfa;
using SafePermit.Web.Security.Passkeys;

namespace SafePermit.Web.Controllers;

public sealed record PasskeyStartRequest([Required, MaxLength(256)] string CurrentPassword, [MaxLength(32)] string? Code);
public sealed record PasskeyAddRequest([MaxLength(200)] string? Name, JsonElement Credential);
public sealed record PasskeySignInRequest(JsonElement Credential, bool RememberMe = false);

/// <summary>
/// Sign-in with the device's own fingerprint or face check, and the account's list of such devices (see <see cref="PasskeyService"/>). All answer 404 while
/// <c>Auth:Passkeys:Enabled</c> is off.
///
/// The device must have checked the person (user verification is required), so a sign-in with it proves both the device and the person and replaces the password
/// and the second factor together. Between the two steps of each flow the challenge is kept in the short-lived, encrypted <c>safepermit.mfa</c> cookie; it names no
/// account during sign-in and is not accepted as a half-finished two-step sign-in.
/// </summary>
[ApiController]
[Route("api/auth/passkeys")]
[AutoValidateAntiforgeryToken]
[RequestSizeLimit(64 * 1024)]
public sealed class PasskeysController(
    UserManager<User> users,
    SignInManager<User> signIn,
    PasskeyService passkeys,
    MfaService mfa,
    AccessContext access,
    SafePermitDbContext db,
    AuditWriter audit,
    ILogger<PasskeysController> logger,
    SessionService sessions) : ControllerBase
{
    /// <summary>One answer for every refused sign-in, so it does not tell an unknown device from a disabled, locked or deleted account.</summary>
    private static readonly ErrorResponse Refused = new("PASSKEY_REFUSED", "This device could not sign you in. Use your email and password.");
    private static readonly ErrorResponse NotAdded = new("PASSKEY_NOT_ADDED", "This device could not be added. Start again.");

    [HttpGet("")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> List(CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        NoStore();
        return Ok(new { devices = (await passkeys.ListAsync(user.Id, cancel)).Select(View), codeRequired = mfa.Enabled && await mfa.EnrolledAsync(user.Id, cancel) });
    }

    /// <summary>Starts adding the device in the person's hand: the current password, and the current code when the account has a second factor.</summary>
    [HttpPost("register/options")]
    [Authorize(Policy = Policies.SignedIn)]
    [EnableRateLimiting(AuthSetup.MfaRateLimit)]
    public async Task<IActionResult> StartAdding([FromBody] PasskeyStartRequest request, CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        // The temporary password is also known to whoever handed it out, so it cannot add a device that would outlive it.
        if (user.MustChangePassword) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("PASSWORD_CHANGE_REQUIRED", "Set a new password before continuing."));
        if (await ReauthenticateAsync(user, request, cancel) is { } refused) return refused;
        if ((await passkeys.ListAsync(user.Id, cancel)).Count >= PasskeyService.MaxDevices)
            return Conflict(new ErrorResponse("PASSKEY_LIMIT", $"An account can have at most {PasskeyService.MaxDevices} devices. Remove one first."));
        NoStore();
        return Content(await signIn.MakePasskeyCreationOptionsAsync(new PasskeyUserEntity { Id = user.Id, Name = user.Email ?? user.Id, DisplayName = user.FullName }), "application/json");
    }

    [HttpPost("register")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> Add([FromBody] PasskeyAddRequest request, CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        var name = (request.Name ?? "").Trim();
        if (name.Length is 0 or > PasskeyService.MaxNameLength || name.Any(char.IsControl))
            return BadRequest(new ErrorResponse("INVALID_DEVICE_NAME", $"Enter a device name of up to {PasskeyService.MaxNameLength} characters."));
        var result = await CheckAsync(request.Credential, signIn.PerformPasskeyAttestationAsync);
        // The flow must have been started by this same account: the browser may have changed hands since.
        if (result is not { Succeeded: true } || result.UserEntity.Id != user.Id) return BadRequest(NotAdded);
        NoStore();
        return Ok(View(await passkeys.AddAsync(user, result.Passkey, name, cancel)));
    }

    [HttpDelete("{id}")]
    [Authorize(Policy = Policies.SignedIn)]
    public async Task<IActionResult> Remove(string id, CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        return id.Length == 64 && await passkeys.RemoveAsync(user, id, cancel) ? NoContent() : NotFound(new ErrorResponse("PASSKEY_NOT_FOUND", "This device is not in your list."));
    }

    /// <summary>Starts a sign-in. Asks for no email and names no account: the device offers the accounts it holds for this site.</summary>
    [HttpPost("sign-in/options")]
    [AllowAnonymous]
    public async Task<IActionResult> StartSignIn(CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        NoStore();
        return Content(await signIn.MakePasskeyRequestOptionsAsync(null), "application/json");
    }

    [HttpPost("sign-in")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.LoginRateLimit)]
    public async Task<IActionResult> SignInWithDevice([FromBody] PasskeySignInRequest request, CancellationToken cancel)
    {
        if (!passkeys.Enabled) return NotFound();
        if (!await sessions.AvailableAsync(cancel)) return StatusCode(StatusCodes.Status503ServiceUnavailable, ApiAuthorizationResultHandler.SessionsUnavailable);
        var result = await CheckAsync(request.Credential, signIn.PerformPasskeyAssertionAsync);
        if (result is not { Succeeded: true }) return Unauthorized(Refused);
        // The same conditions as the password sign-in (AuthController.Login).
        var user = result.User;
        if (user.Status != "ACTIVE" || user.DeletedAt is not null) return Unauthorized(Refused);
        if (await users.IsLockedOutAsync(user))
        {
            audit.Add("LOGIN_LOCKED_OUT", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            return Unauthorized(Refused);
        }
        if (!await passkeys.RecordUseAsync(user, result.Passkey, cancel)) return Unauthorized(Refused);
        await sessions.RevokeCurrentAsync(cancel);
        var now = DateTime.UtcNow;
        await db.Users.Where(u => u.Id == user.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.AccessFailedCount, 0).SetProperty(u => u.LastLoginAt, now).SetProperty(u => u.UpdatedAt, now), cancel);
        audit.Add("LOGIN_SUCCEEDED", user.Id, "user", user.Id, "{\"method\":\"passkey\"}");
        await db.SaveChangesAsync(cancel);
        await sessions.SignInAsync(user, request.RememberMe, cancel);
        var me = await AuthController.BuildMeAsync(access, user, cancel);
        IdentityCookie.Write(Response, me);
        NoStore();
        return Ok(me);
    }

    /// <summary>Runs Identity's check of the device's answer. Null when there is nothing to check: no answer, or no flow started in this browser.</summary>
    private async Task<T?> CheckAsync<T>(JsonElement credential, Func<string, Task<T>> check) where T : class
    {
        if (credential.ValueKind != JsonValueKind.Object) return null;
        try { return await check(credential.GetRawText()); }
        catch (InvalidOperationException error)
        {
            logger.LogInformation("A device answer was refused before it was checked: {Reason}", error.Message);
            return null;
        }
    }

    private async Task<IActionResult?> ReauthenticateAsync(User user, PasskeyStartRequest request, CancellationToken cancel)
    {
        var password = await signIn.CheckPasswordSignInAsync(user, request.CurrentPassword, lockoutOnFailure: true);
        if (password.IsLockedOut)
        {
            audit.Add("LOGIN_LOCKED_OUT", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            return StatusCode(StatusCodes.Status423Locked, new ErrorResponse("ACCOUNT_LOCKED", "Too many attempts. Try again later."));
        }
        var codeWrong = password.Succeeded && mfa.Enabled && await mfa.EnrolledAsync(user.Id, cancel) && !await mfa.VerifyCodeAsync(user, request.Code, cancel);
        if (password.Succeeded && !codeWrong) return null;
        if (codeWrong) await users.AccessFailedAsync(user);
        audit.Add("PASSKEY_REAUTH_FAILED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        return BadRequest(codeWrong
            ? new ErrorResponse("MFA_CODE_INVALID", "The code is not correct or was already used.")
            : new ErrorResponse("CURRENT_PASSWORD_INCORRECT", "The current password is not correct."));
    }

    private static object View(PasskeyDevice device) => new { id = PasskeyDevice.IdOf(device.CredentialId), name = device.Name, addedAt = device.CreatedAt };

    private void NoStore() => Response.Headers.CacheControl = "no-store";
}
