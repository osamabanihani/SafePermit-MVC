using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Permits;

public static class SafetyStatus
{
    public const string Pending = "PENDING", Verified = "VERIFIED", Released = "CLOSED";
    public const string CaseOpen = "OPEN", CaseClosed = "CLOSED";
    public const string ResumePending = "PENDING", ResumeApproved = "APPROVED", ResumeRejected = "REJECTED";
    /// <summary>Permit states in which work can still be stopped (a live permit; drafts, returned, finished and already stopped permits cannot).</summary>
    public static readonly string[] Stoppable = [PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved, PermitStatus.Active];
    /// <summary>Permit states a stopped permit may return to when resumption is approved.</summary>
    public static readonly string[] Resumable = [PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved, PermitStatus.Active, PermitStatus.Returned];
    public static readonly string[] Finished = [PermitStatus.Closed, PermitStatus.Rejected, PermitStatus.Cancelled, PermitStatus.Expired];
}

public sealed record SafetyReview(string PermitId, string PermitNumber, bool Eligible, IReadOnlyList<string> Blockers, int UnverifiedGates, int OpenStopWork, int IsolationsToVerify, bool IsolationMissing);

/// <summary>The safety records that can stop a permit: gates, isolations (LOTO) and stop-work cases, evaluated from the database for every approval, activation, resume and closure.</summary>
public sealed class SafetyService(SafePermitDbContext db, PassportRequirements passportRequirements)
{
    public const string Stopped = "Permit stopped — authorized resume required";
    /// <summary>Permits that count as live work for SIMOPS: under review, approved or active (a stopped, returned or finished permit does not).</summary>
    public static readonly string[] LiveStatuses = [PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved, PermitStatus.Active];
    internal static readonly string[] FinishedConflict = ["RESOLVED", "CLOSED", "VERIFIED", "CANCELLED", "CONTROLLED"];

    /// <summary>Pairs of live permits in the same work area with overlapping schedules; the worker permits of one task are one coordinated job, not a conflict. A is the smaller id.</summary>
    public static IEnumerable<(Permit A, Permit B)> OverlappingPairs(IReadOnlyList<Permit> permits)
    {
        for (var i = 0; i < permits.Count; i++)
            for (var j = i + 1; j < permits.Count; j++)
            {
                var x = permits[i]; var y = permits[j];
                if (x.WorkAreaId != y.WorkAreaId || (x.TaskId is not null && x.TaskId == y.TaskId)) continue;
                if (!(x.PlannedStartAt < y.PlannedEndAt && y.PlannedStartAt < x.PlannedEndAt)) continue;
                yield return string.CompareOrdinal(x.Id, y.Id) < 0 ? (x, y) : (y, x);
            }
    }
    public const string ResumePendingBlocker = "Pending resumption authorization";

    public async Task<SafetyReview> ReviewAsync(Permit permit, CancellationToken cancel)
    {
        var gates = await db.PermitSafetyGates.AsNoTracking().Where(g => g.PermitId == permit.Id).Select(g => g.Status).ToListAsync(cancel);
        var isolations = await db.PermitIsolations.AsNoTracking().Where(i => i.PermitId == permit.Id).Select(i => i.Status).ToListAsync(cancel);
        var openCases = await db.StopWorkCases.AsNoTracking().CountAsync(c => c.PermitId == permit.Id && c.Status != SafetyStatus.CaseClosed, cancel);
        var pendingResume = await db.PermitResumeRequests.AsNoTracking().AnyAsync(r => r.PermitId == permit.Id && r.Status == SafetyStatus.ResumePending, cancel);
        var lotoAnswered = await (from r in db.PermitChecklistResponses.AsNoTracking()
                                  join i in db.ChecklistTemplateItems on r.TemplateItemId equals i.Id
                                  where r.PermitId == permit.Id && i.Code == "loto" && r.YesNoNa == "YES"
                                  select r.Id).AnyAsync(cancel);
        // The supervisor stage is exempt: the Safety Officer records the isolation after it, so requiring it earlier would deadlock the chain.
        // A work type that requires isolation (permit_types.requires_isolation, set by the company) needs a verified LOTO isolation whatever the worker answered on the checklist: the requirement comes from the
        // kind of work, not from the requester's own declaration. Types without the flag keep the checklist-driven rule.
        var typeRequiresIsolation = await db.PermitTypes.AsNoTracking().AnyAsync(t => t.Id == permit.PermitTypeId && t.RequiresIsolation, cancel);
        var lotoRequired = (lotoAnswered || typeRequiresIsolation) && permit.Status is not (PermitStatus.PendingSupervisor or PermitStatus.Returned);
        var unverifiedGates = gates.Count(s => s != SafetyStatus.Verified);
        // G04 (interim): a work type that requires a gas test needs at least one verified safety gate (the written gas-test record) once past the supervisor stage. No limits are decided here.
        var typeRequiresGas = await db.PermitTypes.AsNoTracking().AnyAsync(t => t.Id == permit.PermitTypeId && t.RequiresGasTest, cancel);
        var gasMissing = typeRequiresGas && !gates.Contains(SafetyStatus.Verified) && permit.Status is not (PermitStatus.PendingSupervisor or PermitStatus.Returned);
        var toVerify = isolations.Count(s => s is not (SafetyStatus.Verified or SafetyStatus.Released));
        var missing = lotoRequired && isolations.Count == 0;
        // High residual risk recorded against the permit, safety-passport competency, and SIMOPS conflicts (recorded or just detected).
        var highRisk = await db.RiskRegisterEntries.AsNoTracking().AnyAsync(r => r.PermitId == permit.Id && r.Severity * r.ResidualLikelihood >= 10, cancel);
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var passports = await (from l in db.PermitPassports.AsNoTracking() join p in db.SafetyPassports on l.PassportId equals p.Id where l.PermitId == permit.Id select new { p.Status, p.ValidUntil }).ToListAsync(cancel);
        var competency = passports.Any(p => p.Status != SafetyStatus.Verified || p.ValidUntil < today) || (permit.RequiresCompetencyCheck == true && passports.Count == 0)
            || await RequiredPassportMissingAsync(permit, today, cancel);
        var conflict = await db.SimopsConflicts.AsNoTracking().AnyAsync(c => (c.PermitAId == permit.Id || c.PermitBId == permit.Id) && !FinishedConflict.Contains(c.Status), cancel);
        if (!conflict && LiveStatuses.Contains(permit.Status))
        {
            var others = await db.Permits.AsNoTracking().Where(o => o.Id != permit.Id && o.WorkAreaId == permit.WorkAreaId && LiveStatuses.Contains(o.Status)).ToListAsync(cancel);
            foreach (var (a, b) in OverlappingPairs([permit, .. others]).Where(p => p.A.Id == permit.Id || p.B.Id == permit.Id))
                if (!await db.SimopsConflicts.AnyAsync(c => c.PermitAId == a.Id && c.PermitBId == b.Id, cancel)) { conflict = true; break; }
        }
        var blockers = new List<string>();
        if (pendingResume) blockers.Add(ResumePendingBlocker);
        if (permit.Status == PermitStatus.Stopped) blockers.Add(Stopped);
        if (openCases > 0) blockers.Add("Active stop-work case");
        if (unverifiedGates > 0) blockers.Add("Unverified safety gates");
        if (gasMissing) blockers.Add("Gas test record required");
        if (toVerify > 0 || missing) blockers.Add("LOTO isolation verification required");
        if (competency) blockers.Add("Safety Passport competency verification required");
        if (highRisk) blockers.Add("High residual risk requires HSE review");
        if (conflict) blockers.Add("SIMOPS conflict review required");
        return new SafetyReview(permit.Id, permit.PermitNumber, blockers.Count == 0, blockers, unverifiedGates, openCases, toVerify, missing);
    }

    /// <summary>
    /// A work type the company marked as needing a safety passport: at least one linked passport must be the permit worker's own, verified, and valid through the planned end.
    /// The supervisor stage is exempt for the same reason as LOTO: the Safety Officer links the passport after it. Worker, type and end come from the stored permit.
    /// </summary>
    private async Task<bool> RequiredPassportMissingAsync(Permit permit, DateOnly today, CancellationToken cancel)
    {
        if (!passportRequirements.Enabled || permit.Status is PermitStatus.PendingSupervisor or PermitStatus.Returned) return false;
        var stored = await db.Permits.AsNoTracking().Where(p => p.Id == permit.Id).Select(p => new { p.PermitTypeId, p.RequestedById, p.PlannedEndAt }).SingleAsync(cancel);
        if (!await passportRequirements.AppliesToAsync(stored.PermitTypeId, cancel)) return false;
        var end = DateOnly.FromDateTime(stored.PlannedEndAt);
        var until = end > today ? end : today;
        return !await (from l in db.PermitPassports join p in db.SafetyPassports on l.PassportId equals p.Id
                       where l.PermitId == permit.Id && p.SubjectUserId == stored.RequestedById && p.Status == SafetyStatus.Verified && p.ValidUntil >= until select p.Id).AnyAsync(cancel);
    }

    /// <summary>What stops a permit from closing: an open stop-work case, or an isolation still applied (verified but not released).</summary>
    public async Task<string?> ClosureBlockerAsync(Permit permit, CancellationToken cancel)
    {
        if (await db.StopWorkCases.AnyAsync(c => c.PermitId == permit.Id && c.Status != SafetyStatus.CaseClosed, cancel))
            return "An open stop-work case is linked to this permit. Resolve it before closing the permit.";
        var applied = await db.PermitIsolations.AsNoTracking().Where(i => i.PermitId == permit.Id && i.Status == SafetyStatus.Verified).Select(i => i.Title).ToListAsync(cancel);
        return applied.Count == 0 ? null : "Isolation is still applied: " + string.Join(", ", applied) + ". The safety officer must release it before the permit can be closed.";
    }
}
