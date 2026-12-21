using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;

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

    /// <summary>A renewal recorded ahead of time: the quotation, its two decisions and an agreement starting on the given day.</summary>
    private static async Task<string> AgreementFromAsync(HttpClient owner, string companyId, int startOffset, int endOffset)
    {
        var quote = await OkAsync(owner, "/api/owner/quotes", new { companyId, currency = "USD", total = "300.00", sites = 5, users = 80, validUntil = Day(30), scope = "A renewal recorded ahead of time." });
        var quoteId = quote.GetProperty("id").GetString()!;
        await OkAsync(owner, "/api/owner/quote-decisions", new { quoteId, status = "sent", note = "Sent by email to the finance contact." });
        await OkAsync(owner, "/api/owner/quote-decisions", new { quoteId, status = "accepted", note = "Accepted in writing by the finance contact." });
        return (await OkAsync(owner, "/api/owner/agreements", new { quoteId, startDate = Day(startOffset), endDate = Day(endOffset) })).GetProperty("id").GetString()!;
    }

    [Fact]
    public async Task An_ended_agreement_with_an_unpaid_invoice_past_its_date_is_reported_as_ended_and_overdue_and_the_nearest_next_agreement_is_beside_it()
    {
        var (owner, admin, _, invoiceId, agreementId, companyId) = await IssuedInvoiceAsync();
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            await db.Agreements.Where(a => a.Id == agreementId).ExecuteUpdateAsync(u => u.SetProperty(a => a.StartDate, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-400))).SetProperty(a => a.EndDate, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-35))));
            await db.Invoices.Where(i => i.Id == invoiceId).ExecuteUpdateAsync(u => u.SetProperty(i => i.DueDate, DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-20))));
        }
        var billing = await BillingAsync(admin);
        Assert.Equal(Day(-35), billing.GetProperty("subscription").GetProperty("renewalDate").GetString());
        Assert.Equal(JsonValueKind.Null, billing.GetProperty("upcoming").ValueKind);
        var row = billing.GetProperty("invoices")[0];
        Assert.True(row.GetProperty("overdue").GetBoolean());
        Assert.Equal("awaiting", State(row)); // late is a date fact; it changes no payment state and blocks nothing

        // Two renewals recorded ahead of time: the nearer one is the "next" agreement, the later one is not.
        await AgreementFromAsync(owner, companyId, 300, 665);
        await AgreementFromAsync(owner, companyId, 5, 300);
        billing = await BillingAsync(admin);
        Assert.Equal(Day(-35), billing.GetProperty("subscription").GetProperty("renewalDate").GetString()); // still the agreement that ended, not a future one
        Assert.Equal(Day(5), billing.GetProperty("upcoming").GetProperty("startDate").GetString());
    }

    [Fact]
    public async Task With_a_running_agreement_a_future_one_never_replaces_it()
    {
        var (owner, admin, _, _, _, companyId) = await IssuedInvoiceAsync();
        await AgreementFromAsync(owner, companyId, 365, 730);
        var billing = await BillingAsync(admin);
        Assert.Equal(Day(365), billing.GetProperty("subscription").GetProperty("renewalDate").GetString());
        Assert.Equal(Day(365), billing.GetProperty("upcoming").GetProperty("startDate").GetString());
    }

    [Fact]
    public async Task A_note_that_starts_with_a_plan_line_is_not_taken_for_the_chosen_plan_and_the_longest_allowed_note_still_fits()
    {
        var anonymous = app.NewClient();
        async Task<HttpResponseMessage> Send(string company, string needs, string? plan) => await SendAsync(anonymous, HttpMethod.Post, "/api/commercial/demo-requests",
            new { company, name = "Sam Visitor", email = "sam@example.test", phone = "", needs, sites = 2, people = 20, consent = true, plan }, Id());
        Assert.Equal(HttpStatusCode.OK, (await Send("Typed Plan Co", "Plan: enterprise\nI am sure", null)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await Send("Longest Note Co", new string('x', 1180), "enterprise")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await Send("Too Long Co", new string('x', 1200), "enterprise")).StatusCode);
        var owner = await OwnerAsync();
        var requests = (await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"))).GetProperty("requests").EnumerateArray().ToList();
        string Needs(string company) => requests.First(r => r.GetProperty("payload").TryGetProperty("company", out var name) && name.GetString() == company).GetProperty("payload").GetProperty("needs").GetString()!;
        Assert.StartsWith("Plan: none\nPlan: enterprise\n", Needs("Typed Plan Co"));
        Assert.StartsWith("Plan: enterprise\n", Needs("Longest Note Co"));
    }
}
