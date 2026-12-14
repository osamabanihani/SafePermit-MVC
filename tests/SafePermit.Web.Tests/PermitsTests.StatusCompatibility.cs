using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Theory]
    [InlineData("ISSUED")]
    [InlineData("PRESTART_VERIFIED")]
    [InlineData("READY_TO_START")]
    [InlineData("COMPLETED")]
    [InlineData("FUTURE_REVIEW")]
    [InlineData("__proto__")]
    public async Task Proposed_and_unknown_statuses_remain_rejected_and_existing_status_is_authoritative(string status)
    {
        var f = await ReleasedTaskAsync();
        var id = await ActiveAsync(f);
        string token;
        int version, auditCount;
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            // The existing schema must continue refusing proposed states. This runs only on the throwaway test database.
            var refusal = await Assert.ThrowsAsync<SqlException>(() => db.Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.Status, status)));
            Assert.Equal(547, refusal.Number);
            Assert.Contains("CK_permits_status", refusal.Message);
            Assert.Throws<InvalidPermitTransitionException>(() => PermitLifecycle.Require(PermitStatus.Active, status));
            version = (await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id)).Version;
            auditCount = await db.AuditLogs.CountAsync(a => a.EntityId == id);
            token = scope.ServiceProvider.GetRequiredService<PermitQrService>().Token(id);
        }
        var view = await Json(await f.Worker.GetAsync($"/api/permits/{id}"));
        Assert.Equal(PermitStatus.Active, view.GetProperty("status").GetString());
        var number = view.GetProperty("permitNumber").GetString();
        using var visitor = app.NewClient();
        var qr = await Json(await visitor.GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(token)));
        Assert.True(qr.GetProperty("verified").GetBoolean());
        Assert.True(qr.GetProperty("authorized").GetBoolean());
        Assert.Equal(PermitStatus.Active, qr.GetProperty("status").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync("/api/verify/permit?t=" + Uri.EscapeDataString(token + "tampered"))).StatusCode);

        var reportPath = "/api/admin/reports/permits?status=" + Uri.EscapeDataString(PermitStatus.Active) + "&siteId=" + f.Scope.SiteId;
        var report = await Json(await f.Admin.GetAsync(reportPath));
        var columns = report.GetProperty("columns").EnumerateArray().Select(c => c.GetProperty("key").GetString()).ToList();
        var row = Assert.Single(report.GetProperty("rows").EnumerateArray());
        Assert.Equal(PermitStatus.Active, row[columns.IndexOf("status")].GetString());
        Assert.Equal(number, row[columns.IndexOf("number")].GetString());
        var csv = await f.Admin.GetAsync("/api/admin/reports/permits/export?status=" + Uri.EscapeDataString(PermitStatus.Active) + "&siteId=" + f.Scope.SiteId);
        Assert.Equal(HttpStatusCode.OK, csv.StatusCode);
        Assert.Contains(PermitStatus.Active, await csv.Content.ReadAsStringAsync());

        using var check = app.Services.CreateScope();
        var after = check.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await after.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal((PermitStatus.Active, version), (permit.Status, permit.Version));
        Assert.Equal(auditCount, await after.AuditLogs.CountAsync(a => a.EntityId == id));
        Assert.DoesNotContain(status, PermitLifecycle.Statuses);
    }
}
