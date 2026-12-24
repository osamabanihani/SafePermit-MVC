using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>
/// Boots the real web app against a THROWAWAY SQL Server database named SafePermit_Test_xxxxxxxx (created from the real migrations,
/// dropped at the end; only a database with that prefix can be dropped). Never touches SafePermit_Dev. All users are synthetic.
/// </summary>
public class AppFixture : WebApplicationFactory<Program>, IAsyncLifetime
{
    public const string StrongPassword = "Test-Pass-1234";
    public const string WebhookSecret = "whsec_fixture_secret";
    private readonly string _database = "SafePermit_Test_" + Guid.NewGuid().ToString("N")[..8];
    private readonly string _connection;

    public AppFixture()
    {
        var server = Environment.GetEnvironmentVariable("SAFEPERMIT_TEST_SERVER") ?? "localhost";
        _connection = $"Server={server};Database={_database};Integrated Security=True;TrustServerCertificate=True";
    }

    protected override void ConfigureWebHost(Microsoft.AspNetCore.Hosting.IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.UseSetting("ConnectionStrings:SafePermit", _connection);
        builder.UseSetting("Auth:LoginRateLimitPerMinute", "100000");
        builder.UseSetting("Auth:Mode", "server");
        builder.UseSetting("Auth:ContactRateLimitPerMinute", "100000"); // many tests post public forms from the same address
        builder.UseSetting("Qr:SigningKey", "fixture-qr-signing-key-0123456789abcdef");
        builder.UseSetting("Email:FromAddress", "no-reply@safepermit.test"); // with the fake sender below, switches email on for the tests
        builder.UseSetting("Email:Smtp:Host", "smtp.fixture.invalid");
        builder.UseSetting("Auth:RecoveryRateLimitPerMinute", "100000"); // the throttle itself is the per-account limit tested in EmailTests
        builder.UseSetting("Email:DispatchIntervalSeconds", "0"); // tests run the dispatcher themselves
        builder.UseSetting("PublicBaseUrl", "https://permits.fixture.test");
        builder.UseSetting("Payments:Stripe:SecretKey", "sk_test_fixture");
        builder.UseSetting("Payments:Stripe:WebhookSecret", WebhookSecret);
        // The developer's user secrets are loaded in Development. Tests decide the provider themselves, never the machine they run on.
        builder.UseSetting("Payments:ActiveProvider", "");
        builder.UseSetting("Payments:PayPal:Enabled", "false");
        builder.UseSetting("Payments:PayPal:ClientId", "");
        builder.UseSetting("Payments:PayPal:ClientSecret", "");
        builder.UseSetting("Payments:PayPal:WebhookId", "");
        builder.ConfigureTestServices(services =>
        {
            // Stripe itself is never called from tests: a fake gateway opens "checkout sessions" and the tests post webhooks signed with the fixture secret.
            foreach (var d in services.Where(d => d.ServiceType == typeof(SafePermit.Web.Commercial.IPaymentGateway)).ToList()) services.Remove(d);
            services.AddSingleton<SafePermit.Web.Commercial.IPaymentGateway, FakePaymentGateway>();
            foreach (var d in services.Where(d => d.ServiceType == typeof(SafePermit.Web.Commercial.ICliqGateway)).ToList()) services.Remove(d);
            services.AddSingleton<SafePermit.Web.Commercial.ICliqGateway, FakeCliqGateway>();
            foreach (var d in services.Where(d => d.ServiceType == typeof(SafePermit.Web.Email.IEmailSender)).ToList()) services.Remove(d);
            services.AddSingleton<SafePermit.Web.Email.IEmailSender, FakeEmailSender>();
            foreach (var d in services.Where(d => d.ServiceType == typeof(SafePermit.Web.Controllers.IMeetingGateway)).ToList()) services.Remove(d);
            services.AddSingleton<SafePermit.Web.Controllers.IMeetingGateway, FakeMeetingGateway>();
        });
        builder.UseSetting("Safety:StructuredIsolation:Enabled", "true"); // OFF by default in the application; switched on here so the feature is exercised (a test starts a host without it)
        builder.UseSetting("SimopsAdvisory:Durable:IntervalSeconds", "0"); // tests drive the durable SIMOPS advisory pass themselves
        builder.UseSetting("Payments:ReconcileIntervalSeconds", "0"); // tests call reconciliation directly
        builder.UseSetting("Permits:ExpiryCheckSeconds", "1"); // the background expiry job runs within a second so its effect can be observed
    }

    public async Task InitializeAsync()
    {
        // The database is created before the host starts. The host's background jobs connect at once, and any other connection that reaches the new database makes
        // the ALTER DATABASE which EF runs right after CREATE DATABASE wait until it times out.
        await using (var creator = new SafePermitDbContext(new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(_connection).Options))
            await creator.Database.MigrateAsync();
        using var scope = Services.CreateScope();
        await scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
    }

    async Task IAsyncLifetime.DisposeAsync()
    {
        if (_database.StartsWith("SafePermit_Test_", StringComparison.Ordinal))
        {
            using var scope = Services.CreateScope();
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Database.EnsureDeletedAsync();
        }
    }

    public async Task<User> CreateUserAsync(string email, string? roleKey = null, string status = "ACTIVE", bool mustChangePassword = false, string password = StrongPassword)
    {
        using var scope = Services.CreateScope();
        var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var user = new User { UserName = email, Email = email, FullName = "Test " + email.Split('@')[0], Status = status, MustChangePassword = mustChangePassword, LockoutEnabled = true, EmailConfirmed = true };
        var result = await users.CreateAsync(user, password);
        Assert.True(result.Succeeded, string.Join(";", result.Errors.Select(e => e.Description)));
        if (roleKey is not null)
        {
            var role = await db.Roles.SingleAsync(r => r.Key == roleKey);
            db.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = role.Id });
            await db.SaveChangesAsync();
        }
        return user;
    }

    /// <summary>Gives the user a role through an organization membership, optionally limited to one site.</summary>
    public async Task GrantThroughMembershipAsync(User user, string roleKey, bool siteActive = true, bool scopeToSite = true, string membershipStatus = "ACTIVE")
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var suffix = Guid.NewGuid().ToString("N")[..6];
        var org = new Organization { LegalName = "Test Org " + suffix, DisplayName = "Test Org", Slug = "test-" + suffix };
        var site = new Site { OrganizationId = org.Id, Code = "S" + suffix, Name = "Test Site", Status = siteActive ? "ACTIVE" : "INACTIVE" };
        var membership = new OrganizationMembership { OrganizationId = org.Id, UserId = user.Id, Status = membershipStatus };
        var role = await db.Roles.SingleAsync(r => r.Key == roleKey);
        db.AddRange(org, site, membership);
        await db.SaveChangesAsync();
        db.MembershipRoles.Add(new MembershipRole { MembershipId = membership.Id, RoleId = role.Id, SiteId = scopeToSite ? site.Id : null });
        await db.SaveChangesAsync();
    }

    public async Task<string> CreateSiteAsync(bool active = true)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var suffix = Guid.NewGuid().ToString("N")[..6];
        // Match OrganizationProvider's installation company. Foreign-membership fixtures must not randomly become the task's company.
        var org = await db.Organizations.OrderBy(o => o.CreatedAt).FirstOrDefaultAsync() ?? new Organization { LegalName = "Test Org", DisplayName = "Test Org", Slug = "test-" + suffix };
        if (db.Entry(org).State == EntityState.Detached) db.Organizations.Add(org);
        var site = new Site { OrganizationId = org.Id, Code = "S" + suffix, Name = "Site " + suffix, Status = active ? "ACTIVE" : "INACTIVE" };
        db.Sites.Add(site);
        await db.SaveChangesAsync();
        return site.Id;
    }

    /// <summary>A complete work scope for tasks: an active site with one active area and one active permit type.</summary>
    public async Task<(string SiteId, string AreaId, string TypeId)> CreateScopeAsync(bool siteActive = true, bool areaActive = true, bool typeActive = true)
    {
        var siteId = await CreateSiteAsync(siteActive);
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.SingleAsync(s => s.Id == siteId);
        var suffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        var area = new WorkArea { OrganizationId = site.OrganizationId, SiteId = siteId, Code = "A" + suffix, Name = "Area " + suffix, Status = areaActive ? "ACTIVE" : "INACTIVE" };
        var type = new PermitType { OrganizationId = site.OrganizationId, Code = "T" + suffix, Name = "Type " + suffix, Description = "Test permit type", IsActive = typeActive };
        db.AddRange(area, type);
        await db.SaveChangesAsync();
        return (siteId, area.Id, type.Id);
    }

    public async Task CreatePermitForTaskAsync(string taskId, string requestedById, string status)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var task = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == taskId);
        db.Permits.Add(new Permit
        {
            OrganizationId = task.OrganizationId, PermitTypeId = task.PermitTypeId, SiteId = task.SiteId, WorkAreaId = task.WorkAreaId, RequestedById = requestedById,
            PermitNumber = "T-" + Guid.NewGuid().ToString("N")[..8], Title = "Test permit", Description = "Test permit for a task", PlannedStartAt = task.PlannedStartAt,
            PlannedEndAt = task.PlannedEndAt, PlannedWorkerCount = 1, RequiredPpe = "", Status = status, TaskId = taskId,
        });
        await db.SaveChangesAsync();
    }

    /// <summary>Gives the user a product role limited to one existing site (membership of that site's organization plus a site-scoped role).</summary>
    public async Task GrantSiteRoleAsync(User user, string roleKey, string siteId)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var site = await db.Sites.SingleAsync(s => s.Id == siteId);
        var role = await db.Roles.SingleAsync(r => r.Key == roleKey);
        var membership = await db.OrganizationMemberships.SingleOrDefaultAsync(m => m.UserId == user.Id && m.OrganizationId == site.OrganizationId)
            ?? db.OrganizationMemberships.Add(new OrganizationMembership { UserId = user.Id, OrganizationId = site.OrganizationId }).Entity;
        await db.SaveChangesAsync();
        db.MembershipRoles.Add(new MembershipRole { MembershipId = membership.Id, RoleId = role.Id, SiteId = siteId });
        await db.SaveChangesAsync();
    }

    public async Task SetStatusAsync(string userId, string status)
    {
        using var scope = Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.Users.Where(u => u.Id == userId).ExecuteUpdateAsync(s => s.SetProperty(u => u.Status, status));
    }

    public HttpClient NewClient() => CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false, HandleCookies = true });
}

/// <summary>Minimal client that behaves like the future browser code: fetch a CSRF token, then send it in the header.</summary>
public static class ClientExtensions
{
    public static async Task<HttpResponseMessage> PostJsonAsync(this HttpClient client, string path, object? body = null)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(HttpMethod.Post, path) { Content = JsonContent.Create(body ?? new { }) };
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }

    public static Task<HttpResponseMessage> PostWithoutTokenAsync(this HttpClient client, string path, object body) =>
        client.PostAsJsonAsync(path, body);

    public static async Task<HttpResponseMessage> LoginAsync(this HttpClient client, string email, string password = AppFixture.StrongPassword, bool rememberMe = false) =>
        await client.PostJsonAsync("/api/auth/login", new { email, password, rememberMe });

    public static async Task<string> ErrorCodeAsync(this HttpResponseMessage response) =>
        (await response.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("code").GetString()!;
}

/// <summary>Tests that each create, migrate and drop a whole database run one after another, so several CREATE DATABASE statements never compete (and time out) on the same SQL Server.</summary>
[CollectionDefinition("disposable-database")]
public sealed class DisposableDatabaseCollection;

[CollectionDefinition("app")]
public sealed class AppCollection : ICollectionFixture<AppFixture>;

/// <summary>A second throwaway database that no other test touches, for checks that need an empty installation.</summary>
public sealed class EmptyDatabaseFixture : AppFixture;

/// <summary>MOCK: a stand-in for the JoPACC sandbox. It remembers what was asked for and answers like a request that was only accepted, never settled.</summary>
public sealed class FakeCliqGateway : SafePermit.Web.Commercial.ICliqGateway
{
    public bool Configured => true;
    public static readonly System.Collections.Concurrent.ConcurrentBag<SafePermit.Web.Commercial.CliqRequest> Requests = [];
    public Task<SafePermit.Web.Commercial.CliqRequestResult> InitiateAsync(SafePermit.Web.Commercial.CliqRequest request, CancellationToken cancel)
    {
        Requests.Add(request);
        return Task.FromResult(new SafePermit.Web.Commercial.CliqRequestResult("msg-" + Guid.NewGuid().ToString("N"), "ACCEPTED", "ins-1"));
    }
    public Task<string> GetStatusAsync(string messageId, CancellationToken cancel) => Task.FromResult("ACCEPTED");
}

/// <summary>A stand-in for the payment provider: opens a fake hosted checkout and remembers what was asked for.</summary>
public sealed class FakePaymentGateway : SafePermit.Web.Commercial.IPaymentGateway
{
    public bool Configured => true;
    public static readonly System.Collections.Concurrent.ConcurrentBag<SafePermit.Web.Commercial.CheckoutRequest> Requests = [];
    /// <summary>MOCK: what the "provider" currently says about each session, so tests can make a session paid, expired, failing or slow without a webhook.</summary>
    public static readonly System.Collections.Concurrent.ConcurrentDictionary<string, SafePermit.Web.Commercial.ProviderSession> Sessions = new();
    public static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Failures = new(); // sessionId -> "error" | "timeout"
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, SafePermit.Web.Commercial.CheckoutSessionResult> ByKey = new(); // provider-side idempotency

    public Task<SafePermit.Web.Commercial.CheckoutSessionResult> CreateCheckoutAsync(SafePermit.Web.Commercial.CheckoutRequest request, CancellationToken cancel)
    {
        Requests.Add(request);
        var result = ByKey.GetOrAdd(request.IdempotencyKey, _ =>
        {
            var id = "cs_test_" + Guid.NewGuid().ToString("N");
            Sessions[id] = new SafePermit.Web.Commercial.ProviderSession(id, "open", "unpaid", request.AmountMinor, request.Currency.ToLowerInvariant(), request.InvoiceId, null);
            return new SafePermit.Web.Commercial.CheckoutSessionResult(id, "https://checkout.stripe.test/pay/" + id);
        });
        return Task.FromResult(result);
    }

    public Task<SafePermit.Web.Commercial.ProviderSession> GetCheckoutAsync(string sessionId, CancellationToken cancel)
    {
        if (Failures.TryGetValue(sessionId, out var failure))
            throw failure == "timeout" ? new SafePermit.Web.Commercial.CommercialException("PAYMENT_PROVIDER_TIMEOUT", 504) : new SafePermit.Web.Commercial.CommercialException("PAYMENT_PROVIDER_ERROR", 502);
        return Sessions.TryGetValue(sessionId, out var s) ? Task.FromResult(s) : throw new SafePermit.Web.Commercial.CommercialException("PAYMENT_PROVIDER_ERROR", 502);
    }

    public static void MarkPaid(string sessionId, string paymentIntent, long? amount = null, string? currency = null) =>
        Sessions[sessionId] = Sessions[sessionId] with { Status = "complete", PaymentStatus = "paid", PaymentIntent = paymentIntent, AmountTotal = amount ?? Sessions[sessionId].AmountTotal, Currency = currency ?? Sessions[sessionId].Currency };

    public static void MarkExpired(string sessionId) => Sessions[sessionId] = Sessions[sessionId] with { Status = "expired" };
}

/// <summary>A stand-in for Zoom: hands out join links and remembers which meetings were deleted.</summary>
public sealed class FakeMeetingGateway : SafePermit.Web.Controllers.IMeetingGateway
{
    public bool Configured => true;
    public static readonly System.Collections.Concurrent.ConcurrentBag<string> Deleted = [];

    public Task<SafePermit.Web.Controllers.MeetingResult> CreateAsync(string topic, DateTime startsAtUtc, int durationMinutes, CancellationToken cancel)
    {
        var id = "zm_" + Guid.NewGuid().ToString("N")[..12];
        return Task.FromResult(new SafePermit.Web.Controllers.MeetingResult(id, "https://zoom.test/j/" + id));
    }

    public Task DeleteAsync(string meetingId, CancellationToken cancel) { Deleted.Add(meetingId); return Task.CompletedTask; }
}

/// <summary>MOCK mail provider: records what would have been sent and can be told to fail, so delivery, retry and redaction are tested without a real SMTP service.</summary>
public sealed class FakeEmailSender : SafePermit.Web.Email.IEmailSender
{
    public bool Configured => true;
    public static readonly System.Collections.Concurrent.ConcurrentQueue<SafePermit.Web.Email.EmailMessage> Sent = new();
    /// <summary>address (lower case) -> failure to raise: "transient", "permanent", "timeout"</summary>
    public static readonly System.Collections.Concurrent.ConcurrentDictionary<string, string> Failures = new();

    public Task SendAsync(SafePermit.Web.Email.EmailMessage message, CancellationToken cancel)
    {
        if (Failures.TryGetValue(message.To.ToLowerInvariant(), out var failure))
            throw failure switch { "permanent" => new SafePermit.Web.Email.EmailSendException("recipient-refused", true), "timeout" => new SafePermit.Web.Email.EmailSendException("timeout", false), _ => new SafePermit.Web.Email.EmailSendException("smtp-error", false) };
        Sent.Enqueue(message);
        return Task.CompletedTask;
    }

    public static List<SafePermit.Web.Email.EmailMessage> To(string address) => Sent.Where(m => m.To.Equals(address, StringComparison.OrdinalIgnoreCase)).ToList();
}
