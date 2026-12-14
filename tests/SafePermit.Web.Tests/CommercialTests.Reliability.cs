using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Web.Commercial;

namespace SafePermit.Web.Tests;

/// <summary>
/// Phase 10, stage A: payment reliability. EVERYTHING HERE USES MOCKS: FakePaymentGateway stands in for Stripe (its "provider state" is set by the test) and webhooks are signed
/// with the fixture secret. Passing proves the server logic (reconciliation, idempotency, state guards, concurrency), not that Stripe itself behaves this way:
/// that is stage B (docs/deployment/INTEGRATION-TESTING.md).
/// </summary>
public sealed partial class CommercialTests
{
    private async Task<(string InvoiceId, string SessionId, HttpClient Owner, HttpClient Admin)> OpenCheckoutAsync(string currency = "USD", string total = "1200.00")
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync(currency, total);
        var session = await StartCheckoutAsync(admin, invoiceId);
        return (invoiceId, session, owner, admin);
    }

    private async Task<int> PaymentsOfAsync(string invoiceId)
    {
        using var scope = app.Services.CreateScope();
        return await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Payments.CountAsync(p => p.InvoiceId == invoiceId);
    }

    private async Task<string> InvoiceStatusAsync(HttpClient admin) => (await JsonAsync(await admin.GetAsync("/api/billing"))).GetProperty("invoices")[0].GetProperty("status").GetString()!;

    private async Task<JsonElement> ReconcileAsync(HttpClient owner)
    {
        var response = await SendAsync(owner, HttpMethod.Post, "/api/owner/payments/reconcile", new { });
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await JsonAsync(response);
    }

    private static string Pi() => "pi_" + Guid.NewGuid().ToString("N");

    private async Task<int> ReconcileAllNowAsync()
    {
        using var scope = app.Services.CreateScope();
        return (await scope.ServiceProvider.GetRequiredService<PaymentService>().ReconcileAsync(null, TimeSpan.Zero, default)).Applied;
    }

    // ---------------------------------------------------------------- missing and delayed webhooks

    [Fact]
    public async Task A_missed_webhook_is_healed_by_reconciliation_exactly_once()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        FakePaymentGateway.MarkPaid(session, Pi()); // MOCK: the provider took the payment, no webhook ever arrived
        Assert.Equal("issued", await InvoiceStatusAsync(admin));
        var summary = await ReconcileAsync(owner);
        Assert.True(summary.GetProperty("applied").GetInt32() >= 1);
        Assert.Equal("paid", await InvoiceStatusAsync(admin));
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
        // Running it again, and a late webhook for the same session, change nothing.
        await ReconcileAsync(owner);
        var late = await WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000));
        Assert.Equal("ignored", (await JsonAsync(late)).GetProperty("status").GetString());
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
        var audit = (await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"))).GetProperty("audit").EnumerateArray().Where(a => a.GetProperty("entityId").GetString() != null && a.GetProperty("type").GetString() == "ONLINE_PAYMENT_CONFIRMED").ToList();
        Assert.Contains(audit, a => a.GetProperty("actor").GetString() == PaymentService.ReconcileActor && a.GetProperty("note").GetString()!.Contains("no webhook had arrived"));
    }

    [Fact]
    public async Task A_delayed_webhook_after_an_unpaid_reconciliation_still_settles_once()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        var first = await ReconcileAsync(owner); // MOCK provider: still open and unpaid
        Assert.Equal(0, first.GetProperty("applied").GetInt32());
        Assert.Equal("issued", await InvoiceStatusAsync(admin));
        var applied = await WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000));
        Assert.Equal("applied", (await JsonAsync(applied)).GetProperty("status").GetString());
        FakePaymentGateway.MarkPaid(session, Pi());
        await ReconcileAsync(owner); // the session is COMPLETED now, so it is no longer asked about
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
        Assert.Equal("paid", await InvoiceStatusAsync(admin));
    }

    [Fact]
    public async Task The_Admin_return_page_can_ask_for_a_check_but_only_for_their_own_invoice()
    {
        var (invoiceId, session, _, admin) = await OpenCheckoutAsync();
        var (stranger, _) = await CompanyAdminAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(stranger, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/refresh")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app.NewClient(), HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/refresh")).StatusCode);
        var before = await JsonAsync(await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/refresh"));
        Assert.Equal("issued", before.GetProperty("status").GetString());
        FakePaymentGateway.MarkPaid(session, Pi());
        var after = await JsonAsync(await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/refresh"));
        Assert.Equal("paid", after.GetProperty("status").GetString());
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
    }

    [Fact]
    public async Task Only_the_platform_owner_can_run_a_full_reconciliation()
    {
        var (admin, _) = await CompanyAdminAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(admin, HttpMethod.Post, "/api/owner/payments/reconcile", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app.NewClient(), HttpMethod.Post, "/api/owner/payments/reconcile", new { })).StatusCode);
    }

    // ---------------------------------------------------------------- wrong values, expiry, late payment

    [Fact]
    public async Task Reconciliation_rejects_a_session_whose_amount_or_currency_differs_and_audits_it_once()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        FakePaymentGateway.MarkPaid(session, Pi(), amount: 100);                       // MOCK: provider reports a different amount
        var run1 = await ReconcileAsync(owner); var run2 = await ReconcileAsync(owner);
        Assert.True(run1.GetProperty("rejected").GetInt32() >= 1); Assert.True(run2.GetProperty("rejected").GetInt32() >= 1);
        FakePaymentGateway.MarkPaid(session, Pi(), amount: 120000, currency: "jod");     // and a different currency
        await ReconcileAsync(owner);
        Assert.Equal("issued", await InvoiceStatusAsync(admin));
        Assert.Equal(0, await PaymentsOfAsync(invoiceId));
        var rejections = (await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"))).GetProperty("audit").EnumerateArray().Where(a => a.GetProperty("type").GetString() == "ONLINE_PAYMENT_REJECTED" && a.GetProperty("entityId").GetString() == invoiceId).ToList();
        Assert.Equal(2, rejections.Count); // one per distinct reason, not one per run
    }

    [Fact]
    public async Task An_expired_session_is_closed_a_late_paid_event_still_counts_and_a_settled_session_is_never_reopened()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        FakePaymentGateway.MarkExpired(session);                                         // MOCK: the checkout page expired unpaid
        var expired = await ReconcileAsync(owner);
        Assert.True(expired.GetProperty("expired").GetInt32() >= 1);
        using (var scope = app.Services.CreateScope())
            Assert.Equal("EXPIRED", await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().PaymentCheckoutSessions.Where(s => s.ProviderSessionId == session).Select(s => s.Status).SingleAsync());
        // The customer still managed to pay on a stale tab: the provider confirms it, so the invoice is settled.
        var late = await WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000));
        Assert.Equal("applied", (await JsonAsync(late)).GetProperty("status").GetString());
        Assert.Equal("paid", await InvoiceStatusAsync(admin));
        // An "expired" event after settlement does not undo it.
        var expiredEvent = await WebhookAsync(app.NewClient(), new { id = "evt_" + Guid.NewGuid().ToString("N"), type = "checkout.session.expired", data = new { @object = new { id = session } } });
        Assert.Equal("ignored", (await JsonAsync(expiredEvent)).GetProperty("status").GetString());
        using var scope2 = app.Services.CreateScope();
        Assert.Equal("COMPLETED", await scope2.ServiceProvider.GetRequiredService<SafePermitDbContext>().PaymentCheckoutSessions.Where(s => s.ProviderSessionId == session).Select(s => s.Status).SingleAsync());
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
    }

    // ---------------------------------------------------------------- provider failures

    [Fact]
    public async Task A_provider_error_or_timeout_on_one_session_is_counted_and_does_not_block_the_others()
    {
        var a = await OpenCheckoutAsync(); var b = await OpenCheckoutAsync(); var c = await OpenCheckoutAsync();
        FakePaymentGateway.Failures[a.SessionId] = "timeout";                            // MOCK: provider times out
        FakePaymentGateway.Failures[b.SessionId] = "error";                              // MOCK: provider answers 5xx
        FakePaymentGateway.MarkPaid(a.SessionId, Pi()); FakePaymentGateway.MarkPaid(b.SessionId, Pi()); FakePaymentGateway.MarkPaid(c.SessionId, Pi());
        var summary = await ReconcileAsync(c.Owner);
        Assert.True(summary.GetProperty("errors").GetInt32() >= 2);
        Assert.Equal("issued", await InvoiceStatusAsync(a.Admin)); Assert.Equal("issued", await InvoiceStatusAsync(b.Admin));
        Assert.Equal("paid", await InvoiceStatusAsync(c.Admin));
        FakePaymentGateway.Failures.TryRemove(a.SessionId, out _); FakePaymentGateway.Failures.TryRemove(b.SessionId, out _);
        await ReconcileAsync(c.Owner);                                                   // the provider is back: the next run heals both
        Assert.Equal("paid", await InvoiceStatusAsync(a.Admin)); Assert.Equal("paid", await InvoiceStatusAsync(b.Admin));
    }

    // ---------------------------------------------------------------- idempotency and concurrency

    [Fact]
    public async Task Racing_checkout_requests_neither_fail_nor_store_a_session_twice()
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout")));
        Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        using var scope = app.Services.CreateScope();
        var ids = await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().PaymentCheckoutSessions.Where(s => s.InvoiceId == invoiceId).Select(s => s.ProviderSessionId).ToListAsync();
        Assert.NotEmpty(ids); Assert.Equal(ids.Count, ids.Distinct().Count());
        Assert.True(owner is not null);
    }

    [Fact]
    public async Task Webhooks_reconciliations_and_a_bank_transfer_racing_for_one_invoice_settle_it_exactly_once_without_server_errors()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        FakePaymentGateway.MarkPaid(session, Pi());
        var tasks = new List<Task<HttpResponseMessage>>();
        for (var i = 0; i < 3; i++) tasks.Add(WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000)));            // three different events, same session
        for (var i = 0; i < 2; i++) tasks.Add(SendAsync(owner, HttpMethod.Post, "/api/owner/payments/reconcile", new { }));
        tasks.Add(SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/refresh"));
        tasks.Add(SendAsync(owner, HttpMethod.Post, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-RACE-" + Guid.NewGuid().ToString("N")[..8], note = "Received in the bank account.", paidDate = Day(0) }, Id()));
        var responses = await Task.WhenAll(tasks);
        Assert.All(responses, r => Assert.True((int)r.StatusCode < 500 || r == responses[^1], $"server error {(int)r.StatusCode}"));
        Assert.True((int)responses[^1].StatusCode is 200 or 409, "the transfer either won or was refused cleanly");
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
        Assert.Equal("paid", await InvoiceStatusAsync(admin));
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(1, await db.Invoices.CountAsync(i => i.Id == invoiceId && i.Status == "PAID"));
    }

    [Fact]
    public async Task A_settled_invoice_cannot_be_settled_again_by_any_path()
    {
        var (invoiceId, session, owner, admin) = await OpenCheckoutAsync();
        var first = await WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000));
        Assert.Equal("applied", (await JsonAsync(first)).GetProperty("status").GetString());
        // A second checkout cannot even be opened, and a second paid session (a customer paying twice) is rejected for refund review.
        Assert.Equal("INVOICE_NOT_PAYABLE", await (await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout")).ErrorCodeAsync());
        Assert.Equal("INVALID_TRANSITION", await (await SendAsync(owner, HttpMethod.Post, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-AGAIN-1", note = "A transfer after the card payment.", paidDate = Day(0) }, Id())).ErrorCodeAsync());
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var second = new SafePermit.Data.Entities.PaymentCheckoutSession { InvoiceId = invoiceId, ProviderSessionId = "cs_test_second_" + Guid.NewGuid().ToString("N"), AmountMinor = 120000, Currency = "USD", RequestedBy = "test" };
        db.PaymentCheckoutSessions.Add(second); await db.SaveChangesAsync();
        var duplicate = await WebhookAsync(app.NewClient(), Completed("evt_" + Guid.NewGuid().ToString("N"), second.ProviderSessionId, invoiceId, 120000));
        Assert.Equal("rejected", (await JsonAsync(duplicate)).GetProperty("status").GetString());
        Assert.Equal(1, await PaymentsOfAsync(invoiceId));
    }
}
