using System.Net;
using System.Text.Json;

namespace SafePermit.Web.Tests;

/// <summary>What the company Admin's billing page is told: the agreement, the quotations, the payment state of each invoice and the package a request named.</summary>
public sealed partial class CommercialTests
{
    private static async Task<JsonElement> BillingAsync(HttpClient admin) => await JsonAsync(await admin.GetAsync("/api/billing"));
    private static async Task<JsonElement> InvoiceRowAsync(HttpClient admin) => (await BillingAsync(admin)).GetProperty("invoices")[0];
    private static string State(JsonElement row) => row.GetProperty("paymentState").GetString()!;

    [Fact]
    public async Task The_billing_page_reports_the_agreement_the_quotation_and_the_recorded_payment()
    {
        var (owner, admin, _, invoiceId, agreementId, companyId) = await IssuedInvoiceAsync("JOD", "900.500");
        var billing = await BillingAsync(admin);
        var subscription = billing.GetProperty("subscription");
        Assert.Equal(40, subscription.GetProperty("includedUsers").GetInt32());
        Assert.Equal(900500, subscription.GetProperty("totalMinor").GetInt64());
        Assert.Equal("JOD", subscription.GetProperty("currency").GetString());
        Assert.Equal(Day(-1), subscription.GetProperty("startDate").GetString());
        Assert.Equal(Day(365), subscription.GetProperty("renewalDate").GetString());
        Assert.Equal(JsonValueKind.Null, billing.GetProperty("upcoming").ValueKind);
        Assert.Equal("accepted", billing.GetProperty("quotes")[0].GetProperty("status").GetString());
        var row = billing.GetProperty("invoices")[0];
        Assert.Equal("awaiting", State(row));
        Assert.False(row.GetProperty("overdue").GetBoolean());
        Assert.Equal(JsonValueKind.Null, row.GetProperty("payment").ValueKind);

        // A later, dearer quotation changes neither the agreement nor the invoice already issued.
        await OkAsync(owner, "/api/owner/quotes", new { companyId, currency = "JOD", total = "5000.000", sites = 9, users = 900, validUntil = Day(30), scope = "A newer offer at a different price." });
        billing = await BillingAsync(admin);
        Assert.Equal(900500, billing.GetProperty("subscription").GetProperty("totalMinor").GetInt64());
        Assert.Equal(900500, billing.GetProperty("invoices")[0].GetProperty("totalMinor").GetInt64());
        Assert.Single(billing.GetProperty("quotes").EnumerateArray()); // a draft is not shown to the company

        var reference = "BANK-" + Guid.NewGuid().ToString("N")[..10];
        await OkAsync(owner, "/api/owner/manual-transfers", new { invoiceId, reference, note = "Received in the company bank account.", paidDate = Day(0) });
        billing = await BillingAsync(admin);
        row = billing.GetProperty("invoices")[0];
        Assert.Equal("paid", State(row));
        Assert.Equal("bank-transfer", row.GetProperty("payment").GetProperty("method").GetString());
        Assert.Equal(reference, row.GetProperty("payment").GetProperty("reference").GetString());
        // Paid is not set up: the agreement waits for the owner to record the company's setup.
        Assert.Equal("paid-awaiting-setup", billing.GetProperty("subscription").GetProperty("status").GetString());

        // Another company's Admin sees none of it.
        var (other, _) = await CompanyAdminAsync();
        var theirs = await BillingAsync(other);
        Assert.Equal(JsonValueKind.Null, theirs.GetProperty("subscription").ValueKind);
        Assert.Empty(theirs.GetProperty("invoices").EnumerateArray());
        Assert.Empty(theirs.GetProperty("quotes").EnumerateArray());
        Assert.Empty(theirs.GetProperty("requests").EnumerateArray());
    }

    [Fact]
    public async Task The_payment_state_follows_what_the_server_recorded_and_never_the_return_page()
    {
        var (_, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var session = await StartCheckoutAsync(admin, invoiceId);
        var row = await InvoiceRowAsync(admin);
        Assert.Equal("awaiting-confirmation", State(row));
        Assert.Equal("issued", row.GetProperty("status").GetString()); // opening a payment page pays nothing

        var failed = new { id = "evt_" + Guid.NewGuid().ToString("N"), type = "checkout.session.async_payment_failed", data = new { @object = new { id = session } } };
        Assert.Equal(HttpStatusCode.OK, (await WebhookAsync(app.NewClient(), failed)).StatusCode);
        Assert.Equal("not-completed", State(await InvoiceRowAsync(admin)));

        var second = await StartCheckoutAsync(admin, invoiceId);
        var wrongAmount = Completed("evt_" + Guid.NewGuid().ToString("N"), second, invoiceId, 100);
        Assert.Equal(HttpStatusCode.OK, (await WebhookAsync(app.NewClient(), wrongAmount)).StatusCode);
        row = await InvoiceRowAsync(admin);
        Assert.Equal("under-review", State(row));
        Assert.Equal("issued", row.GetProperty("status").GetString());

        var eventId = "evt_" + Guid.NewGuid().ToString("N");
        var paid = Completed(eventId, second, invoiceId, 120000);
        Assert.Equal(HttpStatusCode.OK, (await WebhookAsync(app.NewClient(), paid)).StatusCode);
        Assert.Equal("duplicate", (await JsonAsync(await WebhookAsync(app.NewClient(), paid))).GetProperty("status").GetString());
        row = await InvoiceRowAsync(admin);
        Assert.Equal("paid", State(row));
        Assert.Equal("online-card", row.GetProperty("payment").GetProperty("method").GetString());
    }

    [Theory]
    [InlineData("essential")]
    [InlineData("business")]
    [InlineData("enterprise")]
    public async Task A_quotation_request_carries_the_package_asked_about(string plan)
    {
        var owner = await OwnerAsync();
        var (admin, _) = await CompanyAdminAsync();
        await SendAsync(admin, HttpMethod.Put, "/api/billing/profile", new { legalName = "Plan Co", billingEmail = "plan@co.test", address = "" });
        var made = await OkAsync(admin, "/api/billing/requests", new { kind = "quotation", plan });
        Assert.Equal(plan, (await BillingAsync(admin)).GetProperty("requests")[0].GetProperty("plan").GetString());
        var snapshot = await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"));
        var mine = snapshot.GetProperty("requests").EnumerateArray().Single(r => r.GetProperty("id").GetString() == made.GetProperty("id").GetString());
        Assert.Equal(plan, mine.GetProperty("payload").GetProperty("plan").GetString());
    }

    [Fact]
    public async Task An_unknown_package_is_refused_and_a_demo_request_records_the_one_chosen()
    {
        var (admin, _) = await CompanyAdminAsync();
        await SendAsync(admin, HttpMethod.Put, "/api/billing/profile", new { legalName = "Plan Co", billingEmail = "plan@co.test", address = "" });
        var refused = await SendAsync(admin, HttpMethod.Post, "/api/billing/requests", new { kind = "quotation", plan = "platinum" }, Id());
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Empty((await BillingAsync(admin)).GetProperty("requests").EnumerateArray());

        var visitor = app.NewClient();
        var demo = await OkAsync(visitor, "/api/commercial/demo-requests", new { company = "Plan Visitor", name = "A Person", email = "v@plan.test", needs = "Two warehouses.", sites = 2, people = 25, consent = true, plan = "business" });
        var owner = await OwnerAsync();
        var snapshot = await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"));
        var mine = snapshot.GetProperty("requests").EnumerateArray().Single(r => r.GetProperty("id").GetString() == demo.GetProperty("id").GetString());
        Assert.Equal("Plan: business\nTwo warehouses.", mine.GetProperty("payload").GetProperty("needs").GetString());
    }
}
