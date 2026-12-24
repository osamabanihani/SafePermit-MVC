using System.Net;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Web.Email;

namespace SafePermit.Web.Tests;

/// <summary>Phase 11: invoice and payment mails. The mail provider is a MOCK (FakeEmailSender).</summary>
public sealed partial class CommercialTests
{
    private async Task FlushMailAsync()
    {
        for (var i = 0; i < 2000; i++)   // everything that is due: the shared database may hold thousands from earlier tests
        {
            using var scope = app.Services.CreateScope();
            var (sent, retrying, dead) = await scope.ServiceProvider.GetRequiredService<EmailDispatcher>().DispatchDueAsync(100, default);
            if (sent + retrying + dead == 0) break;
        }
    }

    private static async Task<string> InvoiceNumberAsync(HttpClient owner, string invoiceId) =>
        (await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"))).GetProperty("invoices").EnumerateArray().Single(i => i.GetProperty("id").GetString() == invoiceId).GetProperty("number").GetString()!;

    private static List<EmailMessage> About(string number) => FakeEmailSender.Sent.Where(m => m.Subject.Contains(number) || m.Body.Contains(number)).ToList();

    [Fact]
    public async Task Issuing_an_invoice_sends_nothing_and_the_owner_can_email_it_once_per_request_without_calling_it_a_tax_invoice()
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var number = await InvoiceNumberAsync(owner, invoiceId);
        await FlushMailAsync();
        Assert.Empty(About(number));                                                              // issuing is silent

        var key = Id();
        var queued = await SendAsync(owner, HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { }, key);
        Assert.Equal(HttpStatusCode.Accepted, queued.StatusCode);
        Assert.Equal("queued", (await JsonAsync(queued)).GetProperty("status").GetString());
        Assert.Equal("already-queued", (await JsonAsync(await SendAsync(owner, HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { }, key))).GetProperty("status").GetString());
        await FlushMailAsync();
        var mail = Assert.Single(About(number));
        Assert.Equal("ap@acme.test", mail.To);
        Assert.Contains("1200.00 USD", mail.Body); Assert.Contains("not a tax invoice", mail.Body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Tax invoice:", mail.Body); Assert.DoesNotContain("VAT", mail.Body);

        Assert.Equal("queued", (await JsonAsync(await SendAsync(owner, HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { }, Id()))).GetProperty("status").GetString()); // a new key is a deliberate resend
        await FlushMailAsync();
        Assert.Equal(2, About(number).Count);
        Assert.True(admin is not null);
    }

    [Fact]
    public async Task Emailing_an_invoice_is_owner_only_and_validated()
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(admin, HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { }, Id())).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app.NewClient(), HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { }, Id())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(owner, HttpMethod.Post, $"/api/owner/invoices/{Guid.NewGuid()}/email", new { }, Id())).StatusCode);
        Assert.Equal("INVALID_IDEMPOTENCY_KEY", await (await SendAsync(owner, HttpMethod.Post, $"/api/owner/invoices/{invoiceId}/email", new { })).ErrorCodeAsync());
    }

    [Fact]
    public async Task A_confirmed_online_payment_mails_the_customer_contact_once_even_when_the_event_repeats()
    {
        var (invoiceId, session, owner, _) = await OpenCheckoutAsync();
        var number = await InvoiceNumberAsync(owner, invoiceId);
        var evt = Completed("evt_" + Guid.NewGuid().ToString("N"), session, invoiceId, 120000);
        Assert.Equal("applied", (await JsonAsync(await WebhookAsync(app.NewClient(), evt))).GetProperty("status").GetString());
        await WebhookAsync(app.NewClient(), evt);                                                  // redelivery
        FakePaymentGateway.MarkPaid(session, Pi());
        await ReconcileAsync(owner);
        await FlushMailAsync();
        var mails = FakeEmailSender.Sent.Where(m => m.Subject.Contains("Payment received") && m.Subject.Contains(number)).ToList();
        var mail = Assert.Single(mails);
        Assert.Equal("ap@acme.test", mail.To); Assert.Contains("1200.00 USD", mail.Body); Assert.Contains("not a tax invoice", mail.Body, StringComparison.OrdinalIgnoreCase);
    }
}
