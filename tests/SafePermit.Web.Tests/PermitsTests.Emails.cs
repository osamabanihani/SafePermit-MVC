using System.Net;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Email;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>Phase 11: task and permit events mail the right people, once, honouring the company notification settings. The mail provider is a MOCK (FakeEmailSender).</summary>
public sealed partial class PermitsApiTests
{
    private int _handled;

    private async Task SendQueuedMailAsync()
    {
        // Every message that is due, oldest first. The database is shared: earlier tests leave thousands behind, and this test's own come last.
        for (var i = 0; i < 2000; i++)
        {
            using var scope = app.Services.CreateScope();
            var (sent, retrying, dead) = await scope.ServiceProvider.GetRequiredService<EmailDispatcher>().DispatchDueAsync(100, default);
            if (sent + retrying + dead == 0) return;
            _handled += sent + retrying + dead;
        }
    }

    /// <summary>What the outbox holds for these people, so that a missing mail says whether it was never queued, never sent or refused.</summary>
    private async Task<string> OutboxStateAsync(params User[] people)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var addresses = people.Select(p => p.Email!).ToList();
        var rows = await db.EmailOutbox.AsNoTracking().Where(e => addresses.Contains(e.ToAddress)).OrderBy(e => e.CreatedAt).ToListAsync();
        var due = await db.EmailOutbox.CountAsync(e => e.Status == "PENDING" && e.NextAttemptAt <= DateTime.UtcNow);
        return $"now {DateTime.UtcNow:O}, handled {_handled}, still due {due}, rows: " + string.Join(" | ", rows.Select(e =>
            $"{addresses.IndexOf(e.ToAddress)} '{e.Subject}' {e.Status} attempts {e.Attempts} next {e.NextAttemptAt:O} error {e.LastError}"));
    }

    private static List<EmailMessage> Mails(User user, string subjectPart) => FakeEmailSender.To(user.Email!).Where(m => m.Subject.Contains(subjectPart, StringComparison.OrdinalIgnoreCase)).ToList();

    [Fact]
    public async Task A_released_task_and_each_step_of_the_review_chain_mail_the_next_person_exactly_once()
    {
        var f = await ReleasedTaskAsync();
        await SendQueuedMailAsync();
        Assert.Single(Mails(f.WorkerUser, "assigned to you"));
        Assert.Empty(Mails(f.SupervisorUser, "assigned to you"));

        var id = await SubmittedAsync(f);
        await SendQueuedMailAsync();
        Assert.Single(Mails(f.SupervisorUser, "waiting for your review"));
        Assert.Empty(Mails(f.SafetyUser, "waiting for safety review"));

        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        await SendQueuedMailAsync();
        Assert.Single(Mails(f.SafetyUser, "waiting for safety review"));
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        await SendQueuedMailAsync();
        Assert.Single(Mails(f.AdminUser, "waiting for final approval"));
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        await SendQueuedMailAsync();
        var approved = Assert.Single(Mails(f.WorkerUser, "was approved"));
        Assert.StartsWith("Permit ", approved.Subject);

        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate", new { })).StatusCode);
        await SendQueuedMailAsync();
        Assert.Single(Mails(f.WorkerUser, "now active")); Assert.Single(Mails(f.SupervisorUser, "now active"));
        await SendQueuedMailAsync();                                                       // dispatching again resends nothing
        Assert.Single(Mails(f.WorkerUser, "was approved"));
    }

    [Fact]
    public async Task A_returned_permit_tells_the_worker_with_the_reviewers_note_and_no_other_role_gets_it()
    {
        var f = await ReleasedTaskAsync();
        var id = await SubmittedAsync(f);
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "return", comment = "Add the fire watch name" })).StatusCode);
        await SendQueuedMailAsync();
        var returned = Assert.Single(Mails(f.WorkerUser, "returned for correction"));
        Assert.Contains("Add the fire watch name", returned.Body);
        Assert.Empty(Mails(f.AdminUser, "returned"));
    }

    [Fact]
    public async Task Company_notification_settings_switch_kinds_off_but_a_stop_of_work_is_always_sent()
    {
        var f = await ReleasedTaskAsync();
        string organizationId;
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            organizationId = (await db.Sites.AsNoTracking().SingleAsync(s => s.Id == f.Scope.SiteId)).OrganizationId;
            db.OrganizationSettings.Add(new OrganizationSetting { OrganizationId = organizationId, AdminNotificationOptions = "{\"reviewAssignment\":false,\"returnedRejected\":false,\"finalApproval\":false,\"permitExpiry\":false}" });
            await db.SaveChangesAsync();
        }
        try
        {
            var id = await SubmittedAsync(f);                                               // submit would normally mail the supervisor
            using (var scope = app.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
                var permit = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
                var notifier = scope.ServiceProvider.GetRequiredService<EmailNotifier>();
                await notifier.PermitAsync(permit, PermitStatus.Expired);                   // switched off
                await notifier.PermitAsync(permit, PermitStatus.Stopped);                   // safety-critical: always
                await db.SaveChangesAsync();
            }
            await SendQueuedMailAsync();
            Assert.Empty(Mails(f.SupervisorUser, "waiting for your review"));
            Assert.Empty(Mails(f.WorkerUser, "has expired"));
            var state = await OutboxStateAsync(f.WorkerUser, f.SupervisorUser);
            Assert.True(Mails(f.WorkerUser, "WORK STOPPED").Count == 1, "worker: " + state);
            Assert.True(Mails(f.SupervisorUser, "WORK STOPPED").Count == 1, "supervisor: " + state);
        }
        finally
        {
            using var scope = app.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().OrganizationSettings.Where(s => s.OrganizationId == organizationId).ExecuteDeleteAsync();
        }
    }

    [Fact]
    public async Task Inactive_people_and_other_roles_are_never_mailed_about_a_permit()
    {
        var f = await ReleasedTaskAsync();
        await app.SetStatusAsync(f.SupervisorUser.Id, "INACTIVE");
        var id = await SubmittedAsync(f);
        await SendQueuedMailAsync();
        Assert.Empty(Mails(f.SupervisorUser, "waiting for your review"));
        Assert.DoesNotContain(FakeEmailSender.To(f.WorkerUser.Email!), m => m.Subject.Contains("waiting for"));
        Assert.True(id.Length > 0);
    }
}
