using System.Net;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Theory]
    [InlineData("review", "COMPLETION_REPORT_ACKNOWLEDGED")]
    [InlineData("withdraw", "COMPLETION_REPORT_WITHDRAWN")]
    public async Task A_failed_report_audit_preserves_the_report_and_all_hazard_answers(string action, string auditAction)
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var count = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        var original = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report");
        var reportId = original.GetProperty("id").GetString();
        var failure = new FailTransitionAudit(id, auditAction);
        using var failingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));
        using var client = failingApp.CreateClient();
        await client.LoginAsync(action == "review" ? f.SupervisorUser.Email! : f.WorkerUser.Email!);
        var refused = await client.PostJsonAsync($"/api/permits/{id}/report/{action}", new { reportId, decision = "acknowledge" });
        Assert.Equal(HttpStatusCode.InternalServerError, refused.StatusCode);
        Assert.True(failure.Triggered);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var report = await db.PermitCompletionReports.SingleAsync(r => r.Id == reportId);
        Assert.Equal("SUBMITTED", report.Status);
        Assert.Null(report.ReviewedById);
        Assert.Equal(count, await db.PermitCompletionReportHazards.CountAsync(h => h.ReportId == reportId));
        Assert.False(await db.AuditLogs.AnyAsync(a => a.EntityId == id && a.Action == auditAction));
    }

    [Fact]
    public async Task Withdrawal_racing_acknowledgment_cannot_delete_an_acknowledged_report()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var count = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        var reportId = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report").GetProperty("id").GetString();
        var responses = await Task.WhenAll(
            f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge", reportId }),
            f.Worker.PostJsonAsync($"/api/permits/{id}/report/withdraw", new { reportId }));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var report = await db.PermitCompletionReports.SingleOrDefaultAsync(r => r.Id == reportId);
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.EntityId == id && (a.Action == "COMPLETION_REPORT_ACKNOWLEDGED" || a.Action == "COMPLETION_REPORT_WITHDRAWN")));
        if (responses[0].StatusCode == HttpStatusCode.OK)
        {
            Assert.NotNull(report);
            Assert.Equal("ACKNOWLEDGED", report.Status);
            Assert.Equal(count, await db.PermitCompletionReportHazards.CountAsync(h => h.ReportId == reportId));
        }
        else Assert.Null(report);
    }

    [Fact]
    public async Task A_review_of_an_older_report_cannot_acknowledge_the_workers_new_revision()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var count = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        var original = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report");
        var originalId = original.GetProperty("id").GetString();
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "return", comment = "Clarify the handback details", reportId = originalId })).StatusCode);
        var latest = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report");
        var latestId = latest.GetProperty("id").GetString();
        Assert.NotEqual(originalId, latestId);
        var refused = await f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge", comment = "Old screen decision", reportId = originalId });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await refused.ErrorCodeAsync());
        var unchanged = (await Json(await f.Admin.GetAsync($"/api/permits/{id}"))).GetProperty("report");
        Assert.Equal(latestId, unchanged.GetProperty("id").GetString());
        Assert.Equal("SUBMITTED", unchanged.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge", reportId = latestId })).StatusCode);
    }

    [Fact]
    public async Task An_old_withdrawal_cannot_remove_a_new_report_even_when_the_revision_number_is_reused()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var count = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        var original = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report");
        var originalId = original.GetProperty("id").GetString();
        Assert.Equal(HttpStatusCode.OK, (await f.Worker.PostJsonAsync($"/api/permits/{id}/report/withdraw", new { reportId = originalId })).StatusCode);
        var latest = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report");
        Assert.Equal(original.GetProperty("revision").GetInt32(), latest.GetProperty("revision").GetInt32());
        Assert.NotEqual(originalId, latest.GetProperty("id").GetString());
        var refused = await f.Worker.PostJsonAsync($"/api/permits/{id}/report/withdraw", new { reportId = originalId });
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await refused.ErrorCodeAsync());
        Assert.Equal(latest.GetProperty("id").GetString(), (await Json(await f.Admin.GetAsync($"/api/permits/{id}"))).GetProperty("report").GetProperty("id").GetString());
    }

    [Fact]
    public async Task Competing_report_decisions_leave_one_winner_and_one_review_audit()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var count = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        var reportId = (await Json(await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(count)))).GetProperty("report").GetProperty("id").GetString();
        var responses = await Task.WhenAll(
            f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge", reportId }),
            f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "return", reportId, comment = "Clarify the handback details" }));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.EntityId == id && (a.Action == "COMPLETION_REPORT_ACKNOWLEDGED" || a.Action == "COMPLETION_REPORT_RETURNED")));
    }

    [Fact]
    public async Task Closing_a_stop_case_and_requesting_resume_never_allows_direct_activation()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var stop = await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/stop-work", new { permit = id, title = "Unexpected energy source", unsafeCondition = "Unexpected energy requires inspection before work continues" }));
        async Task RefuseActivation()
        {
            var before = await StandingAsync(f.Admin, id);
            Assert.Equal("STOPPED", before.Status);
            var refused = await f.Admin.PostJsonAsync($"/api/permits/{id}/activate", new { version = before.Version });
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal("NOT_APPROVED", await refused.ErrorCodeAsync());
            Assert.Equal(before, await StandingAsync(f.Admin, id));
        }
        await RefuseActivation();
        await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/stop-work/{stop.GetProperty("id").GetString()}/close", new { evidence = "Energy source isolated and controls inspected" }));
        await RefuseActivation();
        await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/resume/request", new { permit = id, reason = "Controls inspected; request safety revalidation" }));
        await RefuseActivation();
        await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/resume/decide", new { permit = id, decision = "approve", evidence = "Controls revalidated for the existing safety review sequence" }));
        Assert.Equal("PENDING_SAFETY_REVIEW", await StatusAsync(f.Admin, id));
        Assert.Equal("NOT_APPROVED", await (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).ErrorCodeAsync());
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.EntityId == id && a.Action == "PERMIT_ACTIVATED"));
    }

    [Fact]
    public async Task Closure_refuses_a_stale_version_and_a_duplicate_without_changing_the_acknowledged_report()
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        var before = await StandingAsync(f.Admin, id);
        var hazardCount = (await Json(await f.Worker.GetAsync($"/api/permits/{id}"))).GetProperty("hazards").GetArrayLength();
        Assert.Equal(HttpStatusCode.OK, (await f.Worker.PostJsonAsync($"/api/permits/{id}/report", Report(hazardCount))).StatusCode);
        var acknowledgment = await f.Supervisor.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge", comment = "Work report reviewed for handback" });
        Assert.Equal(HttpStatusCode.OK, acknowledgment.StatusCode);
        var reportId = (await Json(acknowledgment)).GetProperty("report").GetProperty("id").GetString();
        var stale = await f.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Site handed back after report review", version = before.Version - 1 });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await stale.ErrorCodeAsync());
        Assert.Equal(before, await StandingAsync(f.Admin, id));
        var closed = await f.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Site handed back after report review", version = before.Version });
        Assert.Equal(HttpStatusCode.OK, closed.StatusCode);
        var after = await StandingAsync(f.Admin, id);
        Assert.Equal("CLOSED", after.Status);
        Assert.Equal(before.Version + 1, after.Version);
        Assert.Equal(HttpStatusCode.Conflict, (await f.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Duplicate handback must not be recorded", version = after.Version })).StatusCode);
        Assert.Equal(after, await StandingAsync(f.Admin, id));
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.EntityId == id && a.Action == "PERMIT_CLOSED"));
        var report = await db.PermitCompletionReports.SingleAsync(r => r.Id == reportId);
        Assert.Equal("ACKNOWLEDGED", report.Status);
        Assert.Equal(f.SupervisorUser.Id, report.ReviewedById);
    }
}
