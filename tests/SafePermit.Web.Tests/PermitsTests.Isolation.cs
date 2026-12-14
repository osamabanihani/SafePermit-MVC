using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>Phase 6 validation: isolation between sites and roles, concurrency, the scheduled expiry job and the published site.</summary>
public sealed partial class PermitsApiTests
{
    /// <summary>A signed-in account whose only grant of a role is limited to one site.</summary>
    private async Task<(HttpClient Client, Data.Entities.User User)> SignInAtSiteAsync(string role, string siteId, string tag)
    {
        var user = await app.CreateUserAsync(Email(tag));
        await app.GrantSiteRoleAsync(user, role, siteId);
        var client = app.NewClient();
        await client.LoginAsync(user.Email!);
        return (client, user);
    }

    // ---------------------------------------------------------------- isolation

    [Fact]
    public async Task A_safety_officer_limited_to_one_site_cannot_see_or_touch_another_sites_permits_and_records()
    {
        var f = await ReleasedTaskAsync();                                  // the permit lives at its own site
        var id = await SubmittedAndSupervisedAsync(f);
        var risk = await SafetyOk(await Record(f.Safety, "risks", new { title = "Hot surface", permitId = id, severity = 3, likelihood = 3, residualLikelihood = 1, controls = "Guarding", status = "Open" }));
        var elsewhere = await app.CreateSiteAsync();
        var (scoped, _) = await SignInAtSiteAsync(RoleKeys.SafetyOfficer, elsewhere, "iso-safety");

        Assert.DoesNotContain((await Json(await scoped.GetAsync("/api/permits"))).EnumerateArray(), p => p.GetProperty("id").GetString() == id);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.GetAsync($"/api/permits/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.GetAsync($"/api/safety/review/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync("/api/safety/gates", new { permit = id, title = "Gas test", requiredEvidence = "Certificate" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync("/api/safety/stop-work", new { permit = id, title = "Unsafe", unsafeCondition = "Not my site" })).StatusCode);
        var write = await Record(scoped, "risks", new { title = "Not mine", permitId = id, severity = 3, likelihood = 3, residualLikelihood = 1, controls = "Guarding" });
        Assert.Equal(HttpStatusCode.Forbidden, write.StatusCode);
        Assert.Equal("SITE_NOT_IN_SCOPE", await write.ErrorCodeAsync());
        Assert.DoesNotContain((await Json(await scoped.GetAsync("/api/safety/records/risks"))).EnumerateArray(), r => r.GetProperty("id").GetString() == risk.GetProperty("id").GetString());
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.GetAsync($"/api/permits/{id}")).StatusCode); // the officer of that site still can
    }

    [Fact]
    public async Task A_supervisor_limited_to_one_site_cannot_review_or_report_on_another_sites_permit()
    {
        var f = await ReleasedTaskAsync();
        var id = await SubmittedAsync(f);
        var elsewhere = await app.CreateSiteAsync();
        var (scoped, _) = await SignInAtSiteAsync(RoleKeys.Supervisor, elsewhere, "iso-sup");
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.GetAsync($"/api/permits/{id}")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync($"/api/permits/{id}/report/review", new { decision = "acknowledge" })).StatusCode);
        Assert.Equal("PENDING_SUPERVISOR_REVIEW", await StatusAsync(f.Admin, id));
    }

    [Fact]
    public async Task An_admin_role_limited_to_one_site_is_not_a_company_admin()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        var site = await app.CreateSiteAsync();
        var (scoped, _) = await SignInAtSiteAsync(RoleKeys.Admin, site, "iso-admin");
        Assert.NotEqual(HttpStatusCode.OK, (await scoped.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
        Assert.NotEqual(HttpStatusCode.OK, (await scoped.PostJsonAsync($"/api/permits/{id}/cancel", new { reason = "Not company wide" })).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await scoped.PostJsonAsync("/api/sites", new { name = "Another site", code = "ANOTHER" })).StatusCode);
        Assert.Equal("APPROVED", await StatusAsync(f.Admin, id));
    }

    // ---------------------------------------------------------------- concurrency

    [Fact]
    public async Task Two_simultaneous_permit_creations_for_one_task_leave_exactly_one_permit()
    {
        var f = await ReleasedTaskAsync();
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => f.Worker.PostJsonAsync("/api/permits", new { taskId = f.TaskId })));
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.Created));
        foreach (var r in results.Where(r => r.StatusCode != HttpStatusCode.Created)) Assert.Equal(HttpStatusCode.Conflict, r.StatusCode);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.Permits.CountAsync(p => p.TaskId == f.TaskId));
    }

    [Fact]
    public async Task Permit_numbers_stay_unique_when_many_workers_create_permits_at_the_same_time()
    {
        var scope = await app.CreateScopeAsync();
        var (supervisor, _) = await SignInAsync(RoleKeys.Supervisor, "cc-sup");
        var (safety, _) = await SignInAsync(RoleKeys.SafetyOfficer, "cc-safe");
        var workers = new List<(HttpClient Client, Data.Entities.User User)>();
        for (var i = 0; i < 8; i++) workers.Add(await SignInAsync(RoleKeys.Worker, "cc-w" + i));
        var created = await supervisor.PostJsonAsync("/api/tasks", new
        {
            title = "Shared task", description = "Eight workers on one task.", permitTypeId = scope.TypeId, siteId = scope.SiteId, areaId = scope.AreaId,
            plannedStartAt = DateTimeOffset.UtcNow.AddHours(-1), plannedEndAt = DateTimeOffset.UtcNow.AddHours(5), workerIds = workers.Select(w => w.User.Id).ToArray(), hazards = new[] { Hazard() },
        });
        var taskId = (await Json(created)).GetProperty("id").GetString()!;
        Assert.Equal(HttpStatusCode.OK, (await safety.PostJsonAsync($"/api/tasks/{taskId}/recommendation", new { hazards = new[] { Hazard() } })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await supervisor.PostJsonAsync($"/api/tasks/{taskId}/release")).StatusCode);

        var responses = await Task.WhenAll(workers.Select(w => w.Client.PostJsonAsync("/api/permits", new { taskId })));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var numbers = new List<string>();
        foreach (var r in responses) numbers.Add((await Json(r)).GetProperty("permitNumber").GetString()!);
        Assert.Equal(numbers.Count, numbers.Distinct().Count());
        var values = numbers.Select(n => int.Parse(n.Split('-')[1])).OrderBy(n => n).ToList();
        Assert.Equal(values.Select((v, i) => values[0] + i), values); // no gaps, no repeats
    }

    [Fact]
    public async Task Two_safety_officers_deciding_one_resume_request_leave_one_winner()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
        var stopped = await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/stop-work", new { permit = id, title = "Gas smell", unsafeCondition = "Gas smell near the bracket" }));
        await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/stop-work/{stopped.GetProperty("id").GetString()}/close", new { evidence = "Leak repaired and gas test clear" }));
        await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/resume/request", new { permit = id, reason = "Leak repaired and gas clear" }));
        var (second, _) = await SignInAsync(RoleKeys.SafetyOfficer, "cc-safe2");
        var results = await Task.WhenAll(
            f.Safety.PostJsonAsync("/api/safety/resume/decide", new { permit = id, decision = "approve", evidence = "Ventilation verified by the first officer" }),
            second.PostJsonAsync("/api/safety/resume/decide", new { permit = id, decision = "approve", evidence = "Ventilation verified by the second officer" }));
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.OK));
        Assert.Equal(HttpStatusCode.Conflict, results.Single(r => r.StatusCode != HttpStatusCode.OK).StatusCode);
        Assert.Equal("PENDING_SAFETY_REVIEW", await StatusAsync(f.Admin, id));
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.PermitRevisions.CountAsync(r => r.PermitId == id && r.Reason == "Resumed work must be re-authorized"));
    }

    // ---------------------------------------------------------------- scheduled expiry

    [Fact]
    public async Task The_background_job_expires_an_overdue_active_permit_on_its_own_and_audits_it_as_a_system_action()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Permits.Where(p => p.Id == id).ExecuteUpdateAsync(s => s.SetProperty(p => p.PlannedEndAt, DateTime.UtcNow.AddSeconds(2)));
        }
        Assert.Equal("ACTIVE", await StatusAsync(f.Admin, id));
        var expired = false;
        for (var i = 0; i < 40 && !expired; i++) { await Task.Delay(500); expired = await StatusAsync(f.Admin, id) == "EXPIRED"; }
        Assert.True(expired, "the background expiry job did not run within 20 seconds");
        var view = await Json(await f.Admin.GetAsync($"/api/permits/{id}"));
        var entry = view.GetProperty("auditTrail").EnumerateArray().Single(e => e.GetProperty("type").GetString() == "PERMIT_EXPIRED");
        Assert.True(string.IsNullOrEmpty(entry.GetProperty("actor").GetString()), "an expiry is a system action, not a person's");
        Assert.Equal(HttpStatusCode.Conflict, (await f.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Closing an expired permit", withoutReport = true })).StatusCode);
    }

    // ---------------------------------------------------------------- the published site

    [Fact]
    public async Task The_host_publishes_no_sample_data_files_or_pages()
    {
        var client = app.NewClient();
        foreach (var path in new[] { "/data/json/permits.json", "/data/json/users.json", "/shared/qr/permit-codes/PTW-1024.svg" })
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync(path)).StatusCode);
        var login = await (await client.GetAsync("/auth/login/")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("data-demo-role", login);
        Assert.DoesNotContain("auth-demo", login);
        Assert.DoesNotContain("worker@demo.com", login);
        Assert.False((await client.GetAsync("/auth/login/demo-auth.js")).IsSuccessStatusCode);
        var home = await (await client.GetAsync("/landing/home-experience.js")).Content.ReadAsStringAsync();
        Assert.DoesNotContain("Omar Worker", home);
        Assert.DoesNotContain("PTW-1024", home);
        // The workspaces are never served to an anonymous visitor.
        foreach (var path in new[] { "/worker/permits/", "/admin/pending-permits/", "/safety/review-queue/", "/supervisor/review-queue/" })
        {
            var response = await client.GetAsync(path);
            Assert.True(response.StatusCode is HttpStatusCode.Redirect or HttpStatusCode.Found or HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden, path + " -> " + response.StatusCode);
        }
    }
}
