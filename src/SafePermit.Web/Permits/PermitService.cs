using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Controllers;

namespace SafePermit.Web.Permits;

public sealed record HazardRecord(string Source, string Hazard, string Controls, int InitialLikelihood, int InitialSeverity, int InitialScore, string InitialLevel,
    int ResidualLikelihood, int ResidualSeverity, int ResidualScore, string ResidualLevel);
public sealed record ChecklistAnswer(string Item, string Prompt, bool Required, string? Answer, string? Comment);
public sealed record ApprovalRecord(int Cycle, int Step, string Name, string Decision, string? DecidedBy, DateTime? DecidedAt, string? Comments, string? DecidedById);
public sealed record PermitView(string Id, string PermitNumber, string Status, int Revision, int Version, int ReviewCycle, string Title, string Description, string? TaskId,
    string PermitTypeId, string PermitTypeName, string SiteId, string SiteName, string AreaId, string AreaName, DateTime PlannedStartAt, DateTime PlannedEndAt,
    string RequestedById, string RequestedByName, string? SupervisorId, string? SupervisorName,
    string? WorkDetails, int PlannedWorkerCount, string? ToolsAndEquipment, string RequiredPpe, string? EmergencyInstructions,
    IReadOnlyList<HazardRecord> Hazards, IReadOnlyList<ChecklistAnswer> Checklist, bool ChecklistConfirmed, IReadOnlyList<ApprovalRecord> Approvals,
    DateTime CreatedAt, DateTime? SubmittedAt, DateTime? ApprovedAt, DateTime? ActivatedAt, DateTime? ExpiredAt, DateTime? ClosedAt, string? ClosureNotes, bool ClosedWithoutReport, string? CancellationReason,
    PermitSafetyInfo Safety, ReportView? Report, IReadOnlyList<AuditEntry> AuditTrail);
public sealed record ReportHazardView(string Hazard, string ControlsWorked, string? Comment);
public sealed record ReportReviewView(string Decision, string? Comment, string Reviewer, string ReviewerId, DateTime At);
public sealed record ReportView(string Id, int Revision, string Status, string WorkCompleted, IReadOnlyList<ReportHazardView> Hazards, bool UnplannedHad, string? UnplannedDescription, string IncidentLevel, string? IncidentDescription,
    string? IncidentId, bool SiteSafe, string? Notes, string SubmittedById, string SubmittedByName, DateTime SubmittedAt, ReportReviewView? Review, IReadOnlyList<ReportView> History);
public sealed record AuditEntry(string Type, DateTime At, string? Actor, string? Detail);
public sealed record ResumeInfo(string Id, string Reason, string Status, DateTime RequestedAt, string? DecidedByName, DateTime? DecidedAt, string? Evidence);
public sealed record PermitSafetyInfo(string? PreviousStatusBeforeStop, string? StopWorkCaseId, ResumeInfo? ResumeRequest);

/// <summary>The rules every permit write goes through. Nothing the browser sends can skip them.</summary>
public sealed class PermitService(SafePermitDbContext db, PermitConfiguration configuration, AuditWriterForPermits audit, SafePermit.Web.Email.EmailNotifier notifier)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    // ---------------------------------------------------------------- numbering

    /// <summary>Server-issued PTW numbers. PTW-1000 to PTW-1200 stay reserved for bundled references, so a company's sequence starts at 1201.</summary>
    public async Task<string> NextNumberAsync(string organizationId, CancellationToken cancel)
    {
        if (!await db.PermitNumberSequences.AnyAsync(s => s.OrganizationId == organizationId, cancel))
        {
            try { db.PermitNumberSequences.Add(new PermitNumberSequence { OrganizationId = organizationId }); await db.SaveChangesAsync(cancel); }
            catch (DbUpdateException) { db.ChangeTracker.Clear(); /* another request created the row first */ }
        }
        var rows = await db.Database.SqlQuery<int>($"UPDATE [permit_number_sequences] SET [next_value] = [next_value] + 1 OUTPUT DELETED.[next_value] AS [Value] WHERE [organization_id] = {organizationId}").ToListAsync(cancel);
        var prefix = await db.PermitNumberSequences.AsNoTracking().Where(s => s.OrganizationId == organizationId).Select(s => s.Prefix).SingleAsync(cancel);
        return $"{prefix}-{rows.Single()}";
    }

    // ---------------------------------------------------------------- validation

    /// <summary>Worker-added hazards use the same scoring rules as planned hazards: ratings 1-5, controls that bring the residual score below 10 and below the starting score.</summary>
    public static (IReadOnlyList<HazardInput>? Hazards, ErrorResponse? Error) CleanExtraHazards(IReadOnlyList<HazardInput>? raw)
    {
        raw ??= [];
        if (raw.Count > 20) return (null, new ErrorResponse("TOO_MANY_HAZARDS", "At most 20 added hazards."));
        for (var i = 0; i < raw.Count; i++)
        {
            var n = i + 1; var h = raw[i];
            if ((h.Hazard ?? "").Trim().Length is < 3 or > 200) return (null, new ErrorResponse("HAZARD_NAME", $"Hazard {n}: name the hazard (3 characters or more)."));
            if ((h.Controls ?? "").Trim().Length is < 10 or > 500) return (null, new ErrorResponse("HAZARD_CONTROLS", $"Hazard {n}: write specific controls (10 characters or more)."));
            int[] ratings = [h.InitialLikelihood, h.InitialSeverity, h.ResidualLikelihood, h.ResidualSeverity];
            if (ratings.Any(r => r is < 1 or > 5)) return (null, new ErrorResponse("HAZARD_RATINGS", $"Hazard {n}: rate likelihood and severity before and after the controls (1 to 5)."));
            var initial = h.InitialLikelihood * h.InitialSeverity; var residual = h.ResidualLikelihood * h.ResidualSeverity;
            if (residual >= 10 || (residual >= initial && !(initial == 1 && residual == 1))) return (null, new ErrorResponse("HAZARD_RESIDUAL", $"Hazard {n}: the controls must bring the risk below 10 and below the starting score (a starting score that is already 1 cannot be reduced and stays 1)."));
        }
        return (raw, null);
    }

    public static (IReadOnlyList<ChecklistAnswerInput>? Answers, ErrorResponse? Error) CleanChecklist(IReadOnlyList<ChecklistAnswerInput>? raw)
    {
        if (raw is null || raw.Count != PermitConfiguration.Checklist.Count) return (null, new ErrorResponse("CHECKLIST_INCOMPLETE", "Answer all ten checklist items."));
        foreach (var item in PermitConfiguration.Checklist)
        {
            var given = raw.Where(a => a.Item == item.Code).ToList();
            if (given.Count != 1) return (null, new ErrorResponse("CHECKLIST_INCOMPLETE", "Answer all ten checklist items."));
            var answer = (given[0].Answer ?? "").Trim().ToLowerInvariant();
            if (answer is not ("yes" or "no" or "na")) return (null, new ErrorResponse("CHECKLIST_INCOMPLETE", $"\"{item.Prompt}\": answer Yes, No or Not applicable."));
            if (item.Required && answer == "no") return (null, new ErrorResponse("CHECKLIST_REQUIRED_NOT_MET", $"\"{item.Prompt}\" is a mandatory safety requirement that must be met before the permit continues."));
            if (answer == "no" && string.IsNullOrWhiteSpace(given[0].Comment)) return (null, new ErrorResponse("CHECKLIST_COMMENT_REQUIRED", $"\"{item.Prompt}\": explain why the answer is No."));
            // G02: a mandatory item may be marked not applicable only with a written reason; who may allow it is still an HSE decision.
            if (item.Required && answer == "na" && string.IsNullOrWhiteSpace(given[0].Comment)) return (null, new ErrorResponse("CHECKLIST_COMMENT_REQUIRED", $"\"{item.Prompt}\": explain why this mandatory item is not applicable."));
        }
        return (raw, null);
    }

    /// <summary>The permit's recorded risk is acceptable: at least one hazard and every hazard has a residual score below 10 and below its starting score.</summary>
    public async Task<bool> RiskAcceptableAsync(string permitId, CancellationToken cancel)
    {
        var rows = await db.RiskAssessments.AsNoTracking().Where(r => r.PermitId == permitId).ToListAsync(cancel);
        return rows.Count > 0 && rows.All(r => r.ResidualRiskScore is >= 1 and < 10 && (r.ResidualRiskScore < r.RiskScore || (r.RiskScore == 1 && r.ResidualRiskScore == 1)) && r.RiskScore is >= 1 and <= 25);
    }

    public async Task<bool> ChecklistCompleteAsync(string permitId, CancellationToken cancel)
    {
        var answers = await db.PermitChecklistResponses.AsNoTracking().Where(r => r.PermitId == permitId && r.CompletedAt != null).ToListAsync(cancel);
        var items = await (from r in db.PermitChecklistResponses.AsNoTracking() join i in db.ChecklistTemplateItems on r.TemplateItemId equals i.Id where r.PermitId == permitId select new { i.Code, i.IsRequired, r.YesNoNa, r.Notes, r.CompletedAt }).ToListAsync(cancel);
        if (items.Count != PermitConfiguration.Checklist.Count || answers.Count != items.Count) return false;
        return items.All(i => i.YesNoNa is "YES" or "NA" or "NO" && (!i.IsRequired || i.YesNoNa != "NO") && (i.YesNoNa != "NO" || !string.IsNullOrWhiteSpace(i.Notes)) && (!i.IsRequired || i.YesNoNa != "NA" || !string.IsNullOrWhiteSpace(i.Notes)));
    }

    // ---------------------------------------------------------------- state changes

    /// <summary>
    /// THE ONE PATH for changing a permit's status. The move must be a transition of the lifecycle model (<see cref="PermitLifecycle"/>, otherwise <see cref="InvalidPermitTransitionException"/> and nothing is
    /// written), and it is optimistic: it succeeds only when nobody changed the permit since it was read (version check in the same UPDATE). The caller sets the columns that belong to the transition; status,
    /// version and updated_at are always set here. The caller must own a transaction that also saves the audit, notifications and related records before committing. Authorisation and safety gates stay with
    /// the calling action. <paramref name="reload"/> false keeps the caller's in-memory permit as it was read (for callers that go on using the previous status or hold an untracked copy).
    /// </summary>
    public async Task<bool> TransitionAsync(Permit permit, string status, Action<UpdateSettersBuilder<Permit>> columns, CancellationToken cancel, bool reload = true)
    {
        PermitLifecycle.Require(permit.Status, status);
        if (db.Database.CurrentTransaction is null) throw new InvalidOperationException("A permit transition requires a transaction that includes its audit and related records.");
        var expected = permit.Version; var from = permit.Status; var now = DateTime.UtcNow;
        var rows = await db.Permits.Where(p => p.Id == permit.Id && p.Version == expected && p.Status == from).ExecuteUpdateAsync(setters =>
        {
            setters.SetProperty(p => p.Status, status).SetProperty(p => p.Version, expected + 1).SetProperty(p => p.UpdatedAt, now);
            columns(setters);
        }, cancel);
        if (rows == 0) return false;
        if (reload) await db.Entry(permit).ReloadAsync(cancel);
        return true;
    }

    /// <summary>Marks every Approved, Active or Stopped permit whose scheduled end has passed as Expired (a system action, audited as such). Returns how many changed.</summary>
    public async Task<int> ExpireOverdueAsync(DateTime? now = null, CancellationToken cancel = default)
    {
        var moment = now ?? DateTime.UtcNow;
        string[] expiring = [PermitStatus.Approved, PermitStatus.Active, PermitStatus.Stopped];
        var ids = await db.Permits.AsNoTracking().Where(p => expiring.Contains(p.Status) && p.PlannedEndAt <= moment).Select(p => p.Id).ToListAsync(cancel);
        var changed = 0;
        foreach (var id in ids)
        {
            var expired = await PermitTransactions.ExecuteAsync(db, async () =>
            {
                var permit = await db.Permits.SingleOrDefaultAsync(p => p.Id == id, cancel);
                if (permit is null || !expiring.Contains(permit.Status) || permit.PlannedEndAt > moment) return false;
                var from = permit.Status;
                if (!await TransitionAsync(permit, PermitStatus.Expired, s => s.SetProperty(p => p.ExpiredAt, moment), cancel)) return false;
                audit.Add("PERMIT_EXPIRED", null, "permit", id, JsonSerializer.Serialize(new { from, to = PermitStatus.Expired, system = true }, Json), permit.OrganizationId);
                await notifier.PermitAsync(permit, PermitStatus.Expired);
                await db.SaveChangesAsync(cancel);
                return true;
            }, expired => expired, cancel);
            if (expired) changed++;
        }
        return changed;
    }

    public PermitConfiguration Configuration => configuration;
}

public sealed record ChecklistAnswerInput(string Item, string? Answer, string? Comment);

/// <summary>Writes audit_logs rows for permit actions, including system actions that have no signed-in user.</summary>
public sealed class AuditWriterForPermits(SafePermitDbContext db)
{
    public void Add(string action, string? actorUserId, string entityType, string entityId, string? newValues = null, string? organizationId = null) =>
        db.AuditLogs.Add(new AuditLog { Action = action, ActorUserId = actorUserId, EntityType = entityType, EntityId = entityId, NewValues = newValues, OrganizationId = organizationId });
}
