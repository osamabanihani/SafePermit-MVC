using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>The weekly summary: which questions ask for it, and what it counts from the records.</summary>
public sealed partial class AssistantTests
{
    private static readonly string[] SummaryPhrases =
    [
        "ملخص الأسبوع", "ملخص هذا الأسبوع", "اعطيني ملخص", "بدي ملخص هالأسبوع", "موجز الأسبوع", "ملخص تصاريحي", "اعملي ملخص الأسبوع",
        "طلعلي ملخص", "شو صار هالأسبوع؟", "ماذا حدث هذا الأسبوع؟", "اعطيني التقرير الأسبوعي", "التقرير الاسبوعي", "بدي تقرير أسبوعي",
        "weekly summary", "This week's summary", "give me a summary of this week", "what happened this week?", "weekly report", "my weekly digest",
    ];

    public static TheoryData<string> SummaryQuestions => new(SummaryPhrases);

    [Theory]
    [MemberData(nameof(SummaryQuestions))]
    public void A_request_for_the_summary_is_recognised(string question) => Assert.True(AssistantSummary.Asks(question), question);

    [Theory]
    [InlineData("نزّل تقرير التصاريح هذا الأسبوع")]
    [InlineData("نزّل التقرير الأسبوعي")]
    [InlineData("حمّل الملخص")]
    [InlineData("download the weekly report")]
    [InlineData("تقرير التصاريح الأسبوعي")]
    [InlineData("بدي تقرير الأسبوع الماضي")]
    [InlineData("weekly permits report")]
    [InlineData("ملخص التصريح PTW-123456")]
    [InlineData("اعطيني ملخص هذا التصريح")]
    [InlineData("ملخص الإنجاز")]
    [InlineData("كيف أكتب ملخص العمل؟")]
    [InlineData("ملخص، هل العمل آمن؟")]
    [InlineData("شو صار بتصريحي؟")]
    [InlineData("شو التصاريح الموقوفة؟")]
    [InlineData("وين وصل تصريحي؟")]
    [InlineData("completion summary")]
    [InlineData("how do I write a summary?")]
    public void Other_questions_are_not_a_summary(string question) => Assert.False(AssistantSummary.Asks(question), question);

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Admin)]
    public async Task Every_summary_phrasing_reaches_the_summary_through_the_chat(string role)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        var wrong = new List<string>();
        foreach (var question in SummaryPhrases)
        {
            var answer = await Chat(client, question);
            if (answer.GetProperty("kind").GetString() != "OK" || Cards(answer).Count > 0 || Downloads(answer).Count > 0 || model.Calls.Count > 0
                || !answer.GetProperty("answer").GetString()!.Contains(AssistantSummary.Marker("ar")))
                wrong.Add(question + " => " + answer.GetRawText());
            model.Calls.Clear();
        }
        Assert.Empty(wrong);
    }

    [Theory]
    [InlineData("نزّل تقرير التصاريح هذا الأسبوع")]
    [InlineData("نزّل التقرير الأسبوعي")]
    [InlineData("بدي تقرير الأسبوع الماضي")]
    public async Task A_report_to_download_stays_a_download(string question)
    {
        var (_, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        Assert.NotEmpty(Downloads(await Chat(client, question)));
    }

    [Fact]
    public async Task The_summary_counts_the_last_seven_days_of_what_the_account_may_see()
    {
        var (_, host, client, me) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, other) = await Person(host, RoleKeys.Worker);
        var done = await Dated(me, "CLOSED", createdDaysAgo: 6, p => { p.SubmittedAt = Ago(6); p.ApprovedAt = Ago(5); p.ActualStartAt = Ago(5); p.ClosedAt = Ago(1); });
        var old = await Dated(me, "CLOSED", createdDaysAgo: 8, p => { p.SubmittedAt = Ago(8); p.ClosedAt = Ago(8); });
        var late = await Dated(me, "DRAFT", createdDaysAgo: 1, p => p.PlannedStartAt = Ago(2));
        var stopped = await Dated(me, "STOPPED", createdDaysAgo: 9, p => p.ActualStartAt = Ago(8));
        var returned = await Dated(me, "RETURNED_FOR_CORRECTION", createdDaysAgo: 2);
        await Dated(me, "EXPIRED", createdDaysAgo: 9, p => p.ExpiredAt = Ago(2));
        var theirs = await Dated(other, "DRAFT", createdDaysAgo: 1, p => { p.PlannedStartAt = Ago(2); p.Title = "عنوان خاص"; });
        await Decided(returned.Id, me, "Supervisor", 1, "RETURNED", "ناقص");
        await Decided(theirs.Id, other, "Supervisor", 1, "RETURNED", "ناقص");
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            db.PermitSuspensions.Add(new PermitSuspension { PermitId = stopped.Id, PreviousStatus = "ACTIVE", Reason = "سبب الإيقاف", SuspendedAt = Ago(1), SuspendedById = me });
            db.PermitSuspensions.Add(new PermitSuspension { PermitId = theirs.Id, PreviousStatus = "ACTIVE", Reason = "x", SuspendedAt = Ago(1), SuspendedById = other });
            await db.SaveChangesAsync();
        }

        var answer = await Chat(client, "ملخص الأسبوع");
        var text = answer.GetProperty("answer").GetString()!;
        foreach (var line in new[]
        {
            "• أُنشئت: 3", "• أُرسلت: 1", "• اعتُمدت: 1", "• فُعّلت: 1", "• أُغلقت: 1", "• انتهى وقتها: 1", "• أُعيدت للتصحيح: 1", "• أُوقفت: 1",
            "• مضى موعد بدئها ولم تُفعَّل: 1", "• موقوفة الآن: 1", "• تصاريح تنتظرك: 2",
        })
            Assert.Contains(line + "\n", text + "\n");
        Assert.DoesNotContain("رُفضت", text);
        Assert.Contains(DateTime.UtcNow.AddDays(-7).ToString("yyyy-MM-dd", System.Globalization.CultureInfo.InvariantCulture), text.Replace("\u2060", ""));

        var cards = RecordsOf(answer).ToDictionary(c => c.GetProperty("number").GetString()!);
        Assert.Equal(new[] { late.Number, returned.Number, stopped.Number }.Order(), cards.Keys.Order());
        string Labels(string number) => string.Join("|", Events(cards[number]).Select(e => Text(e, "label")));
        Assert.Equal("ينتظرك|مضى موعد البدء", Labels(late.Number));
        Assert.Equal("ينتظرك", Labels(returned.Number));
        Assert.Equal("موقوف", Labels(stopped.Number));
        // Who and why are not the summary's to repeat.
        Assert.DoesNotContain("سبب الإيقاف", answer.GetRawText());
        Assert.DoesNotContain("عنوان خاص", answer.GetRawText());
        Assert.DoesNotContain(theirs.Number, answer.GetRawText());
        Assert.DoesNotContain(old.Number, answer.GetRawText());
        Assert.DoesNotContain(done.Number, answer.GetRawText());

        var english = (await Chat(client, "weekly summary", "en")).GetProperty("answer").GetString()!;
        Assert.Contains(AssistantSummary.Marker("en"), english);
        Assert.Contains("• Created: 3", english);
    }

    [Theory]
    [InlineData(RoleKeys.Supervisor, "RECOMMENDED")]
    [InlineData(RoleKeys.Worker, "RELEASED")]
    public async Task A_task_that_waits_for_the_account_is_counted(string role, string stage)
    {
        var (_, host, client, me) = await Asker(role);
        using var __ = host;
        var (_, someone) = await Person(host, role == RoleKeys.Worker ? RoleKeys.Supervisor : RoleKeys.Worker);
        await Task_(role == RoleKeys.Worker ? me : someone, role == RoleKeys.Worker ? someone : me, "مهمة الأسبوع", stage);
        var answer = await Chat(client, "ملخص الأسبوع");
        Assert.Contains("• مهام تنتظرك: 1", answer.GetProperty("answer").GetString()!);
        var card = Assert.Single(RecordsOf(answer), c => c.GetProperty("kind").GetString() == "task");
        Assert.Equal("مهمة الأسبوع", card.GetProperty("title").GetString());
        Assert.Equal("ينتظرك", Text(Assert.Single(Events(card)), "label"));
    }

    [Fact]
    public async Task A_site_grant_counts_its_own_site_only()
    {
        var model = new FakeOllama(_ => "no");
        using var host = Enabled(model);
        var (_, requester) = await Person(host, RoleKeys.Worker);
        var here = await Watched(requester, null, "PENDING_SAFETY_REVIEW", TimeSpan.FromDays(2));
        var elsewhere = await Watched(requester, null, "PENDING_SAFETY_REVIEW", TimeSpan.FromDays(2));
        var user = await app.CreateUserAsync($"site-{Guid.NewGuid():N}@example.test");
        await app.GrantSiteRoleAsync(user, RoleKeys.SafetyOfficer, here.SiteId);
        var client = NewClient(host);
        Assert.True((await client.LoginAsync(user.Email!)).IsSuccessStatusCode);
        var answer = await Chat(client, "ملخص الأسبوع");
        Assert.Contains("• أُنشئت: 1\n", answer.GetProperty("answer").GetString()! + "\n");
        Assert.Equal([here.Number], Numbers(answer));
        Assert.DoesNotContain(elsewhere.Number, answer.GetRawText());
    }

    [Fact]
    public async Task An_empty_week_is_said_as_nothing_recorded_and_never_as_all_clear()
    {
        var (_, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var answer = await Chat(client, "ملخص الأسبوع");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Contains("لم يُسجَّل", text);
        Assert.DoesNotContain("آمن", text);
        Assert.DoesNotContain("بخير", text);
        Assert.Empty(RecordsOf(answer));
    }

    [Fact]
    public async Task An_account_that_reads_no_company_permits_is_told_so()
    {
        var (model, host, client, _) = await Asker(RoleKeys.PlatformOwner);
        using var __ = host;
        var answer = await Chat(client, "ملخص الأسبوع");
        Assert.Contains("ليست من صلاحيات حسابك", answer.GetProperty("answer").GetString()!);
        Assert.Empty(RecordsOf(answer));
        Assert.Empty(model.Calls);
    }

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Supervisor)]
    [InlineData(RoleKeys.SafetyOfficer)]
    [InlineData(RoleKeys.Admin)]
    public async Task The_panel_offers_the_summary_without_moving_its_first_question(string role)
    {
        var (_, host, client, _) = await Asker(role);
        using var __ = host;
        var status = await Json(await client.GetAsync("/api/assistant/status?language=ar"));
        var offered = status.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()!).ToList();
        Assert.Equal(5, offered.Count);
        Assert.Contains("ملخص هذا الأسبوع", offered);
        Assert.NotEqual("ملخص هذا الأسبوع", offered[0]);
    }

    /// <summary>The summary is asked before everything else, so it must not take over a question the panel offers for something else.</summary>
    [Fact]
    public void No_other_question_the_guide_offers_is_taken_for_the_summary()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        using var guide = JsonDocument.Parse(File.ReadAllText(Path.Combine(root!.FullName, "src/SafePermit.Web/content/assistant-guide.json")));
        var offered = guide.RootElement.GetProperty("suggestions").EnumerateArray()
            .SelectMany(x => x.GetProperty("question").EnumerateObject().Select(q => q.Value.GetString()!));
        var titles = guide.RootElement.GetProperty("entries").EnumerateArray()
            .SelectMany(x => x.GetProperty("title").EnumerateObject().Select(q => q.Value.GetString()!));
        Assert.Equal(new[] { "This week's summary", "ملخص هذا الأسبوع" }.Order(), offered.Concat(titles).Where(AssistantSummary.Asks).Order());
    }

    private static DateTime Ago(int days) => DateTime.UtcNow.AddDays(-days);

    /// <summary>A permit of one's own with its dates set as asked; by default it starts tomorrow.</summary>
    private async Task<(string Number, string Id)> Dated(string requesterId, string status, int createdDaysAgo, Action<Permit>? set = null)
    {
        var (number, id, _) = await Watched(requesterId, null, status, TimeSpan.FromDays(2));
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var permit = await db.Permits.SingleAsync(p => p.Id == id);
        permit.CreatedAt = Ago(createdDaysAgo);
        permit.PlannedStartAt = DateTime.UtcNow.AddDays(1);
        set?.Invoke(permit);
        await db.SaveChangesAsync();
        return (number, id);
    }
}
