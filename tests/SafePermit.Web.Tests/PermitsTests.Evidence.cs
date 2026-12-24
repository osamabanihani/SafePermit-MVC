using System.Data.Common;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;

namespace SafePermit.Web.Tests;

public sealed partial class PermitsApiTests
{
    private static async Task<JsonElement> Evidence(HttpClient client, string id)
    {
        var response = await client.GetAsync($"/api/permits/{id}/safety-evidence");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        Assert.True(response.Headers.CacheControl?.NoStore);
        return await Json(response);
    }
    private static JsonElement EvidenceSection(JsonElement evidence, string key) =>
        evidence.GetProperty("sections").EnumerateArray().Single(s => s.GetProperty("key").GetString() == key);

    [Fact]
    public async Task Evidence_is_read_only_for_all_four_workspaces_and_does_not_change_LEGACY_checks_or_activation()
    {
        var f = await ReleasedTaskAsync(); var id = await ApprovedAsync(f);
        var before = await TransitionSnapshotAsync(id);
        var previous = await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"));
        foreach (var client in new[] { f.Worker, f.Supervisor, f.Safety, f.Admin })
        {
            var value = await Evidence(client, id);
            Assert.False(value.GetProperty("isAuthorizationDecision").GetBoolean());
            Assert.Equal("LEGACY", value.GetProperty("lifecycleModel").GetString());
            Assert.Equal("APPROVED", value.GetProperty("permit").GetProperty("status").GetString());
            Assert.Equal(previous.GetRawText(), value.GetProperty("legacySafetyReview").GetRawText());
            Assert.Equal("NOT_ASSESSED", EvidenceSection(value, "gates").GetProperty("state").GetString());
            Assert.Equal("NOT_CONFIGURED", EvidenceSection(value, "passports").GetProperty("state").GetString());
            Assert.True(value.GetProperty("existingChecks").GetProperty("riskAcceptable").GetBoolean());
            Assert.Equal(10, EvidenceSection(value, "checklist").GetProperty("items").GetArrayLength());
        }
        Assert.Equal(before, await TransitionSnapshotAsync(id));
        var number = (await Evidence(f.Worker, id)).GetProperty("permit").GetProperty("permitNumber").GetString()!;
        Assert.Equal(id, (await Evidence(f.Worker, number)).GetProperty("permit").GetProperty("id").GetString());
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
        Assert.Equal("ACTIVE", (await Evidence(f.Worker, id)).GetProperty("permit").GetProperty("status").GetString());
    }

    [Theory]
    [InlineData("missing")]
    [InlineData("PENDING")]
    [InlineData("VERIFIED")]
    [InlineData("CLOSED")]
    public async Task Evidence_shows_actual_isolation_state_without_reinterpreting_existing_LEGACY_eligibility(string state)
    {
        var f = await ReleasedTaskAsync(); var id = await ReadyWithLotoAsync(f, "yes");
        await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" });
        if (state != "missing")
        {
            var made = await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/isolations", new { permit = id, title = "Named isolation", energyAndControlDetails = "Sources and locks listed for this test" }));
            var iso = made.GetProperty("id").GetString();
            if (state != "PENDING") await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Isolation checked by the existing verifier", expectedVersion = 1 }));
            if (state == "CLOSED") await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Isolation released under existing rules", expectedVersion = 2 }));
        }
        var before = await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"));
        var projected = await Evidence(f.Worker, id);
        Assert.Equal(before.GetRawText(), projected.GetProperty("legacySafetyReview").GetRawText());
        var items = EvidenceSection(projected, "isolations").GetProperty("items");
        if (state == "missing") Assert.Equal(0, items.GetArrayLength());
        else
        {
            Assert.Equal(state, items[0].GetProperty("status").GetString());
            Assert.Equal(state == "CLOSED" ? "RECORDED" : state, items[0].GetProperty("state").GetString());
        }
        Assert.Equal(state is "VERIFIED" or "CLOSED", before.GetProperty("eligible").GetBoolean());
        Assert.Equal(before.GetRawText(), (await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"))).GetRawText());
    }

    [Fact]
    public async Task Evidence_includes_expired_competence_open_gates_SIMOPS_stop_and_suspension_without_writing_evidence()
    {
        var f = await ReleasedTaskAsync(); var id = await ApprovedAsync(f);
        await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/gates", new { permit = id, title = "Existing gate", requiredEvidence = "Evidence must be provided by the assigned verifier" }));
        await SafetyOk(await Record(f.Safety, "passports", new { title = "Existing competency", permitId = id, owner = f.WorkerUser.Email, due = DateTime.UtcNow.AddDays(-2).ToString("yyyy-MM-dd"), controls = "Training evidence for this test", status = "Verified" }));
        await SafetyOk(await f.Worker.PostJsonAsync("/api/safety/stop-work", new { permit = id, title = "Unsafe condition reported", unsafeCondition = "Unexpected energy at the work location" }));
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var other = await DraftAsync(await ReleasedTaskAsync(sharedScope: f.Scope));
            db.SimopsConflicts.Add(new SimopsConflict { OrganizationId = (await db.Permits.SingleAsync(p => p.Id == id)).OrganizationId,
                SiteId = f.Scope.SiteId, WorkAreaId = f.Scope.AreaId, PermitAId = id, PermitBId = other, Title = "Recorded interface conflict", DetectionBasis = "Existing test evidence" });
            await db.SaveChangesAsync();
        }
        var before = await TransitionSnapshotAsync(id);
        var value = await Evidence(f.Worker, id);
        Assert.Equal("FAILED", EvidenceSection(value, "passports").GetProperty("items")[0].GetProperty("state").GetString());
        Assert.Equal("PENDING", EvidenceSection(value, "gates").GetProperty("state").GetString());
        Assert.Equal(1, EvidenceSection(value, "stopworks").GetProperty("items").GetArrayLength());
        Assert.Equal(1, EvidenceSection(value, "suspensions").GetProperty("items").GetArrayLength());
        Assert.Equal(1, EvidenceSection(value, "conflicts").GetProperty("items").GetArrayLength());
        Assert.Equal(RoleKeys.SafetyOfficer, value.GetProperty("nextRole").GetString());
        Assert.Equal(before, await TransitionSnapshotAsync(id));
    }

    [Theory]
    [InlineData("return", "RETURNED_FOR_CORRECTION", RoleKeys.Worker)]
    [InlineData("reject", "REJECTED", null)]
    public async Task Evidence_does_not_turn_returned_or_rejected_work_into_active_authority(string decision, string status, string? role)
    {
        var f = await ReleasedTaskAsync(); var id = await SubmittedAsync(f);
        await SafetyOk(await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision, comment = "Evidence needs a documented decision" }));
        var value = await Evidence(f.Worker, id);
        Assert.Equal(status, value.GetProperty("permit").GetProperty("status").GetString());
        Assert.Equal(role, value.GetProperty("nextRole").GetString());
        Assert.False(value.GetProperty("isAuthorizationDecision").GetBoolean());
    }

    [Fact]
    public async Task Evidence_denies_unassigned_foreign_site_foreign_company_and_commercial_owner_even_with_mixed_roles()
    {
        var f = await ReleasedTaskAsync(); var id = await SubmittedAsync(f);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor })
        {
            var (client, _) = await SignInAsync(role, "evidence-other");
            Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
        }
        var (scoped, _) = await SignInAtSiteAsync(RoleKeys.SafetyOfficer, await app.CreateSiteAsync(), "evidence-site");
        Assert.Equal(HttpStatusCode.NotFound, (await scoped.GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
        var foreign = await app.CreateUserAsync(Email("foreign-evidence"));
        await app.GrantThroughMembershipAsync(foreign, RoleKeys.Admin, scopeToSite: false);
        var foreignClient = app.NewClient(); await foreignClient.LoginAsync(foreign.Email!);
        Assert.Equal(HttpStatusCode.NotFound, (await foreignClient.GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
        var (owner, ownerUser) = await SignInAsync(RoleKeys.PlatformOwner, "evidence-owner");
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
        // A foreign-membership fixture must not change the installation company's next task/permit.
        var next = await ReleasedTaskAsync();
        await Evidence(next.Worker, await SubmittedAsync(next));
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.UserRoles.Add(new UserRole { UserId = ownerUser.Id, RoleId = (await db.Roles.SingleAsync(r => r.Key == RoleKeys.Admin)).Id }); await db.SaveChangesAsync();
        }
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync($"/api/permits/{id}/safety-evidence")).StatusCode);
    }

    [Fact]
    public async Task Evidence_projection_executes_only_SELECT_commands_and_does_not_depend_on_provider_or_write_services()
    {
        var f = await ReleasedTaskAsync(); var id = await SubmittedAsync(f);
        using var scope = app.Services.CreateScope();
        var guard = new EvidenceReadOnlyGuard();
        var options = new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(app.Services.GetRequiredService<IConfiguration>().GetConnectionString("SafePermit")).AddInterceptors(guard).Options;
        await using var db = new SafePermitDbContext(options);
        var service = ActivatorUtilities.CreateInstance<PermitService>(scope.ServiceProvider, db);
        var controller = new PermitEvidenceController(db, new AccessContext(db), new OrganizationProvider(db), service, new SafetyService(db, new PassportRequirements(db, app.Services.GetRequiredService<IConfiguration>())), new StructuredIsolationInfrastructure(db, app.Services.GetRequiredService<IConfiguration>()), new PassportRequirements(db, app.Services.GetRequiredService<IConfiguration>()))
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, f.WorkerUser.Id)], "test")) } }
        };
        Assert.IsType<OkObjectResult>(await controller.Get(id, default));
        Assert.True(guard.Reads > 10);
        Assert.DoesNotContain(db.ChangeTracker.Entries(), e => e.State != EntityState.Unchanged);
    }

    private sealed class EvidenceReadOnlyGuard : DbCommandInterceptor
    {
        public int Reads;
        private void Check(DbCommand command) { Assert.Matches(@"^\s*SELECT\b", command.CommandText); Reads++; }
        public override ValueTask<InterceptionResult<DbDataReader>> ReaderExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<DbDataReader> result, CancellationToken cancellationToken = default) { Check(command); return ValueTask.FromResult(result); }
        public override ValueTask<InterceptionResult<int>> NonQueryExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default) { Check(command); return ValueTask.FromResult(result); }
        public override ValueTask<InterceptionResult<object>> ScalarExecutingAsync(DbCommand command, CommandEventData eventData, InterceptionResult<object> result, CancellationToken cancellationToken = default) { Check(command); return ValueTask.FromResult(result); }
    }
}
