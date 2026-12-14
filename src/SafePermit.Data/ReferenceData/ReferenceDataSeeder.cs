using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;

namespace SafePermit.Data.ReferenceData;

/// <summary>Stored role keys (roles.key) and the names people see. SYSTEM_ADMIN is created once by the installer and is never assignable.</summary>
public static class RoleKeys
{
    public const string Worker = "WORKER";
    public const string Supervisor = "SITE_SUPERVISOR";
    public const string SafetyOfficer = "SAFETY_MANAGER";
    public const string Admin = "ORG_ADMIN";
    public const string SystemAdmin = "SYSTEM_ADMIN";
    /// <summary>The platform owner (commercial workspace). Created only by the installer command; never a company role and never assignable from the employee form.</summary>
    public const string PlatformOwner = "PLATFORM_OWNER";

    public static readonly IReadOnlyDictionary<string, string> Labels = new Dictionary<string, string>
    {
        [Worker] = "Worker",
        [Supervisor] = "Supervisor",
        [SafetyOfficer] = "Safety Officer",
        [Admin] = "Admin",
        [SystemAdmin] = "Admin",
        [PlatformOwner] = "Platform owner",
    };

    /// <summary>Workspace folder a role opens in the site.</summary>
    public static string? Workspace(string roleKey) => roleKey switch
    {
        Worker => "worker",
        Supervisor => "supervisor",
        SafetyOfficer => "safety",
        Admin or SystemAdmin => "admin",
        PlatformOwner => "platform-owner",
        _ => null,
    };
}

/// <summary>
/// Permission keys. PROPOSED vocabulary derived from the responsibilities in AGENTS.md; review it before relying on it.
/// A permission describes a capability; whether a person may use it on a given company, site, assignment or permit is still checked by the service.
/// </summary>
public static class PermissionKeys
{
    public const string PermitCreate = "permit.create";
    public const string PermitReadOwn = "permit.read.own";
    public const string PermitCorrect = "permit.correct";
    public const string PermitStop = "permit.stop";
    public const string CompletionSubmit = "completion.submit";
    public const string TaskManage = "task.manage";
    public const string PermitReviewSupervisor = "permit.review.supervisor";
    public const string CompletionReview = "completion.review";
    public const string TaskRecommend = "task.recommend";
    public const string PermitReviewSafety = "permit.review.safety";
    public const string SafetyManage = "safety.manage";
    public const string StopResumeDecide = "stop.resume.decide";
    public const string UserManage = "user.manage";
    public const string SiteManage = "site.manage";
    public const string SettingsManage = "settings.manage";
    public const string PermitApproveAdmin = "permit.approve.admin";
    public const string PermitActivate = "permit.activate";
    public const string PermitClose = "permit.close";
    // S5 reference vocabulary only. No role is granted these and no operational handler uses them.
    public const string PermitIssue = "permit.issue";
    public const string PermitAuthorizeStart = "permit.authorize.start";
    public const string PrestartVerify = "prestart.verify";
    public const string IssuerAppoint = "issuer.appoint";

    public static readonly IReadOnlyList<string> StagedReferenceKeys = Array.AsReadOnly(new[]
    {
        PermitIssue, PermitAuthorizeStart, PrestartVerify, IssuerAppoint,
    });
}

/// <summary>Idempotent: inserts missing roles, permissions and links; never deletes or rewrites what an administrator changed.</summary>
public sealed class ReferenceDataSeeder(SafePermitDbContext db)
{
    private static readonly string[] AdminPermissions =
    [
        PermissionKeys.UserManage, PermissionKeys.SiteManage, PermissionKeys.SettingsManage,
        PermissionKeys.PermitApproveAdmin, PermissionKeys.PermitActivate, PermissionKeys.PermitClose,
    ];

    private static readonly (string Key, string Name, string Scope, string Description, string[] Permissions)[] Roles =
    [
        (RoleKeys.Worker, "Worker", "ORGANIZATION", "Prepares and submits own permits, corrects returned permits, stops own active permit, files the final work report.",
            [PermissionKeys.PermitCreate, PermissionKeys.PermitReadOwn, PermissionKeys.PermitCorrect, PermissionKeys.PermitStop, PermissionKeys.CompletionSubmit]),
        (RoleKeys.Supervisor, "Supervisor", "ORGANIZATION", "Assigns named workers to tasks, reviews permits at the supervisor stage, acknowledges final reports.",
            [PermissionKeys.TaskManage, PermissionKeys.PermitReviewSupervisor, PermissionKeys.CompletionReview]),
        (RoleKeys.SafetyOfficer, "Safety Officer", "ORGANIZATION", "Reviews planned hazards and permits at the safety stage, manages safety evidence and controlled resume.",
            [PermissionKeys.TaskRecommend, PermissionKeys.PermitReviewSafety, PermissionKeys.SafetyManage, PermissionKeys.StopResumeDecide]),
        (RoleKeys.Admin, "Admin", "ORGANIZATION", "Manages employees and locations, gives final approval, activates and closes permits.", AdminPermissions),
        (RoleKeys.SystemAdmin, "Admin (installer)", "SYSTEM", "Created once at installation; holds the Admin capabilities and cannot be assigned from the employee form.", AdminPermissions),
        (RoleKeys.PlatformOwner, "Platform owner", "SYSTEM", "Runs the commercial workspace (requests, quotations, agreements, invoices, payments). Has no access to any company's operational data.", []),
    ];

    public async Task<(int RolesAdded, int PermissionsAdded, int LinksAdded)> SeedAsync(CancellationToken cancel = default)
    {
        var existingPermissions = await db.Permissions.ToDictionaryAsync(p => p.Key, cancel);
        var existingRoles = await db.Roles.ToDictionaryAsync(r => r.Key, cancel);
        int rolesAdded = 0, permissionsAdded = 0, linksAdded = 0;

        foreach (var key in Roles.SelectMany(r => r.Permissions).Concat(PermissionKeys.StagedReferenceKeys).Distinct())
        {
            if (existingPermissions.ContainsKey(key)) continue;
            var permission = new Permission { Key = key, Description = key.Replace('.', ' ') };
            db.Permissions.Add(permission);
            existingPermissions[key] = permission;
            permissionsAdded++;
        }

        foreach (var (key, name, scope, description, permissions) in Roles)
        {
            if (!existingRoles.TryGetValue(key, out var role))
            {
                role = new Role { Key = key, Name = name, Scope = scope, Description = description };
                db.Roles.Add(role);
                existingRoles[key] = role;
                rolesAdded++;
            }
            var linked = await db.RolePermissions.Where(l => l.RoleId == role.Id).Select(l => l.PermissionId).ToListAsync(cancel);
            foreach (var permissionKey in permissions)
            {
                var permission = existingPermissions[permissionKey];
                if (linked.Contains(permission.Id)) continue;
                db.RolePermissions.Add(new RolePermission { RoleId = role.Id, PermissionId = permission.Id });
                linksAdded++;
            }
        }

        await db.SaveChangesAsync(cancel);
        return (rolesAdded, permissionsAdded, linksAdded);
    }
}
