using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SafePermit.Data;
using SafePermit.Web.Commercial;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Reports;

/// <summary>Query-string parameters of a report. Everything is optional, bounded and validated before it reaches a query.</summary>
public sealed class ReportParams
{
    public string? Status { get; set; }
    public string? SiteId { get; set; }
    public DateOnly? From { get; set; }
    public DateOnly? To { get; set; }
    public string? UserId { get; set; }
    public string? Action { get; set; }
    public int Page { get; set; } = 1;
    public int PageSize { get; set; } = 25;

    public ReportQuery ToQuery()
    {
        static string? Clean(string? v, int max) => string.IsNullOrWhiteSpace(v) ? null : v.Trim().Length <= max ? v.Trim() : throw new ReportException("INVALID_FILTER");
        return new ReportQuery(Clean(Status, 40), Clean(SiteId, 64), From, To, Clean(UserId, 64), Clean(Action, 80), Math.Max(1, Page), Math.Clamp(PageSize, 1, ReportShaper.MaxPageSize));
    }

    /// <summary>The filters that were used, for the audit record of an export (no personal data: only the names and ids the user typed or picked).</summary>
    public static object Describe(ReportQuery q) => new { q.Status, q.SiteId, from = q.From?.ToString("yyyy-MM-dd"), to = q.To?.ToString("yyyy-MM-dd"), q.UserId, q.Action };
}

public abstract class ReportsControllerBase : ControllerBase
{
    protected IActionResult Fail(ReportException e) => StatusCode(e.Status, new ErrorResponse(e.Code, e.Code));
    protected IActionResult Csv(ReportResult report)
    {
        Response.Headers.CacheControl = "no-store";
        return File(CsvWriter.Render(report), "text/csv; charset=utf-8", $"safepermit-{report.Id}-{DateTime.UtcNow:yyyyMMdd-HHmm}.csv");
    }
}

/// <summary>
/// Reports for the company Admin (company-wide Admin only, the same policy as the rest of administration). The installation is one company, so these read only that company's
/// operational data; a site-limited account is not an Admin and gets 403, and the platform owner gets 403. Exports are written to the audit trail.
/// </summary>
[ApiController]
[Route("api/admin/reports")]
[Authorize(Policy = Policies.Admin)]
public sealed class AdminReportsController(ReportService reports, AuditWriter audit, SafePermitDbContext db) : ReportsControllerBase
{
    [HttpGet]
    public IActionResult Catalog() => Ok(ReportService.CompanyReports);

    [HttpGet("{id}")]
    public async Task<IActionResult> View(string id, [FromQuery] ReportParams p, CancellationToken cancel)
    {
        try { var q = p.ToQuery(); await reports.ValidateAsync(q, cancel); return Ok(await reports.CompanyAsync(id, q, export: false, cancel)); }
        catch (ReportException e) { return Fail(e); }
    }

    [HttpGet("{id}/export")]
    public async Task<IActionResult> Export(string id, [FromQuery] ReportParams p, CancellationToken cancel)
    {
        try
        {
            var q = p.ToQuery(); await reports.ValidateAsync(q, cancel);
            var report = await reports.CompanyAsync(id, q, export: true, cancel);
            audit.Add("REPORT_EXPORTED", User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value, "report", id, JsonSerializer.Serialize(new { rows = report.Rows.Count, filters = ReportParams.Describe(q) }));
            await db.SaveChangesAsync(cancel);
            return Csv(report);
        }
        catch (ReportException e) { return Fail(e); }
    }
}

/// <summary>Reports for the platform owner over the separate commercial tables. A company Admin gets 403; nothing here touches company operational data.</summary>
[ApiController]
[Route("api/owner/reports")]
[Authorize(Policy = Policies.PlatformOwner)]
public sealed class OwnerReportsController(ReportService reports, CommercialService commercial, SafePermitDbContext db) : ReportsControllerBase
{
    [HttpGet]
    public IActionResult Catalog() => Ok(ReportService.OwnerReports);

    [HttpGet("{id}")]
    public async Task<IActionResult> View(string id, [FromQuery] ReportParams p, CancellationToken cancel)
    {
        try { var q = p.ToQuery(); await reports.ValidateAsync(q, cancel); return Ok(await reports.OwnerAsync(id, q, export: false, cancel)); }
        catch (ReportException e) { return Fail(e); }
    }

    [HttpGet("{id}/export")]
    public async Task<IActionResult> Export(string id, [FromQuery] ReportParams p, CancellationToken cancel)
    {
        try
        {
            var q = p.ToQuery(); await reports.ValidateAsync(q, cancel);
            var report = await reports.OwnerAsync(id, q, export: true, cancel);
            commercial.Audit("REPORT_EXPORTED", id, JsonSerializer.Serialize(new { rows = report.Rows.Count, filters = ReportParams.Describe(q) }));
            await db.SaveChangesAsync(cancel);
            return Csv(report);
        }
        catch (ReportException e) { return Fail(e); }
    }
}
