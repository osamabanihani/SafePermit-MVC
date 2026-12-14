using System.Globalization;
using System.Reflection;
using System.Text;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;

namespace SafePermit.Web.Reports;

/// <summary>Filters every report understands (each report uses the ones that make sense for it; the others are ignored). Dates are inclusive UTC days.</summary>
public sealed record ReportQuery(string? Status = null, string? SiteId = null, DateOnly? From = null, DateOnly? To = null, string? UserId = null, string? Action = null, int Page = 1, int PageSize = 25)
{
    public DateTime? FromUtc => From?.ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
    /// <summary>Exclusive end: the day after <see cref="To"/>.</summary>
    public DateTime? ToUtcExclusive => To?.AddDays(1).ToDateTime(TimeOnly.MinValue, DateTimeKind.Utc);
}

public sealed record ReportColumn(string Key, string Label, string Type);

/// <summary>
/// The result of a report, independent of how it is shown. JSON for the pages and CSV today; a PDF renderer later takes this same object, so no report logic is duplicated.
/// Rows hold plain values (string, number, bool, DateTime, DateOnly or null) in the order of Columns.
/// </summary>
public sealed record ReportResult(string Id, string Title, IReadOnlyList<ReportColumn> Columns, IReadOnlyList<object?[]> Rows, int Total, int Page, int PageSize, DateTime GeneratedAt);

public sealed record ReportInfo(string Id, string Title, string Description, string[] Filters, bool Sensitive);

public sealed class ReportException(string code, int status = StatusCodes.Status400BadRequest) : Exception(code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
}

/// <summary>Turns a typed, ordered query into a page of a report. The property names and types of the row record define the columns, so a report is one record and one query.</summary>
public static class ReportShaper
{
    public const int MaxPageSize = 200;

    private static string Humanize(string name)
    {
        var sb = new StringBuilder();
        for (var i = 0; i < name.Length; i++) { if (i > 0 && char.IsUpper(name[i]) && !char.IsUpper(name[i - 1])) sb.Append(' ').Append(char.ToLowerInvariant(name[i])); else sb.Append(name[i]); }
        return sb.ToString();
    }

    private static string TypeOf(Type t)
    {
        t = Nullable.GetUnderlyingType(t) ?? t;
        return t == typeof(DateTime) ? "datetime" : t == typeof(DateOnly) ? "date" : t == typeof(bool) ? "bool" : t == typeof(string) ? "text" : "number";
    }

    public static IReadOnlyList<ReportColumn> ColumnsOf<T>() => typeof(T).GetProperties(BindingFlags.Public | BindingFlags.Instance).Select(p => new ReportColumn(char.ToLowerInvariant(p.Name[0]) + p.Name[1..], Humanize(p.Name), TypeOf(p.PropertyType))).ToList();

    public static object?[] RowOf<T>(T row)
    {
        var values = typeof(T).GetProperties(BindingFlags.Public | BindingFlags.Instance).Select(p => p.GetValue(row)).ToArray();
        for (var i = 0; i < values.Length; i++) if (values[i] is string s && s.Length > 400) values[i] = s[..400] + "…"; // long free text is cut so a report stays readable and bounded
        return values;
    }

    /// <summary>Runs the count and one bounded page. The query must already be ordered and already restricted to what the caller may see.</summary>
    public static async Task<ReportResult> PageAsync<T>(string id, string title, IQueryable<T> ordered, ReportQuery q, CancellationToken cancel)
    {
        var size = Math.Clamp(q.PageSize, 1, MaxPageSize); var page = Math.Max(1, q.Page);
        var total = await ordered.CountAsync(cancel);
        var rows = await ordered.Skip((page - 1) * size).Take(size).ToListAsync(cancel);
        return new ReportResult(id, title, ColumnsOf<T>(), rows.Select(RowOf).ToList(), total, page, size, DateTime.UtcNow);
    }

    /// <summary>Everything for an export, refused (not silently cut) when it is larger than the configured maximum.</summary>
    public static async Task<ReportResult> AllAsync<T>(string id, string title, IQueryable<T> ordered, int maxRows, CancellationToken cancel)
    {
        var total = await ordered.CountAsync(cancel);
        if (total > maxRows) throw new ReportException("EXPORT_TOO_LARGE", StatusCodes.Status413PayloadTooLarge);
        var rows = await ordered.Take(maxRows).ToListAsync(cancel);
        return new ReportResult(id, title, ColumnsOf<T>(), rows.Select(RowOf).ToList(), total, 1, Math.Max(total, 1), DateTime.UtcNow);
    }
}

/// <summary>CSV output that is safe to open in a spreadsheet: formula-looking text is neutralised, separators and quotes are escaped, UTF-8 with a byte-order mark so Arabic names open correctly.</summary>
public static class CsvWriter
{
    /// <summary>OWASP CSV injection: a text cell that starts with = + - @ tab or carriage return gets a leading apostrophe, so a spreadsheet shows it as text instead of running it. Numbers and dates are typed values and are not touched.</summary>
    public static string Cell(object? value)
    {
        string text = value switch
        {
            null => "",
            DateTime d => d.ToString("yyyy-MM-dd HH:mm:ss", CultureInfo.InvariantCulture),
            DateOnly d => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            bool b => b ? "Yes" : "No",
            decimal m => m.ToString("0.###", CultureInfo.InvariantCulture),
            IFormattable f when value is not string => f.ToString(null, CultureInfo.InvariantCulture),
            _ => value.ToString() ?? "",
        };
        if (value is string && text.Length > 0 && (text[0] is '=' or '+' or '-' or '@' or '\t' or '\r' || text.TrimStart().StartsWith('=') || text.TrimStart().StartsWith('@'))) text = "'" + text;
        if (text.IndexOfAny([',', '"', '\r', '\n']) >= 0) text = "\"" + text.Replace("\"", "\"\"") + "\"";
        return text;
    }

    public static byte[] Render(ReportResult report)
    {
        var sb = new StringBuilder();
        sb.Append(string.Join(',', report.Columns.Select(c => Cell(c.Label)))).Append("\r\n");
        foreach (var row in report.Rows) sb.Append(string.Join(',', row.Select(Cell))).Append("\r\n");
        return Encoding.UTF8.GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
    }
}

// ---------------------------------------------------------------------- row shapes (one record per report; the order of the properties is the order of the columns)

public sealed record PermitRow(string Number, string Title, string Type, string Site, string Area, string Status, string RequestedBy, string? Supervisor, DateTime PlannedStart, DateTime PlannedEnd, DateTime? SubmittedAt, DateTime? ApprovedAt, DateTime? ActivatedAt, DateTime? ClosedAt, int ReviewCycle);
public sealed record ApprovalTrendRow(string Period, string Step, int Approved, int Returned, int Rejected);
public sealed record TaskRow(string Title, string Site, string Area, string Supervisor, string Stage, DateTime PlannedStart, DateTime PlannedEnd, int Workers, int Permits, int ClosedPermits, string State);
public sealed record IncidentRow(string Title, string Type, string Severity, string InvestigationStatus, string Site, DateTime OccurredAt, string ReportedBy, int CorrectiveActions, int OpenActions);
public sealed record CorrectiveActionRow(string Summary, string? Incident, string Severity, string Status, DateOnly DueDate, string ResponsiblePerson, DateTime? CompletedAt, bool Overdue);
public sealed record RiskRow(string Permit, string Site, string Hazard, int Likelihood, int Severity, int RiskScore, string RiskLevel, int ResidualScore, string ResidualLevel, string ReviewStatus, string Source, string Controls);
public sealed record StopWorkRow(string Permit, string Title, string Site, string ReportedBy, DateTime ReportedAt, string Status, DateTime? ClosedAt, string UnsafeCondition);
public sealed record SiteStatRow(string Site, int Permits, int ActivePermits, int PendingReview, int StoppedPermits, int ClosedPermits, int Tasks, int OverdueTasks, int Incidents, int OpenCorrectiveActions);
public sealed record AuditRow(DateTime At, string Action, string? Actor, string EntityType, string EntityId);

public sealed record AgreementRow(string Customer, string Status, DateOnly StartDate, DateOnly EndDate, int Sites, int Users, string Currency, decimal Amount);
public sealed record InvoiceRow(string Number, string Customer, string Currency, decimal Amount, string Status, DateOnly DueDate, DateTime IssuedAt, int DaysOverdue);
public sealed record PaymentRow(string Invoice, string Customer, string Method, string Currency, decimal Amount, DateOnly PaidDate, string Reference);
public sealed record ActivityRow(DateTime At, string Type, string EntityId, string Actor, string? Note);

/// <summary>
/// The report catalogue. Company reports read the company's operational data only (the installation is one company); owner reports read the separate commercial tables only; neither can
/// reach the other's data. Every query is a single SQL statement with joins and sub-selects (no per-row queries), limited to one bounded page or to the export maximum.
/// Access control is not decided here: the controllers allow only a company Admin or the platform owner, and these methods are only reachable through them.
/// </summary>
public sealed class ReportService(SafePermitDbContext db, IConfiguration configuration)
{
    public int MaxExportRows => Math.Max(100, configuration.GetValue("Reports:MaxExportRows", 20000));

    public static readonly ReportInfo[] CompanyReports =
    [
        new("permits", "Permit status and lifecycle", "Every permit with its status and key times.", ["status", "siteId", "from", "to", "userId"], false),
        new("approvals", "Approval and rejection trends", "Decisions per month and review step.", ["siteId", "from", "to"], false),
        new("tasks", "Task completion and overdue tasks", "Tasks with their permits and whether they are completed, open or overdue.", ["status", "siteId", "from", "to", "userId"], false),
        new("incidents", "Safety incidents", "Incidents with the count of their corrective actions.", ["status", "siteId", "from", "to"], false),
        new("corrective-actions", "Corrective actions", "Actions with due dates and whether they are overdue.", ["status", "siteId", "from", "to", "userId"], false),
        new("risks", "Risk assessments and hazards", "Hazards of permits with initial and residual risk.", ["status", "siteId", "from", "to"], false),
        new("stop-work", "Stop-work events", "Work stoppages and how they were closed.", ["status", "siteId", "from", "to"], false),
        new("sites", "Site statistics", "Operational counts per site.", ["siteId"], false),
        new("audit", "Audit trail", "Who did what and when (no stored values, no addresses).", ["action", "userId", "from", "to"], true),
    ];

    public static readonly ReportInfo[] OwnerReports =
    [
        new("agreements", "Customer agreements", "Agreements with customer, period, size and value.", ["status", "from", "to"], false),
        new("invoices", "Invoices", "Invoice records with status and due dates.", ["status", "from", "to"], false),
        new("payments", "Payment records", "Payments recorded or confirmed online.", ["from", "to"], false),
        new("outstanding", "Outstanding invoices", "Issued, unpaid invoices and how late they are.", [], false),
        new("activity", "Commercial activity", "The commercial audit trail.", ["from", "to"], true),
    ];

    // ---------------------------------------------------------------------- company

    private static readonly string[] PendingStatuses = ["PENDING_SUPERVISOR_REVIEW", "PENDING_SAFETY_REVIEW", "PENDING_ADMIN_APPROVAL"];

    public Task<ReportResult> CompanyAsync(string id, ReportQuery q, bool export, CancellationToken cancel) => id switch
    {
        "permits" => Run(id, Permits(q), q, export, cancel),
        "approvals" => Run(id, Approvals(q), q, export, cancel),
        "tasks" => Run(id, Tasks(q), q, export, cancel),
        "incidents" => Run(id, Incidents(q), q, export, cancel),
        "corrective-actions" => Run(id, CorrectiveActions(q), q, export, cancel),
        "risks" => Run(id, Risks(q), q, export, cancel),
        "stop-work" => Run(id, StopWork(q), q, export, cancel),
        "sites" => Run(id, Sites(q), q, export, cancel),
        "audit" => Run(id, Audit(q), q, export, cancel),
        _ => throw new ReportException("REPORT_NOT_FOUND", StatusCodes.Status404NotFound),
    };

    public Task<ReportResult> OwnerAsync(string id, ReportQuery q, bool export, CancellationToken cancel) => id switch
    {
        "agreements" => Run(id, Agreements(q), q, export, cancel),
        "invoices" => Run(id, Invoices(q, outstandingOnly: false), q, export, cancel),
        "outstanding" => Run(id, Invoices(q, outstandingOnly: true), q, export, cancel),
        "payments" => Run(id, Payments(q), q, export, cancel),
        "activity" => Run(id, Activity(q), q, export, cancel),
        _ => throw new ReportException("REPORT_NOT_FOUND", StatusCodes.Status404NotFound),
    };

    private Task<ReportResult> Run<T>(string id, IQueryable<T> query, ReportQuery q, bool export, CancellationToken cancel)
    {
        var title = (CompanyReports.Concat(OwnerReports).First(r => r.Id == id)).Title;
        return export ? ReportShaper.AllAsync(id, title, query, MaxExportRows, cancel) : ReportShaper.PageAsync(id, title, query, q, cancel);
    }

    /// <summary>A site filter must name a real site of this installation, so a made-up id is an error and not an empty (and so confusing) report.</summary>
    public async Task ValidateAsync(ReportQuery q, CancellationToken cancel)
    {
        if (q.From is not null && q.To is not null && q.To < q.From) throw new ReportException("INVALID_DATE_RANGE");
        if (q.From is not null && q.To is not null && q.To.Value.DayNumber - q.From.Value.DayNumber > 3660) throw new ReportException("DATE_RANGE_TOO_LARGE");
        if (!string.IsNullOrEmpty(q.SiteId) && !await db.Sites.AnyAsync(s => s.Id == q.SiteId, cancel)) throw new ReportException("SITE_NOT_FOUND", StatusCodes.Status404NotFound);
        if (!string.IsNullOrEmpty(q.UserId) && q.UserId.Length > 64) throw new ReportException("INVALID_FILTER");
    }

    private IQueryable<PermitRow> Permits(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from p in db.Permits.AsNoTracking()
                join t in db.PermitTypes on p.PermitTypeId equals t.Id
                join s in db.Sites on p.SiteId equals s.Id
                join a in db.WorkAreas on p.WorkAreaId equals a.Id
                join r in db.Users on p.RequestedById equals r.Id
                join sv in db.Users on p.SupervisorId equals sv.Id into supervisors
                from sup in supervisors.DefaultIfEmpty()
                where (q.Status == null || p.Status == q.Status) && (q.SiteId == null || p.SiteId == q.SiteId) && (q.UserId == null || p.RequestedById == q.UserId)
                      && (since == null || p.CreatedAt >= since) && (until == null || p.CreatedAt < until)
                orderby p.CreatedAt descending, p.PermitNumber
                select new PermitRow(p.PermitNumber, p.Title, t.Name, s.Name, a.Name, p.Status, r.FullName, sup.FullName, p.PlannedStartAt, p.PlannedEndAt, p.SubmittedAt, p.ApprovedAt, p.ActualStartAt, p.ClosedAt, p.ReviewCycle));
    }

    private IQueryable<ApprovalTrendRow> Approvals(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from a in db.PermitApprovals.AsNoTracking()
                join p in db.Permits on a.PermitId equals p.Id
                where a.DecidedAt != null && (q.SiteId == null || p.SiteId == q.SiteId) && (since == null || a.DecidedAt >= since) && (until == null || a.DecidedAt < until)
                group a by new { a.DecidedAt!.Value.Year, a.DecidedAt!.Value.Month, a.StepOrder, a.StepName } into g
                orderby g.Key.Year descending, g.Key.Month descending, g.Key.StepOrder
                select new ApprovalTrendRow(g.Key.Year.ToString() + "-" + (g.Key.Month < 10 ? "0" : "") + g.Key.Month.ToString(), g.Key.StepName,
                    g.Count(x => x.Decision == "APPROVED"), g.Count(x => x.Decision == "RETURNED"), g.Count(x => x.Decision == "REJECTED")));
    }

    private IQueryable<TaskRow> Tasks(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive; var now = DateTime.UtcNow; var status = q.Status?.ToLowerInvariant();
        return (from t in db.Tasks.AsNoTracking()
                join s in db.Sites on t.SiteId equals s.Id
                join a in db.WorkAreas on t.WorkAreaId equals a.Id
                join u in db.Users on t.SupervisorId equals u.Id
                let closed = db.Permits.Count(p => p.TaskId == t.Id && p.Status == "CLOSED")
                let state = closed > 0 ? "Completed" : (t.Stage == "RELEASED" && t.PlannedEndAt < now) ? "Overdue" : "Open"
                where (q.SiteId == null || t.SiteId == q.SiteId) && (q.UserId == null || t.SupervisorId == q.UserId) && (since == null || t.PlannedStartAt >= since) && (until == null || t.PlannedStartAt < until)
                      && (status == null || (status == "completed" && state == "Completed") || (status == "overdue" && state == "Overdue") || (status == "open" && state == "Open"))
                orderby t.PlannedEndAt descending, t.Title
                select new TaskRow(t.Title, s.Name, a.Name, u.FullName, t.Stage, t.PlannedStartAt, t.PlannedEndAt, db.TaskWorkers.Count(w => w.TaskId == t.Id), db.Permits.Count(p => p.TaskId == t.Id), closed, state));
    }

    private IQueryable<IncidentRow> Incidents(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from i in db.Incidents.AsNoTracking()
                join s in db.Sites on i.SiteId equals s.Id
                join u in db.Users on i.ReportedById equals u.Id
                where (q.Status == null || i.InvestigationStatus == q.Status) && (q.SiteId == null || i.SiteId == q.SiteId) && (since == null || i.OccurredAt >= since) && (until == null || i.OccurredAt < until)
                orderby i.OccurredAt descending, i.Title
                select new IncidentRow(i.Title, i.IncidentType, i.Severity, i.InvestigationStatus, s.Name, i.OccurredAt, u.FullName,
                    db.CorrectiveActions.Count(c => c.IncidentId == i.Id), db.CorrectiveActions.Count(c => c.IncidentId == i.Id && c.CompletedAt == null)));
    }

    private IQueryable<CorrectiveActionRow> CorrectiveActions(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive; var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return (from c in db.CorrectiveActions.AsNoTracking()
                join u in db.Users on c.ResponsiblePersonId equals u.Id
                join i in db.Incidents on c.IncidentId equals i.Id into incidents
                from inc in incidents.DefaultIfEmpty()
                where (q.Status == null || c.Status == q.Status) && (q.SiteId == null || c.SiteId == q.SiteId) && (q.UserId == null || c.ResponsiblePersonId == q.UserId) && (since == null || c.CreatedAt >= since) && (until == null || c.CreatedAt < until)
                orderby c.DueDate, c.CreatedAt
                select new CorrectiveActionRow(c.Title ?? c.Description, inc.Title, c.Severity, c.Status, c.DueDate, u.FullName, c.CompletedAt, c.CompletedAt == null && c.DueDate < today));
    }

    private IQueryable<RiskRow> Risks(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from r in db.RiskAssessments.AsNoTracking()
                join p in db.Permits on r.PermitId equals p.Id
                join s in db.Sites on p.SiteId equals s.Id
                where (q.Status == null || r.RiskLevel == q.Status) && (q.SiteId == null || p.SiteId == q.SiteId) && (since == null || r.CreatedAt >= since) && (until == null || r.CreatedAt < until)
                orderby r.RiskScore descending, r.CreatedAt descending
                select new RiskRow(p.PermitNumber, s.Name, r.HazardDescription, r.Likelihood, r.Severity, r.RiskScore, r.RiskLevel, r.ResidualRiskScore, r.ResidualRiskLevel, r.ReviewStatus, r.Source, r.ControlMeasures));
    }

    private IQueryable<StopWorkRow> StopWork(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from c in db.StopWorkCases.AsNoTracking()
                join p in db.Permits on c.PermitId equals p.Id
                join s in db.Sites on p.SiteId equals s.Id
                join u in db.Users on c.ReportedById equals u.Id
                where (q.Status == null || c.Status == q.Status) && (q.SiteId == null || p.SiteId == q.SiteId) && (since == null || c.CreatedAt >= since) && (until == null || c.CreatedAt < until)
                orderby c.CreatedAt descending
                select new StopWorkRow(p.PermitNumber, c.Title, s.Name, u.FullName, c.CreatedAt, c.Status, c.ClosedAt, c.UnsafeCondition));
    }

    private IQueryable<SiteStatRow> Sites(ReportQuery q)
    {
        var now = DateTime.UtcNow;
        return (from s in db.Sites.AsNoTracking()
                where q.SiteId == null || s.Id == q.SiteId
                orderby s.Name
                select new SiteStatRow(s.Name,
                    db.Permits.Count(p => p.SiteId == s.Id),
                    db.Permits.Count(p => p.SiteId == s.Id && p.Status == "ACTIVE"),
                    db.Permits.Count(p => p.SiteId == s.Id && PendingStatuses.Contains(p.Status)),
                    db.Permits.Count(p => p.SiteId == s.Id && p.Status == "STOPPED"),
                    db.Permits.Count(p => p.SiteId == s.Id && p.Status == "CLOSED"),
                    db.Tasks.Count(t => t.SiteId == s.Id),
                    db.Tasks.Count(t => t.SiteId == s.Id && t.Stage == "RELEASED" && t.PlannedEndAt < now && !db.Permits.Any(p => p.TaskId == t.Id && p.Status == "CLOSED")),
                    db.Incidents.Count(i => i.SiteId == s.Id),
                    db.CorrectiveActions.Count(c => c.SiteId == s.Id && c.CompletedAt == null)));
    }

    /// <summary>The audit trail without stored values, addresses, user agents or request ids: who did what to which record, and when.</summary>
    private IQueryable<AuditRow> Audit(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from l in db.AuditLogs.AsNoTracking()
                join u in db.Users on l.ActorUserId equals u.Id into actors
                from actor in actors.DefaultIfEmpty()
                where (q.Action == null || l.Action == q.Action) && (q.UserId == null || l.ActorUserId == q.UserId) && (since == null || l.CreatedAt >= since) && (until == null || l.CreatedAt < until)
                orderby l.CreatedAt descending, l.Id descending
                select new AuditRow(l.CreatedAt, l.Action, actor.FullName, l.EntityType, l.EntityId));
    }

    // ---------------------------------------------------------------------- platform owner (separate commercial tables only)

    private IQueryable<AgreementRow> Agreements(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive; var status = q.Status?.ToUpperInvariant().Replace('-', '_');
        return (from a in db.Agreements.AsNoTracking()
                join c in db.CommercialCustomers on a.CustomerId equals c.Id
                join z in db.Quotations on a.QuotationId equals z.Id
                where (status == null || a.Status == status) && (since == null || a.CreatedAt >= since) && (until == null || a.CreatedAt < until)
                orderby a.StartDate descending, c.Name
                select new AgreementRow(c.Name, a.Status, a.StartDate, a.EndDate, z.Sites, z.Users, z.Currency, (decimal)z.TotalMinor / (z.Currency == "JOD" ? 1000m : 100m)));
    }

    private IQueryable<InvoiceRow> Invoices(ReportQuery q, bool outstandingOnly)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive; var status = q.Status?.ToUpperInvariant(); var today = DateOnly.FromDateTime(DateTime.UtcNow);
        return (from i in db.Invoices.AsNoTracking()
                join a in db.Agreements on i.AgreementId equals a.Id
                join c in db.CommercialCustomers on a.CustomerId equals c.Id
                where (!outstandingOnly || i.Status == "ISSUED") && (status == null || i.Status == status) && (since == null || i.IssuedAt >= since) && (until == null || i.IssuedAt < until)
                orderby i.DueDate, i.Number
                select new InvoiceRow(i.Number, c.Name, i.Currency, (decimal)i.TotalMinor / (i.Currency == "JOD" ? 1000m : 100m), i.Status, i.DueDate, i.IssuedAt,
                    i.Status == "ISSUED" && i.DueDate < today ? EF.Functions.DateDiffDay(i.DueDate.ToDateTime(TimeOnly.MinValue), DateTime.UtcNow.Date) : 0));
    }

    private IQueryable<PaymentRow> Payments(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from p in db.Payments.AsNoTracking()
                join i in db.Invoices on p.InvoiceId equals i.Id
                join a in db.Agreements on i.AgreementId equals a.Id
                join c in db.CommercialCustomers on a.CustomerId equals c.Id
                where (since == null || p.RecordedAt >= since) && (until == null || p.RecordedAt < until)
                orderby p.PaidDate descending, i.Number
                select new PaymentRow(i.Number, c.Name, p.Method, p.Currency, (decimal)p.TotalMinor / (p.Currency == "JOD" ? 1000m : 100m), p.PaidDate, p.Reference));
    }

    private IQueryable<ActivityRow> Activity(ReportQuery q)
    {
        var since = q.FromUtc; var until = q.ToUtcExclusive;
        return (from e in db.CommercialAuditEvents.AsNoTracking()
                where (since == null || e.OccurredAt >= since) && (until == null || e.OccurredAt < until)
                orderby e.OccurredAt descending, e.Id
                select new ActivityRow(e.OccurredAt, e.EventType, e.EntityId, e.Actor, e.Note));
    }
}
