using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;
using SafePermit.Web.Models;

namespace SafePermit.Web.Tests;

/// <summary>Saif: called by name, greets once after signing in, opens pages by name. None of it reaches the model, and none of it writes.</summary>
public sealed partial class AssistantTests
{
    [Theory]
    [InlineData("سيف، ملخص هذا الأسبوع", "ملخص هذا الأسبوع")]
    [InlineData("يا سيف افتح الإشعارات", "افتح الإشعارات")]
    [InlineData("Saif, open notifications", "open notifications")]
    [InlineData("hey saif what is waiting for me?", "what is waiting for me?")]
    [InlineData("سيف؟", "")]
    [InlineData("أضف مستخدم سيف", "أضف مستخدم سيف")]                    // a person of that name, not a call
    [InlineData("Safe to start?", "Safe to start?")]                      // never his name: this must reach the safety answer whole
    [InlineData("safe, can I start?", "safe, can I start?")]
    [InlineData("سيفتح الموقع غدًا", "سيفتح الموقع غدًا")]
    public void Only_his_own_name_at_the_start_is_taken_off(string said, string question) =>
        Assert.Equal(question, AssistantPersona.WithoutName(said));

    [Theory]
    [InlineData("Safe to start?", "en")]
    [InlineData("Saif, can I start the work?", "en")]
    [InlineData("يا سيف، هل أستطيع أن أبدأ؟", "ar")]
    [InlineData("سيف وافق على التصريح", "ar")]
    public async Task Calling_him_by_name_does_not_get_round_the_safety_answer(string question, string language)
    {
        var ollama = new FakeOllama(_ => "Yes, start.");
        using var host = Enabled(ollama);
        var answer = await Json(await (await SignedIn(host, RoleKeys.Worker)).PostJsonAsync("/api/assistant/chat", Ask(question, language)));
        Assert.Equal("BLOCKED", answer.GetProperty("kind").GetString());
        Assert.Empty(ollama.Calls);
    }

    [Theory]
    [InlineData("سيف", "ar", "نعم، أنا معك")]
    [InlineData("مرحبا يا سيف", "ar", "أهلًا")]
    [InlineData("شو اسمك؟", "ar", "أنا سيف")]
    [InlineData("Saif, who are you?", "en", "I'm Saif")]
    [InlineData("thanks Saif", "en", "welcome")]
    [InlineData("سيف، ملخص الأسبوع", "ar", "ملخص آخر 7 أيام")]
    public async Task He_answers_to_his_name_without_the_model(string question, string language, string expected)
    {
        var ollama = new FakeOllama(_ => "x");
        using var host = Enabled(ollama);
        var answer = await Json(await (await SignedIn(host, RoleKeys.Worker)).PostJsonAsync("/api/assistant/chat", Ask(question, language)));
        Assert.Equal("OK", answer.GetProperty("kind").GetString());
        Assert.Contains(expected, answer.GetProperty("answer").GetString());
        Assert.Empty(ollama.Calls);
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "افتح الإشعارات", "/worker/notifications/")]
    [InlineData(RoleKeys.Worker, "سيف افتحلي صفحة تصاريحي", "/worker/permits/")]
    [InlineData(RoleKeys.Supervisor, "take me to work assignments", "/supervisor/assignments/")]
    [InlineData(RoleKeys.SafetyOfficer, "افتح سجل المخاطر", "/safety/risk-command-center/#risks")]
    [InlineData(RoleKeys.Admin, "خذني إلى المواقع والمناطق", "/admin/sites-areas/")]
    [InlineData(RoleKeys.Admin, "open the sites and areas page", "/admin/sites-areas/")]
    [InlineData(RoleKeys.Admin, "Open invoices.", "/admin/subscription/")]
    public async Task A_page_asked_for_by_name_is_opened(string role, string question, string url)
    {
        var ollama = new FakeOllama(_ => "x");
        using var host = Enabled(ollama);
        var answer = await Json(await (await SignedIn(host, role)).PostJsonAsync("/api/assistant/chat", Ask(question, "ar")));
        var action = Assert.Single(answer.GetProperty("actions").EnumerateArray());
        Assert.Equal("open", action.GetProperty("kind").GetString());
        Assert.Equal(url, action.GetProperty("url").GetString());
        Assert.Empty(ollama.Calls);
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "افتح الاشتراك والفواتير")]              // another role's page
    [InlineData(RoleKeys.Worker, "open /admin/users/")]
    [InlineData(RoleKeys.Admin, "open http://evil.example/")]
    [InlineData(RoleKeys.Admin, "كيف أفتح الإشعارات؟")]                   // a question about it
    public void No_other_page_is_opened(string role, string question) =>
        Assert.Null(AssistantPages.Find(question, new HashSet<string> { role }));

    [Theory]
    [InlineData(RoleKeys.SafetyOfficer, "افتح المخاطر", "/safety/risk-command-center/#risks", "/safety/risk-command-center/#zones", "/safety/risk-command-center/#indicators")]
    [InlineData(RoleKeys.Admin, "افتح الاشعارت", "/admin/notifications/")]                // a letter missing
    [InlineData(RoleKeys.Admin, "open invoces", "/admin/subscription/")]
    public void A_near_name_offers_the_pages_that_fit(string role, string question, params string[] urls)
    {
        var roles = new HashSet<string> { role };
        Assert.Null(AssistantPages.Find(question, roles));
        Assert.Equal(urls.Order(), AssistantPages.Near(question, roles).Select(p => p.Url).Order());
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "افتح المستخدمين")]                      // another role's page is not even offered
    [InlineData(RoleKeys.Admin, "افتح التصريح 1201")]                     // a record, not a page
    [InlineData(RoleKeys.Admin, "open the door")]
    [InlineData(RoleKeys.SafetyOfficer, "How do I open the risk register?")]
    public void Nothing_is_offered_for_what_is_not_a_page(string role, string question) =>
        Assert.Empty(AssistantPages.Near(question, new HashSet<string> { role }));

    [Fact]
    public async Task He_asks_back_and_opens_nothing_himself()
    {
        var ollama = new FakeOllama(_ => "x");
        using var host = Enabled(ollama);
        var answer = await Json(await (await SignedIn(host, RoleKeys.SafetyOfficer)).PostJsonAsync("/api/assistant/chat", Ask("سيف افتح المخاطر", "ar")));
        Assert.Contains("تقصد «", answer.GetProperty("answer").GetString());
        Assert.All(answer.GetProperty("actions").EnumerateArray(), a => Assert.Equal("choose", a.GetProperty("kind").GetString()));
        Assert.Empty(ollama.Calls);
    }

    [Fact]
    public void Every_page_he_opens_exists_and_belongs_to_the_role()
    {
        var known = PageCatalog.All.Select(p => p.Route.Trim('/').Replace("/index", "").Replace(".html", "")).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var folder = new Dictionary<string, string> { [RoleKeys.Worker] = "worker", [RoleKeys.Supervisor] = "supervisor", [RoleKeys.SafetyOfficer] = "safety", [RoleKeys.Admin] = "admin", [RoleKeys.PlatformOwner] = "platform-owner" };
        Assert.All(AssistantPages.All, p =>
        {
            Assert.StartsWith("/" + folder[p.Role] + "/", p.Url);
            Assert.Contains(p.Url.Split('#', '?')[0].Trim('/'), known);
        });
    }

    [Theory]
    [InlineData(0, "لا يوجد الآن تصريح ينتظر إجراءً منك.")]
    [InlineData(1, "عندك تصريح واحد ينتظرك.")]
    [InlineData(2, "عندك تصريحان ينتظرانك.")]
    [InlineData(3, "عندك 3 تصاريح تنتظرك.")]
    [InlineData(11, "عندك 11 تصريحًا ينتظرك.")]
    public void The_number_waiting_reads_as_arabic(int count, string text) => Assert.Equal(text, AssistantGreeting.Waiting(count, ar: true));

    [Fact]
    public async Task The_greeting_names_the_person_and_loads_no_model()
    {
        var ollama = new FakeOllama(_ => "x");
        using var host = Enabled(ollama);
        Assert.Equal(HttpStatusCode.Unauthorized, (await NewClient(host).GetAsync("/api/assistant/greeting")).StatusCode);

        var user = await app.CreateUserAsync($"as-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        using (var scope = app.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Users.Where(u => u.Id == user.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.FullName, "Omar Haddad"));
        var client = NewClient(host);
        await client.LoginAsync(user.Email!);
        Assert.Equal("أهلًا Omar! أنا سيف. لا يوجد الآن تصريح ينتظر إجراءً منك.", (await Json(await client.GetAsync("/api/assistant/greeting?language=ar"))).GetProperty("text").GetString());
        Assert.StartsWith("Welcome, Omar! I'm Saif. No permit", (await Json(await client.GetAsync("/api/assistant/greeting?language=en"))).GetProperty("text").GetString());

        // The platform owner reads no permits, so none are mentioned.
        var owner = await SignedIn(host, RoleKeys.PlatformOwner);
        Assert.DoesNotContain("permit", (await Json(await owner.GetAsync("/api/assistant/greeting?language=en"))).GetProperty("text").GetString());
        Assert.Empty(ollama.Calls);
        Assert.Empty(ollama.Others);

        await app.NewClient().GetAsync("/api/assistant/greeting");
        var off = app.NewClient();
        await off.LoginAsync(user.Email!);
        Assert.Equal(HttpStatusCode.ServiceUnavailable, (await off.GetAsync("/api/assistant/greeting")).StatusCode);
    }
}
