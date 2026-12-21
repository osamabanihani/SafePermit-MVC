using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

/// <summary>
/// Which permits and tasks an account may see. The one definition for the lists, the pages and the assistant, so none of them can reach a
/// record the others would not show. Null means the account holds no role that reads that kind of record.
/// </summary>
public static class RecordScope
{
    /// <summary>The sites whose safety records an account oversees: a Safety Officer's own, every site (null) for a company Admin, none for others.</summary>
    public static async Task<IReadOnlySet<string>?> OversightSitesAsync(AccessContext access, string userId, CancellationToken cancel)
    {
        if (await access.SiteScopeAsync(userId, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(userId, RoleKeys.SystemAdmin, cancel) is null) return null;
        return await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel);
    }

    /// <summary>A Safety Officer sees every permit at their sites except other people's drafts; company-wide (scope null) means every site.</summary>
    public static async Task<IQueryable<Permit>?> PermitsAsync(SafePermitDbContext db, AccessContext access, string userId, CancellationToken cancel)
    {
        var me = userId;
        var safety = await access.SiteScopeAsync(me, RoleKeys.SafetyOfficer, cancel);
        var admin = await access.SiteScopeAsync(me, RoleKeys.Admin, cancel) is null || await access.SiteScopeAsync(me, RoleKeys.SystemAdmin, cancel) is null;
        var supervises = await access.SiteScopeAsync(me, RoleKeys.Supervisor, cancel) is not { Count: 0 };
        var works = await access.SiteScopeAsync(me, RoleKeys.Worker, cancel) is not { Count: 0 };
        if (!admin && safety is { Count: 0 } && !supervises && !works) return null;
        var safetyOn = safety is not { Count: 0 }; var safetyAll = safety is null; var safetySites = safety?.ToList() ?? [];
        return db.Permits.AsNoTracking().Where(p =>
                admin
                || (works && p.RequestedById == me)
                || (supervises && p.SupervisorId == me)
                || (safetyOn && p.Status != PermitStatus.Draft && (safetyAll || safetySites.Contains(p.SiteId))));
    }

    /// <summary>A worker sees the released tasks they are named on, a supervisor their own tasks.</summary>
    public static async Task<IQueryable<WorkTask>?> OwnTasksAsync(SafePermitDbContext db, AccessContext access, string userId, CancellationToken cancel)
    {
        var supervisorScope = await access.SiteScopeAsync(userId, RoleKeys.Supervisor, cancel);
        var isWorker = (await access.SiteScopeAsync(userId, RoleKeys.Worker, cancel)) is not { Count: 0 };
        var isSupervisor = supervisorScope is not { Count: 0 };
        if (!isWorker && !isSupervisor) return null;
        var me = userId;
        return db.Tasks.AsNoTracking().Where(t => (isSupervisor && t.SupervisorId == me) || (isWorker && t.Stage == "RELEASED" && db.TaskWorkers.Any(w => w.TaskId == t.Id && w.WorkerId == me)));
    }

    /// <summary>The tasks waiting for a Safety Officer's recommendation, at their sites.</summary>
    public static async Task<IQueryable<WorkTask>?> SafetyQueueAsync(SafePermitDbContext db, AccessContext access, string userId, CancellationToken cancel)
    {
        var scope = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel);
        if (scope is { Count: 0 }) return null;
        var tasks = db.Tasks.AsNoTracking().Where(t => t.Stage == "AWAITING_SAFETY");
        return scope is null ? tasks : tasks.Where(t => scope.Contains(t.SiteId));
    }
}
