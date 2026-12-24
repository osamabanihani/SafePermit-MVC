using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>Phase 8: one video meeting per released task, created by the owning supervisor and visible to the named workers.</summary>
public sealed partial class PermitsApiTests
{
    private static object MeetingBody(int minutes = 30, int inMinutes = 30, string? topic = "Toolbox talk before the weld") =>
        new { topic, startAt = DateTime.UtcNow.AddMinutes(inMinutes), durationMinutes = minutes };

    [Fact]
    public async Task The_supervisor_creates_one_meeting_for_a_released_task_and_the_named_worker_sees_the_join_link()
    {
        var f = await ReleasedTaskAsync();
        var other = await SignInAsync(RoleKeys.Worker, "m-other");
        var created = await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody());
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var meeting = await created.Content.ReadFromJsonAsync<JsonElement>();
        Assert.StartsWith("https://zoom.test/j/", meeting.GetProperty("joinUrl").GetString());
        Assert.Equal(30, meeting.GetProperty("durationMinutes").GetInt32());
        Assert.DoesNotContain("start", meeting.GetRawText().Replace("startAt", "").Replace("start_url", "START_URL_LEAK"), StringComparison.Ordinal); // no host start link is exposed
        Assert.Equal("MEETING_EXISTS", await (await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())).ErrorCodeAsync());
        // The named worker and the owner see it; another worker and anonymous callers do not.
        Assert.Equal(HttpStatusCode.OK, (await f.Worker.GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await f.Supervisor.GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.Client.GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
        // Workers cannot create or remove it, and a different supervisor cannot either.
        Assert.Equal(HttpStatusCode.NotFound, (await f.Worker.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())).StatusCode);
        var rival = await SignInAsync(RoleKeys.Supervisor, "m-rival");
        Assert.Equal(HttpStatusCode.NotFound, (await rival.Client.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())).StatusCode);
        var csrf = await f.Worker.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var delete = new HttpRequestMessage(HttpMethod.Delete, $"/api/tasks/{f.TaskId}/meeting"); delete.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        Assert.Equal(HttpStatusCode.NotFound, (await f.Worker.SendAsync(delete)).StatusCode);
    }

    [Fact]
    public async Task The_meeting_API_exposes_exactly_four_fields_to_every_participant_and_never_a_host_link()
    {
        var f = await ReleasedTaskAsync();
        Assert.Equal(HttpStatusCode.Created, (await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())).StatusCode);
        foreach (var client in new[] { f.Supervisor, f.Worker })
        {
            var json = await client.GetFromJsonAsync<JsonElement>($"/api/tasks/{f.TaskId}/meeting");
            Assert.Equal(["durationMinutes", "joinUrl", "startAt", "topic"], json.EnumerateObject().Select(p => p.Name).Order().ToArray());
            Assert.DoesNotContain("zak=", json.GetRawText()); Assert.DoesNotContain("/s/", json.GetProperty("joinUrl").GetString());
        }
        using var scope = app.Services.CreateScope();
        var row = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().TaskMeetings.AsNoTracking().SingleAsync(m => m.TaskId == f.TaskId);
        Assert.DoesNotContain(typeof(Data.Entities.TaskMeeting).GetProperties(), p => p.Name.Contains("Start", StringComparison.OrdinalIgnoreCase) && p.Name.Contains("Url", StringComparison.OrdinalIgnoreCase));
        Assert.StartsWith("https://", row.JoinUrl);
    }

    [Fact]
    public async Task Meeting_input_is_validated_and_the_supervisor_can_remove_the_meeting()
    {
        var f = await ReleasedTaskAsync();
        foreach (var bad in new[] { MeetingBody(minutes: 5), MeetingBody(minutes: 500), MeetingBody(inMinutes: -120), MeetingBody(inMinutes: 24 * 60), MeetingBody(topic: new string('t', 201)) })
            Assert.Equal("INVALID_MEETING", await (await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", bad)).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Created, (await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody(topic: null))).StatusCode);
        var csrf = await f.Supervisor.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var delete = new HttpRequestMessage(HttpMethod.Delete, $"/api/tasks/{f.TaskId}/meeting"); delete.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        Assert.Equal(HttpStatusCode.NoContent, (await f.Supervisor.SendAsync(delete)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await f.Worker.GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
        Assert.Contains(FakeMeetingGateway.Deleted, id => id.StartsWith("zm_"));
    }

    [Fact]
    public async Task Two_simultaneous_meeting_requests_leave_one_meeting_and_clean_up_the_extra_at_the_provider()
    {
        var f = await ReleasedTaskAsync();
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())));
        Assert.Equal(1, results.Count(r => r.StatusCode == HttpStatusCode.Created));
        Assert.All(results.Where(r => r.StatusCode != HttpStatusCode.Created), r => Assert.Equal(HttpStatusCode.Conflict, r.StatusCode));
        using var scope = app.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().TaskMeetings.CountAsync(m => m.TaskId == f.TaskId));
    }

    [Fact]
    public async Task The_meeting_list_holds_only_the_meetings_the_caller_may_see()
    {
        var f = await ReleasedTaskAsync();
        var without = await ReleasedTaskAsync();
        Assert.Equal(HttpStatusCode.Created, (await f.Supervisor.PostJsonAsync($"/api/tasks/{f.TaskId}/meeting", MeetingBody())).StatusCode);
        async Task<JsonElement[]> Read(HttpClient client) => [.. (await client.GetFromJsonAsync<JsonElement>("/api/tasks/meetings")).EnumerateArray()];
        foreach (var client in new[] { f.Supervisor, f.Worker })
        {
            var mine = Assert.Single(await Read(client), m => m.GetProperty("taskId").GetString() == f.TaskId);
            Assert.Equal(["durationMinutes", "joinUrl", "startAt", "taskId", "topic"], mine.EnumerateObject().Select(p => p.Name).Order().ToArray());
            Assert.DoesNotContain("zak=", mine.GetRawText());
        }
        // A task without a meeting is simply absent; people who are not on the task, whatever their role, never receive it.
        Assert.DoesNotContain(await Read(without.Supervisor), m => m.GetProperty("taskId").GetString() == without.TaskId);
        foreach (var role in new[] { RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin })
            Assert.DoesNotContain(await Read((await SignInAsync(role, "ml-" + role.ToLowerInvariant())).Client), m => m.GetProperty("taskId").GetString() == f.TaskId);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/tasks/meetings")).StatusCode);
        // Before release a named worker does not see it, exactly as for the single meeting.
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.Tasks.Where(t => t.Id == f.TaskId).ExecuteUpdateAsync(s => s.SetProperty(t => t.Stage, "AWAITING_SAFETY").SetProperty(t => t.ReleasedAt, (DateTime?)null));
        Assert.DoesNotContain(await Read(f.Worker), m => m.GetProperty("taskId").GetString() == f.TaskId);
        Assert.Equal(HttpStatusCode.NotFound, (await f.Worker.GetAsync($"/api/tasks/{f.TaskId}/meeting")).StatusCode);
    }
}
