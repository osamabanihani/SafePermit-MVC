using System.ComponentModel.DataAnnotations;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;
using SafePermit.Web.Security.Passkeys;

namespace SafePermit.Web.Controllers;

public sealed record CreateUserRequest(
    [Required, StringLength(160, MinimumLength = 3)] string FullName,
    [Required, EmailAddress, MaxLength(254)] string Email,
    [Required] string Role,
    string? SiteId,
    [StringLength(20)] string? EmployeeNumber,
    [StringLength(40)] string? Phone,
    [StringLength(120)] string? JobTitle,
    string? Status);
public sealed record UpdateUserRequest(
    [Required, StringLength(160, MinimumLength = 3)] string FullName,
    [Required] string Role,
    string? SiteId,
    [StringLength(20)] string? EmployeeNumber,
    [StringLength(40)] string? Phone,
    [StringLength(120)] string? JobTitle,
    [Required] string Status);
public sealed record ChangeRoleRequest([Required] string Role, string? SiteId);
public sealed record SetStatusRequest([Required] string Status);
public sealed record UserView(string Id, string FullName, string Email, string Status, bool MustChangePassword, DateTime CreatedAt, DateTime? LastLoginAt,
    IReadOnlyList<RoleView> Roles, string? EmployeeNumber, string? Phone, string? JobTitle, string? SiteId, string? SiteName);
public sealed record CreatedUserResponse(UserView User, string TemporaryPassword);

/// <summary>
/// Employee administration for the one company of this installation. The employee form never carries a company id: ownership of a
/// site-scoped role is derived from the site record. Exactly four roles are assignable; SYSTEM_ADMIN is created once by the installer.
/// A temporary password is shown once, in the response only, and is never stored or logged in clear. The sign-in email cannot be changed here.
/// </summary>
[ApiController]
[Route("api/admin/users")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.UserAdmin)]
public sealed partial class UsersController(UserManager<User> users, SafePermitDbContext db, AccessContext access, OrganizationProvider organizations, AuditWriter audit, PasskeyService passkeys, SafePermit.Web.Email.EmailNotifier notifier) : ControllerBase
{
    private static readonly string[] Assignable = [RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin];
    private static readonly string[] Statuses = ["ACTIVE", "INACTIVE", "BLOCKED"];

    [GeneratedRegex(@"^\d{7,15}$")]
    private static partial Regex PhoneDigits();

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] string? q, [FromQuery] string? role, [FromQuery] string? status, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken cancel = default)
    {
        pageSize = Math.Clamp(pageSize, 1, 500);
        // The platform owner belongs to the commercial workspace, not to this company: never listed here.
        var query = db.Users.AsNoTracking().Where(u => u.DeletedAt == null
            && !db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner)));
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim();
            query = query.Where(u => u.FullName.Contains(term) || u.Email!.Contains(term)
                || db.OrganizationMemberships.Any(m => m.UserId == u.Id && m.EmployeeNumber != null && m.EmployeeNumber.Contains(term)));
        }
        if (!string.IsNullOrWhiteSpace(status)) query = query.Where(u => u.Status == status);
        if (!string.IsNullOrWhiteSpace(role))
            query = query.Where(u => db.UserRoles.Any(ur => ur.UserId == u.Id && ur.Role.Key == role)
                || db.OrganizationMemberships.Any(m => m.UserId == u.Id && m.Status == "ACTIVE" && db.MembershipRoles.Any(mr => mr.MembershipId == m.Id && mr.Role.Key == role)));
        var total = await query.CountAsync(cancel);
        var rows = await query.OrderBy(u => u.FullName).ThenBy(u => u.Email).ThenBy(u => u.Id).Skip((Math.Max(page, 1) - 1) * pageSize).Take(pageSize).ToListAsync(cancel);
        var views = new List<UserView>();
        foreach (var user in rows) views.Add(await ViewAsync(user, cancel));
        return Ok(new { total, page = Math.Max(page, 1), pageSize, items = views });
    }

    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "A name (3 or more characters), a valid email and a role are required."));
        var problem = await ValidateProfileAsync(request.Role, request.SiteId, request.Phone, request.EmployeeNumber, request.Status ?? "ACTIVE", null, cancel);
        if (problem.Error is not null) return problem.Error;
        var email = request.Email.Trim();
        if (await users.FindByEmailAsync(email) is not null) return Conflict(new ErrorResponse("EMAIL_IN_USE", "An account with this email already exists."));
        var role = await db.Roles.SingleOrDefaultAsync(r => r.Key == request.Role, cancel);
        if (role is null) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("REFERENCE_DATA_MISSING", "Roles are not set up. Run the installer command --seed-reference-data."));
        var actorId = users.GetUserId(User)!;

        var password = GenerateTemporaryPassword();
        var user = new User
        {
            UserName = email, Email = email, FullName = request.FullName.Trim(), Status = problem.Status!, MustChangePassword = true, LockoutEnabled = true,
            Phone = Clean(request.Phone), JobTitle = Clean(request.JobTitle),
        };
        var strategy = db.Database.CreateExecutionStrategy();
        IdentityResult result = IdentityResult.Success;
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancel);
            result = await users.CreateAsync(user, password);
            if (!result.Succeeded) return;
            await SetGrantsAsync(user.Id, role, problem.Site, Clean(request.EmployeeNumber), actorId, cancel);
            audit.Add("USER_CREATED", actorId, "user", user.Id, $"{{\"role\":\"{request.Role}\"}}");
            await notifier.AccountCreatedAsync(user);
            await db.SaveChangesAsync(cancel);
            await transaction.CommitAsync(cancel);
        });
        if (!result.Succeeded) return BadRequest(new ErrorResponse("USER_REJECTED", string.Join(" ", result.Errors.Select(e => e.Description))));
        Response.Headers.CacheControl = "no-store";
        return Created($"/api/admin/users/{user.Id}", new CreatedUserResponse(await ViewAsync(user, cancel), password));
    }

    /// <summary>Edits profile, role, site and status together. The sign-in email is not editable. SYSTEM_ADMIN accounts and the caller's own account are protected (the caller is always an active Admin, so the company can never be left without one through this API).</summary>
    [HttpPut("{id}")]
    public async Task<IActionResult> Update(string id, [FromBody] UpdateUserRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "A name (3 or more characters), a role and a status are required."));
        var guard = await GuardTargetAsync(id, cancel);
        if (guard.Error is not null) return guard.Error;
        var user = guard.Target!;
        var problem = await ValidateProfileAsync(request.Role, request.SiteId, request.Phone, request.EmployeeNumber, request.Status, user.Id, cancel);
        if (problem.Error is not null) return problem.Error;
        var role = await db.Roles.SingleAsync(r => r.Key == request.Role, cancel);
        var actorId = users.GetUserId(User)!;
        var previous = (user.Status, await new AccessContext(db).GrantsAsync(user.Id, cancel));

        var strategy = db.Database.CreateExecutionStrategy();
        await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync(cancel);
            user.FullName = request.FullName.Trim();
            user.Phone = Clean(request.Phone);
            user.JobTitle = Clean(request.JobTitle);
            user.Status = problem.Status!;
            user.UpdatedAt = DateTime.UtcNow;
            await users.UpdateAsync(user);
            await SetGrantsAsync(user.Id, role, problem.Site, Clean(request.EmployeeNumber), actorId, cancel);
            audit.Add("USER_UPDATED", actorId, "user", user.Id, $"{{\"role\":\"{request.Role}\",\"status\":\"{problem.Status}\"}}");
            await db.SaveChangesAsync(cancel);
            await transaction.CommitAsync(cancel);
        });
        // Role or status changes end the account's sessions; a profile-only edit does not.
        var grantsAfter = await new AccessContext(db).GrantsAsync(user.Id, cancel);
        if (previous.Status != user.Status || !previous.Item2.Select(g => (g.RoleKey, g.SiteId)).OrderBy(x => x).SequenceEqual(grantsAfter.Select(g => (g.RoleKey, g.SiteId)).OrderBy(x => x)))
            await users.UpdateSecurityStampAsync(user);
        return Ok(await ViewAsync(user, cancel));
    }

    /// <summary>Replaces the account's product role (company-wide, or limited to one site for the operational roles).</summary>
    [HttpPut("{id}/role")]
    public async Task<IActionResult> ChangeRole(string id, [FromBody] ChangeRoleRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || !Assignable.Contains(request.Role)) return BadRequest(new ErrorResponse("ROLE_NOT_ASSIGNABLE", "Choose Worker, Supervisor, Safety Officer or Admin."));
        var guard = await GuardTargetAsync(id, cancel);
        if (guard.Error is not null) return guard.Error;
        var problem = await ValidateProfileAsync(request.Role, request.SiteId, null, null, guard.Target!.Status, id, cancel);
        if (problem.Error is not null) return problem.Error;
        var role = await db.Roles.SingleAsync(r => r.Key == request.Role, cancel);
        var actorId = users.GetUserId(User)!;
        await SetGrantsAsync(id, role, problem.Site, null, actorId, cancel);
        audit.Add("USER_ROLE_CHANGED", actorId, "user", id, $"{{\"role\":\"{request.Role}\"}}");
        await db.SaveChangesAsync(cancel);
        await users.UpdateSecurityStampAsync(guard.Target!);
        return Ok(await ViewAsync(guard.Target!, cancel));
    }

    [HttpPut("{id}/status")]
    public async Task<IActionResult> SetStatus(string id, [FromBody] SetStatusRequest request, CancellationToken cancel)
    {
        if (!ModelState.IsValid || !Statuses.Contains(request.Status)) return BadRequest(new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE, INACTIVE or BLOCKED."));
        var guard = await GuardTargetAsync(id, cancel);
        if (guard.Error is not null) return guard.Error;
        var user = guard.Target!;
        user.Status = request.Status;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        // A new security stamp ends every cookie the account holds.
        await users.UpdateSecurityStampAsync(user);
        audit.Add("USER_STATUS_" + request.Status, users.GetUserId(User), "user", id);
        await db.SaveChangesAsync(cancel);
        return Ok(await ViewAsync(user, cancel));
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(string id, CancellationToken cancel)
    {
        var guard = await GuardTargetAsync(id, cancel);
        if (guard.Error is not null) return guard.Error;
        var user = guard.Target!;
        var password = GenerateTemporaryPassword();
        var token = await users.GeneratePasswordResetTokenAsync(user);
        var result = await passkeys.ResetPasswordAsync(user, token, password, users.GetUserId(User), cancel);
        if (!result.Succeeded) return BadRequest(new ErrorResponse("PASSWORD_REJECTED", string.Join(" ", result.Errors.Select(e => e.Description))));
        user.MustChangePassword = true;
        user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        await users.ResetAccessFailedCountAsync(user);
        await users.SetLockoutEndDateAsync(user, null);
        audit.Add("USER_PASSWORD_RESET", users.GetUserId(User), "user", id);
        await notifier.PasswordChangedAsync(user, "admin");
        await db.SaveChangesAsync(cancel);
        Response.Headers.CacheControl = "no-store";
        return Ok(new CreatedUserResponse(await ViewAsync(user, cancel), password));
    }

    private sealed record Guarded(User? Target, IActionResult? Error);
    private sealed record Checked(IActionResult? Error, string? Status, Site? Site);

    private async Task<Guarded> GuardTargetAsync(string id, CancellationToken cancel)
    {
        var target = await users.FindByIdAsync(id);
        if (target is null || target.DeletedAt is not null) return new(null, NotFound(new ErrorResponse("USER_NOT_FOUND", "No such account.")));
        if (target.Id == users.GetUserId(User)) return new(null, BadRequest(new ErrorResponse("OWN_ACCOUNT", "You cannot change your own account here.")));
        var grants = await access.GrantsAsync(target.Id, cancel);
        if (grants.Any(g => g.RoleKey == RoleKeys.PlatformOwner)) return new(null, NotFound(new ErrorResponse("USER_NOT_FOUND", "No such account.")));
        if (grants.Any(g => g.RoleKey == RoleKeys.SystemAdmin)) return new(null, StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("INSTALLER_ACCOUNT", "The installer administrator cannot be changed here.")));
        return new(target, null);
    }

    private async Task<Checked> ValidateProfileAsync(string role, string? siteId, string? phone, string? employeeNumber, string status, string? ownUserId, CancellationToken cancel)
    {
        if (!Assignable.Contains(role)) return new(BadRequest(new ErrorResponse("ROLE_NOT_ASSIGNABLE", "Choose Worker, Supervisor, Safety Officer or Admin.")), null, null);
        status = status.ToUpperInvariant();
        if (!Statuses.Contains(status)) return new(BadRequest(new ErrorResponse("INVALID_STATUS", "Status must be ACTIVE, INACTIVE or BLOCKED.")), null, null);
        if (!string.IsNullOrWhiteSpace(phone) && !PhoneDigits().IsMatch(Regex.Replace(phone, @"[\s()+-]", "")))
            return new(BadRequest(new ErrorResponse("INVALID_PHONE", "Enter a valid phone number (7 to 15 digits).")), null, null);
        Site? site = null;
        if (!string.IsNullOrWhiteSpace(siteId))
        {
            if (role == RoleKeys.Admin) return new(BadRequest(new ErrorResponse("ADMIN_NOT_SITE_SCOPED", "An Admin works for the whole company, not one site.")), null, null);
            site = await db.Sites.SingleOrDefaultAsync(s => s.Id == siteId && s.Status == "ACTIVE", cancel);
            if (site is null) return new(BadRequest(new ErrorResponse("SITE_NOT_AVAILABLE", "The selected site does not exist or is not active.")), null, null);
        }
        var number = Clean(employeeNumber);
        if (number is not null && await db.OrganizationMemberships.AnyAsync(m => m.EmployeeNumber == number && m.UserId != ownUserId, cancel))
            return new(Conflict(new ErrorResponse("EMPLOYEE_NUMBER_IN_USE", "This employee ID already exists.")), null, null);
        return new(null, status, site);
    }

    /// <summary>
    /// Makes the account hold exactly one product role: company-wide (a user_roles row) or limited to one site (a membership of the site's
    /// organization plus a membership_roles row). Only differences are written, so an unchanged grant is never deleted and re-added. Memberships and
    /// employee numbers stay.
    /// </summary>
    private async Task SetGrantsAsync(string userId, Role role, Site? site, string? employeeNumber, string actorId, CancellationToken cancel)
    {
        var assignable = await db.Roles.Where(r => Assignable.Contains(r.Key)).Select(r => r.Id).ToListAsync(cancel);

        var companyWide = await db.UserRoles.Where(ur => ur.UserId == userId && assignable.Contains(ur.RoleId)).ToListAsync(cancel);
        var keepCompanyWide = site is null ? companyWide.FirstOrDefault(ur => ur.RoleId == role.Id) : null;
        db.UserRoles.RemoveRange(companyWide.Where(ur => ur != keepCompanyWide));
        if (site is null && keepCompanyWide is null) db.UserRoles.Add(new UserRole { UserId = userId, RoleId = role.Id, GrantedById = actorId });

        var organizationId = site?.OrganizationId ?? (employeeNumber is not null ? (await organizations.GetOrCreateAsync(cancel)).Id : null);
        var membershipIds = await db.OrganizationMemberships.Where(m => m.UserId == userId).Select(m => m.Id).ToListAsync(cancel);
        var scoped = await db.MembershipRoles.Where(mr => membershipIds.Contains(mr.MembershipId) && assignable.Contains(mr.RoleId)).ToListAsync(cancel);
        var keepScoped = site is null ? null : scoped.FirstOrDefault(mr => mr.RoleId == role.Id && mr.SiteId == site.Id);
        db.MembershipRoles.RemoveRange(scoped.Where(mr => mr != keepScoped));

        if (organizationId is null) return;
        var membership = await db.OrganizationMemberships.SingleOrDefaultAsync(m => m.UserId == userId && m.OrganizationId == organizationId, cancel)
            ?? db.OrganizationMemberships.Add(new OrganizationMembership { UserId = userId, OrganizationId = organizationId }).Entity;
        if (employeeNumber is not null) membership.EmployeeNumber = employeeNumber;
        if (site is not null && keepScoped is null) db.MembershipRoles.Add(new MembershipRole { MembershipId = membership.Id, RoleId = role.Id, SiteId = site.Id, GrantedById = actorId });
    }

    private static string? Clean(string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();

    private async Task<UserView> ViewAsync(User user, CancellationToken cancel)
    {
        var grants = await new AccessContext(db).GrantsAsync(user.Id, cancel);
        var roles = grants.Select(g => g.RoleKey).Distinct().Where(RoleKeys.Labels.ContainsKey).Select(k => new RoleView(k, RoleKeys.Labels[k])).ToList();
        var employeeNumber = await db.OrganizationMemberships.Where(m => m.UserId == user.Id && m.EmployeeNumber != null).Select(m => m.EmployeeNumber).FirstOrDefaultAsync(cancel);
        var siteId = grants.Select(g => g.SiteId).FirstOrDefault(s => s is not null);
        var siteName = siteId is null ? null : await db.Sites.Where(s => s.Id == siteId).Select(s => s.Name).FirstOrDefaultAsync(cancel);
        return new UserView(user.Id, user.FullName, user.Email ?? "", user.Status, user.MustChangePassword, user.CreatedAt, user.LastLoginAt, roles, employeeNumber, user.Phone, user.JobTitle, siteId, siteName);
    }

    /// <summary>12 random characters with an uppercase letter and a digit, from a cryptographic generator.</summary>
    internal static string GenerateTemporaryPassword()
    {
        const string upper = "ABCDEFGHJKLMNPQRSTUVWXYZ", lower = "abcdefghijkmnopqrstuvwxyz", digits = "23456789", all = upper + lower + digits;
        var chars = new List<char> { upper[RandomNumberGenerator.GetInt32(upper.Length)], digits[RandomNumberGenerator.GetInt32(digits.Length)] };
        while (chars.Count < 12) chars.Add(all[RandomNumberGenerator.GetInt32(all.Length)]);
        for (var i = chars.Count - 1; i > 0; i--) { var j = RandomNumberGenerator.GetInt32(i + 1); (chars[i], chars[j]) = (chars[j], chars[i]); }
        return new string([.. chars]);
    }
}
