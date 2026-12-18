using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Security;

public static class Policies
{
    /// <summary>Signed in with an active account. Allowed while the first-login password change is still pending.</summary>
    public const string SignedIn = "SignedIn";
    public const string Worker = "Worker";
    public const string Supervisor = "Supervisor";
    public const string SafetyOfficer = "SafetyOfficer";
    public const string Admin = "Admin";
    /// <summary>Admin who also holds the user.manage permission (employee administration).</summary>
    public const string UserAdmin = "UserAdmin";
    /// <summary>Admin who also holds site.manage (sites, areas).</summary>
    public const string SiteAdmin = "SiteAdmin";
    /// <summary>Admin who also holds settings.manage (permit types, company settings).</summary>
    public const string SettingsAdmin = "SettingsAdmin";
    /// <summary>Any active account with a live role grant of the four product roles (read-only company reference data).</summary>
    public const string AnyRole = "AnyRole";
    /// <summary>The platform owner of the commercial workspace. A company Admin is never a platform owner.</summary>
    public const string PlatformOwner = "PlatformOwner";

    /// <summary>The usage assistant: any signed-in role, the platform owner included, after the first-login password change.</summary>
    public const string Assistant = "Assistant";

    public static string? ForWorkspace(string name) => name switch
    {
        "worker" => Worker,
        "supervisor" => Supervisor,
        "safety" => SafetyOfficer,
        "admin" => Admin,
        "platform-owner" => PlatformOwner,
        _ => null,
    };
}

public sealed record RoleGrant(string RoleKey, string? SiteId);

public enum AccessProblem { None, NotSignedIn, AccountInactive, PasswordChangeRequired, MissingRole }

/// <summary>
/// Everything that decides access is read from SQL on each request: account status, the first-login password flag and the live role
/// grants. Nothing the browser stores or sends (role words, URLs, workspace choice) is trusted. Cached per request only.
/// </summary>
public sealed class AccessContext(SafePermitDbContext db)
{
    private sealed record Snapshot(string Id, string Status, DateTime? DeletedAt, bool MustChangePassword, DateTimeOffset? LockoutEnd);

    private readonly Dictionary<string, Snapshot?> _users = [];
    private readonly Dictionary<string, IReadOnlyList<RoleGrant>> _grants = [];

    private async Task<Snapshot?> UserAsync(string userId, CancellationToken cancel)
    {
        if (_users.TryGetValue(userId, out var cached)) return cached;
        var found = await db.Users.AsNoTracking().Where(u => u.Id == userId)
            .Select(u => new Snapshot(u.Id, u.Status, u.DeletedAt, u.MustChangePassword, u.LockoutEnd)).SingleOrDefaultAsync(cancel);
        return _users[userId] = found;
    }

    public async Task<IReadOnlyList<RoleGrant>> GrantsAsync(string userId, CancellationToken cancel = default)
    {
        if (_grants.TryGetValue(userId, out var cached)) return cached;
        // Company-wide grants. A SYSTEM-scoped role counts only through this table.
        var company = await (from ur in db.UserRoles
                             join r in db.Roles on ur.RoleId equals r.Id
                             where ur.UserId == userId
                             select new RoleGrant(r.Key, null)).ToListAsync(cancel);
        // Organization grants need an active membership in an active organization; a site-scoped one also needs an active site of that organization.
        var scoped = await (from m in db.OrganizationMemberships
                            join o in db.Organizations on m.OrganizationId equals o.Id
                            join mr in db.MembershipRoles on m.Id equals mr.MembershipId
                            join r in db.Roles on mr.RoleId equals r.Id
                            join s in db.Sites on mr.SiteId equals s.Id into sites
                            from site in sites.DefaultIfEmpty()
                            where m.UserId == userId && m.Status == "ACTIVE" && o.Status == "ACTIVE"
                                  && r.Scope == "ORGANIZATION"
                                  && (mr.SiteId == null || (site.Status == "ACTIVE" && site.OrganizationId == m.OrganizationId))
                            select new RoleGrant(r.Key, mr.SiteId)).ToListAsync(cancel);
        return _grants[userId] = [.. company, .. scoped];
    }

    /// <summary>
    /// Where a role applies for this account: null = the whole company (a company-wide grant exists), otherwise the ids of the sites its
    /// site-scoped grants cover. An empty set means the account does not hold the role at all.
    /// </summary>
    public async Task<IReadOnlySet<string>?> SiteScopeAsync(string userId, string roleKey, CancellationToken cancel = default)
    {
        var grants = (await GrantsAsync(userId, cancel)).Where(g => g.RoleKey == roleKey).ToList();
        if (grants.Count == 0) return new HashSet<string>();
        if (grants.Any(g => g.SiteId is null)) return null;
        return grants.Select(g => g.SiteId!).ToHashSet();
    }

    /// <summary>True when a company-wide or live membership grant of the user carries the permission through role_permissions.</summary>
    public async Task<bool> HasPermissionAsync(string userId, string permissionKey, bool companyWideOnly, CancellationToken cancel = default)
    {
        var grants = await GrantsAsync(userId, cancel);
        var roleKeys = grants.Where(g => !companyWideOnly || g.SiteId is null).Select(g => g.RoleKey).Distinct().ToList();
        if (roleKeys.Count == 0) return false;
        return await (from rp in db.RolePermissions
                      join r in db.Roles on rp.RoleId equals r.Id
                      join p in db.Permissions on rp.PermissionId equals p.Id
                      where roleKeys.Contains(r.Key) && p.Key == permissionKey
                      select rp.RoleId).AnyAsync(cancel);
    }

    public async Task<AccessProblem> CheckAsync(ClaimsPrincipal principal, string[] roleKeys, bool companyWideOnly, bool allowPasswordChangePending, string? permission = null, CancellationToken cancel = default)
    {
        var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier);
        if (principal.Identity?.IsAuthenticated != true || string.IsNullOrEmpty(userId)) return AccessProblem.NotSignedIn;
        var user = await UserAsync(userId, cancel);
        if (user is null || user.DeletedAt is not null || user.Status != "ACTIVE") return AccessProblem.AccountInactive;
        if (user.MustChangePassword && !allowPasswordChangePending) return AccessProblem.PasswordChangeRequired;
        if (roleKeys.Length == 0) return AccessProblem.None;
        var grants = await GrantsAsync(userId, cancel);
        var ok = grants.Any(g => roleKeys.Contains(g.RoleKey) && (!companyWideOnly || g.SiteId is null));
        if (ok && permission is not null) ok = await HasPermissionAsync(userId, permission, companyWideOnly, cancel);
        return ok ? AccessProblem.None : AccessProblem.MissingRole;
    }
}

public sealed class AccessRequirement(string[] roleKeys, bool companyWideOnly = false, bool allowPasswordChangePending = false, string? permission = null) : IAuthorizationRequirement
{
    public string? Permission { get; } = permission;
    public string[] RoleKeys { get; } = roleKeys;
    public bool CompanyWideOnly { get; } = companyWideOnly;
    public bool AllowPasswordChangePending { get; } = allowPasswordChangePending;
}

public sealed class AccessHandler(AccessContext access) : AuthorizationHandler<AccessRequirement>
{
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, AccessRequirement requirement)
    {
        var problem = await access.CheckAsync(context.User, requirement.RoleKeys, requirement.CompanyWideOnly, requirement.AllowPasswordChangePending, requirement.Permission);
        if (problem == AccessProblem.None) context.Succeed(requirement);
        else context.Fail(new AuthorizationFailureReason(this, problem.ToString()));
    }
}
