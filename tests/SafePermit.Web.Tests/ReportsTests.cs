using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Reports;

namespace SafePermit.Web.Tests;

/// <summary>Phase 12: reports and CSV export against the real database: authorization matrix, filters, isolation of company and commercial data, CSV safety, audit of exports, bounded queries.</summary>
[Collection("app")]
public sealed class ReportsTests(AppFixture app)
{
    private sealed record Seed(string SiteId, string SiteName, string OtherSiteId, string OtherSiteName, User Worker, User Supervisor, string PermitActive, string PermitClosed, string PermitPending, string InjectedTitle, string TaskOverdue, string TaskDone);

    private static readonly string[] All = ["permits", "approvals", "tasks", "incidents", "corrective-actions", "risks", "stop-work", "sites", "audit"];

    private async Task<Seed> SeedAsync()
    {
        var (siteId, areaId, typeId) = await app.CreateScopeAsync();
        var (otherSite, otherArea, otherType) = await app.CreateScopeAsync();
        var worker = await app.CreateUserAsync($"rw-{Guid.NewGuid():N}@rep.test", RoleKeys.Worker);
        var supervisor = await app.CreateUserAsync($"rs-{Guid.NewGuid():N}@rep.test", RoleKeys.Supervisor);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.AsNoTracking().SingleAsync(s => s.Id == siteId);
        var other = await db.Sites.AsNoTracking().SingleAsync(s => s.Id == otherSite);
        var org = site.OrganizationId;
        var matrix = await scope.ServiceProvider.GetRequiredService<PermitConfiguration>().EnsureMatrixAsync(org);
        string tag = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        Permit P(string status, string title, string? taskId = null, string? siteOverride = null, string? areaOverride = null) => new()
        {
            OrganizationId = org, PermitTypeId = siteOverride is null ? typeId : otherType, SiteId = siteOverride ?? siteId, WorkAreaId = areaOverride ?? areaId, RequestedById = worker.Id, SupervisorId = supervisor.Id,
            PermitNumber = $"PTW-R{tag}-{status[..3]}", Title = title, Description = "Report seed", PlannedStartAt = DateTime.UtcNow.AddHours(-3), PlannedEndAt = DateTime.UtcNow.AddHours(3), PlannedWorkerCount = 1, RequiredPpe = "",
            Status = status, TaskId = taskId, SubmittedAt = DateTime.UtcNow.AddHours(-2), ClosedAt = status == "CLOSED" ? DateTime.UtcNow : null,
        };
        var injected = "=HYPERLINK(\"http://evil.example\",\"click\")";
        var overdue = new WorkTask { OrganizationId = org, Title = "Overdue task " + tag, Description = "Seed", PermitTypeId = typeId, SiteId = siteId, WorkAreaId = areaId, PlannedStartAt = DateTime.UtcNow.AddDays(-2), PlannedEndAt = DateTime.UtcNow.AddDays(-1), SupervisorId = supervisor.Id, Stage = "RELEASED", ReleasedAt = DateTime.UtcNow.AddDays(-3) };
        var done = new WorkTask { OrganizationId = org, Title = "Done task " + tag, Description = "Seed", PermitTypeId = typeId, SiteId = siteId, WorkAreaId = areaId, PlannedStartAt = DateTime.UtcNow.AddDays(-2), PlannedEndAt = DateTime.UtcNow.AddDays(-1), SupervisorId = supervisor.Id, Stage = "RELEASED", ReleasedAt = DateTime.UtcNow.AddDays(-3) };
        db.Tasks.AddRange(overdue, done);
        await db.SaveChangesAsync();
        var active = P("ACTIVE", injected); var closed = P("CLOSED", "Closed job " + tag, done.Id); var pending = P("PENDING_SAFETY_REVIEW", "Pending job " + tag);
        var elsewhere = P("ACTIVE", "Other site job " + tag, null, otherSite, otherArea); elsewhere.PermitNumber = $"PTW-R{tag}-OTH";
        db.Permits.AddRange(active, closed, pending, elsewhere);
        await db.SaveChangesAsync();
        db.PermitApprovals.Add(new PermitApproval { PermitId = active.Id, ReviewCycle = 1, StepOrder = 1, StepName = "Supervisor review", RequiredRoleId = (await db.Roles.FirstAsync(r => r.Key == RoleKeys.Supervisor)).Id, Decision = "APPROVED", DecidedAt = DateTime.UtcNow, DecidedById = supervisor.Id });
        db.RiskAssessments.Add(new RiskAssessment { OrganizationId = org, PermitId = active.Id, RiskMatrixId = matrix.Id, HazardDescription = "Sparks " + tag, ControlMeasures = "Fire watch", Likelihood = 4, Severity = 4, RiskScore = 16, RiskLevel = "HIGH", ResidualLikelihood = 2, ResidualSeverity = 2, ResidualRiskScore = 4, ResidualRiskLevel = "LOW", CreatedById = worker.Id, ReviewStatus = "PENDING", Source = "BASELINE" });
        db.StopWorkCases.Add(new StopWorkCase { OrganizationId = org, PermitId = active.Id, ReportedById = worker.Id, Title = "Gas smell " + tag, UnsafeCondition = "Gas smell near the tank", Status = "OPEN" });
        var incident = new Incident { OrganizationId = org, SiteId = siteId, Title = "Near miss " + tag, Description = "A tool fell", IncidentType = "NEAR_MISS", Severity = "LOW", ReportedById = worker.Id, OccurredAt = DateTime.UtcNow.AddDays(-1), InvestigationStatus = "OPEN" };
        db.Incidents.Add(incident);
        await db.SaveChangesAsync();
        db.CorrectiveActions.Add(new CorrectiveAction { OrganizationId = org, SiteId = siteId, IncidentId = incident.Id, SourceType = "INCIDENT", Title = "Fix the rack " + tag, Description = "Fix it", DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-3)), ResponsiblePersonId = supervisor.Id, Severity = "MEDIUM", Status = "OPEN", Mandatory = true });
        db.AuditLogs.Add(new AuditLog { Action = "REPORT_SEED_" + tag, ActorUserId = supervisor.Id, EntityType = "permit", EntityId = active.Id, NewValues = "{\"secret\":\"SECRET-VALUE-" + tag + "\"}", IpAddress = "203.0.113.9", UserAgent = "SeedAgent/1.0", OrganizationId = org });
        await db.SaveChangesAsync();
        return new Seed(siteId, site.Name, otherSite, other.Name, worker, supervisor, active.PermitNumber, closed.PermitNumber, pending.PermitNumber, injected, overdue.Title, done.Title);
    }

    private async Task<HttpClient> AdminAsync()
    {
        var email = $"ra-{Guid.NewGuid():N}@rep.test";
        await app.CreateUserAsync(email, RoleKeys.SystemAdmin);
        var client = app.NewClient(); await client.LoginAsync(email);
        return client;
    }

    private static async Task<JsonElement> JsonOf(HttpResponseMessage r) => await r.Content.ReadFromJsonAsync<JsonElement>();
    private static string Rows(JsonElement report) => report.GetProperty("rows").GetRawText();
    private static int Col(JsonElement report, string key) => report.GetProperty("columns").EnumerateArray().Select((c, i) => (c.GetProperty("key").GetString(), i)).First(x => x.Item1 == key).i;

    // ---------------------------------------------------------------- authorization matrix

    [Fact]
    public async Task Only_a_company_wide_Admin_can_read_or_export_company_reports()
    {
        var seed = await SeedAsync();
        var anonymous = app.NewClient();
        var worker = app.NewClient(); await worker.LoginAsync(seed.Worker.Email!);
        var supervisor = app.NewClient(); await supervisor.LoginAsync(seed.Supervisor.Email!);
        var safetyEmail = $"rsafe-{Guid.NewGuid():N}@rep.test"; await app.CreateUserAsync(safetyEmail, RoleKeys.SafetyOfficer);
        var safety = app.NewClient(); await safety.LoginAsync(safetyEmail);
        var siteAdminEmail = $"rsa-{Guid.NewGuid():N}@rep.test"; var siteAdmin = await app.CreateUserAsync(siteAdminEmail); await app.GrantSiteRoleAsync(siteAdmin, RoleKeys.Admin, seed.SiteId);
        var siteAdminClient = app.NewClient(); await siteAdminClient.LoginAsync(siteAdminEmail);
        var ownerEmail = $"rowner-{Guid.NewGuid():N}@rep.test"; await app.CreateUserAsync(ownerEmail, RoleKeys.PlatformOwner);
        var owner = app.NewClient(); await owner.LoginAsync(ownerEmail);
        var admin = await AdminAsync();
        foreach (var path in new[] { "/api/admin/reports", "/api/admin/reports/permits", "/api/admin/reports/permits/export", "/api/admin/reports/audit/export" })
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(path)).StatusCode);
            foreach (var (who, client) in new[] { ("worker", worker), ("supervisor", supervisor), ("safety", safety), ("site-limited admin", siteAdminClient), ("platform owner", owner) })
                Assert.True((await client.GetAsync(path)).StatusCode == HttpStatusCode.Forbidden, $"{who} must not read {path}");
            Assert.Equal(HttpStatusCode.OK, (await admin.GetAsync(path)).StatusCode);
        }
        // The platform owner's reports are closed to the company Admin the same way.
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/owner/reports/invoices")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/owner/reports/invoices/export")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/owner/reports")).StatusCode);
    }

    // ---------------------------------------------------------------- content and filters

    [Fact]
    public async Task Every_company_report_runs_against_the_database_and_shows_the_seeded_records()
    {
        var seed = await SeedAsync(); var admin = await AdminAsync();
        var catalog = await JsonOf(await admin.GetAsync("/api/admin/reports"));
        Assert.Equal(All.Order().ToArray(), catalog.EnumerateArray().Select(r => r.GetProperty("id").GetString()!).Order().ToArray());
        foreach (var id in All)
        {
            var response = await admin.GetAsync($"/api/admin/reports/{id}?pageSize=200");
            Assert.True(response.IsSuccessStatusCode, id + " -> " + (int)response.StatusCode + " " + await response.Content.ReadAsStringAsync());
            var report = await JsonOf(response);
            Assert.True(report.GetProperty("columns").GetArrayLength() > 0, id);
            Assert.Equal(report.GetProperty("columns").GetArrayLength(), report.GetProperty("rows")[0].GetArrayLength());
        }
        var permits = await JsonOf(await admin.GetAsync($"/api/admin/reports/permits?siteId={seed.SiteId}&pageSize=200"));
        foreach (var number in new[] { seed.PermitActive, seed.PermitClosed, seed.PermitPending }) Assert.Contains(number, Rows(permits));
        Assert.Equal(3, permits.GetProperty("total").GetInt32());
        Assert.Contains("Overdue", Rows(await JsonOf(await admin.GetAsync($"/api/admin/reports/tasks?siteId={seed.SiteId}&status=overdue"))));
        Assert.DoesNotContain(seed.TaskDone, Rows(await JsonOf(await admin.GetAsync($"/api/admin/reports/tasks?siteId={seed.SiteId}&status=overdue"))));
        Assert.Contains(seed.TaskDone, Rows(await JsonOf(await admin.GetAsync($"/api/admin/reports/tasks?siteId={seed.SiteId}&status=completed"))));
        var sites = await JsonOf(await admin.GetAsync($"/api/admin/reports/sites?siteId={seed.SiteId}"));
        var siteRow = sites.GetProperty("rows")[0];
        Assert.Equal(seed.SiteName, siteRow[0].GetString());
        Assert.Equal(3, siteRow[Col(sites, "permits")].GetInt32()); Assert.Equal(1, siteRow[Col(sites, "activePermits")].GetInt32()); Assert.Equal(1, siteRow[Col(sites, "pendingReview")].GetInt32());
        Assert.Equal(1, siteRow[Col(sites, "overdueTasks")].GetInt32()); Assert.Equal(1, siteRow[Col(sites, "incidents")].GetInt32()); Assert.Equal(1, siteRow[Col(sites, "openCorrectiveActions")].GetInt32());
    }

    [Fact]
    public async Task Filters_are_applied_on_the_server_and_unknown_sites_and_bad_ranges_are_refused()
    {
        var seed = await SeedAsync(); var admin = await AdminAsync();
        var byStatus = await JsonOf(await admin.GetAsync($"/api/admin/reports/permits?siteId={seed.SiteId}&status=CLOSED"));
        Assert.Equal(1, byStatus.GetProperty("total").GetInt32()); Assert.Contains(seed.PermitClosed, Rows(byStatus));
        var other = await JsonOf(await admin.GetAsync($"/api/admin/reports/permits?siteId={seed.OtherSiteId}"));
        Assert.DoesNotContain(seed.PermitActive, Rows(other)); Assert.Contains("Other site job", Rows(other));
        var future = DateTime.UtcNow.AddDays(3).ToString("yyyy-MM-dd");
        Assert.Equal(0, (await JsonOf(await admin.GetAsync($"/api/admin/reports/permits?siteId={seed.SiteId}&from={future}"))).GetProperty("total").GetInt32());
        var byWorker = await JsonOf(await admin.GetAsync($"/api/admin/reports/permits?userId={seed.Worker.Id}&pageSize=200"));
        Assert.Equal(4, byWorker.GetProperty("total").GetInt32());
        Assert.Equal("SITE_NOT_FOUND", await (await admin.GetAsync("/api/admin/reports/permits?siteId=not-a-site")).ErrorCodeAsync());
        Assert.Equal("INVALID_DATE_RANGE", await (await admin.GetAsync("/api/admin/reports/permits?from=2026-02-01&to=2026-01-01")).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await admin.GetAsync("/api/admin/reports/nothing")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync("/api/admin/reports/permits?from=garbage")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await admin.GetAsync("/api/admin/reports/permits?status=" + new string('x', 200))).StatusCode);
    }

    [Fact]
    public async Task Pages_are_bounded_and_the_page_size_is_capped()
    {
        await SeedAsync(); var admin = await AdminAsync();
        var big = await JsonOf(await admin.GetAsync("/api/admin/reports/permits?pageSize=100000"));
        Assert.Equal(ReportShaper.MaxPageSize, big.GetProperty("pageSize").GetInt32());
        var one = await JsonOf(await admin.GetAsync("/api/admin/reports/permits?pageSize=1&page=2"));
        Assert.Equal(1, one.GetProperty("rows").GetArrayLength()); Assert.Equal(2, one.GetProperty("page").GetInt32());
        Assert.True(one.GetProperty("total").GetInt32() >= 4);
        Assert.Equal(1, (await JsonOf(await admin.GetAsync("/api/admin/reports/permits?pageSize=0&page=-3"))).GetProperty("page").GetInt32());
    }

    // ---------------------------------------------------------------- CSV safety, audit, exposure

    [Fact]
    public async Task CSV_export_neutralises_formulas_escapes_cells_and_is_a_no_store_attachment()
    {
        var seed = await SeedAsync(); var admin = await AdminAsync();
        var response = await admin.GetAsync($"/api/admin/reports/permits/export?siteId={seed.SiteId}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/csv", response.Content.Headers.ContentType!.MediaType);
        Assert.Contains("attachment", response.Content.Headers.ContentDisposition!.ToString()); Assert.Contains(".csv", response.Content.Headers.ContentDisposition!.ToString());
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        var bytes = await response.Content.ReadAsByteArrayAsync();
        Assert.Equal(new byte[] { 0xEF, 0xBB, 0xBF }, bytes[..3]);                            // UTF-8 byte-order mark: Arabic opens correctly
        var text = Encoding.UTF8.GetString(bytes);
        Assert.StartsWith("﻿Number,Title,Type,Site,Area,Status", text);
        Assert.Contains("\"'=HYPERLINK(\"\"http://evil.example\"\",\"\"click\"\")\"", text);   // the formula is text with a leading apostrophe, quoted and escaped
        Assert.DoesNotContain(",=HYPERLINK", text); Assert.DoesNotContain("\n=HYPERLINK", text);
        foreach (var line in text.Split("\r\n", StringSplitOptions.RemoveEmptyEntries).Skip(1)) Assert.DoesNotMatch(@"^[=+@]", line.Replace("﻿", ""));
    }

    [Theory]
    [InlineData("=1+1", "'=1+1")] [InlineData("+cmd|' /C calc'!A0", "'+cmd|' /C calc'!A0")] [InlineData("-2+3", "'-2+3")] [InlineData("@SUM(A1)", "'@SUM(A1)")]
    [InlineData("\tHidden", "'\tHidden")] [InlineData(" =1+1", "' =1+1")] [InlineData("plain", "plain")] [InlineData("a,b", "\"a,b\"")] [InlineData("say \"hi\"", "\"say \"\"hi\"\"\"")] [InlineData("line1\nline2", "\"line1\nline2\"")]
    public void CSV_cells_are_safe(string input, string expected) => Assert.Equal(expected, CsvWriter.Cell(input));

    [Fact]
    public void Numbers_dates_and_empty_values_are_written_as_typed_values_not_as_text()
    {
        Assert.Equal("-5", CsvWriter.Cell(-5)); Assert.Equal("1200.5", CsvWriter.Cell(1200.5m)); Assert.Equal("", CsvWriter.Cell(null));
        Assert.Equal("2026-11-07", CsvWriter.Cell(new DateOnly(2026, 11, 7))); Assert.Equal("2026-11-07 09:30:00", CsvWriter.Cell(new DateTime(2026, 11, 7, 9, 30, 0, DateTimeKind.Utc)));
        Assert.Equal("Yes", CsvWriter.Cell(true)); Assert.Equal("'-5", CsvWriter.Cell("-5"));
    }

    [Fact]
    public async Task The_audit_report_shows_who_did_what_but_never_stored_values_addresses_or_agents_and_exports_are_audited()
    {
        var seed = await SeedAsync(); var admin = await AdminAsync();
        var action = (await JsonOf(await admin.GetAsync($"/api/admin/reports/audit?userId={seed.Supervisor.Id}"))).GetProperty("rows")[0][1].GetString()!;
        var audit = await JsonOf(await admin.GetAsync($"/api/admin/reports/audit?action={action}"));
        Assert.Equal(["at", "action", "actor", "entityType", "entityId"], audit.GetProperty("columns").EnumerateArray().Select(c => c.GetProperty("key").GetString()).ToArray());
        var raw = audit.GetRawText();
        Assert.DoesNotContain("SECRET-VALUE", raw); Assert.DoesNotContain("203.0.113.9", raw); Assert.DoesNotContain("SeedAgent", raw);
        var csv = await (await admin.GetAsync($"/api/admin/reports/audit/export?action={action}")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("SECRET-VALUE", csv); Assert.DoesNotContain("203.0.113.9", csv);
        // The export itself is on the audit trail with its filters and row count (and no row data).
        var exported = await JsonOf(await admin.GetAsync("/api/admin/reports/audit?action=REPORT_EXPORTED&pageSize=200"));
        Assert.Contains("REPORT_EXPORTED", Rows(exported)); Assert.Contains("audit", Rows(exported));
        using var scope = app.Services.CreateScope();
        var note = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().AuditLogs.AsNoTracking().Where(a => a.Action == "REPORT_EXPORTED" && a.EntityId == "audit").OrderByDescending(a => a.Id).Select(a => a.NewValues).FirstAsync();
        Assert.Contains("\"rows\":", note); Assert.Contains(action, note); Assert.DoesNotContain("SECRET-VALUE", note);
    }

    [Fact]
    public async Task Reports_never_contain_passwords_tokens_or_contact_details()
    {
        var seed = await SeedAsync(); var admin = await AdminAsync();
        foreach (var id in All)
        {
            var text = Encoding.UTF8.GetString(await (await admin.GetAsync($"/api/admin/reports/{id}/export")).Content.ReadAsByteArrayAsync());
            // Action codes in the audit trail are labels (PASSWORD_RESET_COMPLETED, ...), so the generic words are only checked in the other reports; what must never appear anywhere is a stored value.
            var words = id == "audit" ? Array.Empty<string>() : new[] { "Password", "token" };
            foreach (var forbidden in new[] { "PasswordHash", "SecurityStamp", seed.Worker.Email!, seed.Supervisor.Email!, "@rep.test", "CfDJ8", "#token=", "sk_test_", "whsec_" }.Concat(words))
                Assert.True(!text.Contains(forbidden, StringComparison.OrdinalIgnoreCase), $"{id} exposes {forbidden}");
        }
    }

    // ---------------------------------------------------------------- limits and efficiency

    [Fact]
    public async Task An_export_larger_than_the_maximum_is_refused_not_silently_cut()
    {
        var seed = await SeedAsync();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var action = "BULK_" + Guid.NewGuid().ToString("N")[..6];
            db.AuditLogs.AddRange(Enumerable.Range(0, 150).Select(i => new AuditLog { Action = action, ActorUserId = seed.Supervisor.Id, EntityType = "x", EntityId = i.ToString() }));
            await db.SaveChangesAsync();
            var small = new ReportService(db, new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?> { ["Reports:MaxExportRows"] = "100" }).Build());
            var tooMany = await Assert.ThrowsAsync<ReportException>(() => small.CompanyAsync("audit", new ReportQuery(Action: action), export: true, default));
            Assert.Equal(("EXPORT_TOO_LARGE", 413), (tooMany.Code, tooMany.Status));
            var page = await small.CompanyAsync("audit", new ReportQuery(Action: action, PageSize: 50), export: false, default);   // the same data is still reachable page by page
            Assert.Equal((150, 50), (page.Total, page.Rows.Count));
        }
    }

    [Fact]
    public async Task Every_report_is_answered_with_a_fixed_small_number_of_database_commands_whatever_the_row_count()
    {
        await SeedAsync();
        var commands = new CommandCounter();
        var options = new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(app.Services.GetRequiredService<IConfiguration>().GetConnectionString("SafePermit")).AddInterceptors(commands).Options;
        await using var db = new SafePermitDbContext(options);
        var service = new ReportService(db, new ConfigurationBuilder().Build());
        foreach (var info in ReportService.CompanyReports.Concat(ReportService.OwnerReports))
        {
            commands.Count = 0;
            var owner = ReportService.OwnerReports.Any(r => r.Id == info.Id);
            var result = owner ? await service.OwnerAsync(info.Id, new ReportQuery(PageSize: 200), false, default) : await service.CompanyAsync(info.Id, new ReportQuery(PageSize: 200), false, default);
            Assert.True(commands.Count <= 2, $"{info.Id} used {commands.Count} commands for {result.Rows.Count} rows (expected a count and one page)");
        }
    }

    private sealed class CommandCounter : DbCommandInterceptor
    {
        public int Count;
        public override ValueTask<InterceptionResult<System.Data.Common.DbDataReader>> ReaderExecutingAsync(System.Data.Common.DbCommand command, CommandEventData eventData, InterceptionResult<System.Data.Common.DbDataReader> result, CancellationToken cancellationToken = default)
        { Interlocked.Increment(ref Count); return base.ReaderExecutingAsync(command, eventData, result, cancellationToken); }
    }
}
