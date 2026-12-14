using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Theory]
    [InlineData("future", "NOT_STARTED")]
    [InlineData("approvals", "APPROVALS_INCOMPLETE")]
    [InlineData("risk", "RISK_NOT_ACCEPTABLE")]
    [InlineData("checklist", "CHECKLIST_INCOMPLETE")]
    [InlineData("passport", "SAFETY_BLOCKED")]
    [InlineData("simops", "SAFETY_BLOCKED")]
    [InlineData("stale", "CONCURRENT_UPDATE")]
    public async Task Activation_rechecks_current_evidence_and_refusal_writes_no_activation(string changed, string code)
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);

        // Corrupt/incomplete historical evidence is injected ONLY into the harness-owned database.
        // This does not assert that an ordinary user can edit an approved permit.
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            switch (changed)
            {
                case "future":
                    await db.Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.PlannedStartAt, DateTime.UtcNow.AddHours(1)));
                    break;
                case "approvals":
                    await db.PermitApprovals.Where(a => a.PermitId == id && a.StepOrder == 3).ExecuteUpdateAsync(s => s.SetProperty(a => a.Decision, "PENDING"));
                    break;
                case "risk":
                    await db.RiskAssessments.Where(r => r.PermitId == id).ExecuteUpdateAsync(s => s.SetProperty(r => r.ResidualRiskScore, 15));
                    break;
                case "checklist":
                    await db.PermitChecklistResponses.Where(r => r.PermitId == id).ExecuteUpdateAsync(s => s.SetProperty(r => r.CompletedAt, (DateTime?)null));
                    break;
            }
        }
        if (changed == "passport")
            await SafetyOk(await Record(f.Safety, "passports", new { title = "Pending worker competency", permitId = id, owner = f.WorkerUser.Email, due = DateTime.UtcNow.AddDays(30).ToString("yyyy-MM-dd"), controls = "Qualification awaiting independent verification", status = "Pending" }));
        if (changed == "simops")
        {
            var overlapping = await ReleasedTaskAsync(sharedScope: f.Scope);
            await SubmittedAsync(overlapping);
        }

        var before = await StandingAsync(f.Admin, id);
        Assert.Equal("APPROVED", before.Status);
        var response = await f.Admin.PostJsonAsync($"/api/permits/{id}/activate", new { version = changed == "stale" ? before.Version - 1 : before.Version });
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        Assert.Equal(code, await response.ErrorCodeAsync());
        Assert.Equal(before, await StandingAsync(f.Admin, id));
        using var finalScope = app.Services.CreateScope();
        var finalDb = finalScope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await finalDb.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Null(permit.ActualStartAt);
        Assert.Null(permit.IssuedAt);
        Assert.Null(permit.IssuedById);
        Assert.False(await finalDb.AuditLogs.AnyAsync(a => a.EntityId == id && a.Action == "PERMIT_ACTIVATED"));
    }

    [Fact]
    public async Task An_overdue_approved_permit_cannot_activate_even_when_expiry_and_activation_race()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.PlannedEndAt, DateTime.UtcNow.AddMinutes(-1)));
        }
        var response = await f.Admin.PostJsonAsync($"/api/permits/{id}/activate");
        Assert.Equal(HttpStatusCode.Conflict, response.StatusCode);
        // The harness runs expiry every second: either the endpoint sees the ended schedule,
        // or it sees the job's terminal EXPIRED status. Neither outcome authorizes activation.
        Assert.Contains(await response.ErrorCodeAsync(), new[] { "SCHEDULE_PASSED", "NOT_APPROVED" });
        using var finalScope = app.Services.CreateScope();
        var finalDb = finalScope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await finalDb.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Contains(permit.Status, new[] { "APPROVED", "EXPIRED" });
        Assert.Null(permit.ActualStartAt);
        Assert.Null(permit.IssuedAt);
        Assert.Null(permit.IssuedById);
        Assert.False(await finalDb.AuditLogs.AnyAsync(a => a.EntityId == id && a.Action == "PERMIT_ACTIVATED"));
        if (permit.Status == "EXPIRED")
            Assert.True(await finalDb.AuditLogs.AnyAsync(a => a.EntityId == id && a.Action == "PERMIT_EXPIRED"));
    }
}
