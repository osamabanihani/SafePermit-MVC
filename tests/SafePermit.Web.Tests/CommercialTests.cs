using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Cli;
using SafePermit.Web.Commercial;

namespace SafePermit.Web.Tests;

/// <summary>The platform owner commercial workspace on the server, the company Admin billing page, and online payment through signed webhooks.</summary>
[Collection("app")]
public sealed partial class CommercialTests(AppFixture app)
{
    private static string Id() => Guid.NewGuid().ToString("N") + "-key";
    private static string Day(int offset) => DateTime.UtcNow.AddDays(offset).ToString("yyyy-MM-dd");

    private static async Task<HttpResponseMessage> SendAsync(HttpClient client, HttpMethod method, string path, object? body = null, string? key = null)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(method, path);
        if (body is not null) request.Content = JsonContent.Create(body);
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        if (key is not null) request.Headers.Add("Idempotency-Key", key);
        return await client.SendAsync(request);
    }

    private static async Task<JsonElement> JsonAsync(HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    private async Task<HttpClient> OwnerAsync()
    {
        var email = $"owner-{Guid.NewGuid():N}@t.test";
        await app.CreateUserAsync(email, RoleKeys.PlatformOwner);
        var client = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email)).StatusCode);
        return client;
    }

    private async Task<(HttpClient Client, string UserId)> CompanyAdminAsync()
    {
        var email = $"billing-{Guid.NewGuid():N}@t.test";
        var user = await app.CreateUserAsync(email, RoleKeys.SystemAdmin);
        var client = app.NewClient();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(email)).StatusCode);
        return (client, user.Id);
    }

    private static async Task<JsonElement> OkAsync(HttpClient client, string path, object body, string? key = null)
    {
        var response = await SendAsync(client, HttpMethod.Post, path, body, key ?? Id());
        Assert.True(response.IsSuccessStatusCode, path + " -> " + (int)response.StatusCode + " " + await response.Content.ReadAsStringAsync());
        return await JsonAsync(response);
    }

    /// <summary>A company Admin asks for a quotation, and the owner takes it all the way to an issued invoice (default USD).</summary>
    private async Task<(HttpClient Owner, HttpClient Admin, string AdminId, string InvoiceId, string AgreementId, string CompanyId)> IssuedInvoiceAsync(string currency = "USD", string total = "1200.00")
    {
        var owner = await OwnerAsync();
        var (admin, adminId) = await CompanyAdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(admin, HttpMethod.Put, "/api/billing/profile", new { legalName = "Acme Industries", billingEmail = "ap@acme.test", address = "Amman" })).StatusCode);
        var request = await OkAsync(admin, "/api/billing/requests", new { kind = "quotation" });
        var requestId = request.GetProperty("id").GetString()!;
        await OkAsync(owner, "/api/owner/lead-events", new { requestId, status = "contacted", note = "Called the finance contact." });
        var company = await OkAsync(owner, "/api/owner/companies", new { requestId, name = "Acme Industries", email = "ap@acme.test" });
        Assert.Equal("account:" + adminId, company.GetProperty("billingKey").GetString());
        var companyId = company.GetProperty("id").GetString()!;
        var quote = await OkAsync(owner, "/api/owner/quotes", new { companyId, currency, total, sites = 3, users = 40, validUntil = Day(30), scope = "Annual SafePermit licence for three sites." });
        var quoteId = quote.GetProperty("id").GetString()!;
        await OkAsync(owner, "/api/owner/quote-decisions", new { quoteId, status = "sent", note = "Sent by email to the finance contact." });
        await OkAsync(owner, "/api/owner/quote-decisions", new { quoteId, status = "accepted", note = "Accepted in writing by the finance contact." });
        var agreement = await OkAsync(owner, "/api/owner/agreements", new { quoteId, startDate = Day(-1), endDate = Day(365) });
        var agreementId = agreement.GetProperty("id").GetString()!;
        var invoice = await OkAsync(owner, "/api/owner/invoices", new { subscriptionId = agreementId, dueDate = Day(14) });
        return (owner, admin, adminId, invoice.GetProperty("id").GetString()!, agreementId, companyId);
    }

    private static async Task<HttpResponseMessage> WebhookAsync(HttpClient client, object evt, string? secret = AppFixture.WebhookSecret, long? timestamp = null, string? header = null)
    {
        var body = JsonSerializer.Serialize(evt);
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/payments/stripe/webhook") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
        var stamp = timestamp ?? DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        if (header is not null) request.Headers.Add("Stripe-Signature", header);
        else if (secret is not null) request.Headers.Add("Stripe-Signature", StripeSignature.Header(secret, body, stamp));
        return await client.SendAsync(request);
    }

    private static object Completed(string eventId, string sessionId, string invoiceId, long amount, string currency = "usd", string paymentStatus = "paid", string? reference = null) => new
    {
        id = eventId, type = "checkout.session.completed",
        data = new { @object = new { id = sessionId, payment_status = paymentStatus, amount_total = amount, currency, client_reference_id = invoiceId, payment_intent = reference ?? "pi_" + Guid.NewGuid().ToString("N") } },
    };

    private async Task<string> StartCheckoutAsync(HttpClient admin, string invoiceId)
    {
        var response = await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout");
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        var url = (await JsonAsync(response)).GetProperty("url").GetString()!;
        Assert.StartsWith("https://checkout.stripe.test/pay/", url);
        return url["https://checkout.stripe.test/pay/".Length..];
    }

    // ---------------------------------------------------------------- who may use the owner workspace

    [Fact]
    public async Task Only_a_platform_owner_may_use_the_owner_workspace()
    {
        var anonymous = app.NewClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/owner/commercial-snapshot")).StatusCode);
        var (admin, _) = await CompanyAdminAsync();
        var refused = await admin.GetAsync("/api/owner/commercial-snapshot");
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await SendAsync(admin, HttpMethod.Post, "/api/owner/quotes", new { }, Id())).StatusCode);
        var workerEmail = $"w-{Guid.NewGuid():N}@t.test";
        await app.CreateUserAsync(workerEmail, RoleKeys.Worker);
        var worker = app.NewClient(); await worker.LoginAsync(workerEmail);
        Assert.Equal(HttpStatusCode.Forbidden, (await worker.GetAsync("/api/owner/session")).StatusCode);
        var owner = await OwnerAsync();
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync("/api/owner/commercial-snapshot")).StatusCode);
        var session = await JsonAsync(await owner.GetAsync("/api/owner/session"));
        Assert.Equal("platform-owner", session.GetProperty("scope").GetString());
    }

    [Fact]
    public async Task A_platform_owner_has_no_company_access_and_is_not_an_employee()
    {
        var owner = await OwnerAsync();
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/admin/users")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/billing")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/permits")).StatusCode);
        var (admin, _) = await CompanyAdminAsync();
        var list = await admin.GetStringAsync("/api/admin/users");
        Assert.DoesNotContain("owner-", list);
        // Nor can a company Admin reach the owner account by id (reset its password, disable it, change its role).
        using var scope = app.Services.CreateScope();
        var ownerId = (await scope.ServiceProvider.GetRequiredService<UserManager<SafePermit.Data.Entities.User>>().Users.FirstAsync(u => u.Email!.StartsWith("owner-"))).Id;
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(admin, HttpMethod.Post, $"/api/admin/users/{ownerId}/reset-password", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(admin, HttpMethod.Put, $"/api/admin/users/{ownerId}/status", new { status = "INACTIVE" })).StatusCode);
    }

    [Fact]
    public async Task Owner_writes_need_the_antiforgery_token_and_an_idempotency_key()
    {
        var owner = await OwnerAsync();
        Assert.Equal(HttpStatusCode.BadRequest, (await owner.PostAsJsonAsync("/api/owner/quotes", new { })).StatusCode); // no token
        var noKey = await SendAsync(owner, HttpMethod.Post, "/api/owner/lead-events", new { requestId = "x", status = "contacted", note = "Called the contact." });
        Assert.Equal(HttpStatusCode.BadRequest, noKey.StatusCode);
        Assert.Equal("INVALID_IDEMPOTENCY_KEY", await noKey.ErrorCodeAsync());
    }

    // ---------------------------------------------------------------- the commercial chain

    [Fact]
    public async Task A_public_demo_request_reaches_the_owner_and_is_idempotent()
    {
        var visitor = app.NewClient();
        var key = Id();
        var body = new { company = "Delta Works", name = "Dana", email = "dana@delta.test", phone = "0790001111", needs = "A pilot for two sites.", sites = 2, people = 30, consent = true };
        var first = await JsonAsync(await SendAsync(visitor, HttpMethod.Post, "/api/commercial/demo-requests", body, key));
        var again = await JsonAsync(await SendAsync(visitor, HttpMethod.Post, "/api/commercial/demo-requests", body, key));
        Assert.Equal(first.GetProperty("id").GetString(), again.GetProperty("id").GetString());
        Assert.Equal("server", first.GetProperty("delivery").GetString());
        var changed = await SendAsync(visitor, HttpMethod.Post, "/api/commercial/demo-requests", body with { sites = 3 }, key);
        Assert.Equal(HttpStatusCode.Conflict, changed.StatusCode);
        Assert.Equal("IDEMPOTENCY_CONFLICT", await changed.ErrorCodeAsync());
        var noConsent = await SendAsync(visitor, HttpMethod.Post, "/api/commercial/demo-requests", body with { consent = false }, Id());
        Assert.Equal(HttpStatusCode.BadRequest, noConsent.StatusCode);

        var owner = await OwnerAsync();
        var snapshot = await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"));
        var mine = snapshot.GetProperty("requests").EnumerateArray().Single(r => r.GetProperty("id").GetString() == first.GetProperty("id").GetString());
        Assert.Equal("demo", mine.GetProperty("kind").GetString());
        Assert.Equal("public", mine.GetProperty("owner").GetString());
        Assert.Equal("Delta Works", mine.GetProperty("payload").GetProperty("company").GetString());
    }

    [Fact]
    public async Task The_whole_chain_runs_on_the_server_and_each_step_is_validated()
    {
        var (owner, admin, _, invoiceId, agreementId, _) = await IssuedInvoiceAsync();
        var billing = await JsonAsync(await admin.GetAsync("/api/billing"));
        Assert.Equal("pending-payment", billing.GetProperty("subscription").GetProperty("status").GetString());
        Assert.Equal(3, billing.GetProperty("subscription").GetProperty("includedSites").GetInt32());
        Assert.Equal(invoiceId, billing.GetProperty("invoices")[0].GetProperty("id").GetString());
        Assert.Equal("Acme Industries", billing.GetProperty("profile").GetProperty("legalName").GetString());

        // Setup cannot be confirmed before the payment, and a second invoice for the same agreement is refused.
        var early = await SendAsync(owner, HttpMethod.Post, "/api/owner/setup-confirmations", new { subscriptionId = agreementId, note = "Deployed for the company." }, Id());
        Assert.Equal("PAYMENT_FIRST", await early.ErrorCodeAsync());
        var duplicate = await SendAsync(owner, HttpMethod.Post, "/api/owner/invoices", new { subscriptionId = agreementId, dueDate = Day(10) }, Id());
        Assert.Equal("ALREADY_EXISTS", await duplicate.ErrorCodeAsync());

        var transfer = await OkAsync(owner, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-REF-" + Guid.NewGuid().ToString("N")[..8], note = "Received in the company bank account.", paidDate = Day(0) });
        Assert.Equal("bank-transfer", transfer.GetProperty("method").GetString());
        var paidTwice = await SendAsync(owner, HttpMethod.Post, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-REF-OTHER", note = "A second transfer attempt.", paidDate = Day(0) }, Id());
        Assert.Equal("INVALID_TRANSITION", await paidTwice.ErrorCodeAsync());
        var setup = await OkAsync(owner, "/api/owner/setup-confirmations", new { subscriptionId = agreementId, note = "Deployed for the company." });
        Assert.Equal("active", setup.GetProperty("status").GetString());

        var snapshot = await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"));
        var types = snapshot.GetProperty("audit").EnumerateArray().Select(a => a.GetProperty("type").GetString()).ToList();
        Assert.Contains("QUOTE_ACCEPTED", types); Assert.Contains("AGREEMENT_RECORDED", types); Assert.Contains("SETUP_RECORDED_PREVIEW", types);
    }

    [Fact]
    public async Task Invalid_inputs_and_transitions_are_refused_by_the_server()
    {
        var owner = await OwnerAsync();
        var (admin, _) = await CompanyAdminAsync();
        await SendAsync(admin, HttpMethod.Put, "/api/billing/profile", new { legalName = "Beta Co", billingEmail = "b@beta.test", address = "" });
        var requestId = (await OkAsync(admin, "/api/billing/requests", new { kind = "quotation" })).GetProperty("id").GetString()!;
        // A company cannot be created before the lead was contacted.
        var early = await SendAsync(owner, HttpMethod.Post, "/api/owner/companies", new { requestId, name = "Beta Co", email = "b@beta.test" }, Id());
        Assert.Equal("CONTACT_FIRST", await early.ErrorCodeAsync());
        await OkAsync(owner, "/api/owner/lead-events", new { requestId, status = "contacted", note = "Called the contact." });
        var skipped = await SendAsync(owner, HttpMethod.Post, "/api/owner/lead-events", new { requestId, status = "contacted", note = "Called the contact again." }, Id());
        Assert.Equal("INVALID_TRANSITION", await skipped.ErrorCodeAsync());
        var companyId = (await OkAsync(owner, "/api/owner/companies", new { requestId, name = "Beta Co", email = "b@beta.test" })).GetProperty("id").GetString()!;
        // Money is exact: too many decimals, zero and negative amounts are refused; JOD takes three decimals, USD two.
        foreach (var bad in new[] { "10.001", "0", "0.00", "-5", "abc", "1e5" })
        {
            var r = await SendAsync(owner, HttpMethod.Post, "/api/owner/quotes", new { companyId, currency = "USD", total = bad, sites = 1, users = 1, validUntil = Day(5), scope = "Annual licence for one site." }, Id());
            Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        }
        var jod = await OkAsync(owner, "/api/owner/quotes", new { companyId, currency = "JOD", total = "10.125", sites = 1, users = 1, validUntil = Day(5), scope = "Annual licence for one site." });
        Assert.Equal(10125, jod.GetProperty("totalMinor").GetInt64());
        var past = await SendAsync(owner, HttpMethod.Post, "/api/owner/quotes", new { companyId, currency = "USD", total = "5", sites = 1, users = 1, validUntil = Day(-1), scope = "Annual licence for one site." }, Id());
        Assert.Equal("DATE_INVALID", await past.ErrorCodeAsync());
        // A draft cannot be accepted, and an agreement needs an accepted quotation.
        var quoteId = jod.GetProperty("id").GetString()!;
        var jump = await SendAsync(owner, HttpMethod.Post, "/api/owner/quote-decisions", new { quoteId, status = "accepted", note = "Accepted without being sent." }, Id());
        Assert.Equal("INVALID_TRANSITION", await jump.ErrorCodeAsync());
        var noQuote = await SendAsync(owner, HttpMethod.Post, "/api/owner/agreements", new { quoteId, startDate = Day(0), endDate = Day(300) }, Id());
        Assert.Equal("ACCEPT_QUOTE_FIRST", await noQuote.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(owner, HttpMethod.Post, "/api/owner/invoices", new { subscriptionId = Guid.NewGuid().ToString(), dueDate = Day(3) }, Id())).StatusCode);
    }

    [Fact]
    public async Task A_company_Admin_sees_only_their_own_billing()
    {
        var (_, _, _, _, _, _) = await IssuedInvoiceAsync();
        var (other, _) = await CompanyAdminAsync();
        var billing = await JsonAsync(await other.GetAsync("/api/billing"));
        Assert.Equal(JsonValueKind.Null, billing.GetProperty("subscription").ValueKind);
        Assert.Equal(0, billing.GetProperty("invoices").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, billing.GetProperty("profile").ValueKind);
        var noDetails = await SendAsync(other, HttpMethod.Post, "/api/billing/requests", new { kind = "quotation" }, Id());
        Assert.Equal("BILLING_DETAILS_REQUIRED", await noDetails.ErrorCodeAsync());
        var noAgreement = await SendAsync(other, HttpMethod.Post, "/api/billing/requests", new { kind = "renewal" }, Id());
        Assert.Equal("SUBSCRIPTION_REQUIRED", await noAgreement.ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/billing")).StatusCode);
    }

    // ---------------------------------------------------------------- online payment

    [Fact]
    public async Task A_verified_webhook_pays_the_invoice_and_moves_the_agreement_but_a_return_page_does_not()
    {
        var (owner, admin, _, invoiceId, agreementId, _) = await IssuedInvoiceAsync();
        var billing = await JsonAsync(await admin.GetAsync("/api/billing"));
        Assert.True(billing.GetProperty("onlinePayments").GetBoolean());
        Assert.True(billing.GetProperty("invoices")[0].GetProperty("canPayOnline").GetBoolean());
        var sessionId = await StartCheckoutAsync(admin, invoiceId);
        Assert.Contains(FakePaymentGateway.Requests, r => r.InvoiceId == invoiceId && r.AmountMinor == 120000 && r.Currency == "USD");

        // Opening or returning from the hosted page changes nothing by itself.
        Assert.Equal("issued", (await JsonAsync(await admin.GetAsync("/api/billing"))).GetProperty("invoices")[0].GetProperty("status").GetString());

        var evt = Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000);
        var ok = await WebhookAsync(app.NewClient(), evt);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal("applied", (await JsonAsync(ok)).GetProperty("status").GetString());

        var after = await JsonAsync(await admin.GetAsync("/api/billing"));
        Assert.Equal("paid", after.GetProperty("invoices")[0].GetProperty("status").GetString());
        Assert.Equal("paid-awaiting-setup", after.GetProperty("subscription").GetProperty("status").GetString());
        var snapshot = await JsonAsync(await owner.GetAsync("/api/owner/commercial-snapshot"));
        var payment = snapshot.GetProperty("payments").EnumerateArray().Single(p => p.GetProperty("invoiceId").GetString() == invoiceId);
        Assert.Equal("online-card", payment.GetProperty("method").GetString());
        Assert.Equal(120000, payment.GetProperty("totalMinor").GetInt64());

        // Redelivery of the same event changes nothing.
        var again = await WebhookAsync(app.NewClient(), evt);
        Assert.Equal("duplicate", (await JsonAsync(again)).GetProperty("status").GetString());
        using var scope = app.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Payments.CountAsync(p => p.InvoiceId == invoiceId));
        // The paid invoice cannot be paid again, nor recorded as a bank transfer.
        var second = await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout");
        Assert.Equal("INVOICE_NOT_PAYABLE", await second.ErrorCodeAsync());
        var transfer = await SendAsync(owner, HttpMethod.Post, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-LATE-1", note = "A late transfer record.", paidDate = Day(0) }, Id());
        Assert.Equal("INVALID_TRANSITION", await transfer.ErrorCodeAsync());
        Assert.True(agreementId.Length > 0);
    }

    [Fact]
    public async Task Webhooks_without_a_valid_signature_are_refused_and_change_nothing()
    {
        var (_, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var sessionId = await StartCheckoutAsync(admin, invoiceId);
        var evt = Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000);
        var client = app.NewClient();
        Assert.Equal(HttpStatusCode.BadRequest, (await WebhookAsync(client, evt, secret: null)).StatusCode);                                  // no header
        Assert.Equal(HttpStatusCode.BadRequest, (await WebhookAsync(client, evt, secret: "whsec_wrong")).StatusCode);                         // wrong secret
        Assert.Equal(HttpStatusCode.BadRequest, (await WebhookAsync(client, evt, header: "t=1,v1=abc")).StatusCode);                          // malformed
        Assert.Equal(HttpStatusCode.BadRequest, (await WebhookAsync(client, evt, timestamp: DateTimeOffset.UtcNow.AddHours(-2).ToUnixTimeSeconds())).StatusCode); // replayed old delivery
        var tampered = JsonSerializer.Serialize(evt);
        var request = new HttpRequestMessage(HttpMethod.Post, "/api/payments/stripe/webhook") { Content = new StringContent(tampered.Replace("120000", "100"), Encoding.UTF8, "application/json") };
        request.Headers.Add("Stripe-Signature", StripeSignature.Header(AppFixture.WebhookSecret, tampered, DateTimeOffset.UtcNow.ToUnixTimeSeconds()));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.SendAsync(request)).StatusCode);                                                // body changed after signing
        Assert.Equal("issued", (await JsonAsync(await admin.GetAsync("/api/billing"))).GetProperty("invoices")[0].GetProperty("status").GetString());
        using var scope = app.Services.CreateScope();
        var eventId = JsonDocument.Parse(JsonSerializer.Serialize(evt)).RootElement.GetProperty("id").GetString();
        Assert.False(await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().PaymentWebhookEvents.AnyAsync(e => e.Id == eventId)); // unverified events are not stored
    }

    [Fact]
    public async Task A_signed_event_that_does_not_match_the_invoice_is_rejected_and_the_invoice_stays_unpaid()
    {
        var (_, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var sessionId = await StartCheckoutAsync(admin, invoiceId);
        var client = app.NewClient();
        async Task<string> Status(object evt) => (await JsonAsync(await WebhookAsync(client, evt))).GetProperty("status").GetString()!;
        Assert.Equal("rejected", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 100)));                           // amount
        Assert.Equal("rejected", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000, currency: "jod")));        // currency
        Assert.Equal("rejected", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, Guid.NewGuid().ToString(), 120000)));         // invoice reference
        Assert.Equal("rejected", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), "cs_test_unknown", invoiceId, 120000)));                // session we never opened
        Assert.Equal("ignored", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000, paymentStatus: "unpaid"))); // not paid yet
        Assert.Equal("ignored", await Status(new { id = "evt_" + Guid.NewGuid().ToString("N"), type = "customer.created", data = new { @object = new { id = "cus_1" } } }));
        Assert.Equal("issued", (await JsonAsync(await admin.GetAsync("/api/billing"))).GetProperty("invoices")[0].GetProperty("status").GetString());
        using var scope = app.Services.CreateScope();
        Assert.Equal(0, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Payments.CountAsync(p => p.InvoiceId == invoiceId));
        // The genuine event still works afterwards.
        Assert.Equal("applied", await Status(Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000)));
    }

    [Fact]
    public async Task Two_deliveries_of_one_event_at_the_same_time_pay_the_invoice_once()
    {
        var (_, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var sessionId = await StartCheckoutAsync(admin, invoiceId);
        var evt = Completed("evt_" + Guid.NewGuid().ToString("N"), sessionId, invoiceId, 120000);
        var results = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => WebhookAsync(app.NewClient(), evt)));
        Assert.All(results, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var statuses = await Task.WhenAll(results.Select(async r => (await JsonAsync(r)).GetProperty("status").GetString()));
        Assert.Equal(1, statuses.Count(s => s == "applied"));
        using var scope = app.Services.CreateScope();
        Assert.Equal(1, await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Payments.CountAsync(p => p.InvoiceId == invoiceId));
    }

    [Fact]
    public async Task Online_checkout_is_limited_to_the_owning_company_payable_invoices_and_supported_currencies()
    {
        var (_, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var (stranger, _) = await CompanyAdminAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(stranger, HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout")).StatusCode); // somebody else's invoice
        Assert.Equal(HttpStatusCode.Unauthorized, (await SendAsync(app.NewClient(), HttpMethod.Post, $"/api/billing/invoices/{invoiceId}/checkout")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await SendAsync(admin, HttpMethod.Post, $"/api/billing/invoices/{Guid.NewGuid()}/checkout")).StatusCode);
        var (_, jodAdmin, _, jodInvoice, _, _) = await IssuedInvoiceAsync("JOD", "500.000");
        var jod = await SendAsync(jodAdmin, HttpMethod.Post, $"/api/billing/invoices/{jodInvoice}/checkout");
        Assert.Equal("CURRENCY_NOT_SUPPORTED_ONLINE", await jod.ErrorCodeAsync());
        var view = await JsonAsync(await jodAdmin.GetAsync("/api/billing"));
        Assert.False(view.GetProperty("invoices")[0].GetProperty("canPayOnline").GetBoolean());
    }

    [Fact]
    public void The_webhook_signature_follows_the_documented_scheme()
    {
        const string secret = "whsec_unit", body = "{\"id\":\"evt_1\"}";
        var now = DateTimeOffset.UtcNow.ToUnixTimeSeconds();
        var header = StripeSignature.Header(secret, body, now);
        Assert.True(StripeSignature.Verify(secret, body, header, now, 300));
        Assert.True(StripeSignature.Verify(secret, body, "v1=deadbeef," + header, now, 300)); // several v1 values: any may match
        Assert.False(StripeSignature.Verify(secret, body + " ", header, now, 300));
        Assert.False(StripeSignature.Verify("other", body, header, now, 300));
        Assert.False(StripeSignature.Verify(secret, body, header, now + 301, 300));
        Assert.False(StripeSignature.Verify(secret, body, null, now, 300));
        Assert.False(StripeSignature.Verify("", body, header, now, 300));
    }

    // ---------------------------------------------------------------- installer

    [Fact]
    public async Task The_installer_creates_a_platform_owner_who_is_not_a_company_Admin()
    {
        using var scope = app.Services.CreateScope();
        var email = $"installed-{Guid.NewGuid():N}@t.test";
        var code = await InstallerCommands.CreatePlatformOwnerAsync(scope.ServiceProvider, new StringReader(email + "\nOwner Person\n"), new StringWriter(), _ => AppFixture.StrongPassword, null);
        Assert.Equal(0, code);
        var again = await InstallerCommands.CreatePlatformOwnerAsync(scope.ServiceProvider, new StringReader(email + "\nOwner Person\n"), new StringWriter(), _ => AppFixture.StrongPassword, null);
        Assert.Equal(1, again); // the same address cannot be used twice
        var client = app.NewClient();
        var me = await JsonAsync(await client.LoginAsync(email));
        Assert.Equal(RoleKeys.PlatformOwner, me.GetProperty("roles")[0].GetProperty("key").GetString());
        Assert.Equal("platform-owner", me.GetProperty("workspaces")[0].GetString());
        Assert.Equal(HttpStatusCode.Forbidden, (await client.GetAsync("/api/admin/users")).StatusCode);
    }
}
