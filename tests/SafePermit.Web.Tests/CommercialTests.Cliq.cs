using System.Net;
using System.Text.Json;

namespace SafePermit.Web.Tests;

/// <summary>CliQ payment requests through the JoPACC sandbox (the gateway is a MOCK). A request or a status answer never pays an invoice.</summary>
public sealed partial class CommercialTests
{
    [Fact]
    public async Task A_cliq_request_is_sent_for_the_exact_server_amount_and_never_pays_the_invoice()
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync("JOD", "50.000");
        var billing = await JsonAsync(await admin.GetAsync("/api/billing"));
        Assert.True(billing.GetProperty("cliqPayments").GetBoolean());
        Assert.True(billing.GetProperty("invoices")[0].GetProperty("canPayCliq").GetBoolean());

        var response = await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/cliq");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var started = await JsonAsync(response);
        Assert.False(started.GetProperty("settlementVerified").GetBoolean());
        Assert.Equal("50.000", started.GetProperty("amount").GetString());
        Assert.Equal("JOD", started.GetProperty("currency").GetString());
        var asked = FakeCliqGateway.Requests.Single(r => r.Reference == started.GetProperty("reference").GetString());
        Assert.Equal(50000, asked.AmountMinor); Assert.True(asked.Reference.Length <= 35);

        var messageId = started.GetProperty("messageId").GetString()!;
        var status = await JsonAsync(await admin.GetAsync($"/api/billing/invoices/{invoiceId}/cliq/{messageId}"));
        Assert.Equal("ACCEPTED", status.GetProperty("status").GetString()); Assert.False(status.GetProperty("settlementVerified").GetBoolean());

        var after = await JsonAsync(await admin.GetAsync("/api/billing"));
        Assert.Equal("issued", after.GetProperty("invoices")[0].GetProperty("status").GetString()); // nothing was paid
        Assert.Contains("CLIQ_REQUEST_SENT", await owner.GetStringAsync("/api/owner/commercial-snapshot"));
    }

    [Fact]
    public async Task A_cliq_request_is_refused_for_other_currencies_other_companies_other_roles_and_visitors()
    {
        var (_, usdAdmin, _, usdInvoice, _, _) = await IssuedInvoiceAsync("USD", "1200.00");
        Assert.False((await JsonAsync(await usdAdmin.GetAsync("/api/billing"))).GetProperty("invoices")[0].GetProperty("canPayCliq").GetBoolean());
        Assert.Equal(HttpStatusCode.Conflict, (await SendAsync(usdAdmin, HttpMethod.Post, $"/api/billing/invoices/{usdInvoice}/cliq")).StatusCode);

        var (owner, _, _, jodInvoice, _, _) = await IssuedInvoiceAsync("JOD", "50.000");
        var (stranger, _) = await CompanyAdminAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(stranger, HttpMethod.Post, $"/api/billing/invoices/{jodInvoice}/cliq")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.GetAsync($"/api/billing/invoices/{jodInvoice}/cliq/abc")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(owner, HttpMethod.Post, $"/api/billing/invoices/{jodInvoice}/cliq")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app.NewClient(), HttpMethod.Post, $"/api/billing/invoices/{jodInvoice}/cliq")).StatusCode);
    }
}
