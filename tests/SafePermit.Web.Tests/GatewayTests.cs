using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using SafePermit.Web.Commercial;
using SafePermit.Web.Controllers;

namespace SafePermit.Web.Tests;

/// <summary>
/// The real StripeGateway and ZoomGateway classes driven through a MOCK HTTP handler (no network, no provider). This checks what the code sends and how it reacts to
/// errors, timeouts, bad data and token expiry. It does NOT prove the real providers accept these calls: that is stage B (docs/deployment/INTEGRATION-TESTING.md).
/// </summary>
public sealed class GatewayTests
{
    private sealed class MockHandler(Func<HttpRequestMessage, string, Task<HttpResponseMessage>> respond) : HttpMessageHandler
    {
        public readonly List<(HttpMethod Method, string Url, Dictionary<string, string> Headers, string Body)> Calls = [];
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
        {
            var body = request.Content is null ? "" : await request.Content.ReadAsStringAsync(cancel);
            Calls.Add((request.Method, request.RequestUri!.ToString(), request.Headers.ToDictionary(h => h.Key, h => string.Join(",", h.Value)), body));
            return await respond(request, body);
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode status, object body) => new(status) { Content = new StringContent(JsonSerializer.Serialize(body), Encoding.UTF8, "application/json") };

    private static IConfiguration Config(params (string, string)[] values) => new ConfigurationBuilder().AddInMemoryCollection(values.Select(v => new KeyValuePair<string, string?>(v.Item1, v.Item2))).Build();

    // ---------------------------------------------------------------- Stripe

    private static StripeGateway Stripe(MockHandler handler) => new(new HttpClient(handler), Config(("Payments:Stripe:SecretKey", "sk_test_MOCKKEY"), ("Payments:Stripe:WebhookSecret", "whsec_mock"), ("Payments:Stripe:ApiBase", "https://stripe.mock")));
    private static CheckoutRequest Req(string key = "checkout-inv-1") => new("inv-1", "INV-1", 120000, "USD", "ap@acme.test", "https://app/ok", "https://app/cancel", key);

    [Fact]
    public async Task Stripe_checkout_request_carries_the_key_the_idempotency_key_and_the_server_side_amount()
    {
        var handler = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { id = "cs_test_1", url = "https://checkout.stripe.com/c/pay/cs_test_1" })));
        var result = await Stripe(handler).CreateCheckoutAsync(Req(), default);
        Assert.Equal(new CheckoutSessionResult("cs_test_1", "https://checkout.stripe.com/c/pay/cs_test_1"), result);
        var call = Assert.Single(handler.Calls);
        Assert.Equal("https://stripe.mock/v1/checkout/sessions", call.Url);
        Assert.Equal("Bearer sk_test_MOCKKEY", call.Headers["Authorization"]);
        Assert.Equal("checkout-inv-1", call.Headers["Idempotency-Key"]);
        var form = System.Web.HttpUtility.ParseQueryString(call.Body);
        Assert.Equal("payment", form["mode"]); Assert.Equal("inv-1", form["client_reference_id"]); Assert.Equal("120000", form["line_items[0][price_data][unit_amount]"]); Assert.Equal("usd", form["line_items[0][price_data][currency]"]);
        Assert.DoesNotContain("card", call.Body, StringComparison.OrdinalIgnoreCase); // no card fields are ever sent from here
    }

    private static JoPaccGateway JoPacc(MockHandler handler, string environment = "Sandbox") => new(new HttpClient(handler), Config(("JoPacc:BaseUrl", "https://jopacc.mock"), ("JoPacc:InitiationPath", "/gateway/PIS%20x/v0.4.3/PIS/initiation"), ("JoPacc:Environment", environment)));

    [Fact]
    public async Task JoPacc_request_sends_a_cliq_instruction_with_the_server_amount_and_reads_the_ids()
    {
        var handler = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { messageId = "m-1", totalResult = "ACCEPTED", instructionsInfo = new[] { new { instructionId = "i-1" } } })));
        var result = await JoPacc(handler).InitiateAsync(new CliqRequest("SPREF1", 50000, "JOD", "SafePermit invoice INV-1"), default);
        Assert.Equal(new CliqRequestResult("m-1", "ACCEPTED", "i-1"), result);
        var call = Assert.Single(handler.Calls);
        Assert.Equal("https://jopacc.mock/gateway/PIS x/v0.4.3/PIS/initiation", call.Url);
        Assert.True(call.Headers.ContainsKey("x-interactions-id")); Assert.True(call.Headers.ContainsKey("x-idempotency-key"));
        using var body = JsonDocument.Parse(call.Body);
        Assert.Equal("DOMESTIC.CLIQ", body.RootElement.GetProperty("groupHeader").GetProperty("paymentMethod").GetString());
        Assert.Equal("50.000", body.RootElement.GetProperty("groupHeader").GetProperty("totalTrxAmount").GetProperty("amount").GetString());
        Assert.Equal("SPREF1", body.RootElement.GetProperty("instructionsInfo")[0].GetProperty("identifications").GetProperty("endToEnd").GetString());
    }

    [Fact]
    public async Task JoPacc_status_errors_and_bad_answers_become_stable_codes_and_only_the_sandbox_is_allowed()
    {
        var ok = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { totalResult = "ACCEPTED" })));
        Assert.Equal("ACCEPTED", await JoPacc(ok).GetStatusAsync("m 1", default));
        Assert.EndsWith("/PIS/initiation/m 1", Assert.Single(ok.Calls).Url);

        var failing = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.BadRequest, new { error = "secret detail" })));
        var error = await Assert.ThrowsAsync<CommercialException>(() => JoPacc(failing).InitiateAsync(new CliqRequest("R", 1000, "JOD", "d"), default));
        Assert.Equal(("PAYMENT_PROVIDER_ERROR", 502), (error.Code, error.Status)); Assert.DoesNotContain("secret detail", error.ToString());
        var slow = new MockHandler((_, _) => throw new TaskCanceledException("timed out"));
        Assert.Equal("PAYMENT_PROVIDER_TIMEOUT", (await Assert.ThrowsAsync<CommercialException>(() => JoPacc(slow).GetStatusAsync("m", default))).Code);
        var noIds = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { totalResult = "ACCEPTED" })));
        Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => JoPacc(noIds).InitiateAsync(new CliqRequest("R", 1000, "JOD", "d"), default))).Code);

        Assert.True(JoPacc(ok).Configured);
        Assert.False(JoPacc(ok, "Production").Configured);
    }

    [Fact]
    public async Task Embedded_checkout_asks_for_the_embedded_mode_returns_the_client_secret_and_sends_no_hosted_urls()
    {
        var handler = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { id = "cs_test_9", client_secret = "cs_test_9_secret_abc123" })));
        var gateway = new StripeGateway(new HttpClient(handler), Config(("Payments:Stripe:SecretKey", "sk_test_MOCKKEY"), ("Payments:Stripe:WebhookSecret", "whsec_mock"), ("Payments:Stripe:PublishableKey", "pk_test_MOCK"), ("Payments:Stripe:ApiBase", "https://stripe.mock")));
        var result = await gateway.CreateCheckoutAsync(Req(), default);
        Assert.Equal(new CheckoutSessionResult("cs_test_9", "", "cs_test_9_secret_abc123"), result);
        var form = System.Web.HttpUtility.ParseQueryString(Assert.Single(handler.Calls).Body);
        Assert.Equal("embedded", form["ui_mode"]);
        Assert.Equal("https://app/ok?session_id={CHECKOUT_SESSION_ID}", form["return_url"]);
        Assert.Null(form["success_url"]); Assert.Null(form["cancel_url"]);
        Assert.Equal("120000", form["line_items[0][price_data][unit_amount]"]); // the amount still comes from the server, never from the page
        Assert.DoesNotContain("pk_test_MOCK", Assert.Single(handler.Calls).Body); // the publishable key is for the browser only

        foreach (var bad in new object[] { new { id = "cs_1" }, new { id = "", client_secret = "cs_test_1_secret_x" }, new { id = "cs_1", client_secret = new string('x', 1001) } })
        {
            var failing = new StripeGateway(new HttpClient(new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, bad)))), Config(("Payments:Stripe:SecretKey", "sk_test_MOCKKEY"), ("Payments:Stripe:WebhookSecret", "whsec_mock"), ("Payments:Stripe:PublishableKey", "pk_test_MOCK"), ("Payments:Stripe:ApiBase", "https://stripe.mock")));
            Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => failing.CreateCheckoutAsync(Req(), default))).Code);
        }
    }

    [Fact]
    public void The_payment_provider_hosts_are_allowed_only_for_the_embedded_card_page()
    {
        var normal = SafePermit.Web.Security.Hardening.ContentSecurityPolicy(true);
        Assert.DoesNotContain("stripe", normal, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("connect-src 'self';", normal);
        var embedded = SafePermit.Web.Security.Hardening.ContentSecurityPolicy(true, stripeEmbedded: true);
        Assert.Contains("script-src 'self'", embedded); Assert.Contains("https://js.stripe.com", embedded);
        Assert.Contains("frame-src https://js.stripe.com https://hooks.stripe.com https://checkout.stripe.com", embedded);
        Assert.DoesNotContain("'unsafe-inline' https://js.stripe.com", embedded); // scripts stay locked down: no inline allowance for them
        Assert.Contains("frame-ancestors 'none'", embedded); Assert.Contains("object-src 'none'", embedded);
    }

    [Fact]
    public async Task Stripe_errors_timeouts_and_bad_answers_become_stable_codes_that_leak_nothing()
    {
        var failing = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.BadRequest, new { error = new { message = "Invalid API Key provided: sk_test_MOCKKEY" } })));
        var error = await Assert.ThrowsAsync<CommercialException>(() => Stripe(failing).CreateCheckoutAsync(Req(), default));
        Assert.Equal(("PAYMENT_PROVIDER_ERROR", 502), (error.Code, error.Status));
        Assert.DoesNotContain("sk_test_MOCKKEY", error.ToString());

        var slow = new MockHandler((_, _) => throw new TaskCanceledException("the request timed out"));
        var timeout = await Assert.ThrowsAsync<CommercialException>(() => Stripe(slow).CreateCheckoutAsync(Req(), default));
        Assert.Equal(("PAYMENT_PROVIDER_TIMEOUT", 504), (timeout.Code, timeout.Status));

        var down = new MockHandler((_, _) => throw new HttpRequestException("connection refused"));
        Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => Stripe(down).CreateCheckoutAsync(Req(), default))).Code);

        foreach (var bad in new object[] { new { id = "cs_1", url = "http://insecure.example/pay" }, new { id = "cs_1" }, new { id = "", url = "https://x.example" } })
            Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => Stripe(new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, bad)))).CreateCheckoutAsync(Req(), default))).Code);

        var garbage = new MockHandler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("<html>not json</html>") }));
        Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => Stripe(garbage).CreateCheckoutAsync(Req(), default))).Code);

        // A caller that cancels is not reported as a provider timeout.
        using var cts = new CancellationTokenSource(); cts.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => Stripe(new MockHandler((_, _) => throw new TaskCanceledException())).CreateCheckoutAsync(Req(), cts.Token));
    }

    [Fact]
    public async Task Stripe_session_retrieval_reads_status_payment_and_amount_and_refuses_a_different_session()
    {
        var handler = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { id = "cs_test_9", status = "complete", payment_status = "paid", amount_total = 120000, currency = "usd", client_reference_id = "inv-1", payment_intent = "pi_9" })));
        var session = await Stripe(handler).GetCheckoutAsync("cs_test_9", default);
        Assert.Equal(new ProviderSession("cs_test_9", "complete", "paid", 120000, "usd", "inv-1", "pi_9"), session);
        Assert.Equal(HttpMethod.Get, handler.Calls[0].Method); Assert.Equal("https://stripe.mock/v1/checkout/sessions/cs_test_9", handler.Calls[0].Url);
        var other = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.OK, new { id = "cs_other", status = "complete", payment_status = "paid" })));
        Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => Stripe(other).GetCheckoutAsync("cs_test_9", default))).Code);
        var missing = new MockHandler((_, _) => Task.FromResult(Json(HttpStatusCode.NotFound, new { error = "no such session" })));
        Assert.Equal("PAYMENT_PROVIDER_ERROR", (await Assert.ThrowsAsync<CommercialException>(() => Stripe(missing).GetCheckoutAsync("cs_test_9", default))).Code);
    }

    // ---------------------------------------------------------------- Zoom

    private static ZoomGateway Zoom(MockHandler handler, string account, params (string, string)[] extra) => new(new HttpClient(handler),
        Config([("Zoom:AccountId", account), ("Zoom:ClientId", "client-id"), ("Zoom:ClientSecret", "MOCK-ZOOM-SECRET"), ("Zoom:ApiBase", "https://zoom.mock/v2"), ("Zoom:OAuthBase", "https://zoom.mock"), .. extra]));

    private static Func<HttpRequestMessage, string, Task<HttpResponseMessage>> ZoomServer(string join = "https://us05web.zoom.us/j/123456789?pwd=abc", Func<int, HttpStatusCode?>? tokenFailure = null, Func<int, bool>? rejectToken = null)
    {
        var tokens = 0; var meetings = 0;
        return (request, _) =>
        {
            var url = request.RequestUri!.ToString();
            if (url.StartsWith("https://zoom.mock/oauth/token"))
            {
                tokens++;
                if (tokenFailure?.Invoke(tokens) is { } status) return Task.FromResult(Json(status, new { reason = "Invalid client_id or client_secret MOCK-ZOOM-SECRET" }));
                return Task.FromResult(Json(HttpStatusCode.OK, new { access_token = "tok_" + tokens, expires_in = 3600 }));
            }
            if (request.Method == HttpMethod.Post && url.EndsWith("/meetings"))
            {
                meetings++;
                if (rejectToken?.Invoke(meetings) == true) return Task.FromResult(Json(HttpStatusCode.Unauthorized, new { code = 124, message = "Invalid access token." }));
                return Task.FromResult(Json(HttpStatusCode.Created, new { id = 123456789L, join_url = join, start_url = "https://us05web.zoom.us/s/123456789?zak=HOST-SECRET-LINK" }));
            }
            if (request.Method == HttpMethod.Delete) return Task.FromResult(new HttpResponseMessage(HttpStatusCode.NoContent));
            return Task.FromResult(Json(HttpStatusCode.NotFound, new { }));
        };
    }

    [Fact]
    public async Task Zoom_uses_basic_auth_once_caches_the_token_and_never_returns_the_host_start_link()
    {
        var handler = new MockHandler(ZoomServer());
        var zoom = Zoom(handler, "acct-cache-" + Guid.NewGuid().ToString("N"));
        var first = await zoom.CreateAsync("Toolbox talk", DateTime.UtcNow.AddHours(1), 30, default);
        var second = await zoom.CreateAsync("Toolbox talk 2", DateTime.UtcNow.AddHours(2), 30, default);
        Assert.Equal("123456789", first.MeetingId);
        Assert.Equal("https://us05web.zoom.us/j/123456789?pwd=abc", first.JoinUrl);
        Assert.DoesNotContain("HOST-SECRET-LINK", JsonSerializer.Serialize(first) + JsonSerializer.Serialize(second)); // the result type has no start link at all
        Assert.Equal(2, typeof(MeetingResult).GetProperties().Length);
        var tokenCalls = handler.Calls.Where(c => c.Url.Contains("/oauth/token")).ToList();
        Assert.Single(tokenCalls);                                                                                        // cached for the second meeting
        Assert.Equal("Basic " + Convert.ToBase64String(Encoding.UTF8.GetBytes("client-id:MOCK-ZOOM-SECRET")), tokenCalls[0].Headers["Authorization"]);
        Assert.Contains("grant_type=account_credentials", tokenCalls[0].Url);
        Assert.All(handler.Calls.Where(c => c.Method == HttpMethod.Post && c.Url.EndsWith("/meetings")), c => Assert.Equal("Bearer tok_1", c.Headers["Authorization"]));
        // The meeting body asks for a waiting room and no join before the host.
        var body = JsonDocument.Parse(handler.Calls.First(c => c.Url.EndsWith("/meetings")).Body).RootElement;
        Assert.True(body.GetProperty("settings").GetProperty("waiting_room").GetBoolean()); Assert.False(body.GetProperty("settings").GetProperty("join_before_host").GetBoolean());
    }

    [Fact]
    public async Task Zoom_refreshes_the_token_once_when_it_was_revoked_and_gives_up_after_that()
    {
        var handler = new MockHandler(ZoomServer(rejectToken: n => n == 1));                                              // the first meeting call is told the token is invalid
        var meeting = await Zoom(handler, "acct-401-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default);
        Assert.Equal("123456789", meeting.MeetingId);
        Assert.Equal(2, handler.Calls.Count(c => c.Url.Contains("/oauth/token")));                                        // a fresh token was fetched
        Assert.Equal("Bearer tok_2", handler.Calls.Last(c => c.Url.EndsWith("/meetings")).Headers["Authorization"]);

        var always = new MockHandler(ZoomServer(rejectToken: _ => true));
        await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(always, "acct-401b-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default));
        Assert.Equal(2, always.Calls.Count(c => c.Url.Contains("/oauth/token")));                                         // exactly one retry, no loop
    }

    [Fact]
    public async Task Zoom_errors_timeouts_and_unsafe_links_are_refused_without_leaking_secrets()
    {
        var badCredentials = new MockHandler(ZoomServer(tokenFailure: _ => HttpStatusCode.BadRequest));
        var denied = await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(badCredentials, "acct-bad-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default));
        Assert.DoesNotContain("MOCK-ZOOM-SECRET", denied.ToString()); Assert.False(denied.Timeout);

        var slow = new MockHandler((_, _) => throw new TaskCanceledException("timed out"));
        Assert.True((await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(slow, "acct-slow-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default))).Timeout);

        var down = new MockHandler((_, _) => throw new HttpRequestException("refused"));
        Assert.False((await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(down, "acct-down-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default))).Timeout);

        foreach (var join in new[] { "http://us05web.zoom.us/j/1", "https://evil.example/j/1", "https://zoom.us.evil.example/j/1", "https://notzoom.us/j/1", "javascript:alert(1)" })
            await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(new MockHandler(ZoomServer(join)), "acct-host-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default));
        // A configured extra host (for example a Zoom for Government domain) is accepted.
        var ok = await Zoom(new MockHandler(ZoomServer("https://meet.zoomgov.com/j/1")), "acct-gov-" + Guid.NewGuid().ToString("N")).CreateAsync("Talk", DateTime.UtcNow.AddHours(1), 30, default);
        Assert.Equal("https://meet.zoomgov.com/j/1", ok.JoinUrl);
    }

    [Fact]
    public async Task Zoom_delete_treats_a_meeting_that_is_already_gone_as_done_and_reports_other_failures()
    {
        var gone = new MockHandler((request, _) => Task.FromResult(request.RequestUri!.ToString().Contains("/oauth/token") ? Json(HttpStatusCode.OK, new { access_token = "t", expires_in = 3600 }) : new HttpResponseMessage(HttpStatusCode.NotFound)));
        await Zoom(gone, "acct-del-" + Guid.NewGuid().ToString("N")).DeleteAsync("123", default);
        var broken = new MockHandler((request, _) => Task.FromResult(request.RequestUri!.ToString().Contains("/oauth/token") ? Json(HttpStatusCode.OK, new { access_token = "t", expires_in = 3600 }) : new HttpResponseMessage(HttpStatusCode.InternalServerError)));
        await Assert.ThrowsAsync<MeetingProviderException>(() => Zoom(broken, "acct-del2-" + Guid.NewGuid().ToString("N")).DeleteAsync("123", default));
    }
}
