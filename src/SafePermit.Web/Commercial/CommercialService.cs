using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Commercial;

/// <summary>A refused commercial command: a stable code the pages translate, and the HTTP status that fits it.</summary>
public sealed class CommercialException(string code, int status = StatusCodes.Status409Conflict, string? message = null) : Exception(message ?? code)
{
    public string Code { get; } = code;
    public int Status { get; } = status;
    public static CommercialException Invalid(string code = "INVALID_INPUT") => new(code, StatusCodes.Status400BadRequest);
    public static CommercialException NotFound() => new("RECORD_NOT_FOUND", StatusCodes.Status404NotFound);
}

public sealed record LeadUpdateInput(string RequestId, string Status, string Note);
public sealed record CompanyInput(string RequestId, string Name, string Email);
public sealed record BillingLinkInput(string CompanyId, string RequestId, string Note);
public sealed record QuoteInput(string CompanyId, string Currency, string Total, int Sites, int Users, string ValidUntil, string Scope);
public sealed record QuoteDecisionInput(string QuoteId, string Status, string Note);
public sealed record AgreementInput(string QuoteId, string StartDate, string EndDate);
public sealed record InvoiceInput(string SubscriptionId, string DueDate);
public sealed record TransferInput(string InvoiceId, string Reference, string Note, string PaidDate);
public sealed record SetupInput(string SubscriptionId, string Note);
public sealed record DemoRequestInput(string Company, string Name, string Email, string? Phone, string? Needs, int Sites, int People, bool Consent, string? Plan = null);
public sealed record BillingProfileInput(string LegalName, string BillingEmail, string? Address);
public sealed record BillingRequestInput(string Kind, string? Plan = null);

/// <summary>
/// The commercial workspace on the server: requests, customers, quotations, agreements, invoices and payments, each transition validated here (never in the
/// browser), every command idempotent by key, every change written to the append-only commercial audit. Money is integer minor units.
/// </summary>
public sealed class CommercialService(SafePermitDbContext db)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly Regex EmailPattern = new(@"^[^\s@]+@[^\s@]+\.[^\s@]+$", RegexOptions.Compiled);
    public const string OwnerActor = "platform-owner";

    // ------------------------------------------------------------------ validation helpers

    private static string Text(string? v, int max, int min = 1)
    {
        var t = (v ?? "").Trim();
        if (t.Length < min || t.Length > max) throw CommercialException.Invalid();
        return t;
    }

    private static string EmailOf(string? v)
    {
        var t = Text(v, 100);
        if (!EmailPattern.IsMatch(t)) throw CommercialException.Invalid();
        return t;
    }

    private static DateOnly DateOf(string? v) =>
        v is not null && Regex.IsMatch(v, @"^\d{4}-\d{2}-\d{2}$") && DateOnly.TryParseExact(v, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d : throw CommercialException.Invalid();

    private static int Count(int v, int max) => v >= 1 && v <= max ? v : throw CommercialException.Invalid();

    // The package a company asked about. It is a note on the request, never a price or a permission: the quotation alone decides sites, users and amount.
    private static readonly string[] Plans = ["essential", "business", "enterprise"];
    private const string PlanPrefix = "Plan: ";
    private static string? PlanOf(string? v) => string.IsNullOrEmpty(v) ? null : Plans.Contains(v) ? v : throw CommercialException.Invalid();
    private static string? WithPlan(string? plan, string needs)
    {
        // A note that itself begins with a plan line, sent without choosing a plan, is marked so it cannot pass for the package the form carried.
        if (plan is null && needs.StartsWith(PlanPrefix, StringComparison.Ordinal)) needs = PlanPrefix + "none\n" + needs;
        var text = plan is null ? needs : needs.Length == 0 ? PlanPrefix + plan : PlanPrefix + plan + "\n" + needs;
        return text.Length == 0 ? null : text.Length <= 1200 ? text : throw CommercialException.Invalid();
    }
    private static string? RequestedPlan(string? needs) => needs is not null && needs.StartsWith(PlanPrefix, StringComparison.Ordinal) && Plans.FirstOrDefault(p => needs[PlanPrefix.Length..].Split('\n')[0] == p) is { } plan ? plan : null;

    /// <summary>Converts a decimal string exactly to integer minor units (JOD has 3 decimals, USD 2; different currencies are never mixed).</summary>
    public static long MinorUnits(string? value, string currency)
    {
        var digits = currency switch { "JOD" => 3, "USD" => 2, _ => throw CommercialException.Invalid() };
        if (value is null || !Regex.IsMatch(value, "^\\d+(\\.\\d{1," + digits + "})?$")) throw CommercialException.Invalid();
        var parts = value.Split('.');
        if (parts[0].Length > 13) throw CommercialException.Invalid();
        var minor = long.Parse(parts[0], CultureInfo.InvariantCulture) * (long)Math.Pow(10, digits) + (parts.Length > 1 ? long.Parse(parts[1].PadRight(digits, '0'), CultureInfo.InvariantCulture) : 0);
        return minor is >= 1 and <= 1_000_000_000_000 ? minor : throw CommercialException.Invalid();
    }

    private static string Day(DateOnly d) => d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
    public static string Stamp(DateTime d) => DateTime.SpecifyKind(d, DateTimeKind.Utc).ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'", CultureInfo.InvariantCulture);
    private static DateOnly Today => DateOnly.FromDateTime(DateTime.UtcNow);
    private static string Slug(string status) => status.ToLowerInvariant().Replace('_', '-');
    private static string Upper(string status) => status.ToUpperInvariant().Replace('-', '_');

    public void Audit(string type, string entityId, string? note, string actor = OwnerActor) =>
        db.CommercialAuditEvents.Add(new CommercialAuditEvent { EventType = type, EntityId = entityId, Note = note, Actor = actor });

    // ------------------------------------------------------------------ idempotent commands

    private static string Hash(object input) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(JsonSerializer.Serialize(input, Json)))).ToLowerInvariant();

    /// <summary>
    /// Runs a state-changing command once per key: the same key with the same payload returns the first result, a different payload is a conflict,
    /// and the change, its audit row and the key are saved in one transaction.
    /// </summary>
    public async Task<JsonElement> RunAsync(string scope, string kind, string key, object input, Func<Task<object>> work, CancellationToken cancel)
    {
        if (key is null || key.Length is < 16 or > 100 || !Regex.IsMatch(key, "^[a-zA-Z0-9-]+$")) throw CommercialException.Invalid("INVALID_IDEMPOTENCY_KEY");
        var id = scope + ":" + key;
        if (id.Length > 100) throw CommercialException.Invalid("INVALID_IDEMPOTENCY_KEY");
        var payloadHash = Hash(input);
        var previous = await db.CommercialOperations.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, cancel);
        if (previous is not null) return Replay(previous, kind, payloadHash);
        var strategy = db.Database.CreateExecutionStrategy();
        try
        {
            return await strategy.ExecuteAsync(async () =>
            {
                db.ChangeTracker.Clear();
                await using var transaction = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, cancel);
                if (await db.CommercialOperations.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, cancel) is { } again) return Replay(again, kind, payloadHash);
                var result = await work();
                var serialized = JsonSerializer.Serialize(result, Json);
                db.CommercialOperations.Add(new CommercialOperation { Id = id, Kind = kind, PayloadHash = payloadHash, Result = serialized });
                await db.SaveChangesAsync(cancel);
                await transaction.CommitAsync(cancel);
                return JsonSerializer.Deserialize<JsonElement>(serialized);
            });
        }
        catch (DbUpdateException)
        {
            // The same key arrived twice at the same moment: the other request saved first.
            db.ChangeTracker.Clear();
            var saved = await db.CommercialOperations.AsNoTracking().SingleOrDefaultAsync(o => o.Id == id, cancel);
            if (saved is null) throw new CommercialException("CONCURRENT_UPDATE"); // another request changed the same records first: nothing was saved, retry
            return Replay(saved, kind, payloadHash);
        }
    }

    private static JsonElement Replay(CommercialOperation old, string kind, string payloadHash) =>
        old.Kind == kind && old.PayloadHash == payloadHash
            ? JsonSerializer.Deserialize<JsonElement>(old.Result)
            : throw new CommercialException("IDEMPOTENCY_CONFLICT");

    // ------------------------------------------------------------------ owner commands

    private async Task<string> LeadStateAsync(string requestId, CancellationToken cancel) =>
        await db.CommercialLeadEvents.Where(e => e.RequestId == requestId).OrderByDescending(e => e.OccurredAt).Select(e => e.Status).FirstOrDefaultAsync(cancel) ?? "NEW";

    public Task<JsonElement> UpdateLeadAsync(LeadUpdateInput input, string key, CancellationToken cancel) => RunAsync("owner", "lead", key, input, async () =>
    {
        var request = await db.CommercialRequests.SingleOrDefaultAsync(r => r.Id == input.RequestId, cancel) ?? throw CommercialException.NotFound();
        var status = Upper(Text(input.Status, 30)); var note = Text(input.Note, 500, 10);
        var allowed = new Dictionary<string, string[]> { ["NEW"] = ["CONTACTED", "CLOSED"], ["CONTACTED"] = ["DEMO_DONE", "CLOSED"], ["DEMO_DONE"] = ["CLOSED"], ["CLOSED"] = [] };
        if (!allowed[await LeadStateAsync(request.Id, cancel)].Contains(status)) throw new CommercialException("INVALID_TRANSITION");
        var e = new CommercialLeadEvent { RequestId = request.Id, Status = status, Note = note };
        db.CommercialLeadEvents.Add(e);
        Audit("LEAD_UPDATED", request.Id, note);
        return new { id = e.Id, requestId = e.RequestId, status = Slug(e.Status), note = e.Note, at = Stamp(e.OccurredAt) };
    }, cancel);

    public Task<JsonElement> CreateCompanyAsync(CompanyInput input, string key, CancellationToken cancel) => RunAsync("owner", "company", key, input, async () =>
    {
        var request = await db.CommercialRequests.SingleOrDefaultAsync(r => r.Id == input.RequestId, cancel) ?? throw CommercialException.NotFound();
        if (await LeadStateAsync(request.Id, cancel) is not ("CONTACTED" or "DEMO_DONE")) throw new CommercialException("CONTACT_FIRST");
        if (await db.CommercialCustomers.AnyAsync(c => c.RequestId == request.Id, cancel)) throw new CommercialException("ALREADY_EXISTS");
        var billingKey = request.Kind == "DEMO" ? null : request.OwnerKey;
        if (billingKey is not null && await db.CommercialCustomers.AnyAsync(c => c.BillingKey == billingKey, cancel)) throw new CommercialException("ALREADY_LINKED");
        var customer = new CommercialCustomer { RequestId = request.Id, Name = Text(input.Name, 120), Email = EmailOf(input.Email), BillingKey = billingKey };
        db.CommercialCustomers.Add(customer);
        Audit("COMPANY_CREATED", customer.Id, "Commercial customer record only; no operational tenant created.");
        return CompanyView(customer);
    }, cancel);

    public Task<JsonElement> LinkBillingAsync(BillingLinkInput input, string key, CancellationToken cancel) => RunAsync("owner", "link", key, input, async () =>
    {
        var customer = await db.CommercialCustomers.SingleOrDefaultAsync(c => c.Id == input.CompanyId, cancel) ?? throw CommercialException.NotFound();
        var request = await db.CommercialRequests.SingleOrDefaultAsync(r => r.Id == input.RequestId && r.Kind != "DEMO", cancel) ?? throw CommercialException.NotFound();
        if (customer.BillingKey is not null || await db.CommercialCustomers.AnyAsync(c => c.BillingKey == request.OwnerKey, cancel)) throw new CommercialException("ALREADY_LINKED");
        var note = Text(input.Note, 500, 10);
        customer.BillingKey = request.OwnerKey;
        Audit("BILLING_LINK_RECORDED", customer.Id, note);
        return CompanyView(customer);
    }, cancel);

    public Task<JsonElement> CreateQuoteAsync(QuoteInput input, string key, CancellationToken cancel) => RunAsync("owner", "quote", key, input, async () =>
    {
        if (!await db.CommercialCustomers.AnyAsync(c => c.Id == input.CompanyId, cancel)) throw CommercialException.NotFound();
        var currency = Text(input.Currency, 3);
        var validUntil = DateOf(input.ValidUntil);
        if (validUntil < Today) throw CommercialException.Invalid("DATE_INVALID");
        var quote = new Quotation
        {
            CustomerId = input.CompanyId, Status = "DRAFT", Currency = currency, TotalMinor = MinorUnits(input.Total, currency), Sites = Count(input.Sites, 10000),
            Users = Count(input.Users, 100000), ValidUntil = validUntil, Scope = Text(input.Scope, 1200, 10),
        };
        db.Quotations.Add(quote);
        Audit("QUOTE_PREPARED", quote.Id, quote.Scope);
        return QuoteView(quote);
    }, cancel);

    public Task<JsonElement> UpdateQuoteAsync(QuoteDecisionInput input, string key, CancellationToken cancel) => RunAsync("owner", "quote-state", key, input, async () =>
    {
        var quote = await db.Quotations.SingleOrDefaultAsync(q => q.Id == input.QuoteId, cancel) ?? throw CommercialException.NotFound();
        var note = Text(input.Note, 500, 10);
        var status = Upper(input.Status ?? "");
        var allowed = new Dictionary<string, string[]> { ["DRAFT"] = ["SENT"], ["SENT"] = ["ACCEPTED", "DECLINED"] };
        if (!allowed.TryGetValue(quote.Status, out var next) || !next.Contains(status)) throw new CommercialException("INVALID_TRANSITION");
        if (quote.ValidUntil < Today) throw new CommercialException("QUOTE_EXPIRED");
        quote.Status = status; quote.Evidence = note; quote.UpdatedAt = DateTime.UtcNow;
        Audit("QUOTE_" + status, quote.Id, note);
        return QuoteView(quote);
    }, cancel);

    public Task<JsonElement> CreateAgreementAsync(AgreementInput input, string key, CancellationToken cancel) => RunAsync("owner", "subscription", key, input, async () =>
    {
        var quote = await db.Quotations.SingleOrDefaultAsync(q => q.Id == input.QuoteId, cancel) ?? throw CommercialException.NotFound();
        if (quote.Status != "ACCEPTED") throw new CommercialException("ACCEPT_QUOTE_FIRST");
        if (await db.Agreements.AnyAsync(a => a.QuotationId == quote.Id, cancel)) throw new CommercialException("ALREADY_EXISTS");
        var start = DateOf(input.StartDate); var end = DateOf(input.EndDate);
        if (end <= start) throw CommercialException.Invalid("DATE_INVALID");
        if (await db.Agreements.AnyAsync(a => a.CustomerId == quote.CustomerId && a.StartDate < end && a.EndDate > start, cancel)) throw new CommercialException("AGREEMENT_OVERLAP");
        var agreement = new Agreement { CustomerId = quote.CustomerId, QuotationId = quote.Id, StartDate = start, EndDate = end, Status = "PENDING_PAYMENT" };
        db.Agreements.Add(agreement);
        Audit("AGREEMENT_RECORDED", agreement.Id, "Pending collection and deployment confirmation; no permit entitlements changed.");
        return AgreementView(agreement);
    }, cancel);

    public Task<JsonElement> IssueInvoiceAsync(InvoiceInput input, string key, CancellationToken cancel) => RunAsync("owner", "invoice", key, input, async () =>
    {
        var agreement = await db.Agreements.Include(a => a.Quotation).SingleOrDefaultAsync(a => a.Id == input.SubscriptionId, cancel) ?? throw CommercialException.NotFound();
        if (await db.Invoices.AnyAsync(i => i.AgreementId == agreement.Id, cancel)) throw new CommercialException("ALREADY_EXISTS");
        var due = DateOf(input.DueDate);
        if (due < Today) throw CommercialException.Invalid("DATE_INVALID");
        var invoice = new Invoix { AgreementId = agreement.Id, TotalMinor = agreement.Quotation.TotalMinor, Currency = agreement.Quotation.Currency, Status = "ISSUED", DueDate = due };
        invoice.Number = "INV-" + invoice.Id.ToUpperInvariant();
        db.Invoices.Add(invoice);
        Audit("INVOICE_ISSUED_PREVIEW", invoice.Id, "Preview record only; not a tax invoice or an email delivery.");
        return InvoiceView(invoice, agreement);
    }, cancel);

    public Task<JsonElement> RecordTransferAsync(TransferInput input, string key, CancellationToken cancel) => RunAsync("owner", "payment", key, input, async () =>
    {
        var invoice = await db.Invoices.Include(i => i.Agreement).SingleOrDefaultAsync(i => i.Id == input.InvoiceId, cancel) ?? throw CommercialException.NotFound();
        if (invoice.Status != "ISSUED") throw new CommercialException("INVALID_TRANSITION");
        var reference = Text(input.Reference, 100, 5); var note = Text(input.Note, 500, 10); var paid = DateOf(input.PaidDate);
        if (paid > Today) throw CommercialException.Invalid("DATE_INVALID");
        if (await db.Payments.AnyAsync(p => p.Reference == reference, cancel)) throw new CommercialException("DUPLICATE_REFERENCE");
        var payment = new Payment { InvoiceId = invoice.Id, TotalMinor = invoice.TotalMinor, Currency = invoice.Currency, Method = "BANK_TRANSFER", Reference = reference, Note = note, PaidDate = paid };
        db.Payments.Add(payment);
        invoice.Status = "PAID";
        if (invoice.Agreement.Status == "PENDING_PAYMENT") invoice.Agreement.Status = "PAID_AWAITING_SETUP";
        Audit("TRANSFER_RECORDED_PREVIEW", payment.Id, note);
        return PaymentView(payment, invoice.Agreement.CustomerId);
    }, cancel);

    public Task<JsonElement> ConfirmSetupAsync(SetupInput input, string key, CancellationToken cancel) => RunAsync("owner", "setup", key, input, async () =>
    {
        var agreement = await db.Agreements.SingleOrDefaultAsync(a => a.Id == input.SubscriptionId, cancel) ?? throw CommercialException.NotFound();
        if (agreement.Status != "PAID_AWAITING_SETUP") throw new CommercialException("PAYMENT_FIRST");
        if (agreement.StartDate > Today || agreement.EndDate <= Today) throw CommercialException.Invalid("DATE_INVALID");
        agreement.SetupEvidence = Text(input.Note, 500, 10); agreement.Status = "ACTIVE"; agreement.SetupRecordedAt = DateTime.UtcNow;
        Audit("SETUP_RECORDED_PREVIEW", agreement.Id, agreement.SetupEvidence);
        return AgreementView(agreement);
    }, cancel);

    // ------------------------------------------------------------------ views (the shapes of docs/PLATFORM-OWNER-API.proposed.json)

    private static object CompanyView(CommercialCustomer c) => new { id = c.Id, requestId = c.RequestId, name = c.Name, email = c.Email, billingKey = c.BillingKey, createdAt = Stamp(c.CreatedAt) };

    private static object QuoteView(Quotation q)
    {
        var view = new Dictionary<string, object?>
        {
            ["id"] = q.Id, ["companyId"] = q.CustomerId, ["status"] = Slug(q.Status), ["totalMinor"] = q.TotalMinor, ["currency"] = q.Currency, ["sites"] = q.Sites, ["users"] = q.Users,
            ["validUntil"] = Day(q.ValidUntil), ["scope"] = q.Scope, ["createdAt"] = Stamp(q.CreatedAt),
        };
        if (q.Evidence is not null) view["evidence"] = q.Evidence;
        if (q.UpdatedAt is not null) view["updatedAt"] = Stamp(q.UpdatedAt.Value);
        return view;
    }

    private static object AgreementView(Agreement a)
    {
        var view = new Dictionary<string, object?>
        {
            ["id"] = a.Id, ["companyId"] = a.CustomerId, ["quoteId"] = a.QuotationId, ["status"] = Slug(a.Status), ["startDate"] = Day(a.StartDate), ["endDate"] = Day(a.EndDate), ["createdAt"] = Stamp(a.CreatedAt),
        };
        if (a.SetupEvidence is not null) view["setupEvidence"] = a.SetupEvidence;
        if (a.SetupRecordedAt is not null) view["setupRecordedAt"] = Stamp(a.SetupRecordedAt.Value);
        return view;
    }

    private static object InvoiceView(Invoix i, Agreement a) => new
    {
        id = i.Id, number = i.Number, companyId = a.CustomerId, quoteId = a.QuotationId, subscriptionId = a.Id, totalMinor = i.TotalMinor, currency = i.Currency,
        status = Slug(i.Status), dueDate = Day(i.DueDate), issuedAt = Stamp(i.IssuedAt),
    };

    private static object PaymentView(Payment p, string companyId) => new
    {
        id = p.Id, invoiceId = p.InvoiceId, companyId, totalMinor = p.TotalMinor, currency = p.Currency, method = Slug(p.Method), reference = p.Reference, note = p.Note,
        paidDate = Day(p.PaidDate), recordedAt = Stamp(p.RecordedAt),
    };

    public async Task<object> SnapshotAsync(CancellationToken cancel)
    {
        var requests = await db.CommercialRequests.AsNoTracking().OrderBy(r => r.CreatedAt).ToListAsync(cancel);
        var customers = await db.CommercialCustomers.AsNoTracking().OrderBy(c => c.CreatedAt).ToListAsync(cancel);
        var quotes = await db.Quotations.AsNoTracking().OrderBy(q => q.CreatedAt).ToListAsync(cancel);
        var agreements = await db.Agreements.AsNoTracking().OrderBy(a => a.CreatedAt).ToListAsync(cancel);
        var invoices = await db.Invoices.AsNoTracking().OrderBy(i => i.IssuedAt).ToListAsync(cancel);
        var payments = await db.Payments.AsNoTracking().OrderBy(p => p.RecordedAt).ToListAsync(cancel);
        var events = await db.CommercialLeadEvents.AsNoTracking().OrderBy(e => e.OccurredAt).ToListAsync(cancel);
        var audit = await db.CommercialAuditEvents.AsNoTracking().OrderBy(e => e.OccurredAt).ToListAsync(cancel);
        var agreementById = agreements.ToDictionary(a => a.Id);
        return new
        {
            requests = requests.Select(RequestView).ToList(),
            companies = customers.Select(CompanyView).ToList(),
            quotes = quotes.Select(QuoteView).ToList(),
            subscriptions = agreements.Select(AgreementView).ToList(),
            invoices = invoices.Select(i => InvoiceView(i, agreementById[i.AgreementId])).ToList(),
            payments = payments.Select(p => PaymentView(p, agreementById[invoices.First(i => i.Id == p.InvoiceId).AgreementId].CustomerId)).ToList(),
            leadEvents = events.Select(e => new { id = e.Id, requestId = e.RequestId, status = Slug(e.Status), note = e.Note, at = Stamp(e.OccurredAt) }).ToList(),
            audit = audit.Select(e => new { id = e.Id, type = e.EventType, entityId = e.EntityId, note = e.Note ?? "", actor = e.Actor, at = Stamp(e.OccurredAt) }).ToList(),
        };
    }

    private static object RequestView(CommercialRequest r) => r.Kind == "DEMO"
        ? new { id = r.Id, owner = r.OwnerKey ?? "public", kind = "demo", payload = (object)new { company = r.CompanyName, name = r.ContactName, email = r.Email, phone = r.Phone ?? "", needs = r.Needs ?? "", sites = r.Sites, people = r.People, consent = true }, createdAt = Stamp(r.CreatedAt) }
        : new { id = r.Id, owner = r.OwnerKey!, kind = r.Kind.ToLowerInvariant(), payload = (object)new { profile = new { legalName = r.CompanyName, billingEmail = r.Email, address = r.Address ?? "" }, plan = RequestedPlan(r.Needs) ?? "" }, createdAt = Stamp(r.CreatedAt) };

    // ------------------------------------------------------------------ public demo request and the company Admin's billing page

    public Task<JsonElement> SubmitDemoAsync(DemoRequestInput input, string key, CancellationToken cancel) => RunAsync("public", "demo", key, input, async () =>
    {
        if (!input.Consent) throw CommercialException.Invalid();
        var request = new CommercialRequest
        {
            Kind = "DEMO", CompanyName = Text(input.Company, 120), ContactName = Text(input.Name, 80), Email = EmailOf(input.Email),
            Phone = Text(input.Phone, 30, 0) is { Length: > 0 } phone ? phone : null, Needs = WithPlan(PlanOf(input.Plan), Text(input.Needs, 1200, 0)),
            Sites = Count(input.Sites, 10000), People = Count(input.People, 100000), Consent = true,
        };
        db.CommercialRequests.Add(request);
        return new { id = request.Id, delivery = "server", status = "received" };
    }, cancel);

    public static string BillingKeyOf(string userId) => "account:" + userId;

    /// <summary>
    /// The company Admin's billing page: only what belongs to the customer linked to this account. Money and limits come from the recorded quotation, so a later
    /// price change never rewrites an existing agreement or invoice. The payment state of an unpaid invoice is derived from what the server has stored; it is
    /// information for the reader and never settles anything.
    /// </summary>
    public async Task<object> GetBillingAsync(string ownerKey, Func<string, bool> canPayOnline, CancellationToken cancel, Func<string, bool>? canPayCliq = null, string? onlineProvider = null)
    {
        var profile = await db.CommercialBillingProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.OwnerKey == ownerKey, cancel);
        var customer = await db.CommercialCustomers.AsNoTracking().SingleOrDefaultAsync(c => c.BillingKey == ownerKey, cancel);
        object? subscription = null, upcoming = null; var invoices = new List<object>(); var quotes = new List<object>();
        if (customer is not null)
        {
            var agreements = await db.Agreements.AsNoTracking().Include(a => a.Quotation).Where(a => a.CustomerId == customer.Id).OrderByDescending(a => a.StartDate).ToListAsync(cancel);
            // The agreement running today comes first, else the most recent one that ended, else the nearest future one; a renewal recorded ahead of time is shown beside it, not instead of it.
            var current = agreements.FirstOrDefault(a => a.StartDate <= Today && a.EndDate > Today) ?? agreements.FirstOrDefault(a => a.EndDate <= Today) ?? agreements.LastOrDefault();
            if (current is not null) subscription = SubscriptionView(current);
            if (agreements.LastOrDefault(a => a != current && a.StartDate > Today) is { } next) upcoming = SubscriptionView(next);
            var byAgreement = agreements.ToDictionary(a => a.Id);
            var ids = byAgreement.Keys.ToList();
            var rows = await db.Invoices.AsNoTracking().Where(i => ids.Contains(i.AgreementId)).OrderByDescending(i => i.IssuedAt).ToListAsync(cancel);
            var invoiceIds = rows.Select(i => i.Id).ToList();
            var payments = await db.Payments.AsNoTracking().Where(p => invoiceIds.Contains(p.InvoiceId)).ToDictionaryAsync(p => p.InvoiceId, cancel);
            var sessions = await db.PaymentCheckoutSessions.AsNoTracking().Where(s => invoiceIds.Contains(s.InvoiceId)).ToListAsync(cancel);
            var events = await db.CommercialAuditEvents.AsNoTracking().Where(e => invoiceIds.Contains(e.EntityId) && (e.EventType == "ONLINE_PAYMENT_REJECTED" || e.EventType == "CLIQ_REQUEST_SENT")).Select(e => new { e.EntityId, e.EventType }).ToListAsync(cancel);
            invoices = rows.Select(i =>
            {
                var agreement = byAgreement[i.AgreementId];
                var payment = payments.GetValueOrDefault(i.Id);
                var latest = sessions.Where(s => s.InvoiceId == i.Id).MaxBy(s => s.CreatedAt);
                var review = events.Any(e => e.EntityId == i.Id && e.EventType == "ONLINE_PAYMENT_REJECTED");
                // A hosted checkout page lives 24 hours at the provider; after that an unfinished one is treated as not completed.
                var state = i.Status == "PAID" ? "paid"
                    : review ? "under-review"
                    : latest is { Status: "OPEN" } && latest.CreatedAt > DateTime.UtcNow.AddHours(-24) ? "awaiting-confirmation"
                    : events.Any(e => e.EntityId == i.Id && e.EventType == "CLIQ_REQUEST_SENT") ? "transfer-requested"
                    : latest is not null ? "not-completed"
                    : "awaiting";
                return (object)new
                {
                    id = i.Id, number = i.Number, issuedAt = Stamp(i.IssuedAt), dueDate = Day(i.DueDate), totalMinor = i.TotalMinor, currency = i.Currency, status = Slug(i.Status),
                    paymentState = state, overdue = i.Status == "ISSUED" && i.DueDate < Today, review,
                    startDate = Day(agreement.StartDate), endDate = Day(agreement.EndDate), sites = agreement.Quotation.Sites, users = agreement.Quotation.Users, scope = agreement.Quotation.Scope,
                    payment = payment is null ? null : new { method = Slug(payment.Method), reference = payment.Reference, paidDate = Day(payment.PaidDate), recordedAt = Stamp(payment.RecordedAt) },
                    canPayOnline = i.Status == "ISSUED" && canPayOnline(i.Currency), canPayCliq = i.Status == "ISSUED" && canPayCliq?.Invoke(i.Currency) == true,
                };
            }).ToList();
            quotes = (await db.Quotations.AsNoTracking().Where(q => q.CustomerId == customer.Id && q.Status != "DRAFT").OrderByDescending(q => q.CreatedAt).ToListAsync(cancel))
                .Select(q => (object)new { id = q.Id, status = Slug(q.Status), totalMinor = q.TotalMinor, currency = q.Currency, sites = q.Sites, users = q.Users, validUntil = Day(q.ValidUntil), scope = q.Scope, createdAt = Stamp(q.CreatedAt) }).ToList();
        }
        var requests = (await db.CommercialRequests.AsNoTracking().Where(r => r.OwnerKey == ownerKey && r.Kind != "DEMO").OrderByDescending(r => r.CreatedAt).Take(5).ToListAsync(cancel))
            .Select(r => new { id = r.Id, kind = r.Kind.ToLowerInvariant(), plan = RequestedPlan(r.Needs) ?? "", createdAt = Stamp(r.CreatedAt) }).ToList();
        // What is registered in this installation today, shown beside the agreement limits. Nothing is blocked when a limit is exceeded.
        var usage = new
        {
            sites = await db.Sites.CountAsync(s => s.Status == "ACTIVE", cancel),
            users = await db.Users.CountAsync(u => u.DeletedAt == null && u.Status == "ACTIVE"
                && !db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner)), cancel),
        };
        return new
        {
            subscription, upcoming, quotes, invoices, requests, usage, onlinePayments = canPayOnline("USD"), onlineProvider = onlineProvider is null ? null : onlineProvider.ToLowerInvariant(), cliqPayments = canPayCliq?.Invoke("JOD") == true,
            profile = profile is null ? null : new { legalName = profile.LegalName, billingEmail = profile.BillingEmail, address = profile.Address ?? "" },
        };
    }

    private static object SubscriptionView(Agreement a) => new
    {
        includedSites = a.Quotation.Sites, includedUsers = a.Quotation.Users, startDate = Day(a.StartDate), renewalDate = Day(a.EndDate), status = Slug(a.Status),
        totalMinor = a.Quotation.TotalMinor, currency = a.Quotation.Currency, scope = a.Quotation.Scope,
    };

    public async Task<object> SaveProfileAsync(string ownerKey, BillingProfileInput input, CancellationToken cancel)
    {
        var legal = Text(input.LegalName, 120); var email = EmailOf(input.BillingEmail); var address = Text(input.Address, 300, 0);
        var row = await db.CommercialBillingProfiles.SingleOrDefaultAsync(p => p.OwnerKey == ownerKey, cancel);
        if (row is null) { row = new CommercialBillingProfile { OwnerKey = ownerKey }; db.CommercialBillingProfiles.Add(row); }
        row.LegalName = legal; row.BillingEmail = email; row.Address = address.Length > 0 ? address : null; row.UpdatedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(cancel);
        return new { legalName = row.LegalName, billingEmail = row.BillingEmail, address = row.Address ?? "" };
    }

    public Task<JsonElement> RequestInvoiceAsync(string ownerKey, BillingRequestInput input, string key, CancellationToken cancel) => RunAsync("company-" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(ownerKey)))[..16].ToLowerInvariant(), "billing-request", key, input, async () =>
    {
        var kind = (input.Kind ?? "").ToUpperInvariant();
        if (kind is not ("QUOTATION" or "RENEWAL")) throw CommercialException.Invalid();
        var plan = PlanOf(input.Plan);
        if (kind == "RENEWAL")
        {
            var active = await (from a in db.Agreements join c in db.CommercialCustomers on a.CustomerId equals c.Id where c.BillingKey == ownerKey && a.Status == "ACTIVE" select a.Id).AnyAsync(cancel);
            if (!active) throw new CommercialException("SUBSCRIPTION_REQUIRED");
        }
        var profile = await db.CommercialBillingProfiles.AsNoTracking().SingleOrDefaultAsync(p => p.OwnerKey == ownerKey, cancel) ?? throw new CommercialException("BILLING_DETAILS_REQUIRED");
        var request = new CommercialRequest { Kind = kind, OwnerKey = ownerKey, CompanyName = profile.LegalName, Email = profile.BillingEmail, Address = profile.Address, Needs = WithPlan(plan, "") };
        db.CommercialRequests.Add(request);
        return new { id = request.Id, delivery = "server", status = "received" };
    }, cancel);
}
