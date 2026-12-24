using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>"What's new?": which questions ask for it, what it tells and what it keeps from an account that may not read it.</summary>
public sealed partial class AssistantTests
{
    private static readonly string[] NewsPhrases =
    [
        "اعطيني اخر الاخبار", "أعطيني آخر الأخبار", "آخر الأخبار", "اعطيني اخر التحديثات", "آخر التحديثات", "اعطيني آخر الأخبار أو التحديثات", "جيبلي كل اشي جديد صار",
        "شو الجديد؟", "شو في جديد؟", "ما الجديد؟", "في جديد؟", "هل من جديد؟", "شو صار؟", "شو صار اليوم؟", "شو فاتني؟", "يا سيف شو الأخبار؟", "سيف، اعطيني اخر الاخبار",
        "latest news", "give me the latest updates", "What's new?", "what is new today", "any updates?", "anything new?", "what happened today?", "what did I miss?", "Saif, any news?",
    ];

    public static TheoryData<string> NewsQuestions => new(NewsPhrases);

    [Theory]
    [MemberData(nameof(NewsQuestions))]
    public void A_request_for_the_news_is_recognised(string question) => Assert.True(AssistantNews.Asks(AssistantPersona.WithoutName(question)), question);

    [Theory]
    [InlineData("أضف موقعًا جديدًا")]
    [InlineData("اعمل مهمة جديدة")]
    [InlineData("جهّز تصريح جديد")]
    [InlineData("كيف أعمل تصريح جديد؟")]
    [InlineData("بدي تصريح جديد")]
    [InlineData("شو صار بتصريحي؟")]
    [InlineData("شو التصاريح الموقوفة؟")]
    [InlineData("هل العمل آمن اليوم؟")]
    [InlineData("آخر الأخبار، هل أبدأ العمل؟")]
    [InlineData("كيف أحدّث بياناتي؟")]
    [InlineData("آخر أخبار الطقس")]
    [InlineData("افتح الإشعارات")]
    [InlineData("Create a new task")]
    [InlineData("new permit")]
    [InlineData("how do I update my profile?")]
    [InlineData("what happened to my permit PTW-123456?")]
    [InlineData("any news, is it safe to start?")]
    public void Other_questions_are_not_the_news(string question) => Assert.False(AssistantNews.Asks(question), question);

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Admin)]
    public async Task Every_news_phrasing_reaches_the_news_through_the_chat(string role)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        var wrong = new List<string>();
        foreach (var question in NewsPhrases)
        {
            var answer = await Chat(client, question);
            if (answer.GetProperty("kind").GetString() != "OK" || model.Calls.Count > 0 || !answer.GetProperty("answer").GetString()!.Contains(AssistantNews.Marker("ar")))
                wrong.Add(question + " => " + answer.GetRawText());
            model.Calls.Clear();
        }
        Assert.Empty(wrong);
    }

    [Fact]
    public async Task This_weeks_events_stay_with_the_weekly_summary()
    {
        var (_, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        Assert.Contains(AssistantSummary.Marker("ar"), (await Chat(client, "شو صار هالأسبوع؟")).GetProperty("answer").GetString()!);
    }

    [Fact]
    public async Task The_news_tells_the_last_day_newest_first_and_only_what_the_account_may_see()
    {
        var (_, host, client, me) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, other) = await Person(host, RoleKeys.Worker);
        var stopped = await Dated(me, "STOPPED", createdDaysAgo: 9, p => p.ActualStartAt = Ago(8));
        var returned = await Dated(me, "RETURNED_FOR_CORRECTION", createdDaysAgo: 3);
        var older = await Dated(me, "CLOSED", createdDaysAgo: 5, p => p.ClosedAt = Ago(2));
        var theirs = await Dated(other, "DRAFT", createdDaysAgo: 0, p => p.Title = "عنوان خاص");
        await Decided(returned.Id, me, "Supervisor", 1, "RETURNED", "سبب الإرجاع");
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.PermitSuspensions.Add(new PermitSuspension { PermitId = stopped.Id, PreviousStatus = "ACTIVE", Reason = "سبب الإيقاف", SuspendedAt = DateTime.UtcNow.AddHours(-3), SuspendedById = me });
            await db.SaveChangesAsync();
        }

        var answer = await Chat(client, "اعطيني اخر الاخبار");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Contains("24 ساعة", text);
        Assert.Contains("• إيقاف عمل: 1\n• إرجاع للتصحيح: 1", text);
        Assert.DoesNotContain("إغلاق", text);
        Assert.Equal([returned.Number, stopped.Number], Numbers(answer));
        Assert.Equal("إيقاف عمل", Text(Assert.Single(Events(RecordsOf(answer)[1])), "label"));
        foreach (var hidden in new[] { theirs.Number, "عنوان خاص", older.Number, "سبب الإيقاف", "سبب الإرجاع" })
            Assert.DoesNotContain(hidden, answer.GetRawText());

        var week = await Chat(client, "آخر الأخبار خلال 7 أيام");
        Assert.Contains(older.Number, Numbers(week));
        Assert.DoesNotContain(theirs.Number, week.GetRawText());

        var english = (await Chat(client, "what's new?", "en")).GetProperty("answer").GetString()!;
        Assert.Contains("• Work stopped: 1\n• Returned for correction: 1", english);
    }

    [Fact]
    public async Task A_quiet_day_falls_back_to_the_week_and_says_so()
    {
        var (_, host, client, me) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var closed = await Dated(me, "CLOSED", createdDaysAgo: 9, p => p.ClosedAt = Ago(3));
        var answer = await Chat(client, "شو الجديد؟");
        Assert.Contains("لا جديد في آخر 24 ساعة", answer.GetProperty("answer").GetString()!);
        Assert.Equal([closed.Number], Numbers(answer));
    }

    [Fact]
    public async Task No_news_is_said_as_nothing_recorded_and_never_as_all_clear()
    {
        var (_, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var answer = await Chat(client, "شو الجديد؟");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Contains("لم يُسجَّل جديد", text);
        Assert.DoesNotContain("آمن", text);
        Assert.Empty(RecordsOf(answer));
    }

    [Fact]
    public async Task A_safety_officer_hears_of_incidents_at_the_own_site_only_and_a_worker_of_none()
    {
        var model = new FakeOllama(_ => "no");
        using var host = Enabled(model);
        var (workerClient, requester) = await Person(host, RoleKeys.Worker);
        var here = await Watched(requester, null, "ACTIVE", TimeSpan.FromDays(2));
        var elsewhere = await Watched(requester, null, "ACTIVE", TimeSpan.FromDays(2));
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            foreach (var (site, title) in new[] { (here.SiteId, "سقوط أداة هنا"), (elsewhere.SiteId, "سقوط أداة هناك") })
                db.Incidents.Add(new Incident
                {
                    OrganizationId = (await db.Sites.AsNoTracking().SingleAsync(s => s.Id == site)).OrganizationId, SiteId = site, Title = title, Description = "وصف لا يُعرض",
                    IncidentType = "NEAR_MISS", Severity = "LOW", ReportedById = requester, OccurredAt = DateTime.UtcNow, InvestigationStatus = "OPEN",
                });
            await db.SaveChangesAsync();
        }
        var officer = await app.CreateUserAsync($"site-{Guid.NewGuid():N}@example.test");
        await app.GrantSiteRoleAsync(officer, RoleKeys.SafetyOfficer, here.SiteId);
        var client = NewClient(host);
        Assert.True((await client.LoginAsync(officer.Email!)).IsSuccessStatusCode);

        var answer = await Chat(client, "آخر الأخبار");
        Assert.Contains("• حادث أو شبه حادث: 1", answer.GetProperty("answer").GetString()!);
        Assert.Contains("سقوط أداة هنا", answer.GetRawText());
        Assert.DoesNotContain("سقوط أداة هناك", answer.GetRawText());
        Assert.DoesNotContain("وصف لا يُعرض", answer.GetRawText());
        Assert.DoesNotContain(elsewhere.Number, answer.GetRawText());
        Assert.DoesNotContain("سقوط أداة", (await Chat(workerClient, "آخر الأخبار")).GetRawText());
    }

    [Theory]
    [InlineData(RoleKeys.Admin, true)]
    [InlineData(RoleKeys.SafetyOfficer, false)]
    [InlineData(RoleKeys.Supervisor, false)]
    [InlineData(RoleKeys.Worker, false)]
    public async Task Only_an_administrator_hears_of_unread_messages_and_never_what_they_say(string role, bool told)
    {
        var (_, host, client, me) = await Asker(role);
        using var __ = host;
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.ContactMessages.Add(new ContactMessage { Name = "مرسل سري", Email = "sender@example.test", Topic = "موضوع سري", Message = "نص سري", CreatedAt = DateTime.UtcNow });
            await db.SaveChangesAsync();
        }
        var answer = await Chat(client, "آخر الأخبار");
        Assert.Equal(told, answer.GetProperty("answer").GetString()!.Contains("رسالة غير مقروءة"));
        Assert.DoesNotContain("سري", answer.GetRawText());
        Assert.NotEmpty(me);
    }

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Supervisor)]
    public async Task A_released_task_is_news_to_its_worker_and_its_supervisor(string role)
    {
        var (_, host, client, me) = await Asker(role);
        using var __ = host;
        var (_, someone) = await Person(host, role == RoleKeys.Worker ? RoleKeys.Supervisor : RoleKeys.Worker);
        var id = await Task_(role == RoleKeys.Worker ? me : someone, role == RoleKeys.Worker ? someone : me, "مهمة اليوم");
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            (await db.Tasks.SingleAsync(t => t.Id == id)).ReleasedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }
        var answer = await Chat(client, "آخر الأخبار");
        Assert.Contains("• تحرير مهمة للعمال: 1", answer.GetProperty("answer").GetString()!);
        Assert.Equal("مهمة اليوم", Assert.Single(RecordsOf(answer), c => c.GetProperty("kind").GetString() == "task").GetProperty("title").GetString());
    }

    [Fact]
    public async Task The_platform_owner_is_told_company_news_is_not_theirs()
    {
        var (model, host, client, _) = await Asker(RoleKeys.PlatformOwner);
        using var __ = host;
        var answer = await Chat(client, "آخر الأخبار");
        Assert.Contains("ليست من صلاحيات حسابك", answer.GetProperty("answer").GetString()!);
        Assert.Empty(RecordsOf(answer));
        Assert.Empty(model.Calls);
    }
}
