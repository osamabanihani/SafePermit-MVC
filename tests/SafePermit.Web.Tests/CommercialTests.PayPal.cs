using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using SafePermit.Data;
using SafePermit.Web.Commercial;
using SafePermit.Web.Security;

namespace SafePermit.Web.Tests;

/// <summary>
/// PayPal online payment. EVERYTHING HERE USES A FAKE: <see cref="FakePayPalGateway"/> stands in for PayPal (its order state is set by the test), so no PayPal account, sandbox or network is involved.
/// The rules under test are the server's: an approved order is captured only while the invoice can still take the payment, only a COMPLETED capture settles it, and what a webhook says is never trusted.
/// </summary>
public sealed partial class CommercialTests
{
    private sealed class FakePayPalGateway : IPaymentGateway, IPayPalWebhookVerifier
    {
        public string Provider => "PAYPAL";
        public bool Configured => true;
        public readonly Dictionary<string, ProviderSession> Orders = new();
        public readonly List<string> Captured = [];
        public string CaptureStatus = "paid";       // what a capture reports: "paid" (COMPLETED) or "unpaid" (PENDING)
        public bool Verifies = true, Down;
        public Task<CheckoutSessionResult> CreateCheckoutAsync(CheckoutRequest r, CancellationToken cancel)
        {
            var id = "PPORDER" + Guid.NewGuid().ToString("N")[..12].ToUpperInvariant();
            Orders[id] = new ProviderSession(id, "open", "unpaid", r.AmountMinor, r.Currency.ToLowerInvariant(), r.InvoiceId, null);
            return Task.FromResult(new CheckoutSessionResult(id, "https://www.sandbox.paypal.test/checkoutnow?token=" + id));
        }
        public Task<ProviderSession> GetCheckoutAsync(string sessionId, CancellationToken cancel) =>
            Down ? throw new CommercialException("PAYMENT_PROVIDER_ERROR", 502) : Task.FromResult(Orders[sessionId]);
        public Task<ProviderSession> CaptureAsync(string sessionId, CancellationToken cancel)
        {
            Captured.Add(sessionId);
            return Task.FromResult(Orders[sessionId] = Orders[sessionId] with { Status = "complete", PaymentStatus = CaptureStatus, PaymentIntent = "CAP" + Guid.NewGuid().ToString("N")[..10].ToUpperInvariant() });
        }
        public Task<bool> VerifyWebhookAsync(string rawBody, Func<string, string?> header, CancellationToken cancel) => Task.FromResult(Verifies);
        public void Approve(string id) => Orders[id] = Orders[id] with { Status = "approved" };
    }

    private static PaymentService PayPalPayments(IServiceScope scope, FakePayPalGateway paypal, string active = "PAYPAL")
    {
        var sp = scope.ServiceProvider;
        var configuration = new ConfigurationBuilder().AddConfiguration(sp.GetRequiredService<IConfiguration>()).AddInMemoryCollection(new Dictionary<string, string?> { ["Payments:ActiveProvider"] = active }).Build();
        return new PaymentService(sp.GetRequiredService<SafePermitDbContext>(), [paypal, new FakePaymentGateway()], sp.GetRequiredService<CommercialService>(), configuration,
            sp.GetRequiredService<ILogger<PaymentService>>(), sp.GetRequiredService<SafePermit.Web.Email.EmailNotifier>());
    }

    private static string PayPalEvent(string type, string orderId, bool captureLinks = false) => captureLinks
        ? JsonSerializer.Serialize(new { id = "WH-" + Guid.NewGuid().ToString("N"), event_type = type, resource = new { id = "CAPX", status = "COMPLETED", links = new[] { new { rel = "up", href = "https://api.sandbox.paypal.test/v2/checkout/orders/" + orderId } } } })
        : JsonSerializer.Serialize(new { id = "WH-" + Guid.NewGuid().ToString("N"), event_type = type, resource = new { id = orderId } });

    private async Task<(string Key, string InvoiceId)> PayableInvoiceAsync()
    {
        var (_, _, adminId, invoiceId, _, _) = await IssuedInvoiceAsync();
        return (CommercialService.BillingKeyOf(adminId), invoiceId);
    }

    [Fact]
    public async Task A_paypal_checkout_is_stored_as_paypal_and_pays_nothing_until_the_order_is_approved_and_captured()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        Assert.True(payments.CanPayOnline("USD")); Assert.False(payments.CanPayOnline("JOD"));      // PayPal is offered for USD only unless configured otherwise
        Assert.Equal("PAYPAL", payments.ActiveProviderName);
        var started = await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        Assert.StartsWith("https://www.sandbox.paypal.test/checkoutnow?token=", started.Url);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var session = await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId);
        Assert.Equal("PAYPAL", session.Provider); Assert.Equal("OPEN", session.Status);
        // The customer has not approved yet: checking changes nothing and nothing is captured.
        var open = await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Equal(1, open.Checked); Assert.Equal(0, open.Applied); Assert.Empty(paypal.Captured);
        Assert.Equal("ISSUED", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
    }

    [Fact]
    public async Task An_approved_order_is_captured_once_and_a_completed_capture_pays_the_invoice_as_paypal()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        paypal.Approve(order);
        var first = await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Equal(1, first.Applied);
        Assert.Equal([order], paypal.Captured);
        var payment = await db.Payments.AsNoTracking().SingleAsync(p => p.InvoiceId == invoiceId);
        Assert.Equal("ONLINE_PAYPAL", payment.Method); Assert.StartsWith("CAP", payment.ProviderRef); Assert.Equal(payment.ProviderRef, payment.Reference);
        Assert.Equal("PAID", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        Assert.Equal("COMPLETED", (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.ProviderSessionId == order)).Status);
        // A second check finds nothing open: no second capture, no second payment.
        var again = await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Equal(0, again.Checked); Assert.Single(paypal.Captured);
        Assert.Equal(1, await db.Payments.CountAsync(p => p.InvoiceId == invoiceId));
        // The invoice can no longer be paid by any route.
        await Assert.ThrowsAsync<CommercialException>(() => payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default));
    }

    [Fact]
    public async Task A_pending_capture_does_not_pay_the_invoice_until_paypal_says_completed()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway { CaptureStatus = "unpaid" }; var payments = PayPalPayments(scope, paypal);
        await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        paypal.Approve(order);
        var pending = await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Equal(0, pending.Applied);
        Assert.Equal("ISSUED", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        Assert.Equal("OPEN", (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.ProviderSessionId == order)).Status);
        paypal.Orders[order] = paypal.Orders[order] with { PaymentStatus = "paid" };                // MOCK: PayPal later reports the capture COMPLETED
        Assert.Equal(1, (await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default)).Applied);
        Assert.Equal("PAID", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        Assert.Single(paypal.Captured);                                                              // the order was captured once, never again
    }

    [Fact]
    public async Task An_approved_order_that_does_not_match_the_invoice_is_never_captured_and_a_wrong_completed_capture_is_rejected()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        foreach (var wrong in new[] { paypal.Orders[order] with { Status = "approved", AmountTotal = 100 }, paypal.Orders[order] with { Status = "approved", Currency = "jod" },
                     paypal.Orders[order] with { Status = "approved", ClientReferenceId = "another-invoice" } })
        {
            paypal.Orders[order] = wrong;
            await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        }
        Assert.Empty(paypal.Captured);                                                               // no money moved for an order that does not match
        Assert.Equal("ISSUED", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        // PayPal itself reports a COMPLETED capture of a different amount: the server rejects it and pays nothing.
        paypal.Orders[order] = paypal.Orders[order] with { Status = "complete", PaymentStatus = "paid", AmountTotal = 100, Currency = "usd", ClientReferenceId = invoiceId, PaymentIntent = "CAPWRONG0001" };
        var rejected = await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Equal(1, rejected.Rejected);
        Assert.Equal("ISSUED", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        Assert.Equal(0, await db.Payments.CountAsync(p => p.InvoiceId == invoiceId));
    }

    [Fact]
    public async Task An_approved_order_is_left_uncaptured_when_the_invoice_was_already_paid_another_way()
    {
        var (owner, admin, adminId, invoiceId, _, _) = await IssuedInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        await payments.StartCheckoutAsync(CommercialService.BillingKeyOf(adminId), invoiceId, "https://permits.fixture.test", "account:test", default);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        await OkAsync(owner, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-REF-0001", note = "Transfer checked against the statement.", paidDate = Day(0) }, Guid.NewGuid().ToString());
        paypal.Approve(order);
        await payments.ReconcileAsync(invoiceId, TimeSpan.Zero, default);
        Assert.Empty(paypal.Captured);                                                               // the customer's PayPal balance is not touched for an invoice that cannot take it
        var payment = await db.Payments.AsNoTracking().SingleAsync(p => p.InvoiceId == invoiceId);
        Assert.Equal("BANK_TRANSFER", payment.Method);
    }

    [Fact]
    public async Task A_paypal_webhook_is_verified_by_paypal_and_only_prompts_the_server_to_ask_paypal()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        // Not from PayPal (verification fails): nothing happens, even though the body names a real order.
        paypal.Approve(order); paypal.Verifies = false;
        Assert.Equal(PaymentService.WebhookResult.BadSignature, await payments.HandlePayPalWebhookAsync(PayPalEvent("CHECKOUT.ORDER.APPROVED", order), _ => null, default));
        Assert.Empty(paypal.Captured); Assert.Equal(0, await db.PaymentWebhookEvents.CountAsync(e => e.Provider == "PAYPAL"));
        // Unreadable bodies are refused without calling anyone.
        Assert.Equal(PaymentService.WebhookResult.BadPayload, await payments.HandlePayPalWebhookAsync("not json", _ => null, default));
        Assert.Equal(PaymentService.WebhookResult.BadPayload, await payments.HandlePayPalWebhookAsync("{\"id\":\"x\"}", _ => null, default));
        // PayPal is down when the verified event arrives: the caller is told to retry and the event is not stored as handled.
        paypal.Verifies = true; paypal.Down = true;
        var approved = PayPalEvent("CHECKOUT.ORDER.APPROVED", order);
        Assert.Equal(PaymentService.WebhookResult.TryLater, await payments.HandlePayPalWebhookAsync(approved, _ => null, default));
        Assert.Equal(0, await db.PaymentWebhookEvents.CountAsync(e => e.Provider == "PAYPAL"));
        // Verified and PayPal answering: the approved order is captured and paid; redelivery is a no-op.
        paypal.Down = false;
        Assert.Equal(PaymentService.WebhookResult.Applied, await payments.HandlePayPalWebhookAsync(approved, _ => null, default));
        Assert.Equal("PAID", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == invoiceId)).Status);
        Assert.Equal(PaymentService.WebhookResult.Duplicate, await payments.HandlePayPalWebhookAsync(approved, _ => null, default));
        Assert.Single(paypal.Captured); Assert.Equal(1, await db.Payments.CountAsync(p => p.InvoiceId == invoiceId));
        // An event for an order we never opened, and an event type we do not use, are recorded as ignored.
        Assert.Equal(PaymentService.WebhookResult.Ignored, await payments.HandlePayPalWebhookAsync(PayPalEvent("PAYMENT.CAPTURE.COMPLETED", "PPORDERUNKNOWN", true), _ => null, default));
        Assert.Equal(PaymentService.WebhookResult.Ignored, await payments.HandlePayPalWebhookAsync(PayPalEvent("BILLING.PLAN.CREATED", order), _ => null, default));
    }

    [Fact]
    public async Task A_capture_completed_event_finds_its_order_from_the_capture_link()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default);
        var order = (await db.PaymentCheckoutSessions.AsNoTracking().SingleAsync(s => s.InvoiceId == invoiceId)).ProviderSessionId;
        paypal.Orders[order] = paypal.Orders[order] with { Status = "complete", PaymentStatus = "paid", PaymentIntent = "CAPLINK00001" };   // MOCK: the capture was made elsewhere and PayPal now reports it COMPLETED
        Assert.Equal(PaymentService.WebhookResult.Applied, await payments.HandlePayPalWebhookAsync(PayPalEvent("PAYMENT.CAPTURE.COMPLETED", order, true), _ => null, default));
        Assert.Equal("CAPLINK00001", (await db.Payments.AsNoTracking().SingleAsync(p => p.InvoiceId == invoiceId)).Reference);
        Assert.Empty(paypal.Captured);
    }

    [Fact]
    public async Task PayPal_checkout_fails_closed_while_its_migration_is_not_applied_and_calls_nobody()
    {
        var (key, invoiceId) = await PayableInvoiceAsync();
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway(); var payments = PayPalPayments(scope, paypal);
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var id = SafePermit.Data.Migrations.AddPayPalPayments.Id;
        var version = await db.Database.SqlQueryRaw<string>("SELECT ProductVersion AS [Value] FROM dbo.__EFMigrationsHistory WHERE MigrationId = {0}", id).SingleAsync();
        await db.Database.ExecuteSqlRawAsync("DELETE FROM dbo.__EFMigrationsHistory WHERE MigrationId = {0}", id);   // this disposable test database only
        try
        {
            var error = await Assert.ThrowsAsync<CommercialException>(() => payments.StartCheckoutAsync(key, invoiceId, "https://permits.fixture.test", "account:test", default));
            Assert.Equal("PAYMENT_PROVIDER_NOT_READY", error.Code); Assert.Empty(paypal.Orders);
            Assert.Equal(0, await db.PaymentCheckoutSessions.CountAsync(s => s.InvoiceId == invoiceId));
        }
        finally { await db.Database.ExecuteSqlRawAsync("INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion) VALUES ({0}, {1})", id, version); }
    }

    [Fact]
    public async Task Stripe_stays_the_default_provider_and_the_active_provider_setting_chooses_between_them()
    {
        using var scope = app.Services.CreateScope();
        var paypal = new FakePayPalGateway();
        Assert.Equal("STRIPE", PayPalPayments(scope, paypal, "").ActiveProviderName);                // both configured and nothing chosen: Stripe, as before PayPal existed
        Assert.Equal("PAYPAL", PayPalPayments(scope, paypal, "paypal").ActiveProviderName);
        Assert.Equal("STRIPE", PayPalPayments(scope, paypal, "STRIPE").ActiveProviderName);
        Assert.Null(PayPalPayments(scope, paypal, "SOMETHING").ActiveProviderName);                  // an unknown choice switches online payment off rather than guessing
    }

    [Fact]
    public void PayPal_amounts_convert_between_minor_units_and_decimal_strings_exactly()
    {
        Assert.Equal("1200.00", PayPalAmount.ToDecimalString(120000, "USD")); Assert.Equal("0.05", PayPalAmount.ToDecimalString(5, "USD")); Assert.Equal("900.500", PayPalAmount.ToDecimalString(900500, "JOD"));
        Assert.Equal(120000, PayPalAmount.ToMinor("1200.00", "usd")); Assert.Equal(120000, PayPalAmount.ToMinor("1200", "usd")); Assert.Equal(5, PayPalAmount.ToMinor("0.05", "USD"));
        Assert.Null(PayPalAmount.ToMinor("1200.005", "USD")); Assert.Null(PayPalAmount.ToMinor("-1.00", "USD")); Assert.Null(PayPalAmount.ToMinor("abc", "USD")); Assert.Null(PayPalAmount.ToMinor("", "USD")); Assert.Null(PayPalAmount.ToMinor(null, "USD"));
    }

    [Theory]
    [InlineData("CREATED", "open", "unpaid")]
    [InlineData("PAYER_ACTION_REQUIRED", "open", "unpaid")]
    [InlineData("APPROVED", "approved", "unpaid")]
    [InlineData("VOIDED", "expired", "unpaid")]
    public void A_paypal_order_is_read_into_the_provider_neutral_states(string status, string session, string payment)
    {
        using var json = JsonDocument.Parse("{\"id\":\"ORD1\",\"status\":\"" + status + "\",\"purchase_units\":[{\"custom_id\":\"inv-1\",\"amount\":{\"currency_code\":\"USD\",\"value\":\"12.50\"}}]}");
        var read = PayPalGateway.ToSession(json.RootElement, "ORD1");
        Assert.Equal((session, payment, 1250L, "usd", "inv-1", null), (read.Status, read.PaymentStatus, read.AmountTotal, read.Currency, read.ClientReferenceId, read.PaymentIntent));
        Assert.Throws<CommercialException>(() => PayPalGateway.ToSession(json.RootElement, "OTHER"));    // an answer about another order is never accepted
    }

    [Theory]
    [InlineData("COMPLETED", "paid")]
    [InlineData("PENDING", "unpaid")]
    [InlineData("DECLINED", "unpaid")]
    public void Only_a_completed_capture_of_a_completed_order_reads_as_paid(string capture, string payment)
    {
        using var json = JsonDocument.Parse("{\"id\":\"ORD1\",\"status\":\"COMPLETED\",\"purchase_units\":[{\"custom_id\":\"inv-1\",\"amount\":{\"currency_code\":\"USD\",\"value\":\"12.50\"},\"payments\":{\"captures\":[{\"id\":\"CAP9\",\"status\":\""
            + capture + "\",\"amount\":{\"currency_code\":\"USD\",\"value\":\"12.50\"},\"custom_id\":\"inv-1\"}]}}]}");
        var read = PayPalGateway.ToSession(json.RootElement, "ORD1");
        Assert.Equal(("complete", payment, "CAP9"), (read.Status, read.PaymentStatus, read.PaymentIntent));
    }

    [Fact]
    public void The_configuration_check_refuses_unsafe_paypal_settings_and_keeps_secrets_out_of_its_messages()
    {
        IConfiguration Config(params (string, string?)[] values) => new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>(values.Select(v => new KeyValuePair<string, string?>(v.Item1, v.Item2))) { ["ConnectionStrings:SafePermit"] = "Server=x;Database=y" }).Build();
        IEnumerable<CheckIssue> Errors(IConfiguration c) => ConfigurationCheck.Run(c, "Development").Where(i => i.Level == CheckLevel.Error && i.Key.StartsWith("Payments:", StringComparison.Ordinal));
        Assert.DoesNotContain(Errors(Config(("Payments:PayPal:Enabled", "false"))), _ => true);                                              // off: silent
        Assert.Contains(Errors(Config(("Payments:PayPal:Enabled", "true"), ("Payments:PayPal:ClientId", "id"))), i => i.Key == "Payments:PayPal");   // enabled without the whole credential set
        var complete = new[] { ("Payments:PayPal:Enabled", "true"), ("Payments:PayPal:ClientId", "id"), ("Payments:PayPal:ClientSecret", "very-secret-value"), ("Payments:PayPal:WebhookId", "WH") };
        Assert.Empty(Errors(Config(complete)));
        Assert.Contains(Errors(Config([.. complete, ("Payments:PayPal:Environment", "Live")])), i => i.Key == "Payments:PayPal:Environment");   // live needs AllowLiveKeys
        Assert.Empty(Errors(Config([.. complete, ("Payments:PayPal:Environment", "Live"), ("Payments:AllowLiveKeys", "true")])));
        Assert.Contains(Errors(Config([.. complete, ("Payments:PayPal:Environment", "Production")])), i => i.Key == "Payments:PayPal:Environment");
        Assert.Contains(Errors(Config([.. complete, ("Payments:PayPal:ApiBase", "https://api.example.com")])), i => i.Key == "Payments:PayPal:ApiBase");   // only a local stand-in may replace PayPal's address
        Assert.Empty(Errors(Config([.. complete, ("Payments:PayPal:ApiBase", "http://127.0.0.1:5999")])));
        Assert.Contains(Errors(Config(("Payments:ActiveProvider", "SQUARE"))), i => i.Key == "Payments:ActiveProvider");
        Assert.DoesNotContain(ConfigurationCheck.Run(Config([.. complete, ("Payments:PayPal:Environment", "Live")]), "Development"), i => i.Message.Contains("very-secret-value"));
    }
}
