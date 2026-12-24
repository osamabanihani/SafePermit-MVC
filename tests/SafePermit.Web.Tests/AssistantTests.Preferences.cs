using System.Text.Json;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>"Switch the language", "dark mode" and the everyday ways of asking for a page.</summary>
public sealed partial class AssistantTests
{
    [Theory]
    [InlineData("حول اللغة", "toggle", null)]
    [InlineData("غيّر اللغة", "toggle", null)]
    [InlineData("بدّل لغة الموقع لو سمحت", "toggle", null)]
    [InlineData("حوّل اللغة للإنجليزي", "en", null)]
    [InlineData("حول اللغة إلى الإنجليزية", "en", null)]
    [InlineData("خلي الموقع عربي", "ar", null)]
    [InlineData("رجّع اللغة عربي", "ar", null)]
    [InlineData("حول من العربي للإنجليزي", "en", null)]
    [InlineData("اللغة العربية", "ar", null)]
    [InlineData("switch to Arabic", "ar", null)]
    [InlineData("change the language to English", "en", null)]
    [InlineData("Change the language, please.", "toggle", null)]
    [InlineData("switch from English to Arabic", "ar", null)]
    [InlineData("غير الثيم", null, "toggle")]
    [InlineData("غير اللثيم", null, "toggle")]
    [InlineData("بدّل المظهر", null, "toggle")]
    [InlineData("change theme", null, "toggle")]
    [InlineData("حول الثيم للداكن", null, "dark")]
    [InlineData("شغّل الوضع الليلي", null, "dark")]
    [InlineData("الوضع الداكن", null, "dark")]
    [InlineData("بدي الثيم الغامق", null, "dark")]
    [InlineData("dark mode", null, "dark")]
    [InlineData("turn on dark mode", null, "dark")]
    [InlineData("make it dark", null, "dark")]
    [InlineData("طفي الوضع الليلي", null, "light")]
    [InlineData("وقف الوضع الليلي", null, "light")]
    [InlineData("turn off dark mode", null, "light")]
    [InlineData("خلي الثيم فاتح", null, "light")]
    [InlineData("switch to the light theme", null, "light")]
    [InlineData("حول اللغة للإنجليزي والثيم للداكن", "en", "dark")]
    public void A_change_of_language_or_theme_is_understood(string question, string? language, string? theme) =>
        Assert.Equal(new AssistantPreferences.Change(language, theme), AssistantPreferences.Asked(question));

    [Theory]
    [InlineData("كيف أغيّر اللغة؟")]
    [InlineData("How do I change the language?")]
    [InlineData("لا تغير اللغة")]
    [InlineData("هل الوضع آمن؟")]
    [InlineData("فعل الوضع")]
    [InlineData("غير القفل")]
    [InlineData("شو الوضع؟")]
    [InlineData("وقف العمل")]
    [InlineData("أوقف")]
    [InlineData("فعّل التصريح")]
    [InlineData("شغل المضخة")]
    [InlineData("غير كلمة المرور")]
    [InlineData("night shift")]
    [InlineData("work at night")]
    [InlineData("English")]
    [InlineData("اللغة")]
    [InlineData("الثيم")]
    [InlineData("اكتب التقرير بالإنجليزي")]
    [InlineData("افتح الإعدادات")]
    [InlineData("change the permit")]
    [InlineData("أضف موقعًا جديدًا")]
    [InlineData("رجع التصريح")]
    public void Other_words_change_nothing(string question) => Assert.Null(AssistantPreferences.Asked(question));

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Admin)]
    [InlineData(RoleKeys.PlatformOwner)]
    public async Task The_change_is_answered_in_the_new_language_without_the_model(string role)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        async Task<(string Text, string Fields)> Asked(string question, string language)
        {
            var answer = await Chat(client, question, language);
            var action = Assert.Single(answer.GetProperty("actions").EnumerateArray());
            Assert.Equal("setting", action.GetProperty("kind").GetString());
            return (answer.GetProperty("answer").GetString()!, string.Join(",", action.GetProperty("fields").EnumerateArray().Select(f => f.GetProperty("name").GetString() + "=" + f.GetProperty("value").GetString())));
        }

        var english = await Asked("سيف حول اللغة", "ar");
        Assert.StartsWith("The site is now in English.", english.Text);
        Assert.Equal("language=en", english.Fields);
        Assert.Equal(("صار الموقع بالعربية.", "language=ar"), await Asked("change the language", "en"));
        Assert.Equal(("شغّلت المظهر الداكن.", "theme=dark"), await Asked("شغل الوضع الليلي", "ar"));
        Assert.Equal(("I changed the theme.", "theme=toggle"), await Asked("Saif, change the theme", "en"));
        Assert.Empty(model.Calls);
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "بدي تفتحلي صفحة الإشعارات", "/worker/notifications/")]
    [InlineData(RoleKeys.Worker, "ودني على مهامي", "/worker/tasks/")]
    [InlineData(RoleKeys.Worker, "روحلي على المسودات", "/worker/permits/?status=draft")]
    [InlineData(RoleKeys.Worker, "صفحة الملف الشخصي", "/worker/profile/")]
    [InlineData(RoleKeys.Worker, "افتحلي الصفحة الرئيسية", "/worker/dashboard/")]
    [InlineData(RoleKeys.Supervisor, "ممكن تفتح لي المراجعات لو سمحت؟", "/supervisor/review-queue/")]
    [InlineData(RoleKeys.Supervisor, "افتح تقارير الإنجاز", "/supervisor/assignments/?view=reports")]
    [InlineData(RoleKeys.SafetyOfficer, "ورجيني صفحة الحوادث", "/safety/risk-command-center/#incidents")]
    [InlineData(RoleKeys.SafetyOfficer, "افتح المساعد الذكي", "/safety/assistant/")]
    [InlineData(RoleKeys.Admin, "can you open the settings page please", "/admin/settings/")]
    [InlineData(RoleKeys.Admin, "show me the users page", "/admin/users/")]
    [InlineData(RoleKeys.Admin, "بدي أروح على الإعدادات", "/admin/settings/")]
    [InlineData(RoleKeys.Admin, "افتح التصاريح الموقوفة", "/admin/active-permits/?status=stopped")]
    [InlineData(RoleKeys.Admin, "افتح الاشعارت", "/admin/notifications/")]        // a letter missing: still that page
    [InlineData(RoleKeys.PlatformOwner, "افتح صفحة الفواتير", "/platform-owner/invoices/")]
    [InlineData(RoleKeys.PlatformOwner, "open customers", "/platform-owner/companies/")]
    public async Task Everyday_words_open_the_page_at_once(string role, string question, string url)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        var action = Assert.Single((await Chat(client, question)).GetProperty("actions").EnumerateArray());
        Assert.Equal(("open", url), (action.GetProperty("kind").GetString(), action.GetProperty("url").GetString()));
        Assert.Empty(model.Calls);
    }

    // What people really say, asked through the whole chat: each is carried out, not explained.
    private static readonly (string Said, string Done)[] Orders =
    [
        ("غير السيم", "toggle"), ("غير الفيم", "toggle"),
        ("فعّل الوضع الليلي", "dark"),
        ("فعل الوضع الداكن", "dark"),
        ("الغي الوضع الليلي", "light"),
        ("حول اللغه للعربيه", "ar"),
        ("حولي اللغة", "en"),
        ("حوللي اللغة لإنجليزي", "en"),
        ("خلي اللغة إنجليزي", "en"),
        ("غيرلي اللغة", "en"),
        ("اقلب عربي", "ar"),
        ("اقلب انجليزي", "en"),
        ("بدي اللغة الانجليزية", "en"),
        ("بدي إنجليزي", "en"),
        ("بدي عربي", "ar"),
        ("غير لون الموقع", "toggle"),
        ("غير اللون", "toggle"),
        ("غير لون الثيم", "toggle"),
        ("خلي اللون غامق", "dark"),
        ("خلي الشاشة سوداء", "dark"),
        ("خلي الموقع اسود", "dark"),
        ("خلي الموقع ابيض", "light"),
        ("خلي الموقع داكن", "dark"),
        ("حول للوضع الليلي", "dark"),
        ("حول على الوضع الفاتح", "light"),
        ("رجع الوضع الفاتح", "light"),
        ("رجعه فاتح", "light"),
        ("حطه على الداكن", "dark"),
        ("بدي الوضع الليلي", "dark"),
        ("وضع ليلي", "dark"),
        ("الوضع المظلم", "dark"),
        ("الوضع المضيء", "light"),
        ("ارجع للغة العربية", "ar"),
        ("ارجع للعربي", "ar"),
        ("ترجم الموقع للإنجليزي", "en"),
        ("احكي عربي", "ar"),
        ("احكي معي انجليزي", "en"),
        ("يا سيف غير الثيم لو سمحت", "toggle"),
        ("ممكن تغير اللغة", "en"),
        ("ممكن تغيرلي الثيم للداكن", "dark"),
        ("هل ممكن تغير اللغة؟", "en"),
        ("بتقدر تغير اللغة؟", "en"),
        ("switch language", "ar"),
        ("switch the language", "ar"),
        ("arabic please", "ar"),
        ("speak arabic", "ar"),
        ("translate to arabic", "ar"),
        ("enable dark mode", "dark"),
        ("activate dark mode", "dark"),
        ("dark theme please", "dark"),
        ("light mode", "light"),
        ("change the color", "toggle"),
        ("change to dark", "dark"),
        ("ورجيني الإشعارات", "/admin/notifications/"),
        ("بدي أشوف التقارير", "/admin/reports/"),
        ("اعرض التقارير", "/admin/reports/"),
        ("الإعدادات", "/admin/settings/"),
        ("notifications", "/admin/notifications/"),
        ("show notifications", "/admin/notifications/"),
        ("ارجع للرئيسية", "/admin/dashboard/"),
        ("go home", "/admin/dashboard/"),
        ("روح لصفحة الإشعارات", "/admin/notifications/"),
        ("حول على صفحة الإعدادات", "/admin/settings/"),
        ("افتح لي الإشعارات بسرعة", "/admin/notifications/"),
        ("هل ممكن تفتح الإشعارات؟", "/admin/notifications/"),
        ("بتقدر تفتحلي الإعدادات", "/admin/settings/"),
        ("افتح عالإعدادات", "/admin/settings/"),
    ];

    [Fact]
    public async Task Every_order_is_carried_out_and_not_explained()
    {
        var wrong = new List<string>();
        foreach (var part in Orders.Chunk(25))
        {
            var (model, host, client, _) = await Asker(RoleKeys.Admin);
            using var __ = host;
            foreach (var (said, done) in part) wrong.AddRange(await Done(client, model, said, done));
        }
        Assert.Empty(wrong);
    }

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Supervisor)]
    [InlineData(RoleKeys.SafetyOfficer)]
    [InlineData(RoleKeys.Admin)]
    [InlineData(RoleKeys.PlatformOwner)]
    public async Task Every_page_opens_by_each_of_its_names(string role)
    {
        var wrong = new List<string>();
        var asked = AssistantPages.All.Where(p => p.Role == role).SelectMany(p => $"{p.En}|{p.Ar}|{p.Also}".Split('|', StringSplitOptions.RemoveEmptyEntries)
            .Select(name => (Said: (name.Any(char.IsAsciiLetterLower) ? "open " : "افتحلي صفحة ") + name, p.Url)));
        foreach (var part in asked.Chunk(25))
        {
            var (model, host, client, _) = await Asker(role);
            using var __ = host;
            foreach (var (said, url) in part) wrong.AddRange(await Done(client, model, said, url));
        }
        Assert.Empty(wrong);
    }

    private static async Task<IEnumerable<string>> Done(HttpClient client, FakeOllama model, string said, string done)
    {
        model.Calls.Clear();
        var answer = await Chat(client, said, said.Any(char.IsAsciiLetterLower) ? "en" : "ar");
        var actions = answer.GetProperty("actions");
        var got = actions.ValueKind != JsonValueKind.Array || actions.GetArrayLength() != 1 ? null
            : actions[0].GetProperty("kind").GetString() == "open" ? actions[0].GetProperty("url").GetString()
            : actions[0].GetProperty("kind").GetString() == "setting" ? actions[0].GetProperty("fields")[0].GetProperty("value").GetString() : null;
        return got == done && model.Calls.Count == 0 ? [] : [said + " => " + answer.GetRawText()];
    }

    [Theory]
    [InlineData("فعّل التصريح")]
    [InlineData("فعل الوضع")]
    [InlineData("هل الوضع آمن؟")]
    [InlineData("هل أقدر أبدأ العمل؟")]
    [InlineData("activate the permit")]
    public async Task A_decision_on_work_is_still_refused(string question)
    {
        var (_, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        Assert.Equal("BLOCKED", (await Chat(client, question)).GetProperty("kind").GetString());
    }

    [Theory]
    [InlineData("ارجع")]
    [InlineData("سجل خروج")]
    [InlineData("حدّث الصفحة")]
    [InlineData("كبر الخط")]
    [InlineData("log out")]
    [InlineData("refresh the page")]
    public async Task An_order_he_does_not_carry_out_is_never_told_as_done(string question)
    {
        var (model, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        Assert.Contains("لم يتغير شيء", (await Chat(client, question)).GetProperty("answer").GetString()!);
        Assert.Empty(model.Calls);
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "افتح صفحة المستخدمين", "ليست من صفحات حسابك")]
    [InlineData(RoleKeys.Admin, "افتح الاتفاقات", "ليست من صفحات حسابك")]
    [InlineData(RoleKeys.Admin, "افتحلي صفحة الطقس", "لا أجد صفحة بهذا الاسم")]
    [InlineData(RoleKeys.Admin, "افتحلي صفحة", "أي صفحة تريد؟")]
    public async Task A_page_that_cannot_be_opened_is_said_to_be_so(string role, string question, string told)
    {
        var (model, host, client, _) = await Asker(role);
        using var __ = host;
        var answer = await Chat(client, question);
        Assert.Contains(told, answer.GetProperty("answer").GetString()!);
        Assert.Contains("الإشعارات", answer.GetProperty("answer").GetString()!);
        Assert.True(answer.GetProperty("actions").ValueKind == JsonValueKind.Null || answer.GetProperty("actions").GetArrayLength() == 0);
        Assert.Empty(model.Calls);
    }

    [Theory]
    [InlineData("اعرض التنبيهات")]              // the early warnings, not a page
    [InlineData("show my permits")]
    [InlineData("صفحة الإعدادات ما بتفتح")]
    [InlineData("كيف أفتح صفحة الإعدادات؟")]
    [InlineData("روح الفريق")]
    public void Words_that_only_sound_like_it_open_nothing(string question) => Assert.Null(AssistantPages.Find(question, new HashSet<string> { RoleKeys.Admin }));
}
