using System.Net;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>
/// Isolation verify/release are bound to the record version the user was looking at, and the state change and its audit row are one transaction.
/// Disposable database only. The version is raised directly in the database where a test needs "the record changed but its status did not".
/// </summary>
public sealed partial class PermitsApiTests
{
    private async Task<(string PermitId, string IsolationId)> NewIsolationAsync(Flow f)
    {
        var id = await ApprovedAsync(f);
        var made = await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/isolations", new { permit = id, title = "Versioned isolation", energyAndControlDetails = "Electrical supply locked at panel 7" }));
        Assert.Equal(1, made.GetProperty("version").GetInt32());
        return (id, made.GetProperty("id").GetString()!);
    }

    private async Task<(string Status, int Version, string? Evidence, string? VerifiedById, DateTime? VerifiedAt, int Audit)> IsolationSnapshotAsync(string isolationId)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var row = await db.PermitIsolations.AsNoTracking().SingleAsync(i => i.Id == isolationId);
        var audit = await db.AuditLogs.CountAsync(a => a.EntityId == isolationId && (a.Action == "ISOLATION_VERIFIED" || a.Action == "ISOLATION_RELEASED"));
        return (row.Status, row.Version, row.VerificationEvidence, row.VerifiedById, row.VerifiedAt, audit);
    }

    private async Task RaiseIsolationVersionAsync(string isolationId)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.PermitIsolations.Where(i => i.Id == isolationId).ExecuteUpdateAsync(s => s.SetProperty(i => i.Version, i => i.Version + 1));
    }

    [Fact]
    public async Task Isolation_verify_and_release_with_the_expected_version_succeed_and_audit_once()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var verified = await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        Assert.Equal(("VERIFIED", 2), (verified.GetProperty("status").GetString(), verified.GetProperty("version").GetInt32()));
        var released = await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Locks removed and area handed back", expectedVersion = 2 }));
        Assert.Equal(("CLOSED", 3), (released.GetProperty("status").GetString(), released.GetProperty("version").GetInt32()));
        var after = await IsolationSnapshotAsync(iso);
        Assert.Equal(2, after.Audit);
        Assert.Contains("Release: Locks removed", after.Evidence);
    }

    [Theory]
    [InlineData("verify", "missing")]
    [InlineData("verify", "zero")]
    [InlineData("verify", "negative")]
    [InlineData("release", "missing")]
    public async Task An_isolation_decision_without_a_valid_expected_version_is_refused_and_changes_nothing(string action, string kind)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        if (action == "release") await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        var before = await IsolationSnapshotAsync(iso);
        object body = kind switch
        {
            "zero" => new { evidence = "Evidence that is long enough", expectedVersion = 0 },
            "negative" => new { evidence = "Evidence that is long enough", expectedVersion = -3 },
            _ => new { evidence = "Evidence that is long enough" },
        };
        var refused = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", body);
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Equal("EXPECTED_VERSION_REQUIRED", await refused.ErrorCodeAsync());
        Assert.Equal(before, await IsolationSnapshotAsync(iso));
    }

    [Fact]
    public async Task A_stale_version_is_refused_even_when_the_state_alone_would_permit_the_action()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        await RaiseIsolationVersionAsync(iso);                       // the record changed, its status did not: PENDING at version 2
        var before = await IsolationSnapshotAsync(iso);
        Assert.Equal(("PENDING", 2), (before.Status, before.Version));
        var stale = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "My decision about version one", expectedVersion = 1 });
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await stale.ErrorCodeAsync());
        Assert.Equal(before, await IsolationSnapshotAsync(iso));
        Assert.Equal("VERIFIED", (await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Decision about the current record", expectedVersion = 2 }))).GetProperty("status").GetString());

        await RaiseIsolationVersionAsync(iso);                       // VERIFIED at version 4
        var verifiedBefore = await IsolationSnapshotAsync(iso);
        var staleRelease = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Release decided on version three", expectedVersion = 3 });
        Assert.Equal(HttpStatusCode.Conflict, staleRelease.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await staleRelease.ErrorCodeAsync());
        Assert.Equal(verifiedBefore, await IsolationSnapshotAsync(iso));
        Assert.Equal("CLOSED", (await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Release decided on the current record", expectedVersion = 4 }))).GetProperty("status").GetString());
    }

    [Fact]
    public async Task A_decision_made_on_an_older_state_is_refused_and_never_applied_to_the_newer_one()
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Verified by another officer", expectedVersion = 1 }));
        var before = await IsolationSnapshotAsync(iso);
        // Both a second verify and a release that was written for version 1 name the old version: neither may touch the verified record.
        foreach (var action in new[] { "verify", "release" })
        {
            var refused = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "Notes written for the pending record", expectedVersion = 1 });
            Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
            Assert.Equal("CONCURRENT_UPDATE", await refused.ErrorCodeAsync());
        }
        Assert.Equal(before, await IsolationSnapshotAsync(iso));
        // With the current version a repeated verify is still refused by the state rule, not applied.
        var sameVersionWrongState = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Verifying again by mistake", expectedVersion = 2 });
        Assert.Equal(HttpStatusCode.Conflict, sameVersionWrongState.StatusCode);
        Assert.Equal("WRONG_STATE", await sameVersionWrongState.ErrorCodeAsync());
        Assert.Equal(before, await IsolationSnapshotAsync(iso));
    }

    [Theory]
    [InlineData("verify")]
    [InlineData("release")]
    public async Task Two_simultaneous_isolation_decisions_leave_exactly_one_winner_and_one_audit_row(string action)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var version = 1;
        if (action == "release") { await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 })); version = 2; }
        var responses = await Task.WhenAll(
            f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "First officer's evidence text", expectedVersion = version }),
            f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "Second officer's evidence text", expectedVersion = version }));
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);
        var after = await IsolationSnapshotAsync(iso);
        Assert.Equal(version + 1, after.Version);
        Assert.Equal(action == "verify" ? 1 : 2, after.Audit);
        Assert.Equal(1, new[] { "First officer's", "Second officer's" }.Count(t => after.Evidence!.Contains(t)));
    }

    [Theory]
    [InlineData("verify")]
    [InlineData("release")]
    public async Task A_duplicate_submission_of_the_same_isolation_decision_is_refused_and_audited_once(string action)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var version = 1;
        if (action == "release") { await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 })); version = 2; }
        var body = new { evidence = "The same decision submitted twice", expectedVersion = version };
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", body)).StatusCode);
        var again = await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", body);
        Assert.Equal(HttpStatusCode.Conflict, again.StatusCode);
        Assert.Equal("CONCURRENT_UPDATE", await again.ErrorCodeAsync());
        Assert.Equal(action == "verify" ? 1 : 2, (await IsolationSnapshotAsync(iso)).Audit);
    }

    [Theory]
    [InlineData("verify", "ISOLATION_VERIFIED")]
    [InlineData("release", "ISOLATION_RELEASED")]
    public async Task A_failed_isolation_audit_save_rolls_back_the_state_change(string action, string auditAction)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var version = 1;
        if (action == "release") { await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 })); version = 2; }
        var before = await IsolationSnapshotAsync(iso);
        var failure = new FailTransitionAudit(iso, auditAction);
        using var failingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));
        using var client = failingApp.CreateClient();
        await client.LoginAsync(f.SafetyUser.Email!);
        Assert.Equal(HttpStatusCode.InternalServerError, (await client.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "Decision that must not persist alone", expectedVersion = version })).StatusCode);
        Assert.True(failure.Triggered, "The failure must occur when saving the audit row.");
        Assert.Equal(before, await IsolationSnapshotAsync(iso));      // status, version, evidence, verifier, time and audit count all unchanged
        // The same request, with the same version, then succeeds once: nothing was half-applied.
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "Decision that must not persist alone", expectedVersion = version })).StatusCode);
        Assert.Equal(before.Audit + 1, (await IsolationSnapshotAsync(iso)).Audit);
    }

    [Theory]
    [InlineData("verify", "ISOLATION_VERIFIED")]
    [InlineData("release", "ISOLATION_RELEASED")]
    public async Task A_transient_failure_after_saving_retries_the_isolation_decision_once_with_one_audit_row(string action, string auditAction)
    {
        var f = await ReleasedTaskAsync();
        var (_, iso) = await NewIsolationAsync(f);
        var version = 1;
        if (action == "release") { await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 })); version = 2; }
        var before = await IsolationSnapshotAsync(iso);
        var failure = new FailTransitionOnce(iso, auditAction);
        using var retryingApp = app.WithWebHostBuilder(builder => builder.ConfigureTestServices(services =>
            services.AddDbContext<SafePermitDbContext>(options => options.AddInterceptors(failure))));
        using var client = retryingApp.CreateClient();
        await client.LoginAsync(f.SafetyUser.Email!);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync($"/api/safety/isolations/{iso}/{action}", new { evidence = "Decision retried by the execution strategy", expectedVersion = version })).StatusCode);
        Assert.True(failure.Triggered);
        var after = await IsolationSnapshotAsync(iso);
        Assert.Equal(before.Version + 1, after.Version);
        Assert.Equal(before.Audit + 1, after.Audit);
    }

    [Fact]
    public async Task Isolation_decisions_keep_their_role_and_site_restrictions_when_the_expected_version_is_correct()
    {
        var f = await ReleasedTaskAsync();
        var (id, iso) = await NewIsolationAsync(f);
        var before = await IsolationSnapshotAsync(iso);
        var body = new { evidence = "Evidence that is long enough", expectedVersion = 1 };
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Admin.PostJsonAsync($"/api/safety/isolations/{iso}/verify", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Worker.PostJsonAsync($"/api/safety/isolations/{iso}/verify", body)).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await f.Supervisor.PostJsonAsync($"/api/safety/isolations/{iso}/verify", body)).StatusCode);
        var (scoped, _) = await SignInAtSiteAsync(RoleKeys.SafetyOfficer, await app.CreateSiteAsync(), "iso-version-scoped");
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.PostJsonAsync($"/api/safety/isolations/{iso}/verify", body)).StatusCode);
        Assert.Equal(before, await IsolationSnapshotAsync(iso));
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", body)).StatusCode);
        Assert.NotNull(id);
    }
}
