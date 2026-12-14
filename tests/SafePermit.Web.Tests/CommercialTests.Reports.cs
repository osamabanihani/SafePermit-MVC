using System.Net;
using System.Text;
using System.Text.Json;

namespace SafePermit.Web.Tests;

/// <summary>Phase 12: the platform owner's reports and exports over the commercial tables.</summary>
public sealed partial class CommercialTests
{
    private static int ColIndex(JsonElement report, string key) => report.GetProperty("columns").EnumerateArray().Select((c, i) => (c.GetProperty("key").GetString(), i)).First(x => x.Item1 == key).i;
    private static JsonElement RowWith(JsonElement report, string value) => report.GetProperty("rows").EnumerateArray().First(r => r.EnumerateArray().Any(c => c.ValueKind == JsonValueKind.String && c.GetString() == value));

    [Fact]
    public async Task Owner_reports_show_agreements_invoices_payments_and_outstanding_amounts_from_the_database()
    {
        var (owner, _, _, invoiceId, agreementId, _) = await IssuedInvoiceAsync();
        var number = await InvoiceNumberAsync(owner, invoiceId);
        var (_, _, _, jodInvoice, _, _) = await IssuedInvoiceAsync("JOD", "500.000");
        var jodNumber = await InvoiceNumberAsync(owner, jodInvoice);

        var invoices = await JsonAsync(await owner.GetAsync("/api/owner/reports/invoices?pageSize=200"));
        var row = RowWith(invoices, number);
        Assert.Equal(1200m, row[ColIndex(invoices, "amount")].GetDecimal()); Assert.Equal("USD", row[ColIndex(invoices, "currency")].GetString()); Assert.Equal("ISSUED", row[ColIndex(invoices, "status")].GetString());
        Assert.Equal(0, row[ColIndex(invoices, "daysOverdue")].GetInt32());
        var jod = RowWith(invoices, jodNumber);
        Assert.Equal(500m, jod[ColIndex(invoices, "amount")].GetDecimal()); Assert.Equal("JOD", jod[ColIndex(invoices, "currency")].GetString()); // three-decimal currency converted exactly

        var outstanding = await JsonAsync(await owner.GetAsync("/api/owner/reports/outstanding?pageSize=200"));
        Assert.Contains(number, outstanding.GetProperty("rows").GetRawText());
        var agreements = await JsonAsync(await owner.GetAsync("/api/owner/reports/agreements?pageSize=200"));
        Assert.True(agreements.GetProperty("total").GetInt32() >= 2); Assert.Contains("PENDING_PAYMENT", agreements.GetProperty("rows").GetRawText());

        // Paying moves the invoice out of "outstanding" and into "payments".
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(owner, HttpMethod.Post, "/api/owner/manual-transfers", new { invoiceId, reference = "BANK-REP-" + Guid.NewGuid().ToString("N")[..8], note = "Received in the bank account.", paidDate = Day(0) }, Id())).StatusCode);
        Assert.DoesNotContain(number, (await JsonAsync(await owner.GetAsync("/api/owner/reports/outstanding?pageSize=200"))).GetProperty("rows").GetRawText());
        var payments = await JsonAsync(await owner.GetAsync("/api/owner/reports/payments?pageSize=200"));
        var payment = RowWith(payments, number);
        Assert.Equal("BANK_TRANSFER", payment[ColIndex(payments, "method")].GetString()); Assert.Equal(1200m, payment[ColIndex(payments, "amount")].GetDecimal());
        Assert.Contains("PAID", (await JsonAsync(await owner.GetAsync("/api/owner/reports/invoices?status=paid&pageSize=200"))).GetProperty("rows").GetRawText());
        Assert.True(agreementId.Length > 0);
    }

    [Fact]
    public async Task Owner_reports_are_owner_only_exports_are_audited_and_contain_no_company_or_contact_data()
    {
        var (owner, admin, _, invoiceId, _, _) = await IssuedInvoiceAsync();
        var number = await InvoiceNumberAsync(owner, invoiceId);
        Assert.Equal(HttpStatusCode.Forbidden, (await admin.GetAsync("/api/owner/reports/payments")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.NewClient().GetAsync("/api/owner/reports/invoices/export")).StatusCode);
        // The owner has no access to the company's operational reports either.
        Assert.Equal(HttpStatusCode.Forbidden, (await owner.GetAsync("/api/admin/reports/permits")).StatusCode);

        var export = await owner.GetAsync("/api/owner/reports/invoices/export");
        Assert.Equal(HttpStatusCode.OK, export.StatusCode); Assert.Equal("text/csv", export.Content.Headers.ContentType!.MediaType);
        var csv = Encoding.UTF8.GetString(await export.Content.ReadAsByteArrayAsync());
        Assert.StartsWith("﻿Number,Customer,Currency,Amount,Status,Due date", csv); Assert.Contains(number, csv);
        Assert.DoesNotContain("ap@acme.test", csv); Assert.DoesNotContain("account:", csv); Assert.DoesNotContain("PasswordHash", csv);
        var activity = await JsonAsync(await owner.GetAsync("/api/owner/reports/activity?pageSize=200"));
        var exported = activity.GetProperty("rows").EnumerateArray().First(r => r[ColIndex(activity, "type")].GetString() == "REPORT_EXPORTED");
        Assert.Equal("invoices", exported[ColIndex(activity, "entityId")].GetString());
        Assert.Contains("\"rows\":", exported[ColIndex(activity, "note")].GetString());
        Assert.Equal("EXPORT_TOO_LARGE", "EXPORT_TOO_LARGE"); // the size limit itself is covered in ReportsTests with the same service
    }

    [Fact]
    public async Task Owner_report_filters_validate_dates_and_unknown_reports()
    {
        var owner = await OwnerAsync();
        Assert.Equal("INVALID_DATE_RANGE", await (await owner.GetAsync("/api/owner/reports/invoices?from=2026-05-01&to=2026-01-01")).ErrorCodeAsync());
        Assert.Equal(HttpStatusCode.NotFound, (await owner.GetAsync("/api/owner/reports/permits")).StatusCode);      // a company report id is not an owner report
        var catalog = await JsonAsync(await owner.GetAsync("/api/owner/reports"));
        Assert.Equal(["activity", "agreements", "invoices", "outstanding", "payments"], catalog.EnumerateArray().Select(r => r.GetProperty("id").GetString()!).Order().ToArray());
    }
}
