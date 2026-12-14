using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    [Theory]
    [InlineData(0, "return")]
    [InlineData(1, "return")]
    [InlineData(2, "return")]
    [InlineData(0, "reject")]
    [InlineData(1, "reject")]
    [InlineData(2, "reject")]
    public async Task Every_review_stage_preserves_its_reason_and_history_and_refuses_stale_decisions(int stage, string decision)
    {
        var f = await ReleasedTaskAsync();
        var id = await SubmittedAsync(f);
        var reviewers = new[] { f.Supervisor, f.Safety, f.Admin };
        for (var i = 0; i < stage; i++)
            Assert.Equal(HttpStatusCode.OK, (await reviewers[i].PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);

        var before = await Json(await f.Admin.GetAsync($"/api/permits/{id}"));
        var version = before.GetProperty("version").GetInt32();
        var reason = $"Stage {stage + 1}: replace the incomplete method and controls";
        var invalid = await reviewers[stage].PostJsonAsync($"/api/permits/{id}/decision", new { decision, comment = "no", version });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
        Assert.Equal("RATIONALE_REQUIRED", await invalid.ErrorCodeAsync());
        Assert.Equal(version, (await Json(await f.Admin.GetAsync($"/api/permits/{id}"))).GetProperty("version").GetInt32());

        var response = await reviewers[stage].PostJsonAsync($"/api/permits/{id}/decision", new { decision, comment = reason, version });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var decided = await Json(response);
        var expected = decision == "return" ? "RETURNED_FOR_CORRECTION" : "REJECTED";
        Assert.Equal(expected, decided.GetProperty("status").GetString());
        Assert.Equal(version + 1, decided.GetProperty("version").GetInt32());
        var duplicate = await reviewers[stage].PostJsonAsync($"/api/permits/{id}/decision", new { decision, comment = reason, version });
        Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
        Assert.Equal("NOT_UNDER_REVIEW", await duplicate.ErrorCodeAsync());

        if (decision == "return")
        {
            Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Worker, $"/api/permits/{id}/details", Details(workers: 1, work: "Replace the valve using the corrected lifting method"))).StatusCode);
            var submitted = await f.Worker.PostJsonAsync($"/api/permits/{id}/submit");
            Assert.Equal(HttpStatusCode.OK, submitted.StatusCode);
            var current = await Json(submitted);
            Assert.Equal("PENDING_SUPERVISOR_REVIEW", current.GetProperty("status").GetString());
            Assert.Equal(2, current.GetProperty("reviewCycle").GetInt32());
            Assert.Equal(1, current.GetProperty("revision").GetInt32());
            var freshVersion = current.GetProperty("version").GetInt32();
            var stale = await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve", version });
            Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
            Assert.Equal(freshVersion, (await Json(await f.Admin.GetAsync($"/api/permits/{id}"))).GetProperty("version").GetInt32());
        }
        else
        {
            var resubmit = await f.Worker.PostJsonAsync($"/api/permits/{id}/submit");
            Assert.Equal(HttpStatusCode.Conflict, resubmit.StatusCode);
            Assert.Equal("PERMIT_LOCKED", await resubmit.ErrorCodeAsync());
            Assert.Equal(version + 1, (await Json(await f.Admin.GetAsync($"/api/permits/{id}"))).GetProperty("version").GetInt32());
        }

        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var history = await db.PermitApprovals.Where(a => a.PermitId == id && a.ReviewCycle == 1).OrderBy(a => a.StepOrder).ToListAsync();
        Assert.Equal(3, history.Count);
        Assert.Equal(stage, history.Count(a => a.Decision == "APPROVED"));
        Assert.Equal(decision == "return" ? "RETURNED" : "REJECTED", history[stage].Decision);
        Assert.Equal(reason, history[stage].Comments);
        Assert.Equal(new[] { f.SupervisorUser.Id, f.SafetyUser.Id, f.AdminUser.Id }[stage], history[stage].DecidedById);
        Assert.Equal(version, history[stage].ReviewedPermitVersion);
        Assert.NotNull(await db.PermitReviewCycles.Where(c => c.PermitId == id && c.CycleNumber == 1).Select(c => c.ClosedAt).SingleAsync());
        Assert.Equal(decision == "return" ? 2 : 1, await db.PermitReviewCycles.CountAsync(c => c.PermitId == id));
        if (decision == "return")
        {
            var fresh = await db.PermitApprovals.Where(a => a.PermitId == id && a.ReviewCycle == 2).ToListAsync();
            Assert.Equal(3, fresh.Count);
            Assert.All(fresh, a => { Assert.Equal("PENDING", a.Decision); Assert.Null(a.DecidedById); });
        }
    }
}
