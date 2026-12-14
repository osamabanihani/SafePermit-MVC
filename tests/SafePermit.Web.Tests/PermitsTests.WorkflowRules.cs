using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>
/// PTW business-logic audit, first corrections. (1) The work type's "requires isolation" setting existed in the schema but nothing read it, so whether a permit needed a LOTO isolation depended only on
/// the requester's own checklist answer. (2) Nothing stopped a person who holds both the worker and the Admin role from activating or closing the permit they requested.
/// </summary>
public sealed partial class PermitsApiTests
{
    /// <summary>The stored work type, read straight from the test database (the list endpoint is scoped to one company, which depends on what other tests created).</summary>
    private async Task<JsonElement> PermitTypeAsync(HttpClient admin, string typeId)
    {
        using var scope = app.Services.CreateScope();
        var type = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().PermitTypes.AsNoTracking().SingleAsync(x => x.Id == typeId);
        return JsonSerializer.SerializeToElement(new
        {
            id = type.Id, name = type.Name, code = type.Code, status = type.IsActive ? "ACTIVE" : "INACTIVE", controlLevel = type.ControlLevel, validityHours = type.DefaultValidityHours,
            description = type.Description ?? "", requiresIsolation = type.RequiresIsolation, requiresGasTest = type.RequiresGasTest,
        });
    }

    private static object TypeUpdate(JsonElement type, bool? requiresIsolation) => new
    {
        name = type.GetProperty("name").GetString(), code = type.GetProperty("code").GetString(), status = type.GetProperty("status").GetString(), controlLevel = type.GetProperty("controlLevel").GetString(),
        validityHours = type.GetProperty("validityHours").GetInt32(), description = type.GetProperty("description").GetString() is { Length: >= 10 } d ? d : "A permit type used by the test suite.", requiresIsolation,
    };

    [Fact]
    public async Task A_work_type_that_requires_isolation_blocks_safety_approval_even_when_the_worker_answers_LOTO_not_applicable()
    {
        var f = await ReleasedTaskAsync();
        var type = await PermitTypeAsync(f.Admin, f.Scope.TypeId);
        Assert.False(type.GetProperty("requiresIsolation").GetBoolean());                       // off by default: nothing changes until the company decides

        // Only an Admin with settings.manage may change it; a worker is refused and the value is untouched.
        Assert.Equal(HttpStatusCode.Forbidden, (await PutAsync(f.Worker, $"/api/permit-types/{f.Scope.TypeId}", TypeUpdate(type, true))).StatusCode);
        Assert.False((await PermitTypeAsync(f.Admin, f.Scope.TypeId)).GetProperty("requiresIsolation").GetBoolean());

        var set = await PutAsync(f.Admin, $"/api/permit-types/{f.Scope.TypeId}", TypeUpdate(type, true));
        Assert.Equal(HttpStatusCode.OK, set.StatusCode);
        Assert.True((await Json(set)).GetProperty("requiresIsolation").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Admin, $"/api/permit-types/{f.Scope.TypeId}", TypeUpdate(type, null))).StatusCode);   // omitted = unchanged
        Assert.True((await PermitTypeAsync(f.Admin, f.Scope.TypeId)).GetProperty("requiresIsolation").GetBoolean());
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            Assert.Contains(await db.AuditLogs.Where(a => a.EntityId == f.Scope.TypeId && a.Action == "PERMIT_TYPE_UPDATED").Select(a => a.NewValues).ToListAsync(), v => v != null && v.Contains("requiresIsolation"));   // the change is audited
        }

        // The worker declares LOTO "not applicable"; the work type says isolation is required, so the Safety stage is blocked and says why.
        var id = await ReadyWithLotoAsync(f, loto: "na");
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);   // the supervisor stage stays exempt
        var review = await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"));
        Assert.False(review.GetProperty("eligible").GetBoolean());
        Assert.Contains("LOTO isolation verification required", review.GetProperty("blockers").EnumerateArray().Select(x => x.GetString()));
        var blocked = await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" });
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Equal("SAFETY_BLOCKED", await blocked.ErrorCodeAsync());

        // A recorded but unverified isolation still blocks; a verified one clears it; the rest of the chain and activation then work.
        var isolation = await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/isolations", new { permit = id, title = "Panel isolation", location = "Switch room", energyAndControlDetails = "Lock-out and tag at the main breaker" }));
        Assert.Equal(HttpStatusCode.Conflict, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/isolations/{isolation.GetProperty("id").GetString()}/verify", new { evidence = "Zero energy verified with a tester", expectedVersion = 1 }));
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);
    }

    // G04 (interim, owner-chosen): a work type flagged "requires gas test" cannot pass the Safety stage until a safety gate is verified with written evidence.
    // No limits, instruments or intervals are decided here; structured readings would need new columns (a migration) and an HSE-authored pack.
    [Fact]
    public async Task A_work_type_that_requires_a_gas_test_blocks_safety_approval_until_a_gate_is_verified_and_other_types_are_unchanged()
    {
        var f = await ReleasedTaskAsync();
        var other = await ReleasedTaskAsync();
        var type = await PermitTypeAsync(f.Admin, f.Scope.TypeId);
        Assert.False(type.GetProperty("requiresGasTest").GetBoolean());                          // off by default
        object Update(bool? gas) => new
        {
            name = type.GetProperty("name").GetString(), code = type.GetProperty("code").GetString(), status = type.GetProperty("status").GetString(), controlLevel = type.GetProperty("controlLevel").GetString(),
            validityHours = type.GetProperty("validityHours").GetInt32(), description = type.GetProperty("description").GetString() is { Length: >= 10 } d ? d : "A permit type used by the test suite.", requiresGasTest = gas,
        };
        Assert.Equal(HttpStatusCode.Forbidden, (await PutAsync(f.Worker, $"/api/permit-types/{f.Scope.TypeId}", Update(true))).StatusCode);
        Assert.False((await PermitTypeAsync(f.Admin, f.Scope.TypeId)).GetProperty("requiresGasTest").GetBoolean());
        Assert.True((await Json(await PutAsync(f.Admin, $"/api/permit-types/{f.Scope.TypeId}", Update(true)))).GetProperty("requiresGasTest").GetBoolean());
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Admin, $"/api/permit-types/{f.Scope.TypeId}", Update(null))).StatusCode);   // omitted = unchanged
        Assert.True((await PermitTypeAsync(f.Admin, f.Scope.TypeId)).GetProperty("requiresGasTest").GetBoolean());
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            Assert.Contains(await db.AuditLogs.Where(a => a.EntityId == f.Scope.TypeId && a.Action == "PERMIT_TYPE_UPDATED").Select(a => a.NewValues).ToListAsync(), v => v != null && v.Contains("requiresGasTest"));
        }

        var id = await ReadyWithLotoAsync(f, loto: "na");
        var otherId = await ReadyWithLotoAsync(other, loto: "na");
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);   // the supervisor stage stays exempt
        Assert.Equal(HttpStatusCode.OK, (await other.Supervisor.PostJsonAsync($"/api/permits/{otherId}/decision", new { decision = "approve" })).StatusCode);
        var review = await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"));
        Assert.False(review.GetProperty("eligible").GetBoolean());
        Assert.Contains("Gas test record required", review.GetProperty("blockers").EnumerateArray().Select(x => x.GetString()));
        var blocked = await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" });
        Assert.Equal(HttpStatusCode.Conflict, blocked.StatusCode);
        Assert.Equal("SAFETY_BLOCKED", await blocked.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.OK, (await other.Safety.PostJsonAsync($"/api/permits/{otherId}/decision", new { decision = "approve" })).StatusCode);   // an unflagged type is unchanged

        // A recorded but unverified gate still blocks; a verified one clears the gas blocker.
        var gate = await SafetyOk(await f.Safety.PostJsonAsync("/api/safety/gates", new { permit = id, title = "Gas test", requiredEvidence = "Reading, instrument, location and time" }));
        Assert.Equal(HttpStatusCode.Conflict, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        await SafetyOk(await f.Safety.PostJsonAsync($"/api/safety/gates/{gate.GetProperty("id").GetString()}/verify", new { evidence = "Tested at the manhole, instrument QA-1, 10:30, reading recorded" }));
        Assert.DoesNotContain("Gas test record required", (await Json(await f.Safety.GetAsync($"/api/safety/review/{id}"))).GetProperty("blockers").EnumerateArray().Select(x => x.GetString()));
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
    }

    [Fact]
    public async Task A_work_type_without_the_setting_keeps_the_checklist_driven_rule_unchanged()
    {
        var f = await ReleasedTaskAsync();
        Assert.False((await PermitTypeAsync(f.Admin, f.Scope.TypeId)).GetProperty("requiresIsolation").GetBoolean());
        var id = await ApprovedAsync(f);                                                        // LOTO "na", no isolation record: approved exactly as before
        Assert.Equal("APPROVED", await StatusAsync(f.Admin, id));
    }

    [Fact]
    public async Task The_requirement_applies_to_the_flagged_work_type_only_while_every_other_type_follows_the_same_rules_as_before()
    {
        var electrical = await ReleasedTaskAsync();                                              // two work types of the same company, each with its own scope
        var general = await ReleasedTaskAsync();
        var type = await PermitTypeAsync(electrical.Admin, electrical.Scope.TypeId);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(electrical.Admin, $"/api/permit-types/{electrical.Scope.TypeId}", TypeUpdate(type, true))).StatusCode);

        var flagged = await ReadyWithLotoAsync(electrical, loto: "na");
        var other = await ReadyWithLotoAsync(general, loto: "na");
        Assert.Equal(HttpStatusCode.OK, (await electrical.Supervisor.PostJsonAsync($"/api/permits/{flagged}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await general.Supervisor.PostJsonAsync($"/api/permits/{other}/decision", new { decision = "approve" })).StatusCode);

        Assert.Equal(HttpStatusCode.Conflict, (await electrical.Safety.PostJsonAsync($"/api/permits/{flagged}/decision", new { decision = "approve" })).StatusCode);   // flagged type: blocked
        Assert.Equal(HttpStatusCode.OK, (await general.Safety.PostJsonAsync($"/api/permits/{other}/decision", new { decision = "approve" })).StatusCode);              // unflagged type: as before
    }

    [Fact]
    public async Task The_isolation_requirement_also_blocks_activation_of_an_already_approved_permit()
    {
        var f = await ReleasedTaskAsync();
        var id = await ApprovedAsync(f);                                                        // approved while the type did not require isolation
        var type = await PermitTypeAsync(f.Admin, f.Scope.TypeId);
        Assert.Equal(HttpStatusCode.OK, (await PutAsync(f.Admin, $"/api/permit-types/{f.Scope.TypeId}", TypeUpdate(type, true))).StatusCode);
        var refused = await f.Admin.PostJsonAsync($"/api/permits/{id}/activate");               // the company then made isolation mandatory for the work type: activation re-checks it
        Assert.Equal(HttpStatusCode.Conflict, refused.StatusCode);
        Assert.Equal("SAFETY_BLOCKED", await refused.ErrorCodeAsync());
    }

    [Fact]
    public async Task Nobody_activates_or_closes_the_permit_they_requested_themselves()
    {
        var f = await ReleasedTaskAsync();
        using (var scope = app.Services.CreateScope())                                          // the requesting worker also holds the company-wide Admin role
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.UserRoles.Add(new Data.Entities.UserRole { UserId = f.WorkerUser.Id, RoleId = (await db.Roles.SingleAsync(r => r.Key == RoleKeys.Admin)).Id });
            await db.SaveChangesAsync();
        }
        var id = await SubmittedAsync(f);
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.Safety.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);
        var own = await f.Worker.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" });   // the existing rule: no one reviews their own permit
        Assert.Equal(HttpStatusCode.Forbidden, own.StatusCode); Assert.Equal("SELF_REVIEW", await own.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/decision", new { decision = "approve" })).StatusCode);

        var activate = await f.Worker.PostJsonAsync($"/api/permits/{id}/activate");             // the new rule: nor issue it
        Assert.Equal(HttpStatusCode.Forbidden, activate.StatusCode); Assert.Equal("SELF_AUTHORIZATION", await activate.ErrorCodeAsync());
        Assert.Equal("APPROVED", await StatusAsync(f.Admin, id));
        Assert.Equal(HttpStatusCode.OK, (await f.Admin.PostJsonAsync($"/api/permits/{id}/activate")).StatusCode);

        var close = await f.Worker.PostJsonAsync($"/api/permits/{id}/close", new { note = "Work finished and handed back.", withoutReport = true });
        Assert.Equal(HttpStatusCode.Forbidden, close.StatusCode); Assert.Equal("SELF_AUTHORIZATION", await close.ErrorCodeAsync());
        Assert.Equal("ACTIVE", await StatusAsync(f.Admin, id));
        Assert.Equal("CLOSED", (await Json(await f.Admin.PostJsonAsync($"/api/permits/{id}/close", new { note = "Work finished and handed back.", withoutReport = true }))).GetProperty("status").GetString());
    }
}
