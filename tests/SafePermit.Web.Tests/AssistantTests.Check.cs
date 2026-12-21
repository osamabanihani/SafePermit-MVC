using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>The permit check: which questions ask for it. What it finds is tested on real permits in tests/server/ui-assistant-check.test.cjs.</summary>
public sealed partial class AssistantTests
{
    private static readonly string[] CheckPhrases =
    [
        "افحص التصريح PTW-123456", "افحص PTW-123456", "دقق التصريح PTW-123456", "تأكد من التصريح PTW-123456", "تحقق من تصريحي",
        "بدي أفحص تصريحي", "ممكن تفحص تصريحي؟", "راجع تصريحي قبل الإرسال", "هل التصريح PTW-123456 كامل؟", "هل تصريحي صحيح؟",
        "افحص هذا التصريح", "افحص التصاريح اللي بتنتظرني", "التحقق من التصاريح",
        "check permit PTW-123456", "check my permit", "verify permit PTW-123456", "inspect the permits waiting for me", "is my permit complete?", "check this permit",
    ];

    public static TheoryData<string> CheckQuestions => new(CheckPhrases);

    [Theory]
    [MemberData(nameof(CheckQuestions))]
    public void A_request_to_check_a_permit_is_recognised(string question) => Assert.True(AssistantCheck.Asks(question), question);

    [Theory]
    [InlineData("كيف أفحص التصريح؟")]
    [InlineData("وين فحوص التفعيل؟")]
    [InlineData("مين فحص التصريح PTW-123456؟")]
    [InlineData("شو معنى فحص ما قبل البدء للتصريح؟")]
    [InlineData("سجل فحص الغاز للتصريح PTW-123456")]
    [InlineData("How do I check a permit with the QR code?")]
    [InlineData("where do I check my permit status?")]
    [InlineData("check the gas test record")]
    [InlineData("وين وصل تصريحي؟")]
    [InlineData("جهّز تصريحي")]
    [InlineData("هل العمل آمن؟")]
    [InlineData("شو التصاريح الموقوفة؟")]
    [InlineData("مين وافق على التصريح PTW-123456؟")]
    public void Other_questions_are_not_a_check(string question) => Assert.False(AssistantCheck.Asks(question), question);

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Admin)]
    public async Task Every_check_phrasing_reaches_the_check_through_the_chat(string role)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        var wrong = new List<string>();
        foreach (var question in CheckPhrases)
        {
            var answer = await Chat(client, question);
            // Nothing of this account's matches an invented number or an empty list: the check says so, and nothing else runs.
            if (answer.GetProperty("kind").GetString() != "OK" || Cards(answer).Count > 0 || model.Calls.Count > 0
                || !answer.GetProperty("answer").GetString()!.Contains(AssistantCheck.Marker("ar")))
                wrong.Add(question + " => " + answer.GetRawText());
            model.Calls.Clear();
        }
        Assert.Empty(wrong);
    }

    [Fact]
    public async Task A_check_never_opens_another_accounts_permit_by_number_or_id()
    {
        var (model, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, other) = await Person(host, RoleKeys.Worker);
        var theirs = await Watched(other, null, "DRAFT", TimeSpan.FromHours(5), "عنوان خاص");
        var byNumber = await Chat(client, "افحص التصريح " + theirs.Number);
        var byId = await Json(await client.PostJsonAsync("/api/assistant/chat", new { question = "افحص هذا التصريح", language = "ar", permitId = theirs.Id }));
        foreach (var answer in new[] { byNumber, byId })
        {
            Assert.Empty(RecordsOf(answer));
            Assert.DoesNotContain("عنوان خاص", answer.GetRawText());
        }
        Assert.Empty(model.Calls);
    }

    [Fact]
    public async Task A_worker_is_told_of_an_overlap_without_being_told_whose_permit_it_is()
    {
        var (_, host, client, mine) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var (_, other) = await Person(host, RoleKeys.Worker);
        var (siteId, areaId, typeId) = await app.CreateScopeAsync();
        var ids = Random.Shared.Next(100000, 999999);
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var organizationId = (await db.Sites.AsNoTracking().SingleAsync(x => x.Id == siteId)).OrganizationId;
            foreach (var (requester, number) in new[] { (mine, "MN-" + ids), (other, "OT-" + ids) })
                db.Permits.Add(new SafePermit.Data.Entities.Permit
                {
                    OrganizationId = organizationId, SiteId = siteId, WorkAreaId = areaId, PermitTypeId = typeId, PermitNumber = number,
                    Title = "عمل", Description = "", Status = "DRAFT", RequestedById = requester,
                    PlannedStartAt = DateTime.UtcNow.AddHours(-1), PlannedEndAt = DateTime.UtcNow.AddHours(3),
                });
            // Only a job already sent for review counts as work in the area.
            await db.SaveChangesAsync();
            await db.Permits.Where(p => p.PermitNumber == "OT-" + ids).ExecuteUpdateAsync(x => x.SetProperty(p => p.Status, "PENDING_SUPERVISOR_REVIEW"));
        }
        var text = (await Chat(client, "افحص التصريح MN-" + ids)).GetRawText();
        var decoded = System.Text.RegularExpressions.Regex.Unescape(text);
        Assert.Contains("يتعارض", decoded);
        Assert.DoesNotContain("OT-" + ids, decoded);
    }

    /// <summary>The check is asked before everything else, so it must not take over a question the panel itself offers.</summary>
    [Fact]
    public void No_question_the_guide_offers_is_taken_for_a_check()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        using var guide = System.Text.Json.JsonDocument.Parse(File.ReadAllText(Path.Combine(root!.FullName, "src/SafePermit.Web/content/assistant-guide.json")));
        var questions = guide.RootElement.GetProperty("suggestions").EnumerateArray()
            .SelectMany(x => x.GetProperty("question").EnumerateObject().Select(q => q.Value.GetString()!)).ToList();
        var titles = guide.RootElement.GetProperty("entries").EnumerateArray()
            .SelectMany(x => x.GetProperty("title").EnumerateObject().Select(q => q.Value.GetString()!));
        Assert.NotEmpty(questions);
        Assert.Empty(questions.Concat(titles).Where(AssistantCheck.Asks));
    }
}
