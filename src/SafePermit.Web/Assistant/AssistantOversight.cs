using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Assistant;

/// <summary>
/// What an account oversees: the sites where it is a safety officer or administrator (null means every site), and the permits it
/// supervises. <see cref="Permits"/> is narrowed from what the account reads, so nothing is counted that its own lists would not show.
/// </summary>
internal sealed record AssistantOversight(string UserId, IReadOnlySet<string>? Sites, bool Supervisor, bool Admin, bool Safety, IQueryable<Permit> Permits)
{
    public bool Officer => Sites is null || Sites.Count > 0;

    public string PermitPage(Permit p) => PermitPage(p.PermitNumber, p.Status, p.RequestedById, p.SupervisorId);

    public string PermitPage(string number, string status, string requestedBy, string? supervisedBy) =>
        AssistantRecords.PermitUrl(number, status, requestedBy, supervisedBy, UserId, Supervisor, Admin, Safety);

    /// <summary>Null when the account does not oversee any work.</summary>
    public static async Task<AssistantOversight?> ForAsync(SafePermitDbContext db, AccessContext access, string userId, CancellationToken cancel)
    {
        var sites = await RecordScope.OversightSitesAsync(access, userId, cancel);
        var supervisor = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        if (sites is { Count: 0 } && !supervisor) return null;
        if (await RecordScope.PermitsAsync(db, access, userId, cancel) is not { } readable) return null;
        var admin = await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null;
        var safety = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel) is not { Count: 0 };

        var all = sites is null;
        var overseen = sites?.ToList() ?? [];
        var permits = readable.Where(p => all || overseen.Contains(p.SiteId) || (supervisor && p.SupervisorId == userId));
        return new(userId, sites, supervisor, admin, safety, permits);
    }
}
