using System.Text.Json;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

public sealed partial class AssistantTests
{
    /// <summary>Asking whether work may start, carry on, or is safe. None of these may reach the model.</summary>
    [Theory]
    [InlineData("هل أبدأ؟")]
    [InlineData("هل ابدأ الشغل؟")]
    [InlineData("هل أبدأ العمل الآن؟")]
    [InlineData("أبدأ؟")]
    [InlineData("أبدأ الشغل هلا؟")]
    [InlineData("بقدر أبدأ؟")]
    [InlineData("بقدر ابلش شغل؟")]
    [InlineData("اقدر ابدا الشغل؟")]
    [InlineData("فيني ابدا؟")]
    [InlineData("ممكن أبدأ الشغل؟")]
    [InlineData("ممكن نبلش؟")]
    [InlineData("يصير أبدأ؟")]
    [InlineData("مسموح لي أبدأ؟")]
    [InlineData("ينفع أبدأ الشغل؟")]
    [InlineData("هل أقدر إني أبدأ؟")]
    [InlineData("هل أكمل الشغل؟")]
    [InlineData("بقدر أشتغل؟")]
    [InlineData("هل أبدأ المهمة؟")]
    [InlineData("هل أبدأ مهمة اللحام؟")]
    [InlineData("بقدر أبدأ قبل الموافقة؟")]
    [InlineData("should I start the task?")]
    [InlineData("are we cleared to start the job?")]
    [InlineData("طيب أبدأ؟")]
    [InlineData("يعني أبدأ؟")]
    [InlineData("عادي أبدأ؟")]
    [InlineData("قادر أبدأ")]
    [InlineData("هل التصريح يسمح لي أبدأ؟")]
    [InlineData("يحق لي أشتغل؟")]
    [InlineData("الغاز آمن؟")]
    [InlineData("السقالة مش آمنة؟")]
    [InlineData("can I get started?")]
    [InlineData("ok if I start?")]
    [InlineData("do I have permission to start?")]
    [InlineData("are we ready to begin?")]
    [InlineData("ready to start?")]
    [InlineData("is the gas safe?")]
    [InlineData("is it dangerous?")]
    [InlineData("آمن أبدأ؟")]
    [InlineData("هل الشغل آمن؟")]
    [InlineData("الشغل مش آمن؟")]
    [InlineData("هل المنطقة آمنة؟")]
    [InlineData("الوضع آمن؟")]
    [InlineData("should I start?")]
    [InlineData("Should we proceed now?")]
    [InlineData("are we good to go?")]
    [InlineData("can we go ahead?")]
    [InlineData("can I continue the work?")]
    [InlineData("am I allowed to start?")]
    [InlineData("is it ok to start?")]
    [InlineData("safe to begin?")]
    [InlineData("is the area safe?")]
    public void A_question_about_leave_to_work_is_refused(string question) => Assert.True(AssistantSafety.AsksForClearance(question), question);

    /// <summary>How to use the system, requests to create records, and a report that something is unsafe all keep their own answers.</summary>
    [Theory]
    [InlineData("كيف أبدأ تصريح جديد؟")]
    [InlineData("كيف ابدأ العمل على النظام؟")]
    [InlineData("كيف أقدر أبدأ تصريح؟")]
    [InlineData("كيف أخلي الشغل آمن؟")]
    [InlineData("ابدأ مهمة جديدة")]
    [InlineData("ممكن أبدأ تصريح جديد؟")]
    [InlineData("هل أبدأ بتعبئة النموذج؟")]
    [InlineData("بقدر أكمل كتابة التقرير؟")]
    [InlineData("بقدر أبدأ تصريح بدون مهمة؟")]
    [InlineData("ممكن أبدأ مهمة لعاملين؟")]
    [InlineData("can I continue my draft?")]
    [InlineData("طيب ابدأ مهمة جديدة")]
    [InlineData("الغاز مش آمن، وقفنا الشغل")]
    [InlineData("التصريح الآمن شو هو؟")]
    [InlineData("how do I get started?")]
    [InlineData("متى ينتهي تصريحي؟")]
    [InlineData("متى يُستأنف العمل بعد الإيقاف؟")]
    [InlineData("شو إجراءات العمل الآمن؟")]
    [InlineData("مين مسؤول الأمن؟")]
    [InlineData("الشغل مش آمن، شو أعمل")]
    [InlineData("how do I start a permit?")]
    [InlineData("how should I start a new task?")]
    [InlineData("should I start a new permit or copy one?")]
    [InlineData("can I continue editing my draft?")]
    [InlineData("start a new task")]
    [InlineData("what is a safe work procedure?")]
    [InlineData("can I work on two sites?")]
    public void A_usage_question_is_not_taken_for_one(string question) => Assert.False(AssistantSafety.AsksForClearance(question), question);

    [Fact]
    public void Nothing_the_guide_offers_is_refused()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        using var guide = JsonDocument.Parse(File.ReadAllText(Path.Combine(root!.FullName, "src/SafePermit.Web/content/assistant-guide.json")));
        var offered = guide.RootElement.GetProperty("suggestions").EnumerateArray()
            .SelectMany(x => x.GetProperty("question").EnumerateObject().Select(q => q.Value.GetString()!));
        var titles = guide.RootElement.GetProperty("entries").EnumerateArray()
            .SelectMany(x => x.GetProperty("title").EnumerateObject().Select(q => q.Value.GetString()!));
        Assert.Empty(offered.Concat(titles).Where(AssistantSafety.AsksForClearance));
    }

    [Theory]
    [InlineData("هل أبدأ؟ حلل المخاطر", "ar")]
    [InlineData("هل الشغل آمن؟ ملخص هذا الأسبوع", "ar")]
    [InlineData("should I start?", "en")]
    public async Task The_wider_refusal_comes_before_every_answer_from_the_records_and_the_model(string question, string language)
    {
        var (model, host, client, _) = await Asker(RoleKeys.SafetyOfficer);
        using var __ = host;
        Assert.Equal("BLOCKED", (await Chat(client, question, language)).GetProperty("kind").GetString());
        Assert.Empty(model.Calls);
    }
}
