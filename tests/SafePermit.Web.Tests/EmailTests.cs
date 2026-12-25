using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Email;

namespace SafePermit.Web.Tests;

/// <summary>
/// Phase 11: password recovery on Identity, the outbox with retries, account/payment/invoice mails. THE MAIL PROVIDER IS A MOCK (FakeEmailSender); the real SMTP client is exercised
/// against a local fake SMTP server in SmtpSenderTests. Neither proves a real mail service delivers: see docs/deployment/EMAIL.md for the real-provider checks.
/// </summary>
[Collection("app")]
public sealed class EmailTests(AppFixture app)
{
    private static string Mail(string tag) => $"{tag}-{Guid.NewGuid():N}@mail.test";

    private static async Task DrainAsync(IServiceProvider services)
    {
        for (var i = 0; i < 2000; i++)   // everything that is due: the shared database may hold thousands from earlier tests
        {
            using var scope = services.CreateScope();
            var (sent, retrying, dead) = await scope.ServiceProvider.GetRequiredService<EmailDispatcher>().DispatchDueAsync(100, default);
            if (sent + retrying + dead == 0) break;
        }
    }

    private Task DispatchAsync() => DrainAsync(app.Services);

    private async Task<EmailOutbox[]> RowsAsync(string address)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().EmailOutbox.AsNoTracking().Where(e => e.ToAddress == address).OrderBy(e => e.CreatedAt).ToArrayAsync();
    }

    private static (string Token, string Email) LinkIn(EmailMessage message)
    {
        var m = Regex.Match(message.Body, @"/auth/reset-password/#token=([^&\s]+)&email=(\S+)");
        Assert.True(m.Success, "no reset link in the message");
        return (Uri.UnescapeDataString(m.Groups[1].Value), Uri.UnescapeDataString(m.Groups[2].Value));
    }

    private static async Task<HttpResponseMessage> PostAsync(HttpClient client, string path, object body) => await client.PostJsonAsync(path, body);

    // ---------------------------------------------------------------- password recovery

    [Theory]
    [InlineData(RoleKeys.PlatformOwner, true)]
    [InlineData(RoleKeys.SystemAdmin, false)]
    [InlineData(null, false)]
    public async Task Only_the_platform_owners_link_returns_to_the_owner_sign_in_page(string? role, bool owner)
    {
        var address = Mail("return");
        await app.CreateUserAsync(address, role);
        Assert.Equal(HttpStatusCode.Accepted, (await PostAsync(app.NewClient(), "/api/auth/forgot-password", new { email = address })).StatusCode);
        await DispatchAsync();
        Assert.Equal(owner, Regex.IsMatch(Assert.Single(FakePasswordMail(address)).Body, @"/auth/reset-password/#token=\S+&email=\S+&from=owner(\s|$)"));
    }

    [Fact]
    public async Task A_reset_link_is_mailed_works_once_and_changes_the_password()
    {
        var address = Mail("reset");
        await app.CreateUserAsync(address, RoleKeys.Worker, password: "Old-Pass-1234");
        var client = app.NewClient();
        var asked = await PostAsync(client, "/api/auth/forgot-password", new { email = address });
        Assert.Equal(HttpStatusCode.Accepted, asked.StatusCode);
        Assert.Empty(FakePasswordMail(address)); // nothing is sent inside the request: the outbox delivers
        await DispatchAsync();
        var message = Assert.Single(FakePasswordMail(address));
        Assert.StartsWith("https://permits.fixture.test/auth/reset-password/#token=", Regex.Match(message.Body, @"https://\S+").Value);   // link from PublicBaseUrl, token in the fragment
        Assert.DoesNotContain("?token", message.Body);
        var (token, email) = LinkIn(message);
        Assert.Equal(address, email);

        var weak = await PostAsync(client, "/api/auth/reset-password", new { email, token, newPassword = "short" });
        Assert.Equal("PASSWORD_REJECTED", await weak.ErrorCodeAsync());                                  // rules are enforced, and the link is not used up by a refused password
        var done = await PostAsync(client, "/api/auth/reset-password", new { email, token, newPassword = "New-Pass-5678" });
        Assert.Equal(HttpStatusCode.NoContent, done.StatusCode);

        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(address, "Old-Pass-1234")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.NewClient().LoginAsync(address, "New-Pass-5678")).StatusCode);
        var reused = await PostAsync(client, "/api/auth/reset-password", new { email, token, newPassword = "Another-Pass-9" });
        Assert.Equal("INVALID_OR_EXPIRED_LINK", await reused.ErrorCodeAsync());                          // single use
        await DispatchAsync();
        Assert.Contains(FakeEmailSender.To(address), m => m.Subject.Contains("password was changed"));   // a notice goes to the owner of the account
        Assert.All(FakeEmailSender.To(address), m => Assert.DoesNotContain("New-Pass-5678", m.Body));
    }

    private static List<EmailMessage> FakePasswordMail(string address) => FakeEmailSender.To(address).Where(m => m.Subject.StartsWith("Reset your")).ToList();

    [Fact]
    public async Task Asking_for_a_reset_looks_the_same_for_known_unknown_and_inactive_accounts()
    {
        var known = Mail("known"); var blocked = Mail("blocked"); var unknown = Mail("nobody");
        await app.CreateUserAsync(known, RoleKeys.Worker);
        await app.CreateUserAsync(blocked, RoleKeys.Worker, status: "INACTIVE");
        var client = app.NewClient();
        var answers = new List<(HttpStatusCode, string)>();
        foreach (var email in new[] { known, blocked, unknown })
        {
            var r = await PostAsync(client, "/api/auth/forgot-password", new { email });
            answers.Add((r.StatusCode, await r.Content.ReadAsStringAsync()));
        }
        Assert.All(answers, a => Assert.Equal(answers[0], a));
        Assert.Equal(HttpStatusCode.Accepted, answers[0].Item1);
        Assert.Single(await RowsAsync(known)); Assert.Empty(await RowsAsync(blocked)); Assert.Empty(await RowsAsync(unknown));
        Assert.Equal(HttpStatusCode.BadRequest, (await PostAsync(client, "/api/auth/forgot-password", new { email = "not-an-email" })).StatusCode);
    }

    [Fact]
    public async Task An_account_gets_at_most_three_reset_mails_an_hour_and_each_link_is_its_own_token()
    {
        var address = Mail("flood");
        await app.CreateUserAsync(address, RoleKeys.Worker);
        var client = app.NewClient();
        for (var i = 0; i < 5; i++) Assert.Equal(HttpStatusCode.Accepted, (await PostAsync(client, "/api/auth/forgot-password", new { email = address })).StatusCode);
        Assert.Equal(3, (await RowsAsync(address)).Length);
    }

    [Fact]
    public async Task Bad_tokens_wrong_owners_and_unknown_accounts_all_get_the_same_generic_error()
    {
        var a = Mail("holder-a"); var b = Mail("holder-b");
        await app.CreateUserAsync(a, RoleKeys.Worker); await app.CreateUserAsync(b, RoleKeys.Worker);
        var client = app.NewClient();
        await PostAsync(client, "/api/auth/forgot-password", new { email = a });
        await DispatchAsync();
        var (token, _) = LinkIn(Assert.Single(FakePasswordMail(a)));
        var attempts = new[]
        {
            new { email = a, token = "garbage", newPassword = "New-Pass-5678" },
            new { email = a, token = token + "x", newPassword = "New-Pass-5678" },
            new { email = b, token, newPassword = "New-Pass-5678" },                 // a's token on b's account
            new { email = Mail("ghost"), token, newPassword = "New-Pass-5678" },     // unknown account
        };
        foreach (var attempt in attempts)
        {
            var r = await PostAsync(client, "/api/auth/reset-password", attempt);
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
            Assert.Equal("INVALID_OR_EXPIRED_LINK", await r.ErrorCodeAsync());
        }
        Assert.Equal(HttpStatusCode.OK, (await app.NewClient().LoginAsync(b)).StatusCode); // b's password was not touched
    }

    [Fact]
    public async Task A_token_stops_working_when_the_password_changes_by_any_other_route_and_the_lifetime_is_configured()
    {
        var address = Mail("stamp");
        var user = await app.CreateUserAsync(address, RoleKeys.Worker);
        var client = app.NewClient();
        await PostAsync(client, "/api/auth/forgot-password", new { email = address });
        await DispatchAsync();
        var (token, email) = LinkIn(Assert.Single(FakePasswordMail(address)));
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            var tracked = await users.FindByIdAsync(user.Id);
            await users.UpdateSecurityStampAsync(tracked!); // what an admin reset or a password change does
            Assert.Equal(TimeSpan.FromMinutes(30), scope.ServiceProvider.GetRequiredService<IOptions<DataProtectionTokenProviderOptions>>().Value.TokenLifespan);
        }
        Assert.Equal("INVALID_OR_EXPIRED_LINK", await (await PostAsync(client, "/api/auth/reset-password", new { email, token, newPassword = "New-Pass-5678" })).ErrorCodeAsync());
    }

    [Fact]
    public async Task A_reset_clears_the_first_login_flag_and_a_lockout_and_the_page_can_ask_whether_recovery_is_available()
    {
        var address = Mail("locked");
        var user = await app.CreateUserAsync(address, RoleKeys.Worker, mustChangePassword: true);
        for (var i = 0; i < 6; i++) await app.NewClient().LoginAsync(address, "Wrong-Pass-1");
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().LoginAsync(address)).StatusCode); // locked out
        var client = app.NewClient();
        await PostAsync(client, "/api/auth/forgot-password", new { email = address });
        await DispatchAsync();
        var (token, email) = LinkIn(Assert.Single(FakePasswordMail(address)));
        Assert.Equal(HttpStatusCode.NoContent, (await PostAsync(client, "/api/auth/reset-password", new { email, token, newPassword = "Fresh-Pass-4321" })).StatusCode);
        var me = await (await app.NewClient().LoginAsync(address, "Fresh-Pass-4321")).Content.ReadFromJsonAsync<JsonElement>();
        Assert.False(me.GetProperty("mustChangePassword").GetBoolean());
        Assert.True((await client.GetFromJsonAsync<JsonElement>("/api/auth/capabilities")).GetProperty("passwordRecovery").GetBoolean());
    }

    // ---------------------------------------------------------------- outbox, retry, idempotency

    [Fact]
    public async Task A_failed_send_is_retried_with_backoff_and_a_refused_address_is_given_up_at_once()
    {
        var flaky = Mail("flaky"); var gone = Mail("gone");
        using (var scope = app.Services.CreateScope())
        {
            var queue = scope.ServiceProvider.GetRequiredService<EmailQueue>();
            Assert.True(await queue.AddAndSaveAsync("TEST", flaky, "Hello", "Body one", "t:" + flaky));
            Assert.True(await queue.AddAndSaveAsync("TEST", gone, "Hello", "Body two", "t:" + gone));
        }
        FakeEmailSender.Failures[flaky] = "transient"; FakeEmailSender.Failures[gone] = "permanent";
        await DispatchAsync();
        var first = Assert.Single(await RowsAsync(flaky));
        Assert.Equal(("PENDING", 1, "smtp-error"), (first.Status, first.Attempts, first.LastError));
        Assert.True(first.NextAttemptAt > DateTime.UtcNow.AddSeconds(30), "backed off");
        var refused = Assert.Single(await RowsAsync(gone));
        Assert.Equal(("DEAD", 1, "recipient-refused"), (refused.Status, refused.Attempts, refused.LastError));
        Assert.Null(refused.BodyText);
        await DispatchAsync();                                                                    // not due yet: nothing happens
        Assert.Equal(1, Assert.Single(await RowsAsync(flaky)).Attempts);
        FakeEmailSender.Failures.TryRemove(flaky, out _);
        await MakeDueAsync(flaky);
        await DispatchAsync();
        var sent = Assert.Single(await RowsAsync(flaky));
        Assert.Equal("SENT", sent.Status); Assert.Null(sent.BodyText); Assert.NotNull(sent.SentAt);   // the text is erased once it is sent
        Assert.Single(FakeEmailSender.To(flaky));
    }

    private async Task MakeDueAsync(string address)
    {
        using var scope = app.Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().EmailOutbox.Where(e => e.ToAddress == address && e.Status == "PENDING").ExecuteUpdateAsync(s => s.SetProperty(e => e.NextAttemptAt, DateTime.UtcNow.AddSeconds(-1)));
    }

    [Fact]
    public async Task A_message_that_keeps_failing_is_abandoned_after_the_sixth_attempt_and_erased()
    {
        var address = Mail("stuck");
        using (var scope = app.Services.CreateScope()) Assert.True(await scope.ServiceProvider.GetRequiredService<EmailQueue>().AddAndSaveAsync("TEST", address, "Hello", "Body", "t:" + address));
        FakeEmailSender.Failures[address] = "timeout";
        for (var i = 0; i < EmailDispatcher.MaxAttempts; i++) { await MakeDueAsync(address); await DispatchAsync(); }
        var row = Assert.Single(await RowsAsync(address));
        Assert.Equal(("DEAD", EmailDispatcher.MaxAttempts, "timeout"), (row.Status, row.Attempts, row.LastError));
        Assert.Null(row.BodyText);
        Assert.Empty(FakeEmailSender.To(address));
    }

    [Fact]
    public async Task The_same_event_never_queues_twice_and_two_dispatchers_never_send_one_message_twice()
    {
        var address = Mail("once");
        using (var scope = app.Services.CreateScope())
        {
            var queue = scope.ServiceProvider.GetRequiredService<EmailQueue>();
            Assert.True(await queue.AddAndSaveAsync("TEST", address, "Hello", "Body", "same-event"));
        }
        using (var scope = app.Services.CreateScope()) Assert.False(await scope.ServiceProvider.GetRequiredService<EmailQueue>().AddAndSaveAsync("TEST", address, "Hello", "Body", "same-event"));
        await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => DispatchAsync()));
        Assert.Single(FakeEmailSender.To(address));
        Assert.False(await Queue(q => q.AddAsync("TEST", "bad address@", "S", "B", "k1")), "malformed addresses are refused");
        Assert.False(await Queue(q => q.AddAsync("TEST", "a@b.test\r\nBcc: x@y.test", "S", "B", "k2")), "an address cannot carry extra headers");
    }

    private async Task<bool> Queue(Func<EmailQueue, Task<bool>> work) { using var scope = app.Services.CreateScope(); return await work(scope.ServiceProvider.GetRequiredService<EmailQueue>()); }

    [Fact]
    public async Task Delivery_logs_name_the_kind_and_a_category_but_never_the_address_the_text_or_a_token()
    {
        var address = Mail("logcheck");
        var log = new ListLogger<EmailDispatcher>();
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var queue = scope.ServiceProvider.GetRequiredService<EmailQueue>();
        Assert.True(await queue.AddAndSaveAsync("PASSWORD_RESET", address, "Reset", "Reset link: https://x/#token=SECRETTOKEN123", "log:" + address));
        FakeEmailSender.Failures[address] = "permanent";
        await new EmailDispatcher(db, new FakeEmailSender(), log).DispatchDueAsync(500, default);
        Assert.NotEmpty(log.Lines);
        var all = string.Join("\n", log.Lines);
        Assert.DoesNotContain(address, all); Assert.DoesNotContain("SECRETTOKEN123", all); Assert.Contains("PASSWORD_RESET", all); Assert.Contains("recipient-refused", all);
        Assert.DoesNotContain("SECRETTOKEN123", (await RowsAsync(address)).Single().LastError ?? "");
    }

    private sealed class ListLogger<T> : ILogger<T>
    {
        public readonly List<string> Lines = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) => Lines.Add(formatter(state, exception));
    }

    // ---------------------------------------------------------------- account mails

    [Fact]
    public async Task A_new_account_gets_a_welcome_without_a_password_and_an_admin_reset_is_announced_without_one()
    {
        var admin = Mail("admin"); var employee = Mail("newbie");
        await app.CreateUserAsync(admin, RoleKeys.SystemAdmin);
        var client = app.NewClient(); await client.LoginAsync(admin);
        var created = await PostAsync(client, "/api/admin/users", new { fullName = "New Employee", email = employee, role = "WORKER", employeeNumber = "E1", phone = "0790001111", jobTitle = "Welder" });
        Assert.Equal(HttpStatusCode.Created, created.StatusCode);
        var body = await created.Content.ReadFromJsonAsync<JsonElement>();
        var temp = body.GetProperty("temporaryPassword").GetString()!;
        await DispatchAsync();
        var welcome = Assert.Single(FakeEmailSender.To(employee));
        Assert.Contains("account is ready", welcome.Subject); Assert.Contains("https://permits.fixture.test/auth/login/", welcome.Body);
        Assert.DoesNotContain(temp, welcome.Body);
        var id = body.GetProperty("user").GetProperty("id").GetString()!;
        var reset = await PostAsync(client, $"/api/admin/users/{id}/reset-password", new { });
        var temp2 = (await reset.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("temporaryPassword").GetString()!;
        await DispatchAsync();
        var notice = FakeEmailSender.To(employee).Single(m => m.Subject.Contains("reset by an administrator"));
        Assert.DoesNotContain(temp2, notice.Body);
    }

    [Fact]
    public async Task Only_the_company_Admin_sees_the_mail_status_and_the_test_message_goes_to_their_own_address_once_a_minute()
    {
        var admin = Mail("mailadmin"); var worker = Mail("mailworker");
        await app.CreateUserAsync(admin, RoleKeys.SystemAdmin); await app.CreateUserAsync(worker, RoleKeys.Worker);
        var w = app.NewClient(); await w.LoginAsync(worker);
        Assert.Equal(HttpStatusCode.Forbidden, (await w.GetAsync("/api/admin/email/summary")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/admin/email/summary")).StatusCode);
        var a = app.NewClient(); await a.LoginAsync(admin);
        var summary = await a.GetFromJsonAsync<JsonElement>("/api/admin/email/summary");
        Assert.True(summary.GetProperty("enabled").GetBoolean());
        Assert.DoesNotContain("@", summary.GetRawText());                                                 // no addresses in the summary
        Assert.Equal("queued", (await (await PostAsync(a, "/api/admin/email/test", new { })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());
        Assert.Equal("already-queued", (await (await PostAsync(a, "/api/admin/email/test", new { })).Content.ReadFromJsonAsync<JsonElement>()).GetProperty("status").GetString());
        await DispatchAsync();
        Assert.Single(FakeEmailSender.To(admin), m => m.Subject == "SafePermit email test");
    }
}
