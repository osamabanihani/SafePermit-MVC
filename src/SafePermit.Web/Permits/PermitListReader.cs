using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Permits;

/// <summary>Assemble the existing list DTO in bounded batches, after the controller has applied its role/site scope.
/// Detail and mutation reads retain ViewAsync. No cache, authority decision or safety rule is introduced here.</summary>
internal static class PermitListReader
{
    public static async Task<IReadOnlyList<PermitView>> ReadAsync(SafePermitDbContext db, IReadOnlyList<Permit> permits, CancellationToken cancel)
    {
        var result = new List<PermitView>(permits.Count);
        foreach (var batch in permits.Chunk(200)) result.AddRange(await ReadBatchAsync(db, batch, cancel));
        return result;
    }

    private static async Task<IReadOnlyList<PermitView>> ReadBatchAsync(SafePermitDbContext db, Permit[] permits, CancellationToken cancel)
    {
        var ids = permits.Select(p => p.Id).ToArray();
        var typeIds = permits.Select(p => p.PermitTypeId).Distinct().ToArray();
        var siteIds = permits.Select(p => p.SiteId).Distinct().ToArray();
        var areaIds = permits.Select(p => p.WorkAreaId).Distinct().ToArray();
        var userIds = permits.SelectMany(p => new[] { p.RequestedById, p.SupervisorId }).Where(x => x != null).Distinct().ToArray();
        var templateIds = permits.Select(p => p.ChecklistTemplateId).Where(x => x != null).Distinct().ToArray();
        var types = await db.PermitTypes.AsNoTracking().Where(x => typeIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, StringComparer.OrdinalIgnoreCase, cancel);
        var sites = await db.Sites.AsNoTracking().Where(x => siteIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, StringComparer.OrdinalIgnoreCase, cancel);
        var areas = await db.WorkAreas.AsNoTracking().Where(x => areaIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name, StringComparer.OrdinalIgnoreCase, cancel);
        var users = await db.Users.AsNoTracking().Where(x => userIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.FullName, StringComparer.OrdinalIgnoreCase, cancel);
        var hazards = (await db.RiskAssessments.AsNoTracking().Where(x => ids.Contains(x.PermitId)).OrderBy(x => x.Source).ThenBy(x => x.CreatedAt).ToListAsync(cancel)).ToLookup(x => x.PermitId, StringComparer.OrdinalIgnoreCase);
        var responses = (await db.PermitChecklistResponses.AsNoTracking().Where(x => ids.Contains(x.PermitId)).ToListAsync(cancel)).ToLookup(x => x.PermitId, StringComparer.OrdinalIgnoreCase);
        var responseItemIds = responses.SelectMany(x => x).Select(x => x.TemplateItemId).Distinct().ToArray();
        var templateItems = await db.ChecklistTemplateItems.AsNoTracking().Where(x => templateIds.Contains(x.TemplateId) || responseItemIds.Contains(x.Id)).OrderBy(x => x.SortOrder).ToListAsync(cancel);
        var itemsById = templateItems.ToDictionary(x => x.Id, StringComparer.OrdinalIgnoreCase);
        var itemsByTemplate = templateItems.ToLookup(x => x.TemplateId, StringComparer.OrdinalIgnoreCase);
        var approvals = (await (from a in db.PermitApprovals.AsNoTracking() where ids.Contains(a.PermitId) orderby a.ReviewCycle, a.StepOrder
                               join u in db.Users on a.DecidedById equals u.Id into who from u in who.DefaultIfEmpty()
                               select new { a.PermitId, Value = new ApprovalRecord(a.ReviewCycle, a.StepOrder, a.StepName, a.Decision, u == null ? null : u.FullName, a.DecidedAt, a.Comments, a.DecidedById) }).ToListAsync(cancel)).ToLookup(x => x.PermitId, x => x.Value, StringComparer.OrdinalIgnoreCase);
        var stoppedIds = permits.Where(x => x.Status == PermitStatus.Stopped).Select(x => x.Id).ToArray();
        var suspensions = (await db.PermitSuspensions.AsNoTracking().Where(x => stoppedIds.Contains(x.PermitId) && x.ResumedAt == null).OrderByDescending(x => x.SuspendedAt).ToListAsync(cancel)).ToLookup(x => x.PermitId, StringComparer.OrdinalIgnoreCase);
        var suspensionIds = suspensions.SelectMany(x => x).Select(x => x.Id).ToArray();
        var cases = (await db.StopWorkCases.AsNoTracking().Where(x => suspensionIds.Contains(x.SuspensionId!)).Select(x => new { x.SuspensionId, x.Id }).ToListAsync(cancel)).ToLookup(x => x.SuspensionId ?? "", StringComparer.OrdinalIgnoreCase);
        var resumes = (await (from r in db.PermitResumeRequests.AsNoTracking() where ids.Contains(r.PermitId) orderby r.RequestedAt descending
                             join u in db.Users on r.DecidedById equals u.Id into d from u in d.DefaultIfEmpty()
                             select new { r.PermitId, Value = new ResumeInfo(r.Id, r.Reason, r.Status, r.RequestedAt, u == null ? null : u.FullName, r.DecidedAt, r.DecisionEvidence) }).ToListAsync(cancel)).ToLookup(x => x.PermitId, x => x.Value, StringComparer.OrdinalIgnoreCase);
        var reportRows = await (from r in db.PermitCompletionReports.AsNoTracking() where ids.Contains(r.PermitId) orderby r.Revision
                                join u in db.Users on r.SubmittedById equals u.Id
                                join rv in db.Users on r.ReviewedById equals rv.Id into rr from rv in rr.DefaultIfEmpty()
                                join i in db.Incidents on r.IncidentId equals i.Id into ii from i in ii.DefaultIfEmpty()
                                select new { r, Name = u.FullName, Reviewer = rv == null ? null : rv.FullName, IncidentText = i == null ? null : i.Description }).ToListAsync(cancel);
        var reports = reportRows.ToLookup(x => x.r.PermitId, StringComparer.OrdinalIgnoreCase);
        var reportIds = reportRows.Select(x => x.r.Id).ToArray();
        var reportHazards = (await db.PermitCompletionReportHazards.AsNoTracking().Where(x => reportIds.Contains(x.ReportId)).ToListAsync(cancel)).ToLookup(x => x.ReportId, StringComparer.OrdinalIgnoreCase);
        var trails = (await (from a in db.AuditLogs.AsNoTracking() where a.EntityType == "permit" && ids.Contains(a.EntityId!) orderby a.CreatedAt
                            join u in db.Users on a.ActorUserId equals u.Id into uu from u in uu.DefaultIfEmpty()
                            select new { a.EntityId, Value = new AuditEntry(a.Action, a.CreatedAt, u == null ? null : u.FullName, a.NewValues) }).ToListAsync(cancel)).ToLookup(x => x.EntityId ?? "", x => x.Value, StringComparer.OrdinalIgnoreCase);

        ReportView? Report(string id)
        {
            var rows = reports[id].ToList();
            ReportView Build(int index, bool history)
            {
                var x = rows[index]; var r = x.r;
                return new ReportView(r.Id, r.Revision, r.Status, r.WorkCompleted, reportHazards[r.Id].Select(h => new ReportHazardView(h.HazardDescription, h.ControlsWorked, h.Comment)).ToList(),
                    r.UnplannedHazardDescription is not null, r.UnplannedHazardDescription, r.IncidentLevel, x.IncidentText, r.IncidentId, r.SiteLeftSafe, r.Notes, r.SubmittedById, x.Name, r.SubmittedAt,
                    r.ReviewedAt is null ? null : new ReportReviewView(r.ReviewDecision ?? "", r.ReviewComment, x.Reviewer ?? "", r.ReviewedById ?? "", r.ReviewedAt.Value),
                    history ? Enumerable.Range(0, index).Select(k => Build(k, false)).ToList() : []);
            }
            return rows.Count == 0 ? null : Build(rows.Count - 1, true);
        }

        return permits.Select(p =>
        {
            var answerRows = responses[p.Id].ToList();
            var byItem = answerRows.ToLookup(x => x.TemplateItemId, StringComparer.OrdinalIgnoreCase);
            var checklist = itemsByTemplate[p.ChecklistTemplateId ?? ""].SelectMany(i => byItem[i.Id].DefaultIfEmpty()
                .Select(r => new ChecklistAnswer(i.Code, i.Prompt, i.IsRequired, r?.YesNoNa, r?.Notes))).ToList();
            var joined = answerRows.Where(r => itemsById.ContainsKey(r.TemplateItemId)).ToList();
            // Exactly the existing ChecklistCompleteAsync predicate (G02: a mandatory NA needs a reason).
            var confirmed = joined.Count == PermitConfiguration.Checklist.Count && answerRows.Count(r => r.CompletedAt != null) == joined.Count
                && joined.All(r => r.YesNoNa is "YES" or "NA" or "NO" && (!itemsById[r.TemplateItemId].IsRequired || r.YesNoNa != "NO") && (r.YesNoNa != "NO" || !string.IsNullOrWhiteSpace(r.Notes)) && (!itemsById[r.TemplateItemId].IsRequired || r.YesNoNa != "NA" || !string.IsNullOrWhiteSpace(r.Notes)));
            var suspension = p.Status == PermitStatus.Stopped ? suspensions[p.Id].FirstOrDefault() : null;
            var latestResume = resumes[p.Id].FirstOrDefault();
            var resume = latestResume != null && (p.Status == PermitStatus.Stopped || latestResume.Status != SafetyStatus.ResumePending) ? latestResume : null;
            return new PermitView(p.Id, p.PermitNumber, p.Status, p.RevisionNumber, p.Version, p.ReviewCycle, p.Title, p.Description, p.TaskId,
                p.PermitTypeId, types[p.PermitTypeId], p.SiteId, sites[p.SiteId], p.WorkAreaId, areas[p.WorkAreaId], p.PlannedStartAt, p.PlannedEndAt,
                p.RequestedById, users[p.RequestedById], p.SupervisorId, p.SupervisorId == null ? null : users.GetValueOrDefault(p.SupervisorId),
                p.WorkConditions, p.PlannedWorkerCount, p.ToolsAndEquipment, p.RequiredPpe, p.EmergencyInstructions,
                hazards[p.Id].Select(r => new HazardRecord(r.Source, r.HazardDescription, r.ControlMeasures, r.Likelihood, r.Severity, r.RiskScore, r.RiskLevel, r.ResidualLikelihood, r.ResidualSeverity, r.ResidualRiskScore, r.ResidualRiskLevel)).ToList(),
                checklist, confirmed, approvals[p.Id].ToList(), p.CreatedAt, p.SubmittedAt, p.ApprovedAt, p.ActualStartAt, p.ExpiredAt, p.ClosedAt, p.ClosureNotes, p.ClosedWithoutReport, p.CancellationReason,
                new PermitSafetyInfo(suspension?.PreviousStatus, suspension == null ? null : cases[suspension.Id].FirstOrDefault()?.Id, resume), Report(p.Id), trails[p.Id].ToList());
        }).ToList();
    }
}
