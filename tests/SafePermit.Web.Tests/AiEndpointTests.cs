using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Ai;

namespace SafePermit.Web.Tests;

/// <summary>The AI endpoint against the real host and database: off by default, role-gated, audited without content, and unable to change any permit. No vendor is contacted; a scripted mock answers.</summary>
[Collection("app")]
public sealed class AiEndpointTests(AppFixture app)
{
    private static string Email(string tag) => $"{tag}-{Guid.NewGuid().ToString("N")[..8]}@example.test";
    private static readonly object Body = new { workTitle = "Replace contactor", description = "Replace a faulty contactor in the pump 3 panel.", permitType = "elec", language = "en", existingHazards = new[] { "Electric shock" } };

    private WebApplicationFactoryHandle Enabled(Func<AiProviderRequest, string>? script = null, TimeSpan? delay = null, int perMinute = 6) => new(app.WithWebHostBuilder(b =>
    {
        b.UseSetting("Ai:Enabled", "true"); b.UseSetting("Ai:Provider", "mock"); b.UseSetting("Ai:EvaluationReference", "TEST-EVAL-1"); b.UseSetting("Ai:RequestsPerMinute", perMinute.ToString()); b.UseSetting("Ai:TimeoutSeconds", "1");
        if (script is not null || delay is not null) b.ConfigureTestServices(s => { foreach (var d in s.Where(x => x.ServiceType == typeof(IAiProvider)).ToList()) s.Remove(d); s.AddSingleton<IAiProvider>(new MockAiProvider(script, delay)); });
    }));

    private sealed class WebApplicationFactoryHandle(Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactory<Program> factory) : IDisposable
    {
        public IAiProvider Provider => factory.Services.GetRequiredService<IAiProvider>();
        public HttpClient NewClient() => factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
        public void Dispose() => factory.Dispose();
    }

    private async Task<(HttpClient Client, string UserId)> SignedIn(Func<HttpClient> newClient, string role)
    {
        var user = await app.CreateUserAsync(Email("ai-" + role.ToLowerInvariant()), role);
        var client = newClient();
        Assert.True((await client.LoginAsync(user.Email!)).IsSuccessStatusCode);
        return (client, user.Id);
    }

    private async Task<int> AuditCountAsync(string action)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().AuditLogs.CountAsync(a => a.Action == action);
    }

    [Fact]
    public async Task By_default_AI_is_off_for_every_role_the_endpoint_answers_503_and_nothing_is_audited()
    {
        var before = await AuditCountAsync("AI_SUGGESTIONS_REQUESTED");
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin })
        {
            var (client, _) = await SignedIn(app.NewClient, role);
            var status = await client.GetFromJsonAsync<JsonElement>("/api/ai/status");
            Assert.False(status.GetProperty("enabled").GetBoolean());
            var response = await client.PostJsonAsync("/api/ai/suggestions", Body);
            Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
            Assert.Equal("AI_DISABLED", await response.ErrorCodeAsync());
        }
        Assert.Equal(before, await AuditCountAsync("AI_SUGGESTIONS_REQUESTED"));
    }

    [Fact]
    public async Task Anonymous_visitors_and_accounts_without_a_company_role_are_refused_even_when_AI_is_enabled()
    {
        using var enabled = Enabled();
        var anonymous = enabled.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/ai/status")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
        var (noRole, _) = await SignedIn(enabled.NewClient, RoleKeys.PlatformOwner);
        Assert.Equal(HttpStatusCode.Forbidden, (await noRole.GetAsync("/api/ai/status")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await noRole.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
    }

    [Fact]
    public async Task A_state_changing_request_needs_the_CSRF_token()
    {
        using var enabled = Enabled();
        var (client, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostWithoutTokenAsync("/api/ai/suggestions", Body)).StatusCode);
    }

    [Theory]
    [InlineData("WORKER")] [InlineData("SITE_SUPERVISOR")] [InlineData("SAFETY_MANAGER")] [InlineData("ORG_ADMIN")]
    public async Task With_the_mock_enabled_each_company_role_gets_labelled_proposals_and_an_audit_entry_without_the_text(string role)
    {
        using var enabled = Enabled();
        var (client, userId) = await SignedIn(enabled.NewClient, role);
        Assert.True((await client.GetFromJsonAsync<JsonElement>("/api/ai/status")).GetProperty("enabled").GetBoolean());
        var before = await AuditCountAsync("AI_SUGGESTIONS_REQUESTED");
        var response = await client.PostJsonAsync("/api/ai/suggestions", Body);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var view = await response.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("OK", view.GetProperty("status").GetString());
        Assert.Contains("Not verified", view.GetProperty("disclaimer").GetString());
        var suggestions = view.GetProperty("suggestions").EnumerateArray().ToList();
        Assert.NotEmpty(suggestions);
        Assert.All(suggestions, s => Assert.Equal("AI_UNREVIEWED", s.GetProperty("source").GetString()));

        Assert.Equal(before + 1, await AuditCountAsync("AI_SUGGESTIONS_REQUESTED"));
        using var scope = app.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().AuditLogs.OrderByDescending(a => a.CreatedAt).FirstAsync(a => a.Action == "AI_SUGGESTIONS_REQUESTED" && a.ActorUserId == userId);
        Assert.Contains("\"Status\":\"OK\"", row.NewValues);
        Assert.Contains("mock", row.NewValues);
        Assert.DoesNotContain("contactor", row.NewValues, StringComparison.OrdinalIgnoreCase);   // no work text, no model text
        Assert.DoesNotContain("MOCK FIXTURE", row.NewValues);
    }

    [Fact]
    public async Task Asking_for_suggestions_changes_no_permit_task_or_account()
    {
        using var enabled = Enabled();
        var (client, userId) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        async Task<string> Snapshot()
        {
            using var scope = app.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var permits = await db.Permits.AsNoTracking().OrderBy(p => p.Id).Select(p => p.Id + ":" + p.Status + ":" + p.UpdatedAt.Ticks).ToListAsync();
            var tasks = await db.Tasks.AsNoTracking().OrderBy(t => t.Id).Select(t => t.Id + ":" + t.Stage + ":" + t.Version).ToListAsync();
            var risks = await db.RiskAssessments.AsNoTracking().CountAsync();
            var roles = await db.UserRoles.AsNoTracking().CountAsync(r => r.UserId == userId);
            return string.Join("|", permits) + "#" + string.Join("|", tasks) + "#" + risks + "#" + roles;
        }
        var before = await Snapshot();
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
        Assert.Equal(before, await Snapshot());
    }

    [Fact]
    public async Task A_model_that_tries_to_approve_is_discarded_and_the_caller_is_told_to_continue_manually()
    {
        using var enabled = Enabled(_ => "{\"schemaVersion\":1,\"outcome\":\"SUGGESTIONS\",\"approve\":true,\"suggestions\":[]}");
        var (client, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        var response = await client.PostJsonAsync("/api/ai/suggestions", Body);
        Assert.Equal(HttpStatusCode.BadGateway, response.StatusCode);
        Assert.Equal("AI_OUTPUT_REJECTED", await response.ErrorCodeAsync());
        var text = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain("\"approve\"", text); // the discarded answer is never echoed
    }

    [Fact]
    public async Task A_provider_that_fails_or_is_slow_gives_503_and_the_rest_of_the_application_keeps_working()
    {
        using var failing = Enabled(_ => throw new InvalidOperationException("provider exploded with secret sk-test-123"));
        var (client, _) = await SignedIn(failing.NewClient, RoleKeys.Worker);
        var response = await client.PostJsonAsync("/api/ai/suggestions", Body);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        Assert.Equal("AI_UNAVAILABLE", await response.ErrorCodeAsync());
        Assert.DoesNotContain("sk-test-123", await response.Content.ReadAsStringAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/auth/me")).StatusCode);

        using var slow = Enabled(delay: TimeSpan.FromSeconds(20));
        var (client2, _) = await SignedIn(slow.NewClient, RoleKeys.Worker);
        var timeout = await client2.PostJsonAsync("/api/ai/suggestions", Body);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, timeout.StatusCode);
        Assert.Equal("AI_UNAVAILABLE", await timeout.ErrorCodeAsync());
    }

    [Fact]
    public async Task Invalid_requests_are_refused_before_any_provider_call()
    {
        using var enabled = Enabled();
        var (client, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        foreach (var bad in new object[]
        {
            new { workTitle = "", language = "en" },
            new { workTitle = "Replace contactor", language = "fr" },
            new { workTitle = new string('x', 200), language = "en" },
            new { workTitle = "Replace contactor", language = "en", description = new string('x', 2500) },
        })
        {
            var response = await client.PostJsonAsync("/api/ai/suggestions", bad);
            Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);   // either framework model validation (problem details) or the service's own INVALID_REQUEST
            var json = await response.Content.ReadFromJsonAsync<JsonElement>();
            if (json.TryGetProperty("code", out var code)) Assert.Equal("INVALID_REQUEST", code.GetString());
        }
        Assert.Equal(0, ((MockAiProvider)enabled.Provider).Requests.Count);
    }

    [Fact]
    public async Task Requests_are_rate_limited_per_user()
    {
        using var enabled = Enabled(perMinute: 2);
        var (client, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
        var limited = await client.PostJsonAsync("/api/ai/suggestions", Body);
        Assert.Equal((HttpStatusCode)429, limited.StatusCode);
        Assert.Equal("AI_RATE_LIMITED", await limited.ErrorCodeAsync());
        var (other, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await other.PostJsonAsync("/api/ai/suggestions", Body)).StatusCode);
    }

    [Fact]
    public async Task The_manual_permit_workflow_is_unaffected_by_the_AI_settings()
    {
        // The same API a worker uses without AI keeps answering, whether or not the AI foundation is enabled.
        var (plain, _) = await SignedIn(app.NewClient, RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await plain.GetAsync("/api/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await plain.GetAsync("/api/permit-types")).StatusCode);
        using var enabled = Enabled();
        var (on, _) = await SignedIn(enabled.NewClient, RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await on.GetAsync("/api/permit-types")).StatusCode);
    }
}
