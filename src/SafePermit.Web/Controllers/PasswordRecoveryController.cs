using System.ComponentModel.DataAnnotations;
using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Email;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Passkeys;

namespace SafePermit.Web.Controllers;

public sealed record ForgotPasswordRequest([Required, MaxLength(254)] string Email);
public sealed record ResetPasswordRequest([Required, MaxLength(254)] string Email, [Required, MaxLength(2000)] string Token, [Required, MaxLength(256)] string NewPassword);

/// <summary>
/// Self-service password recovery on ASP.NET Core Identity. The reset token is Identity's own data-protection token: it expires (Auth:ResetTokenMinutes, default 30), stops working as
/// soon as the password changes (the security stamp changes), and is delivered only by email inside a link whose token sits in the URL fragment (never sent to a server or written to a log).
/// Asking for a reset always gets the same answer whether or not the account exists, and an account is limited to three reset mails an hour. Any bad token answers the same generic error.
/// </summary>
[ApiController]
[Route("api/auth")]
[AutoValidateAntiforgeryToken]
public sealed class PasswordRecoveryController(UserManager<User> users, SafePermitDbContext db, EmailQueue queue, EmailNotifier notifier, AuditWriter audit, IConfiguration configuration, IHostEnvironment environment, PasskeyService passkeys) : ControllerBase
{
    private const int ResetMailsPerHour = 3;
    private int Minutes => Math.Max(5, configuration.GetValue("Auth:ResetTokenMinutes", 30));

    /// <summary>Lets the sign-in page show "Forgot password?" only when a reset mail can actually be sent, and the fingerprint or face button only where it is on.</summary>
    [HttpGet("capabilities")]
    [AllowAnonymous]
    public IActionResult Capabilities() => Ok(new { passwordRecovery = queue.Enabled && PublicLinks.Base(configuration, environment, Request) is not null, passkeys = passkeys.Enabled });

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.RecoveryRateLimit)]
    public async Task<IActionResult> Forgot([FromBody] ForgotPasswordRequest request, CancellationToken cancel)
    {
        var email = (request.Email ?? "").Trim();
        if (!ModelState.IsValid || !System.Net.Mail.MailAddress.TryCreate(email, out _)) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Enter a valid email address."));
        var baseUrl = PublicLinks.Base(configuration, environment, Request);
        if (queue.Enabled && baseUrl is not null)
        {
            var user = await users.FindByEmailAsync(email);
            if (user is { Status: "ACTIVE", DeletedAt: null, Email: not null })
            {
                var since = DateTime.UtcNow.AddHours(-1);
                var recent = await db.EmailOutbox.CountAsync(e => e.Kind == "PASSWORD_RESET" && e.ToAddress == user.Email && e.CreatedAt > since, cancel);
                if (recent < ResetMailsPerHour)
                {
                    var token = await users.GeneratePasswordResetTokenAsync(user);
                    // The platform owner signs in on another page than company staff: the link says where to go back to. It is mailed to the account itself only.
                    var owner = await db.UserRoles.AnyAsync(ur => ur.UserId == user.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner), cancel);
                    var link = $"{baseUrl}/auth/reset-password/#token={Uri.EscapeDataString(token)}&email={Uri.EscapeDataString(user.Email)}{(owner ? "&from=owner" : "")}";
                    var (subject, body) = EmailTemplates.PasswordReset(link, Minutes);
                    await queue.AddAsync("PASSWORD_RESET", user.Email, subject, body, "pwreset:" + user.Id + ":" + Guid.NewGuid().ToString("N"), cancel);
                    audit.Add("PASSWORD_RESET_REQUESTED", user.Id, "user", user.Id);
                    await db.SaveChangesAsync(cancel);
                }
            }
        }
        // Identical answer in every case (unknown address, inactive account, throttled, email switched off).
        return Accepted(new { status = "accepted" });
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.RecoveryRateLimit)]
    public async Task<IActionResult> Reset([FromBody] ResetPasswordRequest request, CancellationToken cancel)
    {
        var invalid = new ErrorResponse("INVALID_OR_EXPIRED_LINK", "This reset link is not valid or has expired. Ask for a new one.");
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Enter your email, the reset link and a new password."));
        var user = await users.FindByEmailAsync(request.Email.Trim());
        if (user is null || user.Status != "ACTIVE" || user.DeletedAt is not null)
        {
            users.PasswordHasher.HashPassword(new User(), request.NewPassword); // comparable work for an unknown address
            return BadRequest(invalid);
        }
        var result = await passkeys.ResetPasswordAsync(user, request.Token, request.NewPassword, user.Id, cancel);
        if (!result.Succeeded)
        {
            // The password rules are only reached after the token was accepted, so reporting them tells nothing to someone without a valid link.
            var policy = result.Errors.Where(e => e.Code.StartsWith("Password", StringComparison.Ordinal)).ToList();
            if (policy.Count > 0 && result.Errors.All(e => e.Code.StartsWith("Password", StringComparison.Ordinal)))
                return BadRequest(new ErrorResponse("PASSWORD_REJECTED", string.Join(" ", policy.Select(e => e.Description))));
            audit.Add("PASSWORD_RESET_REFUSED", user.Id, "user", user.Id);
            await db.SaveChangesAsync(cancel);
            return BadRequest(invalid);
        }
        await users.ResetAccessFailedCountAsync(user);
        await users.SetLockoutEndDateAsync(user, null);
        user.MustChangePassword = false; user.PasswordChangedAt = DateTime.UtcNow; user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("PASSWORD_RESET_COMPLETED", user.Id, "user", user.Id);
        await notifier.PasswordChangedAsync(user, "self");
        await db.SaveChangesAsync(cancel);
        return NoContent();
    }
}

public sealed record SummaryView(bool Enabled, int Pending, int SentLast24h, int DeadLast24h);

/// <summary>For the company Admin: is outgoing mail working? No addresses or message text are shown.</summary>
[ApiController]
[Route("api/admin/email")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.Admin)]
public sealed class EmailAdminController(SafePermitDbContext db, EmailQueue queue, UserManager<User> users) : ControllerBase
{
    [HttpGet("summary")]
    public async Task<IActionResult> Summary(CancellationToken cancel)
    {
        var since = DateTime.UtcNow.AddHours(-24);
        return Ok(new SummaryView(queue.Enabled,
            await db.EmailOutbox.CountAsync(e => e.Status == "PENDING", cancel),
            await db.EmailOutbox.CountAsync(e => e.Status == "SENT" && e.SentAt > since, cancel),
            await db.EmailOutbox.CountAsync(e => e.Status == "DEAD" && e.CreatedAt > since, cancel)));
    }

    /// <summary>Queues a test message to the signed-in Admin's own address (once per minute) so a new provider setup can be checked end to end.</summary>
    [HttpPost("test")]
    public async Task<IActionResult> Test(CancellationToken cancel)
    {
        if (!queue.Enabled) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("EMAIL_NOT_CONFIGURED", "Outgoing email is not configured on this server."));
        var user = await users.GetUserAsync(User);
        if (user?.Email is null) return Unauthorized();
        var (subject, body) = EmailTemplates.Test();
        var minute = DateTime.UtcNow.ToString("yyyyMMddHHmm", CultureInfo.InvariantCulture);
        var queued = await queue.AddAndSaveAsync("TEST", user.Email, subject, body, $"test:{user.Id}:{minute}", cancel);
        return Accepted(new { status = queued ? "queued" : "already-queued" });
    }
}
