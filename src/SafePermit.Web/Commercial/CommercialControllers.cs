using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Commercial;

public sealed record OwnerProfileInput(string DisplayName);
public sealed record OwnerPasswordInput(string CurrentPassword, string NewPassword);

public abstract class CommercialControllerBase : ControllerBase
{
    protected async Task<IActionResult> RunAsync(Func<Task<object>> work)
    {
        try { return Ok(await work()); }
        catch (CommercialException e) { return StatusCode(e.Status, new ErrorResponse(e.Code, e.Code)); }
    }

    protected string Key => Request.Headers["Idempotency-Key"].ToString();
    protected string UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value;
}

/// <summary>
/// The platform owner commercial workspace (docs/PLATFORM-OWNER-API.proposed.json). Only an account holding the PLATFORM_OWNER role may use it; a company Admin is
/// refused. Every write needs the antiforgery header and an Idempotency-Key, and the server decides every transition.
/// </summary>
[ApiController]
[Route("api/owner")]
[AutoValidateAntiforgeryToken]
[Authorize(Policy = Policies.PlatformOwner)]
public sealed class OwnerController(CommercialService commercial, UserManager<User> users, SignInManager<User> signIn, SafePermit.Data.SafePermitDbContext db, AuditWriter audit, SessionService sessions) : CommercialControllerBase
{
    private const int SessionHours = 8;

    private object SessionView(User user) => new { scope = "platform-owner", expiresAt = CommercialService.Stamp(DateTime.UtcNow.AddHours(SessionHours)), displayName = user.FullName, email = user.Email, emailVerified = user.EmailConfirmed };

    [HttpGet("session")]
    public async Task<IActionResult> Session()
    {
        var user = await users.GetUserAsync(User);
        return user is null ? Unauthorized() : Ok(SessionView(user));
    }

    [HttpDelete("session")]
    public async Task<IActionResult> EndSession(CancellationToken cancel)
    {
        await sessions.RevokeCurrentAsync(cancel);
        await signIn.SignOutAsync();
        IdentityCookie.Clear(Response);
        return NoContent();
    }

    [HttpPatch("profile")]
    public async Task<IActionResult> Profile([FromBody] OwnerProfileInput input, CancellationToken cancel)
    {
        var name = (input.DisplayName ?? "").Trim();
        if (name.Length is 0 or > 80) return BadRequest(new ErrorResponse("INVALID_INPUT", "Enter a display name of up to 80 characters."));
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        user.FullName = name; user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("PLATFORM_OWNER_PROFILE_UPDATED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        return Ok(SessionView(user));
    }

    [HttpPost("password")]
    public async Task<IActionResult> Password([FromBody] OwnerPasswordInput input, CancellationToken cancel)
    {
        var user = await users.GetUserAsync(User);
        if (user is null) return Unauthorized();
        if (input.CurrentPassword == input.NewPassword) return BadRequest(new ErrorResponse("PASSWORD_REUSED", "Choose a password different from the current one."));
        var result = await users.ChangePasswordAsync(user, input.CurrentPassword ?? "", input.NewPassword ?? "");
        if (!result.Succeeded)
            return BadRequest(result.Errors.Any(e => e.Code == "PasswordMismatch")
                ? new ErrorResponse("CURRENT_PASSWORD_INCORRECT", "The current password is not correct.")
                : new ErrorResponse("PASSWORD_REJECTED", string.Join(" ", result.Errors.Select(e => e.Description))));
        user.PasswordChangedAt = DateTime.UtcNow; user.UpdatedAt = DateTime.UtcNow;
        await users.UpdateAsync(user);
        audit.Add("PLATFORM_OWNER_PASSWORD_CHANGED", user.Id, "user", user.Id);
        await db.SaveChangesAsync(cancel);
        await sessions.RefreshAsync(user);
        return NoContent();
    }

    [HttpGet("commercial-snapshot")]
    public Task<IActionResult> Snapshot(CancellationToken cancel) => RunAsync(() => commercial.SnapshotAsync(cancel));

    private Task<IActionResult> Command(Func<Task<JsonElement>> work) => RunAsync(async () => (object)await work());

    /// <summary>Asks the payment provider about open checkout sessions and settles the ones it reports paid (for a missed or delayed webhook). Safe to repeat.</summary>
    [HttpPost("payments/reconcile")]
    public Task<IActionResult> Reconcile([FromServices] PaymentService payments, CancellationToken cancel) =>
        RunAsync(async () => await payments.ReconcileAsync(null, TimeSpan.Zero, cancel));

    /// <summary>
    /// Queues the invoice record to the customer contact. Nothing is sent by issuing an invoice: the owner asks for it. The same Idempotency-Key never mails twice; a new key is a deliberate resend.
    /// The message says it is not a tax invoice.
    /// </summary>
    [HttpPost("invoices/{id}/email")]
    public async Task<IActionResult> EmailInvoice(string id, [FromServices] SafePermit.Web.Email.EmailQueue queue, [FromServices] IConfiguration configuration, CancellationToken cancel)
    {
        if (Key.Length is < 16 or > 100 || !System.Text.RegularExpressions.Regex.IsMatch(Key, "^[a-zA-Z0-9-]+$")) return BadRequest(new ErrorResponse("INVALID_IDEMPOTENCY_KEY", "INVALID_IDEMPOTENCY_KEY"));
        if (!queue.Enabled) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("EMAIL_NOT_CONFIGURED", "Outgoing email is not configured on this server."));
        var row = await (from i in db.Invoices.AsNoTracking() join a in db.Agreements on i.AgreementId equals a.Id join c in db.CommercialCustomers on a.CustomerId equals c.Id where i.Id == id select new { Invoice = i, c.Email }).SingleOrDefaultAsync(cancel);
        if (row is null) return NotFound(new ErrorResponse("RECORD_NOT_FOUND", "RECORD_NOT_FOUND"));
        var link = configuration["PublicBaseUrl"] is { Length: > 0 } b ? b.TrimEnd('/') + "/admin/subscription/" : "";
        var (subject, body) = SafePermit.Web.Email.EmailTemplates.InvoiceIssued(row.Invoice.Number, SafePermit.Web.Email.EmailText.Money(row.Invoice.TotalMinor, row.Invoice.Currency), row.Invoice.DueDate.ToString("yyyy-MM-dd"), link);
        var queued = await queue.AddAsync("INVOICE", row.Email, subject, body, $"invoice-email:{id}:{Key}", cancel);
        if (queued) commercial.Audit("INVOICE_EMAIL_QUEUED", id, "Invoice record queued for the customer contact (not a tax invoice).");
        await db.SaveChangesAsync(cancel);
        return Accepted(new { status = queued ? "queued" : "already-queued" });
    }

    [HttpPost("lead-events")] public Task<IActionResult> Lead([FromBody] LeadUpdateInput input, CancellationToken cancel) => Command(() => commercial.UpdateLeadAsync(input, Key, cancel));
    [HttpPost("companies")] public Task<IActionResult> Company([FromBody] CompanyInput input, CancellationToken cancel) => Command(() => commercial.CreateCompanyAsync(input, Key, cancel));
    [HttpPost("company-billing-links")] public Task<IActionResult> Link([FromBody] BillingLinkInput input, CancellationToken cancel) => Command(() => commercial.LinkBillingAsync(input, Key, cancel));
    [HttpPost("quotes")] public Task<IActionResult> Quote([FromBody] QuoteInput input, CancellationToken cancel) => Command(() => commercial.CreateQuoteAsync(input, Key, cancel));
    [HttpPost("quote-decisions")] public Task<IActionResult> QuoteDecision([FromBody] QuoteDecisionInput input, CancellationToken cancel) => Command(() => commercial.UpdateQuoteAsync(input, Key, cancel));
    [HttpPost("agreements")] public Task<IActionResult> Agreement([FromBody] AgreementInput input, CancellationToken cancel) => Command(() => commercial.CreateAgreementAsync(input, Key, cancel));
    [HttpPost("invoices")] public Task<IActionResult> Invoice([FromBody] InvoiceInput input, CancellationToken cancel) => Command(() => commercial.IssueInvoiceAsync(input, Key, cancel));
    [HttpPost("manual-transfers")] public Task<IActionResult> Transfer([FromBody] TransferInput input, CancellationToken cancel) => Command(() => commercial.RecordTransferAsync(input, Key, cancel));
    [HttpPost("setup-confirmations")] public Task<IActionResult> Setup([FromBody] SetupInput input, CancellationToken cancel) => Command(() => commercial.ConfirmSetupAsync(input, Key, cancel));
}

/// <summary>The public demo request, the company Admin billing page, and the payment provider webhook.</summary>
[ApiController]
[AutoValidateAntiforgeryToken]
public sealed class BillingController(CommercialService commercial, PaymentService payments, CliqService cliq, IConfiguration configuration) : CommercialControllerBase
{
    [HttpPost("api/commercial/demo-requests")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.ContactRateLimit)]
    public Task<IActionResult> Demo([FromBody] DemoRequestInput input, CancellationToken cancel) => RunAsync(async () => (object)await commercial.SubmitDemoAsync(input, Key, cancel));

    [HttpGet("api/billing")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> Billing(CancellationToken cancel) => RunAsync(() => commercial.GetBillingAsync(CommercialService.BillingKeyOf(UserId), payments.CanPayOnline, cancel, cliq.CanPay, payments.ActiveProviderName));

    [HttpPut("api/billing/profile")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> Profile([FromBody] BillingProfileInput input, CancellationToken cancel) => RunAsync(() => commercial.SaveProfileAsync(CommercialService.BillingKeyOf(UserId), input, cancel));

    [HttpPost("api/billing/requests")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> RequestInvoice([FromBody] BillingRequestInput input, CancellationToken cancel) => RunAsync(async () => (object)await commercial.RequestInvoiceAsync(CommercialService.BillingKeyOf(UserId), input, Key, cancel));

    /// <summary>Sends a CliQ payment request (JoPACC sandbox). It never marks the invoice paid.</summary>
    [HttpPost("api/billing/invoices/{id}/cliq")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> CliqStart(string id, CancellationToken cancel) => RunAsync(async () => (object)await cliq.StartAsync(CommercialService.BillingKeyOf(UserId), id, "account:" + UserId, cancel));

    [HttpGet("api/billing/invoices/{id}/cliq/{messageId}")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> CliqStatus(string id, string messageId, CancellationToken cancel) => RunAsync(() => cliq.StatusAsync(CommercialService.BillingKeyOf(UserId), id, messageId, cancel));

    [HttpPost("api/billing/invoices/{id}/checkout")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> Checkout(string id, CancellationToken cancel) => RunAsync(async () =>
    {
        var baseUrl = (configuration["PublicBaseUrl"] ?? $"{Request.Scheme}://{Request.Host}").TrimEnd('/');
        return await payments.StartCheckoutAsync(CommercialService.BillingKeyOf(UserId), id, baseUrl, "account:" + UserId, cancel);
    });

    /// <summary>Checks the provider for this invoice's open checkout sessions (used when the Admin returns from the payment page before the webhook arrived).</summary>
    [HttpPost("api/billing/invoices/{id}/refresh")]
    [Authorize(Policy = Policies.Admin)]
    public Task<IActionResult> Refresh(string id, CancellationToken cancel) => RunAsync(() => payments.RefreshInvoiceAsync(CommercialService.BillingKeyOf(UserId), id, cancel));

    /// <summary>
    /// Stripe calls this. No cookie or antiforgery token (the signature is the proof): the raw body is verified against the webhook secret and a time window,
    /// the event id is stored so a redelivery changes nothing, and amount, currency, invoice and session must match what the server stored.
    /// </summary>
    [HttpPost("api/payments/stripe/webhook")]
    [AllowAnonymous]
    [IgnoreAntiforgeryToken]
    public async Task<IActionResult> Webhook(CancellationToken cancel)
    {
        if (Request.ContentLength is > 1_000_000) return StatusCode(StatusCodes.Status413PayloadTooLarge);
        using var reader = new StreamReader(Request.Body, Encoding.UTF8, leaveOpen: true);
        var body = await reader.ReadToEndAsync(cancel);
        var result = await payments.HandleWebhookAsync(body, Request.Headers["Stripe-Signature"].ToString(), cancel);
        return result switch
        {
            PaymentService.WebhookResult.NotConfigured => StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("PAYMENTS_NOT_CONFIGURED", "Online payments are not configured.")),
            PaymentService.WebhookResult.BadSignature => BadRequest(new ErrorResponse("BAD_SIGNATURE", "The signature could not be verified.")),
            PaymentService.WebhookResult.BadPayload => BadRequest(new ErrorResponse("BAD_PAYLOAD", "The event could not be read.")),
            _ => Ok(new { received = true, status = result.ToString().ToLowerInvariant() }),
        };
    }
    /// <summary>
    /// PayPal calls this. No cookie or antiforgery token (PayPal's own verification of the delivery is the proof, and the event only prompts the server to ask PayPal about the order).
    /// A delivery that cannot be processed now is answered with an error so PayPal sends it again.
    /// </summary>
    [HttpPost("api/payments/paypal/webhook")]
    [AllowAnonymous]
    [IgnoreAntiforgeryToken]
    public async Task<IActionResult> PayPalWebhook(CancellationToken cancel)
    {
        if (Request.ContentLength is > 1_000_000) return StatusCode(StatusCodes.Status413PayloadTooLarge);
        using var reader = new StreamReader(Request.Body, Encoding.UTF8, leaveOpen: true);
        var body = await reader.ReadToEndAsync(cancel);
        var result = await payments.HandlePayPalWebhookAsync(body, name => Request.Headers[name].ToString(), cancel);
        return result switch
        {
            PaymentService.WebhookResult.NotConfigured => StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("PAYMENTS_NOT_CONFIGURED", "Online payments are not configured.")),
            PaymentService.WebhookResult.BadSignature => BadRequest(new ErrorResponse("BAD_SIGNATURE", "The signature could not be verified.")),
            PaymentService.WebhookResult.BadPayload => BadRequest(new ErrorResponse("BAD_PAYLOAD", "The event could not be read.")),
            PaymentService.WebhookResult.TryLater => StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("PAYMENT_PROVIDER_ERROR", "Try again later.")),
            _ => Ok(new { received = true, status = result.ToString().ToLowerInvariant() }),
        };
    }
}
