using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// S2 acceptance: invalid transitions are refused server-side without any partial write, direct API attempts and forged fields cannot move a permit, racing requests leave exactly one winner and a
/// consistent audit trail, and a failed transition inside a transaction leaves nothing behind.
/// </summary>
public sealed partial class PermitsApiTests
{
    private static async Task<(string Status, int Version)> StandingAsync(HttpClient client, string id)
    {
        var view = await Json(await client.GetAsync($"/api/permits/{id}"));
        return (view.GetProperty("status").GetString()!, view.GetProperty("version").GetInt32());
    }

    private async Task<string> ActiveAsync(Flow f) { var id = await ApprovedAsync(f); Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode); return id; }

    // ---------------------------------------------------------------- bypass attempts through the API

    [Fact]
    public async Task Direct_api_calls_in_the_wrong_state_are_refused_and_leave_status_and_version_untouched()
    {
        var f = await ReleasedTaskAsync();
        var draft = await DraftAsync(f);
        var pendingFlow = await ReleasedTaskAsync(); var pending = await SubmittedAsync(pendingFlow);
        var approvedFlow = await ReleasedTaskAsync(); var approved = await ApprovedAsync(approvedFlow);
        var activeFlow = await ReleasedTaskAsync(); var active = await ActiveAsync(activeFlow);
        var closedFlow = await ReleasedTaskAsync(); var closed = await ActiveAsync(closedFlow);
        Assert.Equal(HttpStatusCode.OK, (await closedFlow.Admin.PostJsonAsync($"/api/permits/{closed}/close", new { note = "Work finished and handed back.", withoutReport = true })).StatusCode);
        var cancelledFlow = await ReleasedTaskAsync(); var cancelled = await ApprovedAsync(cancelledFlow);
        Assert.Equal(HttpStatusCode.OK, (await cancelledFlow.Admin.PostJsonAsync($"/api/permits/{cancelled}/cancel", new { reason = "Postponed" })).StatusCode);
        var rejectedFlow = await ReleasedTaskAsync(); var rejected = await SubmittedAsync(rejectedFlow);
        Assert.Equal(HttpStatusCode.OK, (await rejectedFlow.Supervisor.PostJsonAsync($"/api/permits/{rejected}/decision", new { decision = "reject", comment = "Not suitable for a permit" })).StatusCode);

        // (permit, flow, expected status, the actions that are NOT valid in that state)
        var cases = new (string Id, Flow Flow, string Status, string[] Wrong)[]
        {
            (draft, f, "DRAFT", ["activate", "close", "cancel", "decide"]),
            (pending, pendingFlow, "PENDING_SUPERVISOR_REVIEW", ["activate", "close", "cancel", "submit"]),
            (approved, approvedFlow, "APPROVED", ["close", "submit", "decide"]),
            (active, activeFlow, "ACTIVE", ["activate", "cancel", "submit", "decide"]),
            (closed, closedFlow, "CLOSED", ["activate", "close", "cancel", "submit", "decide"]),
            (cancelled, cancelledFlow, "CANCELLED", ["activate", "close", "cancel", "submit", "decide"]),
            (rejected, rejectedFlow, "REJECTED", ["activate", "close", "cancel", "decide"]),
        };
        foreach (var (id, flow, status, wrong) in cases)
        {
            var owner = flow;
            var before = await StandingAsync(owner.Admin, id);
            Assert.Equal(status, before.Status);
            foreach (var action in wrong)
            {
                var response = action switch
                {
                    "activate" => await owner.Admin.PostJsonAsync($"/api/permits/{id}/activate"),
                    "close" => await owner.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Trying to close out of order", withoutReport = true }),
                    "cancel" => await owner.Admin.PostJsonAsync($"/api/permits/{id}/cancel", new { reason = "Trying to cancel out of order" }),
                    "submit" => await owner.Worker.PostJsonAsync($"/api/permits/{id}/submit"),
                    _ => await owner.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" }),
                };
                Assert.False(response.IsSuccessStatusCode, $"{action} on a {status} permit must be refused but returned {(int)response.StatusCode}");
                Assert.True((int)response.StatusCode is 400 or 403 or 404 or 409, $"{action} on {status}: unexpected {(int)response.StatusCode}");
            }
            Assert.Equal(before, await StandingAsync(owner.Admin, id));         // not a single field of the standing changed
        }
    }

    [Fact]
    public async Task A_forged_status_in_a_request_body_cannot_move_a_permit()
    {
        var f = await ReleasedTaskAsync();
        var created = await f.Worker.PostJsonAsync("/api/permits", new { taskId = f.TaskId, status = "ACTIVE", version = 99, issuedAt = DateTime.UtcNow, issuedById = f.AdminUser.Id });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var id = (await Json(created)).GetProperty("id").GetString()!;
        Assert.Equal("DRAFT", (await StandingAsync(f.Admin, id)).Status);

        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Worker, $"/api/permits/{id}/details", new { workDetails = "Replace the valve", plannedWorkerCount = 2, toolsAndEquipment = "Spanner set", requiredPpe = "Gloves, helmet", emergencyInstructions = "Muster at gate B", status = "APPROVED", reviewCycle = 3 })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Worker, $"/api/permits/{id}/checklist", new { answers = Answers(), status = "ACTIVE" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Worker, $"/api/permits/{id}/risk", new { hazards = new[] { Hazard("Hot surface") }, status = "CLOSED" })).StatusCode);
        var view = await Json(await f.Admin.GetAsync($"/api/permits/{id}"));
        Assert.Equal("DRAFT", view.GetProperty("status").GetString());
        Assert.Equal(0, view.GetProperty("reviewCycle").GetInt32());
        Assert.Equal(JsonValueKind.Null, view.GetProperty("activatedAt").ValueKind);

        Assert.Equal(HttpStatusCode.OK, (await f.Worker.PostJsonAsync($"/api/permits/{id}/submit", new { version = (int?)null, status = "APPROVED" })).StatusCode);
        Assert.Equal("PENDING_SUPERVISOR_REVIEW", (await StandingAsync(f.Admin, id)).Status);
        var decision = await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve", status = "ACTIVE", target = "ACTIVE" });
        Assert.Equal(HttpStatusCode.OK, decision.StatusCode);
        Assert.Equal("PENDING_SAFETY_REVIEW", (await StandingAsync(f.Admin, id)).Status);       // exactly one step forward, whatever the body said
    }

    // ---------------------------------------------------------------- concurrency

    [Fact]
    public async Task Racing_service_transitions_to_the_same_status_leave_exactly_one_winner_and_one_version_bump()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        int versionBefore;
        using (var scope = app.Services.CreateScope()) versionBefore = (await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Permits.AsNoTracking().SingleAsync(p => p.Id == id)).Version;

        async Task<bool> Try()
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var permit = await db.Permits.SingleAsync(p => p.Id == id);          // each racer read the same version
            await Task.Delay(50);
            return await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                await using var transaction = await db.Database.BeginTransactionAsync();
                var changed = await scope.ServiceProvider.GetRequiredService<PermitService>().TransitionAsync(permit, PermitStatus.Active, _ => { }, default);
                await transaction.CommitAsync();
                return changed;
            });
        }
        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Task.Run(Try)));
        Assert.Equal(1, results.Count(r => r));
        using var check = app.Services.CreateScope();
        var after = await check.ServiceProvider.GetRequiredService<SafePermitDbContext>().Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal(PermitStatus.Active, after.Status); Assert.Equal(versionBefore + 1, after.Version);
    }

    [Fact]
    public async Task Activate_racing_cancel_and_double_activation_leave_one_winner_one_audit_entry_and_a_consistent_status()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);
        var activate = f.Admin.PostJsonAsync($"/api/permits/{id}/activate");
        var cancel = f.Admin.PostJsonAsync($"/api/permits/{id}/cancel", new { reason = "Racing the activation" });
        var again = f.Admin.PostJsonAsync($"/api/permits/{id}/activate");
        var responses = await Task.WhenAll(activate, cancel, again);
        Assert.Equal(1, responses.Count(r => r.StatusCode == HttpStatusCode.OK));              // one winner, whichever it was
        Assert.All(responses.Where(r => r.StatusCode != HttpStatusCode.OK), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));

        var status = (await StandingAsync(f.Admin, id)).Status;
        Assert.Contains(status, new[] { PermitStatus.Active, PermitStatus.Cancelled });
        using var scope = app.Services.CreateScope();
        var actions = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().AuditLogs.AsNoTracking().Where(a => a.EntityId == id && (a.Action == "PERMIT_ACTIVATED" || a.Action == "PERMIT_CANCELLED")).Select(a => a.Action).ToListAsync();
        Assert.Single(actions);                                                                  // the audit trail matches the one transition that happened
        Assert.Equal(status == PermitStatus.Active ? "PERMIT_ACTIVATED" : "PERMIT_CANCELLED", actions[0]);
    }

    // ---------------------------------------------------------------- rollback

    [Fact]
    public async Task A_refused_transition_inside_a_transaction_leaves_no_partial_write_behind()
    {
        var f = await ReleasedTaskAsync();
        var id = await DraftAsync(f);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var service = scope.ServiceProvider.GetRequiredService<PermitService>();
        var permit = await db.Permits.SingleAsync(p => p.Id == id);
        var before = (permit.Status, permit.Version);
        var marker = "ROLLBACK_PROBE_" + Guid.NewGuid().ToString("N");

        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            db.AuditLogs.Add(new Data.Entities.AuditLog { Action = marker, ActorUserId = f.AdminUser.Id, EntityType = "permit", EntityId = id });
            await db.SaveChangesAsync();                                                            // a write that happened before the refused transition
            await Assert.ThrowsAsync<InvalidPermitTransitionException>(() => service.TransitionAsync(permit, PermitStatus.Closed, _ => { }, default));
            await transaction.RollbackAsync();                                                      // what the controllers do when anything inside their transaction fails
        });
        db.ChangeTracker.Clear();
        Assert.False(await db.AuditLogs.AnyAsync(a => a.Action == marker));                       // the earlier write is gone
        var after = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal(before, (after.Status, after.Version));                                       // and the permit is exactly as it was
    }

    [Fact]
    public async Task A_valid_transition_without_a_transaction_is_refused_without_writing()
    {
        var f = await ReleasedTaskAsync();
        var id = await DraftAsync(f);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await db.Permits.SingleAsync(p => p.Id == id);
        var before = (permit.Status, permit.Version);
        var error = await Assert.ThrowsAsync<InvalidOperationException>(() => scope.ServiceProvider.GetRequiredService<PermitService>()
            .TransitionAsync(permit, PermitStatus.PendingSupervisor, _ => { }, default));
        Assert.Contains("transaction", error.Message);
        db.ChangeTracker.Clear();
        var after = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal(before, (after.Status, after.Version));
    }

    [Fact]
    public async Task The_database_status_must_match_the_expected_source_even_when_the_version_matches()
    {
        var f = await ReleasedTaskAsync();
        var id = await DraftAsync(f);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        var before = (permit.Status, permit.Version);
        permit.Status = PermitStatus.Approved; // An incorrect in-memory source cannot bypass the database's DRAFT state.
        await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            Assert.False(await scope.ServiceProvider.GetRequiredService<PermitService>().TransitionAsync(permit, PermitStatus.Active, _ => { }, default));
            await transaction.CommitAsync();
        });
        var after = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        Assert.Equal(before, (after.Status, after.Version));
    }

    [Theory]
    [InlineData("activate", "PERMIT_ACTIVATED")]
    [InlineData("close", "PERMIT_CLOSED_WITHOUT_REPORT")]
    [InlineData("cancel", "PERMIT_CANCELLED")]
    [InlineData("expire", "PERMIT_EXPIRED")]
    public async Task A_failed_audit_save_rolls_back_status_metadata_version_and_outbox(string action, string auditAction)
    {
        var f = await ReleasedTaskAsync();
        var id = action == "close" ? await ActiveAsync(f) : await ApprovedAsync(f);
        var before = await TransitionSnapshotAsync(id);
        var failure = new FailTransitionAudit(id, auditAction);
        using var failingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));

        if (action == "expire")
        {
            using var scope = failingApp.Services.CreateScope();
            await Assert.ThrowsAsync<InvalidOperationException>(() => scope.ServiceProvider.GetRequiredService<PermitService>().ExpireOverdueAsync(DateTime.UtcNow.AddHours(8)));
        }
        else
        {
            using var client = failingApp.CreateClient();
            await client.LoginAsync(f.AdminUser.Email!);
            object body = action switch
            {
                "close" => new { note = "Work finished and handed back.", withoutReport = true },
                "cancel" => new { reason = "Job postponed for maintenance" },
                _ => new { },
            };
            Assert.Equal(HttpStatusCode.InternalServerError, (await client.PostJsonAsync($"/api/permits/{id}/{action}", body)).StatusCode);
        }

        Assert.True(failure.Triggered, "The failure must occur when saving the transition audit, after the guarded status UPDATE.");
        Assert.Equal(before, await TransitionSnapshotAsync(id));
    }

    private async Task<string> TransitionSnapshotAsync(string id)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await db.Permits.AsNoTracking().SingleAsync(p => p.Id == id);
        var audit = await db.AuditLogs.AsNoTracking().Where(a => a.EntityId == id).OrderBy(a => a.Id).Select(a => a.Id).ToListAsync();
        var prefix = "permit:" + id + ":";
        var mail = await db.EmailOutbox.AsNoTracking().Where(e => e.DedupeKey.StartsWith(prefix)).OrderBy(e => e.Id).Select(e => e.Id).ToListAsync();
        return JsonSerializer.Serialize(new { permit, audit, mail });
    }

    [Theory]
    [InlineData("submit", "PERMIT_SUBMITTED", "PENDING_SUPERVISOR_REVIEW")]
    [InlineData("decision", "PERMIT_APPROVE", "PENDING_SAFETY_REVIEW")]
    [InlineData("activate", "PERMIT_ACTIVATED", "ACTIVE")]
    [InlineData("close", "PERMIT_CLOSED_WITHOUT_REPORT", "CLOSED")]
    [InlineData("cancel", "PERMIT_CANCELLED", "CANCELLED")]
    [InlineData("expire", "PERMIT_EXPIRED", "EXPIRED")]
    [InlineData("stop", "PERMIT_STOPPED", "STOPPED")]
    [InlineData("resume", "RESUME_APPROVE", "PENDING_SAFETY_REVIEW")]
    public async Task A_transient_failure_after_saving_retries_the_entire_transition_once(string action, string auditAction, string target)
    {
        var f = await ReleasedTaskAsync();
        var id = action switch
        {
            "submit" => await ReadyAsync(f),
            "decision" => await SubmittedAsync(f),
            "close" or "resume" => await ActiveAsync(f),
            _ => await ApprovedAsync(f),
        };
        if (action == "resume")
        {
            var stopped = await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/stop-work", new { permit = id, title = "Gas smell", unsafeCondition = "Gas smell near the bracket" }));
            await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/stop-work/{stopped.GetProperty("id").GetString()}/close", new { evidence = "Leak repaired and gas test clear" }));
            Assert.Equal(HttpStatusCode.OK, (await f.Worker.PostJsonAsync("/api/safety/resume/request", new { permit = id, reason = "Leak repaired and gas clear" })).StatusCode);
        }
        var before = await StandingAsync(f.Admin, id);
        var failure = new FailTransitionOnce(id, auditAction);
        using var retryingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));
        if (action == "expire")
        {
            using var scope = retryingApp.Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<PermitService>().ExpireOverdueAsync(DateTime.UtcNow.AddHours(8));
        }
        else
        {
            using var client = retryingApp.CreateClient();
            var actor = action == "submit" || action == "stop" ? f.WorkerUser : action == "decision" ? f.SupervisorUser : action == "resume" ? f.SafetyUser : f.AdminUser;
            await client.LoginAsync(actor.Email!);
            object body = action switch
            {
                "decision" => new { decision = "approve" },
                "close" => new { note = "Work finished and handed back.", withoutReport = true },
                "cancel" => new { reason = "Job postponed for maintenance" },
                "stop" => new { permit = id, title = "Gas smell", unsafeCondition = "Gas smell near the bracket" },
                "resume" => new { permit = id, decision = "approve", evidence = "Controls verified on site" },
                _ => new { },
            };
            var path = action switch { "stop" => "/api/safety/stop-work", "resume" => "/api/safety/resume/decide", _ => $"/api/permits/{id}/{action}" };
            Assert.Equal(action == "stop" ? HttpStatusCode.Created : HttpStatusCode.OK, (await client.PostJsonAsync(path, body)).StatusCode);
        }
        Assert.True(failure.Triggered);
        Assert.Equal((target, before.Version + 1), await StandingAsync(f.Admin, id));
        using var check = app.Services.CreateScope();
        var db = check.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.AuditLogs.CountAsync(a => a.EntityId == id && a.Action == auditAction));
        if (action == "submit")
        {
            Assert.Equal(1, await db.PermitReviewCycles.CountAsync(c => c.PermitId == id));
            Assert.Equal(3, await db.PermitApprovals.CountAsync(a => a.PermitId == id));
        }
        if (action == "decision") Assert.Equal("APPROVED", (await db.PermitApprovals.SingleAsync(a => a.PermitId == id && a.StepOrder == 1)).Decision);
        if (action == "resume")
        {
            Assert.All(await db.PermitApprovals.Where(a => a.PermitId == id && a.StepOrder >= 2).ToListAsync(), a => Assert.Equal("PENDING", a.Decision));
            Assert.Equal(SafetyStatus.ResumeApproved, (await db.PermitResumeRequests.SingleAsync(r => r.PermitId == id)).Status);
        }
    }

    private sealed class FailTransitionOnce(string permitId, string action) : SaveChangesInterceptor
    {
        public bool Triggered { get; private set; }

        public override ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result, CancellationToken cancellationToken = default)
        {
            if (!Triggered && eventData.Context!.ChangeTracker.Entries<Data.Entities.AuditLog>().Any(e => e.Entity.EntityId == permitId && e.Entity.Action == action))
            {
                Triggered = true;
                throw new TimeoutException("Injected S2 transient failure after SaveChanges, before commit.");
            }
            return ValueTask.FromResult(result);
        }
    }

    private sealed class FailTransitionAudit(string permitId, string action) : SaveChangesInterceptor
    {
        public bool Triggered { get; private set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            if (eventData.Context!.ChangeTracker.Entries<Data.Entities.AuditLog>().Any(e => e.State == EntityState.Added && e.Entity.EntityId == permitId && e.Entity.Action == action))
            {
                Triggered = true;
                throw new InvalidOperationException("Injected S2 audit persistence failure.");
            }
            return ValueTask.FromResult(result);
        }
    }
}
