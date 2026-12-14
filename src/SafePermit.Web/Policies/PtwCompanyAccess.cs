using System.Security.Claims;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.PolicyRecords;

/// <summary>Resolve the installation company server-side; a foreign company's Admin grant is not sufficient.</summary>
public sealed class PtwCompanyAccess(SafePermitDbContext db, OrganizationProvider organizations, AccessContext access)
{
    private static readonly string[] AdminRoles = [RoleKeys.Admin, RoleKeys.SystemAdmin];
    public async Task<bool> MayReadAsync(ClaimsPrincipal principal, CancellationToken cancel)
    {
        if (await access.CheckAsync(principal, AdminRoles, companyWideOnly: true, allowPasswordChangePending: false,
                permission: PermissionKeys.SettingsManage, cancel: cancel) != AccessProblem.None) return false;
        var userId = principal.FindFirstValue(ClaimTypes.NameIdentifier)!;
        if ((await access.GrantsAsync(userId, cancel)).Any(grant => grant.RoleKey == RoleKeys.PlatformOwner)) return false;
        var company = await organizations.FindAsync(cancel);
        if (company != null && company.Status != "ACTIVE") return false;
        if (await (from grant in db.UserRoles join role in db.Roles on grant.RoleId equals role.Id
                   where grant.UserId == userId && AdminRoles.Contains(role.Key) select grant.RoleId).AnyAsync(cancel)) return true;
        if (company == null) return false;
        return await (from membership in db.OrganizationMemberships
                      join grant in db.MembershipRoles on membership.Id equals grant.MembershipId
                      join role in db.Roles on grant.RoleId equals role.Id
                      where membership.UserId == userId && membership.OrganizationId == company.Id && membership.Status == "ACTIVE"
                          && grant.SiteId == null && role.Scope == "ORGANIZATION" && role.Key == RoleKeys.Admin
                      select membership.Id).AnyAsync(cancel);
    }
}
