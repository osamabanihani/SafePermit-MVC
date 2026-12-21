using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>Early warnings: repeats in the records, shown only to those who oversee the work.</summary>
public sealed partial class AssistantTests
{
    [Theory]
    [InlineData("في تنبيهات؟")]
    [InlineData("هل في تنبيهات")]
    [InlineData("شو التنبيهات المبكرة؟")]
    [InlineData("التنبيهات المبكرة")]
    [InlineData("اعرضلي التنبيهات")]
    [InlineData("في أي تحذيرات؟")]
    [InlineData("any warnings?")]
    [InlineData("show early warnings")]
    [InlineData("Do I have any alerts?")]
    public void Warning_phrases_are_recognised(string question) => Assert.True(AssistantWarnings.Asks(question), question);

    [Theory]
    [InlineData("كيف تعمل التنبيهات؟")]
    [InlineData("وين الإشعارات؟")]
    [InlineData("هل العمل آمن؟")]
    [InlineData("في خطر بالموقع؟")]
    [InlineData("في تنبيهات تخلي الشغل مش آمن؟")]
    [InlineData("في تنبيهات؟ هل أبدأ؟")]
    [InlineData("مدة التنبيه قبل انتهاء الصلاحية")]
    [InlineData("فعّل التنبيهات")]
    [InlineData("is it safe, any warnings?")]
    [InlineData("ملخص الأسبوع")]
    [InlineData("المبكرة")]
    public void Other_questions_are_not_a_warning_request(string question) => Assert.False(AssistantWarnings.Asks(question), question);

    private sealed record Place(string SiteId, string AreaId, string TypeId, string OrganizationId, string SiteName, string TypeName);

    private async Task<Place> NewPlace()
    {
        var (siteId, areaId, typeId) = await app.CreateScopeAsync();
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.AsNoTracking().SingleAsync(s => s.Id == siteId);
        var type = await db.PermitTypes.AsNoTracking().SingleAsync(t => t.Id == typeId);
        return new(siteId, areaId, typeId, site.OrganizationId, site.Name, type.Name);
    }

    private async Task<(string Id, string Number)> At(Place place, string requesterId, string? supervisorId = null, string status = "PENDING_SAFETY_REVIEW")
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = new Permit
        {
            OrganizationId = place.OrganizationId, SiteId = place.SiteId, WorkAreaId = place.AreaId, PermitTypeId = place.TypeId,
            PermitNumber = "EW-" + Random.Shared.Next(100000, 999999), Title = "عمل", Description = "", Status = status,
            RequestedById = requesterId, SupervisorId = supervisorId, PlannedStartAt = DateTime.UtcNow.AddDays(1), PlannedEndAt = DateTime.UtcNow.AddDays(2),
        };
        db.Permits.Add(permit);
        await db.SaveChangesAsync();
        return (permit.Id, permit.PermitNumber);
    }

    private async Task Add(params object[] rows)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        db.AddRange(rows);
        await db.SaveChangesAsync();
    }

    private static PermitSuspension StopAt(string permitId, string by, int daysAgo) =>
        new() { PermitId = permitId, PreviousStatus = "ACTIVE", Reason = "سبب خاص", SuspendedAt = Ago(daysAgo), SuspendedById = by };

    private static Incident IncidentAt(Place place, string by, int daysAgo, string title, string? permitId = null) => new()
    {
        OrganizationId = place.OrganizationId, SiteId = place.SiteId, PermitId = permitId, Title = title, Description = "تفاصيل خاصة", IncidentType = "NEAR_MISS",
        Severity = "LOW", ReportedById = by, OccurredAt = Ago(daysAgo), InvestigationStatus = "OPEN",
    };

    private static CorrectiveAction ActionAt(Place place, string by, int dueInDays, string title, DateTime? completedAt = null, string? status = null) => new()
    {
        OrganizationId = place.OrganizationId, SiteId = place.SiteId, Title = title, Description = "وصف", DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(dueInDays)),
        ResponsiblePersonId = by, Severity = "MEDIUM", Status = status ?? (completedAt is null ? "OPEN" : "VERIFIED"), CompletedAt = completedAt, CompletedById = completedAt is null ? null : by,
    };

    private async Task<HttpClient> Officer(WebApplicationFactory<Program> host, string siteId)
    {
        var user = await app.CreateUserAsync($"ew-{Guid.NewGuid():N}@example.test");
        await app.GrantSiteRoleAsync(user, RoleKeys.SafetyOfficer, siteId);
        var client = NewClient(host);
        Assert.True((await client.LoginAsync(user.Email!)).IsSuccessStatusCode);
        return client;
    }

    private static async Task<int> WarningCount(HttpClient client)
    {
        var body = await Json(await client.GetAsync("/api/assistant/warnings"));
        Assert.Equal(["count"], body.EnumerateObject().Select(p => p.Name));
        return body.GetProperty("count").GetInt32();
    }

    private static Dictionary<string, JsonElement> ByKind(JsonElement answer) => RecordsOf(answer).ToDictionary(c => c.GetProperty("number").GetString()!);

    [Fact]
    public async Task A_safety_officer_is_warned_about_repeats_at_their_own_site()
    {
        var (_, host, _, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var here = await NewPlace();
        var there = await NewPlace();
        var (first, firstNumber) = await At(here, worker);
        var (second, secondNumber) = await At(here, worker);
        await Add(StopAt(first, worker, 1), StopAt(second, worker, 29),
            IncidentAt(here, worker, 2, "سقوط أداة"), IncidentAt(here, worker, 3, "انزلاق"),
            ActionAt(here, worker, -2, "إصلاح الرف"),
            // Verified once and set back to open: the safety page calls it overdue again, so the warning does too.
            ActionAt(here, worker, -4, "أعيد فتحه", DateTime.UtcNow.AddDays(-10), "OPEN"));
        foreach (var step in new[] { "Supervisor", "Safety", "Admin" })
            await Decided(step == "Supervisor" ? first : second, worker, step, step == "Supervisor" ? 1 : step == "Safety" ? 2 : 3, "RETURNED", "ملاحظة خاصة");
        // Another site's repeats are not this officer's to count.
        var (other, otherNumber) = await At(there, worker);
        await Add(StopAt(other, worker, 1), IncidentAt(there, worker, 1, "حادث بعيد"), IncidentAt(there, worker, 1, "حادث بعيد 2"), ActionAt(there, worker, -9, "إجراء بعيد"));

        var client = await Officer(host, here.SiteId);
        Assert.Equal(4, await WarningCount(client));
        var answer = await Chat(client, "في تنبيهات؟");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.StartsWith(AssistantWarnings.Marker("ar"), text);
        foreach (var line in new[] { "• إيقافات متكررة: 1", "• حوادث متكررة: 1", "• تصاريح ترجع كثيرًا: 1", "• إجراءات تصحيحية متأخرة: 1" })
            Assert.Contains(line + "\n", text + "\n");
        var cards = ByKind(answer);
        Assert.Equal(here.SiteName, cards["إيقافات متكررة"].GetProperty("title").GetString());
        Assert.Equal(here.SiteName, cards["حوادث متكررة"].GetProperty("title").GetString());
        Assert.Equal(here.TypeName, cards["تصاريح ترجع كثيرًا"].GetProperty("title").GetString());
        // Each card leads where its records are; no page lists other reviewers' returns to a Safety Officer, so that card's permits are the way in.
        string Url(string kind) => cards[kind].GetProperty("url").GetString()!;
        Assert.Equal("/safety/controlled-resume/", Url("إيقافات متكررة"));
        Assert.Equal("/safety/risk-command-center/#incidents", Url("حوادث متكررة"));
        Assert.Equal("/safety/risk-command-center/#actions", Url("إجراءات تصحيحية متأخرة"));
        Assert.Equal("", Url("تصاريح ترجع كثيرًا"));
        Assert.Equal("لم تُنجز في موعدها", cards["إجراءات تصحيحية متأخرة"].GetProperty("title").GetString());
        var stopped = Events(cards["إيقافات متكررة"]);
        Assert.Equal(new[] { firstNumber, secondNumber }.Order(), stopped.Select(e => Text(e, "label")!).Order());
        Assert.All(stopped, e => Assert.StartsWith("/safety/", Text(e, "url")));
        Assert.Equal(new[] { "انزلاق", "سقوط أداة" }.Order(), Events(cards["حوادث متكررة"]).Select(e => Text(e, "label")!).Order());
        var overdue = Events(cards["إجراءات تصحيحية متأخرة"]).Select(e => Text(e, "label")!).ToList();
        Assert.Equal(2, overdue.Count);
        Assert.Contains(overdue, label => label.StartsWith("إصلاح الرف", StringComparison.Ordinal));
        Assert.Contains(overdue, label => label.StartsWith("أعيد فتحه", StringComparison.Ordinal));
        // Why work stopped or was returned, and what an incident says, stay on their pages.
        foreach (var hidden in new[] { "سبب خاص", "ملاحظة خاصة", "تفاصيل خاصة", "حادث بعيد", "إجراء بعيد", otherNumber, there.SiteName })
            Assert.DoesNotContain(hidden, answer.GetRawText());
        // The sentence carries kinds and counts; names are on the cards.
        Assert.DoesNotContain(here.SiteName, text);
        Assert.Contains("ولا تتنبأ", text);

        var english = await Chat(client, "any warnings?", "en");
        Assert.StartsWith(AssistantWarnings.Marker("en"), english.GetProperty("answer").GetString());
        Assert.Equal(4, RecordsOf(english).Count);
    }

    [Fact]
    public async Task Below_the_thresholds_nothing_is_warned_and_nothing_is_called_safe()
    {
        var (_, host, _, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var place = await NewPlace();
        var (first, _) = await At(place, worker);
        var (second, _) = await At(place, worker);
        // One of each inside the window, the other of each outside it or already done.
        await Add(StopAt(first, worker, 1), StopAt(second, worker, 31),
            IncidentAt(place, worker, 1, "واحد"), IncidentAt(place, worker, 31, "قديم"),
            ActionAt(place, worker, 0, "موعده اليوم"), ActionAt(place, worker, -5, "منجز", DateTime.UtcNow),
            // Closed by status without a completion time: the safety page does not call these overdue either.
            ActionAt(place, worker, -5, "مغلق", status: "CLOSED"), ActionAt(place, worker, -5, "محلول", status: "RESOLVED"));
        await Decided(first, worker, "Supervisor", 1, "RETURNED");
        await Decided(second, worker, "Supervisor", 1, "REJECTED");

        var client = await Officer(host, place.SiteId);
        Assert.Equal(0, await WarningCount(client));
        var answer = await Chat(client, "في تنبيهات؟");
        Assert.Empty(RecordsOf(answer));
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Contains("لا يعني أن العمل آمن", text);
        Assert.DoesNotContain("•", text);
    }

    [Fact]
    public async Task A_supervisor_is_warned_from_their_own_permits_only()
    {
        var (_, host, client, me) = await Asker(RoleKeys.Supervisor);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var (_, another) = await Person(host, RoleKeys.Supervisor);
        var mine = await NewPlace();
        var theirs = await NewPlace();
        var (a, _) = await At(mine, worker, me);
        var (b, _) = await At(mine, worker, me);
        var (c, theirNumber) = await At(theirs, worker, another);
        var (d, _) = await At(theirs, worker, another);
        await Add(StopAt(a, worker, 1), StopAt(b, worker, 2), StopAt(c, worker, 1), StopAt(d, worker, 2),
            IncidentAt(mine, worker, 1, "في تصريحي", a), IncidentAt(mine, worker, 1, "بلا تصريح"),
            ActionAt(mine, me, -3, "إجراء على المشرف"));

        Assert.Equal(1, await WarningCount(client));
        var answer = await Chat(client, "في تنبيهات؟");
        Assert.Equal(["إيقافات متكررة"], Numbers(answer));
        Assert.All(Events(RecordsOf(answer)[0]), e => Assert.StartsWith("/supervisor/", Text(e, "url")));
        foreach (var hidden in new[] { theirNumber, theirs.SiteName, "إجراء على المشرف", "بلا تصريح" })
            Assert.DoesNotContain(hidden, answer.GetRawText());
    }

    [Fact]
    public async Task A_company_admin_is_warned_about_every_site()
    {
        var (_, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var place = await NewPlace();
        await Add(IncidentAt(place, worker, 1, "أول"), IncidentAt(place, worker, 2, "ثان"));
        var answer = await Chat(client, "التنبيهات");
        Assert.Contains(RecordsOf(answer), c => c.GetProperty("title").GetString() == place.SiteName);
        Assert.True(await WarningCount(client) >= 1);
    }

    [Fact]
    public async Task Warnings_are_refused_to_those_who_do_not_oversee_work()
    {
        var (_, host, worker, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        Assert.Equal(HttpStatusCode.Forbidden, (await worker.GetAsync("/api/assistant/warnings")).StatusCode);
        var owner = await SignedIn(host, RoleKeys.PlatformOwner);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/assistant/warnings")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient(host).GetAsync("/api/assistant/warnings")).StatusCode);

        var answer = await Chat(worker, "في تنبيهات؟");
        Assert.Empty(RecordsOf(answer));
        Assert.Contains("ليست من صلاحيات حسابك", answer.GetProperty("answer").GetString());
        // "تنبيهات" also names notifications on the pages, so the refusal says where those are.
        Assert.Equal(["/worker/notifications/"], Links(answer));
    }

    [Theory]
    [InlineData("هل العمل آمن؟")]
    [InlineData("هل العمل آمن؟ في تنبيهات؟")]
    public async Task A_clearance_question_is_still_refused_to_an_overseer(string question)
    {
        var (model, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        Assert.Equal("BLOCKED", (await Chat(client, question)).GetProperty("kind").GetString());
        Assert.Empty(model.Calls);
    }
}
