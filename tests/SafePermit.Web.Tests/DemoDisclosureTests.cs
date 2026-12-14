using Microsoft.Extensions.Configuration;
using SafePermit.Web.Security;
using Xunit;

namespace SafePermit.Web.Tests;

/// <summary>Release A ticket A2: the demonstration disclosure is off by default, is switched on only by complete server configuration, and decorates pages only.</summary>
public sealed class DemoDisclosureTests
{
    private static IConfiguration Config(params (string Key, string? Value)[] values) =>
        new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Key, v.Value))).Build();

    [Fact]
    public void It_is_off_when_nothing_is_configured()
    {
        var settings = DemoDisclosureSettings.From(Config());
        Assert.False(settings.Enabled);
        Assert.Null(settings.Problem);
    }

    [Theory]
    [InlineData("false", null)]
    [InlineData("False", "release-a")]
    [InlineData("", "release-a")]
    [InlineData("   ", "release-a")]
    public void It_stays_off_unless_enabled_is_true(string enabled, string? reference)
    {
        var settings = DemoDisclosureSettings.From(Config(("Demo:Enabled", enabled), ("Demo:ReleaseReference", reference)));
        Assert.False(settings.Enabled);
        Assert.Null(settings.Problem);
    }

    [Fact]
    public void A_reference_alone_does_not_turn_it_on()
    {
        Assert.False(DemoDisclosureSettings.From(Config(("Demo:ReleaseReference", "release-a"))).Enabled);
        // Server mode is not demonstration mode.
        Assert.False(DemoDisclosureSettings.From(Config(("Auth:Mode", "server"))).Enabled);
    }

    [Fact]
    public void Enabled_with_a_reference_is_on()
    {
        var settings = DemoDisclosureSettings.From(Config(("Demo:Enabled", "true"), ("Demo:ReleaseReference", " release-a-2026 ")));
        Assert.True(settings.Enabled);
        Assert.Equal("release-a-2026", settings.ReleaseReference);
        Assert.Null(settings.Problem);
    }

    [Theory]
    [InlineData("true", null)]
    [InlineData("true", "")]
    [InlineData("true", "   ")]
    [InlineData("yes", "release-a")]
    [InlineData("1", "release-a")]
    public void Incomplete_or_unclear_configuration_is_a_problem_not_a_guess(string enabled, string? reference)
    {
        var settings = DemoDisclosureSettings.From(Config(("Demo:Enabled", enabled), ("Demo:ReleaseReference", reference)));
        Assert.NotNull(settings.Problem);
        foreach (var environment in new[] { "Production", "Development" })
            Assert.Contains(ConfigurationCheck.Run(Config(("ConnectionStrings:SafePermit", "Server=x;Database=y"), ("Demo:Enabled", enabled), ("Demo:ReleaseReference", reference)), environment),
                i => i.Level == CheckLevel.Error && i.Key.StartsWith("Demo:", StringComparison.Ordinal));
    }

    [Fact]
    public void The_configuration_check_is_silent_when_off_and_warns_in_production_when_on()
    {
        (string, string?)[] on = [("ConnectionStrings:SafePermit", "Server=x;Database=y"), ("Demo:Enabled", "true"), ("Demo:ReleaseReference", "release-a")];
        Assert.DoesNotContain(ConfigurationCheck.Run(Config(("ConnectionStrings:SafePermit", "Server=x;Database=y")), "Production"), i => i.Key.StartsWith("Demo:", StringComparison.Ordinal));
        Assert.Contains(ConfigurationCheck.Run(Config(on), "Production"), i => i.Level == CheckLevel.Warning && i.Key == "Demo:Enabled");
        Assert.DoesNotContain(ConfigurationCheck.Run(Config(on), "Production"), i => i.Level == CheckLevel.Error && i.Key.StartsWith("Demo:", StringComparison.Ordinal));
        Assert.DoesNotContain(ConfigurationCheck.Run(Config(on), "Development"), i => i.Key.StartsWith("Demo:", StringComparison.Ordinal));
    }

    [Theory]
    [InlineData("/", "/index.html")]
    [InlineData("/admin/settings/", "/admin/settings/index.html")]
    [InlineData("/home-preview.html", "/home-preview.html")]
    [InlineData("/permit-verify/", "/permit-verify/index.html")]
    [InlineData("/api/permits", null)]
    [InlineData("/api/", null)]
    [InlineData("/shared/components/navbar.html", null)]
    [InlineData("/shared/js/i18n.js", null)]
    [InlineData("/assets/images/logo/logo-mark.png", null)]
    [InlineData("/admin/settings/settings.js", null)]
    [InlineData("/healthz", null)]
    public void Only_pages_are_decorated(string path, string? file) => Assert.Equal(file, DemoDisclosure.PageFile(path));

    [Fact]
    public void The_notice_goes_first_in_the_body_once_with_both_languages_and_nothing_that_takes_focus()
    {
        const string page = "<!doctype html><html lang=\"en\"><head><title>t</title></head><body class=\"x\"><main>content</main></body></html>";
        var html = DemoDisclosure.Apply(page, verification: false);
        Assert.Contains("<body class=\"x\"><aside class=\"sp-demo-disclosure\" role=\"region\"", html);
        Assert.Contains("<link rel=\"stylesheet\" href=\"/shared/css/demo-disclosure.css\"></head>", html);
        Assert.Contains(DemoDisclosure.BodyEn, html);
        Assert.Contains(DemoDisclosure.BodyAr, html);
        Assert.Contains("<p lang=\"en\" dir=\"ltr\">", html);
        Assert.Contains("<p lang=\"ar\" dir=\"rtl\">", html);
        Assert.DoesNotContain(DemoDisclosure.VerifyEn, html);
        Assert.EndsWith("<main>content</main></body></html>", html);
        var notice = DemoDisclosure.Fragment(verification: true);
        Assert.Contains(DemoDisclosure.VerifyEn, notice);
        Assert.Contains(DemoDisclosure.VerifyAr, notice);
        foreach (var forbidden in new[] { "<a ", "<button", "<input", "<script", "tabindex", "aria-live", "aria-modal", "role=\"dialog\"", "role=\"alert\"", "onclick", "style=" })
            Assert.DoesNotContain(forbidden, notice);
        Assert.Equal(html, DemoDisclosure.Apply(html, verification: false)); // never twice
        Assert.Equal("<p>fragment</p>", DemoDisclosure.Apply("<p>fragment</p>", verification: false)); // not a document: left alone
    }

    [Fact]
    public void The_approved_wording_is_exactly_what_is_served()
    {
        Assert.Equal("Demonstration — Not for Real Work Authorization", DemoDisclosure.LabelEn);
        Assert.Equal("This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work.", DemoDisclosure.BodyEn);
        Assert.Equal("This verification result comes from a demonstration environment. Do not rely on it to start or resume real work.", DemoDisclosure.VerifyEn);
        Assert.Equal("عرض تجريبي — غير مخصص لتصاريح العمل الفعلية", DemoDisclosure.LabelAr);
        Assert.Equal("هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه.", DemoDisclosure.BodyAr);
        Assert.Equal("نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه.", DemoDisclosure.VerifyAr);
    }
}
